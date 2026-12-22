import { readFile } from 'node:fs/promises';
import { AbiCoder, Contract, ContractFactory, JsonRpcProvider, Wallet, getAddress } from 'ethers';
import type { Demo } from './programmes.ts';
import { BSC_CHAIN, LOCAL_CHAIN, RELAYER, bscRpc, localRpc, protocol } from './networks.ts';

export class OperatorError extends Error {}

export async function artifact(name: 'Aegis' | 'MockCUSD') {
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
  const provider = new JsonRpcProvider(rpc);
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
      }, helpers: connection.fhevm.helpers, close: () => connection.close() };
  }

  const env = (name: string) => {
    const value = process.env[name];
    if (!value) throw new OperatorError(`Missing environment variable ${name}`);
    return value;
  };
  const wallet = (name: string) => new Wallet(env(name), provider);
  const keeper = wallet('AEGIS_KEEPER_KEY');
  if (kind === 'keeper') return { local, keeper, provider };
  const { ZamaSDK } = await import('@zama-fhe/sdk');
  const { createConfig } = await import('@zama-fhe/sdk/ethers');
  const { node } = await import('@zama-fhe/sdk/node');
  const { sepolia } = await import('@zama-fhe/sdk/chains');
  const chain = { id: 97, gatewayChainId: 10901, relayerUrl: RELAYER, network: rpc,
    aclContractAddress: protocol.acl, kmsContractAddress: protocol.kmsVerifier,
    inputVerifierContractAddress: protocol.inputVerifier, registryAddress: protocol.registry,
    verifyingContractAddressDecryption: '0x5d8bd78e2ea6bbe41f26dfe9fdaeaa349e077478',
    verifyingContractAddressInputVerification: '0x483b9de06e4e4c7d35ccf5837a1668487406d955',
    keyVerification: { chain: sepolia } } as const;
  const sdk = new ZamaSDK(createConfig({ chains: [chain], relayers: { 97: node() }, signer: keeper, telemetry: 'off' }));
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
    } };
}

export async function getAegis(address: string, signer) {
  return new Contract(getAddress(address), (await artifact('Aegis')).abi, signer);
}

export async function getFactory(name: 'Aegis' | 'MockCUSD', signer) {
  const data = await artifact(name);
  return new ContractFactory(data.abi, data.bytecode, signer);
}
