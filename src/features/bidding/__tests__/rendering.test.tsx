import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Instant, IsoDate, SafeUrl, UserId, Version } from '@/core/brand';
import { renderUi, withAppContext } from '@/components/ui/__tests__/helpers';
import type { BidPackage, BidStep, BiddingData, LegalDoc, LegalDocId, Mission, MissionId, PackageId, ProcessId, ProcessTemplate, StepId } from '../contract';
import { BiddingBoard } from '../components/bidding-board';
import { LegalScreen } from '../components/legal-screen';
import { PrintBiddingReport } from '../components/print-report';
import { ProcessesScreen } from '../components/processes-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/bidding' }));
const dispatch = vi.hoisted(() => vi.fn(async () => ({ ok: true, value: [], unaudited: null })));
vi.mock('@/core/commands/dispatch', () => ({ dispatch }));

const TODAY = '2026-11-06' as IsoDate;
const ME = '11111111-1111-4111-8111-111111111111' as UserId;
const OTHER = '22222222-2222-4222-8222-222222222222' as UserId;
const XSS = '<img src=x onerror="window.__pwned=1">';
const M = '00000000-0000-4000-8000-000000000001' as MissionId;
const USER_PERMS = { manageAll: false, work: true, readActivity: false, departmentScope: null, ownerScope: null };

const mission: Mission = {
  id: M, name: `Mua sắm CNTT ${XSS}`, deadline: '2027-06-30' as IsoDate, ownerUserId: ME, ownerName: 'Nguyễn Văn An', department: null, completed: false, updatedAt: '' as Instant, version: 1 as Version,
};
let n = 0;
const pkg = (over: Partial<BidPackage> = {}): BidPackage => ({
  id: `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as PackageId, missionId: M, name: 'Gói', processTitle: 'Chỉ định thầu', biddingMethod: 'Chỉ định thầu rút gọn', contractType: 'Trọn gói', eventId: null,
  startDate: TODAY, ownerUserId: ME, ownerName: 'Nguyễn Văn An', department: null, budget: null, winningBid: null, contractor: '', contractDate: null, note: '', completed: false, archived: false, archivedAt: null,
  updatedAt: '' as Instant, version: 1 as Version, ...over,
});
const step = (p: BidPackage, name: string, deadline: string, completed = false, over: Partial<BidStep> = {}): BidStep => ({
  id: `20000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as StepId, packageId: p.id, sort: n, name, deadline: deadline as IsoDate, days: 1, dayType: 'workday', completed,
  completedByName: completed ? 'Nguyễn Văn An' : '', completedAt: null, links: [], subTasks: [], templateForm: null, templateStepUid: null, isCustom: false, version: 1 as Version, ...over,
});

