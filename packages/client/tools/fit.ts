// Is Spire Nine solid where it looks solid? Casts the same rays through what is
// drawn and through what stops a bullet, from everywhere a player can be.
//
// Two things are wrong: something drawn that nothing stops at (a pilot behind it
// is hidden but can be shot and walked through), and something solid that is not
// drawn (a pilot behind it is in plain view and cannot be hit). A mismatch counts
// when the two surfaces are more than `APART` apart and someone could be in
// between them. Leaves, cables, lights and things too thin to hide behind are not
// looked at.
import * as THREE from 'three';
import { eulerDegToQuat, type MapData } from '@dropline/shared';
import { rng } from '../src/render/world/spireNine/build';
import { Bvh } from './bvh';

/** How far what is drawn may be from what is solid. */
export const APART = 0.4;
/** A stick this thin or a thing this small hides nobody: a pilot is 0.8 m across. */
const STICK = 0.5;
/** Anything round and thinner than a pilot is a cable or a pole. */
const ROUND = 0.75;
const SMALL = 0.8;

/** Solid boxes that are allowed not to look it, and why. */
const EXCEPT: [RegExp, string][] = [
  [/^clip-roof/, 'the closed sky over roofs nobody may stand on, like the walls round the map'],
  [/^jib$/, "the fallen crane's lattice: it stops you at its outline, its middle is open"],
];

type Box = MapData['boxes'][number];
interface Solid {
  id: string;
  p: THREE.Vector3;
  h: THREE.Vector3;
  q: THREE.Quaternion | null;
  inv: THREE.Quaternion | null;
}

/** The map's boxes, with or without the invisible walls round it. */
export function solids(map: MapData, walls = false): Solid[] {
  return map.boxes
    .filter((b: Box) => walls || b.mat !== 'clip' || b.id.startsWith('clip-roof'))
    .map((b: Box) => {
      const e = eulerDegToQuat(b.rot);
      const q = b.rot ? new THREE.Quaternion(e.x, e.y, e.z, e.w) : null;
      return { id: b.id, p: new THREE.Vector3(...b.pos), h: new THREE.Vector3(...b.size).multiplyScalar(0.5), q, inv: q ? q.clone().invert() : null };
    });
}

/** Every triangle of the boxes, with the box it belongs to. */
function boxSoup(all: Solid[]): { tri: number[]; owner: number[] } {
  const tri: number[] = [], owner: number[] = [];
  const v = new THREE.Vector3();
  all.forEach((s, o) => {
    for (let ax = 0; ax < 3; ax++) for (const d of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3;
      const c = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
        const k = [0, 0, 0];
        k[ax] = d;
        k[u] = a * d;
        k[w] = b;
        v.set(k[0] * s.h.x, k[1] * s.h.y, k[2] * s.h.z);
        if (s.q) v.applyQuaternion(s.q);
        v.add(s.p);
        return [v.x, v.y, v.z];
      });
      tri.push(...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]);
      owner.push(o, o);
    }
  });
  return { tri, owner };
}

// ---------------------------------------------------------------- what is drawn

/** Who drew a shape, when `name` is on. */
export interface Seen {
  tri: number[];
  owner: number[];
  by: string[];
  /** Which triangles are of something big enough to hide behind. */
  big: boolean[];
}

