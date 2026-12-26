import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Real-Time Cricket Match Centre',
  description:
    'Live ball-by-ball scores with zero missed balls, AI commentary, grounded Q&A, over predictions, and moderated fan chat.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icon.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#060a14',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#060a14] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
