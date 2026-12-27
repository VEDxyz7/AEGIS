import { cashSettings, shopSettings, siteSettings } from '../config';
import FamilyPage from './family-page';
import { pageMetadata } from '../metadata';

export const metadata = pageMetadata('AEGIS | Your support', 'Open your own record over a private connection.', true);
export default function Page() {
  return <FamilyPage {...siteSettings()} {...cashSettings()} shopsFile={shopSettings().file}/>;
}
