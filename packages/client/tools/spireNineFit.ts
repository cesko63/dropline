// Lists where Spire Nine looks solid and is not, or is solid and does not look it.
// Run from the repo root: pnpm fit:spire-nine [rays]
import { check, collect, type Miss } from './fit';

const rays = Number(process.argv[2] ?? 1_000_000);
const t0 = performance.now();
const { seen, map } = await collect(true);
console.log(`${seen.owner.length} triangles drawn, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
const r = check(seen, map, rays);
const by = new Map<string, Miss[]>();
for (const m of r.misses) {
  const k = `${m.kind}: ${m.what}`;
  by.set(k, [...(by.get(k) ?? []), m]);
}
const list = [...by].sort((a, b) => b[1].length - a[1].length);
for (const [k, ms] of list) {
  const lo = [0, 1, 2].map((a) => Math.min(...ms.map((m) => m.at[a])).toFixed(1)), hi = [0, 1, 2].map((a) => Math.max(...ms.map((m) => m.at[a])).toFixed(1));
  const ap = ms.map((m) => m.apart).sort((a, b) => a - b);
  console.log(`${String(ms.length).padStart(6)}  ${k}\n        x ${lo[0]}..${hi[0]}  y ${lo[1]}..${hi[1]}  z ${lo[2]}..${hi[2]}  apart ${ap[ap.length >> 1].toFixed(2)}, at most ${ap[ap.length - 1].toFixed(2)}`);
}
console.log(`${r.misses.length} of ${r.rays} rays miss, ${list.length} kinds; ${r.cells} places to be; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
