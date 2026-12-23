import { Contract, Wallet } from 'ethers';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import {
  auditorFor,
  getGifts,
  giftsCommand,
  journalPath,
  load,
  localAcl,
  openReceipt,
  qualifying,
  watchLines,
} from './gifts.ts';
import { bscRpc, protocol, historyServers } from './networks.ts';
import { reader } from './reader.ts';
import { getAegis, artifact } from './runtime.ts';
import { eventsOf, programmeReceipts } from './history.ts';
import { attemptForbidden } from './verification.ts';
import { describe } from './transactions.ts';

/** Reads only. Private values remain in this invocation and only comparisons are printed. */
export async function verifyGifts(ctx, state, path: string, from?: string) {
  let passed = true;
  const report = (label: string, ok: boolean) => {
    passed &&= ok;
    console.log(`${label}: ${ok ? 'PASS' : 'FAIL'}`);
  };
  const attempt = async (label: string, work: () => Promise<boolean>) => {
    try {
      report(label, await work());
    } catch (error) {
      report(label, false);
    }
  };
  const g = await getGifts(state.gifts, ctx.provider);
  const aegis = await getAegis(state.programme, ctx.provider);
  const auditor = await auditorFor(ctx);
  const agency = ctx.agencies[0];
  const stranger = Wallet.createRandom().connect(ctx.provider);
  // A stopped local chain may trail wall time. Date its test permits against its own latest block.
  const open = ctx.local
    ? async (signer, items) => {
        const block = await ctx.provider.getBlock('latest');
        return Promise.all(
          items.map(({ handle, contract }) =>
            ctx.helpers.decryptUint64({
              euint64: handle,
              contractAddress: contract,
              userAddress: signer.address,
              options: {
                validity: {
                  startTimestamp: Math.min(block.timestamp, Math.floor(Date.now() / 1000)) - 3,
                  durationDays: 1,
                },
              },
            })
          )
        );
      }
    : reader(bscRpc());
  const acl = new Contract(
    ctx.local ? localAcl : protocol.acl,
    [
      'function persistAllowed(bytes32,address) view returns(bool)',
      'function isAllowedForDecryption(bytes32) view returns(bool)',
    ],
    ctx.provider
  );
  const file = journalPath(path, state.gifts);
  if (!existsSync(file)) {
    report('Journal available', false);
    return false;
  }
  const journal = load(file);
  let rows;
  try {
    rows = qualifying(watchLines(from), state.zcashStartHeight);
  } catch {
    report('Watcher available', false);
    return false;
  }
  const matches = journal.entries.map((entry) =>
    rows.find(
      (row) =>
        row.txid === entry.txid &&
        Number(row.outputId.split(':')[1]) === entry.pool &&
        Number(row.outputId.split(':')[2]) === entry.outputIndex
    )
  );
  const handles = await Promise.all(journal.entries.map((e) => g.giftOf(e.receipt)));
  await attempt(
    'Gift count matches journal',
    async () =>
      journal.gifts === state.gifts &&
      BigInt(journal.entries.length) === (await g.count()) &&
      new Set(journal.entries.map((e) => `${e.txid}:${e.pool}:${e.outputIndex}`)).size === journal.entries.length &&
      new Set(journal.entries.map((e) => e.receipt.toLowerCase())).size === journal.entries.length &&
      handles.every((h) => !/^0x0{64}$/.test(h))
  );
  await attempt(
    'Journal matches qualifying watcher outputs',
    async () => matches.every(Boolean) && matches.length === rows.length
  );
  let deposit: bigint | undefined, left: bigint | undefined, transferred: bigint | undefined;
  const [deposited, unspent] = await g.roundHandles();
  await attempt('Agency opens its deposit', async () => {
    [deposit] = await open(agency, [{ handle: deposited, contract: state.programme }]);
    return true;
  });
  await attempt('Auditor opens leftover', async () => {
    [left] = await open(auditor, [{ handle: unspent, contract: state.programme }]);
    return true;
  });
  const servers = ctx.local ? [ctx.provider] : historyServers();
  try {
    await attempt('Family token transfers match spent value', async () => {
      const receipts = await programmeReceipts(
        {
          programme: 'small',
          block: state.startBlock ?? Math.min(...state.transactions.map((tx) => tx.block)),
          transactions: state.transactions,
        },
        aegis,
        servers
      );
      const processed = await eventsOf(aegis, receipts);
      const batches = new Set(
        processed.filter((e) => e.name === 'Processed' && e.args.agency === 0n).map((e) => e.receipt.hash)
      );
      const asset = await aegis.token();
      const token = new Contract(asset, (await artifact('MockCUSD')).abi, ctx.provider);
      const transfers = (await eventsOf(token, receipts)).filter(
        (e) => e.name === 'ConfidentialTransfer' && e.args.from === state.programme && batches.has(e.receipt.hash)
      );
      if (transfers.length !== Number(await aegis.householdCount())) return false;
      const roster = await Promise.all(
        Array.from({ length: Number(await aegis.householdCount()) }, (_, i) => aegis.households(i))
      );
      if (
        new Set(transfers.map((e) => e.args.to)).size !== roster.length ||
        transfers.some((e) => !roster.includes(e.args.to))
      )
        return false;
      const values = await Promise.all(
        transfers.map(async (e) => {
          const i = roster.indexOf(e.args.to);
          const signer = ctx.local
            ? ctx.families[i]
            : (await import('./wallets.ts')).walletAt(process.env.AEGIS_TEST_MNEMONIC!, 8 + i).connect(ctx.provider);
          return (await open(signer, [{ handle: e.args.amount, contract: asset }]))[0];
        })
      );
      transferred = values.reduce((sum, value) => sum + value, 0n);
      return deposit !== undefined && left !== undefined && deposit - left === transferred;
    });
  } finally {
    if (!ctx.local) for (const provider of servers) provider.destroy();
  }
  await attempt('Public answer', async () => {
    if (transferred === undefined || matches.some((row) => !row)) return false;
    const giftValue = matches.reduce((sum, row) => sum + BigInt(row.amountZatoshis), 0n) * (await g.rate());
    return (await g.answer()) === (transferred >= giftValue ? 2n : 3n);
  });
  for (const [label, who] of [
    ['Stranger', stranger],
    ['Agency', agency],
    ['Auditor', auditor],
  ] as const) {
    await attempt(`${label} denied individual gifts`, async () => {
      if (
        !(await Promise.all(handles.map((handle) => acl.persistAllowed(handle, who.address)))).every((value) => !value)
      )
        return false;
      if (ctx.local && who === stranger) {
        return (await attemptForbidden(() => openReceipt(ctx, stranger, handles[0], state.gifts))) === 'refused';
      }
      return (await attemptForbidden(() => open(who, [{ handle: handles[0], contract: state.gifts }]))) === 'refused';
    });
  }
  await attempt('Individual gifts remain nonpublic', async () =>
    (await Promise.all(handles.map((h) => acl.isAllowedForDecryption(h)))).every((value) => !value)
  );
  await attempt('Total access follows agency choice', async () => {
    const handle = await g.totalHandle(),
      opened = await acl.isAllowedForDecryption(handle),
      confirmed = await g.totalConfirmed();
    const privateGrants = await Promise.all(
      [agency, auditor, stranger].map((who) => acl.persistAllowed(handle, who.address))
    );
    if (privateGrants.some(Boolean) || opened !== confirmed) return false;
    if (opened)
      return (
        matches.every(Boolean) &&
        (await g.openedTotal()) === matches.reduce((sum, row) => sum + BigInt(row.amountZatoshis), 0n)
      );
    return true;
  });
  return passed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  giftsCommand(['verify', ...process.argv.slice(2)])
    .catch((error) => {
      console.error(describe(error));
      process.exitCode = 1;
    })
    .finally(() => process.stdout.write('', () => process.exit()));
}
