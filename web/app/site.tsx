/** The one logo: the file from docs/brand and the word, always at the same distance. Nothing else in the site draws it. */
export const MARK = '/brand/aegis-mark.svg';
export function Logo() {
  return <span className="logo"><img src={MARK} width="34" height="34" alt=""/>AEGIS</span>;
}

export type View = 'Home' | 'Activity' | 'Registrar' | 'Agency' | 'Family';
export const views: View[] = ['Home', 'Activity', 'Registrar', 'Agency', 'Family'];
const addressOf = (view: View) => view === 'Home' ? '/' : `/#${view.toLowerCase()}`;

/** The header of the pages that are not part of the workspace. Plain links, because the private pages need a full page load. */
export function PageHeader({ current }: { current?: View }) {
  return <>
    <a className="skip" href="#content">Skip to content</a>
    <header className="mast"><div className="mast-inner"><a className="brand" href="/"><Logo/></a>
      <nav aria-label="Pages">{views.map(view => <a key={view} href={addressOf(view)} aria-current={view === current ? 'page' : undefined}>{view}</a>)}</nav></div></header>
  </>;
}

type FooterProps = { local: boolean; contractUrl?: string; demo?: boolean;
  /** The two pages behind Nym link to nothing outside this site. */
  inside?: boolean; onView?: (view: View) => void };
export function Footer({ local, contractUrl, demo, inside, onView }: FooterProps) {
  const page = (view: View) => <li key={view}><a href={addressOf(view)} onClick={onView && (event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onView(view); })}>{view}</a></li>;
  return <footer className="foot"><div className="wrap">
    <div className="foot-brand"><Logo/><p>Test money and made-up families on BSC testnet.</p>
      {local && <p>This copy runs on a local test chain.</p>}</div>
    <ul aria-label="All pages">{views.map(page)}</ul>
    <ul aria-label="Families, donors and shops">
      <li><a href={demo ? '/family?demo' : '/family'}>{demo ? 'Demo family' : 'Family card'}</a></li><li><a href="/gifts">Private gifts</a></li>
      <li><a href="/gifts/check">Check a gift</a></li><li><a href="/shop">Shop till</a></li></ul>
    {!inside && <ul aria-label="Proof">{contractUrl && <li><a href={contractUrl} target="_blank" rel="noreferrer">The contract</a></li>}
      <li><a href="https://github.com/VEDxyz7/AEGIS" target="_blank" rel="noreferrer">Source code</a></li></ul>}
  </div></footer>;
}

/**
 * The server sends Home and, out of sight, the four other views. Before the first picture, this script marks which one the address asks for, and these rules show it.
 * It gives Home its full length, because the scroll story starts later and nobody who has scrolled already may lose the place.
 * It also remembers the last button that somebody clicks before React has started, so that click is not lost.
 * Both stand in the page itself, so they work before the style file and React arrive.
 */
const others = views.slice(1).map(view => view.toLowerCase());
export const chooseView = `{const view=location.hash.slice(1);if(${JSON.stringify(others)}.includes(view))document.documentElement.dataset.view=view;
if(window.WebGL2RenderingContext&&!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.dataset.tall='';
let early;const note=event=>{early=event.target.closest?.('button')};addEventListener('click',note,true);window.earlyClick=()=>{removeEventListener('click',note,true);return early}}`;
export const viewRules = `.first-view,[data-view] .home{display:none}[data-view] .mast nav [aria-current]::after{opacity:0}${others.map((view, i) =>
  `[data-view=${view}] .first-view[data-for=${view}]{display:flex}[data-view=${view}] .mast nav :nth-child(${i + 2})::after{opacity:1!important}`).join('')}`;
