import type { Metadata, Viewport } from 'next';
import { Geist_Mono } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin', 'latin-ext'],
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
};

export const metadata: Metadata = {
  title: 'Drone Mission Control PL — Ocena warunków, stref PAŻP i planer lotów',
  applicationName: 'Drone Mission Control // PL',
  description:
    'Aplikacja Mission Control (PWA) dla pilotów BSP w Polsce: pogoda, wiatr na wysokości, indeks Kp, zakłócenia GNSS/RC, strefy DRA PAŻP, klasy UE C0–C4 oraz planer misji z checklistą przedstartową.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'DMC // PL',
  },
  icons: {
    icon: [
      { url: `${basePath}/icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { url: `${basePath}/icons/icon.svg`, type: 'image/svg+xml' },
    ],
    apple: [
      { url: `${basePath}/icons/apple-touch-icon.png`, sizes: '180x180', type: 'image/png' },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pl"
      data-theme="dark"
      className={`${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-mono text-[13px]">{children}</body>
    </html>
  );
}
