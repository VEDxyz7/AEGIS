# AEGIS design

The rules for how every AEGIS page looks, version 2. They replace version 1, which was too quiet and led to empty pages. If a skill, a template or a habit says something else, this file wins. What must never change is in [docs/POLISH.md](docs/POLISH.md), and that file wins over this one.

Look at `design/reference/board.html` before you design anything. It shows the level, not the limit.

## The idea

**Everyone looks at the same blocks. What you see depends on where you stand.** The home page tells this with one sculpture and one banknote. Every other page is built from the same material: blocks, sheets, folds, seals. A visitor who sees only the shop's till must still know it is AEGIS.

Character: exact, warm, sure of itself. Between an art print and a very good bank.

**A cream background is not a theme.** A page belongs to AEGIS when its main content is shown with our own objects, not only with text on cream.

## No empty pages

This is the most important rule for everything after the scroll story.

- Every section and every page has **one strong picture that explains something**: a stack, a list of sealed families, a banknote, a till slip. Drawn by us, from real public data or from the example, never decoration.
- At 1440 × 900 no page may have more than about a third of its first screen without content. White space separates ideas. It is not what is left over.
- Use the whole width. Change the composition from section to section: full-width band, split screen, picture that crosses an edge, dense table. Two sections in a row never have the same layout.
- Change the ground: paper, sand, ink, and once blue. The page needs rhythm.
- A page that waits for a wallet is a real page. It says what this role does, shows the public facts of the chosen programme, and has the connect button in its content, not only in the header.
- Text sizes have clear steps. If two sizes are closer than 1.25 times, make them the same.

## Colours

From the logo in `docs/brand`.

| Name | Value | Use |
| --- | --- | --- |
| Paper | `#fef5e7` | Main ground |
| Light paper | `#fffaf1` | Inputs, sheets, the light side of an object |
| Sand | `#f3e4cb` | Second ground, bands |
| Line | `#dcc9aa` | Rules, the shaded side of paper |
| Ink | `#141522` | Text, and the dark ground |
| Soft ink | `#5b5866` | Secondary text on paper |
| Blue | `#0248e8` | The action colour, and money that fits |
| Dark blue | `#042c80` | The shaded side of blue, pressed |
| Orange | `#fe461d` | Money above the limit, large shapes. Never small text on paper |
| Dark red | `#c7240b` | Errors, missing money, small orange text |

Blue always means "within the limit", orange "above the limit", ink "already paid". Keep this in every picture. A state always has words too. No violet, no gradients on controls, no glow, no glass.

## Logo

**One logo, the same everywhere:** the coloured mark from `docs/brand/aegis-mark.svg` and the word AEGIS beside it. Same file, same proportions, same distance, in the header, the footer, the browser tab, the banknote and the last picture of the sculpture.

- No one-colour version, no paper-coloured version, no version with a grid as a logo.
- It stands on paper, light paper or sand. On ink or blue it gets a square of paper behind it. On the banknote it sits in a paper seal.
- When the sculpture closes, its last picture is this file, pixel for pixel.

## Type

The files are in `design/fonts`, with their licences. Copy them into the site. DM Sans and DM Mono are not used any more.

**Hanken Grotesk** for everything. Weights 400, 500, 560 and 600. Never 700 or more.

| Use | Size on a laptop | Weight | Line | Letters |
| --- | --- | --- | --- | --- |
| First heading of the home page | 88 to 120 px | 600 | 0.96 | -0.04em |
| Page and section heading | 56 to 72 px | 600 | 1.0 | -0.038em |
| Large amount | 36 to 88 px | 560 | 1.05 | -0.03em |
| Small heading | 24 px | 600 | 1.15 | -0.02em |
| Lead | 20 px | 400 | 1.5 | 0 |
| Text | 17 px | 400 | 1.5 | 0 |
| Buttons, navigation, labels | 15 to 15.5 px | 560 | 1 | 0 |
| Notes | 14 px | 400 | 1.45 | 0 |

