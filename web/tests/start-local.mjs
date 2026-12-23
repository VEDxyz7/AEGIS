import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { HDNodeWallet } from 'ethers';
import { saveGiftRound } from '../scripts/sync-gifts.mjs';
import { saveShops } from '../scripts/sync-shops.mjs';
import { startTunnelServer } from './tunnel-server.mjs';
const testExports = resolve('public/test-events');
const fixture = spawn(process.execPath, ['scripts/local-web-fixture.ts'], { cwd: '../contracts',
  env: { ...process.env, AEGIS_WEB_FIXTURE_EXPORTS: testExports }, stdio: ['ignore', 'pipe', 'inherit'] });
let app, tunnel;
const tunnelUrl = 'ws://127.0.0.1:3998';
// The one-person family, from the public development phrase every local Hardhat node uses.
const local = index => HDNodeWallet.fromPhrase('test '.repeat(11) + 'junk', undefined, `m/44'/60'/0'/0/${index}`);
const demoKey = local(50).privateKey;
const settingsPath = '.playwright-fixture.json';
function stop() {
  app?.kill(); fixture.kill(); void tunnel?.close(); rmSync(settingsPath, { force: true });
  rmSync(testExports, { force: true, recursive: true });
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
try {
  const lines = createInterface({ input: fixture.stdout });
  const ready = new Promise(resolve => lines.on('line', line => { if (line.startsWith('{"rpc":')) resolve(JSON.parse(line)); }));
  const settings = await Promise.race([ready, once(fixture, 'exit').then(() => { throw Error('Local node exited during setup'); })]);
  settings.agent = local(70).address;
  // The site's own script reduces each operator record to its public addresses.
  for (const [name, record] of [['gifts', settings.gifts.finished], ['gifts-open', settings.gifts.open]]) saveGiftRound(record, resolve(testExports, `${name}.json`));
  saveShops(settings.shops, resolve(testExports, 'shops.json'));
  writeFileSync(settingsPath, JSON.stringify(settings));
  tunnel = startTunnelServer({ port: 3998, rpc: settings.rpc, sponsorHost: 'sponsor.test' });
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '3022'], {
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_CHAIN_ID: '31337', NEXT_PUBLIC_RPC_URL: settings.rpc,
      NEXT_PUBLIC_TEST_TUNNEL: tunnelUrl, FAMILY_TEST_TUNNEL: tunnelUrl, NEXT_PUBLIC_SPONSOR_RPC_URL: 'http://sponsor.test', NEXT_PUBLIC_CASH_AGENT: settings.agent,
      NEXT_PUBLIC_DEMO_FAMILY_KEY: demoKey, NEXT_PUBLIC_EXAMPLE_RECEIPT: 'K7QF-2M9D-XW4R-8TB1', NEXT_PUBLIC_EVENTS_BASE: '/test-events',
      // Shops 1 and 3 are wallets 80 and 82 of the public development phrase.
      NEXT_PUBLIC_DEMO_SHOP_KEYS: `${local(80).privateKey},${local(82).privateKey}`, NEXT_PUBLIC_MAIN_ADDRESS: settings.main, NEXT_PUBLIC_SMALL_ADDRESS: settings.small,
      NEXT_PUBLIC_MAIN_BLOCK: String(settings.mainBlock), NEXT_PUBLIC_SMALL_BLOCK: String(settings.smallBlock) }, stdio: 'inherit',
  });
  const [status] = await once(app, 'exit');
  process.exitCode = status ?? 0;
} finally { stop(); }
