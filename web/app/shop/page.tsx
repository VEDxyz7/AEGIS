import { shopSettings, siteSettings } from '../config';
import Till from './till';
import { pageMetadata } from '../metadata';

export const metadata = pageMetadata('AEGIS | Shop till', 'A shop opens its own payments.', true);
export default function Page() {
  const { chainId, rpc, demoKey } = siteSettings();
  return <Till chainId={chainId} rpc={rpc} {...shopSettings()} demo={!!demoKey}/>;
}
