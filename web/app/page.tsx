import Workspace from './workspace';

export const dynamic = 'force-dynamic';

export default function Page() {
  const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || 31337);
  const rpc = process.env.NEXT_PUBLIC_RPC_URL || (chainId === 97 ? 'https://bsc-testnet.bnbchain.org' : 'http://127.0.0.1:8545');
  const logRpc = process.env.NEXT_PUBLIC_LOG_RPC_URL || (chainId === 97 ? 'https://bsc-testnet-rpc.publicnode.com' : rpc);
  const exports = process.env.NEXT_PUBLIC_EVENTS_BASE || '/events';
  return <Workspace chainId={chainId} rpc={rpc} logRpc={logRpc} programmes={[
    { label: 'Main programme', address: process.env.NEXT_PUBLIC_MAIN_ADDRESS || '', block: Number(process.env.NEXT_PUBLIC_MAIN_BLOCK || 0), exported: `${exports}/main.json` },
    { label: 'Small programme', address: process.env.NEXT_PUBLIC_SMALL_ADDRESS || '', block: Number(process.env.NEXT_PUBLIC_SMALL_BLOCK || 0), exported: `${exports}/small.json` },
  ]}/>;
}
