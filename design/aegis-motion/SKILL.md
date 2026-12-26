---
name: aegis-motion
description: How the AEGIS home page moves. Use for the scroll sculpture (The Impossible Room), the turning banknote, any Three.js, shader, GSAP or scroll work, and any animation in the AEGIS website.
---

# AEGIS motion

Read `DESIGN.md` and `docs/POLISH.md` first. They win over this skill, and this skill wins over general animation skills.

The finished look is in `design/impossible-room`. Open its `index.html` through a small local server and scroll it before writing code. It is plain canvas code: `lattice.js` holds the blocks, `kinetic.js` draws, `story.js` turns the scroll into time. Copy its timing. Do not invent a new scene.

## The story

One group of 2,248 blocks. It never changes its blocks, only the place you look from.

| Time | What the visitor sees |
| --- | --- |
| 0 | A scattered cloud, turning a little. No word can be read |
| about 0.16 to 0.27 | From the front: MANY, "Many agencies." |
| about 0.49 to 0.58 | From the side: ONE, "One shared limit." |
| about 0.67 to 0.97 | From above, the blocks move together and close into the smooth logo: "Private payments." |
| after | The dark section. The banknote turns in 33 strips from "What the agency sees" to "What the family sees" |

## Known flaws to fix

1. MANY can be read at time 0. Start from an angle where no word can be read.
2. The cloud gets too small between the words. It should fill at least 60% of the width.
3. Straight gaps run through the cloud before the logo closes. They come from blocks that move in whole rows.
4. The thin floor lines flicker. Remove them and keep the light and the shadow.
5. The label "The Impossible Room" and the words "funder" and "household" have to go.

## How to build it

- **The sculpture needs the graphics card.** Drawing it on a 2D canvas took about 28 ms a picture on a test computer without one, and 117 ms on a slowed-down phone profile. Smooth motion needs less than 16.7.
- Use Three.js with one `InstancedMesh`. Put each block's start, target, tone and delay into instanced attributes. Move the blocks in the vertex shader from one `uTime` value. Do not update 2,248 matrices in JavaScript for each picture, and do not sort the blocks.
- Use an orthographic camera. The words only line up without perspective.
- The front, side and top faces have different colours. The top faces hold the logo, and many of them are cut into two or three colours along the folds. Bake these into a texture or real geometry. Do not round them to whole squares: the final logo must match `docs/brand/aegis-logo.svg`.
- For the last step, fade the gaps between the blocks to zero, then hand over to the SVG logo. No visible jump.
- One soft shadow is enough. No shadow maps, bloom, depth of field or environment pictures.
- The banknote is fast on a 2D canvas (under 1 ms). Keep it as it is.

## Scroll

- The scroll position is the only clock. The same position always shows the same picture, forwards and backwards.
- Use a tall section with a sticky frame, as in the reference. The browser keeps its normal scrolling. Never catch the wheel or touch events, and never change the scroll speed.
- A little smoothing of the picture is fine: at most 150 ms behind the scroll. Do not smooth the page itself.
- Draw only when the picture changes, and stop when the section is out of sight.
- "Play story" may stay. It starts only after a click and stops as soon as the visitor scrolls, touches or presses a key.

## Limits

| What | Limit |
| --- | --- |
| Time for one picture, normal laptop | under 16.7 ms for 95 of 100 |
| Pixel density | at most 2, and at most 1.5 on phones |
| Three.js and scene code | loaded only on the home page, after the first text is visible |
| Files from other websites | none |

- **Phone:** the same story and the same words. Fewer pixels, no floor shadow if it is slow.
- **Less motion asked for:** three still pictures, the two sides of the banknote, and all the words. No scrolling scene.
- **No WebGL, or it fails while running:** the same still pictures. Never an empty screen.
- **Screen readers:** the canvas is hidden from them, and the words are real text in the page.
- Clean up on leaving the page: geometry, material, textures, renderer, listeners.
- Never import any of this in `/family`, `/gifts`, `/gifts/check` or `/shop`.

## Check your work

1. Take pictures at 0, 10, 20, 35, 55, 70, 85 and 100% of the scroll, on 1440 × 900, 1024 × 768 and 390 × 844. Compare them with the reference.
2. Scroll down, then up. The pictures at the same position must be the same.
3. Measure with the Chrome DevTools performance trace, once with the processor slowed 4 times.
4. Look at it with less motion turned on, and with WebGL turned off.
5. Run `npm test` and `npm run build` in `web`.

Say honestly what you did not test, such as a real phone or Safari.
