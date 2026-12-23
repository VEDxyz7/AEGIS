import { siteSettings } from './config';
import Workspace from './workspace';

export default function Page() {
  return <Workspace {...siteSettings()}/>;
}
