/**
 * The objects every page is built from: sheets, stacks, blocks, sealed envelopes and the private route.
 * Plain inline drawings without script or files, so /family and /gifts/check can use them too. The words beside a drawing carry its facts.
 */
export type Tone = 'ink' | 'blue' | 'hot' | 'paper' | 'sand';
const TONES: Record<Tone, { top: string; left: string; line: string; right: string }> = {
  ink: { top: '#3d3e4e', left: '#30313f', line: '#292a38', right: '#141522' },
  blue: { top: '#3a72f5', left: '#0248e8', line: '#1253ea', right: '#042c80' },
  hot: { top: '#ff7450', left: '#fe461d', line: '#f63f17', right: '#c7240b' },
  paper: { top: '#fffdf8', left: '#fffaf1', line: '#f8ecd8', right: '#dcc9aa' },
  sand: { top: '#f9eedb', left: '#f3e4cb', line: '#ecdabd', right: '#cdb592' },
};
/** A point in the room: x goes to the lower right, y to the lower left, z goes up. */
const at = (x: number, y: number, z = 0) => `${+(x - y).toFixed(2)},${+((x + y) / 2 - z).toFixed(2)}`;
const face = (...points: string[]) => `M${points.join('L')}Z`;

type BoxProps = { x?: number; y?: number; z?: number; w: number; d: number; h: number; tone: Tone; odd?: boolean; className?: string; style?: React.CSSProperties };
export function Box({ x = 0, y = 0, z = 0, w, d, h, tone, odd, className, style }: BoxProps) {
  const t = TONES[tone], top = z + h;
  return <g className={className} style={style}>
    <path fill={t.top} d={face(at(x, y, top), at(x + w, y, top), at(x + w, y + d, top), at(x, y + d, top))}/>
    <path fill={odd ? t.line : t.left} d={face(at(x, y + d, top), at(x + w, y + d, top), at(x + w, y + d, z), at(x, y + d, z))}/>
    <path fill={t.right} d={face(at(x + w, y, top), at(x + w, y + d, top), at(x + w, y + d, z), at(x + w, y, z))}/>
  </g>;
}

/** The whole limit is 41 sheets: in the worked example one sheet is UAH 300. */
export const LIMIT_SHEETS = 41;
const SIDE = 84, THICK = 5.4;
export type Layer = { sheets: number; tone: Tone };
type StackProps = { layers: Layer[]; /** Sheets up to the limit that are not there. */ open?: number; openTone?: 'red' | 'quiet';
  limit?: boolean; /** The highest pile this drawing has to hold, so that stacks beside each other share one scale. */ room?: number; land?: boolean; className?: string; children?: React.ReactNode };
export function Stack({ layers, open = 0, openTone = 'quiet', limit = true, room = LIMIT_SHEETS + 6, land, className, children }: StackProps) {
  const sheets = layers.flatMap(({ sheets: n, tone }) => Array.from({ length: Math.max(0, n) }, () => tone));
  const z = (n: number) => n * THICK, top = z(sheets.length), line = z(LIMIT_SHEETS), out = 28;
  const ring = [at(-out, -out, line), at(SIDE + out, -out, line), at(SIDE + out, SIDE + out, line), at(-out, SIDE + out, line)];
  const height = z(room) + SIDE + 30;
  return <svg className={`stack ${className ?? ''}`} viewBox={`-152 ${-z(room) - 16} 346 ${height}`} aria-hidden="true" focusable="false">
    <path className="shadow" d={face(at(0, SIDE + 5), at(SIDE + 5, SIDE + 5), at(SIDE + 74, SIDE - 58), at(SIDE + 14, -14))}/>
    {limit && <path className="ring back" d={`M${ring[3]}L${ring[0]}L${ring[1]}`}/>}
    {sheets.map((tone, i) => <Box key={i} className="sheet" w={SIDE} d={SIDE} h={THICK - .7} z={z(i)} tone={tone} odd={i % 2 > 0} style={land ? { animationDelay: `${i * 6}ms` } : undefined}/>)}
    {open > 0 && <g className={`open-sheets ${openTone}`}>{!sheets.length && <path d={face(at(0, 0), at(SIDE, 0), at(SIDE, SIDE), at(0, SIDE))}/>}
      <path d={`M${at(0, SIDE, top)}L${at(0, SIDE, top + z(open))}M${at(SIDE, SIDE, top)}L${at(SIDE, SIDE, top + z(open))}M${at(SIDE, 0, top)}L${at(SIDE, 0, top + z(open))}`}/>
      <path d={face(at(0, 0, top + z(open)), at(SIDE, 0, top + z(open)), at(SIDE, SIDE, top + z(open)), at(0, SIDE, top + z(open)))}/></g>}
    {children}
    {limit && <><path className="ring" d={`M${ring[3]}L${ring[2]}L${ring[1]}`}/><text className="ring-label" x={SIDE + 2 * out + 8} y={SIDE / 2 - line + 5}>Limit</text></>}
  </svg>;
}
/** How many of the 41 sheets an amount is. Anything above zero is at least one sheet. */
export const sheetsFor = (amount: bigint, limit: bigint) => limit > 0n && amount > 0n ? Math.max(1, Number((amount * BigInt(LIMIT_SHEETS) * 2n + limit) / (limit * 2n))) : 0;

