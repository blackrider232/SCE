// Root React component of the Vite static SPA (GitHub Pages / Synology NAS / Browser Demo).

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppShell, type ShellSlots } from '@/components/shell/app-shell';
import { AuthFrame } from '@/components/shell/auth-frame';
import { AutoPrint } from '@/components/shell/auto-print';
import { buildShellModel } from '@/components/shell/build-shell';
import { CommandToasts } from '@/components/shell/command-toasts';
import { EventHeader } from '@/components/shell/event-header';
import { EventPicker } from '@/components/shell/event-picker';
import { PageHeader } from '@/components/shell/page-header';
import { PlatformHome } from '@/components/shell/home';
import { EventSubTabs } from '@/components/shell/app-shell';
import { Alert, Badge, Button, EmptyState, Icon, IconButton, PrintLink, SectionCard, SkipLink, UiProviders } from '@/components/ui';
import { AppContextProvider, GATE_PATHS, type Actor, type AppContextValue, type Gate } from '@/core/auth';
import { signOutSession } from '@/core/auth/flows';
import { discoverNasUrl, getDemoRole, getNasToken, isDemoMode, nasFetchJson, setDemoMode, setDemoRole, setNasToken, type DemoRole } from '@/core/nas/connector';
import { can, type Permission } from '@/core/permissions';
import { registry } from '@/core/registry';
import { ROLES } from '@/core/vocab';
import { KitGallery } from '@/app/dev/kit/kit-gallery';
import { BiddingBoard, LegalScreen, PrintBiddingReport, ProcessesScreen } from '@/features/bidding';
import { DeliveryLog, FormPage, FormProvisionerAdmin, InvitationsPage, MailboxesAdmin } from '@/features/comms';
import {
  AuditScreen, AuthCard, AuthSignOut, BackupsScreen, DepartmentsCard, HolidaysEditor, LANDING,
  LoginForm, MfaChallengeForm, PendingScreen, ProfileScreen, RegisterForm, RequiredEnroll, ResetPasswordForm,
  resetPasswordView, safeNext, screenRedirect, SettingsForm, UsersScreen, type LoginNotice,
} from '@/features/core';
import { DirectoryScreen } from '@/features/directory';
import { GuestsPage, PrintSheets, PrintStudio } from '@/features/guests';
import { CarPassPrint, LiveScreen } from '@/features/live';
import { EventOverview, EventsDashboard, NewEvent, PlanView, PrintPlan, PrintSummary } from '@/features/progress';
import { PrintDailyReport, ReportsScreen } from '@/features/reports';
import { AdminTemplates, PrintTemplate, TemplateStudio } from '@/features/templates';
import { AdminHalls, PrintSeating, SeatingView } from '@/features/venue';
import { stripBasePath, withBasePath } from './base-path';
import { demoBootstrap, demoLoadPage, resetDemoDatabase } from './demo-runtime';
import { SpaRouterProvider, type SpaRouterState } from './next-navigation';
import type { BootstrapPayload, EventChromePayload, RoutePayload } from './route-data';

const ROLE_TITLES: Readonly<Record<keyof typeof ROLES, string>> = {
  admin: 'Quản trị viên',
  leader: 'Ban Giám đốc',
  dept_leader: 'Lãnh đạo phòng',
  user: 'Chuyên viên',
};

const DEMO_ROLES_INFO: ReadonlyArray<{ value: DemoRole; label: string; desc: string }> = [
  { value: 'admin', label: 'Quản trị viên (Admin)', desc: 'Toàn quyền quản trị hệ thống, đấu thầu và sự kiện.' },
  { value: 'leader', label: 'Ban Giám đốc (Leader)', desc: 'Giám sát toàn bộ sự kiện & gói thầu, ký phát hành Báo cáo ngày.' },
  { value: 'dept_leader', label: 'Lãnh đạo phòng', desc: 'Tạo sự kiện của phòng, phân công cán bộ, ký Báo cáo ngày; xem gói thầu của phòng.' },
  { value: 'user', label: 'Chuyên viên', desc: 'Thực hiện các gói thầu được giao và công việc sự kiện được phân công.' },
];

