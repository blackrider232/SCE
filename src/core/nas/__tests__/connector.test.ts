import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearNasUrlCache,
  discoverNasUrl,
  getCustomNasUrl,
  getDemoRole,
  getNasToken,
  isDemoMode,
  nasFetchJson,
  normalizeNasUrl,
  resolveNasAssetUrl,
  setCustomNasUrl,
  setDemoMode,
  setDemoRole,
  setNasToken,
  uploadNasFile,
} from '../connector';

describe('nas connector', () => {
  beforeEach(() => {
    setCustomNasUrl(null);
    setNasToken(null);
    setDemoMode(false);
    setDemoRole('admin');
    clearNasUrlCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('normalizes and persists custom NAS URL, JWT token, and demo mode flags', () => {
    expect(normalizeNasUrl('https://abc.trycloudflare.com///')).toBe('https://abc.trycloudflare.com');
    expect(normalizeNasUrl('javascript:alert(1)')).toBeNull();
    setCustomNasUrl('https://nas.example.org/api/');
    expect(getCustomNasUrl()).toBe('https://nas.example.org/api');
    setNasToken('jwt-123');
    expect(getNasToken()).toBe('jwt-123');
    setDemoMode(true);
    setDemoRole('dept_leader');
    expect(isDemoMode()).toBe(true);
    expect(getDemoRole()).toBe('dept_leader');
  });

  it('discovers NAS tunnel URL via GitHub Contents API and retries once on 502', async () => {
    const b64 = Buffer.from(JSON.stringify({ url: 'https://fresh-tunnel.trycloudflare.com' }), 'utf8').toString('base64');
    const b64Old = Buffer.from(JSON.stringify({ url: 'https://stale-tunnel.trycloudflare.com' }), 'utf8').toString('base64');

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('http://localhost:3010/api/health')) {
        throw new Error('offline');
      }
      if (url.startsWith('https://api.github.com/repos/blackrider232/SCE/contents/tunnel-url.json')) {
        const count = fetchMock.mock.calls.filter((c) => String(c[0]).includes('api.github.com')).length;
        return new Response(JSON.stringify({ content: count === 1 ? b64Old : b64 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url === 'https://stale-tunnel.trycloudflare.com/api/health') {
        return new Response('Bad Gateway', { status: 502 });
      }
      if (url === 'https://fresh-tunnel.trycloudflare.com/api/health') {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const firstUrl = await discoverNasUrl();
    expect(firstUrl).toBe('https://stale-tunnel.trycloudflare.com');
    const health = await nasFetchJson<{ ok: boolean }>('/api/health');
    expect(health).toEqual({ ok: true });
    expect(resolveNasAssetUrl('/api/storage/files/dauthau/scan.pdf')).toBe(
      'https://fresh-tunnel.trycloudflare.com/api/storage/files/dauthau/scan.pdf',
    );
  });

  it('resolves local .docx template paths and uploads files in demo mode safely', async () => {
    expect(resolveNasAssetUrl('./bieu_mau_goc/01_Ke_hoach/BM01A.docx')).toBe('/bieu_mau_goc/01_Ke_hoach/BM01A.docx');
    setDemoMode(true);
    const f = new File(['%PDF-1.4'], 'Quyet dinh phe duyet.pdf', { type: 'application/pdf' });
    const uploaded = await uploadNasFile(f, 'dauthau');
    expect(uploaded).toEqual({
      name: 'Quyet dinh phe duyet.pdf',
      url: 'https://demo-nas.local/files/dauthau/Quyet%20dinh%20phe%20duyet.pdf',
    });
  });
});
