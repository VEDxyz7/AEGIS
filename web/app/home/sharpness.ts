/** Pictures later than this are seen as a stutter. A screen with 60 pictures a second needs 16.7 ms for each. */
const LATE = 22, WINDOW = 20;
const STEPS = [1, .8, .64, .5, .4];

/**
 * Lowers the sharpness of the sculpture step by step when its pictures come late. It only ever goes down during a visit, so nothing switches back and forth.
 * If two steps bring nothing, the pixels are not the reason, for example on a screen that shows 30 pictures a second. Then it stops.
 * On the last step, a computer that is still far too slow gets no idle movement, and draws only while the visitor scrolls.
 */
export function createSharpness() {
  let step = 0, gaps: number[] = [], skip = 0, before = Infinity, useless = 0;
  const state = {
    share: STEPS[0], tired: false,
    /** Gets the time since the last picture. True when the sharpness has just changed. */
    watch(gap: number) {
      if (skip > 0) { skip--; return false; }
      if (useless >= 2) return false;
      gaps.push(Math.min(gap, 400));
      // A very slow computer does not have to show twenty bad pictures first.
      if (gaps.length < WINDOW && gaps.reduce((a, b) => a + b, 0) < 700) return false;
      const middle = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
      gaps = [];
      if (middle <= LATE) { before = Infinity; useless = 0; return false; }
      useless = middle > before * .92 ? useless + 1 : 0; before = middle;
      if (step === STEPS.length - 1) { if (middle > 45) state.tired = true; return false; }
      if (useless >= 2) return false;
      state.share = STEPS[++step]; skip = 3;
      return true;
    },
    /** After a pause, such as a hidden tab, the next gap says nothing. */
    rest() { gaps = []; skip = 2; },
  };
  return state;
}
