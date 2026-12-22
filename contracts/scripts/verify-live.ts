import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { Contract, formatEther, getAddress } from 'ethers';
import { BSC_CHAIN, LOCAL_CHAIN, bscLogsRpc, bscRpc, connect, localRpc, protocol } from './networks.ts';
import { readLogRanges } from './log-ranges.ts';
import { expectedProgramme, main, small } from './programmes.ts';
import { getAegis, OperatorError, runtime } from './runtime.ts';
import { describe } from './transactions.ts';
import { attemptForbidden, checkTransferControls, gasVerdict } from './verification.ts';
import { familyStart, roles, strangerIndex, walletAt } from './wallets.ts';

const tokenAbi = ['event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
  'function confidentialBalanceOf(address) view returns (bytes32)'];
const localAcl = '0x50157cffd6bbfa2dece204a89ec419c23ef5755d';

async function cli() {
  const { values } = parseArgs({ options: { network: { type: 'string', default: 'testnet' }, file: { type: 'string' }, controls: { type: 'boolean' } } });
  if (!['local', 'testnet'].includes(values.network!)) throw new OperatorError('Only local and testnet verification are supported');
  const local = values.network === 'local';
  const rpc = local ? localRpc() : bscRpc();
  const provider = connect(rpc, local ? LOCAL_CHAIN : BSC_CHAIN);
  const logProvider = local ? provider : connect(bscLogsRpc(), BSC_CHAIN, { batchMaxCount: 1 });
  try {
    const chain = Number(BigInt(await provider.send('eth_chainId', [])));
    if (chain !== (local ? 31337 : 97)) throw new OperatorError('RPC returned the wrong chain');
    if (values.controls) {
      if (local) throw new OperatorError('The wrapper controls check requires BSC testnet');
      console.log(JSON.stringify(await checkTransferControls(provider)));
      return;
    }
    if (!values.file) throw new OperatorError('Pass --file with the programme deployment record');
    const manifest = JSON.parse(await readFile(values.file, 'utf8'));
    if (manifest.chainId !== chain || !['main', 'small'].includes(manifest.programme)) throw new OperatorError('Deployment record does not match this programme or network');
    const demo = manifest.programme === 'small' ? small : main;
    const expected = expectedProgramme(demo);
    const aegis = await getAegis(manifest.address, provider);
    const logAegis = await getAegis(manifest.address, logProvider);
    if (Number(BigInt(await logProvider.send('eth_chainId', []))) !== chain) throw new OperatorError('Log RPC returned the wrong chain');
    const endBlock = await logProvider.getBlockNumber();
    const address = await aegis.getAddress();
    const asset = await aegis.token();
    const localContext = local ? await runtime('local', false, demo) : undefined;
    const phrase = process.env.AEGIS_TEST_MNEMONIC;
    if (!local && !phrase) throw new OperatorError('Load the test mnemonic from the operator environment first');
    const signerAt = (i: number) => local ? provider.getSigner(i) : Promise.resolve(walletAt(phrase!, i).connect(provider));
    const acl = new Contract(local ? localAcl : protocol.acl,
      ['function persistAllowed(bytes32 handle,address account) view returns (bool)'], provider);
    let failed = false;
    const durations: number[] = [];
    const report = (name: string, ok: boolean, detail = '') => {
      failed ||= !ok;
      console.log(`${name}: ${ok ? 'PASS' : 'FAIL'}${detail && ` (${detail})`}`);
    };
    type Item = { handle: string; contract: string; bits?: 8 };
    /** Decrypts as this wallet, through the same path a real user takes. */
    const open = async (signer, items: Item[]): Promise<bigint[]> => {
      const userAddress = await signer.getAddress();
      if (localContext) {
        return Promise.all(items.map(async ({ handle, contract: contractAddress, bits }) => BigInt(await (bits === 8
          ? localContext.helpers.decryptUint8({ euint8: handle, contractAddress, userAddress })
          : localContext.helpers.decryptUint64({ euint64: handle, contractAddress, userAddress })))));
      }
      const { liveSdk } = await import('./sdk.ts');
      const sdk = liveSdk(rpc, signer);
      try {
        await sdk.permits.grantPermit([...new Set(items.map(item => item.contract))] as `0x${string}`[]);
        const values = await sdk.decryption.decryptValues(items.map(({ handle, contract }) =>
          ({ encryptedValue: handle as `0x${string}`, contractAddress: contract as `0x${string}` })));
        return items.map(({ handle }) => BigInt(values[handle]));
      } finally {
        try { await sdk.permits.clear(); } finally { sdk.terminate(); }
      }
    };
    try {
      const familySigners = await Promise.all(demo.sizes.map((_, i) => signerAt(familyStart + i)));
      const denied = await Promise.all([roles.indexOf('AUDITOR'), 5, 6, 7, strangerIndex].map(signerAt));
      if (await aegis.householdCount() !== BigInt(demo.sizes.length) || !(await aegis.swept())) {
        throw new OperatorError('Programme is incomplete or its roster count differs');
      }
      const token = new Contract(asset, tokenAbi, logProvider);
      const balanceToken = token.connect(provider);
      const events = await readLogRanges(manifest.block, endBlock,
        (from, to) => token.queryFilter(token.filters.ConfidentialTransfer(address), from, to));
      for (const [i, signer] of familySigners.entries()) {
        const wallet = await signer.getAddress();
        if (getAddress(await aegis.households(i)) !== getAddress(wallet)) throw new OperatorError('Roster differs from the derived test wallets');
        const [size, limit, total, ...coverage] = await Promise.all([
          aegis.householdSizeOf(i), aegis.limitOf(i), aegis.receivedOf(i), ...demo.rates.map((_, a) => aegis.coverageOf(i, a)),
        ]);
        const payments = events.filter(event => event.args.to === wallet).map(event => event.args.amount);
        const privateHandles = [size, limit, total, ...coverage, await balanceToken.confidentialBalanceOf(wallet), ...payments];
        const started = performance.now();
        try {
          const [openSize, openLimit, openTotal, ...receipts] = await open(signer, [{ handle: size, contract: address, bits: 8 },
            { handle: limit, contract: address }, { handle: total, contract: address },
            ...payments.map(handle => ({ handle, contract: asset }))]);
          const matches = openSize === BigInt(demo.sizes[i]) && openLimit === BigInt(demo.sizes[i]) * demo.limit && openTotal === expected.families[i];
          const adds = receipts.length === demo.rates.length && receipts.reduce((sum, value) => sum + value, 0n) === openTotal;
          report(`Family ${i + 1}`, matches && adds, !matches ? 'record differs' : adds ? '' : 'token receipts do not add up to the total');
          durations.push(Math.round(performance.now() - started));
        } catch { report(`Family ${i + 1}`, false, 'decryption or network error'); }
        try {
          for (const role of denied) {
            const reader = await role.getAddress();
            const grants = await Promise.all(privateHandles.map(handle => acl.persistAllowed(handle, reader)));
            if (grants.some(Boolean)) { failed = true; console.log(`Family ${i + 1}: FAIL (unauthorised ACL grant)`); }
          }
        } catch { failed = true; console.log(`Family ${i + 1}: FAIL (ACL network error; denial unverified)`); }
      }
      const transfersTo = (wallet: string) => events.filter(event => event.args.to === wallet).map(event => event.args.amount);
      const attempt = async (name: string, work: () => Promise<boolean>) => {
        try { report(name, await work()); } catch { report(name, false, 'decryption or network error'); }
      };
      const auditor = await signerAt(roles.indexOf('AUDITOR'));
      for (const agency of demo.rates.keys()) {
        const signer = await signerAt(roles.indexOf(`AGENCY_${agency + 1}`));
        await attempt(`Agency ${agency + 1} refund`, async () => {
          const refunds = transfersTo(await signer.getAddress());
          return refunds.length === 1 && (await open(signer, [{ handle: refunds[0], contract: asset }]))[0] === expected.agencies[agency].refund;
        });
        await attempt(`Auditor counts for agency ${agency + 1}`, async () => {
          const { full, reduced } = await aegis.roundOf(agency);
          const [openFull, openReduced] = await open(auditor, [{ handle: full, contract: address }, { handle: reduced, contract: address }]);
          return openFull === BigInt(expected.agencies[agency].full) && openReduced === BigInt(expected.agencies[agency].reduced);
        });
      }
      const treasury = await signerAt(roles.indexOf('TREASURY'));
      await attempt('Treasury amount', async () => {
        const sweeps = transfersTo(await treasury.getAddress());
        return sweeps.length === 1 && (await open(treasury, [{ handle: sweeps[0], contract: asset }]))[0] === expected.treasury;
      });
      const firstPayment = transfersTo(await familySigners[0].getAddress())[0];
      for (const [name, signer] of [['Agency 1 opening a family payment', await signerAt(roles.indexOf('AGENCY_1'))],
        ["Family 2 opening family 1's payment", familySigners[1]]] as const) {
        const outcome = firstPayment ? await attemptForbidden(() => open(signer, [{ handle: firstPayment, contract: asset }])) : 'unverified';
        report(name, outcome === 'refused', outcome);
      }
      const logs = await readLogRanges(manifest.block, endBlock,
        (from, to) => logAegis.queryFilter(logAegis.filters.Processed(), from, to));
      const sizes = new Map<string, number>();
      for (const row of logs) sizes.set(row.transactionHash, (sizes.get(row.transactionHash) ?? 0) + 1);
      for (const agency of demo.rates.keys()) {
        const rows = logs.filter(log => Number(log.args.agency) === agency);
        const name = `Round ${agency + 1} gas`;
        // The main programme pays its first round six families at a time, so that round has no per-family figures.
        const mustMeasure = manifest.programme === 'small' || agency > 0;
        if (rows.length !== demo.sizes.length || rows.some(row => sizes.get(row.transactionHash) !== 1)) {
          console.log(`${name}: not measured. It needs one family per transaction.`);
          if (!local && mustMeasure) failed = true;
          continue;
        }
        const gas = [[], []] as bigint[][];
        for (const row of rows) {
          const i = Number(row.args.household);
          if (i === 0 || i === demo.sizes.length - 1) continue;
          gas[Number(demo.coverage[i][agency])].push((await provider.getTransactionReceipt(row.transactionHash))!.gasUsed);
        }
        const { ok, comparison } = gasVerdict(manifest.programme, gas[1], gas[0]);
        console.log(`${name}, covered families: ${gas[1].join(' ')}`);
        console.log(`${name}, uncovered families: ${gas[0].join(' ')}`);
        console.log(`${name}: ${JSON.stringify(comparison)}`);
        if (local) console.log(`${name}: ${ok ? 'within' : 'outside'} the live threshold. Local storage is not encrypted, so this is information only.`);
        else report(name, ok);
      }
      const hashes = new Set<string>([...manifest.transactions.map(tx => tx.hash), ...logs.map(log => log.transactionHash)]);
      let gas = 0n, fees = 0n, hcu = 0n;
      let hcuRead = 0;
      for (const hash of hashes) {
        const receipt = await provider.getTransactionReceipt(hash);
        if (!receipt) { failed = true; continue; }
        gas += receipt.gasUsed; fees += receipt.fee;
        if (localContext && sizes.has(hash)) {
          const measurement = await localContext.computeHcu(hash).catch(() => null);
          if (measurement) { hcu += BigInt(measurement.globalHCU); hcuRead++; }
        }
      }
      if (!local) console.log(JSON.stringify(await checkTransferControls(provider)));
      durations.sort((a, b) => a - b);
      console.log(JSON.stringify({ privacy: failed ? 'FAIL' : 'PASS', ownersMeasured: durations.length,
        aclDenials: failed ? 'see failures' : 'PASS', decryptionMedianMs: durations[Math.floor(durations.length / 2)],
        gas: gas.toString(), processingHcu: hcuRead === sizes.size && hcuRead ? hcu.toString() : 'unavailable',
        totalTestBNBFees: formatEther(fees), scope: 'Recorded programme transactions; excludes wallet top-ups.' }));
      if (failed) process.exitCode = 1;
    } finally {
      await localContext?.close();
      localContext?.provider.destroy();
    }
  } finally { provider.destroy(); if (!local) logProvider.destroy(); }
}

await cli().catch(error => {
  console.error(`FAIL: ${describe(error)}`);
  process.exitCode = 1;
});
