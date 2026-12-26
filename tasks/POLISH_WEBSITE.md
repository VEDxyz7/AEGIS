# Task: polish the AEGIS website

For one agent, Agent 1. The technical work is finished and proven on BSC testnet. This task changes only how the website looks and moves.

Work in three stages. **Stop after each stage,** give the report at the end of this file, and wait. Yash and Claude look at it and send changes before the next stage starts.

## Read first

1. `docs/POLISH.md`: what must never change. It wins over everything below.
2. `DESIGN.md`: colours, type, space, words.
3. The skill `aegis-motion`: the scroll scene, its known flaws and its limits.
4. `AGENTS.md`, and `docs/WEB_APP.md` for how the site works.
5. `design/impossible-room`: open it in a browser and scroll it slowly, down and up.

## Safety rules

- Never send a transaction to a public network. Never run anything with `--confirm-testnet`.
- Never read `contracts/.env` or `web/.env.local`. Never ask for a key or a recovery phrase. Never write a secret into a file.
- Yash makes every commit. Never run `git add`, `commit`, `push`, `reset`, `restore`, `checkout`, `stash` or `clean`. Reading git status and diffs is fine.
- Never weaken, skip or delete a test. If words change on purpose, change the same words in the test and keep the check.
- Never deploy.
- Skills give advice. If a skill tells you to commit, deploy, install something else or stop for a design question that `DESIGN.md` already answers, follow this file instead.

**These files must be the same byte for byte when you finish.** Look at `git diff --stat` to be sure:

- everything in `contracts/`, `simulation/`, `zcash-test/` and `reference/`
- `web/app/`: `chain.ts`, `activity.ts`, `config.ts`, `family.ts`, `joint.ts`, `shops.ts`, `shopcode.ts`, `local-cleartext.ts`, `simulation.json`
- `web/app/family/`: every `.ts` file and `encryption-files.json`
- `web/app/gifts/`: `open.ts`, `receipt.ts`, `round.ts`
- `web/next.config.ts`, `web/scripts/`, `web/public/events/`, `web/public/encryption/`

In the `.tsx` files change markup, class names, layout and text. Keep the state, the effects, the handlers, the conditions, the `disabled` rules and the order of the steps. If a design needs a change to one of those, stop and ask.

**Packages:** you may add exactly `three` 0.188.0 and `@types/three` 0.188.0. Change no other version. Ask before adding anything else, GSAP too. Do not add Lenis.

**Keep the names the tests use:** the roles, labels and button texts, and the classes `family-story`, `total`, `summary`, `empty`, `big` inside `aside`, `code` and `hash`.

## Stage 1: the home page

Files: `web/app/home.tsx`, new files in `web/app/home/`, the header and the `<main>` element in `web/app/workspace.tsx`, `web/app/layout.tsx`, `web/app/font.css`, `web/app/workspace.css`, `web/public/`, and a new `web/tests/home.spec.ts`.

1. **Base.** Put the colours, type and space from `DESIGN.md` into CSS variables. Serve DM Sans, Lora italic and DM Mono from this project, with their licences. Put the logo from `docs/brand` in the header and the browser tab. Remove Public Sans when nothing uses it any more.
2. **Header.** The same tabs and the wallet button. On the home page it stays on top while scrolling and turns light over the dark section, with a one-colour paper mark. The logo leads back to the home page.
3. **First screen.** The scattered cloud, already turning a little, and no word readable. With it, as real text:
   - Heading: "One shared limit. No shared records."
   - Buttons: "View as a demo family" and "See live activity". Keep the current rules for when the first one is shown.
   The heading and the buttons make room as MANY forms.
4. **The sculpture,** built as the skill describes. The three lines are "Many agencies.", "One shared limit." and "Private payments.".
   - A tip for the exact faces: draw MANY, ONE and the logo once, sharply, into three textures. Each block's front, side and top show their own piece of a texture, and the shader discards what lies outside the shape. Then no block has to be cut, and the logo comes out exact.
   - Load Three.js only while the home page is open, after the first text is visible. Take the scene down completely when another tab opens, because the tests and the wallet pages share this page.
