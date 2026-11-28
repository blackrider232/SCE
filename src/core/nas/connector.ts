// Client/runtime connector for Synology NAS API, Cloudflare Quick Tunnel discovery,
// Demo memory mode flags, and NAS file uploads. Safe to import in browser and SSR/tests.

export type DemoRole = 'admin' | 'leader' | 'dept_leader' | 'user';

const KEY_JWT = 'sce_nas_jwt_token';
const KEY_CUSTOM_URL = 'sce_nas_custom_url';
const KEY_DEMO_MEMORY = 'sce_demo_memory';
const KEY_DEMO_ROLE = 'sce_demo_role';
const CACHE_TTL_MS = 120_000;
const RETRYABLE_STATUS = new Set([502, 503, 504, 530]);
const VALID_ROLES = new Set<DemoRole>(['admin', 'leader', 'dept_leader', 'user']);

let cachedUrl: string | null = null;
let cachedAt = 0;

function metaEnv(): Record<string, string | undefined> {
  try {
    return ((import.meta as unknown as { env?: Record<string, string | undefined> })?.env ?? {}) as Record<
      string,
      string | undefined
    >;
  } catch {
    return {};
  }
}

function store(): Storage | null {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function basePathPrefix(): string {
  const raw = metaEnv().BASE_URL || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export function githubRepoSlug(): string {
  return metaEnv().VITE_GITHUB_REPO?.trim() || 'blackrider232/SCE';
}

export function normalizeNasUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

export function isDemoMode(): boolean {
  return store()?.getItem(KEY_DEMO_MEMORY) === '1';
}

export function setDemoMode(enabled: boolean): void {
  const s = store();
  if (!s) return;
  if (enabled) s.setItem(KEY_DEMO_MEMORY, '1');
  else s.removeItem(KEY_DEMO_MEMORY);
}

export function getDemoRole(): DemoRole {
  const raw = store()?.getItem(KEY_DEMO_ROLE);
  return raw && VALID_ROLES.has(raw as DemoRole) ? (raw as DemoRole) : 'admin';
}

export function setDemoRole(role: DemoRole): void {
  store()?.setItem(KEY_DEMO_ROLE, role);
}

export function getNasToken(): string | null {
  return store()?.getItem(KEY_JWT) || null;
}

export function setNasToken(token: string | null): void {
  const s = store();
  if (!s) return;
  if (token) s.setItem(KEY_JWT, token);
  else s.removeItem(KEY_JWT);
}

export function getCustomNasUrl(): string | null {
  return normalizeNasUrl(store()?.getItem(KEY_CUSTOM_URL));
}

export function setCustomNasUrl(url: string | null): void {
  const s = store();
  if (!s) return;
  const normalized = normalizeNasUrl(url);
  if (normalized) s.setItem(KEY_CUSTOM_URL, normalized);
  else s.removeItem(KEY_CUSTOM_URL);
  clearNasUrlCache();
}

export function cachedNasUrl(): string | null {
  return getCustomNasUrl() ?? normalizeNasUrl(metaEnv().VITE_NAS_API_URL) ?? cachedUrl;
}

export function clearNasUrlCache(): void {
  cachedUrl = null;
  cachedAt = 0;
}

async function fetchWithTimeout(url: string, timeoutMs: number, init?: RequestInit): Promise<Response> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await fetch(url, { ...init, signal: ctrl?.signal });
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function decodeBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  return Buffer.from(clean, 'base64').toString('utf-8');
}

async function probeLocalNas(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const host = window.location.hostname;
  if ((host !== 'localhost' && host !== '127.0.0.1') || window.location.port === '3010') return null;
  try {
    const res = await fetchWithTimeout('http://localhost:3010/api/health', 1200, { cache: 'no-store' });
    if (res.ok) return 'http://localhost:3010';
  } catch {
    // Ignore local probe failure; continue to tunnel discovery.
  }
  return null;
}

async function readTunnelJsonFromGitHubApi(repo: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${repo}/contents/tunnel-url.json?t=${Date.now()}`,
      3500,
      { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: unknown };
    if (typeof data.content !== 'string') return null;
    const parsed = JSON.parse(decodeBase64Utf8(data.content)) as { url?: unknown };
    return typeof parsed.url === 'string' ? normalizeNasUrl(parsed.url) : null;
  } catch {
    return null;
  }
}

async function readTunnelJsonDirect(url: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(`${url}?t=${Date.now()}`, 3500, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: unknown };
    return typeof data.url === 'string' ? normalizeNasUrl(data.url) : null;
  } catch {
    return null;
  }
}

/**
 * Discovers the active NAS backend base URL in priority order:
 * 1) Custom URL in localStorage, 2) VITE_NAS_API_URL, 3) localhost:3010 in local dev,
 * 4) GitHub Contents API / raw / static `tunnel-url.json`.
 */
export async function discoverNasUrl(forceRefresh = false): Promise<string | null> {
  const custom = getCustomNasUrl();
  if (custom) return custom;

  const envUrl = normalizeNasUrl(metaEnv().VITE_NAS_API_URL);
  if (envUrl) return envUrl;

  if (!forceRefresh && cachedUrl && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedUrl;
  }

  const local = await probeLocalNas();
  if (local) {
    cachedUrl = local;
    cachedAt = Date.now();
    return local;
  }

  const repo = githubRepoSlug();
  const candidates: Array<() => Promise<string | null>> = [
    () => readTunnelJsonFromGitHubApi(repo),
    () => readTunnelJsonDirect(`https://raw.githubusercontent.com/${repo}/main/tunnel-url.json`),
  ];
  if (typeof window !== 'undefined') {
    candidates.push(() => readTunnelJsonDirect(`${basePathPrefix()}tunnel-url.json`));
  }

  for (const probe of candidates) {
    const found = await probe();
    if (found) {
      cachedUrl = found;
      cachedAt = Date.now();
      return found;
    }
  }
  return null;
}

