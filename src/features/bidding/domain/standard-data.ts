// The four standard procurement processes (39 steps) and the legal documents of the old tool, as the migration seeds
// them (202611061300_bidding_tables.sql). Kept as data so the dev runtime and the tests seed the same.

import type { LegalCategory, ProcessStep } from '../contract';
import data from './standard-data.json';

export const STANDARD_PROCESSES = data.processes as ReadonlyArray<{ key: string; title: string; steps: ReadonlyArray<ProcessStep>; sort: number }>;
export const STANDARD_LEGAL_DOCS = data.docs as ReadonlyArray<{ category: LegalCategory; number: string; title: string; links: ReadonlyArray<{ name: string; url: string }>; sort: number }>;
