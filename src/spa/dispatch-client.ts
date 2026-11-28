// Client-side replacement for '@/core/commands/dispatch' in the Vite static SPA.
// Routes every command through either the in-browser Demo runtime or the NAS Express RPC API.

import type { CommandId, CommandResult, InputOf, OutputOf } from '@/core/commands';
import { isDemoMode, nasFetchJson } from '@/core/nas/connector';
import { demoDispatch } from './demo-runtime';

export async function dispatch<K extends CommandId>(
  id: K,
  input: InputOf<K>,
): Promise<CommandResult<OutputOf<K>>> {
  if (isDemoMode()) {
    return demoDispatch(id, input);
  }
  return nasFetchJson<CommandResult<OutputOf<K>>>('/api/rpc/dispatch', {
    method: 'POST',
    body: JSON.stringify({ id, input }),
  });
}
