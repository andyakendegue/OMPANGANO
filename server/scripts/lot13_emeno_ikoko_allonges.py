#!/usr/bin/env python3
"""Lot 13 (demande de Capp, 5 déc. 2026) : Emênô et Ikôkô aussi longs qu'Ogêndo (environ 40 leçons chacun).

Rien n'est inventé (règles de référence v3 § 0.3 et § 13) : chaque phrase vient telle quelle du corpus v3, après la correction
par le dictionnaire de Raponda-Walker v3 (3 déc. 2026) :
- phrases ATTESTÉES seulement (statut « attestee ») des fichiers IMPORT_1 et IMPORT_2 en graphie de Rékanga ; jamais les phrases
  « composées à valider » ;
- proverbes du recueil v3 au statut « lisible » seulement (jamais « OCR à vérifier » ni « fragment ») ;
- lettres de l'écriture commune seulement (aucune lettre hors v3, aucun accent grave) ; la variante est indiquée (champ dialecte)
  quand la phrase n'est pas orungu : le myènè est commun aux six peuples, les mots propres à une variante sont signalés.

Emênô (13-21 ans) : 8 unités de 4 leçons sur la vie de tous les jours. Ikôkô (adultes) : 8 unités de 4 leçons sur la société,
le droit, les métiers, et deux unités de proverbes. Chaque leçon : écouter, comprendre (associer), choisir, remettre en ordre,
compléter, dire. La source reste en interne (champ « source »), jamais affichée à l'élève.
Idempotent : identifiants emeno-u11+ / emeno-l11+ / e2-*, ikoko-u4+ / ikoko-l9+ / k2-*.
"""
import csv, json, os, random, re, unicodedata

ICI = os.path.dirname(os.path.abspath(__file__)); OMP = os.path.abspath(os.path.join(ICI, "..", ".."))
DONDO = os.path.dirname(OMP)
C = os.path.join(OMP, "packages/noyau/contenu")
V3 = os.path.join(DONDO, "17_edition_DONDO_myene/v3_rekanga_2026-11-21")
PHRASES = [os.path.join(V3, "03_phrases", f) for f in ("IMPORT_1_ancien_v3_rekanga_10000.csv", "IMPORT_2_nouveau_v3_rekanga_40125.csv")]
PROVERBES = os.path.join(V3, "04_proverbes/proverbes_DONDO_v3_rekanga.csv")
random.seed(20261205)

# Lettres permises (écriture commune, règles v3 § 2) ; ‘ (indéfini) et tréma tolérés ; aucun accent grave.
LETTRES = set("abcdefghijklmnopqrstuvwxyzêôéïëüäöABCDEFGHIJKLMNOPQRSTUVWXYZÊÔÉ ' ‘’-!?.,")
ABREV = re.compile(r"\b(cl|var|v|n|adj|adv|prép|syn|cf|pl|sg|esp|loc|fig|interj|qqch|qqn)\.", re.I)
DIALECTES = {"orungu": "", "mpongwe": "mpongwe", "galwa": "galwa", "nkomi": "nkomi"}
NOM_VARIANTE = {"mpongwe": "mpongwè", "galwa": "galwa", "nkomi": "nkomi"}


def propre(m, f):
    m, f = unicodedata.normalize("NFC", m.strip()), f.strip()
    if not m or not f or len(f) > 110 or len(m) > 90: return None
    if any(ch not in LETTRES for ch in m.replace("’", "'")): return None
    if ABREV.search(f) or "(" in f or "?" in f[:-1] or ";" in f or "=" in f: return None
    if len(f.split()) < 2 or "«" in f or "qq" in f.lower() or "etc" in f.lower(): return None
    m = m.replace("’", "'")
    if "''" in m or re.search(r"'[^a-zêôéA-Z]", m + " ") and not m.endswith("'"): return None
    jetons = m.split()
    if any(len(t) == 1 and t.isupper() for t in jetons[1:]) or sum(len(t.strip("!?.,")) == 1 for t in jetons) >= 2: return None  # restes d'OCR
    # Un mot seul : seulement avec un sens court et net (pas une définition de dictionnaire à rallonge).
    if len(m.split()) == 1:
        if "," in f or len(f.split()) > 4: return None
        m = m.rstrip(".")
    return m, f[0].upper() + f[1:]


# Phrases écartées par le contrôleur des textes affichés (graphieV3.ts : lettres de l'ancienne écriture dans le sens, termes de
# spécialiste) : fichier écrit par lot13_controle.mts, relu à chaque génération.
EXCLUES = set(json.load(open(os.path.join(ICI, "lot13_exclues.json"), encoding="utf-8"))) if os.path.exists(os.path.join(ICI, "lot13_exclues.json")) else set()