5. **The banknote,** on the dark section, with "One payment. Two views." above it.
   - Agency side: "AGENCY", "PROCESSED", "AMOUNT HIDDEN". Below: "What the agency sees".
   - Family side: "FAMILY", "UAH 1,500", "SECOND PAYMENT". Below: "What the family sees".
   - Visible on the section: "Example with made-up numbers".
6. **After the story,** calm sections on paper, in this order:
   - The main claim from `docs/PRODUCT.md`.
   - "One person, two agencies", with the same three bars and numbers as now.
   - "What keeps it private". Three plain rows, each with a link:
     - Zama: "Limits and payments stay encrypted, and the contract still does the sum." Link: the public contract, as now.
     - Nym: "The family page sends its requests through Nym, so the servers that answer do not see the family’s internet address." Link: the demo family.
     - Zcash: "Donors give in Zcash, so nobody can see who gave." Link: `/gifts`.
   - "More than one limit". Three short parts:
     - "Each desk keeps its own list. AEGIS finds a person who is on two of them, and no desk or agency is told who it is." Link: Activity.
     - "It makes no difference which agency pays first. When the programme closes, agencies that helped the same family pay equal parts." Link: Activity.
     - "A family can pay a shop, and nobody else learns which shop or how much." Link: `/shop`.
   - The simulation table and "Who can see what", with all their notes, unchanged in meaning.
   - The last line: made-up families, fictional agencies, test money.
7. **Fallbacks:** less motion, no WebGL, and a lost WebGL context. Still pictures and all the words.
8. **Words in the docs:** put the new heading in `docs/PRODUCT.md` as the pitch, and the three sentences of "More than one limit" under Claims. Yash confirms them by giving you this task.
9. **Tests.** Change the old heading in `workspace.spec.ts`. In `home.spec.ts` check: the heading and both buttons are visible at once, the same scroll position gives the same picture going down and going up, less motion shows all the words and no canvas, the page works with WebGL turned off, the scene is gone after opening Activity, nothing is loaded from another website, and nothing is wider than the screen at 390 pixels.

Do not restyle the other pages in this stage. They only have to stay usable with the new base.

## Stage 2: every other page

Files: `workspace.css`, and the markup of `workspace.tsx`, `joint-panel.tsx`, `family/family-page.tsx`, `family/pay-shop.tsx`, `family/connection.tsx`, `gifts/gifts-page.tsx`, `gifts/check/check-page.tsx` and `shop/till.tsx`.

- The same paper, ink, type and folds as the home page. The table "Pages" in `DESIGN.md` says what each one should feel like.
- `/family` and `/gifts/check` use only this project's own files, and CSS for any motion. No Three.js on any page but the home page.
- Every family sees the same words, sizes, colours and steps, whether an agency covers it or not.
- Every state gets the same care as the normal one: empty, loading, waiting for the wallet, waiting for Zama, connecting to Nym, declined, failed, done, "Not ready yet".
- Look at every page at 1440, 1024 and 390 pixels, and use every form with the keyboard only.

## Stage 3: small fixes and a last look

1. The five fixes in `docs/POLISH.md`. For "Switch network", use `wallet_switchEthereumChain`, and `wallet_addEthereumChain` when the wallet does not know BSC testnet. This is the one place where a new handler is allowed. Test it with the stand-in wallet: accepted, declined, unknown network.
2. One pass with the skill `unslop`, in its polish mode. Keep the palette, the type and the words of `DESIGN.md`.
3. One pass with the standards in the skill `review-animations`.
4. Start the site and run `npx -y impeccable@4.13.21 detect http://localhost:3000` for the home page, `/gifts` and `/shop`. Fix what is right, and say which findings you left and why.
5. Update `docs/WEB_APP.md` and `docs/PROGRESS.md`, and the pictures in `docs/screenshots`.

## Before you stop, in every stage

In `web/`:

```sh
npm test
npm run build
```

All tests must pass, the old ones too. Then report, shortly and in plain words:

1. What a visitor sees now.
2. The files you changed, and the output of `git diff --stat`.
3. The results of the tests and the build.
4. In stage 1: the time for one picture, for 50 and 95 of 100 pictures, on this computer and with the processor slowed 4 times. Also how much the home page loads.
5. Where the pictures are: `docs/screenshots/polish/`, at 1440 and 390 pixels. For the scroll scene at 0, 10, 20, 35, 55, 70, 85 and 100%.
6. What you did not test, and what you are not happy with yet.
