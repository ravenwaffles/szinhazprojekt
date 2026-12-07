import type { Metadata } from 'next';
import { DM_Sans, Oswald } from 'next/font/google';
import './globals.css';

// A latin-ext részhalmaz kell a magyar ékezetes betűkhöz (ő, ű)
const body = DM_Sans({ variable: '--font-body', subsets: ['latin', 'latin-ext'] });
const display = Oswald({ variable: '--font-display', subsets: ['latin', 'latin-ext'] });

export const metadata: Metadata = {
  title: 'Színházi és koncertjegy-foglaló',
  description: 'Színházi előadások és koncertek jegyfoglalása.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hu" className={`${body.variable} ${display.variable}`}>
      <body>
        {/* Filmtekercs-sávok (csak díszítés, a képernyőolvasó kihagyja) */}
        <div className="film-strip film-top" aria-hidden="true" />
        {children}
        <div className="film-strip film-bottom" aria-hidden="true" />
      </body>
    </html>
  );
}