// Client-side replacement for '@/core/commands/dispatch' in the Vite static SPA.
// Routes every command through either the in-browser Demo runtime or the NAS Express RPC API.

import type { CommandId, CommandResult, InputOf, OutputOf } from '@/core/commands';
import { isDemoMode, nasFetchJson, NasRequestError } from '@/core/nas/connector';
import { demoDispatch } from './demo-runtime';

export async function dispatch<K extends CommandId>(
  id: K,
  input: InputOf<K>,
): Promise<CommandResult<OutputOf<K>>> {
  if (isDemoMode()) {
    return demoDispatch(id, input);
  }
  try {
    return await nasFetchJson<CommandResult<OutputOf<K>>>('/api/rpc/dispatch', {
      method: 'POST',
      body: JSON.stringify({ id, input }),
    });
  } catch (err) {
    if (err instanceof NasRequestError) {
      const body = err.body as { ok?: unknown; kind?: unknown; message?: unknown } | undefined;
      if (body && body.ok === false && typeof body.kind === 'string' && typeof body.message === 'string') {
        return body as CommandResult<OutputOf<K>>;
      }
      return { ok: false, kind: 'unavailable', message: err.message } as CommandResult<OutputOf<K>>;
    }
    throw err;
  }
}