def charger_phrases():
    vus, par_theme = set(), {}
    for chemin in PHRASES:
        for r in csv.DictReader(open(chemin, encoding="utf-8")):
            notes = r["contextNotes"]
            if "statut : attestee" not in notes or "resegmenter" in notes: continue
            d = r["dialect"]
            if d not in DIALECTES: continue
            p = propre(r["myeneText"], r["frenchText"])
            if not p or p[0].lower() in vus or p[0] in EXCLUES: continue
            vus.add(p[0].lower())
            src = notes.split("attestée — ")[-1].split(" — statut")[0][:160] if "attestée — " in notes else notes[:160]
            par_theme.setdefault(r["theme"], []).append({"m": p[0], "f": p[1], "d": DIALECTES[d], "src": src, "id": r["id"]})
    return par_theme


def charger_proverbes():
    out = []
    for r in csv.DictReader(open(PROVERBES, encoding="utf-8"), delimiter=";"):
        if r["statut"].strip() != "lisible" or not r["traduction"].strip(): continue
        m = unicodedata.normalize("NFC", r["texte_original"].strip()).replace("’", "'")
        if any(ch not in LETTRES for ch in m) or len(m) > 120 or m in EXCLUES: continue
        f = r["traduction"].strip()
        d = "mpongwe" if "mpongw" in r["langue"] else ""
        out.append({"m": m, "f": f, "sens": r["sens_ou_equivalent"].strip(), "d": d, "src": f"{r['source']}, {r['reference']} ({r['id']})"})
    return out


E, UNITES, LECONS = [], [], []


def ajouter_lecon(parcours, prefixe_ex, n_unite, n_lecon, ordre, titre, items, intro, rythme):
    """Une leçon de 15 à 20 exercices à partir de 8 à 14 phrases attestées."""
    lid = f"{parcours}-l{n_lecon}"
    LECONS.append({"id": lid, "unite_id": f"{parcours}-u{n_unite}", "titre": titre, "duree_min": 12, "xp": 30, "mode": "tous", "niveau_acces": "libre", "ordre": ordre, "publie": True})
    k = 0

    def ex(type_, item, **champs):
        nonlocal k
        k += 1
        e = {"id": f"{prefixe_ex}-{n_lecon:02d}-{k:02d}", "lecon_id": lid, "type": type_, **champs, "source": item["src"] if item else "Lot 13 (Capp, 5 déc. 2026)", "ordre": k}
        if item and item.get("d"): e["dialecte"] = item["d"]
        E.append(e)

    ex("cours", None, consigne=titre, texte=intro)
    variante = lambda it: f" ({NOM_VARIANTE[it['d']]})" if it.get("d") else ""
    for it in items[:rythme["ecouter"]]:
        ex("ecouter", it, consigne="Écoute et répète.", mot_myene=it["m"], mot_francais=it["f"] + variante(it))
    sens = [it["f"] for it in items]
    for it in items[: rythme["associer"]]:
        autres = random.sample([s for s in sens if s != it["f"]], 3)
        opts = [it["f"]] + autres; random.shuffle(opts)
        ex("associer", it, consigne=f"Que veut dire « {it['m']} » ?", mot_myene=it["m"], options=opts, reponse=it["f"])
    formes = [it["m"] for it in items]
    for it in items[rythme["associer"]: rythme["associer"] + rythme["choix"]]:
        autres = random.sample([s for s in formes if s != it["m"]], 2)
        opts = [it["m"]] + autres; random.shuffle(opts)
        ex("choix", it, consigne=f"Comment dit-on « {it['f'].rstrip('.')} » ?", options=opts, reponse=it["m"])
    longues = [it for it in items if 3 <= len(it["m"].split()) <= 9]
    for it in longues[: rythme["ordre"]]:
        mots = it["m"].split(); melange = mots[:]
        while melange == mots: random.shuffle(melange)
        ex("ordre", it, consigne=f"Remets les mots dans l'ordre : « {it['f'].rstrip('.')} »", options=melange, reponse=it["m"], mot_francais=it["f"])
    tous_mots = sorted({w.strip("!?.,") for it in items for w in it["m"].split() if len(w.strip("!?.,")) > 2})
    for it in [x for x in items if len(x["m"].split()) >= 3][: rythme["trou"]]:
        mots = it["m"].split(); i = max(range(len(mots)), key=lambda j: len(mots[j].strip("!?.,")))
        bon = mots[i].strip("!?.,")
        autres = [w for w in tous_mots if w.lower() != bon.lower()]
        if len(autres) < 2 or len(bon) < 3: continue
        trou = " ".join(mots[:i] + [mots[i].replace(bon, "___")] + mots[i + 1:])
        opts = [bon] + random.sample(autres, 2); random.shuffle(opts)
        ex("trou", it, consigne=f"Complète : « {it['f'].rstrip('.')} »", mot_myene=trou, options=opts, reponse=bon, mot_francais=it["f"])
    for it in items[-rythme["dire"]:]:
        ex("dire", it, consigne=f"Dis « {it['m']} » à voix haute.", mot_myene=it["m"], mot_francais=it["f"])