const LOGIN_NOTICES: ReadonlyArray<Exclude<LoginNotice, null>> = ['reset', 'link_failed', 'signed_out'];
const AUTH_PATHS = new Set(['/login', '/register', '/mfa', '/mfa/enroll', '/pending', '/reset-password']);

function currentLocationParts(): { pathname: string; search: string } {
  if (typeof window === 'undefined') return { pathname: '/', search: '' };
  return {
    pathname: stripBasePath(window.location.pathname),
    search: window.location.search || '',
  };
}

function searchToRecord(search: string): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  const sp = new URLSearchParams(search);
  for (const [k, v] of sp.entries()) {
    if (out[k] === undefined) out[k] = v;
  }
  return out;
}

function buildClientShellModel(actor: Actor, appCtx: AppContextValue) {
  const allowed = (p: Permission) => can(actor, p);
  const { profile } = actor;
  return buildShellModel({
    main: registry.navFor('main'),
    admin: registry.navFor('admin'),
    subTabsOf: (id) => registry.subTabsOf(id),
    allowed,
    brand: { title: `Hệ thống quản trị ${appCtx.settings.agencyShortName || 'SCE'}`, subtitle: appCtx.settings.agencyName },
    user: { name: profile.fullname, roleLabel: ROLE_TITLES[profile.role], department: profile.department },
  });
}

function buildClientSlots(badges: BootstrapPayload['badges']): ShellSlots {
  const navBadges: Record<string, ReactNode> = {};
  if (badges.pendingUsers > 0) {
    navBadges.users = (
      <Badge tone="amber">
        {badges.pendingUsers}
        <span className="sr-only"> tài khoản chờ duyệt</span>
      </Badge>
    );
  }
  const topBarBadges: Record<string, ReactNode> = {};
  const progressNavs = registry.manifests.find((m) => m.key === 'progress')?.nav ?? [];
  const bell = (
    <span className="inline-flex items-center gap-1">
      <IconButton
        icon="bell"
        tone={badges.dailyReports > 0 ? 'rose' : undefined}
        label={`Báo cáo hằng ngày: ${badges.dailyReports} sự kiện`}
        href="/events?popup=daily"
      />
      {badges.dailyReports > 0 && <Badge tone="rose" pulse>{badges.dailyReports}</Badge>}
    </span>
  );
  for (const nav of progressNavs) {
    topBarBadges[nav.id] = bell;
  }
  return { navBadges, topBarBadges, headerActions: [] };
}

