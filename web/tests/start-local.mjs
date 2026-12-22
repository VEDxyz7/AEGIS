import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { HDNodeWallet } from 'ethers';
const testExports = resolve('public/test-events');
const fixture = spawn(process.execPath, ['scripts/local-web-fixture.ts'], { cwd: '../contracts',
  env: { ...process.env, AEGIS_WEB_FIXTURE_EXPORTS: testExports }, stdio: ['ignore', 'pipe', 'inherit'] });
let app;
// The one-person family, from the public development phrase every local Hardhat node uses.
const demoKey = HDNodeWallet.fromPhrase('test '.repeat(11) + 'junk', undefined, "m/44'/60'/0'/0/9").privateKey;
const settingsPath = '.playwright-fixture.json';
function stop() {
  app?.kill(); fixture.kill(); rmSync(settingsPath, { force: true });
  rmSync(testExports, { force: true, recursive: true });
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
try {
  const lines = createInterface({ input: fixture.stdout });
  const ready = new Promise(resolve => lines.on('line', line => { if (line.startsWith('{"rpc":')) resolve(JSON.parse(line)); }));
  const settings = await Promise.race([ready, once(fixture, 'exit').then(() => { throw Error('Local node exited during setup'); })]);
  writeFileSync(settingsPath, JSON.stringify(settings));
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '3022'], {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_CHAIN_ID: '31337', NEXT_PUBLIC_RPC_URL: settings.rpc,
      NEXT_PUBLIC_DEMO_FAMILY_KEY: demoKey, NEXT_PUBLIC_EVENTS_BASE: '/test-events', NEXT_PUBLIC_MAIN_ADDRESS: settings.main, NEXT_PUBLIC_SMALL_ADDRESS: settings.small,
      NEXT_PUBLIC_MAIN_BLOCK: String(settings.mainBlock), NEXT_PUBLIC_SMALL_BLOCK: String(settings.smallBlock) }, stdio: 'inherit',
  });
  const [status] = await once(app, 'exit');
  process.exitCode = status ?? 0;
} finally { stop(); }
