import { Contract, FetchRequest, JsonRpcProvider, formatUnits } from 'ethers';
import { DECIMALS } from './programmes.ts';

export const BSC_CHAIN = 97n;
export const LOCAL_CHAIN = 31337n;
export const RELAYER = 'https://relayer.testnet.zama.org';
const DEFAULT_RPC = 'https://bsc-testnet.bnbchain.org';
export const protocol = {
  acl: '0x9adac873ae2f737af011f0778305cff0b220ac36',
  executor: '0x24f6bbcd97e2fe90e43cb9c32b89a9828d8ece08',
  inputVerifier: '0xdd378841f0125656b97818d9d371e1027df4c424',
  kmsVerifier: '0x1f7cad0c05fded5f988683adfdb4f242b310cdcb',
  protocolConfig: '0xc320dd3d4e15d8e4c20dff42fe09aa936a88b3ed',
  hcuLimit: '0x7bdfa66e82659de3e47c6bc69e97b82f7142441e',
  registry: '0x84c5b9669b1ba109d31096c64afef1473ac4db43',
  cUSDCMock: '0xbd875fbc6048461f703691793049da082cef9e78',
  USDCMock: '0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc',
} as const;

export const bscRpc = () => process.env.AEGIS_BSC_RPC_URL || DEFAULT_RPC;
/** Where to look for old blocks, in order. Each public server deletes history at its own pace. */
export const historyRpcs = () => [...new Set([process.env.AEGIS_BSC_LOG_RPC_URL || bscRpc(), bscRpc(),
  'https://bsc-prebsc-dataseed.bnbchain.org', 'https://bsc-testnet-rpc.publicnode.com'])];
export const localRpc = () => process.env.AEGIS_LOCAL_RPC_URL || 'http://127.0.0.1:8545';

/**
 * Public servers sometimes leave an answer out, or send one short refusal for a whole packet of questions.
 * Ask again for the missing answers only. A transaction is never repeated here: its own command checks what happened first.
 */
export class PatientProvider extends JsonRpcProvider {
  pause = 1000;
  async _send(payload) {
    const questions = [payload].flat(),
      answers = new Map<number, any>();
    const missing = () => questions.filter(q => !answers.has(q.id));
    const canRepeat = questions.every(q => !q.method.startsWith('eth_send') && q.method !== 'eth_chainId');
    for (let tries = 1; ; tries++) {
      const ask = missing();
      try {
        for (const answer of await super._send(ask.length === 1 ? ask[0] : ask)) {
          if (ask.some(q => q.id === answer?.id)) answers.set(answer.id, answer);
        }
      } catch (error) {
        if (!canRepeat || tries === 5) throw error;
      }
      if (!missing().length || !canRepeat || tries === 5) return [...answers.values()];
      await new Promise(resolve => setTimeout(resolve, this.pause * 2 ** (tries - 1)));
    }
  }
}

/** Fail after 30 seconds and never retry network detection forever. Callers check eth_chainId themselves. */
export function connect(url: string, chain: bigint, options = {}) {
  const request = new FetchRequest(url);
  request.timeout = 30_000;
  // BNB's public server refuses more than 100 questions in one packet, so stay far below that.
  return new PatientProvider(request, Number(chain), { staticNetwork: true, cacheTimeout: -1, batchMaxCount: 20, ...options });
}

export const historyServers = () => historyRpcs().map(url => connect(url, BSC_CHAIN, { batchMaxCount: 1 }));

export async function checkNetwork(provider = connect(bscRpc(), BSC_CHAIN)) {
  const chainId = BigInt(await provider.send('eth_chainId', []));
  if (chainId !== BSC_CHAIN) throw new Error('Unexpected chain ID');
  const code = Object.fromEntries(await Promise.all(Object.entries(protocol).map(async ([name, address]) => [
    name, (await provider.getCode(address)).slice(2).length / 2,
  ])));
  if (Object.values(code).includes(0)) throw new Error('A configured contract has no bytecode');
  const abi = ['function decimals() view returns (uint8)', 'function underlying() view returns (address)', 'function rate() view returns (uint256)'];
  const underlying = new Contract(protocol.USDCMock, abi, provider);
  const wrapper = new Contract(protocol.cUSDCMock, abi, provider);
  const [underlyingDecimals, wrappedDecimals, asset, rate, gasPrice] = await Promise.all([
    underlying.decimals(), wrapper.decimals(), wrapper.underlying(), wrapper.rate(), provider.send('eth_gasPrice', []),
  ]);
  if (underlyingDecimals !== BigInt(DECIMALS) || wrappedDecimals !== BigInt(DECIMALS) ||
    asset.toLowerCase() !== protocol.USDCMock || rate !== 1n) throw new Error('Unexpected wrapper configuration');
  return { chainId: Number(chainId), bytecodeBytes: code, underlyingDecimals: Number(underlyingDecimals),
    wrappedDecimals: Number(wrappedDecimals), underlying: asset, wrapperRate: rate.toString(), gasPriceWei: BigInt(gasPrice).toString(),
    gasPriceGwei: formatUnits(BigInt(gasPrice), 9) };
}