/** A pile that nobody has opened yet. It has the height of the limit, so it says nothing about the amounts inside. */
export function SealedPile({ className }: { className?: string }) {
  const h = LIMIT_SHEETS * THICK, side = SIDE, y = side / 2 - h / 2;
  return <svg className={`stack closed-pile ${className ?? ''}`} viewBox={`-152 ${-(LIMIT_SHEETS + 6) * THICK - 16} 346 ${(LIMIT_SHEETS + 6) * THICK + SIDE + 30}`} aria-hidden="true" focusable="false">
    <path className="shadow" d={face(at(0, SIDE + 5), at(SIDE + 5, SIDE + 5), at(SIDE + 74, SIDE - 58), at(SIDE + 14, -14))}/>
    <Box w={side} d={side} h={h} tone="paper"/>
    <path className="band" d={`M${at(0, side, h * .56)}L${at(side, side, h * .56)}L${at(side, side, h * .44)}L${at(0, side, h * .44)}Z`}/><path className="band dark" d={`M${at(side, side, h * .56)}L${at(side, 0, h * .56)}L${at(side, 0, h * .44)}L${at(side, side, h * .44)}Z`}/>
    <path className="seal" d={`M0,${y + side / 2 - 28}l22,28l-22,28l-22,-28z`}/>
  </svg>;
}

/** One closed record. Everyone sees that it exists, and nobody sees what is inside. */
export function Envelope({ x = 0, y = 0, open, className, style }: { x?: number; y?: number; open?: boolean; className?: string; style?: React.CSSProperties }) {
  return <g className={`envelope ${open ? 'is-open' : ''} ${className ?? ''}`} transform={`translate(${x} ${y})`} style={style}>
    <path className="body" d="M0 0H48V56H0Z"/><path className="flap" d="M0 0H48L24 27Z"/><path className="seal" d="M24 20L31 27L24 34L17 27Z"/></g>;
}
/** Chooses rows of equal length where that is possible. */
function columnsFor(count: number, wide: number) {
  const near = Math.max(1, Math.round(Math.sqrt(count * wide)));
  for (const step of [0, 1, -1, 2, -2, 3]) if (near + step > 0 && count % (near + step) === 0) return near + step;
  return near;
}
/** The list as an object. Empty places are dashed. */
export function SealedList({ count, places = 0, wide = 1.9, land, className }: { count: number; places?: number; wide?: number; land?: boolean; className?: string }) {
  const total = Math.max(count, places), columns = columnsFor(total, wide), rows = Math.ceil(total / columns);
  return <svg className={`sealed-list ${className ?? ''}`} viewBox={`0 0 ${columns * 56 - 8} ${rows * 64 - 8}`} aria-hidden="true" focusable="false">
    {Array.from({ length: total }, (_, i) => { const x = i % columns * 56, y = Math.floor(i / columns) * 64;
      return i < count ? <g key={`${i}-sealed`} transform={`translate(${x} ${y})`}><Envelope className={land && i === count - 1 ? 'arrives' : undefined}/></g> : <rect key={i} className="place" x={x + 1} y={y + 1} width="46" height="54"/>; })}
  </svg>;
}

