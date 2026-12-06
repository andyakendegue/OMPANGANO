"""TON3 (6 déc. 2026) : table « mot -> transcription tonale » pour l'app et l'API, tirée de
_contexte/tons/table_mot_type_tonal_Ambouroue.csv. Lots A et B seulement (décision de Capp : le lot C n'est pas branché
avant sa relecture, TON4). Pas de numéro de page ni d'auteur dans le fichier produit (rien de visible par l'apprenant).
Usage : python3 server/scripts/generer_table_tons.py  (depuis OMPANGANO/)"""
import csv, json, unicodedata, pathlib, re
racine = pathlib.Path(__file__).resolve().parents[2]
src = racine.parent / '_contexte' / 'tons' / 'table_mot_type_tonal_Ambouroue.csv'
dst = racine / 'packages' / 'noyau' / 'src' / 'donnees' / 'tonsAmbouroue.ts'
def cle(g):
    g = unicodedata.normalize('NFD', g.lower()).replace('̀', '').replace('̈', '')
    return unicodedata.normalize('NFC', g).replace("'", '').replace('‘', '').strip()
lignes = []
for r in csv.DictReader(open(src, encoding='utf-8')):
    if r['fiabilite'] not in ('A', 'B'): continue
    g = r['graphie_v3_deduite'].strip()
    tr = unicodedata.normalize('NFC', r['transcription'].strip())
    if not g or not tr or ' ' in g: continue
    tr = tr.replace('phú', 'pʰú').replace('ph', 'pʰ').replace('th', 'tʰ').replace('ʰʰ', 'ʰ')  # « [pʰúphú] » de l'extraction
    api = lambda x: x.replace('ny', 'ɲ').replace('y', 'j')  # notation africaniste de la thèse → API (synthèse : y serait lu ü)
    tr = api(tr)
    lignes.append({'g': cle(g), 'ecrit': g, 'api': tr, 'schema': r['schema_tonal'], 'sens': r['sens'].strip(),
                   'cat': r['categorie'].split(' ')[0], 'fi': r['fiabilite'], 'type': r['type_tonal'] or None,
                   'defini': api(unicodedata.normalize('NFC', r['defini'].strip())) or None})
entete = ('// Généré par server/scripts/generer_table_tons.py depuis _contexte/tons/table_mot_type_tonal_Ambouroue.csv (lots A et B).\n'
          '// Ne pas modifier à la main : corriger le CSV puis relancer. Fiabilité A : type tonal vérifié ; B : extrait et contrôlé par échantillon.\n'
          "import type { EntreeTon } from '../tons';\n\n")
dst.write_text(entete + 'export const TABLE_TONS: EntreeTon[] = ' + json.dumps(lignes, ensure_ascii=False, indent=0).replace('\n', '') + ';\n', encoding='utf-8')
print(len(lignes), 'entrées ->', dst)
