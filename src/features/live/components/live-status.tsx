'use client';

import { useRouter } from 'next/navigation';
import { Badge, Button } from '@/components/ui';

/** Which dialog of the live screens is open; the dialogs live in LiveScreen so every tab can open them. */
export type LiveOpen = 'scan' | 'walkin' | 'incident' | null;

/** Whether the figures follow the database live; otherwise a quiet "Tải lại số liệu". */
export function LiveStatus({ connected }: { connected: boolean }) {
  const router = useRouter();
  return connected
    ? <Badge tone="emerald">Đang cập nhật trực tiếp</Badge>
    : <Button variant="ghost" icon="refresh" onClick={() => router.refresh()}>Tải lại số liệu</Button>;
}
