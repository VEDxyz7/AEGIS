# Joint programme

Several registration desks, one hidden list. A person who registers at two desks keeps **one** limit, and nobody is told who it is. When the programme closes, agencies that helped the same family share the cost equally.

Two joint programmes finished on BSC testnet, with 14 and with 200 families. **Prototype without an outside audit, test tokens, made-up people and agencies.** Limit: UAH 12,300 for one person, where 1 test token = 1 UAH.

## How it works

1. **Register.** Each desk turns an ID number into a keyed tag on its own computer, then sends the tag, the family size and the agencies in encrypted form to [`Enrolment.sol`](../contracts/contracts/Enrolment.sol). The ID number never leaves the desk, and the list key never goes on the chain.
2. **Compare.** The contract compares the hidden tags of different desks, in one fixed public order. The first card of a person keeps its size and gains the agencies of the later ones. A repeated card gets an encrypted size of zero.
3. **Pay.** Every card goes through every round of [`AegisFair.sol`](../contracts/contracts/AegisFair.sol), also a repeated one. A family gets the open part of its limit at once.
4. **Split.** After closing, the contract works out what each shared family should have cost each agency and sends the difference back. It makes no difference which agency paid first.
5. **Report.** An agency can show its donors two numbers: what the programme cost it, and how many people it helped.

| Offers | Paid at first | Cost after the split |
| --- | --- | --- |
| 10,800 and 12,300 | 10,800 and 1,500 | 6,150 each |
| 10,800, 12,300 and 12,300 | 10,800, 1,500 and 0 | 4,100 each |
| 2,000, 12,300 and 12,300 | 2,000, 10,300 and 0 | 2,000, 5,150 and 5,150 |

## Who can see what

| Role | Sees |
| --- | --- |
| Desk | What it typed itself. No other desk's entry, and never a match |
| Card holder | The card's own size, limit and total. A repeated card sees zero |
| Agency | Its own number of covered people, its refund and its report. It decides whether to publish the report |
| Auditor | Group counts, held amounts and the number of repeated cards. One earlier card, only after the desk of a card without a limit asks for a review |
| Everyone | Addresses, progress, funding answers and the numbers that were opened |

A refund and a report are released only if at least `minGroup` families cost the agency its whole offer and at least `minGroup` were shared. Otherwise both are an encrypted zero, and the auditor can explain it. [All access rights](PRIVACY.md#joint-programme)

## Live results

| | 14 families | 200 families |
| --- | ---: | ---: |
| Cards | 20 | 230 |
| Comparisons | 132 | 17,607 |
| Repeated cards | 6 | 30 |
| Payment steps | 60 | 690 |
| Transactions, none failed | 133 | 765 |
| Gas | 115,670,015 | 2,951,955,447 |
| Fees in test BNB | 0.0116 | 0.2952 |
| Private check | 17 of 17 passed | 16 of 16 passed |
| Agency 1's public report | UAH 107,700, 18 people | UAH 2,271,250, 346 people |

- **Paid or not, the gas is the same.** In the small programme a payment cost 633,309 gas in agency 1's round and 607,920 in the other two, whether the hidden amount was zero or not. The first and the last card of a round are left out. The large programme paid nine cards at a time, so it has no figure for one card.
- **Registering** one card cost 634,788 to 682,146 gas in the small programme.

[Addresses, transactions and all checks](TESTNET_RESULTS.md#joint-programme-200-families)

## Limits

- All desks must use the same kind of ID. A wrong or different number gets a second limit. Repeats at the same desk are checked there, off the chain.
- Desks must check people. A dishonest desk can invent a family, or register someone else's number first. A family without a limit can ask its desk for a review.
- A desk that keeps a card can see its limit. Everyone can see which desk gave out a card, so a desk must not stand for one small place.
- The number of comparisons grows with the square of the list. A larger programme needs smaller lists, such as one per district. The contract accepts at most 1,000 cards.
- Small groups often have their refund and report held back. Rounding can leave a few base units for the treasury.

## Commands for the operator

All commands run in `contracts/` with the operator's private test wallets. Only commands with `--confirm-testnet` send transactions. Without `--network testnet` they use a [local chain](TESTNET_RUNBOOK.md#rehearse-on-this-computer).

```sh
npm run joint -- budget --programme joint --network testnet
npm run joint -- start --programme joint --network testnet --confirm-testnet
npm run joint -- enrol --programme joint --network testnet --confirm-testnet
npm run joint -- pay --programme joint --batch 9 --network testnet --confirm-testnet
npm run joint -- close --programme joint --network testnet --confirm-testnet
node --env-file-if-exists=.env scripts/verify-joint.ts --programme joint --network testnet
npm run joint -- report --programme joint --agency 1 --network testnet --confirm-testnet
npm run joint -- repeats --programme joint --network testnet --confirm-testnet
npm run aegis -- export-events --record deployments/testnet-joint.json
```

- **The small programme** uses the same commands without `--programme joint`, `--close-in 3600` with `start`, and `--batch 1` with `pay`, which allows the gas check.
- **A new run needs its own record.** Add `--record <new file>` to every command. The records of the finished runs are in [`contracts/deployments/`](../contracts/deployments/).
- **Time.** The large programme closes after five hours by default. Registering must end 30 minutes before that. Choose a later closing time with `start --close-in <seconds>`.
- **After an interruption,** repeat the same command with the same record. Finished work is not sent twice. Never run two signing commands at once.
- **Fees.** `budget` prints what the deployer needs, with 30% spare. `start` and `enrol` check this before they send anything, and fill up the desks and the keeper.
- **The export** only reads. A report or the number of repeats stays `null` in the saved file until its owner opens it. The values come from Zama's public answer, never from the plan.
