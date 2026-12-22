import { walletCommand } from './wallets.ts';
import { describe } from './transactions.ts';

await walletCommand().catch(error => {
  console.error(describe(error));
  process.exitCode = 1;
});
