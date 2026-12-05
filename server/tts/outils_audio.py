"""
Outils sur les enregistrements (pipeline n8n « Réception des enregistrements », atelier audio de la console d'administration).
Rien n'est écrit sur disque ni gardé : l'audio arrive en mémoire, ffmpeg le lit depuis l'entrée standard.

  analyser(octets)  → durée, niveaux, part de silence, saturation, verdict (ok | vide | trop_court | trop_faible | sature)
  convertir(octets, format, normaliser, rogner, hauteur) → octets (m4a AAC ou wav), volume ramené à −16 LUFS si demandé, hauteur en demi-tons (±12)
"""
import subprocess

import numpy as np

DUREE_MAX = 180.0
SEUIL_SILENCE_DB = -45.0     # image de 20 ms plus faible que cela = silence
SEUIL_FAIBLE_DB = -40.0      # niveau efficace (RMS) de la parole trop bas : enregistrement à refaire
MIN_PAROLE_S = 0.3
FORMATS = {'m4a': ['-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-f', 'ipod'], 'wav': ['-c:a', 'pcm_s16le', '-f', 'wav']}


def decoder(octets: bytes, sr: int = 16000) -> np.ndarray:
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-t', str(DUREE_MAX), '-f', 'f32le', '-ac', '1', '-ar', str(sr), 'pipe:1'],
                       input=octets, capture_output=True, timeout=60)
    if p.returncode != 0 or not p.stdout:
        raise ValueError('audio illisible')
    return np.frombuffer(p.stdout, dtype=np.float32)


def _db(x: float) -> float:
    return float(20 * np.log10(max(x, 1e-9)))


def analyser(octets: bytes) -> dict:
    sr = 16000
    a = decoder(octets, sr)
    duree = len(a) / sr
    crete = float(np.max(np.abs(a))) if len(a) else 0.0
    n = int(0.02 * sr)
    images = a[: (len(a) // n) * n].reshape(-1, n) if len(a) >= n else a.reshape(1, -1)
    niv = 20 * np.log10(np.maximum(np.sqrt((images ** 2).mean(axis=1)), 1e-9))
    parole = niv > SEUIL_SILENCE_DB
    n_parole = int(parole.sum())
    parole_s = n_parole * 0.02
    rms_parole = _db(float(np.sqrt((images[parole] ** 2).mean()))) if n_parole else -120.0
    idx = np.flatnonzero(parole)
    debut_s = float(idx[0] * 0.02) if len(idx) else duree
    fin_s = float(duree - (idx[-1] + 1) * 0.02) if len(idx) else duree
    saturation = float((np.abs(a) >= 0.999).mean()) if len(a) else 0.0
    if crete < 0.005 or parole_s < 0.05:
        verdict = 'vide'
    elif parole_s < MIN_PAROLE_S:
        verdict = 'trop_court'
    elif saturation > 0.005:
        verdict = 'sature'
    elif rms_parole < SEUIL_FAIBLE_DB:
        verdict = 'trop_faible'
    else:
        verdict = 'ok'
    return {'duree_s': round(duree, 2), 'parole_s': round(parole_s, 2), 'part_silence': round(1 - (n_parole / max(len(parole), 1)), 3),
            'silence_debut_s': round(debut_s, 2), 'silence_fin_s': round(fin_s, 2), 'niveau_parole_db': round(rms_parole, 1),
            'crete_db': round(_db(crete), 1), 'saturation': round(saturation, 4), 'verdict': verdict}


def convertir(octets: bytes, format: str = 'm4a', normaliser: bool = True, rogner: bool = False, hauteur: float = 0.0) -> bytes:
    if format not in FORMATS:
        raise ValueError('format : m4a ou wav')
    filtres = []
    if hauteur:   # décalage de hauteur en demi-tons à durée égale (voix d'enfant : +, voix âgée : −) ; rend aussi les formants plus aigus ou plus graves
        h = max(-12.0, min(12.0, float(hauteur)))
        f = 2 ** (h / 12)
        filtres.append(f'aresample=24000,asetrate={int(24000 * f)},aresample=24000,atempo={1 / f:.5f}')
    if rogner:   # retire le silence de début et de fin (garde 0,15 s de marge)
        filtres.append('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.15:stop_periods=1:stop_threshold=-45dB:stop_silence=0.15')
    if normaliser:
        filtres.append('loudnorm=I=-16:TP=-1.5:LRA=11')
    cmd = ['ffmpeg', '-v', 'error', '-i', 'pipe:0', '-t', str(DUREE_MAX), '-ac', '1']
    if filtres:
        cmd += ['-af', ','.join(filtres)]
    cmd += FORMATS[format] + ['pipe:1']
    # le conteneur « ipod » (m4a) a besoin d'un fichier cherchable : on le demande en fragments pour pouvoir écrire sur un tube
    if format == 'm4a':
        cmd[cmd.index('+faststart')] = 'frag_keyframe+empty_moov'
    p = subprocess.run(cmd, input=octets, capture_output=True, timeout=120)
    if p.returncode != 0 or not p.stdout:
        raise ValueError('conversion impossible')
    return p.stdout
