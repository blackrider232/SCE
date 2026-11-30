// Pure route and bootstrap data loader shared by the NAS Express API (/api/rpc/bootstrap,
// /api/rpc/page) and the browser Demo PGlite runtime. Returns JSON-serializable payloads only
// and never imports next/headers, next/navigation, or React components.

import type { Actor, Gate, RequestContext } from '@/core/auth';
import { parseUuid, type EventId } from '@/core/brand';
import { formatVNDate, parseIsoDate, todayVN, type Holiday } from '@/core/dates';
import { can } from '@/core/permissions';
import { registry } from '@/core/registry';
import { orgIdentity, type OrgIdentity, type SystemSettings } from '@/core/settings';
import { DEPARTMENTS, departmentByName, ROLES, type DepartmentName } from '@/core/vocab';
import type {
  BiddingBoardProps, BiddingData, BiddingHomeDigest, LegalDoc, Officer, PackageId, ProcessTemplate,
} from '@/features/bidding';
import { biddingHomeDigest, listEventLinkedBidPackages, listLegalDocs, listLinkableBidMissions, readBidding } from '@/features/bidding/server';
import type { DeliveryLogData, FormProvisionerScreenData, FormScreenData, InvitationScreenData, MailboxesScreenData } from '@/features/comms';
import { deliveryLogData, formProvisionerScreenData, formScreenData, invitationScreenData, mailboxesScreenData } from '@/features/comms/server';
import type { AuditScreenProps } from '@/features/core';
import { auditFacets, listBackups, listProfiles, readAuditPage } from '@/features/core/server';
import { listContacts } from '@/features/directory/server';
import {
  guestKpis, KPI_POPUPS, onlyGuest, printSets, themeOf,
  type GuestScreenData, type KpiPopup as GuestKpiPopup, type PrintKind,
} from '@/features/guests';
import { guestScreenData, readRoster } from '@/features/guests/server';
import type { LiveScreenData, LiveTab } from '@/features/live';
import { liveScreen } from '@/features/live/server';
import {
  isInDailyReportWindow,
  type EventHallOption,
  type EventPlan,
  type KpiPopup as EventKpiPopup,
  type Officer as ProgressOfficer,
  type OverviewGuests,
  type Step,
} from '@/features/progress';
import { eventScope, homeDigest, listEventPlans, listEvents, ownStepsOnly, readEvent, readEventPlan, screenData, type HomeDigest } from '@/features/progress/server';
import type { ReportsTab } from '@/features/reports';
import { printableReport, reportsScreen } from '@/features/reports/server';
import { listTemplates } from '@/features/templates/server';
import type { HallTemplate } from '@/features/venue';
import { hallTemplateUsage, listHallTemplates, seatingScreen } from '@/features/venue/server';

export interface PickableEvent {
  id: EventId;
  name: string;
  date: string;
  dateLabel: string;
  department: string;
  location: string;
}

export interface EventChromePayload {
  id: EventId;
  name: string;
  meta: string[];
  pickable: PickableEvent[];
}

export interface BootstrapPayload {
  gate: Gate;
  app: {
    actor: Actor;
    profile: Actor['profile'];
    settings: SystemSettings;
    holidays: ReadonlyArray<Holiday>;
  } | null;
  mfaEnforced: boolean;
  badges: {
    pendingUsers: number;
    dailyReports: number;
  };
}

type ProgressScreenData = Awaited<ReturnType<typeof screenData>>;
type SeatingData = Awaited<ReturnType<typeof seatingScreen>>;
type ReportsData = Awaited<ReturnType<typeof reportsScreen>>;
type EventsList = Awaited<ReturnType<typeof listEvents>>;
type DocTemplate = Awaited<ReturnType<typeof listTemplates>>[number];
type Profile = Awaited<ReturnType<typeof listProfiles>>[number];
type Backup = Awaited<ReturnType<typeof listBackups>>[number];
type Contact = Awaited<ReturnType<typeof listContacts>>[number];
type StepId = Step['id'];

