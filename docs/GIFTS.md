# Private gifts in Zcash

> Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts.

**Prototype without an outside audit, test coins, a made-up agency.** One round of six gifts finished on 23 December 2026. [Live result](#live-result)

## The problem

Giving to people in a war can put the donor in danger. In 2024 a US-Russian citizen received a 12-year sentence after a donation of $51 to a charity. [RFE/RL](https://www.ecoi.net/en/document/2113997.html)

A normal transfer on a public chain names the donor's wallet forever. A shielded Zcash transfer does not. But then a new question comes up: if nobody can see the gifts, how can anyone know that they reached families?

## What AEGIS does

| Step | Who | What happens |
| --- | --- | --- |
| 1. Give | Donor | Noir Wallet sends a shielded gift. Its hidden memo carries a receipt address that belongs to nobody. The donor writes down the receipt code |
| 2. Count | Auditor | A wallet that can only look reads the gifts. The auditor records each amount encrypted on BNB Chain, in shuffled groups of up to ten |
| 3. Check | Donor | The receipt code opens this one amount and nothing else, at `/gifts/check`, over Nym |
| 4. Pay | Agency | Pays families in a normal AEGIS programme, with every amount hidden |
| 5. Prove | Everyone | The contract compares two hidden sums and makes one answer public: was at least the value of the gifts paid to families? |

The rule for the answer is `deposit >= money left + gifts × rate`, worked out on encrypted numbers in [`Gifts.sol`](../contracts/contracts/Gifts.sol). The contract only reads `Aegis.sol` and never changes it. The deposit must be noted before the first family is paid, and the agency and the auditor must both agree to the comparison.

**The value for BNB Chain.** Zcash hides who gave. BNB Chain, with Zama's encryption, adds what a shielded transfer alone cannot give: a public count, a receipt for every donor and a public answer about where the money went. The bridge between the two chains is only an encrypted count and one yes or no. No coin crosses it.

| Who | What they see |
| --- | --- |
| Holder of a receipt code | That one amount |
| Auditor | Gift amounts and memos in Zcash. Cannot spend them |
| Agency | Its own deposit. No single gift |
| Everyone | The number of gifts, the receipt addresses, the times, the rate and the answer. The total only if the agency opens it, and never for fewer than five gifts |

## Live result

BSC testnet, chain 97, 23 December 2026. **6 gifts, counting closed, answer yes, total not opened.** The independent check passed all 11 points. [What it checks](TESTNET_RESULTS.md#gifts-in-zcash)

Anyone can ask the chain again, without a key:

```sh
cd contracts
npm run gifts -- check --network testnet
```

| Contract | Address |
| --- | --- |
| Programme | [`0x333216782ac014f8C90Bc655f9294C2C9eA80201`](https://testnet.bscscan.com/address/0x333216782ac014f8C90Bc655f9294C2C9eA80201) |
| Gifts | [`0xA70747788e36097a7d439921A5E6Ecab9cB3A746`](https://testnet.bscscan.com/address/0xA70747788e36097a7d439921A5E6Ecab9cB3A746) |

The rate in this round was made up: 1,000 token base units for one zatoshi, which is 100,000 test tokens for one TAZ.

## The ZEC flow, tested

Before the round, the whole path was tested on Zcash's test network with coins that have no value (TAZ).

| What was tested | Result |
| --- | --- |
| A shielded gift arrives on the test network | Passed |
| A view-only wallet reads its amount and memo | Passed. The wallet database says it has no spending key |
| The view-only wallet tries to spend | Refused: "Cannot spend from view-only accounts" |
| A stranger looks at the payment in an explorer | Sees the fee, the block, the size and the pool. No sender, receiver, amount or memo |
| The gifts are counted twice in a row | Both times seven test gifts and 0.064 TAZ |
| Noir Wallet pays from a web page | Passed twice with a direct request and once with the sponsor's kit, adapter 0.2.13 |
| Waiting time of one measured payment | Seen within 3.5 minutes of its block, ten confirmations within 4.2 minutes |

Three of these test payments, on Zcash's test network. They were sent before the round, belong to no receipt and are not among the six gifts:

| Payment | Transaction |
| --- | --- |
| Noir Wallet from a web page | `f3d4dac8ea869bceff026e74d5bc40e246378bc861aec288409fe65ee7d39c48` |
| Noir Wallet from a web page | `b345630c2b8aa189df674ea0520b0edd2a1c76e622d38b4512ea7a1581c1f33e` |
| Noir Wallet with the sponsor's kit, through our own page | `5d5b4435c7aefe97c55f7219932caba9ba41431d0ec44d51260b6a9ec5c7caa4` |

The Zcash transactions of the six real test gifts are not listed on purpose. Together with the public times on BNB Chain they could help to match a gift with its receipt.

## Set it up

**The parts:** [the donor's page](../zcash-test/page/), [the watcher](../zcash-test/watch.mjs) that can only look, [the command](../contracts/scripts/gifts.ts) that counts and proves, and [the check over Nym](WEB_APP.md#private-gifts). Building the Zcash tool and making the wallets is described in [zcash-test](../zcash-test/README.md).

**How the wallet is connected.** The donor's page uses the sponsor's kit, `@rhea-finance/zcash-wallet-adapter` 0.2.13, with `new NoirZcashWalletAdapter({ network: 'testnet' })`. The donor clicks three buttons:

1. **Connect.** The page accepts only test addresses. A wallet on another network stops it.
2. **Read balance.** The kit's `getMaxTransfer` checks the exact address and memo before anything is paid.
3. **Pay 0.005 TAZ.** Noir shows its own window, and the donor confirms there. If the result is not clear, the page locks the button, so nobody pays twice by mistake.

**Noir Wallet,** version 2.3.0 in Chrome:

1. Make a new wallet and switch on Testnet Mode in the developer settings.
2. If the balance does not load, open Settings, Networks, Zcash Testnet and set the RPC endpoint to `https://zcash-testnet.chainsafe.dev`. The built-in one did not answer on 23 December 2026.
3. Open the page at `http://localhost:4010`. Noir does not appear on `127.0.0.1`.

**Commands for the operator,** in `contracts/` with private test wallets. Only commands with `--confirm-testnet` send transactions.

| Command | What it does |
| --- | --- |
| `npm run gifts -- start --network testnet --confirm-testnet` | Deploys a programme and a gifts contract |
| `npm run gifts -- count --network testnet --confirm-testnet` | Reads the shielded gifts and records them encrypted |
| `npm run gifts -- finish --network testnet --confirm-testnet` | Closes the count, pays the families and asks for the proof |
| `npm run gifts -- verify --network testnet` | The 11 checks. Prints PASS or FAIL and no amount |
| `npm run gifts -- check --network testnet --receipt` | Opens one gift with its receipt code |

A gift needs ten confirmations and at least 0.001 TAZ. Counting can close from five gifts on.

## Limits

- The auditor could leave out a gift or enter a wrong amount. A donor notices this only by checking the receipt.
- The proof compares values. The agency changes ZEC into tokens somewhere else, and the auditor sets the rate.
- The count, the receipt addresses and the times are public. The list that links a Zcash payment to its receipt stays on the auditor's computer and must be protected.
- If the total is opened, someone who knows all other gifts can work out the last one. Together with a yes, it also shows a lower bound of what was paid.
- A second gifts contract could point to the same programme. Everyone could see that on the chain.
- Exchanges, devices and donors themselves can still give a donor away.
- Many countries limit anonymous gifts. A real programme needs a cap and legal advice.

## All transactions

In order, from [the deployment record](../contracts/deployments/testnet-gifts.json):

| Stage | Transaction |
| --- | --- |
| deploy | [`0x90a4f4…7ac7fe`](https://testnet.bscscan.com/tx/0x90a4f45202e862e9d49d9b0e066d38007f869038be17237e4c6b03f4117ac7fe) |
| giftsDeploy | [`0xf8d22d…63cc1c`](https://testnet.bscscan.com/tx/0xf8d22d3befc14660126ae522b8a38764cda5ca6bfdb573f91ef6ab9fc963cc1c) |
| auditorFees | [`0x647e45…23e726`](https://testnet.bscscan.com/tx/0x647e4529ed1ff4f5f071156d818a24357c96a19e416f835a40e2b8799323e726) |
| record | [`0x2d1f5f…c908a6`](https://testnet.bscscan.com/tx/0x2d1f5fbbfb08a91cf684fd62948fa8aee11a15d1897b44a25ff264b0dfc908a6) |
| record | [`0xdde47c…dbf731`](https://testnet.bscscan.com/tx/0xdde47c70851b1b8a36eda433268d1973fa2b37a78a84ba1c9bf3ab7492dbf731) |
| closeGifts | [`0x9c64ff…69c32d`](https://testnet.bscscan.com/tx/0x9c64ffe8f1040c6900e8427547f0e9c3a8efc3b59626c16ac0c765775369c32d) |
| enrol | [`0x4341c8…e9e4a8`](https://testnet.bscscan.com/tx/0x4341c8a10d5217d3c5a10975e3ebd25c2a91acc702eb1f658172697393e9e4a8) |
| enrol | [`0x1dbdfd…862e82`](https://testnet.bscscan.com/tx/0x1dbdfde4fc5cfcf724159ee228892127b7ef929e31aa9e68d52c1491e5862e82) |
| enrol | [`0x6c2ef3…1288d1`](https://testnet.bscscan.com/tx/0x6c2ef37b7b60473b285b0433ef2842f37b5d6db0cc57ff67371856cf6a1288d1) |
| enrol | [`0x9e7a25…52c7b9`](https://testnet.bscscan.com/tx/0x9e7a254d0c9c39a0fa45b05aa9abb1798c1a96bc522ef7ecec97d175db52c7b9) |
| lock | [`0x68edae…d50e9f`](https://testnet.bscscan.com/tx/0x68edaee6206280ce61d3a14cadc1db02ecdcd980d21dd3ef76e4ad6b87d50e9f) |
| mint | [`0x721423…293fe4`](https://testnet.bscscan.com/tx/0x7214234a765ea4fe6e0b1e66e4b612d600d4597113bac1f822467bea18293fe4) |
| mint | [`0x1337ff…750d2c`](https://testnet.bscscan.com/tx/0x1337ff06896c509ee5135b068b09a75df5fdd83b07ce5fb7ec8fbb97e9750d2c) |
| mint | [`0x689770…2b25f1`](https://testnet.bscscan.com/tx/0x6897704babcdc8b7e1a6bd1449818decd92a1997b6e3b0b4fe36f35ffa2b25f1) |
| mint | [`0xb05007…d45384`](https://testnet.bscscan.com/tx/0xb05007c1eb607dd02ea0908c9a8f4c7f9b4919e80b2ea00af014957136d45384) |
| mint | [`0xcde43a…7b0372`](https://testnet.bscscan.com/tx/0xcde43ac9d589499b02a7a2d0e4b54664c595cfb2291397695820045b3f7b0372) |
| approve | [`0x92553d…d89a50`](https://testnet.bscscan.com/tx/0x92553d69fce2d4d69a0506b53ea8bc26eaf2fb3e597fd058b37aa70d42d89a50) |
| wrap | [`0xd678e8…7a89fd`](https://testnet.bscscan.com/tx/0xd678e85ca60ac83d45065945ec3495a42ed8ca4a75bd24a9a62bc6da8c7a89fd) |
| setOperator | [`0x35f1c7…e7d7b1`](https://testnet.bscscan.com/tx/0x35f1c70106465153ace9e7a1dceacbd939497faf55d5c06cce52e5702de7d7b1) |
| fund | [`0x327f8e…53f501`](https://testnet.bscscan.com/tx/0x327f8ec0db5aa4814f077b85052e6b76149fefb6632b6e7f45748bbf8953f501) |
| confirmFunding | [`0x19f653…6fdab0`](https://testnet.bscscan.com/tx/0x19f65388d156a9796fe9b06bbf6cc841c61134ab17c04f6f145d94a9dd6fdab0) |
| noteDeposit | [`0x5b49d0…4eb2a9`](https://testnet.bscscan.com/tx/0x5b49d007209f18bb6b1fd76325ef1b518d61b0d5c71918b35a48449bc44eb2a9) |
| process | [`0x0ab1f5…6df0d2`](https://testnet.bscscan.com/tx/0x0ab1f584e8a8053dfbd334d42c059ebc6602584c1ca22ce810689be9396df0d2) |
| noteLeftover | [`0x00940e…313364`](https://testnet.bscscan.com/tx/0x00940e3409ba0240e6092200fcb7bb999826f890a1b4fa1d0443b9e0ac313364) |
| share | [`0x2f5a2c…c89fa8`](https://testnet.bscscan.com/tx/0x2f5a2ce98d55eec32b539fb9fa7a144a26c13518e3390f20cc13f68bf2c89fa8) |
| share | [`0x38989c…36bd25`](https://testnet.bscscan.com/tx/0x38989c328dd0213e14d9b25137a7527970431e6b2e08495ab51f73a36d36bd25) |
| prove | [`0xc4a2cb…9dd051`](https://testnet.bscscan.com/tx/0xc4a2cbbc60d16f0d7b250fe708b92125bf036345292d46802c1b95466a9dd051) |
| confirmAnswer | [`0x1167e2…3765a2`](https://testnet.bscscan.com/tx/0x1167e23620f878a430052a32f61676ec9f130b55398582537318f028543765a2) |
