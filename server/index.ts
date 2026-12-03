import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { checkDbHealth, initDatabase, pool } from './db';
import { createCoopWebSocketServer } from './coopHandler';

const PORT = Number(process.env.PORT || 8080);
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(process.cwd(), 'data/uploads'));
const DIST_DIR = path.resolve(process.env.DIST_DIR || path.join(process.cwd(), 'dist'));
const SESSION_COOKIE = 'pe_session';
const SESSION_TTL_DAYS = 30;
const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10MB max for cropped puzzle JPEG payloads

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

function sendJson(res: ServerResponse, status: number, payload: unknown, extraHeaders?: Record<string, string>) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Request payload too large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function hashToken(token: string): string {
  const secret = process.env.SESSION_SECRET || 'puzzle-emon-local-secret';
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

function makeSessionCookieHeader(req: IncomingMessage, token: string, maxAgeSeconds: number): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const isHttps = forwardedProto === 'https';
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

async function getSessionUser(req: IncomingMessage): Promise<AuthUser | null> {
  if (!pool) return null;
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const res = await pool.query(
    `
    select u.id, u.email, u.display_name
    from user_sessions s
    join users u on u.id = s.user_id
    where s.token_hash = $1 and s.expires_at > now()
    limit 1
    `,
    [tokenHash]
  );

  if (res.rowCount === 0) return null;
  const row = res.rows[0];
  return {
    id: row.id as string,
    email: row.email as string,
    displayName: (row.display_name as string) || '',
  };
}

async function createUserSession(req: IncomingMessage, userId: string): Promise<string> {
  if (!pool) throw new Error('Database not available');
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000);
  await pool.query(
    'insert into user_sessions (token_hash, user_id, expires_at) values ($1, $2, $3)',
    [tokenHash, userId, expiresAt.toISOString()]
  );
  return makeSessionCookieHeader(req, rawToken, SESSION_TTL_DAYS * 86400);
}

function generateShareSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 18);
  const rand = crypto.randomBytes(4).toString('hex').slice(0, 6);
  return base ? `${base}-${rand}` : `puzzle-${rand}`;
}

async function serveIndexHtml(res: ServerResponse): Promise<boolean> {
  try {
    let html = await fs.readFile(path.join(DIST_DIR, 'index.html'), 'utf8');
    const runtimeConfig = {
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || '',
      VITE_SUPABASE_ANON_KEY:
        process.env.VITE_SUPABASE_ANON_KEY ||
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
        '',
    };
    if (runtimeConfig.VITE_SUPABASE_URL && runtimeConfig.VITE_SUPABASE_ANON_KEY) {
      const script = `<script>window.__APP_CONFIG__=${JSON.stringify(runtimeConfig).replace(/</g, '\\u003c')};</script>`;
      html = html.replace('</head>', `${script}</head>`);
    }
    const buf = Buffer.from(html, 'utf8');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
    return true;
  } catch {
    return false;
  }
}

