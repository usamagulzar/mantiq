# Build from the REPO ROOT so the shared wasm/ folder is available:
#   docker build -f api/Dockerfile -t mantiq-api .
FROM node:22-alpine
WORKDIR /app
COPY api/package*.json ./
RUN npm ci --omit=dev
COPY api/src ./src
COPY api/public ./public
COPY wasm ./wasm
ENV NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node", "src/server.js"]
