// Makes Spire Nine's sight table: which blocks of the map can be seen from where.
// Run from the repo root: pnpm sight:spire-nine (again whenever the map's shapes change; a test says so).
//
// From many places in every cell it looks at points on every block not seen yet,
// and around in all directions; whatever a look lands on is seen. Solids stand in
// the way, leaves, glass and glowing things do not. A gap too small to be found
// from one cell is mostly found from the next, so a cell also draws what its
// neighbours see.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { Bvh } from './bvh';
import { buildSpireNine } from './headless';

const { kit, map } = await buildSpireNine();
const { piecesOf, printPieces } = await import('../src/render/world/spireNine/pieces');
const { rng } = await import('../src/render/world/spireNine/build');
const { CELL, FLOORS, NX, NZ, X0, Z0 } = await import('../src/render/world/spireNine/sight');

const start = performance.now();
const { solid, leaf, glow } = piecesOf(kit);
const all = [...solid, ...leaf, ...glow];
const ids = [...new Set(all.flatMap((p) => p.at).filter((a) => a.block.near).map((a) => a.block.id))].sort();
const bit = new Map(ids.map((id, i) => [id, i]));
const rand = rng(9);

// Every solid triangle in the world, with the block it is drawn with.
const tri: number[] = [], owner: number[] = [];
// Points to look at, for every block.
const pool: number[][] = ids.map(() => []);
const v = new THREE.Vector3();
for (const p of all) {
  // Rounded edges hide nothing a plain box does not.
  const g = solid.includes(p) ? p.levels[1] ?? p.levels[0] : p.levels[0];
  if (!g) continue;
  const pos = g.getAttribute('position'), idx = g.index!.array;
  for (const a of p.at) {
    const b = bit.get(a.block.id) ?? -1;
    for (let t = 0; t < idx.length; t += 3) {
      const c: number[] = [];
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx[t + k]).applyMatrix4(a.matrix);
        c.push(v.x, v.y, v.z);
      }
      if (solid.includes(p)) {
        tri.push(...c);
        owner.push(b);
      }
      if (b < 0) continue;
      const ux = c[3] - c[0], uy = c[4] - c[1], uz = c[5] - c[2], wx = c[6] - c[0], wy = c[7] - c[1], wz = c[8] - c[2];
      const area = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
      // A point for every 2 m² and at least one for every few small triangles.
      for (let n = area / 2 + 0.2; n > 0; n--) {
        if (n < 1 && rand() > n) break;
        let s = rand(), r = rand();
        if (s + r > 1) [s, r] = [1 - s, 1 - r];
        pool[b].push(c[0] + ux * s + wx * r, c[1] + uy * s + wy * r, c[2] + uz * s + wz * r);
      }
    }
  }
}
console.log(`${owner.length} triangles, ${ids.length} blocks, ${pool.reduce((s, p) => s + p.length / 3, 0)} points to look at`);
const bvh = new Bvh(tri);
console.log(`tree in ${((performance.now() - start) / 1000).toFixed(1)} s`);

// ---------------------------------------------------------------- looking around

/** No eye is inside these. */
const walls = (map.boxes as { pos: number[]; size: number[]; rot?: number[] }[])
  .filter((b) => !b.rot)
  .map((b) => [0, 1, 2].flatMap((a) => [b.pos[a] - b.size[a] / 2 + 0.02, b.pos[a] + b.size[a] / 2 - 0.02]));
const inside = (x: number, y: number, z: number): boolean => walls.some((w) => x > w[0] && x < w[1] && y > w[2] && y < w[3] && z > w[4] && z < w[5]);

