import type { ReactNode } from 'react';
import { AuthFrame } from '@/components/shell/auth-frame';

// Sign-in screens render before a session exists: no shell, the SCE artwork and the screen's card (AuthFrame).
export const dynamic = 'force-dynamic';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
