// Saves Zama's two public encryption files for the encryption test, so the page can load them from this site.
//   node scripts/save-encryption-files.mjs           Checks the IDs, downloads both files and checks their content.
//   node scripts/save-encryption-files.mjs --check   Checks the IDs and any saved files. Downloads nothing.
// It fails, and saves nothing, if Zama now names other files than app/encrypt-test/files.json.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const files = JSON.parse(readFileSync(new URL('../app/encrypt-test/files.json', import.meta.url), 'utf8'));
const folder = new URL('../public/encryption/', import.meta.url);
const get = async url => {
  const reply = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!reply.ok) throw new Error(`HTTP ${reply.status} from ${new URL(url).host}`);
  return reply;
};
const matches = (bytes, { bytes: size, sha256 }) => bytes.length === size && createHash('sha256').update(bytes).digest('hex') === sha256;
try {
  const { response } = await (await get(files.keyurl)).json();
  if (response.fheKeyInfo.length !== 1) throw new Error('Zama now lists more than one public key');
  const named = { publicKey: response.fheKeyInfo[0].fhePublicKey, crs: response.crs['2048'] };
  for (const name of ['publicKey', 'crs']) if (named[name]?.dataId !== files[name].id) throw new Error(`Zama changed the ${name} file. Check the new one, then update app/encrypt-test/files.json`);
  console.log('Both IDs still match Zama’s list.');
  const saved = [];
  for (const name of ['publicKey', 'crs']) {
    const target = new URL(files[name].file, folder);
    if (process.argv.includes('--check')) {
      if (existsSync(target) && !matches(readFileSync(target), files[name])) throw new Error(`${files[name].file} is not the expected file`);
      console.log(`${files[name].file}: ${existsSync(target) ? 'saved and correct' : 'not saved'}`);
      continue;
    }
    const bytes = Buffer.from(await (await get(named[name].urls[0])).arrayBuffer());
    if (!matches(bytes, files[name])) throw new Error(`The content of ${files[name].file} is not the expected one: ${bytes.length} bytes`);
    saved.push([target, bytes]);
  }
  if (saved.length) mkdirSync(folder, { recursive: true });
  for (const [target, bytes] of saved) { writeFileSync(target, bytes); console.log(`Saved ${fileURLToPath(target)}: ${bytes.length.toLocaleString('en')} bytes`); }
} catch (error) { console.error(`FAIL: ${error.message}`); process.exit(1); }
