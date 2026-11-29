# Contexte de build : racine du dépôt (voir docker-compose.yml)
FROM node:22-alpine
WORKDIR /app
# ffmpeg : copie AAC des voix envoyées en WebM (api/src/sons.ts)
RUN apk add --no-cache poppler-utils unzip ffmpeg
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev && npm i --no-save tsx
COPY server ./server
COPY shared ./shared
COPY packages/noyau/src ./packages/noyau/src
# Données JSON lues par le noyau (ex. equipements_logement.json pour les annonces logement)
COPY packages/noyau/contenu ./packages/noyau/contenu
COPY contenu/exemples ./contenu/exemples
COPY src/types ./src/types
RUN chmod -R a+rX /app   # les fichiers copiés depuis un Mac peuvent être en 600
WORKDIR /app/server
ENV NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["npx", "tsx", "api/src/main.ts"]
