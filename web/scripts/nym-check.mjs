// Does every service AEGIS needs answer through Nym? Read-only: no wallet, no family data, no transaction.
//   node scripts/nym-check.mjs             through Nym, then directly
//   node scripts/nym-check.mjs --direct    directly only, to test this script itself
import { Contract, FetchRequest, JsonRpcProvider, Wallet } from 'ethers';

const services = { chain: 'https://bsc-testnet.bnbchain.org', history: 'https://bsc-prebsc-dataseed.bnbchain.org',
  zama: 'https://relayer.testnet.zama.org', sponsor: 'https://bsc-megafuel-testnet.nodereal.io/' };
const programme = '0x0FF73a07cE50d254C39d69a141E0dc9c3B122062', token = '0xbD875FBC6048461f703691793049Da082CeF9e78';
const direct = globalThis.fetch, directGetUrl = FetchRequest.createGetUrlFunc();
const ours = new Set(Object.values(services).map(url => new URL(url).hostname));
const hostOf = input => new URL(input instanceof Request ? input.url : String(input)).hostname;
const seen = new Map();
const count = host => seen.set(host, (seen.get(host) ?? 0) + 1);

/** Nym's own setup calls must stay direct, so only our four services are rerouted. */
function route(send, getUrl) {
  globalThis.fetch = (input, init) => { const host = hostOf(input); if (!ours.has(host)) return direct(input, init); count(host); return send(input, init); };
  FetchRequest.registerGetUrl((request, signal) => { count(new URL(request.url).hostname); return getUrl(request, signal); });
}
async function rpc(url, method, params) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { result, error } = await response.json();
  if (error) throw new Error(error.message);
  return result;
}

async function zama() {
  const [{ ZamaSDK }, { createConfig }, { node }, { bscTestnet }] = await Promise.all([import('@zama-fhe/sdk'), import('@zama-fhe/sdk/ethers'), import('@zama-fhe/sdk/node'), import('@zama-fhe/sdk/chains')]);
  const provider = new JsonRpcProvider(services.chain, 97, { staticNetwork: true, batchMaxCount: 1 });
  const { funded } = await new Contract(programme, ['function roundOf(uint256) view returns(tuple(uint8 status,uint32 next,bytes32 rate,bytes32 covered,bytes32 left,bytes32 full,bytes32 reduced,bytes32 funded))'], provider).roundOf(0);
  const sdk = new ZamaSDK(createConfig({ chains: [{ ...bscTestnet, network: services.chain }], relayers: { 97: node() }, signer: Wallet.createRandom().connect(provider), permitTTL: 1, telemetry: 'off' }));
  return async () => { const { decryptionProof } = await sdk.decryption.decryptPublicValues([funded]); if (decryptionProof.length < 200) throw new Error('no proof'); };
}
const checks = {
  'BNB state': async () => { if (await rpc(services.chain, 'eth_chainId', []) !== '0x61') throw new Error('wrong chain'); },
  'BNB history': async () => { const head = Number(await rpc(services.history, 'eth_blockNumber', []));
    if (!Array.isArray(await rpc(services.history, 'eth_getLogs', [{ address: programme, fromBlock: `0x${(head - 4999).toString(16)}`, toBlock: `0x${head.toString(16)}` }]))) throw new Error('no logs'); },
  'Fee sponsor': async () => { const answer = await rpc(services.sponsor, 'pm_isSponsorable', [{ from: '0x000000000000000000000000000000000000dEaD', to: token, value: '0x0', data: '0x', gas: '0x7a120' }]);
    if (!('sponsorable' in answer || 'Sponsorable' in answer)) throw new Error('unexpected answer'); },
};
async function measure(label, runs) {
  const rows = []; let failed = false;
  for (const [name, check] of Object.entries({ ...checks, 'Zama decryption': await zama() })) {
    const times = []; let problem = '';
    for (let i = 0; i < runs; i++) { const start = performance.now(); try { await check(); times.push(performance.now() - start); } catch (error) { problem = String(error?.message ?? error).split('\n')[0].slice(0, 120); } }
    times.sort((a, b) => a - b); failed ||= times.length < runs;
    rows.push({ route: label, service: name, passed: `${times.length}/${runs}`, 'median ms': times.length ? Math.round(times[Math.floor(times.length / 2)]) : '-', problem });
  }
  console.table(rows); return !failed;
}

let ok = true;
try {
  if (!process.argv.includes('--direct')) {
    const { setupMixTunnel, mixFetch, mixGetUrl } = await import('@nymproject/mix-fetch');
    const start = performance.now(); await setupMixTunnel({ clientId: `aegis-check-${Date.now()}` });
    console.log(`Nym connected in ${((performance.now() - start) / 1000).toFixed(1)} s`);
    const echo = 'https://api.ipify.org?format=json';
    const [through, plain] = [await (await mixFetch(echo)).json(), await (await direct(echo)).json()];
    console.log(`An echo service saw a different address through Nym: ${through.ip !== plain.ip ? 'yes' : 'NO'}`); ok = through.ip !== plain.ip;
    route(mixFetch, mixGetUrl); ok = await measure('Nym', 5) && ok; console.log('requests sent through Nym:', Object.fromEntries(seen)); seen.clear();
  }
  route(direct, directGetUrl); const plainOk = await measure('direct', 5); if (process.argv.includes('--direct')) { ok = plainOk; console.log('requests:', Object.fromEntries(seen)); }
  console.log(ok ? 'PASS' : 'FAIL: read the problem column. Stop and tell Yash.');
} catch (error) { ok = false; console.error('FAIL:', String(error?.message ?? error).slice(0, 300)); }
process.exit(ok ? 0 : 1);