/** Resolves relative `.docx` paths under `public/bieu_mau_goc/` and NAS `/api/storage/files/...` paths. */
export function resolveNasAssetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith('./bieu_mau_goc/') || trimmed.startsWith('/bieu_mau_goc/')) {
    const rel = trimmed.replace(/^\.?\//, '');
    return `${basePathPrefix()}${rel}`;
  }
  if (trimmed.startsWith('/api/storage/files/')) {
    const base = cachedNasUrl();
    return base ? `${base}${trimmed}` : trimmed;
  }
  return trimmed;
}

export class NasRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'NasRequestError';
  }
}

function buildHeaders(extra?: HeadersInit, isFormData = false): Headers {
  const headers = new Headers(extra);
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getNasToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return headers;
}

export async function nasFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const baseUrl = await discoverNasUrl(false);
  if (!baseUrl) {
    throw new NasRequestError(503, 'Không kết nối được tới máy chủ NAS. Hãy kiểm tra Cloudflare Tunnel hoặc cấu hình URL NAS.');
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const doFetch = (targetBase: string) =>
    fetch(`${targetBase}${cleanPath}`, {
      ...init,
      headers: buildHeaders(init.headers, isFormData),
    });

  let res: Response;
  try {
    res = await doFetch(baseUrl);
  } catch (err) {
    if (!getCustomNasUrl()) {
      clearNasUrlCache();
      const refreshed = await discoverNasUrl(true);
      if (refreshed && refreshed !== baseUrl) {
        return doFetch(refreshed);
      }
    }
    throw err;
  }

  if (RETRYABLE_STATUS.has(res.status) && !getCustomNasUrl()) {
    clearNasUrlCache();
    const refreshed = await discoverNasUrl(true);
    if (refreshed && refreshed !== baseUrl) {
      res = await doFetch(refreshed);
    }
  }
  return res;
}

export async function nasFetchJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await nasFetch(path, init);
  let payload: unknown = null;
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    payload = await res.json();
  } else {
    const text = await res.text();
    payload = text ? { message: text } : null;
  }
  if (!res.ok) {
    const msg =
      (payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : null) ||
      (payload && typeof payload === 'object' && 'message' in payload && typeof (payload as { message: unknown }).message === 'string'
        ? (payload as { message: string }).message
        : null) ||
      `Lỗi máy chủ NAS (${res.status})`;
    throw new NasRequestError(res.status, msg, payload);
  }
  return payload as T;
}

export async function uploadNasFile(
  file: File,
  folder: 'dauthau' | 'sukien' = 'dauthau',
): Promise<{ name: string; url: string }> {
  if (isDemoMode()) {
    return {
      name: file.name,
      url: `https://demo-nas.local/files/${folder}/${encodeURIComponent(file.name)}`,
    };
  }
  const fd = new FormData();
  fd.append('file', file);
  const res = await nasFetch(`/api/storage/upload?folder=${encodeURIComponent(folder)}`, {
    method: 'POST',
    body: fd,
  });
  const data = (await res.json().catch(() => null)) as { name?: string; url?: string; error?: string; message?: string } | null;
  if (!res.ok || !data?.url) {
    throw new NasRequestError(
      res.status,
      data?.error || data?.message || `Không tải được tệp lên NAS (${res.status})`,
      data,
    );
  }
  return { name: data.name || file.name, url: data.url };
}
