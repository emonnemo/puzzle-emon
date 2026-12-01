# Stage 1: Build frontend (Vite) + unified Node backend (esbuild)
FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund

COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
COPY server ./server

ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY}

RUN npm run build && npm run build:server

# Stage 2: Minimal production runtime (serves SPA + REST API + Co-op WebSockets)
FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080
ENV UPLOAD_DIR=/data/uploads
ENV DIST_DIR=/app/dist

# Runtime server only imports `pg` and `ws` (all frontend assets are static in `dist/`)
RUN npm init -y > /dev/null 2>&1 \
  && npm install --omit=dev --no-audit --no-fund pg ws \
  && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/dist-server ./dist-server
COPY --from=builder /app/server/schema.sql ./server/schema.sql

RUN mkdir -p /data/uploads && chown -R node:node /app /data

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist-server/index.mjs"]
