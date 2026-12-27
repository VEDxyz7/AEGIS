# Audit of version 1

27 December 2026, before the first change of version 2. 188 pictures: Home at 16 scroll positions and every other page in 65 states, at 1440 and 390 px and mostly also at 1024 px. They are in [before](before), named page, state and width. "Yash" marks what Yash found first.

How serious: **A** a judge notices it at once, **B** weakens the page, **C** a detail.

## Every page

| # | Where | What is wrong | | What I will do |
| --- | --- | --- | --- | --- |
| 1 | All | Buttons are bold 700 with a 4 px dark bottom edge, so they look heavy and swollen (Yash) | A | Flat, 44 px, weight 560, no edge. All eight states |
| 2 | All | DM Sans 700 in headings, table heads, labels and links: four kinds of bold on one screen (Yash) | A | Hanken Grotesk at 400, 500, 560, 600. One type table as variables |
| 3 | All | Logo in four versions: coloured, flat cream, white on a blue disc, and other tones in the sculpture (Yash) | A | One file, one component |
| 4 | All | No footer. Pages stop in the middle of the screen | A | One footer with all pages, contract, source code and the honest line |
| 5 | Activity, Registrar, Agency, Family | Each page starts with a programme list, a chain label and two lines of small print. The title starts 180 px down at 1440 and 330 px down at 390 | A | One slim bar. The small print goes to the footer and next to the times it is about |
| 6 | All tools | Every page has the same picture: small print, title, grey sentence, three facts under a thick line | A | One object for each page |
| 7 | All | Text sizes 14, 16, 17, 18, 20 and 21 px stand side by side with no clear step | B | 14, 17, 20, 24, then display sizes |
| 8 | Registrar, Shop | "Confirm lock" touches "Back", and an error touches the buttons above it | B | One gap rule for groups of controls |
| 9 | All | A closed button turns sand and grey and does not say why | B | A sentence beside every closed button |
| 10 | All tools | A failed or declined request pushes the title down by 60 px | B | Messages get their own line above the content |
| 11 | /family, /gifts, /shop | The header has only "Back to the main site". The visitor cannot reach the other pages | B | The same header with all pages |
| 12 | Family | "UAH" and its number break apart: "UAH / 10,800" at 390 | B | Never break an amount |

## Home

| # | Where | What is wrong | | What I will do |
| --- | --- | --- | --- | --- |
| 13 | First screen | Header, two buttons and small print compete with the cloud (Yash) | A | Cloud, heading, a sign to scroll |
| 14 | Story | 74 of 262 steps of 24 px change less than 0.5% of the picture. The lowest is 0.000%, at 624 to 744 px: MANY stands still for 120 px and more. The same at ONE, at the logo and at both ends of the banknote (Yash) | A | One smooth curve without a flat part |
| 15 | Story | Nothing moves while nobody scrolls (Yash) | A | Drift, sway, light |
| 16 | Story | The view turns one way and then back again after ONE. It feels like a mistake | B | Keep turning in one direction to the end |
| 17 | Story | The header covers the logo while it leaves (Yash) | A | No header in the story |
| 18 | Claim | A 20 px title beside a 38 px paragraph, 40% of the band empty (Yash) | A | The claim across the full width, with a picture of what is exposed |
| 19 | One person | Bars that could belong to any dashboard (Yash) | A | Three stacks that build with the scroll |
| 20 | Private | A table with three lines (Yash) | A | Three scenes |
| 21 | More than one limit | Half of the band is empty (Yash) | A | Three rules at work |
| 22 | At scale | The zeros of AEGIS and the 1,072,260 of "No check" have the same size, so the result is invisible | A | A chart with the spread of all runs |
| 23 | Who can see what | 15 cells of text to read (Yash) | A | The same payment as five people see it |
| 24 | Whole page | Seven sections in a row on the same cream, nearly all starting with a title at the left | A | Paper, sand, ink and blue, never the same layout twice |
| 25 | End | The page ends with a sentence of small print. Nobody is asked to try anything | A | "Try it" with four doors |
| 26 | 390 px | The table at scale breaks "UAH / 1,072,260" and "UAH / 156,510" | B | Chart first, table with room |

## Activity

| # | Where | What is wrong | | What I will do |
| --- | --- | --- | --- | --- |
| 27 | 1440 | 24 identical small squares are the only picture. It does not show the point: everybody gets the same step | A | The whole ledger as one band: a column for each family, a line for each round |
| 28 | 390 | "Settled · / 50/50" breaks into two and three lines, and the round names have different heights | B | The state on its own line, never broken |
| 29 | All | The eighth row loses its line, because the list is cut at a fixed height. At 390 it shows seven rows | C | Cut by rows, not by pixels |
| 30 | Joint | Two list entries have the same React key, which gives an error in the console | B | A key that is unique |
| 31 | Joint | 17,607 comparisons on hidden data, one of the best numbers of the project, is set at 24 px between two others | A | Its own picture |
| 32 | Joint | The reports are a bullet list | B | Three sheets: open, sealed, held back |
| 33 | Small | An empty programme shows a legend for squares that are not there | B | An empty ledger that says what will come |
| 34 | Loading | "Loading programme activity…" stands above the title, then everything jumps down | B | The ledger's outline in its final size |

