import type { Metadata } from 'next';
import { giftSettings, siteSettings } from '../config';
import GiftsPage from './gifts-page';

export const metadata: Metadata = { title: 'AEGIS | Private gifts', description: 'See the public result of a private giving round.' };
export default function Page() {
  const { chainId, rpc } = siteSettings();
  return <GiftsPage chainId={chainId} rpc={rpc} file={giftSettings().file}/>;
}
