# AEGIS design

The rules for how every AEGIS page looks. If a skill, a template or a habit says something else, this file wins. What must never change is in [docs/POLISH.md](docs/POLISH.md), and that file wins over this one.

## The idea

**Everyone looks at the same blocks. What you see depends on where you stand.** The home page shows this with one sculpture and one banknote. Every other page is a quiet room in the same building: same paper, same ink, same folds, no show.

Character: exact, warm, calm. Think of an art print and a well-made form, not of a crypto site.

## Colours

They come from the logo in `docs/brand`. Never redraw or recolour the logo.

| Name | Value | Use |
| --- | --- | --- |
| Paper | `#fef5e7` | Page background |
| Light paper | `#fffaf1` | Panels, inputs, tables |
| Line | `#e6d8c2` | Rules and quiet borders |
| Ink | `#141522` | Text, headings, the dark section |
| Soft ink | `#5b5866` | Secondary text. Contrast on paper 6.4 |
| Blue | `#0248e8` | The one action colour: buttons, links, focus. Contrast on paper 6.3 |
| Dark blue | `#042c80` | Hover and pressed, the shaded side of a fold |
| Orange | `#fe461d` | Large shapes, fills and the dark section only. Contrast on paper is 3.2, too low for text |
| Dark red | `#c7240b` | Errors, warnings and small orange text. Contrast on paper 5.3 |

- Blue on ink is too dark to read (2.7). On ink, use paper for text and orange for accents.
- An error or a state always has words too, never only a colour.
- No green from the old theme, no violet, no gradients on buttons, no glow, no glass.

## Type

All three are in `design/impossible-room` with their licences. They are served from this project, never from another website.

- **DM Sans** for everything people read or press. 400 and 700.
- **Lora italic** for one short statement per screen. Never for buttons, forms, errors or amounts.
- **DM Mono** for addresses, hashes and payment numbers.
- Amounts use tabular figures. Body text is at least 16px, small text at least 14px.
- Sentence case. No all-caps headings, no letter-spaced labels above every section.

## Shape and space

- Everything sits on a 4px grid. Text lines stay under 68 characters.
- Corners are square, or at most 2px. The logo has no round corners.
- Depth comes from a fold: a flat face with one darker side, like the logo. Not from blurred shadows.
- Prefer rules and space to cards. No card inside a card, and no rows of three equal cards.

## Pages

| Page | Look |
| --- | --- |
| Home | The sculpture, then the banknote, then short sections that lead into the product. Two buttons are visible on the first screen |
| Activity | A clear public ledger. The first few rows, and a button for the rest |
| Registrar, Agency | Working tools. Dense, calm, no decoration near a form |
| Family, `/family` | Large text, one thing at a time. The same for every family |
| Gifts, `/gifts` and `/gifts/check` | Same paper and ink, Zcash named plainly |
| Shop's till, `/shop` | One input and one large answer, readable from a counter |

The sculpture appears on the home page only. Other pages may use one still piece of it.

## Motion

- The home page follows the scroll. The rules are in the skill `aegis-motion`.
- Elsewhere motion only explains a change: 120 to 220 ms, `ease-out`, only opacity and transform.
- Nothing moves in a loop, except a quiet sign that something is still working.
- Visitors who ask for less motion get still pictures with all the same words.

## Words

- Use "agency" and "family". Not "funder", "household" or "beneficiary".
- Short, plain sentences. Name what happens next.
- Only the claims in `docs/PRODUCT.md`. Keep "Made-up families and test money" and "BSC testnet" visible.
- No emoji, no exclamation marks, no "seamless", "empower" or "revolutionary".
