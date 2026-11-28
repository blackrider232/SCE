// Browser-safe stub aliased over '@/core/auth/admin' and '@/core/auth/server' in Vite SPA builds
// so browser Demo bundling never pulls in pg, bcryptjs, or next/headers.

import { newId, type Email, type UserId } from '@/core/brand';
import type { DepartmentName } from '@/core/vocab';

export async function createAuthUser(_input: {
  email: Email;
  password: string;
  fullname: string;
  department: DepartmentName | null;
}): Promise<UserId> {
  return newId<'User'>();
}

export async function requestContext(): Promise<never> {
  throw new Error('requestContext is server-only and unused inside the static SPA bundle.');
}

export async function appContextValue(): Promise<never> {
  throw new Error('appContextValue is server-only and unused inside the static SPA bundle.');
}

export async function loadRequestContext(): Promise<never> {
  throw new Error('loadRequestContext is server-only and unused inside the static SPA bundle.');
}

export async function signOut(): Promise<void> {
  // Handled by signOutSession() in SPA runtime.
}

export async function currentGate(): Promise<never> {
  throw new Error('currentGate is server-only and unused inside the static SPA bundle.');
}

export async function recoveryProofAge(): Promise<number | null> {
  return null;
}

export async function exchangeAuthLink(): Promise<never> {
  throw new Error('exchangeAuthLink is server-only and unused inside the static SPA bundle.');
}
