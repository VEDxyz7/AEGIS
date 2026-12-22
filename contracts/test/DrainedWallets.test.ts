import assert from 'node:assert/strict';
import { network } from 'hardhat';
import { Contract, JsonRpcProvider } from 'ethers';
import { expectedProgramme, main, small } from '../scripts/programmes.ts';
import { fullProgramme } from '../scripts/run-programme.ts';
import { runtime } from '../scripts/runtime.ts';
import { gasByRole, roles, shareGas } from '../scripts/wallets.ts';

describe('Shared gas', function () {
  this.timeout(120_000);

  it('completes both programmes when every role starts with an empty wallet', async () => {
    const oldUrl = process.env.AEGIS_LOCAL_RPC_URL;
    const node = await network.createServer('hardhatMainnet', '127.0.0.1', 0);
    const { port } = await node.listen();
    process.env.AEGIS_LOCAL_RPC_URL = `http://127.0.0.1:${port}`;
    const provider = new JsonRpcProvider(process.env.AEGIS_LOCAL_RPC_URL);
    try {
      const addresses = await provider.send('eth_accounts', []);
      for (const role of Object.keys(gasByRole)) {
        const address = addresses[roles.indexOf(role)];
        await provider.send('hardhat_setBalance', [address, '0x0']);
        assert.equal(BigInt(await provider.send('eth_getBalance', [address, 'latest'])), 0n);
      }
      await shareGas('local', false);
      for (const demo of [main, small]) {
        const ctx = await runtime('local', false, demo);
        try {
          const { aegis } = await fullProgramme(ctx, demo, { closeIn: 3600, sweepDelay: 120 });
          assert.equal(await aegis.swept(), true);
          const token = await aegis.token();
          const treasury = await ctx.helpers.decryptUint64({ contractAddress: token, userAddress: ctx.treasury.address,
            euint64: await new Contract(token, ['function confidentialBalanceOf(address) view returns (bytes32)'], provider)
              .confidentialBalanceOf(ctx.treasury.address) });
          assert.equal(treasury, expectedProgramme(demo).treasury);
        } finally { await ctx.close(); ctx.provider.destroy(); }
      }
    } finally {
      if (oldUrl === undefined) delete process.env.AEGIS_LOCAL_RPC_URL;
      else process.env.AEGIS_LOCAL_RPC_URL = oldUrl;
      provider.destroy();
      await node.close();
    }
  });
});
