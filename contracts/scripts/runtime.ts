import { readFile } from 'node:fs/promises';
import { AbiCoder, Contract, ContractFactory, Wallet, getAddress } from 'ethers';
import type { Demo } from './programmes.ts';
import { BSC_CHAIN, LOCAL_CHAIN, bscRpc, connect, localRpc } from './networks.ts';

export class OperatorError extends Error {}

export type ContractName = 'Aegis' | 'AegisFair' | 'Enrolment' | 'Gifts' | 'Shops' | 'MockCUSD';
export async function artifact(name: ContractName) {
  return JSON.parse(await readFile(new URL(`../artifacts/contracts/${name}.sol/${name}.json`, import.meta.url), 'utf8'));
}

export function allowWrites(target: string, confirm: boolean) {
  if (target !== 'local' && target !== 'testnet') throw new OperatorError('Unknown network');
  if (target === 'testnet' && !confirm) throw new OperatorError('Public-network writes require --confirm-testnet');
  if (target === 'local' && !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(localRpc()).hostname)) {
    throw new OperatorError('The local writer requires a loopback RPC URL');
  }
}

export async function runtime(target: string, confirm: boolean, demo: Demo, kind: 'full' | 'keeper' = 'full') {
  allowWrites(target, confirm);
  const local = target === 'local';
  const rpc = local ? localRpc() : bscRpc();
  const provider = connect(rpc, local ? LOCAL_CHAIN : BSC_CHAIN);
  if (BigInt(await provider.send('eth_chainId', [])) !== (local ? LOCAL_CHAIN : BSC_CHAIN)) {
    throw new OperatorError('RPC returned an unexpected chain ID');
  }

  if (local) {
    const { network } = await import('hardhat');
    const connection = await network.create({ network: 'localhost', override: { url: rpc } });
    const [deployer, registrar, keeper, auditor, treasury, ...participants] = await connection.ethers.getSigners();
    const families = participants.slice(demo.rates.length, demo.rates.length + demo.sizes.length);
    return { local, provider, deployer, registrar, keeper, auditor, treasury,
      agencies: participants.slice(0, demo.rates.length), families, familyAddresses: families.map(f => f.address),
      auditorAddress: auditor.address, treasuryAddress: treasury.address,
      encrypt: (values, contractAddress, userAddress) => connection.fhevm.client.encryptValues({ values, contractAddress, userAddress }),
      fundingProof: async handle => {
        const { clearValue, checkSignaturesArgs } = await connection.fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: handle });
        return { clearValue, proof: checkSignaturesArgs.decryptionProof };
      }, client: connection.fhevm.client, helpers: connection.fhevm.helpers, computeHcu: hash => connection.fhevm.computeTransactionHCU(hash), close: () => connection.close() };
  }

  const env = (name: string) => {
    const value = process.env[name];
    if (!value) throw new OperatorError(`Missing environment variable ${name}`);
    return value;
  };
  const wallet = (name: string) => {
    try { return new Wallet(env(name), provider); }
    catch (error) { throw error instanceof OperatorError ? error : new OperatorError(`${name} is not a valid test key`); }
  };
  const keeper = wallet('AEGIS_KEEPER_KEY');
  if (kind === 'keeper') return { local, keeper, provider };
  const { liveSdk } = await import('./sdk.ts');
  const sdk = liveSdk(rpc, keeper);
  const roster = JSON.parse(await readFile(env('AEGIS_FAMILY_ROSTER'), 'utf8')).map(getAddress);
  if (roster.length !== 50 || new Set(roster).size !== roster.length) {
    throw new OperatorError('Roster requires 50 distinct public wallets. The small programme uses the first four.');
  }
  const familyAddresses = roster.slice(0, demo.sizes.length);
  return { local, provider, keeper, familyAddresses, deployer: wallet('AEGIS_DEPLOYER_KEY'), registrar: wallet('AEGIS_REGISTRAR_KEY'),
    agencies: demo.rates.map((_, i) => wallet(`AEGIS_AGENCY_${i + 1}_KEY`)), auditorAddress: getAddress(env('AEGIS_AUDITOR_ADDRESS')),
    treasuryAddress: getAddress(env('AEGIS_TREASURY_ADDRESS')),
    encrypt: (values, contractAddress, userAddress) => sdk.encrypt({ values, contractAddress, userAddress }),
    fundingProof: async handle => {
      const result = await sdk.decryption.decryptPublicValues([handle]);
      const [clearValue] = AbiCoder.defaultAbiCoder().decode(['bool'], result.abiEncodedClearValues);
      return { clearValue, proof: result.decryptionProof };
    }, close: () => sdk.terminate() };
}

/** AegisFair has every function of Aegis, and adds the donor report. */
export async function getAegis(address: string, signer, name: 'Aegis' | 'AegisFair' = 'Aegis') {
  return new Contract(getAddress(address), (await artifact(name)).abi, signer);
}

export async function getFactory(name: ContractName, signer) {
  const data = await artifact(name);
  return new ContractFactory(data.abi, data.bytecode, signer);
}
