/** The logo's own shapes and colours. The header, the browser tab (icon.svg) and the sculpture all use these. Never redraw or recolour them. */
export const LOGO_BOX = [297, 311, 660, 660] as const;
export const logoShapes: [colour: string, points: string][] = [
  ['#04297b', '300 581 412 640 347 750 300 716'],
  ['#0b0c17', '307 820 414 873 414 971'],
  ['#c52b0a', '414 873 450 843 595 843 414 971'],
  ['#c52b0a', '692 843 877 843 770 970'],
  ['#151521', '601 436 686 435 686 529 806 456 953 537 733 667'],
  ['#052b7c', '806 311 806 456 686 529 686 435'],
  ['#0449e8', '300 581 539 312 806 311 686 435 601 436 511 595 439 595 412 640'],
  ['#161621', '307 820 439 595 614 595 662 681 518 681 414 873'],
  ['#ff461c', '450 843 562 751 781 751 733 667 953 537 954 753 877 843'],
];

/** Decoration only. The word AEGIS or a heading always stands beside it. */
export function Logo({ className }: { className?: string }) {
  return <svg className={className} viewBox={LOGO_BOX.join(' ')} aria-hidden="true" focusable="false">
    {logoShapes.map(([colour, points]) => <polygon key={points} points={points} fill={colour} stroke={colour} strokeWidth="2"/>)}
  </svg>;
}
