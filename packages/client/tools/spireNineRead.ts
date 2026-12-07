// Whether Spire Nine's new look hides people: each side's pilot and mech stood at 10,
// 25, 50 and 75 m from fixed spots all over the map, on each graphics setting, and how
// far each stands out from what it covers, in brightness and in colour, as everyone
// and as people with each colour-vision deficiency see it (readPage.ts takes the
// pictures). Run from the repo root:
//   pnpm read:spire-nine               every spot, every setting
//   pnpm read:spire-nine high          one setting
//   pnpm read:spire-nine high avenue   the spots whose name has "avenue" in it
//   pnpm read:spire-nine effects       what enemies make instead: landing zones, lasers, tracers,
//                                      shields, cloaks and bullet holes, against neon and wet ground
//   pnpm read:spire-nine hud           only the HUD's words over white (hudPage.ts), in seconds
// Writes the readings to concepts/shots/readable/<setting>.json (<setting>-effects.json)
// and a picture of each shot beside them. It opens an installed Chrome or Edge without a window
// (BROWSER=path picks another) at 1920 x 1080; without a graphics card it draws in
// software, which takes about an hour for the lot.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openChrome } from './chrome';
import type { Line } from './hudPage';
import type { Reading, Shot, Subject } from './readPage';

const OUT = fileURLToPath(new URL('../concepts/shots/readable/', import.meta.url));
const SETTINGS = ['high', 'medium', 'low'];
const DISTANCES = [10, 25, 50, 75];
const SIDES = ['Corps', 'Z.E.R.O'];

/** Where the eye stands and the way it looks. The map's halves mirror each other north to south. */
export const SPOTS: { name: string; from: [number, number, number]; to: [number, number] }[] = [
  { name: 'Avenue, from the south', from: [3.2, 1.9, 46], to: [-1, 0] },
  { name: 'Avenue, from the north', from: [3.2, 1.9, -46], to: [-1, 0] },
  { name: 'Under the jib', from: [-4.6, 1.9, 20.5], to: [8.5, -8] },
  { name: 'Z.E.R.O ground, to the Line', from: [-1, 1.9, -17], to: [-1.6, -80] },
  { name: 'Corps ground, to the Line', from: [-1, 1.9, 17], to: [-1.6, 80] },
  { name: 'Rail deck', from: [-46.8, 10.2, 37], to: [-51.6, 0] },
  { name: 'Spire, third floor, over the avenue', from: [25.6, 10.8, 6.4], to: [-30, -12] },
  { name: 'Transit Hall', from: [-34, 1.75, 9], to: [-20, -5] },
  { name: 'West street', from: [-57, 1.8, 38], to: [-49, 4] },
  { name: 'Construction yard', from: [34.4, 1.8, 56], to: [33.4, 20] },
];

const args = process.argv.slice(2);
if (args[0] === 'hud') await readHud();
const settings = args.filter((a) => SETTINGS.includes(a));
const words = args.filter((a) => !SETTINGS.includes(a)).map((a) => a.toLowerCase());
const spots = SPOTS.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)));

/** The HUD's words over white, the brightest a sign or the sky gets: each line's contrast, the low ones first. */
async function readHud(): Promise<never> {
  const chrome = await openChrome(1920, 1080);
  try {
    const { evaluate } = chrome;
    const page = "import('/tools/hudPage.ts')";
    await chrome.open('?map=spire-nine&look=new&seed=7');
    await evaluate(`${page}.then((m) => m.prepare('#ffffff'))`);
    await evaluate(`${page}.then((m) => m.letters(true))`);
    const withLetters = await chrome.capture();
    await evaluate(`${page}.then((m) => m.letters(false))`);
    const withoutLetters = await chrome.capture();
    const lines: Line[] = await evaluate(`${page}.then((m) => m.measure(${JSON.stringify(withLetters)}, ${JSON.stringify(withoutLetters)}))`);
    lines.sort((a, b) => a.ratio - b.ratio);
    // WCAG: 4.5 for text, 3 for large text (24 px, or 18.7 px bold; the HUD's large type is bold).
    for (const l of lines) console.log(`${l.ratio.toFixed(2).padStart(6)}  ${l.ratio >= (l.size >= 18.7 ? 3 : 4.5) ? 'pass' : 'FAIL'}  ${String(l.size).padStart(4)} px  ${l.text}`);
  } finally {
    await chrome.close();
  }
  process.exit(0);
}

