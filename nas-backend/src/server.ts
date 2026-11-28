// Synology NAS backend server for SCE (Procurement + Event Management).
// Serves REST Auth + JWT/TOTP, PostgreSQL-backed Command RPC, Event SSE Realtime,
// local file storage, 5-minute RSVP auto-sync, and Cloudflare Quick Tunnel auto-sync.

import bcrypt from 'bcryptjs';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { existsSync, mkdirSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { Pool } from 'pg';
import { parseUuid, type EventId, type UserId } from '@/core/brand';
import { commandAuditWriter, startSystemRun, systemAuditWriter, systemContext } from '@/core/auth/admin';
import type { Aal } from '@/core/auth';
import { commandLookup, MESSAGES, runCommand } from '@/core/commands/pipeline';
import { featureServers } from '@/features/registry-server';
import { handleCronSync } from '@/features/comms/server';
import { buildNasBootstrap, buildNasRoutePayload, loadNasSession, type NasTokenClaims } from './page-loader';
import { buildOtpAuthUri, generateTotpSecret, otpAuthQrDataUrl, verifyTotpCode } from './totp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (process.env.MFA_ENFORCED !== 'true') {
  process.env.MFA_ENFORCED = 'false';
}

const PORT = Number(process.env.PORT ?? 3010);
const DATABASE_URL = process.env.DATABASE_URL ?? '';
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads'));
const JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
  ? process.env.JWT_SECRET.trim()
  : (() => {
      console.warn('[nas-server] JWT_SECRET is missing or short; using ephemeral secret for this process.');
      return randomBytes(32).toString('hex');
    })();

const lookup = commandLookup(featureServers);

// ---------- Database Bootstrap & Migrations ----------

function resolveSqlDirs(): { bootstrapFile: string; migrationsDir: string } {
  const distSql = path.join(__dirname, 'sql');
  if (existsSync(path.join(distSql, '0000_nas_auth_bootstrap.sql'))) {
    return {
      bootstrapFile: path.join(distSql, '0000_nas_auth_bootstrap.sql'),
      migrationsDir: distSql,
    };
  }
  const repoRoot = path.resolve(__dirname, '../..');
  return {
    bootstrapFile: path.join(repoRoot, 'nas-backend', 'sql', '0000_nas_auth_bootstrap.sql'),
    migrationsDir: path.join(repoRoot, 'supabase', 'migrations'),
  };
}

async function runStartupMigrations(pool: Pool): Promise<void> {
  const { bootstrapFile, migrationsDir } = resolveSqlDirs();
  const conn = await pool.connect();
  try {
    await conn.query('select pg_advisory_lock(8842026)');
    if (existsSync(bootstrapFile)) {
      const bootstrapSql = await readFile(bootstrapFile, 'utf8');
      await conn.query(bootstrapSql);
    }
    const files = (await readdir(migrationsDir))
      .filter((f) => /^\d{4,14}_.*\.sql$/.test(f))
      .sort();
    for (const file of files) {
      const sql = await readFile(path.join(migrationsDir, file), 'utf8');
      await conn.query(sql);
    }
    const mfaFlag = process.env.MFA_ENFORCED === 'true' ? 'on' : 'off';
    await conn.query(`update tcsk.flags set value = $1 where key = 'mfa_enforced'`, [mfaFlag]);

    const adminEmail = process.env.FIRST_ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.FIRST_ADMIN_PASSWORD;
    const adminName = process.env.FIRST_ADMIN_NAME?.trim() || 'Quản trị viên SCE';
    if (adminEmail && adminPassword) {
      const { rows } = await conn.query<{ cnt: number }>('select count(*)::int as cnt from auth.users');
      if ((rows[0]?.cnt ?? 0) === 0) {
        const hash = await bcrypt.hash(adminPassword, 10);
        const meta = JSON.stringify({ fullname: adminName, department: null });
        await conn.query(
          `insert into auth.users (id, email, password_hash, raw_user_meta_data) values ($1::uuid, $2, $3, $4::jsonb)`,
          [randomUUID(), adminEmail, hash, meta],
        );
        console.log(`[nas-server] Seeded initial admin user: ${adminEmail}`);
      }
    }
    console.log(`[nas-server] Applied bootstrap + ${files.length} migrations (mfa_enforced=${mfaFlag}).`);
  } finally {
    await conn.query('select pg_advisory_unlock(8842026)').catch(() => {});
    conn.release();
  }
}

