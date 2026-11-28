'use client';

import { Fragment } from 'react';
import { Nd30Header, PrintPage, SignatureBlock } from '@/components/ui';
import type { IsoDate } from '@/core/brand';
import { formatVNDate } from '@/core/dates';
import { formatVnd } from '@/core/text';
import type { BiddingData } from '../contract';
import { NO_FILTER, buildBoard, filterBoard } from '../domain/board';
import { PACKAGE_STATE } from '../domain/schedule';

const th = 'border border-paper-ink px-1.5 py-1 font-bold';
const td = 'border border-paper-ink px-1.5 py-1 align-top';
const money = (v: number | null) => (v === null ? '' : formatVnd(v as never));

/** "Báo cáo tình hình đấu thầu" on A4 landscape: every running mission, its packages, where each stands and what is late. */
export function PrintBiddingReport({ data, today }: { data: BiddingData; today: IsoDate }) {
  const board = filterBoard(buildBoard(data, today), NO_FILTER);
  const offsets = board.reduce<number[]>((acc, m, i) => [...acc, i === 0 ? 0 : acc[i - 1]! + board[i - 1]!.packages.length], []);
  const pkgs = board.flatMap((m) => m.packages);
  const count = (s: keyof typeof PACKAGE_STATE) => pkgs.filter((p) => p.progress.state === s).length;
  return (
    <PrintPage size="A4" orientation="landscape" margins="nd30">
      <Nd30Header issuer="trung_tam" documentNumber="Số: ..... /BC-SCE" date={today} />
      <h1 className="mt-2 text-center text-print-lg font-bold uppercase">Báo cáo tình hình thực hiện công tác đấu thầu</h1>
      <p className="mb-2 text-center text-print-sm italic">Tính đến ngày {formatVNDate(today)}</p>
      <p className="mb-3 text-print-sm">
        Tổng số {board.length} nhiệm vụ, {pkgs.length} gói thầu: {count('done')} đã hoàn thành, {count('doing') + count('soon')} đang thực hiện, {count('overdue')} chậm tiến độ.
      </p>
      <table className="w-full border-collapse text-print-xs">
        <thead>
          <tr>{['STT', 'Nhiệm vụ, gói thầu', 'Phụ trách', 'Giá dự toán', 'Giá trúng thầu', 'Tiến độ', 'Công việc đang thực hiện', 'Hạn chót', 'Trạng thái', 'Ghi chú'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {board.map((m, mi) => (
            <Fragment key={m.mission.id}>
              <tr className="break-inside-avoid">
                <td className={`${td} font-bold`} colSpan={10}>{m.mission.name} (hạn {formatVNDate(m.mission.deadline)}; {m.packages.length} gói thầu)</td>
              </tr>
              {m.packages.map((v, vi) => {
                const cur = v.progress.state === 'done' ? null : v.progress.current;
                return (
                  <tr key={v.pkg.id} className="break-inside-avoid">
                    <td className={`${td} text-center`}>{offsets[mi]! + vi + 1}</td>
                    <td className={td}>{v.pkg.name}<br /><span className="italic">{v.pkg.processTitle}</span></td>
                    <td className={td}>{v.pkg.ownerName}</td>
                    <td className={`${td} text-right`}>{money(v.pkg.budget)}</td>
                    <td className={`${td} text-right`}>{money(v.pkg.winningBid)}{v.pkg.contractor && <><br />{v.pkg.contractor}</>}</td>
                    <td className={`${td} text-center`}>{v.progress.done}/{v.progress.total}</td>
                    <td className={td}>{cur?.name ?? ''}</td>
                    <td className={`${td} text-center`}>{cur ? formatVNDate(cur.deadline) : ''}</td>
                    <td className={td}>{PACKAGE_STATE[v.progress.state].label}</td>
                    <td className={`${td} whitespace-pre-line`}>{v.pkg.note}</td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
      {board.length === 0 && <p className="mt-2 text-center italic">Chưa có nhiệm vụ đấu thầu nào đang triển khai.</p>}
      <SignatureBlock left={{ title: 'Người lập báo cáo' }} right={{ title: 'Giám đốc Trung tâm', note: '(Ký duyệt, đóng dấu)' }} />
    </PrintPage>
  );
}