export type RoutePayload =
  | { kind: 'redirect'; to: string }
  | { kind: 'not_found' }
  | { kind: 'home'; widgets: HomeDigest | null; bidding: BiddingHomeDigest | null; denied: boolean }
  | { kind: 'profile'; profile: Actor['profile']; requiresMfa: boolean }
  | { kind: 'templates'; templates: ReadonlyArray<DocTemplate>; events: EventsList; today: string; isAdmin: boolean; params: { t?: string; event?: string; q?: string; level?: string } }
  | { kind: 'go'; label: string; segment: string; events: PickableEvent[] }
  | { kind: 'bidding'; data: BiddingData; today: string; me: { id: string; name: string }; perms: BiddingBoardProps['perms']; officers: ReadonlyArray<Officer>; initialEventId?: EventId | null; initialPackageId?: PackageId | null }
  | { kind: 'bidding-processes'; processes: ReadonlyArray<ProcessTemplate>; packages: BiddingData['packages']; canManage: boolean }
  | { kind: 'bidding-legal'; docs: ReadonlyArray<LegalDoc>; canManage: boolean }
  | { kind: 'admin-users'; profiles: ReadonlyArray<Profile>; canManage: boolean; selfId: string; scopedTo: DepartmentName | null }
  | { kind: 'admin-settings'; settings: SystemSettings }
  | { kind: 'admin-quotas'; settings: SystemSettings }
  | { kind: 'admin-holidays'; year: number; years: number[]; canEdit: boolean }
  | { kind: 'admin-integrations'; mailboxes: MailboxesScreenData | null; formProvisioner: FormProvisionerScreenData | null }
  | { kind: 'admin-backups'; backups: ReadonlyArray<Backup>; canRestore: boolean }
  | { kind: 'admin-audit'; rows: AuditScreenProps['rows']; filter: AuditScreenProps['filter']; before: number | null; nextBefore: number | null; facets: AuditScreenProps['facets']; events: AuditScreenProps['events'] }
  | { kind: 'admin-templates'; templates: ReadonlyArray<DocTemplate>; editId?: string }
  | { kind: 'admin-directory'; contacts: ReadonlyArray<Contact>; canAdmin: boolean; events: Array<{ id: EventId; name: string }> }
  | { kind: 'admin-halls'; templates: ReadonlyArray<HallTemplate>; usage: Record<string, number> }
  | { kind: 'events'; data: ProgressScreenData; initialPopup: EventKpiPopup | null }
  | {
      kind: 'events-new';
      departments: ProgressScreenData['createDepartments'];
      hallTemplates: ReadonlyArray<EventHallOption>;
      officers: ReadonlyArray<ProgressOfficer>;
      canAssign: boolean;
      templates: ProgressScreenData['templates'];
      today: string;
    }
  | { kind: 'event-overview'; eventChrome: EventChromePayload; data: ProgressScreenData; guests: OverviewGuests | null }
  | { kind: 'event-plan'; eventChrome: EventChromePayload; data: ProgressScreenData; focusStepId?: StepId }
  | { kind: 'event-guests'; eventChrome: EventChromePayload; data: GuestScreenData; importing: boolean; initialPopup: GuestKpiPopup | null }
  | { kind: 'event-namecards'; eventChrome: EventChromePayload; data: GuestScreenData }
  | { kind: 'event-seating'; eventChrome: EventChromePayload; data: SeatingData }
  | { kind: 'event-invitations'; eventChrome: EventChromePayload; data: InvitationScreenData; preselect: string[]; initialMode?: 'official' | 'email' | 'design' }
  | { kind: 'event-invitations-form'; eventChrome: EventChromePayload; data: FormScreenData }
  | { kind: 'event-invitations-log'; eventChrome: EventChromePayload; data: DeliveryLogData }
  | { kind: 'event-live'; eventChrome: EventChromePayload; data: LiveScreenData; tab: LiveTab }
  | { kind: 'event-reports'; eventChrome: EventChromePayload; data: ReportsData; tab: ReportsTab }
  | { kind: 'print-bidding'; data: BiddingData; today: string }
  | { kind: 'print-template'; template: DocTemplate; event: Awaited<ReturnType<typeof readEvent>>; today: string }
  | { kind: 'print-events-summary'; plans: ReadonlyArray<EventPlan>; today: string }
  | { kind: 'print-plan'; plan: EventPlan; today: string }
  | { kind: 'print-guests'; printKind: PrintKind; themeId: string; eventId: EventId; eventName: string; org: OrgIdentity; guests: ReturnType<typeof onlyGuest>; guestId: ReturnType<typeof parseUuid<'Guest'>> }
  | { kind: 'print-seating'; data: SeatingData }
  | { kind: 'print-car-pass'; data: LiveScreenData }
  | { kind: 'print-reports'; printable: NonNullable<Awaited<ReturnType<typeof printableReport>>> };