// ---------- SSE Realtime Hub ----------

const sseSubscribers = new Map<string, Set<Response>>();

function addSseClient(channel: string, res: Response): () => void {
  let set = sseSubscribers.get(channel);
  if (!set) {
    set = new Set();
    sseSubscribers.set(channel, set);
  }
  set.add(res);
  return () => {
    set?.delete(res);
    if (set && set.size === 0) sseSubscribers.delete(channel);
  };
}

function broadcastEventChange(commandId: string, input: unknown): void {
  const payload = JSON.stringify({ command: commandId, ts: Date.now() });
  const rec = input && typeof input === 'object' ? (input as Record<string, unknown>) : null;
  const eventId = rec && typeof rec.eventId === 'string' ? rec.eventId : null;
  const targets = new Set<string>(['__all__']);
  if (eventId) targets.add(eventId);
  if (commandId.startsWith('progress.') && rec && typeof rec.id === 'string') {
    targets.add(rec.id);
  }
  for (const ch of targets) {
    const clients = sseSubscribers.get(ch);
    if (!clients) continue;
    for (const client of clients) {
      client.write(`event: change\ndata: ${payload}\n\n`);
    }
  }
}

// ---------- Cloudflare Tunnel Auto-Sync ----------

let currentTunnelUrl: string | null = null;
let currentTunnelUpdatedAt: string | null = null;

async function pushTunnelJsonToGitHub(repo: string, branch: string, token: string, filePath: string, contentObj: object): Promise<void> {
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': 'sce-nas-backend',
    'Content-Type': 'application/json',
  };
  let sha: string | undefined;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
  if (getRes.ok) {
    const existing = (await getRes.json()) as { sha?: string };
    sha = existing.sha;
  }
  const encoded = Buffer.from(`${JSON.stringify(contentObj, null, 2)}\n`, 'utf8').toString('base64');
  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: 'chore: update cloudflare tunnel url [skip ci]',
      content: encoded,
      branch,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => '');
    throw new Error(`GitHub PUT ${filePath} failed (${putRes.status}): ${errText.slice(0, 200)}`);
  }
}

function startTunnelSyncLoop(): void {
  if (process.env.ENABLE_TUNNEL_SYNC === 'false') return;
  const metricsUrl = process.env.CLOUDFLARED_METRICS_URL?.trim() || 'http://cloudflared:2000/metrics';
  const repo = process.env.GITHUB_REPO?.trim() || 'blackrider232/SCE';
  const branch = process.env.GITHUB_BRANCH?.trim() || 'main';
  const token = process.env.GITHUB_TOKEN?.trim() || '';

  const poll = async () => {
    try {
      const res = await fetch(metricsUrl, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) return;
      const text = await res.text();
      const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (!match) return;
      const foundUrl = match[0];
      if (foundUrl === currentTunnelUrl) return;
      currentTunnelUrl = foundUrl;
      currentTunnelUpdatedAt = new Date().toISOString();
      console.log(`[nas-server] Detected Cloudflare Quick Tunnel URL: ${foundUrl}`);
      if (token) {
        const body = { url: foundUrl, updatedAt: currentTunnelUpdatedAt };
        await Promise.all([
          pushTunnelJsonToGitHub(repo, branch, token, 'tunnel-url.json', body),
          pushTunnelJsonToGitHub(repo, branch, token, 'public/tunnel-url.json', body),
        ]);
        console.log(`[nas-server] Synced tunnel URL to ${repo} (${branch}).`);
      }
    } catch {
      // Cloudflared container may still be starting or omitted in local dev.
    }
  };

  setTimeout(() => void poll(), 4000);
  setInterval(() => void poll(), 20_000);
}

// ---------- 5-Minute RSVP Auto-Sync Cron ----------

