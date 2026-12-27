# MetaMask test

You try the website yourself with a real MetaMask. All money, families, agencies and shops are made up.

| Part | Where | What you need | Cost |
| --- | --- | --- | --- |
| [A](#part-a-on-your-own-computer) | A site and a chain that exist only on your computer | A new, empty MetaMask wallet | Nothing |
| [B](#part-b-on-bsc-testnet) | BSC testnet, with the programmes that already ran | A MetaMask that already holds the test wallets | One optional step costs a little test BNB |

## Before you start

- **Never type a private key or a recovery phrase** into the website, the terminal, a file or a chat. No step here needs one. If something asks for one, stop.
- **Use a separate Chrome profile.** In Chrome, click your picture at the top right, then **Add Chrome profile**. Install MetaMask there and create a new wallet. Do not use your everyday wallet.
- **Turn off other wallet extensions** in that profile. Two wallets get in each other's way.
- **Install once,** with Node 24, from the AEGIS folder:

```sh
npm --prefix contracts ci
npm --prefix contracts run build
npm --prefix web ci
```

## The MetaMask screens

Click the MetaMask icon in Chrome. It opens at the side of the window, and every request appears there.

| In this guide | MetaMask's title | What it means |
| --- | --- | --- |
| **Transaction** | "Transaction request", with a "Network fee" | Changes something on the chain and costs a fee |
| **Signature** | "Signature request", with "Primary type: UserDecryptRequestVerification" and "DurationDays: 1" | Lets this wallet read its own hidden numbers. Free, and sends nothing to the chain |

Both show "Request from 127.0.0.1:3000" with an orange "HTTP" label. That is normal, because the site runs on your own computer. **Cancel** refuses and **Confirm** accepts. If **Confirm** is grey, scroll down first.

**To change the account,** click the account name at the top of MetaMask and choose another one.

**To change the network,** use the bar at the bottom of MetaMask that says "127.0.0.1:3000". Click the small network icon in it.

If that bar says "Not connected", the site does not know this account yet, and it keeps showing the previous one. Click **Connect** in the bar.

## Part A: on your own computer

### 1. Make four accounts

1. In MetaMask, click the account name at the top.
2. Click **Add account** three times. You now have four accounts.
3. Next to each account, click the three dots, then **Rename**. Name them `Registrar`, `Agency`, `Family` and `Shop`, and click **Save** each time.

### 2. Start the local site

1. Open a terminal in the AEGIS folder and run:

```sh
cd web
node scripts/metamask-local.mjs
```

2. It asks for four addresses, one after the other. In MetaMask's account list, click the copy icon next to the right account, paste the address into the terminal and press Enter. Each address starts with `0x`.
3. Wait up to a minute, until the terminal says "Ready". Keep this terminal open.

### 3. Add the local network to MetaMask

1. Click the menu (three lines) at the top right, then **Networks**, then **Add a custom network**.
2. Fill in the form, then click **Save**:

| Field | Value |
| --- | --- |
| Network name | `AEGIS local` |
| Default RPC URL | Click it, choose **Add RPC URL**, type `http://127.0.0.1:8545` and click **Add URL** |
| Chain ID | `31337` |
| Currency symbol | `TEST` |

MetaMask suggests "GoChain Testnet" and warns about the symbol. Ignore both, because this network is only on your computer. It then says "“AEGIS local” was successfully added!"

### 4. Connect, and see the wrong network

1. In MetaMask, choose the **Registrar** account.
2. Open `http://127.0.0.1:3000/#registrar`. The home page shows its top bar only after the animation, so this link saves you the scroll.
3. Click **Connect wallet**. MetaMask says "Connect this website with MetaMask".
4. Click the account in that request, tick all four accounts, click **Save**, then **Connect**.
5. **Wrong network.** MetaMask starts on Ethereum, so the page says "Switch your wallet to the programme network to continue."
6. Click **Switch network** on the page and approve it in MetaMask, or change the network to **AEGIS local** yourself. The page now shows the form and "11 enrolled wallets". Those 11 families are made up, so that a refund is possible later.

Leave the programme on **Main programme**. "Small programme" is empty in this test.

### 5. Register a family

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 5.1 | Registrar | Paste the address of your **Family** account. Household size `1`. Amber Commons **Yes**, Birch Relief **Yes**, Cedar Table **No**. Click **Enrol wallet**. In MetaMask, click **Cancel** | Transaction | "You declined the wallet request. You can try again." Your answers are still there |
| 5.2 | Registrar | Click **Enrol wallet** again, then **Confirm** | Transaction | "Family enrolled." and "12 enrolled wallets" |
| 5.3 | Registrar | Fill in the same family again and click **Enrol wallet** | Nothing | "This wallet is already enrolled." |
| 5.4 | Registrar | Click **Lock roster**, then **Confirm lock**, then **Confirm** | Transaction | "The roster is locked. No more wallets can be added." |

The terminal then says "The other agency, Amber Commons, has now paid its deposit." Wait for that line.

### 6. Fund as an agency

Your agency is Birch Relief.

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 6.1 | Agency | Change the account while you are still on the Registrar page. This is the **wrong wallet** | Nothing | "This wallet cannot enrol families." |
| 6.2 | Agency | Click **Agency** at the top, then **Reveal covered people** and **Confirm** | Signature | `30` |
| 6.3 | Agency | Type `12500` as the offer | Nothing | "Your offer is above the programme limit." and more. After you tick **Use the capped rate**: "Required deposit · UAH 369,000" |
| 6.4 | Agency | Click **Submit encrypted offer**, then **Confirm** twice | Two transactions, one after the other. The first lets the programme collect the deposit | "Offer submitted. Waiting for the funding proof." |
| 6.5 | Agency | Click **Confirm funding**, then **Confirm** | Transaction | "Funding confirmed." |

### 7. Pay the families

The website has no button for paying. A helper program does it, so you type a command.

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 7.1 | None | In the terminal, type `pay` and press Enter. Wait for "Done." | Nothing | Within 10 seconds, on the Agency page: "Payments processed. Waiting for settlement." |
| 7.2 | Family | Click **Family** at the top, then **View my payments**. In MetaMask, click **Cancel** | Signature | "You declined the wallet request. You can try again." |
| 7.3 | Family | Click **View my payments** again, then **Confirm** | Signature | Received earlier UAH 10,800. Received now UAH 1,500. Total received UAH 12,300. Your family limit UAH 12,300 |
| 7.4 | Shop | **Change the account in the middle,** while the amounts are on the screen | Nothing | The amounts disappear at once: "This wallet is not enrolled in the selected programme." |

Amber Commons paid UAH 10,800 first. Your agency filled only the gap of UAH 1,500.

### 8. Close, and open a refund

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 8.1 | None | In the terminal, type `close` and press Enter. Wait for "Done." This moves the local clock forward | Nothing | Within 10 seconds, on the Agency page: round status "Settled" |
| 8.2 | Agency | Click **Agency** at the top, then **Reveal my refund** and **Confirm** | Signature | UAH 162,000 |

The refund is what Birch Relief saved, because Amber Commons had already helped some of the same families.

### 9. Publish an agency report

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 9.1 | Agency | Next to **Programme**, choose **Joint programme, 14 people**. Click **Open my report in private**, then **Confirm** | Signature | "Spent UAH 246,000 and helped 34 people" and "Only your agency can see this now." |
| 9.2 | Agency | Click **Publish my report** | Nothing | "Everyone will see what you spent and how many people you helped. No family is shown. You cannot take it back." |
| 9.3 | Agency | Click **Yes, publish it**. In MetaMask, click **Cancel** | Transaction | "You declined the wallet request. You can try again." Nothing is published |
| 9.4 | Agency | Click **Yes, publish it** again, then **Confirm** | Transaction | "Your report is public now." and "This report is public." |
| 9.5 | Any | Click **Activity** at the top, scroll down and click **Check with Zama** | Nothing | Birch Relief now shows the same two numbers. Below: "Checked. Zama’s answers match the saved file." |

On your computer, a stand-in answers instead of Zama.

### 10. Open the till as a shop

Your shop is Green Grocer. A made-up family already paid it UAH 250.

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 10.1 | Agency | Open `http://127.0.0.1:3000/shop` and click **Connect the shop’s wallet**. This is the **wrong wallet** | Nothing | "This wallet is not one of the shops. Connect the shop’s own wallet." |
| 10.2 | Shop | Change the account and click **Connect the shop’s wallet** | Nothing | "Green Grocer (demo)" |
| 10.3 | Shop | Type `1`, click **Check this payment**, then **Confirm** | Signature | "Payment 1: UAH 250 for your shop." |
| 10.4 | Shop | Type `2`, click **Check this payment**, then **Confirm** | Signature | "This payment was not for your shop." |
| 10.5 | Shop | Type `3` and click **Check this payment** | Nothing | "There is no payment with this number yet." |
| 10.6 | Shop | Click **Show my payments**. In MetaMask, click **Cancel** | Signature | "The request could not be completed. Try again." |
| 10.7 | Shop | Click **Show my payments** again, then **Confirm** | Signature | "Waiting for the next pay-out: UAH 250" and a list with payment 1 |
| 10.8 | Family | **Change the account in the middle** | Nothing | The amounts disappear, and the page asks for the shop's wallet again |
| 10.9 | Family | Change the network to **Ethereum** and click **Connect the shop’s wallet**. This is the **wrong network** | Nothing | "Switch your wallet to the shops’ network and try again." |

### 11. Stop

Press Ctrl+C in the terminal. The local chain and everything on it are gone.

### Start again

A new start makes a new chain, but MetaMask still remembers the old one. Transactions then fail or wait forever, so clear that memory first.

1. Start the site again as in step 2, with the same four addresses. Reload the page.
2. Choose the **Registrar** account and the **AEGIS local** network.
3. In MetaMask, open the menu, then **Settings**, **Developer tools** and **Delete activity and nonce data**. Click **Delete**.
4. Do the same with the **Agency** account.

### If something goes wrong

| You see | Do this |
| --- | --- |
| "Another program already uses port 3000" or "port 8545" | Close the other terminal that runs a site or a chain. Then try again |
| "The browser tests are running" | Wait until they end |
| "One of these addresses is a public development wallet" | Use a new account made with **Add account** |
| "Switch your wallet to the programme network to continue." | Change the network to **AEGIS local** in the bar at the bottom of MetaMask |
| "The request could not be completed. Check the current status and try again." after a new start | Follow [Start again](#start-again) |
| The page still shows the previous account | Look for "Not connected" at the bottom of MetaMask and click **Connect** |
| "Your agency has not confirmed its funding yet" in the terminal | Finish step 6.5 first |

## Part B: on BSC testnet

The programmes on BSC testnet are closed. You can still open refunds, reports and family records. Enrolling, offering and paying the families no longer work.

### 1. Check your accounts

You need a MetaMask that already holds the test wallets. This guide does not explain how to add them, because that needs a secret. Compare the public addresses:

| Role | Address |
| --- | --- |
| Agency 1, Amber Commons | `0x8b346b8a82895e1C288702B844AEbE0f537D924E` |
| Agency 2, Birch Relief | `0x5aB263077E307BBe1ebCaa3B5253e7246461b591` |
| Agency 3, Cedar Table | `0xE4834f6C59CBd0B0eda7ef2C1754d7FEF2C886EB` |
| Registrar of the main and small programmes | `0x99D4C7b163806CAB7493ddF7cd686C536cced4CC` |

The three agencies are the same in all programmes. If you have none of these accounts, do only the steps for "Any other".

### 2. Start the site for BSC testnet

Stop Part A first. In the AEGIS folder, run:

```sh
cd web
npm run build
npx next start --hostname 127.0.0.1 --port 3000
```

Open `http://127.0.0.1:3000`. If it was open during Part A, reload it.

### 3. Add BSC testnet to MetaMask

Add a custom network as in Part A, with these values:

| Field | Value |
| --- | --- |
| Network name | `BSC testnet` |
| Default RPC URL | `https://bsc-testnet.bnbchain.org` |
| Chain ID | `97` |
| Currency symbol | `tBNB` |

**Do not choose "BNB Chain".** That is the real network, with real money.

### 4. The free steps

These steps send no transaction and cost nothing. Opening an amount can take up to 90 seconds.

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 4.1 | Any | Connect as in Part A, step 4, and tick the test accounts. Stay on the **wrong network** and click **Agency** at the top | "Connect this website with MetaMask" | "Switch your wallet to the programme network to continue." |
| 4.2 | Any other | Change the network to **BSC testnet**. This is the **wrong wallet** | Nothing | "This wallet is not an agency in the selected programme." On the Registrar page: "This wallet cannot enrol families." |
| 4.3 | Agency 1 | Agency page, **Main programme**. Click **Reveal my refund**, then **Cancel** | Signature | "You declined the wallet request. You can try again." |
| 4.4 | Agency 1 | Click **Reveal my refund** again, then **Confirm** | Signature | "No refund released. Either everything was spent or the amount is held for privacy. The auditor can confirm." |
| 4.5 | Agency 2 or 3 | The same, in the **Main programme** | Signature | An amount in UAH |
| 4.6 | Agency 1 | **Change the account in the middle,** while the amount of 4.5 is on the screen | Nothing | The amount disappears at once |
| 4.7 | Agency 1 | Choose **Joint programme, 14 people**. Click **Open my report in private**, then **Confirm** | Signature | "Spent UAH 107,700 and helped 18 people" and "This report is public." |
| 4.8 | Agency 2 or 3 | The same | Signature | Two numbers, or "Held back for privacy". Then "Only your agency can see this now." |
| 4.9 | Registrar | Registrar page, **Main programme** | Nothing | "The roster is locked. No more wallets can be added." |
| 4.10 | A family's wallet, if you have one | Family page. Click **View my payments**, then **Confirm** | Signature | The family's own payments and limit |
| 4.11 | Agency 1 | Open `http://127.0.0.1:3000/shop` and click **Connect the shop’s wallet**. This is the **wrong wallet** | Nothing | "This wallet is not one of the shops. Connect the shop’s own wallet." |
| 4.12 | A shop's wallet, if you have one | Change the account and click **Connect the shop’s wallet**. Type `1`, click **Check this payment**, then **Confirm** | Signature | The amount of payment 1, or "This payment was not for your shop." |

If Zama's test network is busy, step 4.12 can say "Zama is still working on the newest amounts. The payments are safe. Try again in a few minutes." That is not a fault. Wait and try again.

You cannot pay a shop with MetaMask. A family pays on its own page, `/family`, with its card.

This file does not name the private amounts of 4.5 and 4.8. `npm run verify-live` in `contracts/` compares the refunds with the plan.

### 5. The one step that sends a transaction

> **This sends a transaction and cannot be undone.** Everyone can then read this agency's report, for good. Skip it if you want the demo to keep showing "Not opened by the agency".

| Step | Wallet | Do this | MetaMask shows | The page says |
| --- | --- | --- | --- | --- |
| 5.1 | Agency 2 or 3 | After step 4.8, click **Publish my report** | Nothing | "Everyone will see what you spent and how many people you helped. No family is shown. You cannot take it back." |
| 5.2 | Agency 2 or 3 | Click **Yes, publish it**. In MetaMask, click **Cancel** | Transaction | "You declined the wallet request. You can try again." Nothing is sent and nothing is paid |
| 5.3 | Agency 2 or 3 | **Sends a transaction:** click **Yes, publish it** again, then **Confirm** | Transaction on "BSC testnet" | "Your report is public now." |
| 5.4 | Any | On the Activity page, click **Check with Zama** | Nothing | The agency's report, or "Held back for privacy" |

| Cost of step 5.3 | Test BNB |
| --- | ---: |
| Needed in the wallet, because the site sets a gas limit of 500,000. MetaMask may show about this much | About 0.00005 |
| Really paid, as for Agency 1's report: 116,200 gas at 0.1 gwei | About 0.000012 |

On 24 December 2026, Agency 2 and Agency 3 each held about 0.0025 test BNB, which is enough. Test BNB has no value.

Press Ctrl+C in the terminal when you are done.

## What was tried before you

24 December 2026, with MetaMask 13.61.1 in a separate, invisible test browser and a new throwaway wallet.

| Part | Tried | Not tried |
| --- | --- | --- |
| A | Every step from 4 to 11 with real MetaMask, except 5.3 and the end of 6.3, which ran with a simulated wallet. Also "Start again" | A normal, visible Chrome window. The copy icon in MetaMask. MetaMask in a small pop-up window instead of at the side |
| B | Step 4.1 on the Family page, and step 4.2. The shop page opens and finds the shops. Step 4.10 with the public demo family, which opened in about 5 seconds | Every step with an agency's, the registrar's or a shop's wallet, and the transaction in step 5. Their texts come from the page's code and from Part A |

MetaMask changes its screens often. If a button has another name, look for the same meaning.
