import type { Metadata } from 'next';
import { giftSettings, siteSettings } from '../../config';
import CheckPage from './check-page';

export const metadata: Metadata = { title: 'AEGIS | Check my gift', description: 'Check your own gift over a private connection.', robots: { index: false } };
export default function Page() {
  const { chainId, rpc } = siteSettings();
  return <CheckPage chainId={chainId} rpc={rpc} {...giftSettings()}/>;
}
