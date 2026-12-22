import { walletCommand } from './wallets.ts';
import { OperatorError } from './runtime.ts';

await walletCommand().catch(error => {
  console.error(error instanceof OperatorError ? error.message : 'Wallet command failed. Check the operator environment and network.');
  process.exitCode = 1;
});
