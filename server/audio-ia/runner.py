"""Exécute UN travail dans un processus à part (mémoire rendue à la fin, plantage isolé) :
   python runner.py <module_du_handler>   — lit {"input": …} sur l'entrée standard, écrit la sortie du handler en JSON sur la sortie standard."""
import importlib, json, os, sys

os.environ["DONDO_LOCAL"] = "1"
module = importlib.import_module(sys.argv[1])
job = json.load(sys.stdin)
sys.stdout.write(json.dumps(module.handler(job), ensure_ascii=False))
