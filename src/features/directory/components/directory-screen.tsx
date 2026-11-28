'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { Button, DataTable, EmptyState, FilterBar, IconButton, MenuButton, RowMenu, downloadBlob, useDialogs, useToast, type Column } from '@/components/ui';
import { useCommand } from '@/core/commands';
import { fileDateStamp } from '@/core/dates';
import { foldVi } from '@/core/text';
import { GUEST_GROUPS, type GuestGroup } from '@/core/vocab';
import type { MasterContact } from '../contract';
import { serializeCsv } from '../domain/csv';
import { CONTACT_CSV_COLUMNS } from '../domain/csv-import';
import { chunkBySize, jsonBytes, sendInChunks } from '../domain/chunks';
import { SAMPLE_CONTACTS } from '../domain/sample-contacts';
import { draftOf } from '../domain/schemas';
import { buildIndex, groupCounts, rankContacts } from '../domain/search';
import { BanquetCell, ContactCell, GroupBadge, NameCell, OrgCell, TitleCell } from './cells';
import { ContactFormDialog } from './contact-form';
import { CsvImportDialog } from './csv-import-dialog';
import { BatchImportDialog, EventPickerDialog, type EventChoice } from './event-import';
import { ResetDialog } from './reset-dialog';

const PAGE = 100;

export interface DirectoryScreenProps {
  contacts: ReadonlyArray<MasterContact>;
  /** directory.admin: add, edit, delete, CSV import, sample data and reset. Everyone else reads, searches, exports and copies into an event. */
  canAdmin: boolean;
  /** Events the actor may add guests to, for the copy. */
  events: ReadonlyArray<EventChoice>;
}

