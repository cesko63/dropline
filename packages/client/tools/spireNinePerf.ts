// How fast Spire Nine's new look runs at its worst: a bot match with every mech
// meter full, eight pilots, mechs, blasts and smoke, timed frame by frame on each
// graphics setting (perfPage.ts plays it). Run from the repo root:
//   pnpm perf:spire-nine              all three settings, 30 s of match each
//   pnpm perf:spire-nine high 60      one setting, 60 s
//   pnpm perf:spire-nine low parts    the card's time split by pass and by what is drawn, and what the slow frames did
//   pnpm perf:spire-nine high passes  split by pass only, which disturbs the timing less
// It opens an installed Chrome or Edge without a window (BROWSER=path picks another)
// at 1920 x 1080 on a page of the dev server. Numbers are for this computer only.
import { openChrome, wait } from './chrome';

const SETTINGS = ['high', 'medium', 'low'];

const args = process.argv.slice(2);
const which = args.filter((a) => SETTINGS.includes(a));
const seconds = Number(args.find((a) => /^\d+$/.test(a)) ?? 30);
const settings = which.length ? which : SETTINGS;
/** `parts`: the card's time split by pass (each timed on its own, so the total runs a little high; frame figures then use that total). */
const parts = args.includes('parts') ? 'true' : args.includes('passes') ? "'passes'" : 'false';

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

const chrome = await openChrome(1920, 1080);
try {
  const { evaluate } = chrome;
  const open = (): Promise<void> => chrome.open(`?map=spire-nine&look=new&seed=7&meter=1`);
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
  await chrome.close();
}
process.exit(0);
