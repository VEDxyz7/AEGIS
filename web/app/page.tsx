import { jointProgrammes, siteSettings } from './config';
import { publicPayment } from './facts';
import Workspace from './workspace';

export default function Page() {
  const settings = siteSettings();
  return <Workspace {...settings} programmes={[...settings.programmes, ...jointProgrammes()]} example={publicPayment()}/>;
}
