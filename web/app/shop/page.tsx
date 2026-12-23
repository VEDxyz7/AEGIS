import type { Metadata } from 'next';
import { shopSettings, siteSettings } from '../config';
import Till from './till';

export const metadata: Metadata = { title: 'AEGIS | Shop till', description: 'A shop opens its own payments.', robots: { index: false } };
export default function Page() {
  const { chainId, rpc } = siteSettings();
  return <Till chainId={chainId} rpc={rpc} {...shopSettings()}/>;
}
