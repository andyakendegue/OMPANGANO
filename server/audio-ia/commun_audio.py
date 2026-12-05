"""Outils partagés par les workers RunPod DONDO (audio <-> base64, NFC)."""
import base64, io, unicodedata
import numpy as np
import soundfile as sf

def nfc(texte: str) -> str:
    return unicodedata.normalize("NFC", texte or "").strip()

def wav_en_base64(audio: np.ndarray, sr: int) -> dict:
    tampon = io.BytesIO()
    sf.write(tampon, np.asarray(audio, dtype="float32").squeeze(), sr, format="WAV")
    return {"audio_base64": base64.b64encode(tampon.getvalue()).decode("ascii"),
            "format": "wav", "sample_rate": int(sr),
            "duree_s": round(len(np.asarray(audio).squeeze()) / sr, 2)}

def decouper_phrases(texte: str, max_car: int = 300) -> list[str]:
    """Découpe un texte long en phrases pour la synthèse (évite les dépassements de durée)."""
    import re
    morceaux, courant = [], ""
    for phrase in re.split(r"(?<=[.!?…])\s+", texte):
        if len(courant) + len(phrase) > max_car and courant:
            morceaux.append(courant.strip()); courant = ""
        courant += " " + phrase
    if courant.strip(): morceaux.append(courant.strip())
    return morceaux
