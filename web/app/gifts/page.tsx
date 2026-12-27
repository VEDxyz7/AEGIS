import { giftSettings, siteSettings } from '../config';
import GiftsPage from './gifts-page';
import { pageMetadata } from '../metadata';

export const metadata = pageMetadata('AEGIS | Private gifts', 'See the public result of a private giving round.');
export default function Page() {
  const { chainId, rpc, demoKey } = siteSettings();
  return <GiftsPage chainId={chainId} rpc={rpc} file={giftSettings().file} demo={!!demoKey}/>;
}
