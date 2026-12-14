import type { Metadata } from 'next';
import { Barlow, Barlow_Condensed, Roboto_Condensed } from 'next/font/google';
import type { ReactNode } from 'react';
import { Notes } from '@/components/ui';
import './globals.css';

const body = Barlow({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  adjustFontFallback: false,
});
const sign = Barlow_Condensed({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-sign',
  adjustFontFallback: false,
});
// Barlow has no peso sign, so this font supplies it.
const peso = Roboto_Condensed({ subsets: ['latin-ext'], variable: '--font-peso', adjustFontFallback: false });

export const metadata: Metadata = {
  title: 'Car Wash Management System',
  description: 'Reserve a wash, get a text when your car is done, and keep every payment and tip on record.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${sign.variable} ${peso.variable}`}>
      <body>
        {children}
        <Notes />
      </body>
    </html>
  );
}