/** Runs `build` and keeps every solid shape it draws, at full detail. */
export async function collect(name: boolean): Promise<{ seen: Seen; map: MapData }> {
  const { Mesher } = await import('../src/render/world/spireNine/build');
  const { Kit } = await import('../src/render/world/spireNine/kit');
  const seen: Seen = { tri: [], owner: [], by: [], big: [] };
  const who = new Map<string, number>();
  let round = Infinity;
  const proto = Mesher.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  const was = { raw: proto.raw, rod: proto.rod, tube: proto.tube };
  const kitWas = { window: Kit.prototype.window, glassQuad: Kit.prototype.glassQuad };
  proto.rod = function (this: unknown, ...a: unknown[]) {
    const before = round;
    round = Math.max(a[2] as number, (a[5] as number | undefined) ?? 0);
    was.rod.apply(this, a);
    round = before;
  };
  proto.tube = function (this: unknown, ...a: unknown[]) {
    const before = round;
    round = a[1] as number;
    was.tube.apply(this, a);
    round = before;
  };
  const caller = (): number => {
    let key = 'drawn';
    if (name) {
      const at = (new Error().stack ?? '').split('\n').slice(2).filter((l) => /places[\\/]/.test(l)).map((l) => {
        const m = l.match(/at (?:Object\.)?(\S+) .*?places[\\/](\w+)\.ts:(\d+)/) ?? l.match(/at ()\S*?places[\\/](\w+)\.ts:(\d+)/);
        return m ? `${m[2]}:${m[3]}${m[1] && !m[1].startsWith('fn') ? ` ${m[1]}` : ''}` : l.trim();
      });
      key = at.slice(0, 4).join(' < ') || 'drawn';
    }
    let o = who.get(key);
    if (o === undefined) {
      who.set(key, (o = seen.by.length));
      seen.by.push(key);
    }
    return o;
  };
  const v = new THREE.Vector3();
  proto.raw = function (this: { keep: boolean; matrix: THREE.Matrix4 }, ...a: unknown[]) {
    const [ps, , tri, , levels = 15] = a as [number[][], number[][], number[], unknown, number?];
    was.raw.apply(this, a);
    if (!this.keep || !(levels & 1)) return;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of ps) for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
    const e = this.matrix.elements;
    const size = [0, 1, 2].map((k) => (hi[k] - lo[k]) * Math.hypot(e[k * 4], e[k * 4 + 1], e[k * 4 + 2])).sort((x, y) => x - y);
    const big = round >= ROUND / 2 && size[1] >= STICK && size[2] >= SMALL;
    const o = caller(), flip = this.matrix.determinant() < 0;
    for (let t = 0; t < tri.length; t += 3) {
      for (const k of flip ? [0, 2, 1] : [0, 1, 2]) {
        v.set(...(ps[tri[t + k]] as [number, number, number])).applyMatrix4(this.matrix);
        seen.tri.push(v.x, v.y, v.z);
      }
      seen.owner.push(o);
      seen.big.push(big);
    }
  };
  const quad = (ps: THREE.Vector3[], o: number): void => {
    for (const k of [0, 1, 2, 0, 2, 3]) seen.tri.push(ps[k].x, ps[k].y, ps[k].z);
    seen.owner.push(o, o);
    seen.big.push(true, true);
  };
  Kit.prototype.window = function (...a) {
    kitWas.window.apply(this, a);
    // `face` is the kit's own; a window thrown away has no mesher to keep it.
    const k = this as unknown as { m: { keep: boolean }; face: (c: unknown, yaw: number, w: number, h: number) => { ps: THREE.Vector3[] } };
    if (k.m.keep) quad(k.face(a[0], a[1], a[2], a[3]).ps, caller());
  };
  Kit.prototype.glassQuad = function (...a) {
    kitWas.glassQuad.apply(this, a);
    if ((this.m as unknown as { keep: boolean }).keep) quad(a[0].map((p) => this.m.world(p)), caller());
  };
  try {
    const { buildSpireNine } = await import('./headless');
    const { map } = await buildSpireNine();
    return { seen, map };
  } finally {
    Object.assign(proto, was);
    Object.assign(Kit.prototype, kitWas);
  }
}

// ---------------------------------------------------------------- where players can be

const CELL = 0.5;
const NX = 240, NZ = 320, NY = 56;
const X0 = -60, Z0 = -80;
/** How far up a pilot gets from where they stand: two jumps, a jet and their own height. */
const FLY = 7.8;

