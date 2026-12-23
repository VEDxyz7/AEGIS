# Zcash test decision

23 December 2026. **Go. All required checks passed, including the sponsor-kit payment.** All coins are valueless testnet TAZ.

| Check | Result | Evidence |
| --- | --- | --- |
| Hidden gift arrives on the current test network | Pass | A mined at 4,775,918. Faucet F supplied 0.125 TAZ. |
| Watcher reads amount and memo with a view-only key | Pass | Imported account has `has_spend_key=0`. A's amount and memo matched. R2 also matched 500,000 zatoshis and `AEGIS-NOIR-919130c3`. |
| Watcher cannot spend | Pass | Funded watcher `send` exited 1, `Cannot spend from view-only accounts`. |
| A stranger sees no sender, receiver or amount | Pass | A's explorer hid payment details. Fee, block, size and pool metadata remained public. Reviewer reports R2 has two shielded actions and no public address, amount or memo. |
| Script counts gifts correctly, twice in a row | Pass | Two runs each returned seven unique receipts totalling 6,400,000 zatoshis (0.064 TAZ). Yash confirms R1 and R2 were two deliberate reviewer-page payments, explaining the earlier six-gift total. |
| Noir pays from a web page | Pass | R1 and R2 used the reviewer page. K used our adapter 0.2.13 page on localhost. The watcher matched 500,000 zatoshis and recovered memo `AEGIS-KIT-854f4689185cf90b`, mined at 4,776,316. The final receipt page passed seven stand-in tests. |
| Minutes to first sight, and to 10 confirmations | Measured observation bounds | R2 mined at 12:26:25 UTC. First observed by 12:29:55, within 3.50 min, with eight confirmations. Ten observed by 12:30:36, within 4.19 min. A's earlier send-to-observation bounds were 0.86 / 6.96 min. |

| Decision | When |
| --- | --- |
| **Go — selected** | All core checks and the live sponsor-kit payment passed. |
| **Go with kit limitation** | Per Yash's updated rule, core checks and direct Noir payments suffice if only the kit fails. No kit failure remains here. |
| **No-go** | Any core check fails, or the working day ends without sufficient evidence. |

Transaction IDs follow. R1 and R2 were intentional payments from the reviewer's page. K is the successful sponsor-kit payment.

```text
F  0799320f1a10f6ee5925623c68abff0a2a5c08d2a49516ec7048283f9e4b425b
A  81dbe2dd9c589f4718fb6ba69a8f817635fb7113ae8adbcb8b2e49f0c6370937
B  a8fc750980bb2b735125b6e9845fc38300aa8853088df158a3dae3de3593b0dc
C  a3856cfb12615d86f0bf9507958ebf0c0d5a079b5b9ee75ef96f21ffaba9aae4
D  e4e8cebbdc6ea2e7bb7c49aaf6558394b2f9d8a483e2cab92abda1fd4639708c
N  afe42df55ed3e1ba647d94977a55ec4b535672a756c673fde5950866a8409847
R1 f3d4dac8ea869bceff026e74d5bc40e246378bc861aec288409fe65ee7d39c48
R2 b345630c2b8aa189df674ea0520b0edd2a1c76e622d38b4512ea7a1581c1f33e
K  5d5b4435c7aefe97c55f7219932caba9ba41431d0ec44d51260b6a9ec5c7caa4
```

Noir 2.3.0 reviewer observations are recorded here. It works on HTTPS and `http://localhost`, with no injection on `127.0.0.1`. Its sole built-in testnet endpoint, `zcash-wallet-grpc-testnet.deltarpc.com`, was down on 23 December. Connecting worked but balance failed. Setting **Settings → Networks → Zcash Testnet → RPC Endpoint** to `https://zcash-testnet.chainsafe.dev` fixed it. A new testnet wallet starts about 100 blocks back, so older coins need resync from an earlier block. When its fee check fails, the payment window offers **Retry** without a reason. Retry sends nothing.

Our page separates Connect, Read balance and Pay, displays original wallet error text, and preflights the exact destination and random memo through the kit's `getMaxTransfer`. Every fresh payment attempt gets a new memo. Uncertain payment errors lock Pay across reconnects. [Commands and handover](../zcash-test/README.md)

The three biggest risks are these.

1. Noir server outages, limited initial scan history and opaque fee failures affect readiness. Connection alone does not prove balance or payment capability.
2. A viewing key exposes amounts and memos. Accounting needs output-level deduplication and reorganisation handling. Public fees, timing and pool metadata remain visible.
3. The isolated npm tool graph reported 39 vulnerabilities, including three critical. Browser-bundle reachability was not assessed. Keep this test separate from a production service.
