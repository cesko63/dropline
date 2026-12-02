// How fast Spire Nine's new look runs at its worst: a bot match with every mech
// meter full, eight pilots, mechs, blasts and smoke, timed frame by frame on each
// graphics setting (perfPage.ts plays it). Run from the repo root:
//   pnpm perf:spire-nine              all three settings, 30 s of match each
//   pnpm perf:spire-nine high 60      one setting, 60 s
//   pnpm perf:spire-nine low parts    the card's time split by pass and by what is drawn, and what the slow frames did
//   pnpm perf:spire-nine high passes  split by pass only, which disturbs the timing less
// It opens an installed Chrome or Edge without a window (BROWSER=path picks another)
// at 1920 x 1080 on a page of the dev server. Numbers are for this computer only.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const CLIENT = fileURLToPath(new URL('..', import.meta.url));
const SETTINGS = ['high', 'medium', 'low'];
const PORT = 9341;

const args = process.argv.slice(2);
const which = args.filter((a) => SETTINGS.includes(a));
const seconds = Number(args.find((a) => /^\d+$/.test(a)) ?? 30);
const settings = which.length ? which : SETTINGS;
/** `parts`: the card's time split by pass (each timed on its own, so the total runs a little high; frame figures then use that total). */
const parts = args.includes('parts') ? 'true' : args.includes('passes') ? "'passes'" : 'false';

const { env } = process;
const browser = [
  env.BROWSER,
  ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].flatMap((d) => (d ? [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')] : [])),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!browser) throw new Error('No Chrome or Edge found. Set BROWSER to the path of one.');

const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

const server = await createServer({ root: CLIENT, logLevel: 'error', server: { port: 5198, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const page = server.resolvedUrls!.local[0];
const profile = mkdtempSync(join(tmpdir(), 'perf-'));
const child = spawn(
  browser,
  [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-gpu-watchdog',
    '--ignore-gpu-blocklist',
    '--force-high-performance-gpu',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--window-size=1920,1080',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

/** The browser's own remote control: send a command, get its answer. */
async function connect(): Promise<(method: string, params?: object) => Promise<any>> {
  let target: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 100 && !target; i++) {
    await wait(200);
    try {
      target = ((await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[]).find((t) => t.type === 'page');
    } catch {
      // Not up yet.
    }
  }
  if (!target) throw new Error('the browser did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  let id = 0;
  const waiting = new Map<number, (m: any) => void>();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id) waiting.get(m.id)?.(m);
    else if (m.method === 'Runtime.exceptionThrown') console.log(`  page error: ${m.params.exceptionDetails.exception?.description?.split('\n')[0]}`);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log(`  page: ${String(m.params.args[0]?.value ?? m.params.args[0]?.description).split('\n')[0].slice(0, 200)}`);
  };
  return (method, params = {}) =>
    new Promise((ok, no) => {
      const n = ++id;
      waiting.set(n, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
}

const say = (r: any): void => {
  const f = r.frame, ms = (x: any): string => `${x.mean} ms, 99% ${x.p99}, worst ${x.worst}`;
  console.log(`${r.setting.padEnd(7)} ${r.pixels}  ${r.frames} frames  frame ${f.mean} ms  median ${f.p50}  99% ${f.p99}  worst ${f.worst}`);
  console.log(`        processor ${ms(r.cpu)}  card ${ms(r.gpu)}`);
  console.log(`        draws ${r.calls.mean} (most ${r.calls.max})  triangles ${Math.round(r.tris.mean / 1000)}k (most ${Math.round(r.tris.max / 1000)}k)  pilots ${r.pilots} (${r.farGuns} far)  mechs ${r.mechs}  blasts ${r.blasts}`);
  if (r.slow.length) console.log(`        frames over 20 ms (s, processor, card): ${r.slow.map((x: number[]) => x.join(' ')).join(' | ')}`);
  if (r.why.length) console.log(`        in them, calls over 4 ms: ${r.why.join(' | ')}`);
  if (r.parts) console.log(`        card by pass, ms a frame: ${r.parts.map(([k, v]: [string, number]) => `${k} ${v}`).join(', ')}`);
  if (r.spikes.length) console.log(`        card stalls: ${r.spikes.join(' | ')}`);
  if (r.compiled.length) console.log(`        shaders made while playing, for: ${r.compiled.join(' | ')}`);
};

try {
  const send = await connect();
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  const evaluate = async (expression: string): Promise<any> => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const open = async (): Promise<void> => {
    await send('Page.navigate', { url: `${page}?map=spire-nine&look=new&seed=7&meter=1` });
    for (let i = 0; i < 300; i++) {
      await wait(200);
      if (await evaluate('!!window.dropline').catch(() => false)) return;
    }
    throw new Error('the game did not start');
  };
  console.log(`Spire Nine, ${seconds} s of a bot match per setting, 1920 x 1080`);
  for (const s of settings) {
    // Each setting from a fresh page, as a player who picked it would load it.
    await open();
    await evaluate(`window.dropline.settings.set({ graphics: '${s}', autoResolution: false }), 1`);
    await open();
    await wait(3000);
    say(await evaluate(`import('/tools/perfPage.ts').then((m) => m.run(${seconds}, { parts: ${parts} }))`));
  }
} finally {
  const gone = new Promise((ok) => child.once('exit', ok));
  child.kill();
  await Promise.race([gone, wait(5000)]);
  await server.close();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  } catch {
    // Left for the system to clear.
  }
}
process.exit(0);