/** The places a body can be, half a metre apart: free of solids and reachable from the spawns. */
export class Reach {
  readonly open = new Uint8Array(NX * NY * NZ);
  constructor(all: Solid[], spawns: MapData['spawns']) {
    const full = new Uint8Array(NX * NY * NZ);
    const v = new THREE.Vector3();
    // A body is 0.4 m across and about a metre tall when it slides: the middle of it, then.
    const R = 0.3;
    for (const s of all) {
      const r = s.q ? Math.hypot(s.h.x, s.h.y, s.h.z) : 0;
      const ex = s.q ? [r, r, r] : [s.h.x, s.h.y, s.h.z];
      const a = [0, 1, 2].map((k) => Math.floor((s.p.getComponent(k) - ex[k] - R - [X0, 0, Z0][k]) / CELL));
      const b = [0, 1, 2].map((k) => Math.ceil((s.p.getComponent(k) + ex[k] + R - [X0, 0, Z0][k]) / CELL));
      for (let y = Math.max(0, a[1]); y <= Math.min(NY - 1, b[1]); y++) for (let z = Math.max(0, a[2]); z <= Math.min(NZ - 1, b[2]); z++) for (let x = Math.max(0, a[0]); x <= Math.min(NX - 1, b[0]); x++) {
        v.set(X0 + (x + 0.5) * CELL, (y + 0.5) * CELL, Z0 + (z + 0.5) * CELL).sub(s.p);
        if (s.inv) v.applyQuaternion(s.inv);
        if (Math.abs(v.x) < s.h.x + R && Math.abs(v.y) < s.h.y + 0.15 && Math.abs(v.z) < s.h.z + R) full[(y * NZ + z) * NX + x] = 1;
      }
    }
    // The highest ground within a run-up of every column, so nobody is expected in the open sky.
    const top = new Float32Array(NX * NZ).fill(0);
    const seenAt = this.open;
    const fill = (limit: (x: number, z: number) => number): void => {
      seenAt.fill(0);
      const queue: number[] = [];
      for (const s of spawns) {
        const i = ((Math.floor(1 / CELL) * NZ + Math.floor((s.pos[2] - Z0) / CELL)) * NX) + Math.floor((s.pos[0] - X0) / CELL);
        if (!full[i] && !seenAt[i]) {
          seenAt[i] = 1;
          queue.push(i);
        }
      }
      while (queue.length) {
        const i = queue.pop()!, x = i % NX, z = Math.floor(i / NX) % NZ, y = Math.floor(i / (NX * NZ));
        const go = (X: number, Y: number, Z: number): void => {
          if (X < 0 || Y < 0 || Z < 0 || X >= NX || Y >= NY || Z >= NZ) return;
          const j = (Y * NZ + Z) * NX + X;
          if (full[j] || seenAt[j] || (Y + 0.5) * CELL > limit(X, Z)) return;
          seenAt[j] = 1;
          queue.push(j);
        };
        go(x + 1, y, z);
        go(x - 1, y, z);
        go(x, y + 1, z);
        go(x, y - 1, z);
        go(x, y, z + 1);
        go(x, y, z - 1);
      }
    };
    // Ground found so far gives height, which gives more ground.
    for (let round = 0; round < 4; round++) {
      fill((x, z) => top[z * NX + x] + FLY);
      const stand = new Float32Array(NX * NZ);
      for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) for (let y = NY - 1; y > 0; y--) {
        const i = (y * NZ + z) * NX + x;
        if (seenAt[i] && full[i - NX * NZ]) {
          stand[z * NX + x] = y * CELL;
          break;
        }
      }
      // 7 m sideways while rising, dropping off further away.
      const r = 14;
      for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
        let t = 0;
        for (let c = Math.max(0, z - r); c <= Math.min(NZ - 1, z + r); c += 2) for (let d = Math.max(0, x - r); d <= Math.min(NX - 1, x + r); d += 2) t = Math.max(t, stand[c * NX + d]);
        top[z * NX + x] = t;
      }
    }
  }
  at(x: number, y: number, z: number): boolean {
    const i = Math.floor((x - X0) / CELL), j = Math.floor(y / CELL), k = Math.floor((z - Z0) / CELL);
    return i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ && this.open[(j * NZ + k) * NX + i] === 1;
  }
  /** The middle of every open cell. */
  cells(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.open.length; i++) if (this.open[i]) out.push(i);
    return out;
  }
  spot(i: number): [number, number, number] {
    return [X0 + ((i % NX) + 0.5) * CELL, (Math.floor(i / (NX * NZ)) + 0.5) * CELL, Z0 + ((Math.floor(i / NX) % NZ) + 0.5) * CELL];
  }
}

// ---------------------------------------------------------------- leaves

export interface Hidden {
  share: number;
  at: [number, number, number];
}

/**
 * How much of a standing pilot leaves hide, at worst, from somebody close by:
 * every spot with leaves about, from sixteen sides, level and from above and below.
 */