describe('Nhiệm vụ & gói thầu', () => {
  const onTime = pkg({ name: 'Mua máy tính' });
  const late = pkg({ name: XSS, ownerUserId: OTHER, ownerName: 'Trần Thị Bình', note: 'Chờ thẩm định' });
  const data: BiddingData = {
    missions: [mission],
    packages: [onTime, late],
    steps: [step(onTime, 'Lập dự toán', '2026-11-30'), step(late, 'Thẩm định giá', '2026-11-02', true), step(late, 'Tờ trình KHLCNT', '2026-11-04')],
    processes: [],
  };

  it('opens a mission with a late package, lists the late one first and renders hostile text as text', () => {
    renderUi(withAppContext(<BiddingBoard data={data} today={TODAY} me={{ id: ME, name: 'Nguyễn Văn An' }} perms={USER_PERMS} officers={[]} />));
    expect(document.querySelector('img, script')).toBeNull();
    expect(screen.getByRole('region', { name: 'Số liệu đấu thầu' })).toHaveTextContent('Chậm tiến độ1');
    const panel = screen.getByRole('region', { name: mission.name });
    expect(within(panel).getByText('1 gói chậm tiến độ')).toBeInTheDocument();
    const rows = within(panel).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent(XSS);
    expect(rows[0]).toHaveTextContent('Đang ở: Tờ trình KHLCNT');
    expect(rows[1]).toHaveTextContent('Mua máy tính');
  });

  it("shows a chuyên viên the steps of someone else's package read-only, and their own as checkboxes", async () => {
    const { user } = renderUi(withAppContext(<BiddingBoard data={data} today={TODAY} me={{ id: ME, name: 'Nguyễn Văn An' }} perms={USER_PERMS} officers={[]} />));
    await user.click(screen.getByRole('button', { name: `Mở gói thầu ${XSS}` }));
    expect(screen.queryByRole('checkbox', { name: 'Tờ trình KHLCNT' })).not.toBeInTheDocument();
    expect(screen.getByText('Tờ trình KHLCNT')).toBeInTheDocument();
    expect(screen.getByText('Chờ thẩm định')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mở gói thầu Mua máy tính' }));
    await user.click(screen.getByRole('checkbox', { name: 'Lập dự toán' }));
    expect(dispatch).toHaveBeenCalledWith('bidding.steps.setCompleted', expect.objectContaining({ completed: true }));
  });

  it('prompts for a signed PDF scan when completing a step that has a templateForm without PDF', async () => {
    const withFormPkg = pkg({ name: 'Gói có biểu mẫu' });
    const withFormStep = step(withFormPkg, 'Lập tờ trình', '2026-11-04', false, {
      templateForm: { name: 'BM01A.docx', url: './bieu_mau_goc/01/BM01A.docx' as SafeUrl },
    });
    const { user } = renderUi(
      withAppContext(
        <BiddingBoard
          data={{ missions: [mission], packages: [withFormPkg], steps: [withFormStep], processes: [] }}
          today={TODAY}
          me={{ id: ME, name: 'Nguyễn Văn An' }}
          perms={USER_PERMS}
          officers={[]}
        />,
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Mở gói thầu Gói có biểu mẫu' }));
    await user.click(screen.getByRole('checkbox', { name: 'Lập tờ trình' }));
    expect(screen.getByRole('dialog', { name: 'Đính kèm bản scan PDF để hoàn thành bước' })).toBeInTheDocument();
  });

  it('narrows to late packages from the figure', async () => {
    const { user } = renderUi(withAppContext(<BiddingBoard data={data} today={TODAY} me={{ id: ME, name: 'Nguyễn Văn An' }} perms={USER_PERMS} officers={[]} />));
    await user.click(within(screen.getByRole('region', { name: 'Số liệu đấu thầu' })).getByRole('button', { name: /Chậm tiến độ/ }));
    const panel = screen.getByRole('region', { name: mission.name });
    expect(within(panel).getAllByRole('listitem').filter((li) => li.closest('ol') === null)).toHaveLength(1);
    expect(panel).not.toHaveTextContent('Mua máy tính');
  });
});

describe('Quy trình mẫu', () => {
  const process: ProcessTemplate = {
    id: '30000000-0000-4000-8000-000000000001' as ProcessId, key: 'chi_dinh_thau', title: 'Chỉ định thầu', sort: 10, updatedAt: '' as Instant, version: 1 as Version,
    steps: [
      { name: 'Lập kế hoạch', days: 1, dayType: 'workday', templateForm: { name: 'Mẫu kế hoạch', url: 'https://docs.google.com/document/d/abc/edit' as SafeUrl } },
      { name: 'Ký hợp đồng', days: 3, dayType: 'calendar', templateForm: null },
    ],
  };
  it('lists the steps with their norms and forms; only administrators edit or sync', () => {
    const { unmount } = renderUi(<ProcessesScreen processes={[process]} packages={[pkg()]} canManage={false} />);
    const detail = screen.getByRole('region', { name: 'Chỉ định thầu' });
    expect(detail).toHaveTextContent('1 ngày làm việc + 3 ngày');
    expect(within(detail).getByRole('link', { name: /Tải Mẫu kế hoạch/ })).toHaveAttribute('href', 'https://docs.google.com/document/d/abc/export?format=docx');
    expect(screen.queryByRole('button', { name: 'Sửa quy trình' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đồng bộ sang gói thầu' })).not.toBeInTheDocument();
    unmount();
    renderUi(<ProcessesScreen processes={[process]} packages={[pkg()]} canManage />);
    expect(screen.getByRole('button', { name: 'Sửa quy trình' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đồng bộ sang gói thầu' })).toBeInTheDocument();
  });
});

describe('Văn bản pháp lý', () => {
  const doc: LegalDoc = {
    id: '40000000-0000-4000-8000-000000000001' as LegalDocId, category: 'thamkhao', number: '22/2023/QH15', title: 'Luật Đấu thầu', sort: 10, updatedAt: '' as Instant, version: 1 as Version,
    links: [{ name: 'Toàn văn', url: 'https://thuvienphapluat.vn/x' as SafeUrl }],
  };
  it('splits the two groups and hides management from a chuyên viên', () => {
    renderUi(<LegalScreen docs={[doc]} canManage={false} />);
    expect(within(screen.getByRole('region', { name: 'Căn cứ chung' })).getByText('Chưa có văn bản')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Văn bản tham khảo' })).getByRole('link', { name: /Toàn văn/ })).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('button', { name: 'Thêm văn bản' })).not.toBeInTheDocument();
  });
});

describe('In báo cáo', () => {
  it('prints each package with where it stands', () => {
    const p = pkg({ name: 'Mua máy tính' });
    renderUi(withAppContext(<PrintBiddingReport data={{ missions: [mission], packages: [p], steps: [step(p, 'Lập dự toán', '2026-11-04')], processes: [] }} today={TODAY} />));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Báo cáo tình hình thực hiện công tác đấu thầu');
    expect(screen.getByText(/1 chậm tiến độ/)).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('Lập dự toán');
  });
});
