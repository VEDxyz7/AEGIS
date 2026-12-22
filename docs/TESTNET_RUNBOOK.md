# Operator checklist

Run these steps from `contracts/`. **Only the operator runs commands containing `--confirm-testnet`.** Both programmes use synthetic households and **1 test token = 1 UAH** with six decimals. The recovery and treasury-sweep delays are two minutes for the demo. The small programme closes 45 minutes after deployment and the main programme closes after two hours. The full command waits for closing and sweep. Keep its deployment JSON.

1. **Install, build and create test wallets.**

   ```sh
   cd contracts
   npm ci
   npm run build
   npm run wallets -- create --chain-id 97
   ```

   Expect only the public deployer, registrar, keeper, agency, auditor, treasury and family addresses. The owner-only `.env` and `family-roster.json` must be new files. The small programme uses the first four of the 50 families. On an existing-file error, use the original files for this run or create a separate test workspace for a fresh set.

2. **Get test BNB for the deployer.** Open the [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet) and use the printed deployer address on chain 97. Plan for at least **0.06 tBNB** across the two programmes at the last observed 0.1 gwei; the sharing command computes the required balance from current gas price and a 30% margin. Confirm the faucet receipt before proceeding. If the faucet is rate-limited, wait for its next quota or request test BNB through BNB Chain’s documented channels.

3. **Share test BNB with the writing wallets.**

   ```sh
   npm run wallets -- share --network testnet --confirm-testnet
   ```

   Expect public top-up receipts for the registrar, keeper and three agencies, or “All role balances already cover the estimate.” This is safe to retry after checking receipts because the command tops up only deficits. If the deployer has insufficient tBNB, the command shows the minimum for the observed price before making any transfers.

4. **Check the network and wrapper.**

   ```sh
   npm run aegis -- check-network
   npm run verify-live -- --controls
   ```

   Expect chain `97`, code at the configured hosts, six decimals in both tokens, wrapper rate 1 and the expected underlying. Check that `paused` is `false`. The wrapper publishes global pause controls. The selector check found none of the probed per-wallet control interfaces and cannot rule out custom or future restrictions. A token call that refuses a wallet can block its whole round. If the wrapper is paused or addresses differ, stop and investigate the configured token and chain before funding.

5. **Run the four-family programme with one family per batch.**

   ```sh
   npm run aegis -- full --network testnet --programme small --batch-size 1 --confirm-testnet
   ```

   Expect `deployments/testnet-small.json`, three confirmed rounds, four activity markers per round, a held refund and a treasury transfer after the demo delay. `prepare` mints fixed test balances through USDCMock and wraps them for each agency. The recorded funding need stays encrypted. Keep the process running across close and sweep. If interrupted, use the recovery instructions below and preserve the record.

6. **Verify the small programme before starting the main one.**

   ```sh
   npm run verify-live -- --file deployments/testnet-small.json
   npm run aegis -- export-events --record deployments/testnet-small.json
   ```

   Expect PASS for all four private owner checks and all family-value ACL denials. The batch-one comparison excludes first and last households in each round. If the gas groups separate, the verifier fails. Treat a network or decryption error as incomplete verification and retry once the connection recovers. This small-sample check can flag separation and cannot establish gas privacy for all schedules.

7. **Run the 50-family programme with six families per batch.**

   ```sh
   npm run aegis -- full --network testnet --programme main --batch-size 6 --confirm-testnet
   ```

   Expect `deployments/testnet-main.json`, 50 markers per round, no first-agency refund and eligible second- and third-agency refunds. Do not restart `full` against the same record. Resume the individual steps from the on-chain state.

8. **Verify the main programme.**

   ```sh
   npm run verify-live -- --file deployments/testnet-main.json
   npm run aegis -- export-events --record deployments/testnet-main.json
   ```

   Expect 50 owner comparisons and the family-value ACL denial checks. The gas separation test belongs to the batch-one run. Keep both verifier outputs for fee, relayer timing and privacy evidence. The report uses receipt fees for recorded programme transactions and labels unavailable HCU. Exports go to `web/public/events/small.json` and `main.json`. The verifier and exporter use `AEGIS_BSC_LOG_RPC_URL`, defaulting to PublicNode, and read at most 10,000 blocks per request from the saved deployment block. Never capture decrypted values or wallet material.

## Resume an interrupted programme

Use the public JSON, its address and the same `--programme`. For testnet append `--network testnet --confirm-testnet` to each writing command yourself. Set `REC` to its JSON path, `ADDR` to the address in that file, and `PROGRAMME` to `small` or `main`. Include `--record "$REC" --address "$ADDR" --programme "$PROGRAMME"`. Recovery steps are `enrol`, `prepare --agency <0|1|2>`, `fund --agency <0|1|2>`, `keeper --batch-size <1|6>`, `settle --agency <0|1|2>`, and `sweep`.

- Keep the `deployments/prepare-*.json` journal. Retry the same `prepare` against the same programme and agency. Completed steps are skipped, and an interrupted step reuses its nonce and transaction hash. A conflicting nonce stops the command so the operator can check the receipt. Start new funding with at least five minutes left. A submission already awaiting proof can still be confirmed with `fund` after close.
- The keeper resumes from the public queue and household cursor. Wait for closing before settling. A proof still missing after the configured delay can be resolved with `cancel --agency <0|1|2>`. Switch to settlement once no rounds are active or awaiting proof. Wait for the sweep deadline and check `swept`.
- Confirmation order governs on-chain processing. Agencies must coordinate their intended order and confirmation timing off-chain.

## Rehearse on the local cleartext host

In one terminal run `npm run local-node`. In a second terminal from `contracts/`, run:

```sh
npm run wallets -- share --network local
npm run aegis -- check-network --network local
npm run aegis -- full --network local --programme small --batch-size 1
npm run verify-live -- --network local --file deployments/local-small.json
npm run aegis -- export-events --record deployments/local-small.json
npm run aegis -- full --network local --programme main --batch-size 6
npm run verify-live -- --network local --file deployments/local-main.json
npm run aegis -- export-events --record deployments/local-main.json
```

Local development wallets stand in for the generated operator wallets and the faucet. Use fresh record paths if repeating against a new local node. The local clock advances automatically and the mock’s plaintext storage can change gas with value, so local gas separation is informational. Testnet run gas and relayer timings remain unmeasured until operator verification.

## Gas estimate

| Programme | Local journal gas | Local processing HCU | Estimated testnet gas | At 0.1 gwei |
| --- | ---: | ---: | ---: | ---: |
| Four households, batch 1 | 45,761,938 | 28,573,304 | 47,892,594 | 0.00479 tBNB |
| 50 households, batch 6 | 346,283,633 | 357,166,300 | 348,414,289 | 0.03484 tBNB |
| Combined | 392,045,571 | 385,739,604 | 396,306,883 | 0.03963 tBNB |

The estimate includes enrolment, removes local-only token deployment and mint, and allows 6M gas for testnet provisioning per programme. Budget 0.06 tBNB at the quoted price, including the role-share buffer. Recompute at the observed gas price. Real gas, HCU and relayer latency remain unmeasured.
