// An installed Chrome or Edge without a window, on a page of the dev server, for the
// tools that measure the game in a real browser (spireNinePerf.ts, spireNineRead.ts).
// BROWSER=path picks another browser. Without a graphics card it draws in software.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const CLIENT = fileURLToPath(new URL('..', import.meta.url));

export const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

export interface Chrome {
  /** The dev server's address, ending in a slash. */
  page: string;
  /** Run an expression in the page and return its value (awaited). */
  evaluate: (expression: string) => Promise<any>;
  /** Open the game at `query` and wait until it is up. */
  open: (query: string) => Promise<void>;
  /** The page as it is on screen, as a PNG data URL. */
  capture: () => Promise<string>;
  close: () => Promise<void>;
}

function findBrowser(): string {
  const { env } = process;
  const browser = [
    env.BROWSER,
    ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].flatMap((d) => (d ? [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')] : [])),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => p && existsSync(p));
  if (!browser) throw new Error('No Chrome or Edge found. Set BROWSER to the path of one.');
  return browser;
}

/** The browser's own remote control: send a command, get its answer. It writes its port into `profile` once it is up. */
async function connect(profile: string): Promise<(method: string, params?: object) => Promise<any>> {
  let target: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 100 && !target; i++) {
    await wait(200);
    try {
      const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      target = ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[]).find((t) => t.type === 'page');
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

/** Start the dev server and a browser at `width` x `height` on it. */
export async function openChrome(width: number, height: number): Promise<Chrome> {
  // Free ports for the server and the browser, so that several can run at once.
  const server = await createServer({ root: CLIENT, logLevel: 'error', server: { port: 5198, strictPort: false, host: '127.0.0.1', hmr: false, watch: null } });
  await server.listen();
  const page = server.resolvedUrls!.local[0];
  const profile = mkdtempSync(join(tmpdir(), 'chrome-'));
  const child = spawn(
    findBrowser(),
    [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-gpu-watchdog',
      '--ignore-gpu-blocklist',
      '--force-high-performance-gpu',
      // Lets a computer without a graphics card draw in software (slowly) rather than not at all.
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      `--window-size=${width},${height}`,
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      // Chrome will not start as root (a container) with its sandbox.
      ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const close = async (): Promise<void> => {
    const gone = new Promise((ok) => child.once('exit', ok));
    child.kill();
    await Promise.race([gone, wait(5000)]);
    await server.close();
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      // Left for the system to clear.
    }
  };
  try {
    const send = await connect(profile);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const evaluate = async (expression: string): Promise<any> => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const open = async (query: string): Promise<void> => {
      await send('Page.navigate', { url: `${page}${query}` });
      for (let i = 0; i < 1500; i++) {
        await wait(200);
        if (await evaluate('!!window.dropline').catch(() => false)) return;
      }
      throw new Error('the game did not start');
    };
    const capture = async (): Promise<string> => `data:image/png;base64,${(await send('Page.captureScreenshot', { format: 'png' })).data}`;
    return { page, evaluate, open, capture, close };
  } catch (err) {
    await close();
    throw err;
  }
}
