import { siteSettings } from './config';
import { GapList } from './draw';
import { Footer, PageHeader } from './site';
import { pageMetadata } from './metadata';

export const metadata = pageMetadata('AEGIS | Page not found', 'There is no page at this address.');
/** Plain links and one drawing. Next.js sends this file along with every page, so it holds no script. */
export default function NotFound() {
  const { chainId, demoKey } = siteSettings();
  return <>
    <PageHeader/>
    <main id="content"><div className="halves whole"><div className="half"><h1>Nothing at this&nbsp;address</h1>
      <p className="lead">The link may be old, or a letter in it may be wrong.</p>
      <div><a className="button" href="/">Go to Home</a></div></div>
      <div className="half on-ink"><div className="side-picture"><GapList/></div></div></div></main>
    <Footer local={chainId !== 97} demo={!!demoKey}/>
  </>;
}
