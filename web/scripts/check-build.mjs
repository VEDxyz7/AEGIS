// Fails a hosted build that contains test wallets, local-only code or operator settings.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const banned = {
  // This gateway number appears only in app/local-cleartext.ts. The Zama SDK ships its own unused local preset.
  'the local test client': /100733346448153|0x5b9dcf550319/i,
  'the test tunnel': /aegis-stand-in/,
  'the encryption test page': /aegis-encrypt-test/,
  'a development wallet key': /ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80/i,
  'a development phrase': /(?:test ){11}junk/,
  'an operator setting': /AEGIS_[A-Z_0-9]*(?:KEY|MNEMONIC)/,
};
const problems = [];
if (process.env.NEXT_PUBLIC_CHAIN_ID !== '31337') {
  if (existsSync('public/test-events')) problems.push('public/test-events holds local activity. Delete that folder and build again.');
  if (existsSync('.next/server/app/encrypt-test') || existsSync('.next/server/app/encrypt-test.html')) problems.push('The build contains the encryption test page. Build again without NEXT_PUBLIC_ENCRYPT_TEST.');
  const { publicKey, crs } = JSON.parse(readFileSync('app/family/encryption-files.json', 'utf8'));
  if (![publicKey, crs].every(({ sha256 }) => existsSync(`public/encryption/${sha256}.bin`))) problems.push('An encryption file is missing. Run node scripts/save-encryption-files.mjs.');
  for (const root of ['.next/static', '.next/server/app']) {
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      // Server scripts stay on the host. Everything else here is sent to visitors.
      if (!(root === '.next/static' ? /\.(js|css|json|txt)$/ : /\.(html|rsc|txt)$/).test(file)) continue;
      const text = readFileSync(join(root, file), 'utf8');
      if (root !== '.next/static' && /127\.0\.0\.1|localhost/.test(text)) problems.push(`${root}/${file} contains a loopback address`);
      for (const [what, pattern] of Object.entries(banned)) if (pattern.test(text)) problems.push(`${root}/${file} contains ${what}`);
    }
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('Build check passed: no test wallets, test pages, local-only code or operator settings.');