function startRsvpCronLoop(): void {
  if (process.env.ENABLE_RSVP_CRON === 'false') return;
  const runTick = async () => {
    try {
      const claimed = await startSystemRun('rsvp-sync');
      if (!claimed) return;
      const ctx = await systemContext('rsvp-sync');
      if (!ctx) return;
      const auditWriter = systemAuditWriter('rsvp-sync', ctx.db);
      await handleCronSync({
        ctx,
        sync: (jobCtx, eventId) =>
          runCommand(jobCtx, lookup, 'comms.syncForm', { eventId }, auditWriter) as ReturnType<Parameters<typeof handleCronSync>[0]['sync']>,
      });
    } catch (err) {
      console.warn('[nas-server] rsvp-sync tick error:', err instanceof Error ? err.message : String(err));
    }
  };
  setInterval(() => void runTick(), 5 * 60_000);
}

// ---------- JWT & Express Helpers ----------

function signNasJwt(claims: NasTokenClaims): string {
  return jwt.sign({ sub: claims.sub, email: claims.email, aal: claims.aal }, JWT_SECRET, { expiresIn: '7d' });
}

function readTokenFromRequest(req: Request): NasTokenClaims | null {
  const auth = req.headers.authorization;
  let raw = '';
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    raw = auth.slice(7).trim();
  } else if (typeof req.query.token === 'string') {
    raw = req.query.token.trim();
  }
  if (!raw) return null;
  try {
    const decoded = jwt.verify(raw, JWT_SECRET) as Partial<NasTokenClaims>;
    if (!decoded.sub || typeof decoded.sub !== 'string') return null;
    const aal: Aal = decoded.aal === 'aal2' ? 'aal2' : 'aal1';
    return { sub: decoded.sub, email: typeof decoded.email === 'string' ? decoded.email : '', aal };
  } catch {
    return null;
  }
}

function safeUploadFilename(originalname: string): { display: string; saved: string } {
  const decoded = Buffer.from(originalname || 'tep-dinh-kem', 'latin1').toString('utf8');
  const parsed = path.parse(decoded);
  const ext = parsed.ext.replace(/[^.a-zA-Z0-9_-]/g, '').slice(0, 16);
  const stem = parsed.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'file';
  return {
    display: decoded,
    saved: `${Date.now()}_${randomBytes(4).toString('hex')}_${stem}${ext}`,
  };
}

