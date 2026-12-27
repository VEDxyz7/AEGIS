# Paying a shop

A family pays one of several shops, and nobody else learns which one or how much. All shops share one public address, the contract [`Shops.sol`](../contracts/contracts/Shops.sol).

The contract is on BSC testnet at `0x2f3997BA7De155692a1F843cC4d3a501d0F95573`, with eight made-up shops. On 24 December 2026 a family paid the first real transfer from its own page over the Nym network, all shops were paid out in one transaction, and the independent check passed all 7 points. **Prototype without an outside audit, test money, 1 test token = 1 UAH.** [Transactions and checks](TESTNET_RESULTS.md#paying-a-shop)

## How it works

Money has two decimals and the token has six, so the last digits of an amount are free. They carry the shop's number.

1. The family encrypts **one** number that holds the price and the shop, and sends it with `confidentialTransferAndCall`. One number needs one proof and one transaction.
2. The contract makes one hidden part for each shop: the price for the chosen one, and an encrypted zero for all others.
3. It sends the shop's number back to the family as change. Otherwise the last digits of the family's balance would name the shop to whoever receives that money next.
4. An unknown shop number sends the money back. If the wallet holds too little, nobody is paid.
5. `payOut()` pays all shops in one transaction, so nobody sees which of them had customers.

In numbers: for a price `A` and shop `s` the family sends `A − 16 + s` base units and gets `s` back. The family pays and the shop receives `A − 16`, whichever shop it was. That is 16 millionths of a hryvnia less than the price.

| Reader | Can open |
| --- | --- |
| Family | Its own receipt, transfers and balance |
| Shop | Its own part of every payment, which is zero if the payment was for another shop, and its money waiting for the next pay-out |
| Agencies, auditor, cash agent, strangers | Nothing about a shop payment |
| Everyone | The paying wallet, the time, and that it paid one of the eight shops |

[All access rights and limits](PRIVACY.md#paying-a-shop)

## Costs and limits

| Action on BSC testnet | Gas |
| --- | ---: |
| Deploy the contract with eight shops | 2,240,319 |
| One payment, with the check of the family's proof | 3,052,063 |
| Pay-out to all eight shops | 3,359,689 |

- **Fee money.** The family's card pays its own fee in BNB. A payment at 0.1 gwei cost 0.0003 test BNB, and the commands allow up to 4 million gas. The operator puts **0.0005 test BNB** on every card with the same command, whether or not the family was paid. Different amounts would show who is expected to pay.
- **Two families get no fee money,** numbers 2 and 43, because their demo keys are public.
- **Use only `confidentialTransferAndCall`.** A plain transfer to the contract is not credited to any shop, and the contract cannot return it.
- **Returned goods** are refunded in cash. A refund on the chain would show the shop.
- **A lost card key** cannot be replaced.
- Who paid, when and how often stays public. People who share what they know, a stolen key, or a change to the token can reveal more.
- The cash agent sees how much money is left, but nothing that points to a shop.

## Commands for the operator

All commands run in `contracts/` with the operator's private test wallets. Only commands with `--confirm-testnet` send transactions. Anyone can run `check`, because it needs no key.

| Command | What it does |
| --- | --- |
| `npm run shops -- check --network testnet` | Counts the public payments and shows the last pay-out |
| `npm run shops -- fees --network testnet` | Shows how much fee money is missing. With `--confirm-testnet` it fills up all cards to the same amount |
| `npm run shops -- start --network testnet --confirm-testnet` | Deploys the contract, or continues after an interruption |
| `npm run shops -- open --network testnet --payment <n> --shop <n>` | Opens one payment as one shop. The only command that prints a purchase |
| `npm run shops -- pay-out --network testnet --confirm-testnet` | Pays all shops together |
| `node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment <n> --family <n> --shop <n>` | The 7 checks. It prints PASS or FAIL and no amount |

- **After an interruption,** repeat the same command. Each signed transaction is saved before it is sent, so nothing is sent twice. Never delete the record in `contracts/deployments/`.
- **New values need a moment.** If the check fails only for the newest payment, Zama may still be computing. Wait a few minutes and run it again.
- **Old balances.** Public servers forget them after about a day. The record therefore keeps each family's public, encrypted balance reference from just before the shops started. It holds no amount.
