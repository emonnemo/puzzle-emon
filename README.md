# Puzzle Emon — 3D Tabletop Jigsaw Game

A tactile 3D physics jigsaw puzzle web game built with React, TypeScript, Three.js / React Three Fiber, and Rapier physics — supporting custom photo upload, real-world puzzle ratios (`50:70`, `70:50`, `50:50`, `30:90`), desktop + phone/tablet touch gestures, accounts & cloud saves, shareable links, and real-time multiplayer co-op.

---

## Deploy to GCP Cloud Run (Singapore — Single Container, Auto HTTPS + Co-op)

One Cloud Run container serves both the 3D frontend **and** real-time Co-op WebSockets (`/ws-coop`) over automatic HTTPS (`https://puzzle-emon-xxx.asia-southeast1.run.app`), scaling to zero when idle and waking in ~2 seconds.

### Option A: One-Command Deploy from Your Terminal
Make sure [Google Cloud CLI (`gcloud`)](https://cloud.google.com/sdk/docs/install) is installed and logged in (`gcloud auth login`):
```bash
./scripts/deploy-cloudrun.sh YOUR_GCP_PROJECT_ID asia-southeast1
```
*(Uses `--max-instances=1` and `--timeout=3600` so all friends joining a room code land on the same live Co-op instance for up to 60 minutes per connection, and `--min-instances=0` to stay on the free tier.)*

### Option B: Auto-Deploy on Push via GitHub Actions
1. In GCP Console → **IAM & Admin → Service Accounts**, create a service account with roles:
   - `Cloud Run Admin`
   - `Cloud Build Editor`
   - `Artifact Registry Administrator`
   - `Service Account User`
   - `Storage Admin` *(for Cloud Build source upload)*
2. Create a JSON key for that service account.
3. In your GitHub repo **Settings → Secrets and variables → Actions**:
   - **Variables**: add `GCP_PROJECT_ID` = your GCP project ID *(optional: `GCP_REGION` = `asia-southeast1`)*
   - **Secrets**: add `GCP_SA_KEY` = paste the service account JSON key
4. Push to `main` (or trigger **Deploy to GCP Cloud Run** in the **Actions** tab).

---

## Self-Hosting with Docker + PostgreSQL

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
