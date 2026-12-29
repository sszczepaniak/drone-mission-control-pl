import type { Metadata } from 'next';
import { Geist_Mono } from 'next/font/google';
import 'leaflet/dist/leaflet.css';
import './globals.css';

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin', 'latin-ext'],
});

export const metadata: Metadata = {
  title: 'Drone Mission Control PL — Ocena warunków, stref PAŻP i planer lotów',
  description:
    'Aplikacja Mission Control dla pilotów BSP w Polsce: pogoda, wiatr na wysokości, indeks Kp, zakłócenia GNSS/RC, strefy DRA PAŻP, klasy UE C0–C4 oraz planer misji z checklistą przedstartową.',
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