- **Lora italic** only for the short lines of the scroll story.
- Addresses and hashes use Hanken Grotesk with tabular figures, shortened in the middle, with a way to copy them.
- Amounts always use tabular figures. "UAH" and its number never break apart.
- Never let the browser fake a weight. Headings use `text-wrap: balance`, text uses `text-wrap: pretty`.

## Buttons and fields

- One main button in a view: blue ground, light paper text, 44 px high, 20 px at the sides, corners 2 px, weight 560. Hover: dark blue. Pressed: 1 px down.
- Second button: no ground, a 1.25 px ink line, the same height. Hover: ink ground, paper text.
- **No thick bottom edge, no shadow, no bold text on a button.** That was the weak spot of version 1.
- In the header the button is 38 px high and as light as the navigation.
- Fields: light paper, a 1.25 px line, 48 px high, label above, help below. Focus: a 2 px blue line outside, 2 px away.
- Every control has these states, all designed: normal, hover, focus, pressed, busy, not available, error, done. A control that is not available says why.

## Header and footer

- **During the scroll story and the banknote there is no header.** The first thing a visitor sees is the sculpture and the heading. The header slides in when the banknote has left, and goes away again when somebody scrolls back into the story.
- It also appears as soon as a keyboard user moves the focus into it.
- On every other page it is always there: the logo, the pages, "Connect wallet".
- The footer closes every page with purpose: the logo, all pages, the public contract, the source code when it is public, and the one honest line from `docs/POLISH.md`.

## The home page

1. **First screen.** The living cloud, the heading, a small sign to scroll. Nothing else: no header, no buttons, no small print.
2. **The story,** as in the skill `aegis-motion`, then the banknote.
3. **The problem.** The main claim, large, in a composition of its own. Never a small title beside a big paragraph.
4. **One person, two agencies.** Three stacks of sheets, as on the board. The sheets move with the scroll: the second payment arrives, one stack grows past the limit, one stays short, one ends exactly on it.
5. **What keeps it private.** Zama, Nym and Zcash, each with its own picture of what it hides: a sum done inside a closed block, a route through several rooms, a gift without a sender. Each is a scene, not a row in a table.
6. **More than one limit.** Hidden list, equal parts, paying a shop. Three different small pictures, each showing the rule at work.
7. **At scale.** The simulation as a real chart, with the table and all its notes.
8. **Who can see what.** One payment in the middle and five people around it, or a grid that can be read at a glance. The same facts as now.
9. **Try it.** The last band: the demo family, live activity, private gifts, a shop's till. Large, clear doors into the product.

## The other pages

| Page | Its picture and its job |
| --- | --- |
| Activity | The public ledger as an object: one line for each family, sealed, with the rounds running through it. The programme's numbers in large type on top. The first rows, and a button for the rest |
| Registrar | A split screen, as on the board. With a wallet: the form beside the growing list |
| Agency | The offer and the stack it builds: how many people, what it costs at most, where the limit is. Then the round as a line with clear stops |
| Family | The family's own stack: what came before, what came now, what is left up to the limit |
| `/family` | The same stack, large and calm, one thing at a time. While Nym connects, a quiet route is drawn. The same for every family |
| `/gifts` | From donors without names to one public total, as a picture. Then the four numbers and the proof |
| `/gifts/check` | One slip of paper: type the receipt, get the answer on the same slip |
| `/shop` | A till. The answer fills the screen and can be read from one metre away |

Empty, loading, waiting, refused, failed, late and done are part of the design of each page. A waiting state shows what is happening and how long it usually takes.

## Motion outside the story

- Sections may build their picture once, with the scroll: sheets land, a list seals, a route is drawn. 300 to 700 ms, `cubic-bezier(.2,.7,.2,1)`, never the text.
- Controls: 120 to 180 ms.
- `/family` and `/gifts/check` use only CSS and small inline drawings.
- With less motion asked for, every picture is simply finished.

## Words

- "Agency" and "family". Short, plain sentences. Name what happens next.
- Every claim comes from `docs/PRODUCT.md`. Numbers come from the chain, the simulation or the example, never from nowhere.
- No sentence repeats what the picture beside it already says.
- No emoji, no exclamation marks, no "seamless", "empower", "revolutionary", "trustless" or "Web3".
