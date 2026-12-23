import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { randomInt } from 'node:crypto';
import { AbiCoder, Contract, Wallet, ZeroHash, getAddress, getCreateAddress, parseEther } from 'ethers';
import { privateKeyToAccount } from 'viem/accounts';
import { BSC_CHAIN, bscRpc, connect, localRpc, protocol } from './networks.ts';
import { GAS_LIMIT } from './keeper.ts';
import { small } from './programmes.ts';
import { deploy, enrol, fund, keep, prepare } from './run-programme.ts';
import { OperatorError, artifact, getAegis, getFactory, runtime } from './runtime.ts';
import { describe, quiet, write } from './transactions.ts';
import { receiptIn, receiptWallet } from './receipt.ts';
import { reader } from './reader.ts';
import { roles, walletAt } from './wallets.ts';

const gas = { gasLimit: GAS_LIMIT };
export const DEMO_RATE = 1_000n;
export const localAcl = '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D';
export function save(path: string, data) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  renameSync(temporary, path);
}
export const journalPath = (path: string, address: string) =>
  join(dirname(path), `gifts-journal-${address.toLowerCase()}.json`);
export function load(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'));
}
export async function getGifts(address: string, signer) {
  return new Contract(getAddress(address), (await artifact('Gifts')).abi, signer);
}

function lock(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  if (existsSync(path)) {
    const pid = Number(readFileSync(path, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw new OperatorError('Cannot identify gifts command lock owner');
    try {
      process.kill(pid, 0);
      throw new OperatorError('Another gifts command is running');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
      unlinkSync(path);
    }
  }
  writeFileSync(path, String(process.pid), { flag: 'wx', mode: 0o600 });
  return () => unlinkSync(path);
}
export async function auditorFor(ctx) {
  if (ctx.local) return ctx.provider.getSigner(roles.indexOf('AUDITOR'));
  const phrase = process.env.AEGIS_TEST_MNEMONIC;
  if (!phrase) throw new OperatorError('Load the test wallet environment before using the auditor');
  const signer = walletAt(phrase, roles.indexOf('AUDITOR')).connect(ctx.provider);
  if (signer.address !== ctx.auditorAddress)
    throw new OperatorError('Derived auditor differs from programme configuration');
  return signer;
}
export function watchLines(from?: string) {
  const text = from
    ? readFileSync(from, 'utf8')
    : execFileSync(process.execPath, [new URL('../../zcash-test/watch.mjs', import.meta.url).pathname], {
        encoding: 'utf8',
        timeout: 240_000,
        maxBuffer: 8 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH, HOME: process.env.HOME },
      });
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}
function zcashHeight(local: boolean, height?: string) {
  if (height !== undefined) {
    if (!local || !/^\d+$/.test(height) || !Number.isSafeInteger(Number(height)))
      throw new OperatorError('Explicit Zcash height is local-test only');
    return Number(height);
  }
  const base = join(homedir(), 'aegis-zcash-test');
  const info = JSON.parse(
    execFileSync(
      join(base, 'zcash-devtool/target/release/zcash-devtool'),
      ['wallet', '-w', join(base, 'watcher'), 'get-info'],
      {
        encoding: 'utf8',
        timeout: 60_000,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH, HOME: process.env.HOME },
      }
    )
  );
  if (info.chain_name !== 'test' || !Number.isSafeInteger(info.chain_tip_height))
    throw new OperatorError('Zcash server did not return a testnet height');
  return info.chain_tip_height;
}
export function qualifying(rows, since: number) {
  const seen = new Map();
  for (const row of rows) {
    const parts = String(row.outputId).split(':');
    if (
      !/^[a-f0-9]{64}$/i.test(row.txid) ||
      parts[0] !== row.txid ||
      !/^[234]$/.test(parts[1]) ||
      !/^\d+$/.test(parts[2]) ||
      !Number.isSafeInteger(row.height) ||
      !Number.isSafeInteger(row.confirmations) ||
      !/^\d+$/.test(row.amountZatoshis)
    ) {
      throw new OperatorError('Watcher record has an invalid shape');
    }
    const amount = BigInt(row.amountZatoshis);
    if (row.height <= since || row.confirmations < 10 || amount < 100_000n) continue;
    if (amount > 1_000_000_000_000n) throw new OperatorError('Gift exceeds the supported per-gift limit');
    const prior = seen.get(row.outputId);
    if (prior && (prior.amountZatoshis !== row.amountZatoshis || prior.memo !== row.memo))
      throw new OperatorError('Conflicting watcher output records');
    seen.set(row.outputId, row);
  }
  return [...seen.values()];
}
function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function fault(ctx, where: string) {
  if (ctx.local && process.env.AEGIS_GIFTS_STOP === where) throw new OperatorError(`Test interruption at ${where}`);
}
export async function openReceipt(ctx, signer, handle: string, address: string) {
  if (!ctx.local) return (await reader(bscRpc())(signer, [{ handle, contract: address }]))[0];
  const transportKeyPair = await ctx.client.generateTransportKeyPair();
  const signedPermit = await ctx.client.signLegacyDecryptionPermit({
    contractAddresses: [address],
    startTimestamp: Math.min((await ctx.provider.getBlock('latest')).timestamp, Math.floor(Date.now() / 1000)) - 3,
    durationSeconds: 86_400,
    signerAddress: signer.address,
    signer: privateKeyToAccount(signer.privateKey),
    transportKeyPair,
  });
  const values = await ctx.client.decryptValues({
    encryptedValues: [handle],
    contractAddress: address,
    transportKeyPair,
    signedPermit,
  });
  return BigInt(values[0].value);
}
async function hiddenCode() {
  process.stdout.write('Receipt code: ');
  if (!process.stdin.isTTY) {
    let value = '';
    for await (const chunk of process.stdin) value += chunk;
    process.stdout.write('\n');
    return value.trim();
  }
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise<string>((resolve, reject) => {
    let value = '';
    const done = (error?: Error) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('data', read);
      process.stdout.write('\n');
      error ? reject(error) : resolve(value);
    };
    const read = (chunk: Buffer) => {
      for (const byte of chunk) {
        if (byte === 3) {
          done(new OperatorError('Receipt entry cancelled'));
          return;
        }
        if (byte === 13 || byte === 10) {
          done();
          return;
        }
        if (byte === 127) value = value.slice(0, -1);
        else if (byte >= 32) value += String.fromCharCode(byte);
      }
    };
    process.stdin.on('data', read);
  });
}
async function publicTotal(ctx, handle: string) {
  if (ctx.local) {
    const r = await ctx.helpers.decryptPublicUint64WithSignatures({ euint64: handle });
    return { value: r.clearValue, proof: r.checkSignaturesArgs.decryptionProof };
  }
  const { liveSdk } = await import('./sdk.ts');
  const sdk = liveSdk(bscRpc(), ctx.keeper);
  try {
    const r = await sdk.decryption.decryptPublicValues([handle]);
    return {
      value: AbiCoder.defaultAbiCoder().decode(['uint64'], r.abiEncodedClearValues)[0],
      proof: r.decryptionProof,
    };
  } finally {
    sdk.terminate();
  }
}

