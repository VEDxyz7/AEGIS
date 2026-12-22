# Testnet runbook

The rehearsals use Zama's local cleartext host. The BSC network check uses read-only JSON-RPC. This work did not deploy or send a public-network transaction. Future BSC writes require separate approval and `--confirm-testnet`; omit it during rehearsals. All amounts shown in the demo use **1 test token = 1 UAH**, with six decimal places. The short settlement delay is demo timing.

## Wallets and funds

- Use a deployer, registrar, keeper, three agency wallets, auditor, treasury and one public wallet address per family. The deployer, registrar, keeper and agencies need transaction gas. Family, auditor and treasury wallets can receive aid or decrypt authorised records without being supplied as script signers.
- Use the [BNB Chain faucet](https://www.bnbchain.org/en/testnet-faucet) for tBNB. The official USDCMock mint supports up to 1,000,000 tokens per call under the project configuration. `prepare` provisions each agency with 5,000,000 test tokens via five mints, approves the exact wrapper and shields the fixed amount. The fixed amount avoids disclosing the agency's encrypted funding need through public wrapping. Source addresses are in [MIGRATION](MIGRATION.md#bsc-testnet-settings). The public-network mint and wrapper writes have not been rehearsed on BSC.
- [`.env.example`](../contracts/.env.example) names the environment variables. Local wallets are supplied by the development node. For a later approved run, provide the funded roles through the environment and set `AEGIS_FAMILY_ROSTER` to a JSON array of public addresses in fixture order. Keep local secret files ignored. Use the matching 50- or 4-address roster for each deployment.

## Local commands

From `contracts/`, install, build and check the live network metadata before any future approval decision.

```sh
npm ci
npm run build
npm run aegis -- check-network
```

Start a loopback development node in one terminal. In a second terminal from `contracts/`, run either or both full local rehearsals. The orchestrator advances the local clock for closing and sweeping.

```sh
npm run local-node
```

```sh
npm run aegis -- full --programme main --batch-size 6
npm run aegis -- full --programme small --batch-size 6
npm test -- --grep 'Local testnet rehearsal'
```

The targeted test validates every family and agency balance, the treasury, the public household cursor and the one-per-family processing events. It kills a keeper process after the first six households and starts a replacement against the same local chain.

## Gas estimate

The read-only BSC check returned 0.1 gwei. Contract gas below is measured locally at batch size six and includes enrolment. The estimate excludes local-only token deployment and minting and adds a planning allowance of 6,000,000 gas per programme for three agencies' public minting, approvals and wrapping. Actual live costs are untested.

| Programme | Enrolment gas | Estimated total gas | tBNB at 0.1 gwei |
| --- | ---: | ---: | ---: |
| Main | 110,202,855 | 347,719,192 | 0.03477 |
| Small | 8,633,793 | 45,037,891 | 0.00450 |
| Both | 118,836,648 | 392,757,083 | 0.03928 |

Budget about **0.048 tBNB** across the writing wallets with 20% headroom at the observed gas price, rounded up. Recompute using the gas price at the time of the approved run.

## Step-by-step commands

These examples are local. For a later approved testnet run, each writing command would use the approved network flags and the correct public roster and token configuration. On BSC, wait for the on-chain closing and sweep timestamps.

| Step | Command from `contracts/` | Check |
| --- | --- | --- |
| Deploy | `npm run aegis -- deploy --programme main --close-in 3600 --sweep-delay 120 --cancel-delay 120` | Save the printed programme address as `AEGIS_ADDRESS` in the shell. Verify chain, token, roles and timestamps before enrolment. |
| Enrol and lock | `npm run aegis -- enrol --programme main --address "$AEGIS_ADDRESS"` | Verify roster count and `locked`. The command resumes from the on-chain prefix and rejects different addresses. |
| Provision one agency | `npm run aegis -- prepare --programme main --address "$AEGIS_ADDRESS" --agency 0` | Check transaction receipts. This step changes the token balance and is separate from retrying funding. |
| Fund one agency | `npm run aegis -- fund --programme main --address "$AEGIS_ADDRESS" --agency 0` | A verified funding yes enters `Active`. Rerun `fund` to complete an in-flight proof. |
| Process | `npm run aegis -- keeper --programme main --address "$AEGIS_ADDRESS" --batch-size 6` | The keeper drains confirmed work in confirmation order. Use `--agency 0` to target the queue head only. Confirm the cursor reaches roster size and the round enters `Done`. |
| Other agencies | Repeat `prepare`, `fund` and `keeper` for agencies `1`, then `2`. | Sequential processing preserves the seeded refund scenario. |
| Settle | After closing, run `npm run aegis -- settle --programme main --address "$AEGIS_ADDRESS" --agency 0` and repeat for `1` and `2`. | Confirm `Settled`. Check authorised refunds privately. |
| Sweep | After the sweep delay, run `npm run aegis -- sweep --programme main --address "$AEGIS_ADDRESS"`. | Confirm `swept`. The small programme demonstrates a positive held balance reaching the treasury. |

Use `--programme small` throughout for the four-family case. The main seed covers 24, 23 and 25 families across the three agencies. Its second and third refunds clear the five-family thresholds. In the small case, the threshold holds both affected refunds.

## Recovery

- For an interrupted keeper, rerun the same command. It reads the current round and cursor, and the contract rejects a stale cursor. Temporary errors retry up to three times and capacity failures halve the batch. Check round and processed events if a provider times out after submitting a transaction. Use batch size six initially.
- For an uncertain provisioning transaction, read its receipt and the authorised agency balance before rerunning `prepare`. For a funding failure, check proof status and the authorised agency balance and operator expiry. Retry funding before closing. At `closesAt + cancelDelay`, anyone can run `npm run aegis -- cancel --programme main --address "$AEGIS_ADDRESS" --agency 0` for a round still awaiting proof. A valid proof can still win the race until cancellation succeeds. Confirm the `Cancelled` status and recheck settlement. The returned amount is visible only through the agency’s authorised token receipt.
- Agree and coordinate the intended funding order with the other agencies. The chain enforces confirmation order, and late funding or proof delivery can change that order.
- If settlement or sweeping reverts, verify closing time, the sweep delay and whether a funded round still needs work. Inspect public round status before retrying. Keep decrypted amounts and environment contents out of logs and shared incident notes.
