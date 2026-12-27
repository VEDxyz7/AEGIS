import { giftSettings, siteSettings } from '../../config';
import CheckPage from './check-page';
import { pageMetadata } from '../../metadata';

export const metadata = pageMetadata('AEGIS | Check my gift', 'Check your own gift over a private connection.', true);
export default function Page() {
  const { chainId, rpc, demoKey } = siteSettings();
  return <CheckPage chainId={chainId} rpc={rpc} {...giftSettings()} demo={!!demoKey}/>;
}