/** Standing walls with one door each. The thread goes from door to door, and the last room sees only the last door. */
const DOORS = [.52, .16, .6, .3], WALL = { u: 132, v: 186, gap: 118, first: 112 }, FLOOR = 316;
const wallAt = (i: number, u: number, v: number) => `${(WALL.first + i * WALL.gap + u * .66).toFixed(1)},${(FLOOR - u * .4 - v).toFixed(1)}`;
export type RouteState = 'waiting' | 'drawing' | 'on' | 'broken';
export function Route({ state, className }: { state: RouteState; className?: string }) {
  const W = 44, H = 92, door = (i: number) => DOORS[i] * (WALL.u - W), middle = (i: number) => wallAt(i, door(i) + W / 2, 40);
  const start = `54,${FLOOR - 66}`, end = wallAt(4, 62, 40), stops = [start, ...DOORS.map((_, i) => middle(i)), end];
  const leg = (i: number) => <path key={`leg${i}`} className="leg" pathLength={1} d={`M${stops[i]}L${stops[i + 1]}`} style={{ '--leg': i } as React.CSSProperties}/>;
  return <svg className={`route ${state} ${className ?? ''}`} viewBox="0 0 700 380" aria-hidden="true" focusable="false">
    <g transform={`translate(${WALL.first + 4 * WALL.gap + 62} ${FLOOR - 66})`}><Box className="server" w={62} d={40} h={26} tone="ink"/><Box className="server" z={30} w={62} d={40} h={26} tone="ink"/><Box className="server" z={60} w={62} d={40} h={26} tone="ink"/></g>
    {leg(4)}
    {[3, 2, 1, 0].map(i => <g key={i}>
      <path className="wall-shadow" d={`M${wallAt(i, 0, 0)}L${wallAt(i, WALL.u, 0)}L${wallAt(i, WALL.u + 44, -34)}L${wallAt(i, 44, -34)}Z`}/>
      <path className="wall" fillRule="evenodd" d={`M${wallAt(i, 0, 0)}L${wallAt(i, WALL.u, 0)}L${wallAt(i, WALL.u, WALL.v)}L${wallAt(i, 0, WALL.v)}ZM${wallAt(i, door(i), 0)}L${wallAt(i, door(i), H)}L${wallAt(i, door(i) + W, H)}L${wallAt(i, door(i) + W, 0)}Z`}/>
      <path className="wall-side" d={`M${wallAt(i, 0, 0)}l-9,-3V${(FLOOR - WALL.v - 3).toFixed(1)}l9,3ZM${wallAt(i, door(i) + W, 0)}l-9,-3V${(FLOOR - (door(i) + W) * .4 - H + 3).toFixed(1)}l9,-3Z`}/>
      {leg(i)}</g>)}
    <g className="phone"><path className="phone-side" d={`M24,${FLOOR - 4}l-7,-4v-104l7,4Z`}/><path className="phone-body" d={`M24,${FLOOR - 4}V${FLOOR - 108}L78,${FLOOR - 141}V${FLOOR - 37}Z`}/><path className="phone-face" d={`M31,${FLOOR - 24}V${FLOOR - 104}L71,${FLOOR - 128.5}V${FLOOR - 48.5}Z`}/></g>
  </svg>;
}

