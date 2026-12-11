# MINION ARENA 350 — imagen para hosting (Render, Docker, VPS)
FROM node:22-alpine

WORKDIR /app

# El servidor sirve el frontend desde la carpeta padre y el WebSocket en /ws.
COPY . .

WORKDIR /app/server
ENV NODE_ENV=production
RUN npm ci --omit=dev && mkdir -p data && chown -R node:node /app

USER node

ENV PORT=8080
ENV HOST=0.0.0.0
EXPOSE 8080

CMD ["node", "server.js"]