export async function giftsCommand(args = process.argv.slice(2)) {
  const {
    positionals: [command],
    values,
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      network: { type: 'string', default: 'local' },
      record: { type: 'string' },
      'confirm-testnet': { type: 'boolean', default: false },
      from: { type: 'string' },
      'zcash-height': { type: 'string' },
      'open-total': { type: 'boolean', default: false },
      receipt: { type: 'boolean', default: false },
    },
  });
  if (!['start', 'count', 'finish', 'check', 'verify'].includes(command))
    throw new OperatorError('Use gifts start, count, finish or check');
  const target = values.network!;
  if (!['local', 'testnet'].includes(target)) throw new OperatorError('Only local and testnet are supported');
  const readonly = ['check', 'verify'].includes(command);
  const path = values.record ?? `deployments/${target}-gifts.json`;
  // Read commands never require or use transaction approval. The runtime prepares signers but sends nothing.
  const ctx =
    command === 'check' && target === 'testnet'
      ? (() => {
          const provider = connect(bscRpc(), BSC_CHAIN);
          return { local: false, provider, keeper: provider };
        })()
      : await runtime(target, readonly || values['confirm-testnet'], small);
  if (BigInt(await ctx.provider.send('eth_chainId', [])) !== (ctx.local ? 31337n : 97n)) {
    ctx.provider.destroy();
    throw new OperatorError('RPC returned an unexpected chain ID');
  }
  const unlock = readonly ? () => {} : lock(`${path}.lock`);
  try {
    const chainId = ctx.local ? 31337 : 97;
    let state = existsSync(path) ? load(path) : undefined;
    if (state && state.chainId !== chainId) throw new OperatorError('Gifts record belongs to another chain');
    const record = (stage, receipt) => {
      fault(ctx, `start-${stage}`);
      if (!state.transactions.some((tx) => tx.hash === receipt.hash))
        state.transactions.push({ stage, hash: receipt.hash, block: receipt.blockNumber });
      if (stage === 'localMockDeployment') state.asset = receipt.contractAddress;
      if (stage === 'deploy') state.programme = receipt.contractAddress;
      if (stage === 'giftsDeploy') state.gifts = receipt.contractAddress;
      save(path, state);
    };
    const send = async (stage, signer, work, landed?) =>
      write({
        role: stage,
        stage,
        signer,
        send: work,
        record: (name, receipt) => {
          if (name === 'record') fault(ctx, 'sent');
          record(name, receipt);
        },
        landed,
      });
    if (command === 'start') {
      if (!state) {
        state = {
          chainId,
          startBlock: await ctx.provider.getBlockNumber(),
          zcashStartHeight: zcashHeight(ctx.local, values['zcash-height']),
          transactions: [],
        };
        save(path, state);
      }
      await quiet(
        ctx.provider,
        await Promise.all([ctx.deployer, ctx.registrar, ctx.keeper, ...ctx.agencies].map((s) => s.getAddress()))
      );
      if (!state.programmeIntent) {
        const nonce = await ctx.provider.getTransactionCount(await ctx.deployer.getAddress(), 'pending');
        state.programmeIntent = {
          nonce: nonce + (ctx.local ? 1 : 0),
          address: getCreateAddress({ from: await ctx.deployer.getAddress(), nonce: nonce + (ctx.local ? 1 : 0) }),
        };
        save(path, state);
      }
      if ((await ctx.provider.getCode(state.programmeIntent.address)) !== '0x')
        state.programme = state.programmeIntent.address;
      if (!state.programme && ctx.local && !state.asset) {
        const address = getCreateAddress({ from: ctx.deployer.address, nonce: state.programmeIntent.nonce - 1 });
        if ((await ctx.provider.getCode(address)) !== '0x') state.asset = address;
      }
      if (!state.programme) {
        const current = await ctx.provider.getTransactionCount(await ctx.deployer.getAddress(), 'pending');
        if (state.asset) {
          if (current !== state.programmeIntent.nonce)
            throw new OperatorError('Programme deployment nonce differs. Inspect its receipt before retrying');
          const factory = await getFactory('Aegis', ctx.deployer);
          const now = Number(BigInt((await ctx.provider.send('eth_getBlockByNumber', ['latest', false])).timestamp));
          await send('deploy', ctx.deployer, () =>
            factory.deploy(
              state.asset,
              ctx.registrar.address,
              ctx.auditorAddress,
              ctx.treasuryAddress,
              small.limit,
              small.minGroup,
              now + 172800,
              ctx.agencies.map((a) => a.address),
              120,
              120,
              gas
            )
          );
        } else {
          if (current !== state.programmeIntent.nonce - (ctx.local ? 1 : 0))
            throw new OperatorError('Programme deployment outcome uncertain. Inspect the reserved address');
          await deploy(ctx, small, { closeIn: 172800, sweepDelay: 120, cancelDelay: 120 }, record);
        }
      }
      if (state.programme.toLowerCase() !== state.programmeIntent.address.toLowerCase())
        throw new OperatorError('Unexpected programme deployment address');
      const programme = await getAegis(state.programme, ctx.provider);
      if (
        (await programme.auditor()) !== ctx.auditorAddress ||
        (await programme.agencies(0)) !== ctx.agencies[0].address
      )
        throw new OperatorError('Programme roles differ');
      if (!state.giftsIntent) {
        const nonce = await ctx.provider.getTransactionCount(ctx.deployer.address, 'pending');
        state.giftsIntent = { nonce, address: getCreateAddress({ from: ctx.deployer.address, nonce }) };
        save(path, state);
      }
      if ((await ctx.provider.getCode(state.giftsIntent.address)) !== '0x') state.gifts = state.giftsIntent.address;
      if (!state.gifts) {
        if ((await ctx.provider.getTransactionCount(ctx.deployer.address, 'pending')) !== state.giftsIntent.nonce)
          throw new OperatorError('Gifts deployment outcome uncertain. Inspect the reserved address');
        const factory = await getFactory('Gifts', ctx.deployer);
        await send('giftsDeploy', ctx.deployer, () => factory.deploy(state.programme, 0, gas));
      }
      const needed = parseEther('0.002') - (await ctx.provider.getBalance(ctx.auditorAddress));
      if (needed > 0n)
        await send('auditorFees', ctx.deployer, () =>
          ctx.deployer.sendTransaction({ to: ctx.auditorAddress, value: needed, gasLimit: 21000 })
        );
      save(path, state);
      console.log(`Programme ${state.programme}\nGifts ${state.gifts}\nStart complete. Test coins only.`);
      return;
    }
    if (!state?.programme || !state.gifts) throw new OperatorError('Run gifts start first');
    if ((await ctx.provider.getCode(state.gifts)) === '0x')
      throw new OperatorError('No Gifts deployment at the saved address');
    const g = await getGifts(state.gifts, ctx.keeper);
    if ((await g.programme()) !== state.programme || (await g.agencyIndex()) !== 0n)
      throw new OperatorError('Saved Gifts configuration differs');
    if (command === 'verify') {
      const { verifyGifts } = await import('./verify-gifts.ts');
      const ok = await verifyGifts(ctx, state, path, values.from);
      if (!ok) process.exitCode = 1;
      return;
    }
    if (command === 'check') {
      if (values.receipt) {
        const signer = (await receiptWallet(await hiddenCode())).connect(ctx.provider);
        const handle = await g.giftOf(signer.address);
        if (handle === ZeroHash) throw new OperatorError('This receipt has not been counted');
        console.log(`Receipt amount: ${await openReceipt(ctx, signer, handle, state.gifts)} zatoshis`);
        return;
      }
      console.log(
        `Count: ${await g.count()}\nClosed: ${await g.closed()}\nMade-up demo rate: ${await g.rate()} token base units per zatoshi\n` +
          `Opened total: ${(await g.totalConfirmed()) ? String(await g.openedTotal()) : 'not opened'}\nAnswer: ${
            ['none', 'waiting', 'yes', 'no'][Number(await g.answer())]
          }`
      );
      return;
    }
    const auditor = await auditorFor(ctx);
    await quiet(
      ctx.provider,
      await Promise.all([auditor, ctx.registrar, ctx.keeper, ...ctx.agencies].map((s) => s.getAddress()))
    );
    if (command === 'count') {
      if (await g.closed()) throw new OperatorError('Gifts are closed');
      const file = journalPath(path, state.gifts);
      if (!existsSync(file) && (await g.count()) !== 0n)
        throw new OperatorError('Private journal missing for an existing count. Restore it before continuing');
      const journal = existsSync(file) ? load(file) : { gifts: state.gifts, entries: [] };
      if (journal.gifts !== state.gifts) throw new OperatorError('Journal belongs to another Gifts contract');
      const rows = qualifying(watchLines(values.from), state.zcashStartHeight);
      const used = new Set(journal.entries.map((e) => e.receipt.toLowerCase()));
      const pending = [];
      for (const row of rows) {
        let entry = journal.entries.find(
          (e) =>
            e.txid === row.txid &&
            e.pool === Number(row.outputId.split(':')[1]) &&
            e.outputIndex === Number(row.outputId.split(':')[2])
        );
        if (!entry) {
          let receipt = receiptIn(row.memo);
          if (!receipt || used.has(receipt.toLowerCase()) || (await g.giftOf(receipt)) !== ZeroHash) {
            receipt = Wallet.createRandom().address;
          }
          used.add(receipt.toLowerCase());
          entry = {
            txid: row.txid,
            pool: Number(row.outputId.split(':')[1]),
            outputIndex: Number(row.outputId.split(':')[2]),
            receipt,
          };
          journal.entries.push(entry);
        }
        if ((await g.giftOf(entry.receipt)) === ZeroHash)
          pending.push({ receipt: entry.receipt, amount: BigInt(row.amountZatoshis) });
      }
      if ((await g.count()) + BigInt(pending.length) > (await g.MAX_GIFTS()))
        throw new OperatorError('Too many gifts for this contract');
      save(file, journal);
      fault(ctx, 'journal');
      for (let i = 0, shuffled = shuffle(pending); i < shuffled.length; i += 10) {
        const batch = shuffled.slice(i, i + 10);
        const input = await ctx.encrypt(
          batch.map((row) => ({ type: 'euint64', value: row.amount })),
          state.gifts,
          auditor.address
        );
        await send('record', auditor, () =>
          g.connect(auditor).record(
            batch.map((row) => row.receipt),
            input.encryptedValues,
            input.inputProof,
            gas
          )
        );
      }
      console.log(`Counting complete. On-chain count: ${await g.count()}`);
      return;
    }
    if ((await g.count()) < 5n)
      throw new OperatorError('Count at least five gifts before finish. No aid transaction sent');
    const countingJournal = journalPath(path, state.gifts);
    if (!existsSync(countingJournal) || load(countingJournal).entries.length !== Number(await g.count())) {
      throw new OperatorError('Counting journal is incomplete. Restore it and rerun count before finish');
    }
    if (!(await g.closed())) await send('closeGifts', auditor, () => g.connect(auditor).close(DEMO_RATE, gas));
    if ((await g.rate()) !== DEMO_RATE) throw new OperatorError('Closing rate differs from the made-up demo rate');
    const acl = new Contract(
      ctx.local ? localAcl : protocol.acl,
      [
        'function persistAllowed(bytes32,address) view returns(bool)',
        'function allow(bytes32,address)',
        'function isAllowedForDecryption(bytes32) view returns(bool)',
      ],
      ctx.provider
    );
    if ((await g.answer()) === 0n) {
      const aegis = await getAegis(state.programme, ctx.keeper);
      const initial = await aegis.roundOf(0);
      if (initial.status === 0n || initial.status === 1n) {
        await enrol(ctx, aegis, small, record);
        if (initial.status === 0n) await prepare(ctx, aegis, 0, record);
        await fund(ctx, aegis, small, 0, record);
      }
      const round = await aegis.roundOf(0);
      let [deposit] = await g.roundHandles();
      if (deposit === ZeroHash) {
        if (round.next !== 0n)
          throw new OperatorError('Deposit was not noted before payments. This programme cannot prove the gifts');
        await send('noteDeposit', ctx.keeper, () => g.note(gas));
      }
      if ((await aegis.roundOf(0)).status === 2n)
        await keep(aegis, 0, [6, 6, 6], (receipt) => record('process', receipt));
      if ((await aegis.roundOf(0)).status !== 3n) throw new OperatorError('Every family must finish processing');
      if ((await g.roundHandles())[1] === ZeroHash) await send('noteLeftover', ctx.keeper, () => g.note(gas));
      const handles = await g.roundHandles();
      for (const [i, signer] of [ctx.agencies[0], auditor].entries())
        if (!(await acl.persistAllowed(handles[i], state.gifts)))
          await send('share', signer, () => acl.connect(signer).allow(handles[i], state.gifts, gas));
      if ((await g.answer()) === 0n) await send('prove', ctx.keeper, () => g.prove(gas));
    }
    if ((await g.answer()) === 1n) {
      const proof = await ctx.fundingProof(await g.answerHandle());
      await send('confirmAnswer', ctx.keeper, () => g.confirmAnswer(proof.clearValue, proof.proof, gas));
    }
    if (values['open-total'] && !(await g.totalConfirmed())) {
      if (!(await acl.isAllowedForDecryption(await g.totalHandle()))) {
        // openTotal is idempotent and does not give any new individual access.
        await send('openTotal', ctx.agencies[0], () => g.connect(ctx.agencies[0]).openTotal(gas));
      }
      const proof = await publicTotal(ctx, await g.totalHandle());
      await send('confirmTotal', ctx.keeper, () => g.confirmTotal(proof.value, proof.proof, gas));
    }
    console.log('Finish complete. Made-up demo rate: 1000 token base units per zatoshi.');
  } finally {
    unlock();
    await ctx.close?.();
    ctx.provider.destroy();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  giftsCommand()
    .catch((error) => {
      console.error(describe(error));
      process.exitCode = 1;
    })
    .finally(() => process.stdout.write('', () => process.exit()));
}