/** The admin screen (m4c §1.1): filter bar, ranked list, add/edit, CSV in and out, bulk actions, copy into an event. */
export function DirectoryScreen({ contacts, canAdmin, events }: DirectoryScreenProps) {
  const run = useCommand();
  const dialogs = useDialogs();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('all');
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<MasterContact | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [pickingEvent, setPickingEvent] = useState(false);
  const [batchEvent, setBatchEvent] = useState<EventChoice | null>(null);
  const [deleting, setDeleting] = useState<{ done: number; total: number } | null>(null);

  // Folded once per list, not per keystroke (m4c B50); the query is deferred so typing never waits for the ranking.
  const index = useMemo(() => buildIndex(contacts), [contacts]);
  const counts = useMemo(() => groupCounts(contacts), [contacts]);
  const query = useDeferredValue(q);
  const found = useMemo(() => rankContacts(index, query, { group: group === 'all' ? 'all' : (group as GuestGroup) }), [index, query, group]);
  const rows = found.items.slice(0, shown);
  const live = useMemo(() => new Set(contacts.map((c) => c.id as string)), [contacts]);
  const picked = useMemo(() => contacts.filter((c) => selected.has(c.id)), [contacts, selected]);
  // A row deleted elsewhere drops out of the selection instead of being sent again.
  const selection = useMemo(() => new Set([...selected].filter((id) => live.has(id))), [selected, live]);

  const remove = async (c: MasterContact) => {
    const ok = await dialogs.confirm({
      title: 'Xóa liên hệ khỏi danh bạ?',
      text: `Bạn có chắc muốn xóa "${c.name}" (${c.organization}) khỏi danh bạ không? Thao tác này không ảnh hưởng đến các sự kiện đã tạo trước đó. Có thể hoàn tác ngay sau khi xóa.`,
      confirmLabel: 'Đồng ý xóa',
      tone: 'danger',
    });
    if (ok) await run('directory.delete', { id: c.id, version: c.version }, { success: 'Đã xóa liên hệ khỏi danh bạ' });
  };
  const removeSelected = async () => {
    const ok = await dialogs.confirm({
      title: `Xóa ${picked.length} liên hệ đã chọn?`,
      text: 'Các liên hệ sẽ bị xóa khỏi danh bạ dùng chung. Khách mời đã nhập vào sự kiện giữ nguyên. Có thể hoàn tác ngay sau khi xóa.',
      confirmLabel: `Xóa ${picked.length} liên hệ`,
      tone: 'danger',
    });
    if (!ok) return;
    const total = picked.length;
    setDeleting({ done: 0, total });
    // A chunk is sized by what its undo carries back: every deleted row, in full.
    const done = await sendInChunks(
      chunkBySize(picked, (c) => jsonBytes({ id: c.id, draft: draftOf(c) })),
      async (chunk, last) =>
        (await run('directory.deleteMany', { items: chunk.map((c) => ({ id: c.id, version: c.version })) }, last ? { success: `Đã xóa ${total} liên hệ khỏi danh bạ` } : {})) !== undefined,
      (n) => setDeleting({ done: n, total }),
    );
    setDeleting(null);
    if (done === total) setSelected(new Set());
    else if (done > 0) toast.warning(`Đã xóa ${done} / ${total} liên hệ. Các liên hệ còn lại chưa bị xóa.`);
  };
  const exportCsv = () => downloadBlob(serializeCsv(rankContacts(index, '').items, CONTACT_CSV_COLUMNS), `DanhBa_KhachMoi_DoanhNghiep_SCE_${fileDateStamp()}.csv`);
  const loadSample = async () => {
    const ok = await dialogs.confirm({
      title: 'Nạp dữ liệu mẫu (giả)?',
      text: `Thêm ${SAMPLE_CONTACTS.length} liên hệ giả (tên có chữ "giả" hoặc "mẫu") để xem thử giao diện. Không có người thật. Liên hệ đã có được giữ nguyên. Có thể hoàn tác ngay.`,
      confirmLabel: 'Nạp dữ liệu mẫu',
      tone: 'primary',
    });
    if (ok) await run('directory.loadSample', {}, { success: 'Đã nạp dữ liệu mẫu (giả) vào danh bạ' });
  };

  const columns: Column<MasterContact>[] = [
    { id: 'org', header: 'Cơ quan / doanh nghiệp & địa chỉ', cell: (c) => <OrgCell c={c} />, sortValue: (c) => foldVi(c.organization), width: 'minmax(14rem, 1.3fr)' },
    { id: 'title', header: 'Chức danh đại biểu', cell: (c) => <TitleCell c={c} />, sortValue: (c) => foldVi(c.title) || '\uffff', width: 'minmax(9rem, 0.9fr)' },
    { id: 'name', header: 'Họ và tên', cell: (c) => <NameCell c={c} />, sortValue: (c) => foldVi(c.name), width: 'minmax(10rem, 1fr)' },
    { id: 'group', header: 'Nhóm đại biểu', cell: (c) => <GroupBadge group={c.group} />, sortValue: (c) => Object.keys(GUEST_GROUPS).indexOf(c.group), hideOnMobile: true, width: '9rem' },
    { id: 'contact', header: 'Điện thoại & email', cell: (c) => <ContactCell c={c} />, hideOnMobile: true, width: '12rem' },
    { id: 'banquet', header: 'Ghi chú lễ tân', cell: (c) => <BanquetCell c={c} />, hideOnMobile: true, width: 'minmax(9rem, 0.9fr)' },
    ...(canAdmin
      ? [{
          id: 'actions', header: 'Thao tác', align: 'right' as const, width: '5.5rem',
          cell: (c: MasterContact) => (
            <div className="flex justify-end gap-1">
              <IconButton icon="pencil" label={`Sửa ${c.name}`} onClick={() => setEditing(c)} />
              <RowMenu label={`Thao tác với ${c.name}`} items={[{ id: 'delete', label: 'Xóa khỏi danh bạ', icon: 'trash', tone: 'danger', onSelect: () => void remove(c) }]} />
            </div>
          ),
        }]
      : []),
  ];

  const filtered = query.trim() !== '' || group !== 'all';
  const groupOptions = [{ value: 'all', label: `Tất cả (${counts.all})` }, ...(Object.keys(GUEST_GROUPS) as GuestGroup[]).map((g) => ({ value: g, label: `${GUEST_GROUPS[g].short} (${counts[g]})` }))];

  // One primary; the imports share one menu; the reset waits at the foot of the list, never beside the primary.
  const trailing = (
    <>
      <Button variant="secondary" icon="file-spreadsheet" disabled={contacts.length === 0} onClick={exportCsv}>Xuất CSV</Button>
      {canAdmin && (
        <MenuButton label="Nhập" icon="upload" items={[
          { id: 'csv', label: 'Nhập từ tệp CSV', icon: 'file-spreadsheet', onSelect: () => setImporting(true) },
          { id: 'sample', label: 'Nạp dữ liệu mẫu (giả)', icon: 'refresh', onSelect: () => void loadSample() },
        ]} />
      )}
      {canAdmin && <Button icon="plus" onClick={() => setEditing('new')}>Thêm liên hệ</Button>}
    </>
  );

  return (
    <div className="space-y-2.5">
      {contacts.length === 0 ? (
        <div className="rounded-card border border-line bg-surface">
          <EmptyState
            icon="contact"
            title="Danh bạ đang trống"
            text={canAdmin ? 'Thêm từng liên hệ, nhập từ tệp CSV, hoặc nạp một ít dữ liệu mẫu (giả) để xem thử.' : 'Quản trị viên chưa nhập liên hệ nào.'}
            action={canAdmin ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" icon="upload" onClick={() => setImporting(true)}>Nhập từ tệp CSV</Button>
                <Button variant="secondary" icon="refresh" onClick={() => void loadSample()}>Nạp dữ liệu mẫu (giả)</Button>
                <Button icon="plus" onClick={() => setEditing('new')}>Thêm liên hệ</Button>
              </div>
            ) : undefined}
          />
        </div>
      ) : (
        <>
          <FilterBar
            compact
            search={{ value: q, onChange: (v) => { setQ(v); setShown(PAGE); }, placeholder: 'Họ tên, chức danh, cơ quan, điện thoại, email...' }}
            filters={[{ id: 'group', label: 'Nhóm khách', value: group, onChange: (v) => { setGroup(v); setShown(PAGE); }, options: groupOptions }]}
            trailing={trailing}
          />
          <DataTable
            rows={rows}
            columns={columns}
            rowKey={(c) => c.id}
            numbered
            stickyHeader
            minWidth="68rem"
            selection={{ selected: selection, onChange: setSelected }}
            toolbar={
              <>
                {found.total > rows.length && selection.size < found.total && <Button variant="ghost" onClick={() => setSelected(new Set([...selection, ...found.items.map((c) => c.id)]))}>Chọn cả {found.total} kết quả</Button>}
                {selection.size > 0 && (
                  <>
                    <Button variant="ghost" onClick={() => setSelected(new Set())}>Bỏ chọn</Button>
                    {canAdmin && (
                      <Button variant="danger" icon="trash" loading={deleting !== null} onClick={() => void removeSelected()}>
                        {deleting && deleting.done > 0 ? `Đang xóa ${deleting.done} / ${deleting.total}` : `Xóa ${selection.size} đã chọn`}
                      </Button>
                    )}
                    <Button variant="secondary" icon="download" onClick={() => setPickingEvent(true)}>Nhập {selection.size} vào sự kiện</Button>
                  </>
                )}
              </>
            }
            empty={{ icon: 'search', title: 'Không tìm thấy liên hệ nào phù hợp.', text: 'Thử từ khóa khác hoặc chọn nhóm khác.' }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-ink-muted" aria-live="polite">Hiển thị {rows.length} / {found.total} liên hệ{filtered ? ` (danh bạ có ${contacts.length})` : ''}</p>
            {found.total > shown && <Button variant="secondary" onClick={() => setShown(shown + PAGE)}>Hiển thị thêm</Button>}
            <span className="flex-1" />
            {canAdmin && <Button variant="ghost" icon="trash" onClick={() => setResetting(true)}>Xóa toàn bộ danh bạ</Button>}
          </div>
        </>
      )}

      {editing && <ContactFormDialog key={editing === 'new' ? 'new' : `${editing.id}@${editing.version}`} contact={editing === 'new' ? null : editing} contacts={contacts} onClose={() => setEditing(null)} />}
      {importing && <CsvImportDialog contacts={contacts} onClose={() => setImporting(false)} />}
      {resetting && <ResetDialog count={contacts.length} onClose={() => setResetting(false)} />}
      {pickingEvent && !batchEvent && (
        <EventPickerDialog events={events} count={selection.size} onClose={() => setPickingEvent(false)} onPick={(id) => setBatchEvent(events.find((e) => e.id === id) ?? null)} />
      )}
      {batchEvent && (
        <BatchImportDialog
          eventId={batchEvent.id}
          eventName={batchEvent.name}
          contacts={contacts}
          initialSelected={[...selection]}
          onClose={() => { setBatchEvent(null); setPickingEvent(false); setSelected(new Set()); }}
        />
      )}
    </div>
  );
}
