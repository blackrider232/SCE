import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { SkipLink, UiProviders } from '@/components/ui';
import { UpdatePrompt } from '@/components/shell/update-prompt';
import { THEME_BOOT_SCRIPT } from '@/core/prefs/boot';
import './globals.css';

// One variable UI face for the whole platform: Inter, with full Vietnamese coverage and tabular figures for data screens.
const inter = Inter({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'SCE', template: '%s · SCE' },
  description: 'Hệ thống quản trị nội bộ, Trung tâm Xúc tiến đầu tư và Hỗ trợ doanh nghiệp Hà Nội.',
  applicationName: 'SCE',
  appleWebApp: { capable: true, title: 'SCE', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: '/icons/app-icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
};

// The viewport sets no scale limits, so pinch zoom stays available (m2 BUG-36).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#14213d',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={inter.variable} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <Script id="theme-boot" strategy="beforeInteractive">
          {THEME_BOOT_SCRIPT}
        </Script>
        <SkipLink />
        <UiProviders>
          {children}
          <UpdatePrompt />
        </UiProviders>
      </body>
    </html>
  );
}
