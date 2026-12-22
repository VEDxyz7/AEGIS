import { network } from 'hardhat';

const server = await network.createServer('hardhatMainnet', '127.0.0.1', Number(process.env.AEGIS_LOCAL_PORT || 8545));
const { address, port } = await server.listen();
console.log(`Local development node listening at http://${address}:${port}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void server.close(); });
