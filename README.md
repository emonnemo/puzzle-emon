# Puzzle Emon — 3D Tabletop Jigsaw Game

A tactile 3D physics jigsaw puzzle web game built with React, TypeScript, Three.js / React Three Fiber, and Rapier physics — supporting custom photo upload, real-world puzzle ratios (`50:70`, `70:50`, `50:50`, `30:90`), desktop + phone/tablet touch gestures, accounts & cloud saves, shareable links, and real-time multiplayer co-op.

---

## Self-Hosting with Docker + PostgreSQL (Recommended)

Everything — the built frontend, REST API, authentication, PostgreSQL database, persistent image storage, and real-time Co-op WebSocket server — runs cleanly in two containers on a single port (`8080`).

### 1. Configure Secrets
```bash
cp .env.docker.example .env
# Edit .env and set strong values for POSTGRES_PASSWORD and SESSION_SECRET
# (Generate SESSION_SECRET with: openssl rand -hex 32)
```

### 2. Build & Start
```bash
docker compose up -d --build
```

PostgreSQL schema tables (`users`, `user_sessions`, `puzzles`, `puzzle_sessions`) are created automatically on first startup.

- App URL: `http://<your-server-ip>:8080`
- Health Check: `http://<your-server-ip>:8080/api/health`
- Persistent Volumes:
  - `pg_data` — PostgreSQL database files
  - `puzzle_uploads` — Uploaded cropped puzzle images (`/data/uploads`)

### 3. Reverse Proxy (HTTPS + WebSockets)
If you expose Puzzle Emon behind **Caddy**, HTTPS + WebSockets (`/ws-coop`) work automatically:
```caddyfile
puzzle.yourdomain.com {
    reverse_proxy localhost:8080
}
```

Or with **Nginx**, ensure WebSocket upgrade headers and upload body size are enabled:
```nginx
server {
    server_name puzzle.yourdomain.com;
    client_max_body_size 12M;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

## Local Development

```bash
npm install

# Terminal 1 — Vite frontend (or `npm run dev:lan` to test on your phone over Wi-Fi)
npm run dev

# Terminal 2 — Standalone Co-op WebSocket room server (ws://localhost:8787)
npm run dev:coop
```