/** What a thing an enemy makes is measured against, and from how far. */
const EFFECT_SPOTS = ['Z.E.R.O ground, to the Line', 'Avenue, from the north', 'Avenue, from the south'];
const EFFECTS: [Subject, number][] = [
  ['drop ring', 25],
  ['laser', 25],
  ['locked laser', 25],
  ['tracer', 25],
  ['shield', 25],
  ['cloak', 25],
  ['moving cloak', 25],
  ['bullet holes', 8],
  ['craters', 15],
];

interface Row {
  setting: string;
  spot: string;
  dist: number;
  subject: Subject;
  team: number;
  reading: Reading;
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const effects = words[0] === 'effects';
const jobs: { spot: (typeof SPOTS)[number]; dist: number; subject: Subject }[] = effects
  ? SPOTS.filter((s) => EFFECT_SPOTS.includes(s.name)).flatMap((spot) => EFFECTS.map(([subject, dist]) => ({ spot, dist, subject })))
  : spots.flatMap((spot) => DISTANCES.flatMap((dist) => (['pilot', 'mech'] as const).map((subject) => ({ spot, dist, subject }))));

const rows: Row[] = [];
const chrome = await openChrome(1920, 1080);
try {
  const { evaluate } = chrome;
  for (const setting of settings.length ? settings : SETTINGS) {
    await chrome.open('?map=spire-nine&look=new&seed=7');
    await evaluate(`window.dropline.settings.set({ graphics: '${setting}', autoResolution: false }), 1`);
    await chrome.open('?map=spire-nine&look=new&seed=7');
    for (const team of [0, 1]) {
      await evaluate(`import('/tools/readPage.ts').then((m) => m.begin(${team}))`);
      for (const { spot, dist, subject } of jobs) {
        const shot: Shot = { from: spot.from, to: spot.to, dist, subject, team, turn: 0, picture: true };
        const reading: Reading = await evaluate(`import('/tools/readPage.ts').then((m) => m.shoot(${JSON.stringify(shot)}))`);
        rows.push({ setting, spot: spot.name, dist, subject, team, reading });
        const s = reading.seen;
        console.log(`${setting.padEnd(7)} ${spot.name.padEnd(36)} ${String(dist).padStart(2)} m  ${SIDES[team].padEnd(8)} ${subject.padEnd(12)} ${reading.skip ?? `${String(reading.pixels).padStart(7)} px  ratio ${s!.normal.ratio.toFixed(2)}  dE ${s!.normal.dE.toFixed(1)}  worst dE ${Math.min(...Object.values(s!).map((x) => x.dE)).toFixed(1)}`}`);
      }
    }
  }
} finally {
  await chrome.close();
}

mkdirSync(OUT, { recursive: true });
for (const r of rows) {
  if (!r.reading.picture) continue;
  const name = `${r.setting}-${slug(r.spot)}-${r.dist}-${slug(SIDES[r.team])}-${slug(r.subject)}.jpg`;
  writeFileSync(`${OUT}${name}`, Buffer.from(r.reading.picture.split(',')[1], 'base64'));
  r.reading.picture = name;
}
// One file a setting, so that runs of different settings can go side by side.
for (const setting of new Set(rows.map((r) => r.setting))) {
  writeFileSync(`${OUT}${setting}${effects ? '-effects' : ''}.json`, JSON.stringify(rows.filter((r) => r.setting === setting), null, 1));
}
console.log(`Readings and pictures in ${OUT}`);
process.exit(0);
