# Operator checklist

This guide runs a programme of your own on BSC testnet, with made-up families and test money, where **1 test token = 1 UAH**. "The operator" is the person who runs these commands and holds the test wallets. Only commands with `--confirm-testnet` send transactions.

**Just trying it?** [Rehearse on this computer](#rehearse-on-this-computer) instead. It needs no test BNB and touches no public network.

Set aside about four hours. Most of it is waiting for public deadlines. The computer must stay awake and online, and each command must keep running until it prints `"status":"complete"`. If one stops, see [when something stops](#when-something-stops). Our own runs took 47 minutes for the small programme and 2 hours and 2 minutes for the main one, from the first transaction to the last. [Results](TESTNET_RESULTS.md)

**This repository already holds the records of our runs** in `contracts/deployments/`. For a run of your own, add `--record deployments/testnet-my-small.json` or another new path to every `full` command, and use that path in every later command.

| Step | Time |
| --- | --- |
| 1 to 4. Set up wallets and test BNB | About 15 minutes |
| 5. Small programme | About 50 minutes |
| 6. Check it | About 5 minutes |
| 7. Main programme | About 2 hours 10 minutes |
| 8. Check it | About 20 minutes |

## 1. Install and create test wallets

```sh
cd contracts
npm ci
npm run build
npm run wallets -- create --chain-id 97
```

The last command prints public addresses only. It also creates two private files, `.env` and `family-roster.json`. Never open them on a shared screen, send them to anyone or paste them into a chat. Git ignores both.

If it says a file already exists, your wallets are already there. Continue to step 2 and keep using them.

## 2. Get test BNB

Copy the `DEPLOYER` address from step 1. Send it **0.1 tBNB** on BNB Smart Chain **testnet**, chain ID 97. Test BNB is free and has no value. The [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet) lists the current ways to get it. If a faucet gives less than 0.1, repeat it when its limit resets.

## 3. Share it with the other wallets

```sh
npm run wallets -- share --network testnet --confirm-testnet
```

Expect one line for each of `REGISTRAR`, `KEEPER`, `AGENCY_1`, `AGENCY_2` and `AGENCY_3`, then `Test BNB shared.` This takes about a minute. It is safe to repeat, because it only tops up what is missing.

## 4. Check everything before starting

```sh
npm run aegis -- preflight --network testnet --programme small
```

This sends nothing. Expect `OK` on every line and then `Preflight passed. Nothing was sent.`

```
OK   Chain: 97, expected 97
OK   Settings: complete, with 50 family wallets
OK   Contracts: all present, six decimals, one-to-one wrapper
OK   Token: not paused
OK   Gas price: 0.1 gwei
OK   DEPLOYER balance: ...
```

A line starting with `STOP` says what to fix. Do not go on until all lines say `OK`.

## 5. Run the small programme

```sh
npm run aegis -- full --network testnet --programme small --confirm-testnet
```

It repeats the preflight, then prints one line per transaction in this order: `deploy`, 4 `enrol`, `lock`, then for each agency 5 `mint`, `approve`, `wrap`, `setOperator`, `fund`, `confirmFunding`. After that come 12 `process` lines.

It then prints `Waiting about ... minutes for the next public deadline.` The programme closes 45 minutes after it was deployed. **This pause is normal. Leave it running.** It ends with 3 `settle`, one more short wait, 1 `sweep` and `"status":"complete"`.

## 6. Check the small programme

```sh
npm run verify-live -- --file deployments/testnet-small.json
npm run aegis -- export-events --record deployments/testnet-small.json
```

Expect `PASS` for:

- 4 families, whose token receipts must add up to their totals
- 3 agency refunds, 3 auditor counts and the treasury amount
- `Agency 1 opening a family payment` and `Family 2 opening family 1's payment`, both marked `(refused)`
- 3 gas rounds, where a gap up to 1,000 gas is accepted

The last line must contain `"privacy":"PASS"`. No amounts are shown. If a line says `decryption or network error` or `unverified`, wait a minute and run the check again. If any other line says `FAIL`, stop here, keep the output and do not start the main programme.

The second command saves the public activity to `web/public/events/small.json`.

## 7. Run the main programme

```sh
npm run aegis -- preflight --network testnet --programme main
npm run aegis -- full --network testnet --programme main --confirm-testnet
```

Expect 50 `enrol` lines, which can take about 20 minutes because each one is encrypted first. Later there are 109 `process` lines. The first round pays six families at a time and the next two pay one at a time (`--batch-size 6,1,1`, already the default). The programme closes two hours after it was deployed, so there is another long pause before `settle` and `sweep`.

Funding must finish before that deadline. If enrolment is very slow, the command stops instead of funding late.

## 8. Check the main programme

```sh
npm run verify-live -- --file deployments/testnet-main.json
npm run aegis -- export-events --record deployments/testnet-main.json
```

Expect the same checks for 50 families. `Round 1 gas: not measured` is correct. Rounds 2 and 3 must say `PASS`: their averages may differ by at most 200 gas and their ranges must overlap.

The deployment records and the saved activity hold public data only, so they may be published. The website reads the saved activity from `web/public/events/`.

## When something stops

**Resume.** Add `--resume` to the same `full` command:

```sh
npm run aegis -- full --network testnet --programme small --resume --confirm-testnet
```

It reads the saved record and the real chain state, then carries on from there. It never repeats a mint, wrap or payment. You can use it as often as needed. Keep every file in `contracts/deployments/`, and never run two AEGIS commands at once.

| Message starts with | What to do |
| --- | --- |
| `Not enough tBNB` | It names the wallet, its balance and what it needs. If it names `DEPLOYER`, send it more test BNB. Repeat step 3, then resume. |
| `Deployer needs at least` | Send the deployer test BNB until it holds that amount, then repeat step 3. |
| `Nonce conflict` | Another command or wallet app used the same wallet. Close it, wait a minute and resume. |
| `Network timeout` | Check your internet, wait a minute and resume. If it keeps happening, wait 15 minutes. |
| `Zama relayer failure` | Zama's encryption service did not answer. Wait a few minutes and resume. |
| `Transaction reverted` | Resume once. If it happens again, stop and look at the transaction on BscScan. |
| `Programme closed` or `Funding stopped` | The funding deadline has passed or is under five minutes away. Start again with a new record, for example by adding `--record deployments/testnet-small-2.json`. Use that path in every later command. |
| `This programme already has a saved record` | Use `--resume`. |
| `No saved programme to resume` | Nothing was deployed. Run `full` without `--resume`. |
| `Provisioning acceptance uncertain` | Resume. It checks the same transaction and does not send a second one. |
| `Provisioning nonce already consumed` | Stop. Do not delete any file in `deployments/`. Another program used the same wallet, so look at its transactions first. |
| `Funding was rejected` | The agency's test balance was too low, so no money moved. Stop and check the agency's test tokens. |
| `Preflight stopped` | Fix the lines marked `STOP`, then run preflight again. |
| `No BNB server could supply` or `The programme is still running, or` | Only the check and the export say this. Wait a few minutes and run the same command again. Nothing was sent. |
| `The BNB server refused a request` | Wait a minute and resume. |
| `Missing file` | It names the file. Check the path, or run `npm run build` if it asks for that. |
| `Unexpected failure` | Resume once. If it happens again, stop. |

Never share `.env`, `family-roster.json`, a private key or a recovery phrase, even when asking for help.

## Rehearse on this computer

This needs no test BNB and touches no public network. In one terminal:

```sh
npm run local-node
```

In a second terminal, from `contracts/`:

```sh
npm run wallets -- share --network local
npm run aegis -- full --programme small
npm run verify-live -- --network local --file deployments/local-small.json
npm run aegis -- full --programme main
npm run verify-live -- --network local --file deployments/local-main.json
```

Each programme finishes in under a minute because the local clock skips the waiting. Local gas figures are for information only, since the local host does not encrypt storage. Delete `deployments/local-*.json` before repeating with a fresh local node.

## Single steps

`full --resume` covers normal recovery. For one step at a time, use `enrol`, `prepare`, `fund`, `keeper`, `settle` or `sweep` with `--network testnet --confirm-testnet --programme <name> --record <file> --address <contract>`, and `--agency <0|1|2>` where it applies. `cancel --agency <0|1|2>` returns a deposit whose confirmation never arrived, once the programme has closed and two more minutes have passed.

## Gas

| Programme | Local gas | Gas on BSC testnet | Fee at 0.1 gwei |
| --- | ---: | ---: | ---: |
| Small, one family at a time | 45,761,866 | 26,825,664 | 0.0027 tBNB |
| Main, batches of 6, 1 and 1 | 367,162,319 | 190,849,439 | 0.0191 tBNB |

The local chain does not really encrypt, so its gas is only a rough guide and was higher than the real one. The network asks for the full gas limit of each transaction before it runs. That is why sharing keeps a spare limit in every wallet and a margin of 30%, and why the deployer should hold 0.1 tBNB at the start.