function normalizePath(raw: string): string {
  const pathOnly = raw.split('?')[0] ?? '/';
  if (pathOnly.length > 1 && pathOnly.endsWith('/')) return pathOnly.slice(0, -1);
  return pathOnly || '/';
}

async function pickableEventsFor(ctx: RequestContext): Promise<PickableEvent[]> {
  if (!can(ctx.actor, 'progress.read')) return [];
  const events = await listEvents(ctx);
  return events.map((e) => ({
    id: e.id,
    name: e.name,
    date: e.eventDate,
    dateLabel: formatVNDate(e.eventDate),
    department: departmentByName(e.department).shortName,
    location: e.location,
  }));
}

const CHAIR_DEPARTMENT_SET = new Set<DepartmentName>(DEPARTMENTS.filter((d) => d.canChairEvents).map((d) => d.name));

async function newEventOfficersFor(ctx: RequestContext, canAssign: boolean): Promise<ProgressOfficer[]> {
  if (!canAssign) return [];
  const byId = new Map<string, ProgressOfficer>();
  if (can(ctx.actor, 'core.users.read')) {
    const profiles = await listProfiles(ctx);
    for (const p of profiles) {
      if (p.status === 'active' && p.department !== null && CHAIR_DEPARTMENT_SET.has(p.department)) {
        byId.set(p.id, { id: p.id, name: p.fullname || p.email, department: p.department });
      }
    }
  } else {
    const events = can(ctx.actor, 'progress.read') ? await listEvents(ctx) : [];
    if (events.length > 0) {
      const found = await ctx.db.rpc('sce_tcsk_event_officers', { eventIds: events.map((e) => e.id) });
      for (const o of found) byId.set(o.id, o);
    }
    const self = ctx.actor.profile;
    if (self.status === 'active' && self.department !== null && CHAIR_DEPARTMENT_SET.has(self.department)) {
      byId.set(self.id, { id: self.id, name: self.fullname || self.email, department: self.department });
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

async function officersFor(ctx: RequestContext, needed: boolean): Promise<Officer[]> {
  if (!needed) return [];
  const profiles = can(ctx.actor, 'core.users.read') ? await listProfiles(ctx) : [ctx.actor.profile];
  return profiles
    .filter((p) => p.status === 'active')
    .map((p) => ({ id: p.id, name: p.fullname || p.email, department: p.department }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

function goEntryOf(nav: string) {
  const entries = [...registry.navFor('main'), ...registry.navFor('admin')];
  const entry =
    entries.find((e) => e.id === nav && e.href.kind === 'event')
    ?? entries.find((e) => e.href.kind === 'event' && e.href.segment === nav);
  return entry?.href.kind === 'event' ? { label: entry.label, segment: entry.href.segment } : null;
}

function parseAuditFilter(sp: Record<string, string | undefined>): { filter: AuditScreenProps['filter']; before: number | null } {
  const text = (v: string | undefined, max: number) => (v && v.trim() ? v.trim().slice(0, max) : undefined);
  const before = Number(sp.before);
  return {
    filter: {
      action: text(sp.action, 120),
      entity: text(sp.entity, 40),
      actor: text(sp.actor, 120),
      eventId: parseUuid<'Event'>(sp.eventId) ?? undefined,
      from: parseIsoDate(sp.from) ?? undefined,
      to: parseIsoDate(sp.to) ?? undefined,
    },
    before: Number.isInteger(before) && before > 0 ? before : null,
  };
}

export async function loadBootstrapPayload(
  ctx: RequestContext,
  holidays: ReadonlyArray<Holiday>,
  mfaEnforcedFlag: boolean,
): Promise<BootstrapPayload> {
  const today = todayVN(ctx.now);
  const [pendingUsers, dailyReports] = await Promise.all([
    can(ctx.actor, 'core.users.manage')
      ? listProfiles(ctx).then((ps) => ps.filter((p) => p.status === 'pending').length).catch(() => 0)
      : Promise.resolve(0),
    can(ctx.actor, 'progress.read')
      ? listEvents(ctx).then((evs) => evs.filter((e) => isInDailyReportWindow(ctx.calendar, e, today, ctx.settings)).length).catch(() => 0)
      : Promise.resolve(0),
  ]);
  return {
    gate: { kind: 'ok' },
    app: {
      actor: ctx.actor,
      profile: ctx.actor.profile,
      settings: ctx.settings,
      holidays,
    },
    mfaEnforced: mfaEnforcedFlag,
    badges: { pendingUsers, dailyReports },
  };
}

const EVENT_POPUPS: ReadonlyArray<EventKpiPopup> = ['daily', 'all', 'completed', 'overdue'];
const LIVE_TABS: Readonly<Record<string, LiveTab>> = { live: 'checkin', 'live/incidents': 'incidents' };
const REPORT_TABS: Readonly<Record<string, ReportsTab>> = { reports: 'daily', 'reports/dashboard': 'dashboard', 'reports/media': 'media', 'reports/official': 'official' };

export async function loadRouteData(
  ctx: RequestContext,
  rawPathname: string,
  sp: Record<string, string | undefined>,
  mfaEnforcedFlag: boolean,
): Promise<RoutePayload> {
  const path = normalizePath(rawPathname);
  const { actor } = ctx;
  const denyToHome = (): RoutePayload => ({ kind: 'redirect', to: '/?denied=1' });

  if (path === '/') {
    const [widgets, bidding] = await Promise.all([
      can(actor, 'progress.read') ? homeDigest(ctx) : Promise.resolve(null),
      biddingHomeDigest(ctx),
    ]);
    return { kind: 'home', widgets, bidding, denied: sp.denied === '1' };
  }

  if (path === '/profile') {
    return { kind: 'profile', profile: actor.profile, requiresMfa: mfaEnforcedFlag && ROLES[actor.profile.role].requiresMfa };
  }

  if (path === '/templates') {
    if (!can(actor, 'templates.read')) return denyToHome();
    const [templates, events] = await Promise.all([listTemplates(ctx), can(actor, 'progress.read') ? listEvents(ctx) : Promise.resolve([])]);
    return {
      kind: 'templates',
      templates,
      events,
      today: todayVN(ctx.now),
      isAdmin: can(actor, 'templates.admin'),
      params: { t: sp.t, event: sp.event, q: sp.q, level: sp.level },
    };
  }

  if (path === '/templates/print') {
    if (!can(actor, 'templates.read')) return denyToHome();
    const templates = await listTemplates(ctx);
    const template = templates.find((t) => t.id === sp.t);
    if (!template) return { kind: 'not_found' };
    const eventId = parseUuid<'Event'>(sp.event);
    const event = eventId ? await readEvent(ctx, eventId) : null;
    return { kind: 'print-template', template, event, today: todayVN(ctx.now) };
  }

  if (path.startsWith('/go/')) {
    const entry = goEntryOf(path.slice(4));
    if (!entry) return { kind: 'not_found' };
    return { kind: 'go', label: entry.label, segment: entry.segment, events: await pickableEventsFor(ctx) };
  }

  if (path === '/bidding' || path === '/bidding/processes' || path === '/bidding/legal' || path === '/bidding/admin/legal' || path === '/bidding/print') {
    if (path === '/bidding/processes') {
      if (!can(actor, 'bidding.templates')) return denyToHome();
      const data = await readBidding(ctx);
      return { kind: 'bidding-processes', processes: data.processes, packages: data.packages, canManage: true };
    }
    if (path === '/bidding/admin/legal') {
      if (!can(actor, 'bidding.templates')) return denyToHome();
      return { kind: 'bidding-legal', docs: await listLegalDocs(ctx), canManage: true };
    }
    if (!can(actor, 'bidding.read')) return denyToHome();
    if (path === '/bidding/legal') {
      return { kind: 'bidding-legal', docs: await listLegalDocs(ctx), canManage: false };
    }
    if (path === '/bidding/print') {
      return { kind: 'print-bidding', data: await readBidding(ctx), today: todayVN(ctx.now) };
    }
    const manageAll = can(actor, 'bidding.manage', { departments: [] });
    const name = actor.profile.fullname || actor.profile.email;
    const perms: BiddingBoardProps['perms'] = {
      manageAll,
      work: can(actor, 'bidding.work'),
      canManageTemplates: can(actor, 'bidding.templates'),
      readActivity: can(actor, 'bidding.activity.read'),
      departmentScope: actor.profile.role === 'user' || actor.profile.role === 'dept_leader' ? actor.profile.department : null,
      ownerScope: actor.profile.role === 'user' ? name : null,
    };
    const [data, officers] = await Promise.all([readBidding(ctx), officersFor(ctx, can(actor, 'bidding.manage'))]);
    const initialEventId = parseUuid<'Event'>(sp.event ?? '') ?? null;
    const initialPackageId = parseUuid<'BidPackage'>(sp.pkg ?? '') ?? null;
    return { kind: 'bidding', data, today: todayVN(ctx.now), me: { id: actor.profile.id, name }, perms, officers, initialEventId, initialPackageId };
  }

  if (path === '/admin/users') {
    if (!can(actor, 'core.users.read')) return denyToHome();
    const profiles = await listProfiles(ctx);
    return {
      kind: 'admin-users',
      profiles,
      canManage: can(actor, 'core.users.manage'),
      selfId: actor.profile.id,
      scopedTo: actor.profile.role === 'dept_leader' ? actor.profile.department : null,
    };
  }
  if (path === '/admin/settings') {
    if (!can(actor, 'core.settings.edit')) return denyToHome();
    return { kind: 'admin-settings', settings: ctx.settings };
  }
  if (path === '/admin/settings/quotas') {
    if (!can(actor, 'core.settings.edit')) return denyToHome();
    return { kind: 'admin-quotas', settings: ctx.settings };
  }
  if (path === '/admin/settings/holidays') {
    if (!can(actor, 'core.holidays.edit')) return denyToHome();
    const thisYear = Number(todayVN(ctx.now).slice(0, 4));
    const years = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];
    const year = years.find((y) => String(y) === sp.year) ?? thisYear;
    return { kind: 'admin-holidays', year, years, canEdit: can(actor, 'core.holidays.edit') };
  }
  if (path === '/admin/settings/integrations') {
    const canAdmin = can(actor, 'comms.mailboxes.admin');
    const [mailboxes, formProvisioner] = canAdmin
      ? await Promise.all([mailboxesScreenData(ctx), formProvisionerScreenData(ctx)])
      : [null, null];
    return { kind: 'admin-integrations', mailboxes, formProvisioner };
  }
  if (path === '/admin/backups') {
    if (!can(actor, 'core.backups.create')) return denyToHome();
    return { kind: 'admin-backups', backups: await listBackups(ctx), canRestore: can(actor, 'core.backups.restore') };
  }
  if (path === '/admin/audit') {
    if (!can(actor, 'core.audit.read')) return denyToHome();
    const { filter, before } = parseAuditFilter(sp);
    const [page, facets, events] = await Promise.all([
      readAuditPage(ctx, filter, before ?? undefined),
      auditFacets(ctx),
      can(actor, 'progress.read') ? listEvents(ctx, { includeDeleted: true }) : Promise.resolve([]),
    ]);
    return {
      kind: 'admin-audit',
      rows: page.rows,
      filter,
      before,
      nextBefore: page.nextBefore,
      facets,
      events: events.map((e) => ({ id: e.id, name: e.name })),
    };
  }
  if (path === '/admin/templates') {
    if (!can(actor, 'templates.admin')) return { kind: 'redirect', to: '/events?denied=1' };
    return { kind: 'admin-templates', templates: await listTemplates(ctx), editId: sp.edit };
  }
  if (path === '/directory' || path === '/admin/directory') {
    const isAdminRoute = path === '/admin/directory';
    if (!can(actor, isAdminRoute ? 'directory.admin' : 'directory.read')) return denyToHome();
    const [contacts, events] = await Promise.all([
      listContacts(ctx),
      can(actor, 'progress.read') ? listEvents(ctx) : Promise.resolve([]),
    ]);
    return { kind: 'admin-directory', contacts, canAdmin: isAdminRoute, events: events.map((e) => ({ id: e.id, name: e.name })) };
  }
  if (path === '/admin/halls') {
    if (!can(actor, 'venue.halls.read')) return denyToHome();
    const [templates, usage] = await Promise.all([listHallTemplates(ctx), hallTemplateUsage(ctx)]);
    return { kind: 'admin-halls', templates, usage: Object.fromEntries(usage) };
  }

  const loadHallOptions = (): Promise<ReadonlyArray<EventHallOption>> =>
    listHallTemplates(ctx).then((hs) => hs.map(({ id: hid, name, location }) => ({ id: hid, name, location })), () => []);

  if (path === '/events') {
    if (!can(actor, 'progress.read')) return denyToHome();
    const [plans, templates, halls] = await Promise.all([listEventPlans(ctx), listTemplates(ctx), loadHallOptions()]);
    const data = await screenData(ctx, plans, templates, halls);
    const initialPopup = EVENT_POPUPS.find((p) => p === sp.popup) ?? null;
    return { kind: 'events', data, initialPopup };
  }
  if (path === '/events/new') {
    if (!can(actor, 'progress.create')) return { kind: 'redirect', to: '/events?denied=1' };
    const canAssign = !ownStepsOnly(actor);
    const [halls, officers, templates] = await Promise.all([
      loadHallOptions(),
      newEventOfficersFor(ctx, canAssign),
      can(actor, 'templates.read')
        ? listTemplates(ctx).then((ts) => ts.map(({ id, code, title, origin }) => ({ id, code, title, origin })))
        : Promise.resolve([]),
    ]);
    const { createDepartments, today, hallTemplates } = await screenData(ctx, [], templates, halls);
    if (createDepartments.length === 0) return { kind: 'redirect', to: '/events?denied=1' };
    return { kind: 'events-new', departments: createDepartments, hallTemplates: hallTemplates ?? halls, officers, canAssign, templates, today };
  }
  if (path === '/events/summary') {
    if (!can(actor, 'progress.read')) return denyToHome();
    return { kind: 'print-events-summary', plans: await listEventPlans(ctx), today: todayVN(ctx.now) };
  }

  if (path.startsWith('/events/')) {
    const parts = path.slice('/events/'.length).split('/');
    const eventIdStr = parts[0] ?? '';
    const subPath = parts.slice(1).join('/');
    const id = parseUuid<'Event'>(eventIdStr);
    if (!id) return { kind: 'not_found' };
    if (subPath === '') return { kind: 'redirect', to: `/events/${id}/overview` };

    const event = await readEvent(ctx, id);
    if (!event) return { kind: 'not_found' };

    const dateFormatted = formatVNDate(event.eventDate, { weekday: true });
    const eventChrome: EventChromePayload = {
      id: event.id,
      name: event.name,
      meta: [event.eventTime ? `${dateFormatted}, ${event.eventTime}` : dateFormatted, event.location, event.department].filter(Boolean),
      pickable: await pickableEventsFor(ctx),
    };

    const loadHallOptions = (): Promise<ReadonlyArray<EventHallOption>> =>
      listHallTemplates(ctx).then((hs) => hs.map(({ id: hid, name, location }) => ({ id: hid, name, location })), () => []);

    if (subPath === 'overview') {
      const plan = await readEventPlan(ctx, id);
      if (!plan) return { kind: 'not_found' };
      let guests: OverviewGuests | null = null;
      if (can(actor, 'guests.read')) {
        const k = guestKpis(await readRoster(ctx, plan.event.id), plan.event.targetGuests);
        guests = { total: k.total, target: k.target, attending: k.attending, pending: k.pending, seated: k.seated };
      }
      const [templates, halls] = await Promise.all([listTemplates(ctx), loadHallOptions()]);
      return { kind: 'event-overview', eventChrome, data: await screenData(ctx, [plan], templates, halls), guests };
    }
    if (subPath === 'plan') {
      const plan = await readEventPlan(ctx, id);
      if (!plan) return { kind: 'not_found' };
      const [templates, halls, linkedBidPackages, linkableBidMissions] = await Promise.all([
        listTemplates(ctx),
        loadHallOptions(),
        listEventLinkedBidPackages(ctx, plan.event.id),
        listLinkableBidMissions(ctx),
      ]);
      return { kind: 'event-plan', eventChrome, data: await screenData(ctx, [plan], templates, halls, { linkedBidPackages, linkableBidMissions }), focusStepId: parseUuid<'Step'>(sp.step ?? '') ?? undefined };
    }
    if (subPath === 'plan/print') {
      const plan = await readEventPlan(ctx, id);
      if (!plan) return { kind: 'not_found' };
      return { kind: 'print-plan', plan, today: todayVN(ctx.now) };
    }
    if (subPath === 'guests') {
      const importing = sp.import === '1';
      const data = await guestScreenData(ctx, id, { contacts: importing });
      if (!data) return { kind: 'not_found' };
      return {
        kind: 'event-guests',
        eventChrome,
        data,
        importing,
        initialPopup: KPI_POPUPS.includes(sp.popup as GuestKpiPopup) ? (sp.popup as GuestKpiPopup) : null,
      };
    }
    if (subPath === 'guests/namecards') {
      const data = await guestScreenData(ctx, id);
      if (!data) return { kind: 'not_found' };
      return { kind: 'event-namecards', eventChrome, data };
    }
    if (subPath === 'guests/print') {
      const data = await guestScreenData(ctx, id);
      if (!data) return { kind: 'not_found' };
      const printKind: PrintKind = sp.kind === 'badges' ? 'badges' : 'namecards';
      const guestId = parseUuid<'Guest'>(sp.guest);
      const vip = new Set(data.vipSeats);
      const set = printSets(data.roster, (code) => vip.has(code))[printKind];
      return {
        kind: 'print-guests',
        printKind,
        themeId: themeOf(printKind, sp.theme).id,
        eventId: data.event.id,
        eventName: data.event.name,
        org: orgIdentity(ctx.settings),
        guests: onlyGuest(set, guestId),
        guestId,
      };
    }
    const scope = eventScope(event);
    if (subPath === 'seating') {
      if (!can(actor, 'venue.seating.read', scope)) return denyToHome();
      return { kind: 'event-seating', eventChrome, data: await seatingScreen(ctx, event) };
    }
    if (subPath === 'seating/print') {
      if (!can(actor, 'venue.seating.read', scope)) return denyToHome();
      return { kind: 'print-seating', data: await seatingScreen(ctx, event) };
    }
    if (subPath === 'booths' || subPath.startsWith('booths/')) {
      return { kind: 'redirect', to: `/events/${id}/overview` };
    }
    if (subPath === 'invitations') {
      const preselect = typeof sp.guests === 'string' ? sp.guests.split(',').filter(Boolean) : [];
      const initialMode = sp.mode === 'official' || sp.mode === 'design' ? sp.mode : 'email';
      const data = await invitationScreenData(ctx, id, sp.retry ?? null);
      if (!data) return { kind: 'not_found' };
      return { kind: 'event-invitations', eventChrome, data, preselect, initialMode };
    }
    if (subPath === 'invitations/form') {
      const data = await formScreenData(ctx, id);
      if (!data) return { kind: 'not_found' };
      return { kind: 'event-invitations-form', eventChrome, data };
    }
    if (subPath === 'invitations/log') {
      const data = await deliveryLogData(ctx, id);
      if (!data) return { kind: 'not_found' };
      return { kind: 'event-invitations-log', eventChrome, data };
    }
    if (subPath === 'live/duty' || subPath === 'live/monitor') {
      return { kind: 'redirect', to: `/events/${id}/live` };
    }
    const liveTab = LIVE_TABS[subPath];
    if (liveTab) {
      if (!can(actor, 'live.read', scope)) return denyToHome();
      return { kind: 'event-live', eventChrome, data: await liveScreen(ctx, event), tab: liveTab };
    }
    if (subPath === 'live/car-pass') {
      if (!can(actor, 'live.read', scope)) return denyToHome();
      return { kind: 'print-car-pass', data: await liveScreen(ctx, event) };
    }
    if (subPath === 'reports/bidding') {
      return { kind: 'redirect', to: `/events/${id}/plan` };
    }
    const reportTab = REPORT_TABS[subPath];
    if (reportTab) {
      if (!can(actor, 'reports.read', scope)) return denyToHome();
      return { kind: 'event-reports', eventChrome, data: await reportsScreen(ctx, event), tab: reportTab };
    }
    if (subPath === 'reports/print') {
      const rawReport = sp.report;
      const reportId = rawReport === undefined ? null : parseUuid<'DailyReport'>(rawReport);
      if (rawReport !== undefined && reportId === null) return { kind: 'not_found' };
      const printable = await printableReport(ctx, event, reportId);
      if (!printable) return { kind: 'not_found' };
      return { kind: 'print-reports', printable };
    }
  }

  return { kind: 'not_found' };
}
