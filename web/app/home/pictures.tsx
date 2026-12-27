import { Box, Envelope } from '../draw';

/** A family's record in its envelope. Open, everybody can read it. */
export function Records({ count }: { count: number }) {
  return <svg className="records" viewBox={`0 0 ${count * 150} 330`} preserveAspectRatio="xMidYMax slice">
    {Array.from({ length: count }, (_, i) => <g key={i} className="record" transform={`translate(${i * 150 + 9} 118)`}>
      <path className="flap-open" d="M0 0L66 -72L132 0Z"/>
      <g className="sheet"><path d="M12 -88H120V60H12Z"/><path className="ink" d={`M24 -70H${64 + i * 37 % 30}`}/><path d={`M24 -48H${88 + i * 23 % 24}M24 -34H${76 + i * 41 % 34}`}/><path className="sum" d={`M24 -14H${66 + i * 29 % 36}`}/></g>
      <path className="body" d="M0 0L66 56L132 0V150H0Z"/><path className="body-line" d="M0 150L52 55M132 150L80 55"/>
      <g className="flap-closed"><path d="M0 0H132L66 76Z"/></g><path className="seal" d="M66 58L82 74L66 90L50 74Z"/></g>)}
  </svg>;
}

/** The contract as a closed block: three sealed numbers go in, one sealed number comes out. */
export function ClosedBlock() {
  // The belt runs along x. Each number is a sealed plate on it.
  const plate = (name: string, x: number, label: string) => { const cx = x + 36 - 28, cy = (x + 36 + 28) / 2 - 14;
    return <g className={name} key={label}><path className="plate-shadow" d={`M${x - 56},${(x + 56) / 2 + 6}L${x + 16},${(x + 128) / 2 + 6}L${x + 72},${(x + 72) / 2 + 6}L${x},${x / 2 + 6}Z`}/>
      <Box x={x} y={0} z={2} w={72} d={56} h={12} tone="paper"/><path className="seal" d={`M${cx},${cy - 11}l22,11l-22,11l-22,-11z`}/><text x={cx + 8} y={cy - 32}>{label}</text></g>; };
  return <svg className="closed-block" viewBox="-560 -290 850 500" aria-hidden="true" focusable="false">
    <path className="belt" d="M-546,-245L-474,-281L290,101L218,137Z"/>
    <g className="tiles-in">{plate('in in-3', -454, 'New offer')}{plate('in in-2', -360, 'Already paid')}{plate('in in-1', -266, 'Limit')}</g>
    <Box className="block" x={-80} y={-42} w={140} d={140} h={168} tone="sand"/>
    <path className="slot" d="M22,30L66,8V-18L22,4Z"/><text className="engraved" transform="matrix(1 .5 0 1 -26 -34)"><tspan x="-136" y="-4">The</tspan><tspan x="-136" y="27">contract</tspan></text>
    <g className="tiles-out">{plate('out', 92, 'Payment')}</g>
  </svg>;
}

/** Gifts whose sender is blank. */
export function GiftSlips({ count, className }: { count: number; className?: string }) {
  const middle = (count - 1) / 2;
  return <svg className={`gift-slips ${className ?? ''}`} viewBox="0 0 1240 420" aria-hidden="true" focusable="false">
    {Array.from({ length: count }, (_, i) => { const turn = (i - middle) * 5.2, x = 620 + (i - middle) * (980 / Math.max(5, count - 1)), y = 52 + (i - middle) ** 2 * 9;
      return <g key={i} className="slip" transform={`translate(${x - 104} ${y}) rotate(${turn} 104 190)`}><g>
        <path className="slip-paper" d="M0 0H208V360H0Z"/><path className="slip-side" d="M208 0l7 5V360H208Z"/>
        <text x="20" y="42">From</text><path className="blank" d="M20 56H188V82H20Z"/><text x="20" y="122">To</text><text className="to" x="20" y="150">The families</text>
        <path className="rule" d="M20 176H188"/><text x="20" y="206">Amount</text><path className="seal" d="M40 222L58 240L40 258L22 240Z"/><text className="sealed" x="70" y="246">Sealed</text></g></g>; })}
  </svg>;
}

/** Three desks, three closed lists, one person on two of them. */
export function HiddenList() {
  const rows = 5, same = new Set(['0:3', '2:1']);
  return <svg className="hidden-list" viewBox="0 0 480 400" aria-hidden="true" focusable="false">
    {[0, 1, 2].map(desk => <g key={desk}><text x={desk * 180 + 60} y="16">Desk {desk + 1}</text>
      {Array.from({ length: rows }, (_, i) => <g key={i} className={same.has(`${desk}:${i}`) ? 'same' : 'other'} transform={`translate(${desk * 180 + 36} ${34 + i * 74})`}><Envelope/></g>)}</g>)}
    <path className="thread" pathLength={1} d="M84 284H132C210 284 200 136 290 136H396"/>
  </svg>;
}

/** Two agencies. The first paid more, and at the end both carry the same. */
export const SHARED = { first: 20, second: 6 };
export function EqualParts() {
  const even = (SHARED.first + SHARED.second) / 2;
  return <svg className="equal-parts" viewBox="42 58 396 250" aria-hidden="true" focusable="false">
    {[0, 1].map(side => <g key={side} transform={`translate(${130 + side * 220} 196)`}>
      {Array.from({ length: even }, (_, i) => <Box key={i} className={side && i >= SHARED.second ? 'moves' : undefined} w={78} d={78} h={8.4} z={i * 9.4} tone="blue" odd={i % 2 > 0}/>)}
      <text x="0" y="104">{side ? 'Second agency' : 'First agency'}</text></g>)}
    <path className="level" d={`M36 ${196 - even * 9.4 + 38}H444`}/>
  </svg>;
}

/** Eight shops that look the same. One of them was paid. */
export function EightShops() {
  return <svg className="eight-shops" viewBox="8 6 460 246" aria-hidden="true" focusable="false">
    {Array.from({ length: 8 }, (_, i) => <g key={i} transform={`translate(${14 + i % 4 * 116} ${8 + Math.floor(i / 4) * 92})`}>
      <path className="shop-wall" d="M4 22H100V74H4Z"/><path className="shop-door" d="M62 36H84V74H62Z"/><path className="shop-window" d="M16 36H50V58H16Z"/>
      <path className="awning" d="M0 8H104L100 26H4Z"/><path className="awning-dark" d="M17 8H35L33.500 26H16ZM52 8H69.500L68 26H50.500ZM87 8H104L100 26H84.500Z"/></g>)}
    <g className="paid" transform="translate(216 194)"><Envelope/></g>
  </svg>;
}
