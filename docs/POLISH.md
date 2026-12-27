# Polish rules

For everyone who changes the look of the website: Yash, an agent, or a designer. The technical work is finished. The tag `before-polish` in git is the last version before the polish.

## Free to change

Layout, colours, type, spacing, pictures and motion on every page. The whole home page, `web/app/home.tsx`, can be replaced.

## Must stay the same

1. **`/family` and `/gifts/check` load nothing from outside.** No outside font, script, picture, video, map or analytics. Keep fonts and pictures in this project. The 3D story stays on the home page.
2. **There is no way to continue without Nym** on those two pages.
3. **Every family sees the same words and the same steps**, whether an agency covers it or not. A different picture or colour could give it away.
4. **These files keep their logic:** everything in `web/app/family/` except the text and layout in `family-page.tsx`, `pay-shop.tsx` and `connection.tsx`. Also `family.ts`, `chain.ts`, `activity.ts`, `joint.ts`, `shops.ts`, `shopcode.ts`, `config.ts`, `gifts/receipt.ts`, `gifts/round.ts` and `web/next.config.ts`.
5. **An amount that is not known is never shown as zero.** Money buttons stay closed until the wallet amount is open.
6. **Private amounts disappear** when the visitor changes the wallet, the programme or the page.
7. **What the visitor types** in "Pay a shop" never becomes part of the page's HTML.
8. **Contracts and `contracts/` are not part of the polish.**
9. **Honest words:** one short line in the footer of every page says "Test money and made-up families on BSC testnet." It is not needed anywhere else. Agency and shop names keep "(demo)" where they have it now. Use only the claims in [PRODUCT.md](PRODUCT.md). Never say that agencies saved real money.
10. **Readable by everyone:** buttons stay real buttons, forms keep their labels, and keyboard use works. Visitors who ask for less motion, and phones, get a lighter version.

## Worth fixing during the polish

Yash's MetaMask test on 25 December 2026 passed, and these came up. All five are done:

- [x] A **Switch network** button beside "Switch your wallet to the programme network to continue."
- [x] A hint when the site still shows an old account: "Is another account selected in MetaMask? Click Connect at the bottom of MetaMask."
- [x] The Activity page has 230 card rows for the large programme. Show a few, with a button for the rest.
- [x] Private gifts and the shop's till are linked only from the Activity page. Put them where a judge finds them.
- [x] "This takes one to three minutes" on the payment page. Three visits on 25 December prepared a payment in 17 to 24 seconds.

## After each larger change

```sh
sh design/check-backend.sh
```

It compares the protected files, runs every test and builds the site.

- All tests must pass. If you change words on purpose, change the same words in the test. Never remove a check.
- Before publishing, start the built site with `npx next start` and run `node scripts/nym-report.mjs --probe`. It checks that the private pages still have no way around Nym.