## Registrar, Agency, Family

| # | Where | What is wrong | | What I will do |
| --- | --- | --- | --- | --- |
| 35 | All without a wallet | Text on the left, 60% of the screen empty, and no button in the content (Yash) | A | Split screen with public facts and a connect button |
| 36 | Registrar, joint | Two sentences on an empty page | A | Three desks, one sealed list |
| 37 | All with a wrong wallet | One line, no next step | A | Say what to do, and keep the public facts |
| 38 | Registrar, form | The number of enrolled wallets grows, but nothing shows it | B | Each family lands as a sealed sheet |
| 39 | Agency, offer | The limit, the offer and the number of people stand in three places. Nobody sees the offer against the limit | A | The offer as a stack under the limit |
| 40 | Agency, above | An offer above the limit looks the same as one below it | B | The part above the limit turns orange |
| 41 | Agency | The round's state is one word. The stops are not visible | B | A line with clear stops |
| 42 | Agency, joint | "My report" touches the button above it | B | Gap rule, see 8 |
| 43 | Family, opened | "Your family limit" comes after the total, so the reader adds up in the wrong order. A test fixes the order | B | The stack shows the order at one glance |
| 44 | Family | After changing the account in MetaMask the page can show the old one, with no hint (POLISH) | B | The hint from POLISH |

## /family

| # | Where | What is wrong | | What I will do |
| --- | --- | --- | --- | --- |
| 45 | Connecting, opening | Five lines, then 500 px of nothing, for up to a minute (Yash) | A | The route, drawn while it is built, and what happens now |
| 46 | Failed, refused | One red line on an empty page | A | The same picture with the broken part, and one clear next step |
| 47 | PIN | A 240 px field under a 68 px title, and the button is closed without a reason | B | A card to unlock, one thing at a time |
| 48 | Record | Six blocks of the same weight: status, notice, sentence, list, cash, shop | A | The stack first, then the money, then two clear actions |
| 49 | Pay a shop | "One to three minutes". Three measured visits took 17 to 24 seconds (POLISH) | B | The measured time |
| 50 | Paid | The number for the shop is one bold digit in a line of 17 px text | A | A slip with the number, readable from a counter |
| 51 | Cash code | The code and 66 characters of hash compete | B | The code large, the hash small and easy to copy |

## /gifts, /gifts/check, /shop

| # | Where | What is wrong | | What I will do |
| --- | --- | --- | --- | --- |
| 52 | /gifts | "Donors give in Zcash, so nobody can see who gave" is only a sentence | A | Slips without a sender that add up to one public total |
| 53 | /gifts | "Families were paid at least the value of these gifts: Yes." The answer is the last word of an italic line | B | The answer as the largest thing in its part |
| 54 | /gifts, none and failed | The page looks the same with and without a round | B | An empty total that says so |
| 55 | /gifts/check | Label, field, help, button, second button and its sentence have three different gaps and no common shape | B | One slip. The answer is printed on it |
| 56 | /gifts/check | An explanation runs on beside the second button and breaks under it at 390 px | B | Under the button |
| 57 | /shop | Three buttons and an empty page | A | A till: a display and the keys |
| 58 | /shop | The answer stands between the form and a list. Not readable from one metre at 390 px | A | The answer fills the display |
| 59 | /shop, 390 px | "UAH / 250" breaks in the table | C | See 12 |
| 60 | /shop | The error touches the buttons | B | See 8 |

## What came of it

Version 2, same day. The pictures are in [after](after), with the same names as before. All 60 findings are done, except these three.

| Open | Why |
| --- | --- |
| 43 | The order of the four amounts on the Family tab stays, because a test fixes it. The stack beside it now shows the right order. |
| 31, in part | The picture beside the comparisons shows how the comparison works. It does not draw all 17,607 of them. |
| 34, in part | The ledger has its outline while it loads. The four numbers and the list still appear below it afterwards. |

Found while building, and fixed:

