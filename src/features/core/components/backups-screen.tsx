'use client';

// /admin/backups: manual snapshots, download, and restore (admin + AAL2) with a
// confirm that says what is replaced and what is kept (core B16, B17, B23).

import { Button, DataTable, IconButton, RowMenu, StatusBadge, downloadBlob, useDialogs, useToast, type Column, type RowMenuItem } from '@/components/ui';
import { useCommand } from '@/core/commands';
import { formatVNDate, formatVNTime, todayVN } from '@/core/dates';
import type { BackupSummary } from '../contract';
import { BACKUP_KINDS } from '../domain/labels';

const when = (b: BackupSummary) => formatVNTime(b.createdAt, { withDate: true });

export function BackupsScreen({ backups, canRestore }: { backups: ReadonlyArray<BackupSummary>; canRestore: boolean }) {
  const run = useCommand();
  const dialogs = useDialogs();
  const toast = useToast();

  const create = async () => {
    const note = await dialogs.prompt({
      title: 'Tạo bản sao lưu mới',
      label: 'Ghi chú bản sao lưu',
      defaultValue: `Sao lưu thủ công ngày ${formatVNDate(todayVN())}`,
      required: true,
      confirmLabel: 'Tạo bản sao lưu',
    });
    if (note) await run('core.backups.create', { note }, { success: 'Đã tạo bản sao lưu.' });
  };

  const download = async (b: BackupSummary) => {
    const r = await run('core.backups.download', { id: b.id }, { undoable: false, refresh: false });
    if (!r) return;
    downloadBlob(new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' }), r.fileName);
    toast.success(`Đã tải bản #${b.id} về máy`);
  };

  const restore = async (b: BackupSummary) => {
    const ok = await dialogs.confirm({
      title: `Khôi phục bản #${b.id} (${when(b)})?`,
      text:
        `Toàn bộ sự kiện, tiến độ, khách mời, chỗ ngồi, hiện trường, báo cáo, biểu mẫu, hội trường, tham số và ngày nghỉ sẽ trở về như lúc ${when(b)}. ` +
        'Thay đổi sau thời điểm đó sẽ mất khỏi màn hình. Tài khoản, phân quyền và nhật ký kiểm toán giữ nguyên. ' +
        'Trước khi khôi phục, hệ thống tự tạo một bản sao lưu dữ liệu hiện tại, nên có thể khôi phục ngược lại.',
      confirmLabel: 'Khôi phục',
      tone: 'danger',
    });
    if (ok) await run('core.backups.restore', { id: b.id }, { success: `Đã khôi phục dữ liệu từ bản #${b.id}. Bản dữ liệu trước khi khôi phục nằm đầu danh sách.` });
  };

  const restoreItem = (b: BackupSummary): RowMenuItem =>
    b.format === 2
      ? { id: 'restore', label: 'Khôi phục bản này…', icon: 'undo', tone: 'danger', onSelect: () => void restore(b) }
      : { id: 'restore', label: 'Khôi phục (dùng công cụ chuyển dữ liệu)', icon: 'undo', disabled: true };

  const columns: Column<BackupSummary>[] = [
    {
      id: 'note', header: 'Bản sao lưu',
      cell: (b) => (
        <div className="min-w-0">
          <p className="font-semibold text-ink">{b.note}</p>
          <p className="text-xs tabular-nums text-ink-2">Bản #{b.id}<span className="md:hidden"> · {when(b)}</span></p>
        </div>
      ),
    },
    { id: 'at', header: 'Thời điểm', hideOnMobile: true, sortValue: (b) => b.createdAt, cell: (b) => <span className="tabular-nums">{when(b)}</span> },
    { id: 'kind', header: 'Loại', hideOnMobile: true, cell: (b) => <StatusBadge registry={BACKUP_KINDS} value={b.kind} /> },
    { id: 'by', header: 'Người tạo', hideOnMobile: true, cell: (b) => b.createdByEmail ?? <span className="text-ink-muted">Hệ thống</span> },
    {
      id: 'actions', header: 'Thao tác', align: 'right',
      cell: (b) => (
        <div className="flex items-center justify-end gap-1">
          <IconButton icon="download" label={`Tải bản #${b.id} về máy (JSON)`} onClick={() => void download(b)} />
          {canRestore && <RowMenu label={`Thao tác với bản #${b.id}`} items={[restoreItem(b)]} />}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-ink-2">
          Bản sao lưu gồm dữ liệu nghiệp vụ, tham số và ngày nghỉ; không gồm tài khoản và nhật ký kiểm toán.
          {canRestore ? ' Khôi phục ở menu thao tác của từng bản.' : ' Chỉ Quản trị viên đã bật xác thực hai lớp mới khôi phục được.'}
        </p>
        <Button icon="plus" onClick={() => void create()}>Tạo bản sao lưu</Button>
      </div>
      <DataTable
        rows={backups}
        columns={columns}
        rowKey={(b) => String(b.id)}
        empty={{ icon: 'cloud', title: 'Chưa có bản sao lưu nào', text: 'Nên tạo một bản trước mỗi đợt cập nhật dữ liệu sự kiện lớn.' }}
      />
    </div>
  );
}
