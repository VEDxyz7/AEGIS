'use client';

import { useEffect, useMemo, useState } from 'react';
import { Wallet } from 'ethers';
import { ConnectionStatus, Contacted, ZAMA, usePrivateConnection } from '../family/connection';
import { textOf } from '../family/note';
import { ReadOnlyWallet, rpcProvider, type Address } from '../chain';
import files from './files.json';

/** cUSDCMock on BSC testnet, the confidential test token. */
const TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78';
/** Zama's library checks the public key against a contract on Ethereum Sepolia before it encrypts. */
const SEPOLIA = 'https://ethereum-sepolia-rpc.publicnode.com';
// check-build.mjs looks for this name and refuses to publish a site that holds it.
const RESULT = 'aegis-encrypt-test';

const load = async (file: string) => {
  const reply = await fetch(`/encryption/${file}`);
  if (!reply.ok) throw new Error('Run node scripts/save-encryption-files.mjs first');
  return new Uint8Array(await reply.arrayBuffer());
};

/** Encrypts the number 1 for the test token on the page itself. It sends no transaction and uses no key. */
async function encryptOne(rpc: string, user: string, publicKey: Uint8Array, crs: Uint8Array) {
  const [{ ZamaSDK }, { createConfig }, { bscTestnet, sepolia }, { web }] = await Promise.all([import('@zama-fhe/sdk'), import('@zama-fhe/sdk/ethers'),
    import('@zama-fhe/sdk/chains'), import('@zama-fhe/sdk/web')]);
  const main = rpcProvider(rpc, 97), other = rpcProvider(SEPOLIA, 11155111);
  // With a plain address the library gives up on a read after 10 seconds, which is too short for Nym.
  const through = (provider: typeof main) => ({ request: ({ method, params = [] }: { method: string; params?: unknown }) => provider.send(method, params as unknown[]) }) as never;
  const silent = { debug() {}, info() {}, warn() {}, error() {} };
  // The library's settings ask for a signer. This one is random, and encrypting never uses it.
  const signer = new ReadOnlyWallet(Wallet.createRandom().privateKey, main);
  const sdk = new ZamaSDK(createConfig({
    signer, telemetry: 'off', logger: silent, runtime: { singleThread: true },
    chains: [{ ...bscTestnet, network: through(main), keyVerification: { chain: { ...sepolia, network: through(other) } } }],
    relayers: { 97: web({ offloadEncrypt: false, batchRpcCalls: true, timeout: 240_000, fheEncryptionKey: {
      publicKeyBytes: { id: files.publicKey.id, bytes: publicKey }, crsBytes: { id: files.crs.id, capacity: files.crs.capacity as never, bytes: crs },
      metadata: { relayerUrl: ZAMA, chainId: 97 },
    } }) },
  }));
  try { return await sdk.encrypt({ values: [{ type: 'euint64', value: 1n }], contractAddress: TOKEN, userAddress: user as Address }); }
  finally { sdk.terminate(); main.destroy(); other.destroy(); }
}

type Result = { ok: boolean; seconds: number; freeze: number; handles?: number; proofBytes?: number; error?: string };

export default function EncryptTest({ chainId, rpc, user }: { chainId: number; rpc: string; user: string }) {
  const provider = useMemo(() => rpcProvider(rpc, chainId), [rpc, chainId]);
  const { phase, setPhase, newRoute, connect } = usePrivateConnection({ rpc, chainId, provider, others: [SEPOLIA], chains: [SEPOLIA], mayReload: () => true });
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    let stopped = false;
    void (async () => {
      setPhase('connecting');
      const both = Promise.all([load(files.publicKey.file), load(files.crs.file)]);
      both.catch(() => {});
      if (!await connect() || stopped) return;
      const started = performance.now();
      // A late tick shows how long the page could not react.
      let last = started, freeze = 0;
      const tick = () => { const now = performance.now(); freeze = Math.max(freeze, now - last); last = now; };
      const heart = setInterval(tick, 20);
      const done = (rest: Omit<Result, 'seconds' | 'freeze'>) => { tick(); setResult({ ...rest, seconds: (performance.now() - started) / 1000, freeze: freeze / 1000 }); };
      try {
        const { encryptedValues, inputProof } = await encryptOne(rpc, user, ...await both);
        done({ ok: true, handles: encryptedValues.length, proofBytes: (inputProof.length - 2) / 2 });
      } catch (error) {
        const causes: string[] = [];
        for (let e = error, i = 0; e && i < 5; e = (e as Error).cause, i++) causes.push(textOf(e));
        done({ ok: false, error: causes.join(' <- ') });
      } finally { clearInterval(heart); }
    })();
    return () => { stopped = true; };
  }, [connect, rpc, setPhase, user]);

  return <main id="content" className="workspace family-page">
    <h1>Encryption test</h1>
    <p>This page encrypts the number 1 over Nym. It sends no transaction.</p>
    <ConnectionStatus phase={phase} newRoute={newRoute} local={false}/>
    {phase === 'failed' && <p className="error" role="alert">The private connection failed.</p>}
    {phase === 'ready' && !result && <p role="status">Encrypting.</p>}
    {result && <pre id={RESULT}>{JSON.stringify(result)}</pre>}
    <Contacted local={false}/>
  </main>;
}
