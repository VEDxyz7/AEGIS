# Testnet results

Every live run of AEGIS in one place. All of them ran on **BSC testnet, chain 97**, between 23 and 25 December 2026. The chain, the encryption and the transactions are real. The families, the agencies and the money are test data, where **1 test token = 1 UAH**.

| Run | Date (UTC) | Transactions | Failed | Gas | Fees, test BNB | Private check |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| [Four families](#four-families) | 23 December | 52 | 0 | 26,825,664 | 0.0027 | All passed |
| [Fifty families](#fifty-families) | 23 December | 195 | 0 | 190,849,439 | 0.0191 | All passed |
| [Gifts in Zcash](#gifts-in-zcash) | 23 December | 28 | 0 | 17,291,561 | 0.0017 | 11 of 11 |
| [Collecting cash](#collecting-cash) | 23 December | 1 | 0 | 400,354 | 0 | 4 of 4 |
| [Joint programme, 14 families](#joint-programme-14-families) | 23 December | 133 | 0 | 115,670,015 | 0.0116 | 17 of 17 |
| [Paying a shop](#paying-a-shop) | 24 December | 3 | 0 | 8,652,071 | 0.0009 | 7 of 7 |
| [Joint programme, 200 families](#joint-programme-200-families) | 24 and 25 December | 765 | 0 | 2,951,955,447 | 0.2952 | 16 of 16 |

Gas and fees come from the receipts of the recorded transactions, read again from the chain on 27 December 2026. The gas price was 0.1 gwei, except for the cash collection, where it was zero. Small transfers of fee money between test wallets are not all recorded.

## Check it again

**Anyone can do this.** These commands need no key and send nothing. They read public servers of BNB Chain and Zama.

```sh
cd contracts
npm ci && npm run build
npm run aegis -- check-network
npm run gifts -- check --network testnet
npm run shops -- check --network testnet
npm run aegis -- export-events --record deployments/testnet-joint.json --out joint-now.json
diff joint-now.json ../web/public/events/joint.json
```

The export reads all 765 receipts and asks Zama for the numbers that were made public. It took about two minutes. The only difference to the saved file is the line `throughBlock`, the newest block at the time of reading. The same works with `testnet-main`, `testnet-small` and `testnet-joint-small`.

**The private checks need the operator's test wallets.** They open every family's own record and try to open the records of others, so a stranger cannot repeat them. The command stands beside each run below. None of them prints an amount.

## Four families

A small programme that shows a refund being held back for privacy and then sent to the shared treasury. 4 families, 3 agencies, 12 payments. [Record](../contracts/deployments/testnet-small.json)

| Step | Transaction |
| --- | --- |
| Contract [`0x0FF7…2062`](https://testnet.bscscan.com/address/0x0FF73a07cE50d254C39d69a141E0dc9c3B122062) | [`0x9b66f3…acca87`](https://testnet.bscscan.com/tx/0x9b66f3b9be63d8e1171a56775f0decc9d1c62cbf5796052333f136626cacca87) |
| Pooled transfer to the treasury | [`0xe0c23c…340928`](https://testnet.bscscan.com/tx/0xe0c23cc89243e649eb13dffbd25230eb1eeb59758e06110a724a298775340928) |

Private check: `npm run verify-live -- --file deployments/testnet-small.json`

## Fifty families

One complete programme from the first registration to the final settlement. 50 families, 3 agencies, 150 payments. [Record](../contracts/deployments/testnet-main.json)

| Step | Transaction |
| --- | --- |
| Contract [`0x4AB8…8b03`](https://testnet.bscscan.com/address/0x4AB80C6bcF98233Efd5D0926840cA314573C8b03) | [`0x2ec35c…b85192`](https://testnet.bscscan.com/tx/0x2ec35c2a22157f86ab5866920b9697f7dd9f6598717864d674fc8dcbf3b85192) |
| List locked | [`0xb02ea0…ab13ed`](https://testnet.bscscan.com/tx/0xb02ea0a188cf37be97b98c1ee8682d3eb56a7b9292449571b94badd75aab13ed) |
| Agency 1 funds, then Zama's signed yes | [`0x806f3a…9e4598`](https://testnet.bscscan.com/tx/0x806f3af7da8ad36d91b6125e49d985a15ffc1c59a84930d40ce98b69de9e4598), [`0x5ca2b4…9e7d0d`](https://testnet.bscscan.com/tx/0x5ca2b49f88766e2e7b4a29e7cfab1475dcc472f4ab67113e6d0156ee4e9e7d0d) |
| Three settlements | [`0x500eae…6b006e`](https://testnet.bscscan.com/tx/0x500eae7f1c240086d917dceadffbac1fc48137f3b9e468e1f9d0c2ec626b006e), [`0x8cf8ff…d1165e`](https://testnet.bscscan.com/tx/0x8cf8ffa57de57fe0b2d91d599d4aa35aa334b63554c83af790da7de38ed1165e), [`0x888d48…29ff8f`](https://testnet.bscscan.com/tx/0x888d482f5d937feee37ad08162cf8e0c565aa85c06a1e109c25b24538729ff8f) |
| Pooled transfer to the treasury | [`0x3b0d54…95095f`](https://testnet.bscscan.com/tx/0x3b0d548914db962f5c9fe41ac843a5aacd6e7a0b65d7974f45073f60f595095f) |

| What was checked | Result |
| --- | --- |
| Every family opens its own record, and its size, limit and total match the plan | Passed for all 50 |
| Refunds, the auditor's counts and the treasury amount match the plan | Passed |
| An agency and another family try to open a family's payment | Both refused |
| Does the gas show who was paid? | No. In rounds 2 and 3 every payment cost 814,589 or 814,593 gas, for families that were paid and families that were not. The averages are less than 1 gas apart. Round 1 pays six families at a time, so it has no figure for one family |
| Time for a family to open its record, measured from Node | Median 4.5 seconds |

Private check: `npm run verify-live -- --file deployments/testnet-main.json`

## Joint programme, 14 families

Three desks register families without seeing each other's lists. 14 families, 20 cards, 60 payment steps, 6 repeated cards. [Record](../contracts/deployments/testnet-joint-small.json) · [How it works](JOINT_PROGRAMME.md)

| Step | Transaction |
| --- | --- |
| Programme [`0xAE8b…e4A3`](https://testnet.bscscan.com/address/0xAE8b33DB6F328A986350367929efE75301b2e4A3) | [`0x235fe1…e7082c`](https://testnet.bscscan.com/tx/0x235fe1cfb56cbe0d9942d4fd1a2b6114cafcf75e715c75556cf4738a01e7082c) |
| Enrolment [`0x1D07…07B1`](https://testnet.bscscan.com/address/0x1D071dd6E3D952C85Ef048B94e0Eb5aaB47707B1) | [`0x272555…235b15`](https://testnet.bscscan.com/tx/0x272555ef4695318a3c904e74c6c435db8c2ad4bf59cb535fa0ecbd0961235b15) |
| Agency 1 opens its report: UAH 107,700 spent, 18 people helped | [`0xbe95b3…87c8d4`](https://testnet.bscscan.com/tx/0xbe95b3ad95ce8988eb6ea9e2d99d50452290153275de06a92891c7e42587c8d4) |
| The auditor opens the number of repeated cards: 6 | [`0x698716…b8741a`](https://testnet.bscscan.com/tx/0x69871670e32ee909c0a82f808a6e803c4d996425132c3155801495d110b8741a) |

The private check has 17 points: the 16 of the large programme, and the gas of single payments. Leaving out the first and the last card, a payment cost **633,309 gas in agency 1's round and 607,920 in the other two**, the same for cards that were paid and cards that were not.

Private check: `node --env-file-if-exists=.env scripts/verify-joint.ts --network testnet`

## Joint programme, 200 families

The largest run. 200 families, 3 desks, 3 agencies. [Record](../contracts/deployments/testnet-joint.json)

| Count | Value |
| --- | ---: |
| Encrypted family cards | 230 |
| Encrypted comparisons between cards of different desks | 17,607 |
| Repeated cards found | 30 |
| Encrypted payment steps, every card in every round | 690 |

| Step | Transaction |
| --- | --- |
| Programme [`0xa06f…6De7`](https://testnet.bscscan.com/address/0xa06f1a58833d59c7dA1e1Ac56805297e94726De7) | [`0x9ee29f…bf7c14`](https://testnet.bscscan.com/tx/0x9ee29f93442a0130b89c7e87fd9b79b664a912a00dc677bfcfee1226bbbf7c14) |
| Enrolment [`0x56d3…F8e1`](https://testnet.bscscan.com/address/0x56d37d5b77fF8Ec8db8Ce2606cA62D6C161CF8e1) | [`0xde3a5e…05feb2`](https://testnet.bscscan.com/tx/0xde3a5eb2ddc6e1413f940a4b1b709e21fc6047274edb1c764072e6ffa505feb2) |
| Three settlements | [`0x532247…b1e703`](https://testnet.bscscan.com/tx/0x5322477689e36ff1aab8063bb87e2be42a0d600c3b24a618d7764f6f3eb1e703), [`0x222f04…515792`](https://testnet.bscscan.com/tx/0x222f042e8b4de2ef34d57405782f35d4bd563d39f1ed7fc2d0561751e8515792), [`0x17e2eb…53bf17`](https://testnet.bscscan.com/tx/0x17e2ebdc7bbdbe040384f67eda36cd6d05398f1d1f064cc977f7143fbb53bf17) |
| Pooled transfer to the treasury | [`0xbf9fb6…a05848`](https://testnet.bscscan.com/tx/0xbf9fb6359552d17f16088a215d6784c292d0049cb45717cf8ccb357614a05848) |
| Agency 1 opens its report: UAH 2,271,250 spent, 346 people helped | [`0x735afb…6be0ff`](https://testnet.bscscan.com/tx/0x735afb2bdea032b76548a5af1828c07ca75e0fece0afdff52da8636adc6be0ff) |
| The auditor opens the number of repeated cards | [`0x408853…1c9a6a`](https://testnet.bscscan.com/tx/0x40885390f52cc888d21f60b6b1447eb67167e15577d8a4b13f0881b3211c9a6a) |

The 16 points of the private check:

| Group | What must be true |
| --- | --- |
| Amounts, 7 points | Every card's size, limit and total, every payment, the refunds, the agency reports, the auditor's numbers, the treasury transfer and the number of repeated cards match a plain calculation |
| Refusals, 5 points | Every desk, every agency, another family, the auditor and a stranger have no access right to any card's private numbers, and a real attempt by each role is refused |
| Public side, 4 points | No private number is public. Only the reports that were opened are public. Every card has the same public steps. The programme is complete |

Payments ran in groups of nine cards here, so gas per payment was not measured. The small joint programme measured it.

| Where the gas went | Transactions | Gas |
| --- | ---: | ---: |
| Comparing cards | 353 | 2,096,321,873 |
| Sending cards to the programme | 58 | 348,537,592 |
| Paying | 78 | 336,220,526 |
| Registering cards | 230 | 151,903,606 |
| Everything else | 46 | 18,971,850 |

Private check: `node --env-file-if-exists=.env scripts/verify-joint.ts --programme joint --network testnet`

## Collecting cash

Family 10 of the fifty handed its whole balance to the cash agent from its own page. The wallet held no BNB. A fee sponsor accepted the transaction, so its gas price is **zero**, which everyone can see on the chain.

| Item | Value |
| --- | --- |
| Transaction | [`0xfd6881…ea5db2`](https://testnet.bscscan.com/tx/0xfd688185822e9182b2534cb9ff19a6c225f0f06f4eea0f91691b4f0ce2ea5db2) |
| Time | 23 December 2026, 14:31 UTC |
| Gas | 400,354 at a price of 0 |

The four points: the transfer succeeded with no fee, the cash agent opens the full amount the family was paid, a stranger is refused, and the family's wallet is empty afterwards.

Private check: `npm run verify-cash -- --hash 0xfd688185822e9182b2534cb9ff19a6c225f0f06f4eea0f91691b4f0ce2ea5db2 --family 10`

## Paying a shop

Family 33 paid one of eight shops from its own page, over the real Nym network. The chain shows that its wallet paid one of the eight. It does not show which one, or how much. [Record](../contracts/deployments/testnet-shops.json) · [How it works](SPENDING.md)

| Step | Transaction | Gas |
| --- | --- | ---: |
| Shops [`0x2f39…5573`](https://testnet.bscscan.com/address/0x2f3997BA7De155692a1F843cC4d3a501d0F95573) | [`0xb4a2eb…5053e8`](https://testnet.bscscan.com/tx/0xb4a2ebee34572b5ec85dd24df802983ffe000a841144a111860249d2635053e8) | 2,240,319 |
| Payment 1, 24 December 2026, 10:03 UTC | [`0xb1bac6…d36744`](https://testnet.bscscan.com/tx/0xb1bac61814b8e7afa543c17f72fe1f423543bc38a6204c71701b44b740d36744) | 3,052,063 |
| Pay-out to all eight shops at once | [`0xb00759…a09844`](https://testnet.bscscan.com/tx/0xb007597f118d8ecec1ad08f2c7554b61240d6804c550d3f6c69a07bd06a09844) | 3,359,689 |

The seven points: one transaction, sent by the family itself. Its receipt names the right shop. Receipt, change and refund match the transfers. Each of the eight shops opens exactly its own part. Everyone else is refused. Nothing private is public. The family's balance fits all its transfers.

Private check: `node --env-file-if-exists=.env scripts/verify-shops.ts --network testnet --payment 1 --family 33 --shop <number>`. On the chain the shop stays hidden. The website's demo till opens this one test payment on purpose, with the public key of a demo shop.

## Gifts in Zcash

Six shielded gifts on Zcash's test network were counted on BNB Chain. The chain then confirmed that families were paid at least their full value. [Record](../contracts/deployments/testnet-gifts.json) · [All 28 transactions](GIFTS.md#all-transactions)

| Step | Transaction |
| --- | --- |
| Programme [`0x3332…0201`](https://testnet.bscscan.com/address/0x333216782ac014f8C90Bc655f9294C2C9eA80201) | [`0x90a4f4…7ac7fe`](https://testnet.bscscan.com/tx/0x90a4f45202e862e9d49d9b0e066d38007f869038be17237e4c6b03f4117ac7fe) |
| Gifts [`0xA707…A746`](https://testnet.bscscan.com/address/0xA70747788e36097a7d439921A5E6Ecab9cB3A746) | [`0xf8d22d…63cc1c`](https://testnet.bscscan.com/tx/0xf8d22d3befc14660126ae522b8a38764cda5ca6bfdb573f91ef6ab9fc963cc1c) |
| Zama's signed answer: yes | [`0x1167e2…3765a2`](https://testnet.bscscan.com/tx/0x1167e23620f878a430052a32f61676ec9f130b55398582537318f028543765a2) |

The public check above shows 6 gifts, counting closed and the answer yes. The total was not opened.

The eleven points: the number of gifts matches the auditor's private list, and that list matches the Zcash wallet that can only look. The deposit, the money left and the payments to families fit together. The public answer is right. A stranger, the agency and the auditor cannot open a single gift, and none is public. The total is closed unless the agency opens it.

Private check: `npm run gifts -- verify --network testnet`

## Over the Nym network

| What | Result |
| --- | --- |
| The demo family's record, 23 December | 8 of 10 visits opened it, median 52.7 seconds |
| One gift, 23 December | 3 of 3 visits, median 36.1 seconds |
| Preparing a payment to a shop, 25 December | 3 of 3 visits, median 98.4 seconds |
| Only connecting, on the finished website, 27 December | 5 of 5 visits, 9 to 78 seconds. An earlier build the same day: 5 of 5, 9 to 21 seconds |

[Every visit, the routes and the bypass check](NYM_REPORT.md)

## Not tested

- The website with an agency's, the registrar's or a shop's own MetaMask on BSC testnet. On a local chain every step was done with a real MetaMask. [MetaMask test](METAMASK_TEST.md)
- A phone.
- A second operator, or two computers working on the same programme at once.
