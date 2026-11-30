// Contract of feature `bidding` (M9): missions, bidding packages, their process steps, the activity trail, process
// templates and the legal library.

import type { EventId, Instant, IsoDate, SafeUrl, UserId, Uuid, Version, Vnd } from '@/core/brand';
import type { DepartmentName } from '@/core/vocab';

export type MissionId = Uuid<'BidMission'>;
export type PackageId = Uuid<'BidPackage'>;
export type StepId = Uuid<'BidStep'>;
export type ProcessId = Uuid<'BidProcess'>;
export type LegalDocId = Uuid<'BidLegalDoc'>;

export type DayType = 'workday' | 'calendar';
export interface LinkRef { name: string; url: SafeUrl }
export interface SubTask { id: string; name: string; done: boolean }
/** The standard form of a step: a Word/Excel file or a Google Docs link the officer starts from. */
export interface TemplateForm { name: string; url: SafeUrl }

/** Nhiệm vụ chính. */
export interface Mission {
  id: MissionId;
  name: string;
  deadline: IsoDate;
  ownerUserId: UserId | null;
  ownerName: string;
  department: DepartmentName | null;
  completed: boolean;
  updatedAt: Instant;
  version: Version;
}

/** Nhiệm vụ cụ thể (gói thầu). */
export interface BidPackage {
  id: PackageId;
  missionId: MissionId;
  name: string;
  processTitle: string;
  biddingMethod: string;
  contractType: string;
  eventId: EventId | null;
  startDate: IsoDate;
  ownerUserId: UserId | null;
  ownerName: string;
  department: DepartmentName | null;
  budget: Vnd | null;
  winningBid: Vnd | null;
  contractor: string;
  contractDate: IsoDate | null;
  note: string;
  completed: boolean;
  archived: boolean;
  archivedAt: Instant | null;
  updatedAt: Instant;
  version: Version;
}

/** One step of a package's process. */
export interface BidStep {
  id: StepId;
  packageId: PackageId;
  sort: number;
  name: string;
  deadline: IsoDate;
  /** The step's norm: days after the previous step, used when a date moves and the rest shifts. */
  days: number;
  dayType: DayType;
  completed: boolean;
  completedByName: string;
  completedAt: Instant | null;
  links: ReadonlyArray<LinkRef>;
  subTasks: ReadonlyArray<SubTask>;
  templateForm: TemplateForm | null;
  templateStepUid: string | null;
  isCustom: boolean;
  version: Version;
}

export interface Activity { id: string; packageId: PackageId; at: Instant; byName: string; text: string }

export interface ProcessStep {
  name: string;
  days: number;
  dayType: DayType;
  templateForm: TemplateForm | null;
  stepUid?: string;
  prevNames?: ReadonlyArray<string>;
}

export interface ProcessTemplate {
  id: ProcessId;
  key: string;
  title: string;
  steps: ReadonlyArray<ProcessStep>;
  sort: number;
  updatedAt: Instant;
  version: Version;
}

export type LegalCategory = 'chung' | 'thamkhao';
export interface LegalDoc {
  id: LegalDocId;
  category: LegalCategory;
  number: string;
  title: string;
  links: ReadonlyArray<LinkRef>;
  sort: number;
  updatedAt: Instant;
  version: Version;
}

export interface EventSummaryRef {
  id: EventId;
  name: string;
  eventDate: IsoDate;
  department: DepartmentName;
}

export interface EventLinkedBidStep {
  id: StepId;
  name: string;
  deadline: IsoDate;
  completed: boolean;
  completedAt: Instant | null;
  completedByName: string;
  overdue: boolean;
  dueSoon: boolean;
}

export interface EventLinkedBidPackage {
  id: PackageId;
  version?: Version;
  missionId: MissionId;
  missionTitle: string;
  name: string;
  processTitle: string;
  biddingMethod: string;
  contractType: string;
  department: DepartmentName | null;
  ownerName: string;
  budget: Vnd | null;
  winningBid: Vnd | null;
  contractor: string;
  completed: boolean;
  doneSteps: number;
  totalSteps: number;
  currentStepName: string | null;
  nextDeadline: IsoDate | null;
  overdueSteps: number;
  steps: ReadonlyArray<EventLinkedBidStep>;
}

export interface LinkableBidPackageRef {
  id: PackageId;
  version: Version;
  name: string;
  eventId: EventId | null;
  budget: Vnd | null;
  winningBid: Vnd | null;
  ownerName: string;
  canLink: boolean;
}

export interface LinkableBidMission {
  id: MissionId;
  name: string;
  department: DepartmentName | null;
  ownerName: string;
  packages: ReadonlyArray<LinkableBidPackageRef>;
}

export interface BiddingHomeDigest {
  totalPackages: number;
  activePackages: number;
  completedPackages: number;
  overduePackages: number;
  upcomingSteps: ReadonlyArray<{
    packageId: PackageId;
    packageTitle: string;
    missionTitle: string;
    stepName: string;
    deadline: IsoDate;
    daysLeft: number;
    assigneeName: string;
  }>;
}

export interface BiddingData {
  missions: ReadonlyArray<Mission>;
  packages: ReadonlyArray<BidPackage>;
  steps: ReadonlyArray<BidStep>;
  processes: ReadonlyArray<ProcessTemplate>;
  events?: ReadonlyArray<EventSummaryRef>;
}

declare module '@/core/permissions' {
  interface PermissionMap {
    'bidding.read': true;
    'bidding.view': true;
    'bidding.work': true;
    'bidding.manage': true;
    'bidding.templates': true;
    'bidding.activity.read': true;
  }
}
