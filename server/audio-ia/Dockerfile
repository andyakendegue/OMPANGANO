# Service « audio IA » du serveur : exécute sur PROCESSEUR les workers prévus pour RunPod (Seed-VC, Whisper), derrière la même interface
# que RunPod Serverless (/v2/<point>/run, runsync, status, health). Pour passer plus tard sur RunPod : changer `runpod` et les `ep_…`
# dans la configuration des workflows n8n, et l'identifiant « RunPod API » ; rien d'autre.
FROM python:3.10-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ffmpeg libsndfile1 build-essential curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch==2.4.0 torchvision==0.19.0 torchaudio==2.4.0 --extra-index-url https://download.pytorch.org/whl/cpu
# Seed-VC (GPL-3.0) figé sur un commit ; ses dépendances sans les trois lignes torch (version processeur installée ci-dessus) et sans ce qui
# ne sert qu'à ses écrans de démonstration, à l'entraînement ou aux mesures (gradio, modelscope… : 18 failles connues, code jamais appelé ici).
# Restent à remplacer après un essai avec les vrais poids (LANCEMENT § 9, SEC2) : torch 2.4.0 et transformers 4.46.3.
ARG SEEDVC_COMMIT=51383efd921027683c89e5348211d93ff12ac2a8
RUN git clone https://github.com/Plachtaa/seed-vc.git /opt/seed-vc && git -C /opt/seed-vc checkout $SEEDVC_COMMIT \
 && grep -vE '^(torch|torchvision|torchaudio|gradio|modelscope|FreeSimpleGUI|sounddevice|resemblyzer|jiwer|funasr|python-dotenv|hydra-core)( |==|$)' /opt/seed-vc/requirements.txt > /tmp/req.txt \
 && pip install --no-cache-dir -r /tmp/req.txt 'hydra-core>=1.3.6,<1.4' faster-whisper
# Une bibliothèque manquante arrête la construction ici : l'ancien service continue de tourner
RUN cd /opt/seed-vc && python -c "import inference, hydra, modules.rmvpe, modules.campplus.DTDNN, modules.bigvgan.bigvgan, modules.hifigan.generator, modules.length_regulator, modules.v2.vc_wrapper, faster_whisper"
WORKDIR /app
COPY app.py runner.py commun_audio.py handler_vc_seedvc.py handler_asr_whisper.py ./
# poids téléchargés au premier appel : /opt/seed-vc/checkpoints (Seed-VC) et /hf (Whisper) sont des volumes
RUN useradd -r -u 10002 audioia && mkdir -p /hf /opt/seed-vc/checkpoints && chown -R audioia /hf /opt/seed-vc/checkpoints /app
USER audioia
ENV NUMBA_CACHE_DIR=/tmp/numba MPLCONFIGDIR=/tmp/mpl DONDO_LOCAL=1 SEEDVC_DIR=/opt/seed-vc VC_DELAI_S=1400 VC_FP16=False HF_HOME=/hf WHISPER_DEVICE=cpu WHISPER_COMPUTE=int8 MODELE_WHISPER=small OMP_NUM_THREADS=2 WHISPER_THREADS=2
HEALTHCHECK --interval=60s --timeout=5s CMD curl -fs http://${LISTEN_HOST:-127.0.0.1}:${LISTEN_PORT:-8720}/sante || exit 1
CMD ["python", "-u", "app.py"]
