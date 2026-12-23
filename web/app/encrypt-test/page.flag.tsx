import { computeAddress } from 'ethers';
import type { Metadata } from 'next';
import { siteSettings } from '../config';
import EncryptTest from './encrypt-test';

// Next.js sees this file only when NEXT_PUBLIC_ENCRYPT_TEST=1. See pageExtensions in next.config.ts.
export const metadata: Metadata = { title: 'AEGIS | Encryption test', robots: { index: false } };
export default function Page() {
  const { chainId, rpc, demoKey } = siteSettings();
  if (chainId !== 97 || !demoKey) throw new Error('The encryption test needs BSC testnet and the demo family');
  return <EncryptTest chainId={chainId} rpc={rpc} user={computeAddress(demoKey)}/>;
}
