// Makes what Spire Nine loads instead of working it out on the player's card: its
// bounced light, its surfaces' pictures and its signs' picture.
// Run from the repo root: pnpm bake:spire-nine (again whenever the map or its building
// code changed; a test says so). `pnpm bake:spire-nine light` (or surfaces, signs) makes that part only.
//
// The work needs a graphics card and a browser: it opens an installed Chrome or Edge
// without a window (BROWSER=path picks another) on a page of the dev server, which
// sends the results back here.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { createServer } from 'vite';
import { prints } from './headless';

const CLIENT = fileURLToPath(new URL('..', import.meta.url));
const OUT = fileURLToPath(new URL('../../../assets/baked/spire-nine/', import.meta.url));
const TABLE = join(CLIENT, 'src/render/world/spireNine/baked.json');
const PARTS = ['light', 'surfaces', 'signs'];
/** Minutes before it gives up: compiling the painter alone can take one. */
const PATIENCE = 15;

const only = process.argv.slice(2);
if (only.some((p) => !PARTS.includes(p))) throw new Error(`parts are ${PARTS.join(', ')}`);
const parts = only.length ? only : PARTS;

const { env } = process;
const browser = [
  env.BROWSER,
  ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].flatMap((d) => (d ? [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')] : [])),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!browser) throw new Error('No Chrome or Edge found. Set BROWSER to the path of one.');

const start = performance.now();
const got = new Map<string, Buffer>();
let finish: (error?: Error) => void;
const finished = new Promise<void>((ok, no) => (finish = (e) => (e ? no(e) : ok())));

const server = await createServer({
  root: CLIENT,
  logLevel: 'error',
  server: { port: 5199, host: '127.0.0.1', hmr: false, watch: null },
  plugins: [
    {
      name: 'bake',
      configureServer(s) {
        s.middlewares.use('/__bake/', (q, r) => {
          const chunks: Buffer[] = [];
          q.on('data', (c: Buffer) => chunks.push(c));
          q.on('end', () => {
            const name = (q.url ?? '').replace(/^\//, ''), body = Buffer.concat(chunks);
            if (name === 'say') console.log(`  ${body.toString()}`);
            else if (name === 'done') finish();
            else if (name === 'failed') finish(new Error(body.toString()));
            else got.set(name, body);
            r.end();
          });
        });
      },
    },
  ],
});
await server.listen();
const profile = mkdtempSync(join(tmpdir(), 'bake-'));
const child = spawn(
  browser,
  ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-gpu-watchdog', '--ignore-gpu-blocklist', '--force-high-performance-gpu', `--user-data-dir=${profile}`, `${server.resolvedUrls!.local[0]}bake.html?only=${parts.join(',')}`],
  { stdio: 'ignore' },
);
child.on('error', (e) => finish(e));
child.on('exit', () => finish(new Error('the browser closed before it was done')));
const timer = setTimeout(() => finish(new Error(`not done after ${PATIENCE} minutes`)), PATIENCE * 60_000);
try {
  await finished;
} finally {
  clearTimeout(timer);
  child.removeAllListeners('exit');
  const gone = new Promise((ok) => child.once('exit', ok));
  child.kill();
  await Promise.race([gone, new Promise((ok) => setTimeout(ok, 5000))]);
  await server.close();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Left for the system to clear.
  }
}

// ---- keep it

mkdirSync(OUT, { recursive: true });
const keep = (name: string, data: Buffer): void => {
  writeFileSync(join(OUT, name), data);
  console.log(`${name}: ${(data.length / 1e6).toFixed(2)} MB`);
};
const of = (name: string): Buffer => {
  const b = got.get(name);
  if (!b) throw new Error(`the page did not send ${name}`);
  return b;
};
const table = existsSync(TABLE) ? JSON.parse(readFileSync(TABLE, 'utf8')) : { prints: {}, signs: {}, plain: [] };
if (parts.includes('signs')) {
  keep('signs.webp', of('signs'));
  table.signs = JSON.parse(of('signTable').toString());
}
if (parts.includes('surfaces')) {
  table.plain = JSON.parse(of('plain').toString());
  const files = (table.plain as unknown[]).flatMap((_, i) => [of(`surface-${i}-0`), of(`surface-${i}-1`)]);
  const head = Buffer.alloc(4 + files.length * 4);
  head.writeUInt32LE(files.length, 0);
  files.forEach((f, i) => head.writeUInt32LE(f.length, 4 + i * 4));
  keep('surfaces.bin', Buffer.concat([head, ...files]));
}
if (parts.includes('light')) keep('light.bin', deflateRawSync(of('light'), { level: 9 }));
// The signs' widths are part of what the light was made from, so prints come after the table.
const now = await prints(table.signs);
for (const p of parts) table.prints[p] = now[p as keyof typeof now];
writeFileSync(
  TABLE,
  `{\n  "prints": ${JSON.stringify(table.prints)},\n  "plain": ${JSON.stringify(table.plain)},\n  "signs": {\n${Object.entries(table.signs)
    .map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(',\n')}\n  }\n}\n`,
);
console.log(`done in ${Math.round((performance.now() - start) / 1000)} s`);
