// Minimal browser polyfills loaded first in src/spa/main.tsx for shared isomorphic modules.

interface MiniBuffer extends Uint8Array {
  toString(encoding?: 'hex' | 'utf8' | 'utf-8' | 'base64'): string;
  subarray(start?: number, end?: number): MiniBuffer;
}

function attachBufferMethods(bytes: Uint8Array): MiniBuffer {
  const buf = bytes as MiniBuffer;
  buf.toString = (encoding: 'hex' | 'utf8' | 'utf-8' | 'base64' = 'utf8') => {
    if (encoding === 'hex') {
      let out = '';
      for (const b of bytes) out += b.toString(16).padStart(2, '0');
      return out;
    }
    if (encoding === 'base64') {
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    }
    return new TextDecoder('utf-8').decode(bytes);
  };
  const origSub = Uint8Array.prototype.subarray;
  buf.subarray = function subarray(start?: number, end?: number) {
    return attachBufferMethods(origSub.call(bytes, start, end));
  };
  return buf;
}

if (typeof globalThis !== 'undefined') {
  const g = globalThis as unknown as {
    process?: { env?: Record<string, string | undefined>; cwd?: () => string };
    Buffer?: {
      from(input: string | Uint8Array | ArrayLike<number>, encoding?: string): MiniBuffer;
      alloc(size: number, fill?: number): MiniBuffer;
      isBuffer(val: unknown): boolean;
    };
  };

  if (!g.process) {
    g.process = { env: { NODE_ENV: 'production' }, cwd: () => '/' };
  } else {
    g.process.env ??= { NODE_ENV: 'production' };
    g.process.cwd ??= () => '/';
  }

  if (!g.Buffer) {
    g.Buffer = {
      from(input: string | Uint8Array | ArrayLike<number>, encoding = 'utf8'): MiniBuffer {
        if (typeof input === 'string') {
          if (encoding === 'hex') {
            const clean = input.replace(/\s+/g, '');
            const out = new Uint8Array(Math.floor(clean.length / 2));
            for (let i = 0; i < out.length; i += 1) {
              out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
            }
            return attachBufferMethods(out);
          }
          if (encoding === 'base64') {
            const bin = atob(input.replace(/\s+/g, ''));
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
            return attachBufferMethods(out);
          }
          return attachBufferMethods(new TextEncoder().encode(input));
        }
        return attachBufferMethods(new Uint8Array(input));
      },
      alloc(size: number, fill = 0): MiniBuffer {
        const out = new Uint8Array(size);
        if (fill) out.fill(fill);
        return attachBufferMethods(out);
      },
      isBuffer(val: unknown): boolean {
        return val instanceof Uint8Array;
      },
    };
  }
}

export {};
