"""
Service « audio IA » : exécute sur le processeur du serveur les workers écrits pour RunPod Serverless, avec la MÊME interface :

  POST /v2/<point>/run      {"input": {…}}  → {"id", "status": "IN_QUEUE"}
  POST /v2/<point>/runsync  {"input": {…}}  → attend (90 s au plus) puis {"id", "status", "output"…}
  GET  /v2/<point>/status/<id>              → {"id", "status": IN_QUEUE|IN_PROGRESS|COMPLETED|FAILED, "output", "error", "executionTime"}
  GET  /v2/<point>/health                   → {"jobs": {…}, "workers": {"idle", "running"}}
  GET  /sante                               → état (sans jeton)

Points : « whisper » (transcription française horodatée), « seedvc » (conversion de voix). « voicedesign » n'existe pas ici : le modèle
(1,7 milliard de paramètres) dépasse la mémoire du serveur ; l'essai se fait avec des voix de référence du service de voix (Kokoro) ou fournies,
ou sur RunPod. Un travail à la fois (4 cœurs partagés avec l'API et la base), chacun dans son propre processus.
Jeton : « Authorization: Bearer $AUDIO_TOKEN » exigé partout sauf /sante. Écoute seulement sur LISTEN_HOST (passerelle Docker interne).
"""
import json
import os
import queue
import secrets
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOTE = os.environ.get('LISTEN_HOST', '127.0.0.1')
PORT = int(os.environ.get('LISTEN_PORT', '8720'))
JETON = os.environ.get('AUDIO_TOKEN', '')
POINTS = {'whisper': 'handler_asr_whisper', 'seedvc': 'handler_vc_seedvc'}
DELAI_TRAVAIL_S = int(os.environ.get('AUDIO_DELAI_TRAVAIL_S', '1500'))
GARDE_S = 3600
MAX_CORPS = 25 * 1024 * 1024

travaux: dict[str, dict] = {}
file_attente: 'queue.Queue[str]' = queue.Queue()
verrou = threading.Lock()


def executer(tid: str):
    t = travaux[tid]
    t['status'] = 'IN_PROGRESS'
    debut = time.time()
    try:
        p = subprocess.run([sys.executable, 'runner.py', POINTS[t['point']]], input=json.dumps({'input': t['input']}).encode(),
                           capture_output=True, timeout=DELAI_TRAVAIL_S)
        if p.returncode != 0:
            t.update(status='FAILED', error=('arrêté par manque de mémoire (plafond du conteneur) : ' if p.returncode in (-9, 137) else 'échec (code %s) : ' % p.returncode) + p.stderr.decode('utf-8', 'ignore')[-300:])
        else:
            sortie = json.loads(p.stdout.decode('utf-8') or '{}')
            if isinstance(sortie, dict) and sortie.get('error'):
                t.update(status='FAILED', error=str(sortie['error']))
            else:
                t.update(status='COMPLETED', output=sortie)
    except subprocess.TimeoutExpired:
        t.update(status='FAILED', error='délai dépassé (%d s)' % DELAI_TRAVAIL_S)
    except Exception as e:  # noqa: BLE001
        t.update(status='FAILED', error=type(e).__name__ + ': ' + str(e)[:200])
    t['executionTime'] = int((time.time() - debut) * 1000)
    t['input'] = None            # l'audio d'entrée n'est pas gardé
    t['fini'] = time.time()


def ouvrier():
    while True:
        executer(file_attente.get())


def nettoyer():
    now = time.time()
    with verrou:
        for k in [k for k, v in travaux.items() if v.get('fini') and now - v['fini'] > GARDE_S]:
            del travaux[k]


def vue(t: dict) -> dict:
    return {k: v for k, v in {'id': t['id'], 'status': t['status'], 'output': t.get('output'), 'error': t.get('error'),
                              'executionTime': t.get('executionTime')}.items() if v is not None}


class Gestion(BaseHTTPRequestHandler):
    def log_message(self, *a):  # pas de journal des adresses ni des corps
        pass

    def _json(self, code, corps):
        d = json.dumps(corps, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(d)))
        self.end_headers()
        self.wfile.write(d)

    def _autorise(self) -> bool:
        a = self.headers.get('Authorization', '')
        ok = bool(JETON) and secrets.compare_digest(a, 'Bearer ' + JETON)
        if not ok:
            self._json(401, {'error': 'jeton invalide'})
        return ok

    def do_GET(self):
        if self.path == '/sante':
            return self._json(200, {'ok': True, 'points': list(POINTS), 'file': file_attente.qsize(), 'jeton_configure': bool(JETON)})
        if not self._autorise():
            return
        p = self.path.strip('/').split('/')                 # v2 / point / health | status / id
        if len(p) >= 3 and p[0] == 'v2' and p[1] in POINTS:
            if p[2] == 'health':
                c = [t['status'] for t in travaux.values()]
                run = c.count('IN_PROGRESS')
                return self._json(200, {'jobs': {'inQueue': c.count('IN_QUEUE'), 'inProgress': run, 'completed': c.count('COMPLETED'), 'failed': c.count('FAILED')},
                                        'workers': {'idle': 0 if run else 1, 'running': run}})
            if p[2] == 'status' and len(p) == 4 and p[3] in travaux:
                return self._json(200, vue(travaux[p[3]]))
            return self._json(404, {'error': 'travail introuvable'})
        self._json(404, {'error': 'introuvable'})

    def do_POST(self):
        if not self._autorise():
            return
        p = self.path.strip('/').split('/')
        if len(p) != 3 or p[0] != 'v2' or p[2] not in ('run', 'runsync'):
            return self._json(404, {'error': 'introuvable'})
        if p[1] == 'voicedesign':
            return self._json(501, {'error': "VoiceDesign (1,7 Md de paramètres) ne tient pas dans la mémoire du serveur : utiliser une voix de référence du service de voix ou fournie, ou un point d'accès RunPod."})
        if p[1] not in POINTS:
            return self._json(404, {'error': 'point inconnu'})
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_CORPS:
            return self._json(413, {'error': 'demande trop longue'})
        try:
            d = json.loads(self.rfile.read(n) or b'{}')
            entree = d['input']
            assert isinstance(entree, dict)
        except Exception:  # noqa: BLE001
            return self._json(400, {'error': '« input » attendu'})
        nettoyer()
        tid = secrets.token_hex(8)
        travaux[tid] = {'id': tid, 'point': p[1], 'input': entree, 'status': 'IN_QUEUE', 'cree': time.time()}
        file_attente.put(tid)
        if p[2] == 'run':
            return self._json(200, {'id': tid, 'status': 'IN_QUEUE'})
        fin = time.time() + 90
        while time.time() < fin and travaux[tid]['status'] in ('IN_QUEUE', 'IN_PROGRESS'):
            time.sleep(0.5)
        self._json(200, vue(travaux[tid]))


if __name__ == '__main__':
    if not JETON:
        print('AUDIO_TOKEN absent : tout est refusé sauf /sante', flush=True)
    threading.Thread(target=ouvrier, daemon=True).start()
    print(f'audio IA sur {HOTE}:{PORT} ({", ".join(POINTS)})', flush=True)
    ThreadingHTTPServer((HOTE, PORT), Gestion).serve_forever()
