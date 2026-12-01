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
const T = Float32Array.from(tri), N = owner.length;
console.log(`${N} triangles, ${ids.length} blocks, ${pool.reduce((s, p) => s + p.length / 3, 0)} points to look at`);

// ---------------------------------------------------------------- a tree of boxes

const order = Uint32Array.from({ length: N }, (_, i) => i);
const mid = new Float32Array(N * 3);
for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) mid[i * 3 + a] = (T[i * 9 + a] + T[i * 9 + 3 + a] + T[i * 9 + 6 + a]) / 3;
const box: number[] = [], kid: number[] = [], count: number[] = [];
function node(from: number, to: number): number {
  const id = kid.length;
  kid.push(0);
  count.push(0);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], cl = [...lo], ch = [...hi];
  for (let i = from; i < to; i++) {
    const t = order[i] * 9;
    for (let a = 0; a < 3; a++) {
      for (let k = a; k < 9; k += 3) {
        lo[a] = Math.min(lo[a], T[t + k]);
        hi[a] = Math.max(hi[a], T[t + k]);
      }
      cl[a] = Math.min(cl[a], mid[order[i] * 3 + a]);
      ch[a] = Math.max(ch[a], mid[order[i] * 3 + a]);
    }
  }
  box.push(...lo, ...hi);
  const ext = [0, 1, 2].map((a) => ch[a] - cl[a]), ax = ext.indexOf(Math.max(...ext));
  if (to - from <= 4 || ext[ax] < 1e-6) {
    kid[id] = from;
    count[id] = to - from;
    return id;
  }
  // Best of 12 cuts across the longest axis by area times triangles.
  const bins = 12;
  const n = new Array(bins).fill(0), bl = Array.from({ length: bins }, () => [Infinity, Infinity, Infinity]), bh = Array.from({ length: bins }, () => [-Infinity, -Infinity, -Infinity]);
  const at = (i: number): number => Math.min(bins - 1, Math.floor(((mid[order[i] * 3 + ax] - cl[ax]) / ext[ax]) * bins));
  for (let i = from; i < to; i++) {
    const b = at(i), t = order[i] * 9;
    n[b]++;
    for (let k = 0; k < 9; k++) {
      bl[b][k % 3] = Math.min(bl[b][k % 3], T[t + k]);
      bh[b][k % 3] = Math.max(bh[b][k % 3], T[t + k]);
    }
  }
  const cost = (b0: number, b1: number): number => {
    const l = [Infinity, Infinity, Infinity], h = [-Infinity, -Infinity, -Infinity];
    let c = 0;
    for (let b = b0; b < b1; b++) {
      c += n[b];
      for (let a = 0; a < 3; a++) {
        l[a] = Math.min(l[a], bl[b][a]);
        h[a] = Math.max(h[a], bh[b][a]);
      }
    }
    if (!c) return 0;
    const d = [h[0] - l[0], h[1] - l[1], h[2] - l[2]];
    return c * (d[0] * d[1] + d[1] * d[2] + d[2] * d[0]);
  };
  let best = 1, least = Infinity;
  for (let c = 1; c < bins; c++) {
    const s = cost(0, c) + cost(c, bins);
    if (s < least) [best, least] = [c, s];
  }
  let m = from;
  for (let i = from; i < to; i++) if (at(i) < best) {
    const o = order[i];
    order[i] = order[m];
    order[m++] = o;
  }
  if (m === from || m === to) m = (from + to) >> 1;
  node(from, m);
  kid[id] = node(m, to);
  return id;
}
node(0, N);
const B = Float32Array.from(box), K = Uint32Array.from(kid), C = Uint32Array.from(count);
console.log(`tree of ${K.length} in ${((performance.now() - start) / 1000).toFixed(1)} s`);

const stack = new Int32Array(256);
/** The nearest triangle in the way within `far`, or -1. */
let hitAt = 0;
function look(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  let found = -1, top = 0;
  stack[top++] = 0;
  while (top) {
    const n = stack[--top], b = n * 6;
    const x0 = (B[b] - ox) * ix, x1 = (B[b + 3] - ox) * ix, y0 = (B[b + 1] - oy) * iy, y1 = (B[b + 4] - oy) * iy, z0 = (B[b + 2] - oz) * iz, z1 = (B[b + 5] - oz) * iz;
    const t0 = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), t1 = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), far);
    if (!(t0 <= t1)) continue;
    if (!C[n]) {
      // The nearer side first, by where the far one's box starts along the ray.
      const p = n + 1, q = K[n];
      const pm = (B[p * 6] + B[p * 6 + 3]) * dx + (B[p * 6 + 1] + B[p * 6 + 4]) * dy + (B[p * 6 + 2] + B[p * 6 + 5]) * dz;
      const qm = (B[q * 6] + B[q * 6 + 3]) * dx + (B[q * 6 + 1] + B[q * 6 + 4]) * dy + (B[q * 6 + 2] + B[q * 6 + 5]) * dz;
      if (pm < qm) {
        stack[top++] = q;
        stack[top++] = p;
      } else {
        stack[top++] = p;
        stack[top++] = q;
      }
      continue;
    }
    for (let i = K[n]; i < K[n] + C[n]; i++) {
      const t = order[i] * 9;
      const ax = T[t + 3] - T[t], ay = T[t + 4] - T[t + 1], az = T[t + 5] - T[t + 2], cx = T[t + 6] - T[t], cy = T[t + 7] - T[t + 1], cz = T[t + 8] - T[t + 2];
      const px = dy * cz - dz * cy, py = dz * cx - dx * cz, pz = dx * cy - dy * cx;
      const det = ax * px + ay * py + az * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = ox - T[t], sy = oy - T[t + 1], sz = oz - T[t + 2];
      const u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax;
      const w = (dx * qx + dy * qy + dz * qz) / det;
      if (w < 0 || u + w > 1) continue;
      const d = (cx * qx + cy * qy + cz * qz) / det;
      if (d > 1e-3 && d < far) {
        far = d;
        found = order[i];
      }
    }
  }
  hitAt = far;
  return found;
}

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
        const h = look(x, y, z, dx / d, dy / d, dz / d, d);
        // Small things are laid over what is behind them, so near enough is there.
        if (h < 0 || hitAt > d - 0.3) seen[t] = 1;
        if (h >= 0 && owner[h] >= 0) seen[owner[h]] = 1;
      }
    }
    for (let n = 0; n < AROUND; n++) {
      const u = rand() * 2 - 1, w = rand() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      rays++;
      const h = look(x, y, z, r * Math.cos(w), u, r * Math.sin(w), 400);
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
