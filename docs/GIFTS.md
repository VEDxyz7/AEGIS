# Private gifts

> Donors give in Zcash, so nobody can see who gave. Each donor can check that their own gift was counted. Everyone can check that families were paid at least the full value of the gifts.

In 2024, a US-Russian citizen received a 12-year sentence after a $51 charity donation. Exchanges, devices or donors' own disclosures can still identify them. [RFE/RL](https://www.ecoi.net/en/document/2113997.html)

**Prototype, unaudited, test coins and a made-up agency.** [Zcash test](ZCASH_TEST.md)

## Flow and access

Noir sends a shielded test gift with a receipt address in its memo. The donor keeps its code. A view-only auditor shuffles eligible gifts into encrypted batches of at most ten. Gifts need ten confirmations and 0.001 TAZ; closing needs five gifts. Missing/reused memos get throwaway receipts.

At the **made-up demo rate of 1,000 token base units per zatoshi** (100,000 test tokens per TAZ; six decimals), Gifts verifies `deposit >= leftover + gifts × rate`. The deposit must be noted before any family payment. Agency and auditor must both share their handles. `Aegis.sol` is unchanged.

| Who | Visibility |
| --- | --- |
| Receipt holder | One gift amount; code stays in-session and on their written copy |
| View-only auditor | Gift amounts/memos and the private output-to-receipt journal; cannot spend |
| Agency / AEGIS auditor | Deposit / leftover respectively, shared for comparison; no individual Gifts values |
| Public | Count, receipts, timing, rate and signed answer; total only at agency choice |

These grants enable receipts and aggregate comparison; denial tests check the boundaries. Only `check --receipt` prints one private amount after hidden code entry. [Commands and local evidence](../zcash-test/README.md)

## Live result — 23 December 2026

On **BSC testnet, chain 97**, Yash completed counting and the public proof and reports **all 11 verifier checks PASS**. Agent 2 independently ran read-only `node scripts/gifts.ts check --network testnet`: **6 gifts; closed; answer yes; total not opened**. This does not claim the aid programme has reached settlement/sweep. No BNB transaction was sent by Agent 2.

| Contract | Address |
| --- | --- |
| Programme | `0x333216782ac014f8C90Bc655f9294C2C9eA80201` |
| Gifts | `0xA70747788e36097a7d439921A5E6Ecab9cB3A746` |

All **28 transaction hashes**, in order, from [the deployment record](../contracts/deployments/testnet-gifts.json):

| Stage | Transaction |
| --- | --- |
| deploy | `0x90a4f45202e862e9d49d9b0e066d38007f869038be17237e4c6b03f4117ac7fe` |
| giftsDeploy | `0xf8d22d3befc14660126ae522b8a38764cda5ca6bfdb573f91ef6ab9fc963cc1c` |
| auditorFees | `0x647e4529ed1ff4f5f071156d818a24357c96a19e416f835a40e2b8799323e726` |
| record | `0x2d1f5fbbfb08a91cf684fd62948fa8aee11a15d1897b44a25ff264b0dfc908a6` |
| record | `0xdde47c70851b1b8a36eda433268d1973fa2b37a78a84ba1c9bf3ab7492dbf731` |
| closeGifts | `0x9c64ffe8f1040c6900e8427547f0e9c3a8efc3b59626c16ac0c765775369c32d` |
| enrol | `0x4341c8a10d5217d3c5a10975e3ebd25c2a91acc702eb1f658172697393e9e4a8` |
| enrol | `0x1dbdfde4fc5cfcf724159ee228892127b7ef929e31aa9e68d52c1491e5862e82` |
| enrol | `0x6c2ef37b7b60473b285b0433ef2842f37b5d6db0cc57ff67371856cf6a1288d1` |
| enrol | `0x9e7a254d0c9c39a0fa45b05aa9abb1798c1a96bc522ef7ecec97d175db52c7b9` |
| lock | `0x68edaee6206280ce61d3a14cadc1db02ecdcd980d21dd3ef76e4ad6b87d50e9f` |
| mint | `0x7214234a765ea4fe6e0b1e66e4b612d600d4597113bac1f822467bea18293fe4` |
| mint | `0x1337ff06896c509ee5135b068b09a75df5fdd83b07ce5fb7ec8fbb97e9750d2c` |
| mint | `0x6897704babcdc8b7e1a6bd1449818decd92a1997b6e3b0b4fe36f35ffa2b25f1` |
| mint | `0xb05007c1eb607dd02ea0908c9a8f4c7f9b4919e80b2ea00af014957136d45384` |
| mint | `0xcde43ac9d589499b02a7a2d0e4b54664c595cfb2291397695820045b3f7b0372` |
| approve | `0x92553d69fce2d4d69a0506b53ea8bc26eaf2fb3e597fd058b37aa70d42d89a50` |
| wrap | `0xd678e85ca60ac83d45065945ec3495a42ed8ca4a75bd24a9a62bc6da8c7a89fd` |
| setOperator | `0x35f1c70106465153ace9e7a1dceacbd939497faf55d5c06cce52e5702de7d7b1` |
| fund | `0x327f8ec0db5aa4814f077b85052e6b76149fefb6632b6e7f45748bbf8953f501` |
| confirmFunding | `0x19f65388d156a9796fe9b06bbf6cc841c61134ab17c04f6f145d94a9dd6fdab0` |
| noteDeposit | `0x5b49d007209f18bb6b1fd76325ef1b518d61b0d5c71918b35a48449bc44eb2a9` |
| process | `0x0ab1f584e8a8053dfbd334d42c059ebc6602584c1ca22ce810689be9396df0d2` |
| noteLeftover | `0x00940e3409ba0240e6092200fcb7bb999826f890a1b4fa1d0443b9e0ac313364` |
| share | `0x2f5a2ce98d55eec32b539fb9fa7a144a26c13518e3390f20cc13f68bf2c89fa8` |
| share | `0x38989c328dd0213e14d9b25137a7527970431e6b2e08495ab51f73a36d36bd25` |
| prove | `0xc4a2cbbc60d16f0d7b250fe708b92125bf036345292d46802c1b95466a9dd051` |
| confirmAnswer | `0x1167e23620f878a430052a32f61676ec9f130b55398582537318f028543765a2` |

## Limits

- The auditor can omit gifts or enter wrong amounts. Receipts reveal that only when donors check; watcher completeness stays trusted.
- The proof compares value. The agency swaps ZEC for tokens elsewhere; the auditor sets the rate.
- Count, receipts and timing are public. Shuffle batches and protect the ignored, owner-only journal.
- An opened total can reveal the last gift to someone knowing all others. With yes, it also gives a spending lower bound. Opening is the agency's choice.
- A second Gifts contract can reuse the same aid round; everyone can see that on BNB Chain.
- Many countries limit anonymous gifts. A real programme needs a cap and legal advice.

## Step 7 maintenance

The page lockfile now includes its missing native dependencies without changing any existing package version. Both Zcash child processes receive only `PATH` and `HOME`. Clean temporary install: **488 packages in 5s**; contract suite: **121 passing (5m)**. [Details and the original-install discrepancy](../tasks/AGENT_2_JOINT_PROGRAMME.md#step-7-completion)
