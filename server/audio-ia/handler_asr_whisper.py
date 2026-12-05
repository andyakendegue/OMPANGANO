"""Worker RunPod Serverless — transcription horodatée (faster-whisper, Whisper large-v3 ; code et poids MIT).

Usage : sous-titres des vidéos et cours en FRANÇAIS (pipeline P7) et dictée de Kak'Igonjo en français (P8).
Le myènè n'est PAS reconnu par Whisper : pour le myènè, voir ZIPA (server/tts) ou Omnilingual ASR affiné.
CHOIX PROPOSÉ, NON DÉCIDÉ : le corpus ne désigne aucun moteur de sous-titrage (topo du 5 déc. 2026, décision 3).

Entrée  : {"input": {"audio_base64": "...", "audio_url": null, "langue": "fr", "vad": true}}
          `audio_url` (adresse signée https du stockage) évite la limite de taille d'une requête RunPod (≈ 10 Mo en /run) : à préférer pour une vidéo longue.
Sortie  : {"langue", "duree_s", "segments": [{"debut": 0.0, "fin": 3.2, "texte": "..."}], "texte": "...", "moteur": "faster-whisper"}
"""
import base64, os, subprocess, tempfile, urllib.request

from faster_whisper import WhisperModel

from commun_audio import nfc

MODELE = os.environ.get("MODELE_WHISPER", "large-v3")
DUREE_MAX_S = float(os.environ.get("ASR_DUREE_MAX_S", "3600"))
# RunPod : cuda + float16 ; service local du serveur (DONDO_LOCAL=1) : WHISPER_DEVICE=cpu, WHISPER_COMPUTE=int8, MODELE_WHISPER=small
model = WhisperModel(MODELE, device=os.environ.get("WHISPER_DEVICE", "cuda"), compute_type=os.environ.get("WHISPER_COMPUTE", "float16"),
                     cpu_threads=int(os.environ.get("WHISPER_THREADS", "0")), download_root=os.environ.get("HF_HOME"))


def handler(job):
    e = job["input"]
    url = e.get("audio_url")
    try:
        if url:
            if not str(url).startswith("https://"):
                return {"error": "audio_url : adresse https obligatoire"}
            with urllib.request.urlopen(url, timeout=120) as r:   # adresse signée à durée courte, fournie par l'API Nkala
                octets = r.read(400 * 1024 * 1024)
        else:
            octets = base64.b64decode(e.get("audio_base64") or "")
    except Exception as err:  # noqa: BLE001
        return {"error": "audio illisible ou introuvable : " + type(err).__name__}
    if not octets:
        return {"error": "audio_base64 ou audio_url obligatoire"}
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "a.wav")
        p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "pipe:0", "-t", str(DUREE_MAX_S), "-ac", "1", "-ar", "16000", wav],
                           input=octets, capture_output=True, timeout=300)
        if p.returncode != 0:
            return {"error": "audio illisible"}
        segments, info = model.transcribe(wav, language=e.get("langue") or "fr", vad_filter=e.get("vad", True), beam_size=5)
        liste = [{"debut": round(s.start, 2), "fin": round(s.end, 2), "texte": nfc(s.text)} for s in segments]
    return {"langue": info.language, "duree_s": round(info.duration, 2), "segments": liste,
            "texte": " ".join(s["texte"] for s in liste), "moteur": "faster-whisper"}


if os.environ.get("DONDO_LOCAL") != "1":
    import runpod
    runpod.serverless.start({"handler": handler})
