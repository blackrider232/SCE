'use client';

import { usePathname } from 'next/navigation';
import { HomeSkeleton, PageSkeleton } from './page-skeleton';

/** The (app) loading state: the home screen has its own shape (panel over the hero), every other page the generic one. */
export function RouteSkeleton() {
  return usePathname() === '/' ? <HomeSkeleton /> : <PageSkeleton />;
}
