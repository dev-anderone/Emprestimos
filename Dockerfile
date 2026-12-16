# SGCD: uma única imagem com a API e o frontend já compilado.

# ---------- 1. Frontend ----------
FROM node:22-alpine AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npx vite build

# ---------- 2. Backend ----------
FROM node:22-alpine AS api
RUN apk add --no-cache openssl
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build

# ---------- 3. Imagem final ----------
FROM node:22-alpine
RUN apk add --no-cache openssl tzdata
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIR=/app/frontend/dist \
    UPLOAD_DIR=/data/uploads
WORKDIR /app/backend
COPY --from=api /app/backend/package*.json ./
COPY --from=api /app/backend/node_modules ./node_modules
COPY --from=api /app/backend/dist ./dist
COPY --from=api /app/backend/prisma ./prisma
COPY --from=web /app/frontend/dist /app/frontend/dist
RUN mkdir -p /data/uploads && chown -R node:node /data /app
USER node
EXPOSE 3000
# Aplica as migrações, garante o Super Administrador e arranca.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/prisma/seed.js && node dist/src/server.js"]
