"""Worker RunPod Serverless — conversion de voix (Seed-VC) : vieillir, rajeunir, féminiser, masculiniser, infantiliser.

La conversion prend un enregistrement réel (la voix de Capp, d'un locuteur) et une voix de référence (cible), et rend
le MÊME enregistrement avec le timbre de la cible : mots, tons et rythme ne sont pas touchés (donc le myènè est conservé).

Entrée  : {"input": {
    "source_base64": "...",            # enregistrement à transformer (wav, m4a, webm… ; 60 s au plus)
    "reference_base64": "...",         # voix cible, 1 à 30 s (par ex. fabriquée par VoiceDesign)
    "format": "wav",
    "version": "v1",                   # "v1" : timbre seul ; "v2" : timbre + accent/émotion (plus lourd)
    "diffusion_steps": 30,             # 25 à 50
    "semitones": 0,                    # décalage de hauteur (+4 à +12 : homme → femme ou enfant) ; active f0_condition
    "auto_f0": false,                  # aligner la hauteur de la source sur celle de la cible
    "length_adjust": 1.0,
    "cfg_rate": 0.7,                   # v1 : inference-cfg-rate ; v2 : intelligibility et similarity
    "convert_style": true              # v2 seulement : convertir aussi accent et émotion
  }}
Sortie  : {"audio_base64", "format": "wav", "sample_rate", "duree_s", "moteur": "seed-vc-v1|v2",
           "voix_convertie": true, "parametres": {…}}

Règles DONDO : toute sortie porte `voix_convertie: true` ; elle n'entre JAMAIS dans le corpus d'entraînement ASR/TTS comme parole
naturelle (VOIX_conversion_et_edition_2026-12-03.md, § 5). Toute voix réelle prise comme cible exige un accord écrit.
Licence : Seed-VC est sous GPL-3.0 (vérifié sur GitHub le 5 déc. 2026). Utilisé comme service interne (pas de redistribution du code),
la GPL n'oblige à rien d'autre ; à faire confirmer avant de distribuer l'image ou le code à un tiers. Les poids se téléchargent
depuis Hugging Face au premier appel (HF_HOME sur le volume réseau) : vérifier aussi leur licence.
Double usage : RunPod Serverless, ou service local du serveur (DONDO_LOCAL=1, VC_FP16=False, processeur ; voir server/audio-ia).
Options de la ligne de commande vérifiées sur le README de Seed-VC (5 déc. 2026) ; à revérifier si la version change.
"""
import base64, glob, os, subprocess, tempfile, time

import soundfile as sf

from commun_audio import wav_en_base64

SEEDVC_DIR = os.environ.get("SEEDVC_DIR", "/opt/seed-vc")
DUREE_MAX_S = float(os.environ.get("VC_DUREE_MAX_S", "60"))
DELAI_S = int(os.environ.get("VC_DELAI_S", "600"))
FP16 = os.environ.get("VC_FP16", "True")      # « False » sur processeur (service local du serveur)


def _vers_wav(octets: bytes, chemin: str) -> float:
    """Tout format courant → WAV 16 bits mono (ffmpeg lit depuis l'entrée standard) ; renvoie la durée en secondes."""
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "pipe:0", "-t", str(DUREE_MAX_S + 1), "-ac", "1", chemin],
                       input=octets, capture_output=True, timeout=60)
    if p.returncode != 0 or not os.path.exists(chemin):
        raise ValueError("audio illisible : " + p.stderr.decode("utf-8", "ignore")[:200])
    info = sf.info(chemin)
    return info.frames / info.samplerate


def handler(job):
    e = job["input"]
    try:
        source = base64.b64decode(e.get("source_base64") or "")
        reference = base64.b64decode(e.get("reference_base64") or "")
    except Exception:  # noqa: BLE001
        return {"error": "audio en base64 invalide"}
    if not source or not reference:
        return {"error": "source_base64 et reference_base64 sont obligatoires"}

    version = "v2" if e.get("version") == "v2" else "v1"
    pas = max(10, min(100, int(e.get("diffusion_steps") or 30)))
    demi_tons = max(-24, min(24, int(e.get("semitones") or 0)))
    auto_f0 = bool(e.get("auto_f0"))
    ajust = max(0.5, min(2.0, float(e.get("length_adjust") or 1.0)))
    cfg = max(0.0, min(1.0, float(e.get("cfg_rate") if e.get("cfg_rate") is not None else 0.7)))

    with tempfile.TemporaryDirectory() as tmp:
        src, ref, sortie = os.path.join(tmp, "source.wav"), os.path.join(tmp, "reference.wav"), os.path.join(tmp, "sortie")
        os.makedirs(sortie)
        try:
            duree = _vers_wav(source, src)
            _vers_wav(reference, ref)
        except ValueError as err:
            return {"error": str(err)}
        if duree > DUREE_MAX_S:
            return {"error": f"enregistrement trop long ({duree:.0f} s) : {DUREE_MAX_S:.0f} s au plus"}

        if version == "v1":
            cmd = ["python", "inference.py", "--source", src, "--target", ref, "--output", sortie,
                   "--diffusion-steps", str(pas), "--length-adjust", str(ajust), "--inference-cfg-rate", str(cfg),
                   # un décalage de hauteur n'agit que si le modèle est conditionné sur la hauteur (f0)
                   "--f0-condition", "True" if demi_tons != 0 else "False",
                   "--auto-f0-adjust", "True" if auto_f0 else "False",
                   "--semi-tone-shift", str(demi_tons), "--fp16", FP16]
        else:
            cmd = ["python", "inference_v2.py", "--source", src, "--target", ref, "--output", sortie,
                   "--diffusion-steps", str(pas), "--length-adjust", str(ajust),
                   "--intelligibility-cfg-rate", str(cfg), "--similarity-cfg-rate", str(cfg),
                   "--convert-style", "true" if e.get("convert_style", True) else "false"]

        t0 = time.time()
        p = subprocess.run(cmd, cwd=SEEDVC_DIR, capture_output=True, timeout=DELAI_S)
        if p.returncode != 0:
            return {"error": "Seed-VC a échoué : " + p.stderr.decode("utf-8", "ignore")[-400:]}
        fichiers = sorted(glob.glob(os.path.join(sortie, "*.wav")), key=os.path.getmtime)
        if not fichiers:
            return {"error": "Seed-VC n'a produit aucun fichier"}
        audio, sr = sf.read(fichiers[-1], dtype="float32")

    r = wav_en_base64(audio, sr)
    r.update({"moteur": f"seed-vc-{version}", "voix_convertie": True,
              "temps_calcul_s": round(time.time() - t0, 1),
              "parametres": {"version": version, "diffusion_steps": pas, "semitones": demi_tons, "auto_f0": auto_f0,
                             "length_adjust": ajust, "cfg_rate": cfg}})
    if version == "v1" and demi_tons != 0:
        r["avertissement"] = "Décalage de hauteur : f0-condition activé (prévu pour le chant) ; écouter les tons avant d'utiliser."
    return r


if os.environ.get("DONDO_LOCAL") != "1":   # sur RunPod ; le service local (server/audio-ia) importe `handler` lui-même
    import runpod
    runpod.serverless.start({"handler": handler})
