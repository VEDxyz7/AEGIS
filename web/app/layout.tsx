import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './workspace.css';

// Every font is served from this site. The licences are beside the files.
const sans = localFont({ src: [{ path: './fonts/DMSans_400Regular.ttf', weight: '400' }, { path: './fonts/DMSans_700Bold.ttf', weight: '700' }], variable: '--sans', fallback: ['system-ui', 'sans-serif'] });
const serif = localFont({ src: './fonts/Lora_400Regular_Italic.ttf', weight: '400', style: 'italic', variable: '--serif', preload: false, adjustFontFallback: 'Times New Roman', fallback: ['Georgia', 'serif'] });
const mono = localFont({ src: './fonts/DMMono_400Regular.ttf', weight: '400', variable: '--mono', preload: false, adjustFontFallback: false, fallback: ['ui-monospace', 'monospace'] });

export const metadata: Metadata = { title: 'AEGIS | One shared limit. No shared records.', description: 'Aid agencies share one hidden limit for each family. A later payment fills only what is missing.' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${sans.variable} ${serif.variable} ${mono.variable}`}><body>{children}</body></html>;
}
