// Saves Zama's two public encryption files, so the family page can load them from this site. Runs before every dev, test and build command.
//   node scripts/save-encryption-files.mjs           Checks Zama's list, then downloads only what is missing or wrong.
//   node scripts/save-encryption-files.mjs --check   Downloads nothing, and fails if a file is missing.
// It fails if Zama now names other files than app/family/encryption-files.json, or if their content is different.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const files = JSON.parse(readFileSync(new URL('../app/family/encryption-files.json', import.meta.url), 'utf8'));
const folder = new URL('../public/encryption/', import.meta.url);
const parts = ['publicKey', 'crs'];
const target = name => new URL(`${files[name].sha256}.bin`, folder);
const get = async url => {
  const reply = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!reply.ok) throw new Error(`HTTP ${reply.status} from ${new URL(url).host}`);
  return reply;
};
const matches = (bytes, { bytes: size, sha256 }) => bytes.length === size && createHash('sha256').update(bytes).digest('hex') === sha256;
try {
  const missing = parts.filter(name => !existsSync(target(name)) || !matches(readFileSync(target(name)), files[name]));
  if (process.argv.includes('--check') && missing.length) throw new Error('An encryption file is missing or wrong. Run this script without --check');
  let list;
  try { list = (await (await get(files.keyurl)).json()).response; }
  catch (error) {
    if (missing.length) throw error;
    console.log(`The encryption files are saved and correct. Zama's list could not be read, so it was not checked: ${error.message}`);
  }
  if (list) {
    if (list.fheKeyInfo.length !== 1) throw new Error('Zama now lists more than one public key');
    const named = { publicKey: list.fheKeyInfo[0].fhePublicKey, crs: list.crs['2048'] };
    for (const name of parts) if (named[name]?.dataId !== files[name].id) throw new Error(`Zama changed the ${name} file. Check the new one, then update app/family/encryption-files.json`);
    for (const name of missing) {
      const bytes = Buffer.from(await (await get(named[name].urls[0])).arrayBuffer());
      if (!matches(bytes, files[name])) throw new Error(`The content of Zama's ${name} file is not the expected one: ${bytes.length} bytes`);
      mkdirSync(folder, { recursive: true });
      writeFileSync(target(name), bytes);
      console.log(`Saved Zama's ${name} file: ${bytes.length.toLocaleString('en')} bytes`);
    }
    if (!missing.length) console.log('The encryption files are saved, correct and still current.');
  }
} catch (error) { console.error(`FAIL: ${error.message}`); process.exit(1); }
