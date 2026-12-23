import { createFhevmCleartextClient } from '@fhevm/sdk/ethers/cleartext';
import { hasFhevmRuntimeConfig, setFhevmRuntimeConfig } from '@fhevm/sdk/ethers';
import { AbiCoder, type JsonRpcSigner, type Wallet } from 'ethers';
import { rpcProvider, type Address, type WalletSession } from './chain';

const localChain = {
  id: 31337,
  fhevm: {
    contracts: {
      acl: { address: '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D' },
      inputVerifier: { address: '0x36772142b74871f255CbD7A3e89B401d3e45825f' },
      kmsVerifier: { address: '0x901F8942346f7AB3a01F6D7613119Bca447Bb030' },
      protocolConfig: { address: '0x44aA028fd264C76BF4A8f8B4d8A5272f6AE25CAc' },
    },
    relayerUrl: 'http://localhost:8545',
    gateway: { id: 100733346448153, contracts: {
      decryption: { address: '0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721' },
      inputVerification: { address: '0x6189F6c0c3E40B4a3c72ec86262295D78d845297' },
    } },
  },
} as const;

/** Values a local contract has opened to everyone. It needs no wallet. */
export async function openLocalPublic(rpc: string, handles: Address[]) {
  const provider = rpcProvider(rpc, 31337);
  try {
    if (!hasFhevmRuntimeConfig()) setFhevmRuntimeConfig({ logger: { debug() {}, warn() {}, error() {} } });
    const opened = await createFhevmCleartextClient({ provider, chain: localChain }).decryptPublicValues({ encryptedValues: handles });
    return handles.map((_, i) => BigInt(opened[i].value as bigint));
  } finally { provider.destroy(); }
}

export async function withLocalCleartext<T>(rpc: string, signer: JsonRpcSigner | Wallet, account: string,
  checkAccount: () => Promise<void>, work: (session: Omit<WalletSession, 'send'>) => Promise<T>) {
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(rpc).hostname)) throw new Error('network');
  const provider = rpcProvider(rpc, 31337);
  try {
    if (BigInt(await provider.send('eth_chainId', [])) !== 31337n) throw new Error('network');
    if (!hasFhevmRuntimeConfig()) setFhevmRuntimeConfig({ logger: { debug() {}, warn() {}, error() {} } });
    const client = createFhevmCleartextClient({ provider, chain: localChain });
    return await work({ signer, encrypt: async (values, address) => {
      await checkAccount();
      const result = await client.encryptValues({ values, contractAddress: address, userAddress: account });
      await checkAccount();
      return result;
    }, reveal: async values => {
      await checkAccount();
      const addresses = [...new Set(values.map(value => value.contractAddress))];
      if (!addresses.length) throw new Error('unauthorised');
      const transportKeyPair = await client.generateTransportKeyPair();
      const signedPermit = await client.signLegacyDecryptionPermit({
        contractAddresses: addresses, startTimestamp: Math.floor(Date.now() / 1000) - 5,
        durationSeconds: 86_400, signerAddress: account, signer, transportKeyPair,
      });
      const result: Record<Address, unknown> = {};
      for (const contractAddress of addresses) {
        const handles = values.filter(value => value.contractAddress === contractAddress).map(value => value.encryptedValue);
        const entries = await client.decryptValues({ encryptedValues: handles, contractAddress, transportKeyPair, signedPermit });
        for (const [index, handle] of handles.entries()) result[handle] = entries[index].value;
      }
      await checkAccount();
      return result;
    }, proof: async handle => {
      const result = await client.decryptPublicValuesWithSignatures({ encryptedValues: [handle] });
      await checkAccount();
      const { abiEncodedCleartexts, decryptionProof } = result.checkSignaturesArgs;
      const [ok] = AbiCoder.defaultAbiCoder().decode(['bool'], abiEncodedCleartexts);
      return { ok, proof: decryptionProof };
    } });
  } finally { provider.destroy(); }
}
