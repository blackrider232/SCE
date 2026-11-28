'use client';

// "Điều hành ngày sự kiện" (m5 §1.1): the offline notice every live sub-tab
// shares, then the sub-tab's own toolbar and content. Each figure sits on the
// tab it belongs to (ui-rules L3). The event header, switcher and sub-tab bar
// belong to the event layout (ui-rules 15).

import { useState } from 'react';
import { Alert, useEventChanges, useOnline, useSubTabCount } from '@/components/ui';
import { isOpenIncident } from '../domain/incidents';
import type { LiveScreenData, LiveTab } from '../domain/screen';
import { CheckinDesk } from './checkin-desk';
import { DeskProvider } from './desk-actions';
import { DutyRoster } from './duty-roster';
import { IncidentDialog, IncidentLog } from './incident-log';
import type { LiveOpen } from './live-status';
import { ScanDialog } from './scan-dialog';
import { SeatMonitor } from './seat-monitor';
import { WalkInDialog } from './walk-in-dialog';

const LIVE_TABLES = ['sce_tcsk_checkins', 'sce_tcsk_guests', 'sce_tcsk_seat_assignments', 'sce_tcsk_duty_staff', 'sce_tcsk_incidents'] as const;

const NO_WRITES: LiveScreenData['can'] = { checkIn: false, manage: false, walkIn: false };

export function LiveScreen({ data: loaded, tab }: { data: LiveScreenData; tab: LiveTab }) {
  const online = useOnline();
  // Offline, the sub-tabs render as for a reader: no row writes until the network is back.
  const data = online ? loaded : { ...loaded, can: NO_WRITES };
  const { event } = data;
  const { connected } = useEventChanges(event.id, LIVE_TABLES);
  const [open, setOpen] = useState<LiveOpen>(null);
  const openIncidents = loaded.incidents.filter(isOpenIncident).length;
  useSubTabCount('incidents', openIncidents > 0 ? openIncidents : null);

  return (
    <DeskProvider eventId={event.id} hall={data.hall} online={online}>
      <div className="space-y-4">
        {!online && (
          <Alert tone="warning" title="Ngoại tuyến">
            Mất kết nối mạng. Check-in, tiếp nhận khách, phân công trực và báo sự cố tạm khóa cho đến khi có mạng lại; chưa có thao tác nào được lưu khi ngoại tuyến.
          </Alert>
        )}

        {tab === 'checkin' && <CheckinDesk data={data} can={loaded.can} online={online} onOpen={setOpen} />}
        {tab === 'duty' && <DutyRoster data={data} connected={connected} />}
        {tab === 'incidents' && <IncidentLog data={data} can={loaded.can} online={online} connected={connected} onReport={() => setOpen('incident')} />}
        {tab === 'monitor' && <SeatMonitor data={data} connected={connected} />}
      </div>

      <ScanDialog open={open === 'scan'} onClose={() => setOpen(null)} />
      {open === 'walkin' && <WalkInDialog data={data} onClose={() => setOpen(null)} />}
      {open === 'incident' && <IncidentDialog eventId={event.id} incident={null} onClose={() => setOpen(null)} />}
    </DeskProvider>
  );
}
