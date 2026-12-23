'use client';

import { useEffect, useMemo, useState } from 'react';
import { ConnectionStatus, Contacted, usePrivateConnection } from '../family/connection';
import { SEPOLIA, encryptNumber, warmUp } from '../family/encrypt';
import { textOf } from '../family/note';
import { rpcProvider } from '../chain';

/** cUSDCMock on BSC testnet, the confidential test token. */
const TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78';
// check-build.mjs looks for this name and refuses to publish a site that holds it.
const RESULT = 'aegis-encrypt-test';

type Result = { ok: boolean; seconds: number; freeze: number; proofBytes?: number; error?: string };

export default function EncryptTest({ chainId, rpc, user }: { chainId: number; rpc: string; user: string }) {
  const provider = useMemo(() => rpcProvider(rpc, chainId), [rpc, chainId]);
  const { phase, setPhase, newRoute, connect } = usePrivateConnection({ rpc, chainId, provider, others: [SEPOLIA], chains: [SEPOLIA], mayReload: () => true });
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    let stopped = false;
    void (async () => {
      setPhase('connecting');
      if (!await connect() || stopped) return;
      const started = performance.now();
      // A late tick shows how long the page could not react.
      let last = started, freeze = 0;
      const tick = () => { const now = performance.now(); freeze = Math.max(freeze, now - last); last = now; };
      const heart = setInterval(tick, 20);
      const done = (rest: Omit<Result, 'seconds' | 'freeze'>) => { tick(); setResult({ ...rest, seconds: (performance.now() - started) / 1000, freeze: freeze / 1000 }); };
      try {
        await warmUp(rpc, chainId);
        const { handle, proof } = await encryptNumber(rpc, chainId, 1n, TOKEN, user);
        done({ ok: !!handle, proofBytes: (proof.length - 2) / 2 });
      } catch (error) {
        const causes: string[] = [];
        for (let e = error, i = 0; e && i < 5; e = (e as Error).cause, i++) causes.push(textOf(e));
        done({ ok: false, error: causes.join(' <- ') });
      } finally { clearInterval(heart); }
    })();
    return () => { stopped = true; };
  }, [chainId, connect, rpc, setPhase, user]);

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