| # | Where | What was wrong |
| --- | --- | --- |
| 61 | All pages | The root font size was 17 px instead of 16, so every size was 6% larger than the type table. A new test found it |
| 62 | Story | After removing the flat parts, the blocks still moved at only 14% of the average speed during the words. Now the slowest part has 44% on a laptop and 40% on a phone |
| 63 | Story | On the way to the logo the blocks fell into a small clump |
| 64 | Story | The small caption jumped by one pixel, because the sections had no whole height |
| 65 | Home | The orange tower ran into the heading. Now the heading stands over the two lower stacks |
| 66 | Activity | Two parts of the page used the programme's address as the same React key. That was finding 30, and not the settlement list |
| 67 | Activity and three other pages | The footer had a list with the name "Programme", the same as the programme selector |
| 68 | All | A listener could still run for a moment after Home was closed |
| 69 | All | The keyboard had to wait for the sliding header |
| 70 | Family, Agency | The sheets needed 860 ms to land. Now 660 |
| 71 | All | Closed second buttons were filled on sand, and a read-only field looked like an open one |
| 72 | Registrar, small programme | "0 families, all sealed" |
| 73 | /gifts, 390 px | One slip was visible, cut on both sides |
| 74 | Registrar, Agency | An error or a locked list left no next step |

First look at everything as a competitor: 10 weak spots, all fixed. Second look: only small things.

# Round 3: finishing the approved design

27 December 2026, after the outside review. The pictures are in `before/v3` and `after/v3`, which git does not save.

## The faults from the review

| # | Fault | What it was, and what it is now |
| --- | --- | --- |
| 75 | 1. Pages move while they load | The page knew its numbers only after two network answers. Now the server reads the saved files and sends every table in its final size. Activity: 0.30 and 0.44 before, 0.000 and 0.001 now. Every page is at 0.003 or less, also with a slow connection and a late font |
| 76 | 2. Home flashes first | The browser learned the view only after React had started. Now a small script picks the view before the first picture, and the server's page already holds it |
| 77 | 3. The heading runs through the blocks | It scrolled up with the page. Now it stays low, sinks a little and is gone after a tenth of a screen. At rest the cloud ends above it on every screen size |
| 78 | 4. The logo leaves too early | It was whole for 0.32 of a screen on a laptop and 0.46 on a phone. Now 0.79 and 0.92. The slowest part of the story moves at 39% of the average speed, 43% on a phone |
| 79 | 5. Doors unreadable on hover | The ground changed at once and the title faded. The ground now stays light. All outline buttons had the same fault and now change at once |
| 80 | 6. One picture in "Try it" | Each door has its drawing, with and without the demo family |
| 81 | 7. Registrar and Agency | A locked list and finished rounds are said first. The main button leads to Activity |
| 82 | 8. Refused card | Its own picture, a card cut in two. No route, because nothing was connected |
| 83 | 9. Wrong address | A page in our design |
| 84 | 10. Small text in drawings | The smallest was 5.6 px. Now at least 12 px on a phone and 13 px on a laptop, with a test |
| 85 | 11. Phone table | Each rule is a short list with the name beside every number |
| 86 | 12. Settlement activity | It stands beside the facts of the programme, always open, with the buttons below |
| 87 | 13. Header | It stays in sight on every page. On a phone the row with the pages stays |
| 88 | 14. Shared link | A picture of 1200 × 630, an icon for iPhones, and a title and description for every page |
| 89 | 15. Slow computers | The sharpness goes down in steps and never up. Without a graphics card the middle time of a picture falls from 83 to 17 ms |
| 90 | 16. UAH | Explained once on Home, with quiet dollars. [Rate](../../DATA.md#dollars-on-the-home-page) |

## What nobody had named

| # | Where | What was wrong, and is fixed |
| --- | --- | --- |
| 91 | Home | It grew by several screens when the story started. A click on "View as a demo family" in that moment missed |
| 92 | Activity and all tools | A click on a link in the moment when React takes over was lost, because the page was built again under the mouse |
| 93 | Activity and all tools | A click on a button before React had started was lost. It is now done once, as soon as the page can |
| 94 | Shop till | "UAH 12,300" ran 31 px over the edge of the display, and longer amounts much further |
| 95 | Home | "One payment. Two views." stood about 40 px beside the middle |
| 96 | All tools | Messages stood at the top. They pushed the page down, and on a phone nobody saw them beside the button. Now they stand at the bottom of the window |
| 97 | Agency, Registrar, Family | "Switch network" stood far from the place where the visitor is stopped. Now it takes the place of the connect button |
| 98 | /family, phone | A picture came first and the PIN field began at two thirds of the screen. Now the words and the field come first |
| 99 | /gifts, /shop, /gifts/check | The footer said "Family card" where other pages said "Demo family" |
| 100 | Tablet, 768 px | The header took two rows, and labels in drawings were up to twice as large as the text |
| 101 | Registrar | In a locked list one family flew in again on every visit |
| 102 | Registrar, joint | The only button was a second button |
| 103 | Home | "Nym" touched the drawing beside it |
| 104 | Registrar, Agency | "Roster", "household size" and "aggregate". Now "list", "family size" and "total" |
| 105 | /gifts | The second column of the table jumped when the answer came |
| 106 | Every date | Safari writes dates differently from the server. Dates are now written by the site itself |
| 107 | Home, phone, Slow 4G | The first picture needed 5.2 seconds, because phones loaded the file for large screens. They now have their own, and it needs 2.7 |

A last full round found nothing that a visitor would notice.