export function hiddenByLeaves(leaves: { pos: number[]; idx: number[] }, map: MapData): Hidden {
  const tri: number[] = [];
  for (const i of leaves.idx) tri.push(leaves.pos[i * 3], leaves.pos[i * 3 + 1], leaves.pos[i * 3 + 2]);
  const leaf = new Bvh(tri), hit = new Bvh(boxSoup(solids(map)).tri);
  const reach = new Reach(solids(map, true), map.spawns);
  let worst: Hidden = { share: 0, at: [0, 0, 0] };
  for (const i of reach.cells()) {
    const [x, y, z] = reach.spot(i), feet = y - 0.4;
    if (reach.at(x, y - CELL, z) || leaf.near(x, feet + 0.9, z, 2) >= 2) continue;
    for (let k = 0; k < 16; k++) for (const up of [0, 0.35, -0.35]) {
      const a = (k * Math.PI) / 8, dx = Math.cos(a) * Math.cos(up), dy = Math.sin(up), dz = Math.sin(a) * Math.cos(up);
      const body: (readonly [number, number, number])[] = [];
      for (let s = -0.3; s <= 0.31; s += 0.2) for (let h = 0.1; h <= 1.75; h += 0.2) body.push([x - Math.sin(a) * s, feet + h, z + Math.cos(a) * s]);
      const under = body.filter((p) => leaf.look(...p, dx, dy, dz, 6) >= 0);
      if (under.length < body.length * 0.25) continue;
      const clear = (p: (typeof body)[number]): boolean => hit.look(...p, dx, dy, dz, 6) < 0;
      const all = body.filter(clear).length, hid = under.filter(clear).length;
      if (all >= body.length * 0.7 && hid / all > worst.share) worst = { share: hid / all, at: [x, feet, z] };
    }
  }
  return worst;
}

// ---------------------------------------------------------------- the check

export interface Miss {
  kind: 'drawn, not solid' | 'solid, not drawn' | 'inside a shape';
  what: string;
  /** Where the nearer surface is, and how far the other one is from it. */
  at: [number, number, number];
  apart: number;
  from: [number, number, number];
}

export function check(seen: Seen, map: MapData, rays: number, seed = 1): { misses: Miss[]; rays: number; cells: number } {
  const all = solids(map);
  const soup = boxSoup(all);
  const hitTree = new Bvh(soup.tri), anyTree = new Bvh(seen.tri);
  const bigTri: number[] = [], bigOwner: number[] = [];
  for (let t = 0; t < seen.owner.length; t++) if (seen.big[t]) {
    for (let k = 0; k < 9; k++) bigTri.push(seen.tri[t * 9 + k]);
    bigOwner.push(seen.owner[t]);
  }
  const seenTree = new Bvh(bigTri);
  const reach = new Reach(solids(map, true), map.spawns);
  const cells = reach.cells();
  const rand = rng(seed);
  const misses: Miss[] = [];
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const toSolid = (x: number, y: number, z: number): number => {
    let best = Infinity;
    for (const s of all) {
      v.set(x, y, z).sub(s.p);
      if (s.inv) v.applyQuaternion(s.inv);
      w.set(Math.max(0, Math.abs(v.x) - s.h.x), Math.max(0, Math.abs(v.y) - s.h.y), Math.max(0, Math.abs(v.z) - s.h.z));
      best = Math.min(best, w.lengthSq());
    }
    return Math.sqrt(best);
  };
  for (let n = 0; n < rays; n++) {
    const c = reach.spot(cells[Math.floor(rand() * cells.length)]);
    const o = c.map((q) => q + (rand() - 0.5) * 0.3) as [number, number, number];
    const y = rand() * 2 - 1, a = rand() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    const d: [number, number, number] = [r * Math.cos(a), y, r * Math.sin(a)];
    const s = seenTree.look(...o, ...d, 250);
    const sd = s < 0 ? 250 : seenTree.dist, back = s >= 0 && seenTree.back;
    const h = hitTree.look(...o, ...d, 250);
    const hd = h < 0 ? 250 : hitTree.dist;
    const p = (t: number): [number, number, number] => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    if (Math.abs(sd - hd) <= APART) continue;
    // Is there anywhere for someone to be in between?
    const near = Math.min(sd, hd), far = Math.max(sd, hd);
    let someone = false;
    for (let t = near + 0.35; t < far && !someone; t += 0.25) someone = reach.at(...p(t));
    if (!someone) continue;
    const at = p(near);
    const apart = sd < hd ? toSolid(...at) : anyTree.near(...at, 3);
    if (apart <= APART) continue;
    const what = sd < hd ? seen.by[bigOwner[s]] : all[soup.owner[h]].id;
    if (hd < sd && EXCEPT.some(([id]) => id.test(what))) continue;
    misses.push({
      kind: sd < hd ? (back ? 'inside a shape' : 'drawn, not solid') : 'solid, not drawn',
      what,
      at,
      apart,
      from: o,
    });
  }
  return { misses, rays, cells: cells.length };
}