/** The whole public ledger: a column for each family, a line for each round. */
export function Tape({ count, rounds, done }: { count: number; rounds: number[]; done: (household: number, agency: number) => boolean }) {
  const w = 24, h = 24, gap = count > 100 ? 5 : 3;
  return <svg className="tape" viewBox={`0 0 ${count * w - gap} ${Math.max(1, rounds.length) * h - gap}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {rounds.map((agency, line) => Array.from({ length: count }, (_, i) => <rect key={`${line}:${i}`} className={done(i, agency) ? 'done' : undefined} x={i * w} y={line * h} width={w - gap} height={h - gap}/>))}
  </svg>;
}

/** One gift on paper. The sender is blank and the amount is sealed. */
export function Slip({ x, y, empty }: { x: number; y: number; empty?: boolean }) {
  return <g className={empty ? 'slip empty-slip' : 'slip'} transform={`translate(${x.toFixed(1)} ${y})`}><path className="slip-paper" d="M0 0H172V260H0Z"/>
    {!empty && <><text x="16" y="36">From</text><path className="blank" d="M16 48H156V70H16Z"/><text x="16" y="106">Amount</text><path className="seal" d="M32 118L46 132L32 146L18 132Z"/><text className="sealed" x="56" y="138">Sealed</text></>}</g>;
}
/** Gifts without a sender, one slip for each counted gift. Without a round there are only empty places. */
export function Slips({ count }: { count: number }) {
  const places = Math.max(count, 6), shown = Math.min(places, 14), step = (1240 - 172) / (shown - 1);
  return <svg className="slips" viewBox="0 0 1240 250" aria-hidden="true" focusable="false">
    {Array.from({ length: shown }, (_, i) => <Slip key={i} x={i * step} y={28 + (i * 37 % 5) * 9} empty={i >= count}/>)}
  </svg>;
}

/** The shop's till: the display and its keys. */
export function TillFace({ number }: { number: string }) {
  return <svg className="till-face" viewBox="0 0 236 190" aria-hidden="true" focusable="false">
    <path className="till-side" d="M10 8H232V190H10Z"/><path className="till-body" d="M0 0H222V190H0Z"/><path className="till-display" d="M14 14H208V92H14Z"/>
    <text className="till-word" x="28" y="60">Payment</text><text className="till-number" x="194" y="72" textAnchor="end">{number}</text>
    {Array.from({ length: 8 }, (_, i) => <path key={i} className={i === 7 ? 'till-key ok' : 'till-key'} d={`M${14 + i % 4 * 50} ${106 + Math.floor(i / 4) * 40}h44v32h-44z`}/>)}
  </svg>;
}

/** A family card that is not valid, cut in two. It stands alone, because nothing was connected. */
export function TornCard() {
  const half = (points: [number, number][], top: number, tone: string, side: string) => { const [a, b, c, d] = points.map(([x, y]) => at(x, y, top)), e = at(...points[2], 0), f = at(...points[3], 0), g = at(...points[1], 0);
    return <><path fill={tone} d={face(a, b, c, d)}/><path fill="#f3e4cb" d={face(d, c, e, f)}/><path fill={side} d={face(b, c, e, g)}/></>; };
  return <svg className="torn" viewBox="-190 -40 440 300" aria-hidden="true" focusable="false">
    <path className="cast" d={face(at(6, 160), at(222, 160), at(236, 146), at(236, 24), at(20, 24))}/>
    <g transform="translate(-13 -9)">{half([[0, 0], [98, 0], [128, 150], [0, 150]], 13, '#fffdf8', '#c7240b')}<path className="print" d={`M${at(24, 112, 13)}L${at(98, 112, 13)}M${at(24, 86, 13)}L${at(76, 86, 13)}`}/></g>
    <g transform="translate(15 10)">{half([[98, 0], [230, 0], [230, 150], [128, 150]], 13, '#fffdf8', '#dcc9aa')}<path className="seal" d={face(at(168, 46, 13), at(204, 46, 13), at(204, 82, 13), at(168, 82, 13))}/></g>
  </svg>;
}

/** A list of sealed records with one empty place. */
export function GapList() {
  return <svg className="gap-list" viewBox="0 0 272 184" aria-hidden="true" focusable="false">{Array.from({ length: 15 }, (_, i) => { const x = i % 5 * 56, y = Math.floor(i / 5) * 64;
    return i === 8 ? <rect key={i} className="place" x={x + 1} y={y + 1} width="46" height="54"/> : <Envelope key={i} x={x} y={y}/>; })}</svg>;
}
