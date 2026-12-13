import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/outfit';
import './globals.css';

export const metadata: Metadata = {
  title: 'FF PANEL SLAVES — All Premium Gaming Panels',
  description: 'Browse gaming panels, manage your INR wallet and access delivered keys at FF PANEL SLAVES.',
  icons: { icon: '/ff.svg', apple: '/ff.svg' },
};
export const viewport: Viewport = {
  themeColor: '#020704',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
