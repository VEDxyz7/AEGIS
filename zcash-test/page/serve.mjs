import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = realpathSync(join(homedir(), 'aegis-zcash-test'));
const tools = join(base, 'page-tools');
const require = createRequire(join(tools, 'package.json'));
const adapterPath = join(tools, 'node_modules/@rhea-finance/zcash-wallet-adapter/package.json');
if (JSON.parse(readFileSync(adapterPath)).version !== '0.2.13') throw Error('Adapter must be exactly 0.2.13');
const cwd = dirname(fileURLToPath(import.meta.url));
const tool = join(base, 'zcash-devtool/target/release/zcash-devtool');
const listing = execFileSync(tool, ['wallet', '-w', join(base, 'agency'), 'list-addresses'], { encoding: 'utf8' });
const agency = listing.split('\n').find(line=>line.includes('Default Address:'))?.split('Default Address:')[1].trim();
if (!agency?.startsWith('utest1')) throw Error('STOP. Unexpected agency address');
const { build } = require('esbuild');
const result = await build({ entryPoints: [join(cwd, 'app.mjs')], bundle: true, write: false,
  nodePaths: [join(tools, 'node_modules')], platform: 'browser', format: 'esm', loader: { '.css': 'empty' }, logLevel: 'silent' });
const bundle = result.outputFiles[0].contents;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" };
const server = createServer((req,res)=>{
  if (req.headers.host !== 'localhost:4010') { res.writeHead(403, headers); res.end('Use http://localhost:4010'); return; }
  if (req.method !== 'GET') {res.writeHead(405,headers); res.end(); return;}
  const routes = {
    '/': ['text/html; charset=utf-8', readFileSync(join(cwd,'index.html'))],
    '/app.js': ['text/javascript; charset=utf-8', bundle],
    '/config.json': ['application/json', JSON.stringify({agency,network:'testnet'})],
  };
  const route=routes[req.url];
  res.writeHead(route ? 200:404,{...headers,'Content-Type':route?.[0] ?? 'text/plain'}); res.end(route?.[1] ?? 'Not found');
});
server.listen(4010,'localhost',()=>console.log('Test page http://localhost:4010 · adapter 0.2.13 · testnet only'));
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>server.close());