async function main(): Promise<void> {
  if (!DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is required to start NAS server.');
  }

  mkdirSync(path.join(UPLOAD_DIR, 'dauthau'), { recursive: true });
  mkdirSync(path.join(UPLOAD_DIR, 'sukien'), { recursive: true });

  const pool = new Pool({ connectionString: DATABASE_URL, max: 20 });
  await runStartupMigrations(pool);

  const app = express();
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS ?? 'https://blackrider232.github.io,http://localhost:3000,http://localhost:4173,http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || allowedOrigins.has(origin) || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
          cb(null, true);
        } else {
          cb(null, false);
        }
      },
      credentials: false,
      allowedHeaders: ['Content-Type', 'Authorization'],
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    }),
  );
  app.use(express.json({ limit: '10mb' }));

  // Health & tunnel discovery
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      await pool.query('select 1');
      res.json({ ok: true, db: 'connected', ts: new Date().toISOString(), tunnelUrl: currentTunnelUrl });
    } catch (err) {
      res.status(503).json({ ok: false, db: 'error', message: err instanceof Error ? err.message : 'DB unavailable' });
    }
  });

  app.get('/api/tunnel-url', (_req: Request, res: Response) => {
    res.json({ url: currentTunnelUrl, updatedAt: currentTunnelUpdatedAt });
  });

  // Auth endpoints
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
      return;
    }
    const { rows } = await pool.query<{ id: string; email: string; password_hash: string }>(
      `select id, email, password_hash from auth.users where lower(email) = $1 limit 1`,
      [email],
    );
    const user = rows[0];
    if (!user || !user.password_hash) {
      res.status(401).json({ error: 'Email hoặc mật khẩu không đúng.' });
      return;
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Email hoặc mật khẩu không đúng.' });
      return;
    }
    const factorsRes = await pool.query<{ cnt: number }>(
      `select count(*)::int as cnt from auth.mfa_factors where user_id = $1::uuid and factor_type = 'totp' and status = 'verified'`,
      [user.id],
    );
    const hasVerifiedTotp = (factorsRes.rows[0]?.cnt ?? 0) > 0;
    const token = signNasJwt({ sub: user.id, email: user.email, aal: 'aal1' });
    res.json({ ok: true, token, user: { id: user.id, email: user.email, aal: 'aal1', hasVerifiedTotp } });
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const fullname = typeof req.body?.fullname === 'string' ? req.body.fullname.trim().replace(/\s+/g, ' ') : '';
    const department = typeof req.body?.department === 'string' ? req.body.department.trim() : '';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Email công vụ không hợp lệ.' });
      return;
    }
    if (password.length < 8 || password.length > 72) {
      res.status(400).json({ error: 'Mật khẩu phải từ 8 đến 72 ký tự.' });
      return;
    }
    if (!fullname || fullname.length > 120) {
      res.status(400).json({ error: 'Vui lòng nhập họ và tên hợp lệ.' });
      return;
    }

    const deptRes = await pool.query<{ name: string }>(
      `select name from public.sce_tcsk_departments where name = $1 and self_registerable = true limit 1`,
      [department],
    );
    if (!deptRes.rows[0]) {
      res.status(400).json({ error: 'Vui lòng chọn phòng chuyên môn hợp lệ.' });
      return;
    }

    const existsRes = await pool.query(`select 1 from auth.users where lower(email) = $1 limit 1`, [email]);
    if (existsRes.rows.length > 0) {
      res.status(409).json({ error: 'Email này đã được đăng ký trong hệ thống.' });
      return;
    }

    try {
      const hash = await bcrypt.hash(password, 10);
      const inserted = await pool.query<{ id: string; email: string }>(
        `insert into auth.users (email, password_hash, raw_user_meta_data)
         values ($1, $2, $3::jsonb)
         returning id, email`,
        [email, hash, JSON.stringify({ fullname, department: deptRes.rows[0].name })],
      );
      const createdUser = inserted.rows[0]!;
      const profRes = await pool.query<{ status: string }>(
        `select status from public.sce_tcsk_profiles where id = $1::uuid limit 1`,
        [createdUser.id],
      );
      const status = profRes.rows[0]?.status ?? 'pending';
      if (status === 'active') {
        const token = signNasJwt({ sub: createdUser.id, email: createdUser.email, aal: 'aal1' });
        res.status(201).json({
          ok: true,
          status: 'active',
          token,
          message: 'Đăng ký thành công! Bạn là Quản trị viên đầu tiên của hệ thống.',
        });
        return;
      }
      res.status(201).json({
        ok: true,
        status: 'pending',
        message: 'Đăng ký thành công! Tài khoản đang chờ Quản trị viên phê duyệt trước khi vào hệ thống.',
      });
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code;
      if (code === '23505') {
        res.status(409).json({ error: 'Email này đã được đăng ký trong hệ thống.' });
        return;
      }
      res.status(500).json({ error: 'Không tạo được tài khoản. Vui lòng thử lại.' });
    }
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    const session = await loadNasSession(pool, token);
    res.json({
      gate: session.gate,
      profile: session.actor?.profile ?? null,
      aal: session.actor?.aal ?? null,
      hasVerifiedTotp: session.actor?.hasVerifiedTotp ?? false,
      mfaEnforced: session.mfaEnforced,
    });
  });

  app.post('/api/auth/change-password', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
      return;
    }
    const { rows } = await pool.query<{ password_hash: string }>(
      `select password_hash from auth.users where id = $1::uuid limit 1`,
      [token.sub],
    );
    const row = rows[0];
    if (!row || !(await bcrypt.compare(currentPassword, row.password_hash))) {
      res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
      return;
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query(`update auth.users set password_hash = $1, updated_at = now() where id = $2::uuid`, [hash, token.sub]);
    res.json({ ok: true });
  });

  // TOTP MFA endpoints
  app.get('/api/auth/totp/factors', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Chưa đăng nhập.' });
      return;
    }
    const { rows } = await pool.query<{ id: string; friendly_name: string; created_at: Date | string }>(
      `select id, friendly_name, created_at from auth.mfa_factors
        where user_id = $1::uuid and factor_type = 'totp' and status = 'verified'
        order by created_at asc`,
      [token.sub],
    );
    res.json({
      verified: rows.map((r) => ({
        id: r.id,
        friendlyName: r.friendly_name || null,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      })),
    });
  });

  app.post('/api/auth/totp/enroll', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Chưa đăng nhập.' });
      return;
    }
    const friendlyName = typeof req.body?.friendlyName === 'string' && req.body.friendlyName.trim()
      ? req.body.friendlyName.trim().slice(0, 80)
      : 'Thiết bị xác thực';
    await pool.query(
      `delete from auth.mfa_factors where user_id = $1::uuid and factor_type = 'totp' and status = 'unverified'`,
      [token.sub],
    );
    const factorId = randomUUID();
    const secret = generateTotpSecret();
    const uri = buildOtpAuthUri({ email: token.email || 'user@sce.vn', secret, issuer: 'Sự kiện SCE' });
    await pool.query(
      `insert into auth.mfa_factors (id, user_id, factor_type, status, friendly_name, secret)
       values ($1::uuid, $2::uuid, 'totp', 'unverified', $3, $4)`,
      [factorId, token.sub, friendlyName, secret],
    );
    const qrDataUrl = await otpAuthQrDataUrl(uri).catch(() => null);
    res.json({ factorId, uri, secret, qrDataUrl });
  });

  app.post('/api/auth/totp/verify', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Chưa đăng nhập.' });
      return;
    }
    const factorId = parseUuid<'Factor'>(req.body?.factorId);
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!factorId) {
      res.status(400).json({ error: 'Mã thiết bị TOTP không hợp lệ.' });
      return;
    }
    const { rows } = await pool.query<{ secret: string }>(
      `select secret from auth.mfa_factors where id = $1::uuid and user_id = $2::uuid limit 1`,
      [factorId, token.sub],
    );
    const factor = rows[0];
    if (!factor || !verifyTotpCode(factor.secret, code)) {
      res.status(400).json({ error: 'Mã xác thực 6 số không đúng hoặc đã hết hạn.' });
      return;
    }
    await pool.query(`update auth.mfa_factors set status = 'verified', updated_at = now() where id = $1::uuid`, [factorId]);
    const nextToken = signNasJwt({ sub: token.sub, email: token.email, aal: 'aal2' });
    res.json({ ok: true, token: nextToken });
  });

  app.post('/api/auth/totp/challenge', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Chưa đăng nhập.' });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const { rows } = await pool.query<{ secret: string }>(
      `select secret from auth.mfa_factors where user_id = $1::uuid and factor_type = 'totp' and status = 'verified'`,
      [token.sub],
    );
    if (rows.length === 0) {
      res.status(400).json({ error: 'Tài khoản chưa thiết lập xác thực hai lớp.' });
      return;
    }
    const matched = rows.some((r) => verifyTotpCode(r.secret, code));
    if (!matched) {
      res.status(400).json({ error: 'Mã xác thực 6 số không đúng hoặc đã hết hạn.' });
      return;
    }
    const nextToken = signNasJwt({ sub: token.sub, email: token.email, aal: 'aal2' });
    res.json({ ok: true, token: nextToken });
  });

  app.delete('/api/auth/totp/factors/:id', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    if (!token) {
      res.status(401).json({ error: 'Chưa đăng nhập.' });
      return;
    }
    const factorId = parseUuid<'Factor'>(req.params.id);
    if (!factorId) {
      res.status(400).json({ error: 'Mã thiết bị không hợp lệ.' });
      return;
    }
    await pool.query(`delete from auth.mfa_factors where id = $1::uuid and user_id = $2::uuid`, [factorId, token.sub]);
    res.json({ ok: true });
  });

  // RPC endpoints
  app.get('/api/rpc/bootstrap', async (req: Request, res: Response) => {
    try {
      const token = readTokenFromRequest(req);
      const payload = await buildNasBootstrap(pool, token);
      res.json(payload);
    } catch (err) {
      console.error('[nas-server] bootstrap error:', err);
      res.status(500).json({ error: 'Không tải được dữ liệu khởi tạo hệ thống.' });
    }
  });

  app.post('/api/rpc/page', async (req: Request, res: Response) => {
    try {
      const token = readTokenFromRequest(req);
      const pathname = typeof req.body?.pathname === 'string' ? req.body.pathname : '/';
      const rawSp = req.body?.searchParams && typeof req.body.searchParams === 'object'
        ? (req.body.searchParams as Record<string, unknown>)
        : {};
      const searchParams: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(rawSp)) {
        if (typeof v === 'string') searchParams[k] = v;
      }
      const { status, payload } = await buildNasRoutePayload(pool, token, pathname, searchParams);
      res.status(status).json(payload);
    } catch (err) {
      console.error('[nas-server] page error:', err);
      res.status(500).json({ error: 'Không tải được dữ liệu trang.' });
    }
  });

  app.post('/api/rpc/dispatch', async (req: Request, res: Response) => {
    try {
      const token = readTokenFromRequest(req);
      const session = await loadNasSession(pool, token);
      if (session.gate.kind !== 'ok' || !session.ctx) {
        const msg = session.gate.kind === 'ok' ? MESSAGES.gate.login : MESSAGES.gate[session.gate.kind];
        res.json({ ok: false, kind: 'gate', message: msg });
        return;
      }
      const id = typeof req.body?.id === 'string' ? req.body.id : '';
      const input = req.body?.input;
      const result = await runCommand(
        session.ctx,
        lookup,
        id as never,
        input as never,
        commandAuditWriter(session.ctx.db),
      );
      if (result.ok) {
        broadcastEventChange(id, input);
      }
      res.json(result);
    } catch (err) {
      console.error('[nas-server] dispatch error:', err);
      res.status(500).json({ ok: false, kind: 'unavailable', message: 'Máy chủ NAS gặp lỗi khi xử lý lệnh.' });
    }
  });

  // Realtime SSE stream
  app.get('/api/events/:eventId/stream', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    const session = await loadNasSession(pool, token);
    if (session.gate.kind !== 'ok') {
      res.status(401).end();
      return;
    }
    const rawEventId = String(req.params.eventId ?? '');
    const channel: string = parseUuid<'Event'>(rawEventId) ?? '__all__';
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: ready\ndata: {"channel":"${channel}"}\n\n`);

    const remove = addSseClient(channel, res);
    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      remove();
    });
  });

  // Local NAS Storage (PDF / DOCX / XLSX / Image uploads)
  const storage = multer.diskStorage({
    destination(req, _file, cb) {
      const folder = req.query.folder === 'sukien' ? 'sukien' : 'dauthau';
      const dir = path.join(UPLOAD_DIR, folder);
      mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename(_req, file, cb) {
      const { saved } = safeUploadFilename(file.originalname);
      cb(null, saved);
    },
  });
  const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

  app.post('/api/storage/upload', async (req: Request, res: Response) => {
    const token = readTokenFromRequest(req);
    const session = await loadNasSession(pool, token);
    if (session.gate.kind !== 'ok') {
      res.status(401).json({ error: 'Vui lòng đăng nhập trước khi tải tệp lên NAS.' });
      return;
    }
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Tải tệp lên thất bại.' });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Không nhận được tệp đính kèm.' });
        return;
      }
      const folder = req.query.folder === 'sukien' ? 'sukien' : 'dauthau';
      const { display } = safeUploadFilename(file.originalname);
      res.json({
        ok: true,
        name: display,
        url: `/api/storage/files/${folder}/${encodeURIComponent(file.filename)}`,
        size: file.size,
      });
    });
  });

  app.get('/api/storage/files/:folder/:filename', async (req: Request, res: Response) => {
    const folder = String(req.params.folder ?? '');
    if (folder !== 'dauthau' && folder !== 'sukien') {
      res.status(404).end();
      return;
    }
    const rawName = String(req.params.filename ?? '');
    if (!rawName || rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
      res.status(400).end();
      return;
    }
    const folderRoot = path.resolve(UPLOAD_DIR, folder);
    const target = path.resolve(folderRoot, rawName);
    if (!target.startsWith(`${folderRoot}${path.sep}`)) {
      res.status(403).end();
      return;
    }
    try {
      const info = await stat(target);
      if (!info.isFile()) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Disposition', 'inline');
      res.sendFile(target);
    } catch {
      res.status(404).end();
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[nas-server] SCE NAS API listening on 0.0.0.0:${PORT}`);
    startTunnelSyncLoop();
    startRsvpCronLoop();
  });

  // Unused branded types guard
  void (null as unknown as UserId | EventId | null);
}

main().catch((err) => {
  console.error('[nas-server] Fatal startup error:', err);
  process.exit(1);
});
