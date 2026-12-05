#!/usr/bin/env python3
"""Lot 14 (demande de Capp, 5 déc. 2026) : banque de mots des jeux enrichie et « La cour des petits ».

Constat : la banque des jeux (collection privée mots_jeux) n'avait que 91 mots en production. On y ajoute les mots déjà validés
des cours de Ntina et d'Ogêndo et des scènes (exercices écouter / montrer / dire et éléments des scènes), avec un thème tiré de
leur unité. Rien d'inventé : mot, sens et source repris tels quels (les paires minimales de tons et les ordres sont exclus).
Puis une salle « La cour des petits » : jeux d'enfants (cache-cache, touche ton corps, marelle, marché, tam-tam, maison)
sur les moteurs existants d'Azeva, en mode enfant. Sortie : lot14_jeux_enfants.json (importé par importer_lots.mts)."""
import json, os, re, unicodedata
ICI = os.path.dirname(os.path.abspath(__file__))
mots = json.load(open(os.path.join(ICI, "lot14_mots_cursus_source.json"), encoding="utf-8"))
THEMES = {"Mon corps": "corps", "Les animaux": "animaux", "Ma famille": "famille", "Manger": "aliments", "Compter jusqu'à cinq": "nombres",
          "Compter jusqu'à dix": "nombres", "Compter plus loin": "nombres", "Ma maison": "maison", "La maison et ses objets": "maison",
          "Le temps": "temps", "Le ciel et la veillée": "nature", "Saluer": "salutations", "Être poli": "salutations", "Lire et écrire": "mots",
          "L'espace : où ?": "espace", "scène lagune": "nature", "scène foret": "nature", "scène ciel": "nature", "scène marche": "aliments", "scène village": "maison"}
slug = lambda s: re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFD", s.lower()).encode("ascii", "ignore").decode()).strip("-")[:40]
M = []
for m, v in mots.items():
    t = THEMES.get(v["u"])
    if not t or "!" in v["f"] or "(" in v["f"] or len(m) < 2: continue
    M.append({"id": f"mc-{slug(m)}", "myene": m, "francais": v["f"], "theme": t, "niveau": 1 if len(m) <= 6 else 2, "dialecte": v.get("d") or "",
              "source": v.get("s") or "Cours de Nkala (Ntina, Ogêndo)", "publie": True, **({"illustration": v["i"]} if v.get("i") else {})})
SALLE = {"id": "petits", "titre": "La cour des petits", "description": "Jeux d'enfants pour les 3 à 8 ans : cache-cache, marelle, tam-tam…", "couleur": "#F59E0B", "icone": "etoile", "ordre": 0, "publie": True}
J = [
    ("petits-cache-cache", "Cache-cache des animaux", "memoire", "Les animaux se cachent sous les cartes : retrouve chaque animal et son nom.", ["animaux"], "Retourne deux cartes : le mot et l'animal."),
    ("petits-touche-ton-corps", "Touche ton corps", "relier", "Comme « Jacques a dit » : relie chaque partie du corps à son nom.", ["corps"], "Relie le mot à la partie du corps."),
    ("petits-marelle", "La marelle des nombres", "compter", "Saute de case en case : compte et choisis le bon nombre.", ["nombres"], "Combien y en a-t-il ?"),
    ("petits-au-marche", "Au marché", "relier", "Joue à la marchande : relie chaque aliment à son nom.", ["aliments"], "Relie l'aliment à son nom."),
    ("petits-tam-tam", "Le tam-tam", "rythme", "Écoute le tam-tam et refais le rythme.", [], "Refais le rythme du tam-tam."),
    ("petits-range-la-maison", "Range la maison", "memoire", "Chaque objet à sa place : retrouve les paires de la maison.", ["maison"], "Retourne deux cartes : le mot et l'objet."),
    ("petits-la-famille", "Dînette en famille", "memoire", "Papa, maman, grand-mère… retrouve chaque membre de la famille.", ["famille"], "Retourne deux cartes : le mot et la personne."),
]
JEUX = [{"id": i, "salle_id": "petits", "titre": t, "moteur": m, "description": d, "couleur": "#F59E0B", "duree_s": 0, "mode_enfant": True, "ordre": n + 1, "publie": True,
         **({"theme": th} if th else {}), "consigne": c} for n, (i, t, m, d, th, c) in enumerate(J)]
json.dump({"mots_jeux": M, "salles": [SALLE], "jeux": JEUX}, open(os.path.join(ICI, "lot14_jeux_enfants.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
from collections import Counter
print(len(M), "mots ;", Counter(x["theme"] for x in M), ";", len(JEUX), "jeux")
