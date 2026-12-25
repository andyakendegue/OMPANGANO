#!/usr/bin/env python3
"""Failles connues des services Python du serveur, d'après OSV (base publique). Bloque aussi sur une version non figée.
Restes acceptés : ACCEPTES, avec leur raison ; ils sont rappelés à chaque contrôle, jamais cachés."""
import json, pathlib, re, sys, urllib.request

RACINE = pathlib.Path(__file__).resolve().parent.parent / "server"
# Studio de voix : interne au serveur, réservé aux administrateurs, modèles figés. À remplacer après un essai avec les vrais poids (LANCEMENT § 9, SEC2).
ACCEPTES = {"torch", "torchaudio", "torchvision", "transformers"}

def paquets():
    for f in sorted(RACINE.rglob("requirements*.txt")):
        if "node_modules" in f.parts: continue
        for l in f.read_text().splitlines():
            l = l.split("#")[0].strip()
            if not l or l.startswith("-"): continue
            m = re.match(r"^([A-Za-z0-9_.-]+)(?:\[[^\]]*\])?==([0-9][^\s;]*)", l)
            yield f, (m[1], m[2]) if m else (l, None)
    for f in sorted(RACINE.rglob("Dockerfile*")):
        if "node_modules" in f.parts: continue
        for l in f.read_text().splitlines():
            if l.startswith("RUN") and "pip install" in l:
                for m in re.finditer(r"\b([A-Za-z][A-Za-z0-9_.-]*)==([0-9][0-9A-Za-z.]*)", l): yield f, (m[1], m[2])

liste = list(paquets()); echec = False
fixes = [(f, p) for f, p in liste if p[1]]
# Installé par les dépendances de Seed-VC, absent de nos fichiers : regardé quand même
fixes.append((RACINE / "audio-ia/Dockerfile", ("transformers", "4.46.3")))
for f, p in liste:
    if not p[1]: print(f"{f.relative_to(RACINE)} : version non figée ({p[0]})"); echec = True
corps = json.dumps({"queries": [{"package": {"name": n, "ecosystem": "PyPI"}, "version": v} for _, (n, v) in fixes]}).encode()
try:
    r = json.load(urllib.request.urlopen(urllib.request.Request("https://api.osv.dev/v1/querybatch", corps, {"Content-Type": "application/json"}), timeout=30))["results"]
except Exception as e:  # noqa: BLE001
    sys.exit(f"base OSV injoignable ({type(e).__name__}) : contrôle impossible")
for (f, (n, v)), x in zip(fixes, r):
    k = len(x.get("vulns", []))
    if not k: continue
    connu = n.lower() in ACCEPTES and "audio-ia" in f.parts
    print(f"{f.relative_to(RACINE)} : {n} {v}, {k} faille(s) {'(reste connu, à remplacer)' if connu else ''}")
    echec = echec or not connu
print(f"{len(fixes)} version(s) Python regardée(s)." + ("" if echec else " Aucune faille nouvelle."))
sys.exit(1 if echec else 0)
