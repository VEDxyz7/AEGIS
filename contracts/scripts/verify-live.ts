import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { Contract, JsonRpcProvider, formatEther, getAddress } from 'ethers';
import { bscLogsRpc, bscRpc, localRpc, protocol } from './networks.ts';
import { readLogRanges } from './log-ranges.ts';
import { expectedProgramme, main, small } from './programmes.ts';
import { getAegis, OperatorError, runtime } from './runtime.ts';
import { checkTransferControls, gasComparison } from './verification.ts';
import { familyStart, roles, strangerIndex, walletAt } from './wallets.ts';

const tokenAbi = ['event ConfidentialTransfer(address indexed from,address indexed to,bytes32 indexed amount)',
  'function confidentialBalanceOf(address) view returns (bytes32)'];
const localAcl = '0x50157cffd6bbfa2dece204a89ec419c23ef5755d';

async function cli() {
  const { values } = parseArgs({ options: { network: { type: 'string', default: 'testnet' }, file: { type: 'string' }, controls: { type: 'boolean' } } });
  if (!['local', 'testnet'].includes(values.network!)) throw new OperatorError('Only local and testnet verification are supported');
  const local = values.network === 'local';
  const rpc = local ? localRpc() : bscRpc();
  const provider = new JsonRpcProvider(rpc);
  const logProvider = local ? provider : new JsonRpcProvider(bscLogsRpc(), undefined, { batchMaxCount: 1 });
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
        const handles = [size, limit, total];
        const privateHandles = [...handles, ...coverage, await balanceToken.confidentialBalanceOf(wallet),
          ...events.filter(event => event.args.to === wallet).map(event => event.args.amount)];
        const started = performance.now();
        try {
          let actual;
          if (localContext) actual = await Promise.all([
            localContext.helpers.decryptUint8({ euint8: size, contractAddress: address, userAddress: wallet }),
            ...[limit, total].map(euint64 => localContext.helpers.decryptUint64({ euint64, contractAddress: address, userAddress: wallet })),
          ]);
          else {
            const { liveSdk } = await import('./sdk.ts');
            const sdk = liveSdk(rpc, signer);
            try {
              await sdk.permits.grantPermit([address]);
              const values = await sdk.decryption.decryptValues(handles.map(encryptedValue => ({ encryptedValue, contractAddress: address })));
              actual = handles.map(handle => values[handle]);
            } finally {
              try { await sdk.permits.clear(); } finally { sdk.terminate(); }
            }
          }
          const equals = actual.every((value, j) => BigInt(value) === [BigInt(demo.sizes[i]), BigInt(demo.sizes[i]) * demo.limit, expected.families[i]][j]);
          console.log(`Family ${i + 1}: ${equals ? 'PASS' : 'FAIL'}`);
          failed ||= !equals;
          durations.push(Math.round(performance.now() - started));
        } catch {
          failed = true; console.log(`Family ${i + 1}: FAIL (decryption or network error)`);
        }
        try {
          for (const role of denied) {
            const grants = await Promise.all(privateHandles.map(handle => acl.persistAllowed(handle, role.address)));
            if (grants.some(Boolean)) { failed = true; console.log(`Family ${i + 1}: FAIL (unauthorised ACL grant)`); }
          }
        } catch { failed = true; console.log(`Family ${i + 1}: FAIL (ACL network error; denial unverified)`); }
      }
      const logs = await readLogRanges(manifest.block, endBlock,
        (from, to) => logAegis.queryFilter(logAegis.filters.Processed(), from, to));
      const sizes = new Map<string, number>();
      for (const row of logs) sizes.set(row.transactionHash, (sizes.get(row.transactionHash) ?? 0) + 1);
      if (sizes.size && [...sizes.values()].every(count => count === 1)) {
        for (const agency of demo.rates.keys()) {
          const gas = [[], []] as bigint[][];
          for (const log of logs) {
            const i = Number(log.args.household);
            if (Number(log.args.agency) !== agency || i === 0 || i === demo.sizes.length - 1) continue;
            const receipt = await provider.getTransactionReceipt(log.transactionHash);
            gas[Number(demo.coverage[i][agency])].push(receipt!.gasUsed);
          }
          const result = gasComparison(gas[1], gas[0]);
          console.log(`Round ${agency + 1} gas: ${JSON.stringify(result)}${local ? ' (local cleartext storage)' : ''}`);
          if (!local && result.status !== 'overlaps') failed = true;
        }
      } else {
        console.log('Gas privacy: not measured. The check requires a complete batch-size-one programme.');
        if (!local && manifest.batchSize === 1) failed = true;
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
  console.error(error instanceof OperatorError ? error.message : 'FAIL (verification RPC, relayer or deployment record error)');
  process.exitCode = 1;
});
