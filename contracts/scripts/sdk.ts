import { ZamaSDK } from '@zama-fhe/sdk';
import { createConfig } from '@zama-fhe/sdk/ethers';
import { node } from '@zama-fhe/sdk/node';
import { sepolia } from '@zama-fhe/sdk/chains';
import { RELAYER, protocol } from './networks.ts';

export function liveSdk(rpc: string, signer) {
  const chain = { id: 97, gatewayChainId: 10901, relayerUrl: RELAYER, network: rpc,
    aclContractAddress: protocol.acl, kmsContractAddress: protocol.kmsVerifier,
    inputVerifierContractAddress: protocol.inputVerifier, registryAddress: protocol.registry,
    verifyingContractAddressDecryption: '0x5d8bd78e2ea6bbe41f26dfe9fdaeaa349e077478',
    verifyingContractAddressInputVerification: '0x483b9de06e4e4c7d35ccf5837a1668487406d955',
    keyVerification: { chain: sepolia } } as const;
  return new ZamaSDK(createConfig({ chains: [chain], relayers: { 97: node() }, signer, permitTTL: 1, telemetry: 'off' }));
}