def construire_parcours(parcours, prefixe_ex, n_unite0, n_lecon0, plan, reserve, rythme, par_lecon):
    n_unite, n_lecon = n_unite0, n_lecon0
    for titre_u, desc_u, themes, intro_u in plan:
        pool = []
        for t in themes: pool += reserve.pop(t, [])
        random.shuffle(pool)
        # orungu d'abord dans chaque leçon quand il y en a
        pool.sort(key=lambda it: it["d"] != "")
        if len(pool) < 4 * par_lecon:
            pool += [reserve["expressions_quotidiennes"].pop() for _ in range(4 * par_lecon - len(pool))]
        UNITES.append({"id": f"{parcours}-u{n_unite}", "parcours_id": parcours, "titre": titre_u, "titre_myene": "", "description": desc_u, "ordre": n_unite, "publie": True})
        for j in range(4):
            items = pool[j * par_lecon:(j + 1) * par_lecon]
            random.shuffle(items)
            ajouter_lecon(parcours, prefixe_ex, n_unite, n_lecon, j + 1, f"{titre_u} ({j + 1})", items, intro_u, rythme)
            n_lecon += 1
        n_unite += 1


def construire_proverbes(n_unite, n_lecon, proverbes, titre_u):
    UNITES.append({"id": f"ikoko-u{n_unite}", "parcours_id": "ikoko", "titre": titre_u, "titre_myene": "", "description": "Des proverbes de nos anciens : ce qu'ils disent, ce qu'ils veulent dire, quand on les emploie.", "ordre": n_unite, "publie": True})
    for j in range(4):
        lot = proverbes[j * 8:(j + 1) * 8]
        if len(lot) < 6: break
        lid = f"ikoko-l{n_lecon}"
        LECONS.append({"id": lid, "unite_id": f"ikoko-u{n_unite}", "titre": f"{titre_u} ({j + 1})", "duree_min": 12, "xp": 30, "mode": "tous", "niveau_acces": "libre", "ordre": j + 1, "publie": True})
        k = 0
        for p in lot:
            k += 1
            e = {"id": f"k2-{n_lecon:02d}-{k:02d}", "lecon_id": lid, "type": "proverbe", "consigne": "Un proverbe", "mot_myene": p["m"], "mot_francais": p["f"],
                 "texte": p["sens"] or "Lis-le à voix haute, puis demande-toi dans quelle situation un ancien le dirait.", "source": p["src"], "ordre": k}
            if p["d"]: e["dialecte"] = p["d"]
            E.append(e)
        sens = [p["f"] for p in lot]
        for p in lot[:6]:
            k += 1
            opts = [p["f"]] + random.sample([s for s in sens if s != p["f"]], 2); random.shuffle(opts)
            e = {"id": f"k2-{n_lecon:02d}-{k:02d}", "lecon_id": lid, "type": "associer", "consigne": f"Que dit ce proverbe : « {p['m']} » ?", "mot_myene": p["m"], "options": opts, "reponse": p["f"], "source": p["src"], "ordre": k}
            if p["d"]: e["dialecte"] = p["d"]
            E.append(e)
        for p in [x for x in lot if 3 <= len(x["m"].split()) <= 9][:3]:
            k += 1
            mots = p["m"].split(); melange = mots[:]
            while melange == mots: random.shuffle(melange)
            e = {"id": f"k2-{n_lecon:02d}-{k:02d}", "lecon_id": lid, "type": "ordre", "consigne": f"Remets le proverbe dans l'ordre : « {p['f'].rstrip('.')} »", "options": melange, "reponse": p["m"], "mot_francais": p["f"], "source": p["src"], "ordre": k}
            if p["d"]: e["dialecte"] = p["d"]
            E.append(e)
        n_lecon += 1
    return n_lecon