function DemoRoleScreen({ onDone }: { onDone: () => void }) {
  const [role, setRole] = useState<DemoRole>(() => getDemoRole());
  const [busy, setBusy] = useState(false);

  const applyRole = (nextRole: DemoRole) => {
    setRole(nextRole);
    setDemoRole(nextRole);
    setDemoMode(true);
    onDone();
  };

  const resetData = async () => {
    setBusy(true);
    try {
      await resetDemoDatabase();
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto flex max-w-2xl flex-col gap-4 p-6 outline-none">
      <SectionCard title="Đổi vai trò (Chế độ Demo)" subtitle="Chọn vai trò để kiểm thử phân quyền trên dữ liệu mẫu" icon="users" accent="purple">
        <div className="space-y-2.5">
          {DEMO_ROLES_INFO.map((item) => (
            <div
              key={item.value}
              className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-surface p-3"
            >
              <div>
                <p className="text-sm font-semibold text-ink">{item.label}</p>
                <p className="text-xs text-ink-2">{item.desc}</p>
              </div>
              <Button
                variant={role === item.value ? 'primary' : 'secondary'}
                onClick={() => applyRole(item.value)}
              >
                {role === item.value ? 'Đang chọn' : 'Chuyển vai trò'}
              </Button>
            </div>
          ))}
        </div>
      </SectionCard>
      <SectionCard title="Quản lý phiên Demo" subtitle="Khôi phục dữ liệu mẫu ban đầu hoặc quay lại đăng nhập máy chủ Synology NAS" icon="refresh" accent="blue">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon="arrow-left" href="/">Về trang chủ</Button>
          <Button variant="danger" icon="trash" loading={busy} onClick={() => void resetData()}>Đặt lại dữ liệu mẫu</Button>
          <Button
            variant="ghost"
            icon="log-out"
            onClick={() => {
              void signOutSession().finally(() => onDone());
            }}
          >
            Thoát Demo & Đăng nhập NAS
          </Button>
        </div>
      </SectionCard>
    </main>
  );
}

function EventScopedFrame({
  chrome,
  actor,
  children,
}: {
  chrome: EventChromePayload;
  actor: Actor;
  children: ReactNode;
}) {
  const actions: ReactNode[] = [];
  if (can(actor, 'progress.read')) {
    actions.push(<PrintLink key="progress:print-plan" href={`/events/${chrome.id}/plan/print`} label="In kế hoạch" />);
  }
  return (
    <div className="space-y-2.5">
      <EventHeader
        title={chrome.name}
        meta={chrome.meta}
        actions={actions}
        tabs={<EventSubTabs eventName={chrome.name} />}
      />
      {children}
      <EventPicker events={chrome.pickable} currentId={chrome.id} />
    </div>
  );
}

function renderRouteContent(payload: RoutePayload, actor: Actor): { isPrint: boolean; node: ReactNode } {
  switch (payload.kind) {
    case 'redirect':
      return { isPrint: false, node: null };
    case 'not_found':
      return {
        isPrint: false,
        node: (
          <SectionCard title="Không tìm thấy trang" subtitle="Đường dẫn không tồn tại hoặc bạn không có quyền xem dữ liệu này." icon="search">
            <Button href="/" icon="arrow-left">Về trang chủ</Button>
          </SectionCard>
        ),
      };
    case 'home': {
      const model = buildClientShellModel(actor, {
        profile: actor.profile,
        settings: {
          agencyName: 'Trung tâm Xúc tiến đầu tư và Hỗ trợ doanh nghiệp Hà Nội',
          agencyShortName: 'SCE',
          parentAgency: 'Sở Tài chính Thành phố Hà Nội',
          dailyReportThresholdDays: 7,
          fieldPresenceHours: 2,
          guestQuotaPercent: 100,
          badgeQuotaPercent: 100,
          googleClientId: null,
          version: 1 as AppContextValue['settings']['version'],
        },
        holidays: [],
      });
      const notice = payload.denied
        ? <Alert tone="warning" title="Bạn không có quyền mở trang đó">Chọn một ứng dụng bên dưới, hoặc nhờ quản trị viên cấp thêm quyền.</Alert>
        : undefined;
      return {
        isPrint: false,
        node: <PlatformHome model={model} widgets={payload.widgets} bidding={payload.bidding} notice={notice} />,
      };
    }
    case 'profile':
      return { isPrint: false, node: <ProfileScreen profile={payload.profile} requiresMfa={payload.requiresMfa} /> };
    case 'templates':
      return {
        isPrint: false,
        node: (
          <TemplateStudio
            templates={payload.templates}
            events={payload.events}
            today={payload.today as never}
            isAdmin={payload.isAdmin}
            params={payload.params}
          />
        ),
      };
    case 'go': {
      if (payload.events.length === 0) {
        return {
          isPrint: false,
          node: (
            <div className="rounded-card border border-line bg-surface shadow-card">
              <EmptyState
                icon="calendar"
                title="Chưa có sự kiện nào"
                text="Mục này làm việc trong một sự kiện. Tạo sự kiện hoặc nhờ quản trị viên cấp quyền xem sự kiện."
                action={<Button href="/events" icon="arrow-left">Về danh sách sự kiện</Button>}
              />
            </div>
          ),
        };
      }
      return {
        isPrint: false,
        node: (
          <div className="max-w-2xl">
            <SectionCard title={`Chọn sự kiện để mở ${payload.label}`} subtitle="Mục này làm việc trong một sự kiện." icon="calendar-check">
              <ul className="divide-y divide-line">
                {payload.events.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-ink">{ev.name}</p>
                      <p className="text-xs text-ink-muted">{[ev.dateLabel, ev.department, ev.location].filter(Boolean).join(' · ')}</p>
                    </div>
                    <Button variant="secondary" href={`/events/${ev.id}/${payload.segment}`}>Mở</Button>
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>
        ),
      };
    }
    case 'bidding':
      return {
        isPrint: false,
        node: (
          <BiddingBoard
            data={payload.data}
            today={payload.today as never}
            me={payload.me as never}
            perms={payload.perms}
            officers={payload.officers}
            initialEventId={payload.initialEventId}
            initialPackageId={payload.initialPackageId}
          />
        ),
      };
    case 'bidding-processes':
      return { isPrint: false, node: <ProcessesScreen processes={payload.processes} packages={payload.packages} canManage={payload.canManage} /> };
    case 'bidding-legal':
      return { isPrint: false, node: <LegalScreen docs={payload.docs} canManage={payload.canManage} /> };
    case 'admin-users':
      return {
        isPrint: false,
        node: <UsersScreen profiles={payload.profiles} canManage={payload.canManage} selfId={payload.selfId as never} scopedTo={payload.scopedTo} />,
      };
    case 'admin-settings':
      return {
        isPrint: false,
        node: (
          <div className="space-y-4">
            <SettingsForm settings={payload.settings} section="agency" />
            <DepartmentsCard />
          </div>
        ),
      };
    case 'admin-quotas':
      return { isPrint: false, node: <SettingsForm settings={payload.settings} section="quotas" /> };
    case 'admin-holidays':
      return { isPrint: false, node: <HolidaysEditor year={payload.year} years={payload.years} canEdit={payload.canEdit} /> };
    case 'admin-integrations':
      return {
        isPrint: false,
        node: (
          <div className="space-y-4">
            {payload.mailboxes || payload.formProvisioner ? (
              <>
                {payload.mailboxes && <MailboxesAdmin data={payload.mailboxes} />}
                {payload.formProvisioner && <FormProvisionerAdmin key={payload.formProvisioner.version ?? 0} data={payload.formProvisioner} />}
              </>
            ) : (
              <EmptyState icon="mail" title="Chưa có mục nào để cấu hình" text="Bạn chưa được cấp quyền quản lý hòm thư gửi thư." />
            )}
          </div>
        ),
      };
    case 'admin-backups':
      return { isPrint: false, node: <BackupsScreen backups={payload.backups} canRestore={payload.canRestore} /> };
    case 'admin-audit':
      return {
        isPrint: false,
        node: (
          <AuditScreen
            rows={payload.rows}
            filter={payload.filter}
            before={payload.before}
            nextBefore={payload.nextBefore}
            facets={payload.facets}
            events={payload.events}
          />
        ),
      };
    case 'admin-templates':
      return { isPrint: false, node: <AdminTemplates templates={payload.templates} editId={payload.editId} /> };
    case 'admin-directory':
      return { isPrint: false, node: <DirectoryScreen contacts={payload.contacts} canAdmin={payload.canAdmin} events={payload.events} /> };
    case 'admin-halls':
      return { isPrint: false, node: <AdminHalls templates={payload.templates} usage={payload.usage} /> };
    case 'events':
      return { isPrint: false, node: <EventsDashboard key={payload.initialPopup ?? ''} data={payload.data} initialPopup={payload.initialPopup} /> };
    case 'events-new':
      return {
        isPrint: false,
        node: (
          <NewEvent
            departments={payload.departments}
            hallTemplates={payload.hallTemplates}
            officers={payload.officers}
            canAssign={payload.canAssign}
            templates={payload.templates}
            today={payload.today as never}
          />
        ),
      };
    case 'event-overview':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <EventOverview data={payload.data} guests={payload.guests} />
          </EventScopedFrame>
        ),
      };
    case 'event-plan':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <PlanView data={payload.data} focusStepId={payload.focusStepId} />
          </EventScopedFrame>
        ),
      };
    case 'event-guests':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <GuestsPage key={payload.importing ? 'import' : ''} data={payload.data} initialPopup={payload.initialPopup} />
          </EventScopedFrame>
        ),
      };
    case 'event-namecards':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <PrintStudio data={payload.data} />
          </EventScopedFrame>
        ),
      };
    case 'event-seating':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <SeatingView data={payload.data} />
          </EventScopedFrame>
        ),
      };
    case 'event-invitations':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <InvitationsPage
              key={`${payload.data.retry?.campaignId ?? (payload.preselect.join(',') || 'new')}-${payload.initialMode ?? 'email'}`}
              data={payload.data}
              preselect={payload.preselect}
              initialMode={payload.initialMode}
            />
          </EventScopedFrame>
        ),
      };
    case 'event-invitations-form':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <FormPage data={payload.data} />
          </EventScopedFrame>
        ),
      };
    case 'event-invitations-log':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <DeliveryLog data={payload.data} />
          </EventScopedFrame>
        ),
      };
    case 'event-live':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <LiveScreen data={payload.data} tab={payload.tab} />
          </EventScopedFrame>
        ),
      };
    case 'event-reports':
      return {
        isPrint: false,
        node: (
          <EventScopedFrame chrome={payload.eventChrome} actor={actor}>
            <ReportsScreen data={payload.data} tab={payload.tab} />
          </EventScopedFrame>
        ),
      };
    case 'print-bidding':
      return { isPrint: true, node: <PrintBiddingReport data={payload.data} today={payload.today as never} /> };
    case 'print-template':
      return { isPrint: true, node: <PrintTemplate template={payload.template} event={payload.event} today={payload.today as never} /> };
    case 'print-events-summary':
      return { isPrint: true, node: <PrintSummary plans={payload.plans} today={payload.today as never} /> };
    case 'print-plan':
      return { isPrint: true, node: <PrintPlan plan={payload.plan} today={payload.today as never} /> };
    case 'print-guests':
      return {
        isPrint: true,
        node: (
          <PrintSheets
            kind={payload.printKind}
            themeId={payload.themeId as never}
            eventId={payload.eventId}
            eventName={payload.eventName}
            org={payload.org}
            guests={payload.guests}
            guestId={payload.guestId}
          />
        ),
      };
    case 'print-seating':
      return { isPrint: true, node: <PrintSeating data={payload.data} /> };
    case 'print-car-pass':
      return { isPrint: true, node: <CarPassPrint data={payload.data} /> };
    case 'print-reports':
      if ('missing' in payload.printable) {
        return {
          isPrint: true,
          node: (
            <Alert tone="warning" title="Chưa in được báo cáo">
              Chưa đọc được số liệu của phân hệ {payload.printable.missing.join(', ')}.
            </Alert>
          ),
        };
      }
      return { isPrint: true, node: <PrintDailyReport report={payload.printable.report} preview={payload.printable.preview} /> };
  }
}

