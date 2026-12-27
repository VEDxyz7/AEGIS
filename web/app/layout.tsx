import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './base.css';
import './pages.css';

// Both fonts are served from this site. Their licences are beside the files.
const sans = localFont({ src: './fonts/hanken-grotesk-latin-wght-normal.woff2', weight: '100 900', variable: '--sans', fallback: ['system-ui', 'sans-serif'] });
const serif = localFont({ src: './fonts/lora-latin-wght-italic.woff2', weight: '400 700', style: 'italic', variable: '--serif', preload: false, adjustFontFallback: 'Times New Roman', fallback: ['Georgia', 'serif'] });

export const metadata: Metadata = { title: 'AEGIS | One shared limit. No shared records.', description: 'Aid agencies share one hidden limit for each family. A later payment fills only what is missing.',
  icons: { icon: { url: '/brand/aegis-mark.svg', type: 'image/svg+xml' } } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${sans.variable} ${serif.variable}`}><body>{children}</body></html>;
}