/** Looks at points of each block from each place, and around. */
const AT = 10, AROUND = 120;
/** Places to look from, along a cell and up a floor; they reach a little outside it. */
const ALONG = 7, UP = 4, OVER = 0.75;
const cells: string[] = [];
let rays = 0;
for (let f = 0; f + 1 < FLOORS.length; f++) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
  const seen = new Uint8Array(ids.length);
  let eyes = 0;
  for (let a = 0; a < ALONG; a++) for (let b = 0; b < ALONG; b++) for (let c = 0; c < UP; c++) {
    const along = (n: number, of: number, lo: number, size: number): number => lo - OVER + ((n + 0.15 + 0.7 * rand()) / of) * (size + OVER * 2);
    const x = along(a, ALONG, X0 + i * CELL, CELL), z = along(b, ALONG, Z0 + k * CELL, CELL);
    const y = Math.max(0.25, along(c, UP, FLOORS[f], FLOORS[f + 1] - FLOORS[f]));
    if (inside(x, y, z)) continue;
    eyes++;
    for (let t = 0; t < ids.length; t++) {
      const pts = pool[t];
      for (let n = 0; n < AT && !seen[t]; n++) {
        const p = Math.floor(rand() * (pts.length / 3)) * 3;
        const dx = pts[p] - x, dy = pts[p + 1] - y, dz = pts[p + 2] - z, d = Math.hypot(dx, dy, dz);
        if (d < 0.3) {
          seen[t] = 1;
          break;
        }
        rays++;
        const h = bvh.look(x, y, z, dx / d, dy / d, dz / d, d);
        // Small things are laid over what is behind them, so near enough is there.
        if (h < 0 || bvh.dist > d - 0.3) seen[t] = 1;
        if (h >= 0 && owner[h] >= 0) seen[owner[h]] = 1;
      }
    }
    for (let n = 0; n < AROUND; n++) {
      const u = rand() * 2 - 1, w = rand() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      rays++;
      const h = bvh.look(x, y, z, r * Math.cos(w), u, r * Math.sin(w), 400);
      if (h >= 0 && owner[h] >= 0) seen[owner[h]] = 1;
    }
  }
  if (!eyes) {
    cells.push('');
    continue;
  }
  let hex = '';
  for (let t = 0; t < ids.length; t += 4) hex += (seen[t] | ((seen[t + 1] ?? 0) << 1) | ((seen[t + 2] ?? 0) << 2) | ((seen[t + 3] ?? 0) << 3)).toString(16);
  cells.push(hex);
  if (i === NX - 1) console.log(`floor ${f}, row ${k}: ${(rays / 1e6).toFixed(1)} M looks, ${((performance.now() - start) / 1000).toFixed(0)} s`);
}
const shared = cells.map((hex, n) => {
  if (hex === '') return '';
  const f = Math.floor(n / (NX * NZ)), k = Math.floor(n / NX) % NZ, i = n % NX;
  const out = [...hex].map((h) => parseInt(h, 16));
  for (let df = -1; df <= 1; df++) for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
    const F = f + df, Y = k + dk, X = i + di;
    if (F < 0 || Y < 0 || X < 0 || F >= FLOORS.length - 1 || Y >= NZ || X >= NX || (df && (dk || di))) continue;
    [...cells[(F * NZ + Y) * NX + X]].forEach((h, d) => (out[d] |= parseInt(h, 16)));
  }
  return out.map((h) => h.toString(16)).join('');
});
const part = shared.filter((h) => h).map((hex) => [...hex].reduce((s, h) => s + parseInt(h, 16).toString(2).replaceAll('0', '').length, 0) / ids.length);
part.sort((a, b) => a - b);
console.log(`${part.length} cells: ${(part.reduce((s, n) => s + n, 0) / part.length * 100).toFixed(0)}% of the blocks to be seen from a cell (median ${(part[part.length >> 1] * 100).toFixed(0)}%, least ${(part[0] * 100).toFixed(0)}%)`);
const json = JSON.stringify({ print: printPieces(all), blocks: ids, cells: shared });
writeFileSync(new URL('../src/render/world/spireNine/sightTable.json', import.meta.url), json + '\n');
console.log(`${(json.length / 1024).toFixed(1)} KB`);