async function serveFile(res: ServerResponse, filePath: string, cacheControl: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': cacheControl,
    });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const dbReady = await initDatabase();
  const coop = createCoopWebSocketServer();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = req.method || 'GET';

      // 1. Health Check
      if (pathname === '/api/health' && method === 'GET') {
        const dbHealthy = await checkDbHealth();
        sendJson(res, 200, {
          ok: true,
          mode: 'selfhosted',
          db: dbHealthy,
          rooms: coop.getActiveRoomCount(),
        });
        return;
      }

      // 2. Uploaded puzzle images
      if (pathname.startsWith('/uploads/') && method === 'GET') {
        const filename = path.basename(decodeURIComponent(pathname.slice('/uploads/'.length)));
        if (!/^[a-z0-9._-]+$/i.test(filename)) {
          sendJson(res, 400, { error: 'Invalid filename' });
          return;
        }
        const ok = await serveFile(
          res,
          path.join(UPLOAD_DIR, filename),
          'public, max-age=31536000, immutable'
        );
        if (!ok) sendJson(res, 404, { error: 'Image not found' });
        return;
      }

      // 3. REST API routes (require Postgres)
      if (pathname.startsWith('/api/')) {
        if (!pool || !dbReady) {
          sendJson(res, 503, { error: 'PostgreSQL is not configured on this server.' });
          return;
        }

        // Auth: current user
        if (pathname === '/api/auth/me' && method === 'GET') {
          const user = await getSessionUser(req);
          sendJson(res, 200, { user });
          return;
        }

        // Auth: sign up
        if (pathname === '/api/auth/signup' && method === 'POST') {
          const body = await readJsonBody<{ email?: string; password?: string; displayName?: string }>(req);
          const email = (body.email || '').trim().toLowerCase();
          const password = body.password || '';
          if (!email || !email.includes('@')) {
            sendJson(res, 400, { error: 'Please enter a valid email address.' });
            return;
          }
          if (password.length < 6) {
            sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
            return;
          }

          const existing = await pool.query('select id from users where email = $1', [email]);
          if ((existing.rowCount ?? 0) > 0) {
            sendJson(res, 409, { error: 'An account with this email already exists.' });
            return;
          }

          const passwordHash = hashPassword(password);
          const displayName = (body.displayName || email.split('@')[0] || 'Player').slice(0, 32);
          const inserted = await pool.query(
            'insert into users (email, password_hash, display_name) values ($1, $2, $3) returning id, email, display_name',
            [email, passwordHash, displayName]
          );
          const u = inserted.rows[0];
          const cookie = await createUserSession(req, u.id as string);
          sendJson(
            res,
            201,
            { user: { id: u.id, email: u.email, displayName: u.display_name } },
            { 'Set-Cookie': cookie }
          );
          return;
        }

        // Auth: sign in
        if (pathname === '/api/auth/signin' && method === 'POST') {
          const body = await readJsonBody<{ email?: string; password?: string }>(req);
          const email = (body.email || '').trim().toLowerCase();
          const password = body.password || '';

          const found = await pool.query(
            'select id, email, password_hash, display_name from users where email = $1 limit 1',
            [email]
          );
          if (found.rowCount === 0) {
            sendJson(res, 401, { error: 'Invalid email or password.' });
            return;
          }
          const u = found.rows[0];
          if (!verifyPassword(password, u.password_hash as string)) {
            sendJson(res, 401, { error: 'Invalid email or password.' });
            return;
          }

          const cookie = await createUserSession(req, u.id as string);
          sendJson(
            res,
            200,
            { user: { id: u.id, email: u.email, displayName: u.display_name } },
            { 'Set-Cookie': cookie }
          );
          return;
        }

        // Auth: sign out
        if (pathname === '/api/auth/signout' && method === 'POST') {
          const cookies = parseCookies(req);
          const rawToken = cookies[SESSION_COOKIE];
          if (rawToken) {
            await pool.query('delete from user_sessions where token_hash = $1', [
              hashToken(rawToken),
            ]);
          }
          sendJson(
            res,
            200,
            { ok: true },
            { 'Set-Cookie': makeSessionCookieHeader(req, '', 0) }
          );
          return;
        }

        // Publish a puzzle (auth required)
        if (pathname === '/api/puzzles' && method === 'POST') {
          const user = await getSessionUser(req);
          if (!user) {
            sendJson(res, 401, { error: 'Sign in required to publish puzzles.' });
            return;
          }

          const body = await readJsonBody<{
            title: string;
            aspectRatioId: string;
            difficulty: string;
            cutStyle: string;
            cols: number;
            rows: number;
            seed: number;
            rotationEnabled: boolean;
            faceDownScramble: boolean;
            imageDataUrl: string;
          }>(req);

          const match = (body.imageDataUrl || '').match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
          if (!match) {
            sendJson(res, 400, { error: 'Invalid image payload.' });
            return;
          }
          const ext = match[1].toLowerCase() === 'png' ? 'png' : match[1].toLowerCase() === 'webp' ? 'webp' : 'jpg';
          const imgBuf = Buffer.from(match[2], 'base64');
          if (imgBuf.length > 6 * 1024 * 1024) {
            sendJson(res, 413, { error: 'Cropped image exceeds 6MB limit.' });
            return;
          }

          const shareSlug = generateShareSlug(body.title || 'puzzle');
          const filename = `${shareSlug}.${ext}`;
          await fs.writeFile(path.join(UPLOAD_DIR, filename), imgBuf);

          const inserted = await pool.query(
            `
            insert into puzzles (
              creator_id, share_slug, title, image_filename,
              aspect_ratio_id, difficulty, cut_style, cols, rows, seed,
              rotation_enabled, face_down_scramble, is_public
            )
            values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, true)
            returning id, share_slug
            `,
            [
              user.id,
              shareSlug,
              (body.title || 'Custom Puzzle').slice(0, 80),
              filename,
              body.aspectRatioId,
              body.difficulty,
              body.cutStyle ?? 'classic',
              body.cols,
              body.rows,
              body.seed,
              Boolean(body.rotationEnabled),
              Boolean(body.faceDownScramble),
            ]
          );

          const row = inserted.rows[0];
          sendJson(res, 201, {
            cloudPuzzleId: row.id,
            shareSlug: row.share_slug,
            imageUrl: `/uploads/${filename}`,
          });
          return;
        }

        // Fetch public shared puzzle by slug
        if (pathname.startsWith('/api/puzzles/') && method === 'GET') {
          const shareSlug = decodeURIComponent(pathname.slice('/api/puzzles/'.length));
          const found = await pool.query(
            `
            select id, share_slug, title, image_filename, aspect_ratio_id, difficulty, cut_style,
                   cols, rows, seed, rotation_enabled, face_down_scramble, created_at
            from puzzles
            where share_slug = $1 and is_public = true
            limit 1
            `,
            [shareSlug]
          );
          if (found.rowCount === 0) {
            sendJson(res, 404, { error: 'Shared puzzle not found.' });
            return;
          }
          const p = found.rows[0];
          sendJson(res, 200, {
            cloudPuzzleId: p.id,
            shareSlug: p.share_slug,
            title: p.title,
            aspectRatioId: p.aspect_ratio_id,
            difficulty: p.difficulty,
            cutStyle: p.cut_style ?? 'classic',
            cols: p.cols,
            rows: p.rows,
            seed: Number(p.seed),
            rotationEnabled: p.rotation_enabled,
            faceDownScramble: p.face_down_scramble,
            imageUrl: `/uploads/${p.image_filename}`,
            createdAt: new Date(p.created_at).getTime(),
          });
          return;
        }

        // List user's saved sessions
        if (pathname === '/api/sessions' && method === 'GET') {
          const user = await getSessionUser(req);
          if (!user) {
            sendJson(res, 401, { error: 'Unauthorized' });
            return;
          }

          const resRows = await pool.query(
            `
            select
              s.puzzle_id, s.elapsed_seconds, s.progress_pct, s.surface, s.completed, s.updated_at,
              p.share_slug, p.title, p.image_filename, p.aspect_ratio_id, p.cols, p.rows
            from puzzle_sessions s
            join puzzles p on p.id = s.puzzle_id
            where s.user_id = $1
            order by s.updated_at desc
            `,
            [user.id]
          );

          const sessions = resRows.rows.map((r) => ({
            id: `cloud-${r.puzzle_id}`,
            cloudPuzzleId: r.puzzle_id,
            shareSlug: r.share_slug,
            title: r.title,
            aspectRatioId: r.aspect_ratio_id,
            totalPieces: Number(r.cols) * Number(r.rows),
            progressPct: r.completed ? 100 : Number(r.progress_pct),
            elapsedSeconds: Number(r.elapsed_seconds),
            completed: Boolean(r.completed),
            thumbnailDataUrl: `/uploads/${r.image_filename}`,
            updatedAt: new Date(r.updated_at).getTime(),
            syncSource: 'cloud',
          }));

          sendJson(res, 200, { sessions });
          return;
        }

        // Single session GET / PUT / DELETE by puzzleId
        if (pathname.startsWith('/api/sessions/')) {
          const user = await getSessionUser(req);
          if (!user) {
            sendJson(res, 401, { error: 'Unauthorized' });
            return;
          }
          const puzzleId = decodeURIComponent(pathname.slice('/api/sessions/'.length));

          if (method === 'GET') {
            const found = await pool.query(
              `
              select
                s.puzzle_id, s.cluster_state, s.elapsed_seconds, s.progress_pct,
                s.surface, s.completed, s.updated_at,
                p.share_slug, p.title, p.image_filename, p.aspect_ratio_id,
                p.difficulty, p.cut_style, p.cols, p.rows, p.seed, p.rotation_enabled,
                p.face_down_scramble, p.created_at
              from puzzle_sessions s
              join puzzles p on p.id = s.puzzle_id
              where s.user_id = $1 and s.puzzle_id = $2
              limit 1
              `,
              [user.id, puzzleId]
            );
            if (found.rowCount === 0) {
              sendJson(res, 404, { error: 'Session not found' });
              return;
            }
            const r = found.rows[0];
            sendJson(res, 200, {
              puzzle: {
                cloudPuzzleId: r.puzzle_id,
                shareSlug: r.share_slug,
                title: r.title,
                aspectRatioId: r.aspect_ratio_id,
                difficulty: r.difficulty,
                cutStyle: r.cut_style ?? 'classic',
                cols: r.cols,
                rows: r.rows,
                seed: Number(r.seed),
                rotationEnabled: r.rotation_enabled,
                faceDownScramble: r.face_down_scramble,
                imageUrl: `/uploads/${r.image_filename}`,
                createdAt: new Date(r.created_at).getTime(),
              },
              clusters: r.cluster_state,
              elapsedSeconds: Number(r.elapsed_seconds),
              surface: r.surface,
              completed: Boolean(r.completed),
            });
            return;
          }

          if (method === 'PUT') {
            const body = await readJsonBody<{
              clusters: unknown[];
              elapsedSeconds: number;
              progressPct: number;
              surface: string;
              completed: boolean;
            }>(req);

            await pool.query(
              `
              insert into puzzle_sessions (
                puzzle_id, user_id, cluster_state, elapsed_seconds,
                progress_pct, surface, completed, completed_at, updated_at
              )
              values ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, now())
              on conflict (puzzle_id, user_id) do update set
                cluster_state = excluded.cluster_state,
                elapsed_seconds = excluded.elapsed_seconds,
                progress_pct = excluded.progress_pct,
                surface = excluded.surface,
                completed = excluded.completed,
                completed_at = coalesce(puzzle_sessions.completed_at, excluded.completed_at),
                updated_at = now()
              `,
              [
                puzzleId,
                user.id,
                JSON.stringify(body.clusters || []),
                Math.max(0, Math.floor(body.elapsedSeconds || 0)),
                Math.max(0, Math.min(100, Math.floor(body.progressPct || 0))),
                body.surface || 'oak',
                Boolean(body.completed),
                body.completed ? new Date().toISOString() : null,
              ]
            );

            sendJson(res, 200, { ok: true });
            return;
          }

          if (method === 'DELETE') {
            await pool.query(
              'delete from puzzle_sessions where user_id = $1 and puzzle_id = $2',
              [user.id, puzzleId]
            );
            sendJson(res, 200, { ok: true });
            return;
          }
        }

        sendJson(res, 404, { error: 'API route not found' });
        return;
      }

      // 4. Static Frontend SPA (`dist/`)
      if (method === 'GET' || method === 'HEAD') {
        const safeRel = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
        if (safeRel === '/' || safeRel === '/index.html' || safeRel === 'index.html') {
          const servedRoot = await serveIndexHtml(res);
          if (servedRoot) return;
        }
        const candidate = path.join(DIST_DIR, safeRel);

        const isImmutableAsset = pathname.startsWith('/assets/');
        const served = await serveFile(
          res,
          candidate,
          isImmutableAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
        );
        if (served) return;

        // SPA fallback for `/p/:slug`, `/room/:id`, etc.
        const servedIndex = await serveIndexHtml(res);
        if (servedIndex) return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
    } catch (err) {
      console.error('[Puzzle Emon Server Error]', err);
      if (!res.headersSent) {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Internal server error',
        });
      }
    }
  });

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/ws-coop' || pathname === '/') {
      coop.handleUpgrade(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Puzzle Emon] Server listening on http://0.0.0.0:${PORT}`);
    console.log(`[Puzzle Emon] Co-op WebSocket active at ws://0.0.0.0:${PORT}/ws-coop`);
  });
}

main().catch((err) => {
  console.error('[Puzzle Emon] Fatal startup error:', err);
  process.exit(1);
});
