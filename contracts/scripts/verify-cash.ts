import { parseArgs } from 'node:util';
import { Contract, getAddress } from 'ethers';
import { eventsOf, readReceipts } from './history.ts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, connect, historyServers, localRpc, protocol } from './networks.ts';
import { expectedProgramme, main, small } from './programmes.ts';
import { reader } from './reader.ts';
import { OperatorError, runtime } from './runtime.ts';
import { describe } from './transactions.ts';
import { attemptForbidden } from './verification.ts';
import { cashAgentIndex, familyNumber, familyStart, strangerIndex, walletAt } from './wallets.ts';

const tokenAbi = ['event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
  'function confidentialBalanceOf(address) view returns (bytes32)'];

/** Read-only. Checks one "Get my cash" transfer and never prints an amount. */
async function cli() {
  const { values } = parseArgs({ options: { network: { type: 'string', default: 'testnet' }, hash: { type: 'string' }, family: { type: 'string' } } });
  if (!['local', 'testnet'].includes(values.network!)) throw new OperatorError('Only local and testnet verification are supported');
  if (!/^0x[0-9a-f]{64}$/i.test(values.hash ?? '')) throw new OperatorError('Pass --hash with the transaction hash');
  const family = familyNumber(values.family);
  const local = values.network === 'local';
  const phrase = process.env.AEGIS_TEST_MNEMONIC;
  if (!local && !phrase) throw new OperatorError('Load the test mnemonic from the operator environment first');
  const rpc = local ? localRpc() : bscRpc();
  const provider = connect(rpc, local ? LOCAL_CHAIN : BSC_CHAIN);
  const servers = local ? [provider] : historyServers();
  let context;
  try {
    if (BigInt(await provider.send('eth_chainId', [])) !== (local ? LOCAL_CHAIN : BSC_CHAIN)) throw new OperatorError('RPC returned the wrong chain');
    context = local ? await runtime('local', false, main) : undefined;
    const open = reader(rpc, context);
    const signerAt = async (i: number) => local ? provider.getSigner(i) : walletAt(phrase!, i).connect(provider);
    const [wallet, agent, stranger] = await Promise.all([familyStart + family - 1, cashAgentIndex, strangerIndex].map(signerAt));
    const [walletAddress, agentAddress] = await Promise.all([wallet.getAddress(), agent.getAddress()]);
    const report = (name: string, ok: boolean, detail = '') => {
      if (!ok) process.exitCode = 1;
      console.log(`${name}: ${ok ? 'PASS' : 'FAIL'}${detail && ` (${detail})`}`);
    };
    const check = async (name: string, work: () => Promise<boolean>) => {
      try { report(name, await work()); } catch { report(name, false, 'decryption or network error'); }
    };

    const [receipt] = await readReceipts(servers, [values.hash!]);
    // Each local programme deploys its own test token, so only testnet has one fixed address.
    const asset = local ? receipt.to : getAddress(protocol.cUSDCMock);
    const token = new Contract(asset, tokenAbi, provider);
    const amount = (await eventsOf(token, [receipt])).find(event => event.name === 'ConfidentialTransfer'
      && event.args.from === walletAddress && event.args.to === agentAddress)?.args.amount as string | undefined;
    report('Transfer succeeded with no fee', receipt.status === 1 && receipt.from === walletAddress && receipt.to === asset
      && receipt.gasPrice === 0n && !!amount);

    // Families 1 to 4 were paid by both programmes, into the same wallet.
    const paid = expectedProgramme(main).families[family - 1] + (expectedProgramme(small).families[family - 1] ?? 0n);
    await check('Cash agent opens the full amount the family was paid', async () =>
      !!amount && (await open(agent, [{ handle: amount, contract: asset }]))[0] === paid);
    const outcome = amount ? await attemptForbidden(() => open(stranger, [{ handle: amount, contract: asset }])) : 'unverified';
    report('Stranger opening the amount', outcome === 'refused', outcome);
    await check('Family wallet is now empty', async () =>
      (await open(wallet, [{ handle: await token.confidentialBalanceOf(walletAddress), contract: asset }]))[0] === 0n);
  } finally {
    await context?.close();
    context?.provider.destroy();
    for (const server of new Set([provider, ...servers])) server.destroy();
  }
}

// Zama's SDK can keep threads alive, so end the process once the output is written.
await cli().catch(error => {
  console.error(`FAIL: ${describe(error)}`);
  process.exitCode = 1;
}).finally(() => process.stdout.write('', () => process.exit()));