export function SpaApp() {
  const [loc, setLoc] = useState(currentLocationParts);
  const [refreshTick, setRefreshTick] = useState(0);
  const [bootstrapRefreshTick, setBootstrapRefreshTick] = useState(0);
  const [authTick, setAuthTick] = useState(0);
  const [bootstrapState, setBootstrapState] = useState<{
    authTick: number;
    data: BootstrapPayload | null;
    error: string | null;
  }>({ authTick: -1, data: null, error: null });
  const bootstrap = bootstrapState.authTick === authTick ? bootstrapState.data : null;
  const bootstrapError = bootstrapState.authTick === authTick ? bootstrapState.error : null;
  const [routeState, setRouteState] = useState<{
    location: string;
    authTick: number;
    payload: RoutePayload | null;
    error: string | null;
  }>({
    location: '',
    authTick: -1,
    payload: null,
    error: null,
  });

  const navigate = useCallback((href: string, mode: 'push' | 'replace' = 'push', scroll = true) => {
    if (typeof window === 'undefined') return;
    const url = new URL(href, window.location.origin);
    const nextPath = stripBasePath(url.pathname);
    const nextSearch = url.search || '';
    const browserUrl = withBasePath(`${nextPath}${nextSearch}${url.hash}`);
    if (mode === 'replace') window.history.replaceState(null, '', browserUrl);
    else window.history.pushState(null, '', browserUrl);
    setLoc({ pathname: nextPath, search: nextSearch });
    if (scroll) window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => setLoc(currentLocationParts());
    window.addEventListener('popstate', onPop);
    const win = window as unknown as { __SCE_SPA_NAVIGATE__?: (to: string, reloadAuth?: boolean) => void };
    win.__SCE_SPA_NAVIGATE__ = (to: string, reloadAuth = true) => {
      navigate(to, 'replace', true);
      if (reloadAuth) setAuthTick((n) => n + 1);
      setRefreshTick((n) => n + 1);
    };
    return () => {
      window.removeEventListener('popstate', onPop);
      delete win.__SCE_SPA_NAVIGATE__;
    };
  }, [navigate]);

  const routerValue: SpaRouterState = useMemo(() => {
    const params: Record<string, string> = loc.pathname.startsWith('/events/')
      ? { eventId: loc.pathname.slice('/events/'.length).split('/')[0] ?? '' }
      : {};
    return {
      pathname: loc.pathname,
      search: loc.search,
      params,
      push: (href, opts) => navigate(href, 'push', opts?.scroll !== false),
      replace: (href, opts) => navigate(href, 'replace', opts?.scroll !== false),
      back: () => window.history.back(),
      refresh: () => {
        setBootstrapRefreshTick((n) => n + 1);
        setRefreshTick((n) => n + 1);
      },
      prefetch: () => {},
    };
  }, [loc.pathname, loc.search, navigate]);

  // 1. Load bootstrap state
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        if (isDemoMode()) {
          const data = await demoBootstrap();
          if (!cancelled) setBootstrapState({ authTick, data, error: null });
          return;
        }
        if (!getNasToken()) {
          if (!cancelled) {
            setBootstrapState({
              authTick,
              data: {
                gate: { kind: 'login' },
                app: null,
                mfaEnforced: false,
                badges: { pendingUsers: 0, dailyReports: 0 },
              },
              error: null,
            });
          }
          void discoverNasUrl(false);
          return;
        }
        const data = await nasFetchJson<BootstrapPayload>('/api/rpc/bootstrap');
        if (!cancelled) setBootstrapState({ authTick, data, error: null });
      } catch (err) {
        if (!cancelled) {
          setBootstrapState((prev) =>
            prev.authTick === authTick && prev.data
              ? prev
              : {
                  authTick,
                  data: null,
                  error: err instanceof Error ? err.message : 'Không kết nối được tới máy chủ Synology NAS.',
                },
          );
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [authTick, bootstrapRefreshTick]);

  const gate: Gate = useMemo(() => bootstrap?.gate ?? { kind: 'login' }, [bootstrap]);
  const locationKey = `${loc.pathname}?${loc.search}`;
  const isAuthed = bootstrap?.gate.kind === 'ok';
  const isSpecialRoute = loc.pathname === '/dev/kit' || loc.pathname === '/dev/role' || AUTH_PATHS.has(loc.pathname);

  // 2. Enforce auth gate redirects & route-level redirects cleanly
  useEffect(() => {
    if (!bootstrap) return;
    let redirectTo: string | null = null;
      const sp = new URLSearchParams(loc.search);
      if (loc.pathname === '/register') {
        redirectTo = screenRedirect('login', gate, sp.get('next'));
      } else if (loc.pathname === '/dev/kit' || (loc.pathname === '/dev/role' && isDemoMode())) {
        redirectTo = null;
      } else if (loc.pathname === '/dev/role' && !isDemoMode()) {
        redirectTo = '/';
      } else {
        if (loc.pathname === '/login') {
        redirectTo = screenRedirect('login', gate, sp.get('next'));
      } else if (loc.pathname === '/mfa') {
        redirectTo = screenRedirect('mfa_challenge', gate, sp.get('next'));
      } else if (loc.pathname === '/mfa/enroll') {
        redirectTo = screenRedirect('mfa_enroll', gate, sp.get('next'));
      } else if (loc.pathname === '/pending') {
        redirectTo = screenRedirect('pending', gate, null);
      } else if (loc.pathname === '/reset-password') {
        const view = resetPasswordView(gate, null);
        redirectTo = view.kind === 'redirect' ? view.to : null;
      } else if (gate.kind !== 'ok') {
        const targetPath = GATE_PATHS[gate.kind];
        const returnTo = `${loc.pathname}${loc.search}`;
        redirectTo =
          gate.kind === 'login' || gate.kind === 'mfa_challenge' || gate.kind === 'mfa_enroll'
            ? `${targetPath}?next=${encodeURIComponent(returnTo)}`
            : targetPath;
      }
    }
    if (!redirectTo) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) navigate(redirectTo, 'replace');
    });
    return () => {
      cancelled = true;
    };
  }, [bootstrap, gate, loc.pathname, loc.search, navigate]);

  // 3. Load page data when authenticated & on a workspace/print route
  useEffect(() => {
    if (!isAuthed || isSpecialRoute) return;
    let cancelled = false;
    const spRecord = searchToRecord(loc.search);
    const loadPage = async () => {
      try {
        const data = isDemoMode()
          ? await demoLoadPage(loc.pathname, spRecord)
          : await nasFetchJson<RoutePayload>('/api/rpc/page', {
              method: 'POST',
              body: JSON.stringify({ pathname: loc.pathname, searchParams: spRecord }),
            });
        if (cancelled) return;
        if (data.kind === 'redirect') {
          navigate(data.to, 'replace');
          return;
        }
        setRouteState({ location: locationKey, authTick, payload: data, error: null });
      } catch (err) {
        if (!cancelled) {
          setRouteState((prev) =>
            prev.location === locationKey && prev.authTick === authTick && prev.payload
              ? prev
              : {
                  location: locationKey,
                  authTick,
                  payload: null,
                  error: err instanceof Error ? err.message : 'Không tải được dữ liệu trang.',
                },
          );
        }
      }
    };
    void loadPage();
    return () => {
      cancelled = true;
    };
  }, [authTick, isAuthed, isSpecialRoute, loc.pathname, loc.search, locationKey, navigate, refreshTick]);

  const content = (): ReactNode => {
    if (loc.pathname === '/dev/kit') {
      return <KitGallery />;
    }
    if (loc.pathname === '/dev/role' && isDemoMode()) {
      return (
        <DemoRoleScreen
          onDone={() => {
            setAuthTick((n) => n + 1);
            setRefreshTick((n) => n + 1);
            navigate('/', 'replace');
          }}
        />
      );
    }
    if (bootstrapError) {
      return (
        <AuthFrame>
          <AuthCard title="Không thể kết nối máy chủ" subtitle="Vui lòng thử tải lại sau giây lát hoặc đăng nhập lại.">
            <div className="space-y-4">
              <Alert tone="danger">{bootstrapError}</Alert>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setAuthTick((n) => n + 1)}>Thử lại</Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setNasToken(null);
                    setAuthTick((n) => n + 1);
                    navigate('/login', 'replace');
                  }}
                >
                  Đăng nhập lại
                </Button>
              </div>
            </div>
          </AuthCard>
        </AuthFrame>
      );
    }

    if (!bootstrap) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-surface-2">
          <div className="flex items-center gap-3 text-sm text-ink-2">
            <span className="inline-flex animate-spin"><Icon name="refresh" /></span>
            <span>Đang khởi tạo hệ thống SCE…</span>
          </div>
        </div>
      );
    }

    const sp = new URLSearchParams(loc.search);
    if (loc.pathname === '/login') {
      const noticeParam = sp.get('notice');
      const notice = LOGIN_NOTICES.find((n) => n === noticeParam) ?? null;
      return (
        <AuthFrame>
          <AuthCard title="Đăng nhập" subtitle="Dùng email công vụ và mật khẩu được cấp để vào Hệ thống quản trị SCE.">
            <LoginForm next={sp.get('next')} notice={notice} />
          </AuthCard>
        </AuthFrame>
      );
    }
    if (loc.pathname === '/register') {
      return (
        <AuthFrame>
          <AuthCard title="Đăng ký tài khoản" subtitle="Tài khoản mới cần Quản trị viên phê duyệt trước khi vào Hệ thống quản trị SCE.">
            <RegisterForm />
          </AuthCard>
        </AuthFrame>
      );
    }
    if (loc.pathname === '/mfa') {
      return (
        <AuthFrame>
          <AuthCard title="Xác thực hai lớp" subtitle="Nhập mã trên ứng dụng xác thực của bạn để tiếp tục.">
            <div className="space-y-4">
              <MfaChallengeForm next={sp.get('next')} />
              <AuthSignOut />
            </div>
          </AuthCard>
        </AuthFrame>
      );
    }
    if (loc.pathname === '/mfa/enroll') {
      return (
        <AuthFrame>
          <AuthCard title="Thiết lập xác thực hai lớp" subtitle="Bắt buộc với Quản trị viên và Ban Giám đốc trước khi vào hệ thống.">
            <div className="space-y-6">
              <Alert tone="info">Cài Google Authenticator hoặc Microsoft Authenticator trên điện thoại, rồi làm theo hai bước dưới đây.</Alert>
              <RequiredEnroll next={sp.get('next')} />
              <AuthSignOut />
            </div>
          </AuthCard>
        </AuthFrame>
      );
    }
    if (loc.pathname === '/pending') {
      return (
        <AuthFrame>
          <PendingScreen status={gate.kind === 'locked' ? 'locked' : 'pending'} />
        </AuthFrame>
      );
    }
    if (loc.pathname === '/reset-password') {
      const view = resetPasswordView(gate, null);
      if (view.kind === 'redirect') return null;
      return (
        <AuthFrame>
          <AuthCard
            title={view.kind === 'request' ? 'Quên mật khẩu' : 'Đặt lại mật khẩu'}
            subtitle={
              view.kind === 'request'
                ? 'Nhập email công vụ, hệ thống gửi liên kết để bạn đặt mật khẩu mới.'
                : view.kind === 'recovery'
                  ? 'Chọn mật khẩu mới cho tài khoản của bạn.'
                  : 'Cần mật khẩu hiện tại để đặt mật khẩu mới.'
            }
          >
            <ResetPasswordForm view={view.kind} />
          </AuthCard>
        </AuthFrame>
      );
    }

    if (bootstrap.gate.kind !== 'ok' || !bootstrap.app) {
      return null;
    }

    const appCtx: AppContextValue = {
      profile: bootstrap.app.profile,
      settings: bootstrap.app.settings,
      holidays: bootstrap.app.holidays,
    };
    const model = buildClientShellModel(bootstrap.app.actor, appCtx);
    const slots = buildClientSlots(bootstrap.badges);

    const payload = routeState.location === locationKey && routeState.authTick === authTick ? routeState.payload : null;
    const pageError = routeState.location === locationKey && routeState.authTick === authTick ? routeState.error : null;

    if (pageError) {
      return (
        <AppContextProvider value={appCtx}>
          <CommandToasts>
            <AppShell model={model} slots={slots}>
              <Alert tone="danger" title="Không tải được trang">{pageError}</Alert>
            </AppShell>
          </CommandToasts>
        </AppContextProvider>
      );
    }

    if (!payload) {
      return (
        <AppContextProvider value={appCtx}>
          <CommandToasts>
            <AppShell model={model} slots={slots}>
              <div className="flex items-center gap-3 py-12 text-sm text-ink-2">
                <span className="inline-flex animate-spin"><Icon name="refresh" /></span>
                <span>Đang tải dữ liệu…</span>
              </div>
            </AppShell>
          </CommandToasts>
        </AppContextProvider>
      );
    }

    const rendered = renderRouteContent(payload, bootstrap.app.actor);
    if (rendered.isPrint) {
      return (
        <AppContextProvider value={appCtx}>
          <div className="min-h-dvh overflow-x-auto bg-surface-3 px-2 py-3 print:overflow-visible print:bg-paper print:p-0">
            <AutoPrint />
            <main id="main-content" tabIndex={-1} className="outline-none">
              {rendered.node}
            </main>
          </div>
        </AppContextProvider>
      );
    }

    return (
      <AppContextProvider value={appCtx}>
        <CommandToasts>
          <AppShell model={model} slots={slots}>
            {isDemoMode() && (
              <div className="mb-4">
                <Alert
                  tone="info"
                  action={
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" href="/dev/role">Đổi vai trò Demo</Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          void signOutSession().finally(() => {
                            setAuthTick((n) => n + 1);
                            navigate('/login', 'replace');
                          });
                        }}
                      >
                        Đăng nhập NAS thật
                      </Button>
                    </div>
                  }
                >
                  Đang chạy Chế độ Demo với dữ liệu mẫu trên trình duyệt ({ROLE_TITLES[bootstrap.app.profile.role]}).
                </Alert>
              </div>
            )}
            {rendered.node}
          </AppShell>
        </CommandToasts>
      </AppContextProvider>
    );
  };

  // Unused imports guard for optional helpers
  void PageHeader;
  void safeNext;
  void LANDING;

  return (
    <SpaRouterProvider value={routerValue}>
      <SkipLink />
      <UiProviders>{content()}</UiProviders>
    </SpaRouterProvider>
  );
}
