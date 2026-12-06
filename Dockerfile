FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js rooms.js judge.js judge-model.js open-category.js engine.js puzzle-data.js index.html style.css app.js art.js party.html party.js party.css ./
COPY training/weights.json training/catalog.json ./training/
COPY assets ./assets
ENV HOST=0.0.0.0 PORT=4173 FATHOM_DATA_DIR=/app/data
RUN mkdir -p /app/data && chown node /app/data
VOLUME /app/data
EXPOSE 4173
USER node
CMD ["node", "server.js"]
