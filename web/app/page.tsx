import { jointProgrammes, siteSettings } from './config';
import { outlineOf, publicPayment } from './facts';
import { chooseView, viewRules } from './site';
import Workspace from './workspace';

export default function Page() {
  const settings = siteSettings(), programmes = [...settings.programmes, ...jointProgrammes()];
  return <>
    <style dangerouslySetInnerHTML={{ __html: viewRules }}/>
    <script dangerouslySetInnerHTML={{ __html: chooseView }}/>
    <Workspace {...settings} programmes={programmes} outlines={programmes.map(programme => outlineOf(programme, settings.chainId) ?? null)} example={publicPayment()}/>
  </>;
}
