# Joint programme

**Prototype, unaudited, test tokens, made-up people and fictional agencies. No joint testnet deployment.**

Three desks check `demoId()` and encrypt keyed tags for `Enrolment`; IDs and the list key stay off-chain. The first card retains its size and gains later desks' agencies. Later cards receive encrypted zero sizes. Every card enters `AegisFair` and every round.

This removes the sole registrar. Fair refunds address the incentive to pay last: families receive the gap immediately, then agencies share costs equally, capped by offers. Refunds/reports require both group thresholds. Per person: **limit 12,300; 1 test token = 1 UAH**.

| Offers | Original costs | Fair costs |
| --- | --- | --- |
| 10,800; 12,300 | 10,800; 1,500 | 6,150 each |
| 10,800; 12,300; 12,300 | 10,800; 1,500; 0 | 4,100 each |
| 2,000; 12,300; 12,300 | 2,000; 10,300; 0 | 2,000; 5,150; 5,150 |

## Access and evidence

| Who | Visibility |
| --- | --- |
| Desk | Its own inputs; no other desk's entry or match |
| Card holder | Own programme size, limit and total; repeated cards see zero |
| Agency | Own covered-people total, refund and report; may publish its report |
| Auditor | Group counts, held amounts, repeats; an earlier-card index only after its desk requests review |
| Public | Desk/card addresses, progress, identical steps, funding answers and optional thresholded totals |

No contract changes or proven exploit. An added incremental-comparison regression preserves all agencies' help. Small-command and every-write interruption rehearsals passed. All 16 local verifier results failed when their expected value changed. Latest contract suite: **121 passing (5m)**; simulation: **7 passing** at the joint checkpoint.

The large local rehearsal checked all 200 people / 230 cards, transfers, refunds, reports, treasury, 30 repeated cards and access refusals: **742 transactions; 6,497,767,137 gas**. Maximums: **14,577,228 gas; 16,983,576 HCU; 2,920,000 depth HCU**. Defaults compare 50, send 4, pay 9 stayed within limits.

The read-only verifier opens authorised records, checks every private handle's ACL and probes five denied role classes. Outages fail verification. Output is PASS/FAIL only. **Live joint execution, relayer latency and gas privacy: not tested.** Plaintext mock gas cannot establish privacy.

## Live commands — Yash only; not run

Use existing test wallets. `budget` sends nothing. Fund its shortfalls; the deployer also supplies desks. At **0.1 gwei** (read-only quote), estimates including 30% and spare limits are **0.04066 test BNB small / 0.42650 large**. The 0.31466 large base uses simulated live costs, not measured deployment costs.

```sh
cd contracts
npm run build
npm run joint -- budget --network testnet
npm run joint -- start --network testnet --confirm-testnet
npm run joint -- enrol --network testnet --confirm-testnet
npm run joint -- pay --batch 1 --network testnet --confirm-testnet
npm run joint -- close --network testnet --confirm-testnet
node --env-file-if-exists=.env scripts/verify-joint.ts --network testnet
npm run joint -- report --agency 1 --network testnet --confirm-testnet
npm run joint -- check --network testnet
```

Default `joint-small`: 14 people, 20 cards, group 2, two-hour closing. Verify must pass before the large run:

```sh
npm run joint -- budget --programme joint --network testnet
npm run joint -- start --programme joint --network testnet --confirm-testnet
npm run joint -- enrol --programme joint --network testnet --confirm-testnet
npm run joint -- pay --programme joint --batch 1 --network testnet --confirm-testnet
npm run joint -- close --programme joint --network testnet --confirm-testnet
node --env-file-if-exists=.env scripts/verify-joint.ts --programme joint --network testnet
npm run joint -- report --programme joint --agency 1 --network testnet --confirm-testnet
npm run joint -- check --programme joint --network testnet
```

Large: group 10, five-hour closing. Finish enrolment 30 minutes earlier; override `start --close-in` seconds if needed. Delays use **120-second demo timing**. Pay singly for live gas checks. Retry the same command/record after interruption; avoid concurrent signers. Missed enrolment deadlines need a new run; incomplete funding stops settlement. Records: `deployments/<network>-<name>.json`.

## Limits

- Desks must use the same ID kind. Wrong/different IDs get another limit. Same-desk repeats are checked off-chain.
- Desks must check people. A dishonest desk can invent a family or enrol someone else's number first. A family with no limit asks its desk for review; only the auditor learns the earlier card.
- Keeping a card copy reveals its limit. Everyone sees its issuing desk, so desks must not represent small places.
- Comparisons grow quadratically. A few hundred families fit; larger programmes need smaller lists, such as districts.
- Small groups often have refunds/reports held. Rounding can leave treasury dust.
- Step 7 is complete after Yash confirmed Gifts finished: lockfile repaired, historical wording anonymised and watcher environment isolated. [Evidence](../tasks/AGENT_2_JOINT_PROGRAMME.md#step-7-completion)

Drafts awaiting Yash's approval: “Each desk keeps its own list. AEGIS finds a person who is on two of them, and no desk or agency is told who it is.” “It makes no difference which agency pays first. When the programme closes, agencies that helped the same family pay equal parts.”
