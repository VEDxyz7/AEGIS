# AEGIS launch preparation and Zama skill review

23 December 2026. Both programmes completed on the local cleartext host. The four-screen browser workflow uses local contract calls and wallet-signed permits. The BSC verification was read-only. Public programme transactions, live relayer compatibility, gas privacy and live timing await the [operator run](TESTNET_RUNBOOK.md).

## Results

| Part | Result |
| --- | --- |
| Simulation | Four offline tests passed. Regenerating the 256-seed, 12-scenario study reproduced the JSON, CSV and results page byte for byte. The lead 25% / 50% scenario leaves UAH 156,510 owed under shared records [136,530–173,160]. The former model is labelled as sensitivity only. [Full table](RESULTS.md) |
| Wallets | Local tests passed for exclusive owner-only creation, public address output and invalid-chain rejection. Sharing uses current gas price and a 30% role margin. Development wallets stood in for the faucet in the local rehearsal. [Checklist](TESTNET_RUNBOOK.md) |
| Guard | The callback regression failed before the guard and passed after it for `fund`, `cancelUnconfirmed`, `process`, `settle` and `sweep`. These were the only contract edits in this follow-up. [Prior finding updated](REPORT_1.md#security-findings) |
| Operator tools | Both full local CLI rehearsals, all 54 authorised household checks and their ACL denial checks passed. Public event exports contained 30 and 214 events. The suite reproduced a killed keeper resuming and an accepted provisioning transaction losing its acknowledgement. [Network check and fees](TESTNET_RUNBOOK.md#gas-estimate) |
| Web app | Playwright exercised all four screens, including enrolment, lock, above-cap acknowledgement, confirmed funding, authorised receipts, agency denial, the neutral refund, scoped wallet signatures and session cleanup. The local browser tests cover Chrome at 1440 and 390 pixels. [Screenshots and setup](WEB_APP.md#review-screenshots) |
| Review | The contracts suite finished with 29 passing tests, including all defensive regression assertions. The 13 isolated mutation runs in [REPORT_2](REPORT_2.md#mutation-results) are historical. The follow-up reran their catching tests in the normal suite. |

The small/main local rehearsals recorded 45,761,938 / 346,283,633 gas and 28,573,304 / 357,166,300 processing HCU. Local batch-one gas separations were 139,300, 119,411 and 119,409 gas. The cleartext host stores test values in plaintext. The public network gas question stays open. At the observed 0.1 gwei, the combined testnet estimate is **0.03963 tBNB** before the role-share margin. [Estimate and assumptions](TESTNET_RUNBOOK.md#gas-estimate)

| Households per batch | HCU | Depth HCU | Representative gas |
| ---: | ---: | ---: | ---: |
| 1 | 2,381,130 | 1,329,034 | 1,740,413 |
| 6 | 14,286,780 | 2,414,034 | 9,189,509 |
| 7 | 16,667,910 | 2,631,034 | 10,679,330 |
| 8 | 19,049,040 | 2,848,034 | 12,169,152 |

Keep the default at six. Eight passed locally and leaves 950,960 HCU. The public network and the real token may have different costs.

## Review against the three Zama skills

| Skill | Deviation or remaining qualification | Reason or fix |
| --- | --- | --- |
| Protocol | Official v0.14 testnet guidance recommends the 4.0 alpha client. AEGIS uses the specified stable `@zama-fhe/sdk@3.10.0`. | The installed stable package exports BSC testnet configuration. Matching addresses and public RPC reads do not establish live input proof or decryption compatibility. The operator must verify the small programme first. [Zama changelog](https://docs.zama.org/protocol/changelog) |
| Protocol and TypeScript | The local browser adapter directly imports `@fhevm/sdk@0.14.10`, contrary to the application guidance to use only the high-level SDK. | Stable 3.10.0 bundles the 0.13.9 client, which rejected the v0.14 cleartext fixture’s signer. The adapter uses the same pinned 0.14.10 client and host addresses as the local Hardhat stack. It checks chain ID 31337 and requires a loopback RPC. Chain 97 uses the high-level SDK. The mock shows functional local behavior and does not establish production confidentiality. |
| TypeScript | The React screens use the Core and Ethers adapters directly rather than adding the React SDK. | This keeps permit creation tied to a reveal click and lets the app dispose of its storage, SDK and transport keys per action. [SDK 3.10.0 encryption and decryption guide](https://raw.githubusercontent.com/zama-ai/sdk/v3.10.0/docs/gitbook/src/guides/encrypt-decrypt.md) |
| TypeScript | The shortest supported signed permit expiry is one day. SDK 3.10.0 rejects fractional days, as does the local legacy permit schema. | Every permit explicitly names only the required contract addresses. The app discards its permit and transport keys after the action and clears revealed values after five minutes or immediately on a session change. A one-day signature expiry remains distinct from the browser visibility timeout. |
| TypeScript | Runtime configuration assumes the demo's six-decimal token and rate of 1. | The BSC preflight now checks both token decimals and the actual `rate()`. Contract and SDK amounts use bigint base units. The local mock token is minted directly by the local operator. |
| Solidity | OpenZeppelin Confidential Contracts 0.5.3 does not declare support for the installed 0.14.9 Solidity package. | The approved npm override stays pinned. Local escrow and wrapper flows passed. The deployed wrapper’s global pause is present and returned false during the read-only check. Custom controls, upgrades and exact-or-zero behaviour on chain 97 remain live integration risks. |
| Solidity | AEGIS sweeps a pooled transfer after updating public state and depends on the token’s behaviour for completion. | The approved change adds `ReentrancyGuard` to all token-writing entry points. The sweep does not credit a household. Its return handle is not stored, so a public sweep event alone is insufficient evidence of a treasury receipt. The local rehearsal checked the treasury balance. Keep the frozen contract and verify the transfer on the live run. |
| Solidity | Every payment creates the same public call and event shape. Gas equality on BSC remains unverified. | Encrypted selection, actual sent amounts, explicit ACLs and the one signed public funding disclosure are covered by the local suite. The live batch-one verifier checks observed gas by coverage and reports inconclusive comparisons. [Privacy model](PRIVACY.md) |

## Independent testnet findings

These facts were checked separately on 23 December 2026, before the first live programme.

- SDK 3.10.0 encrypts for BSC testnet in Node and Chrome.
- Zama's on-chain verifier accepted five public decryption proofs and rejected altered values.
- A stranger's decryption was refused.
- An authorised family decryption on testnet and live gas privacy are still unproven.
- `https://bsc-testnet.bnbchain.org` works from a browser and refuses `eth_getLogs`. AEGIS uses it for state and transactions.
- `https://bsc-testnet-rpc.publicnode.com` accepts `eth_getLogs` for up to 10,000 blocks per request, about 75 minutes of chain time. It still served logs from 28 days earlier. AEGIS uses it for logs.

## Open verification

- Verify input proof, signed yes/no confirmation and authorised family decryption using SDK 3.10.0 on chain 97. Stop after the small run if any of these fail.
- The verifier uses authoritative on-chain ACL reads for unauthorised roles and distinguishes a false grant from an RPC failure. It does not replay every rejected private relayer request. Smart-contract wallets and browser extensions beyond the development wallet bridge were not exercised.
- The small gas comparison observes at most two middle households per agency. A matching sample cannot establish absence of leakage. A missing group is reported as inconclusive.
- Mainnet deployment, payment outside the programme and any claim of real savings are outside this demo. Public claims remain those approved in [PRODUCT](PRODUCT.md#claims).
