import type { Metadata } from 'next';
import './font.css';
import './workspace.css';

export const metadata: Metadata = { title: 'AEGIS | Programme workspace', description: 'Follow the progress of a shared aid programme.' };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
