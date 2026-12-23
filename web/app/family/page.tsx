import type { Metadata } from 'next';
import { cashSettings, siteSettings } from '../config';
import FamilyPage from './family-page';

export const metadata: Metadata = { title: 'AEGIS | Your support', description: 'Open your own record over a private connection.', robots: { index: false } };
export default function Page() {
  return <FamilyPage {...siteSettings()} {...cashSettings()}/>;
}
