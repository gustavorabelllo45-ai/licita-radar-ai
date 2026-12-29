FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/docs/package.json packages/docs/
COPY packages/notify/package.json packages/notify/
COPY packages/sources/package.json packages/sources/
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && npm prune --omit=dev

FROM node:22-slim AS web
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 ARQUIVOS_DIR=/dados
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]

FROM node:22-slim AS worker
WORKDIR /app
# leitura de PDF e OCR em português
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-por && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /dados && chown node /dados
ENV NODE_ENV=production MIGRATIONS_DIR=/app/migrations ARQUIVOS_DIR=/dados
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/worker ./apps/worker
COPY packages/db/migrations ./migrations
USER node
CMD ["node", "apps/worker/dist/main.js"]
