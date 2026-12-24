# Joint programme

**Prototype, unaudited, test tokens, made-up people and fictional agencies.** The small programme is finished on testnet; the 200-person programme has run locally only.

Three desks encrypt keyed ID tags for `Enrolment`; IDs and the list key stay off-chain. The first card keeps its size and gains later desks' agencies. Later cards get encrypted zero sizes. Every card enters `AegisFair` and every round. Families receive the gap immediately; refunds later split each family's cost equally, capped by offers. Refunds/reports require both group thresholds. **Limit: 12,300 per person; 1 test token = 1 UAH.**

| Offers | Original costs | Fair costs |
| --- | --- | --- |
| 10,800; 12,300 | 10,800; 1,500 | 6,150 each |
| 10,800; 12,300; 12,300 | 10,800; 1,500; 0 | 4,100 each |
| 2,000; 12,300; 12,300 | 2,000; 10,300; 0 | 2,000; 5,150; 5,150 |

| Role | Visibility |
| --- | --- |
| Desk | Its own inputs; no other desk's entry or match |
| Card holder | Own size, limit and total; repeated cards see zero |
| Agency | Own covered-people total, refund and report; may publish its report |
| Auditor | Group totals/repeats; an earlier-card index only after its desk requests review |
| Public | Addresses, progress, funding answers and optional thresholded totals |

## Small live result

Reported 24 December 2026: **14 people, 20 cards, all 17 checks PASS** (Yash). Agent 2 independently checked public receipts: **103 calls to the two contracts; zero failures**. Deployment/provisioning transactions are separate. [Public deployment record](../contracts/deployments/testnet-joint-small.json)

| Contract | Address |
| --- | --- |
| Programme | `0xAE8b33DB6F328A986350367929efE75301b2e4A3` |
| Enrolment | `0x1D071dd6E3D952C85Ef048B94e0Eb5aaB47707B1` |

Interior single-card calls cost the same for paid and unpaid cards: **633,309 gas for agency 1; 607,920 for agencies 2/3**. First/last calls are excluded. Registration used **634,788–682,146 gas**. This live evidence replaces reliance on plaintext mock gas for this small run.

## Budget and recovery

Testnet planning uses **650,000 per registration**, **125,000 per comparison**, and **3,500,000 per card for sending plus three payment rounds**. The old 380,000 registration estimate could exhaust a desk with 81 cards. Local mock estimates stay higher. An agency needs **3,000,000**: in the small run each paid at most 1,606,137. At 0.1 gwei, full budgets including 30% and spare gas limits are **0.03374 test BNB small / 0.43100 large**, of which about **0.00207 in each agency's wallet**.

Before a fresh `start` saves a deadline or sends any deployment, it checks the deployer's deployment reserve plus all desk/keeper deficits and transfer fees; agency fee wallets must also cover their budgets. A shortage prints the exact missing test BNB and sends nothing. `budget` prints the combined deployer pool needed. Once funded, `start` tops up desks. Before any of its writes, `enrol` rechecks remaining desk/keeper deficits, transfer fees and deployer reserve, then tops up both roles. Completed work lowers the target; an interrupted mined top-up is not repeated. Avoid concurrent signing commands. A missed enrolment deadline requires a new run.

## Live commands — Yash only

The small sequence below documents the completed run; a new run needs a fresh `--record` path. Its closing time is one hour. Only the small run pays singly for gas measurement.

```sh
cd contracts
npm run joint -- budget --network testnet
npm run joint -- start --close-in 3600 --network testnet --confirm-testnet
npm run joint -- enrol --network testnet --confirm-testnet
npm run joint -- pay --batch 1 --network testnet --confirm-testnet
npm run joint -- close --network testnet --confirm-testnet
node --env-file-if-exists=.env scripts/verify-joint.ts --network testnet
npm run joint -- report --agency 1 --network testnet --confirm-testnet
# Optional auditor publication; ensure its wallet has test BNB for gas
npm run joint -- repeats --network testnet --confirm-testnet
node scripts/aegis.ts export-events --record deployments/testnet-joint-small.json
```

For the large programme, group 10 and five-hour closing:

```sh
npm run joint -- budget --programme joint --network testnet
npm run joint -- start --programme joint --network testnet --confirm-testnet
npm run joint -- enrol --programme joint --network testnet --confirm-testnet
npm run joint -- pay --programme joint --batch 9 --network testnet --confirm-testnet
npm run joint -- close --programme joint --network testnet --confirm-testnet
node --env-file-if-exists=.env scripts/verify-joint.ts --programme joint --network testnet
npm run joint -- report --programme joint --agency 1 --network testnet --confirm-testnet
npm run joint -- repeats --programme joint --network testnet --confirm-testnet
node scripts/aegis.ts export-events --record deployments/testnet-joint.json
```

Large batches mean its verifier reports single-payment gas **not measured**. Enrolment must finish 30 minutes before closing; increase `start --close-in` if needed. Delays use **120-second demo timing**. Retry the same command/record after interruption. Defaults compare 50, send 4, pay 9.

The read-only export writes [joint-small.json](../web/public/events/joint-small.json) or `joint.json`. Repeats remain `null` until auditor publication; each report remains `null` until its agency opens it. Values come from Zama public decryption, never the expected model. The refreshed small file has 95 programme events, 60 ciphertext payment references and one opened report; repeats remain unopened. Agent 2 sent no public transaction.

## Checks and limits

See the [current handover](../tasks/AGENT_2_SHOPS.md#handover) for the final contract/simulation counts, including fresh-start funding rejection, fee recovery, lagging-server behaviour and export privacy. The earlier 200-person/230-card local rehearsal stayed below 20M HCU and 16,777,216 gas. Large testnet execution and the new live keeper top-up are **not tested**.

- Desks must use the same ID kind. Wrong/different IDs get another limit; same-desk repeats are checked off-chain.
- Desks must check people. A dishonest desk can invent a family or enrol someone else's number first. A family with no limit requests review through its desk; only the auditor learns the earlier card.
- A desk retaining a card can see its limit. Issuing desks are public, so they must not represent small places.
- Comparisons grow quadratically; larger programmes need smaller lists, such as districts.
- Small groups often have refunds/reports held. Rounding can leave treasury dust.

Drafts awaiting Yash's approval: “Each desk keeps its own list. AEGIS finds a person who is on two of them, and no desk or agency is told who it is.” “It makes no difference which agency pays first. When the programme closes, agencies that helped the same family pay equal parts.”