EMENO = [
    ("La famille et les jours", "Parler de sa famille et de ce qu'on fait chaque jour.", ["vie_quotidienne_famille"], "Dans ces leçons, des phrases de tous les jours, dites dans nos familles. Écoute, comprends, puis redis-les."),
    ("La maison et le village", "La maison, la cour, le village : les mots et les phrases pour en parler.", ["maison_habitat"], "La maison et le village : construire, habiter, recevoir. Écoute chaque phrase, puis retrouve son sens."),
    ("Le corps et la santé", "Dire où l'on a mal, prendre soin de soi et des autres.", ["sante_corps_spiritualite", "sante_hygiene_soins"], "Le corps, la santé, les soins. Ces phrases servent quand on parle d'un malade, d'un remède, d'une blessure."),
    ("Les animaux et la forêt", "Les bêtes de la forêt et de la savane, la chasse, la nature.", ["chasse_faune_nature"], "La forêt, les animaux, la chasse. Écoute bien : certains mots sont propres à une variante, elle est indiquée."),
    ("La mer, la lagune et la pêche", "La pirogue, le filet, le poisson : la vie au bord de l'eau.", ["peche_navigation"], "Nos peuples vivent au bord de l'eau. Voici les phrases de la pêche et de la navigation."),
    ("Manger et cultiver", "La plantation, la cuisine, le repas.", ["cuisine_agriculture"], "Planter, récolter, cuisiner, partager le repas : écoute et redis ces phrases."),
    ("Le temps qu'il fait", "La pluie, le soleil, les saisons, le jour et la nuit.", ["temps_climat_environnement"], "Le ciel, la pluie, les saisons : les phrases pour parler du temps et de l'environnement."),
    ("Ce que l'on ressent", "Dire sa joie, sa peine, son amour, sa colère, avec respect.", ["emotions_amour", "habillement_parure"], "Dire ce que l'on ressent, et se présenter avec soin devant les autres : des phrases pour les relations de tous les jours."),
]
IKOKO = [
    ("Acheter, vendre, voyager", "Le marché, le commerce, le voyage.", ["commerce_echanges_voyages"], "Le commerce et le voyage : marchander, payer, partir, arriver."),
    ("Apprendre et enseigner", "L'école, le savoir, la transmission.", ["education_enseignement"], "Apprendre et transmettre : les phrases de l'école et de l'enseignement, utiles aux parents et aux maîtres."),
    ("Le mariage et la famille élargie", "Fiançailles, mariage, dot, alliances entre familles.", ["droit_famille_mariage"], "Le mariage et la famille élargie : des phrases sur les alliances, les devoirs et le respect entre familles."),
    ("Clans, histoire et rites", "Les clans, les anciens, les cérémonies.", ["clans_histoire_rites"], "Les clans, l'histoire et les rites : des phrases pour comprendre ce que racontent les anciens."),
    ("Les métiers et les outils", "Fabriquer, réparer, travailler de ses mains.", ["artisanat_outils"], "Les métiers et les outils : la forge, la pirogue, la vannerie, le travail de tous les jours."),
    ("Compter, mesurer, partager", "Les nombres, les mesures, le partage.", ["numeration_mesures", "nature_plantes_pharmacopee"], "Compter, mesurer et partager ; et quelques plantes qui soignent."),
]


def main():
    reserve = charger_phrases()
    proverbes = charger_proverbes()
    random.shuffle(proverbes)
    rythme_e = {"ecouter": 6, "associer": 4, "choix": 3, "ordre": 2, "trou": 2, "dire": 1}
    rythme_k = {"ecouter": 5, "associer": 4, "choix": 3, "ordre": 3, "trou": 2, "dire": 1}
    construire_parcours("emeno", "e2", 11, 11, EMENO, reserve, rythme_e, 12)
    construire_parcours("ikoko", "k2", 4, 9, IKOKO, reserve, rythme_k, 12)
    n = construire_proverbes(10, 9 + 4 * len(IKOKO), proverbes[:32], "La sagesse des proverbes")
    construire_proverbes(11, n, proverbes[32:64], "Les proverbes des anciens")
    U = [u for u in json.load(open(os.path.join(C, "unites.json"), encoding="utf-8")) if u["id"] not in {x["id"] for x in UNITES}] + UNITES
    L = [l for l in json.load(open(os.path.join(C, "lecons.json"), encoding="utf-8")) if l["id"] not in {x["id"] for x in LECONS}] + LECONS
    X = [e for e in json.load(open(os.path.join(C, "exercices.json"), encoding="utf-8")) if not re.match(r"^(e2|k2)-", e["id"])] + E
    for nom, d in (("unites", U), ("lecons", L), ("exercices", X)):
        with open(os.path.join(C, nom + ".json"), "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1); f.write("\n")
    with open(os.path.join(ICI, "lot13_emeno_ikoko.json"), "w", encoding="utf-8") as f:
        json.dump({"unites": UNITES, "lecons": LECONS, "exercices": E}, f, ensure_ascii=False, indent=1)
    from collections import Counter
    c = Counter(l["unite_id"].split("-u")[0] for l in LECONS)
    print(f"Lot 13 : {len(UNITES)} unités, {len(LECONS)} leçons ({dict(c)}), {len(E)} exercices ; proverbes lisibles : {len(proverbes)}")


if __name__ == "__main__":
    main()
