import * as THREE from 'three';
import { Mesher, rng, type Mat } from '../build';
import type { Kit } from '../kit';
import { hazard } from './avenue';
import { P, Z } from './paint';
import * as X from './props';

/**
 * Z.E.R.O's end of the map: one raw concrete complex grown over the
 * Line and round the spawn yard. Same boxes as in the game; whatever reaches out
 * further than a hand does so above head height or outside the map.
 */

type Pt = [number, number];
const WHITE = '#dfe8ff';
const F = -56.5, B = -57.5, E = -80;

// ---------------------------------------------------------------- keeping the rest of the map as it was

/** Takes `n` throws of the shared dice, so whatever is built afterwards stays the same. */
export function skip(k: Kit, n: number): void {
  for (let i = 0; i < n; i++) k.r();
}
/** Runs `fn` for its dice only; what it draws is thrown away. */
export function unseen(k: Kit, fn: () => void): void {
  const nul = { count: 0, vert() {}, quad() {}, idx: { push() {} } };
  const swap: Record<string, unknown> = { m: new Mesher(false), vox: { box() {} }, lamps: [] };
  for (const q of ['glow', 'win', 'decals', 'neons', 'holos', 'glasses', 'leaves', 'cones', 'puffs', 'towers']) swap[q] = nul;
  const o = k as unknown as Record<string, unknown>, keep: Record<string, unknown> = {};
  for (const q in swap) {
    keep[q] = o[q];
    o[q] = swap[q];
  }
  fn();
  Object.assign(o, keep);
}
/** Runs `fn` with its own dice. */
function own(k: Kit, seed: number, fn: () => void): void {
  const o = k as unknown as { seed: number }, r = k.r, s = o.seed;
  k.r = rng(seed);
  fn();
  k.r = r;
  o.seed = s;
}

// ---------------------------------------------------------------- parts, all on a face: u along, y up, z out

const onF = (k: Kit, side: 'front' | 'back' | 'end' | 'west' | 'east', along: number, fn: () => void): void => {
  if (side === 'front') X.onFace(k, 'z', F, 1, along, 0, fn);
  else if (side === 'back') X.onFace(k, 'z', B, -1, along, 0, fn);
  else if (side === 'end') X.onFace(k, 'z', E, 1, along, 0, fn);
  else X.onFace(k, 'x', side === 'west' ? -60 : 60, side === 'west' ? 1 : -1, along, 0, fn);
};

/** An (out, up) section pushed along u. */
function lip(k: Kit, u0: number, u1: number, poly: Pt[], a: Mat): void {
  const h = Math.abs(u1 - u0) / 2;
  k.m.at((u0 + u1) / 2, 0, 0, () => k.m.prism(poly, -h, h, a), -Math.PI / 2);
}

/** Great cast panels at street level, a plinth under them. */
function panels(k: Kit, u0: number, u1: number, h = 6.9, step = 2.4, deep = 1, keep: number[] = []): void {
  const m = k.m, n = Math.max(1, Math.round((u1 - u0) / step)), w = (u1 - u0) / n;
  m.box(u0, 0, 0, u1, 0.5, 0.36 * deep, Z.dark, 0.05);
  for (let i = 0; i < n; i++) {
    const a = u0 + i * w + 0.04, b = u0 + (i + 1) * w - 0.04, q = k.r();
    const d = [0.12, 0.22, 0.32][Math.floor(k.r() * 3)] * deep;
    m.box(a, 0.5, -0.02, b, h, d, q < 0.22 ? Z.pale : Z.wall, 0.035);
    if (q > 0.84 && w > 1.6 && !keep.some((u) => u + 1.2 > a && u - 1.2 < b)) {
      // A louvre set in the panel.
      m.box(a + 0.4, 2.3, d, b - 0.4, 4.3, d + 0.02, Z.deep, 0);
      for (let y = 2.4; y < 4.25; y += 0.22) m.box(a + 0.42, y, d, b - 0.42, y + 0.12, d + 0.06, Z.steel, 0.01);
    }
  }
}

/** A gap full of cold light along the wall. */
function seam(k: Kit, u0: number, u1: number, y: number, z: number, hex = WHITE, kk = 9, power = 6): void {
  k.m.box(u0, y - 0.12, 0, u1, y + 0.16, z - 0.04, Z.deep, 0);
  const n = Math.max(1, Math.round((u1 - u0) / 3)), w = (u1 - u0) / n;
  for (let i = 0; i < n; i++) k.glowBox(u0 + i * w + 0.12, y - 0.04, z - 0.04, u0 + (i + 1) * w - 0.12, y + 0.04, z, hex, kk, k.r() < 0.08 ? 0.85 : 0);
  k.stripLamps([u0, y - 0.3, z + 0.9], [u1, y - 0.3, z + 0.9], hex, power, 12, 4);
}

interface Cells {
  nx: number;
  ny: number;
  front: number;
  d?: number;
  lit?: number;
  blank?: number;
  fin?: number;
}
/** A grid of identical deep cells, each with a sloped sill and one window. */
function cells(k: Kit, u0: number, u1: number, y0: number, y1: number, o: Cells): void {
  const m = k.m, cw = (u1 - u0) / o.nx, ch = (y1 - y0) / o.ny, z1 = o.front, z0 = z1 - (o.d ?? 1.1), ft = o.fin ?? 0.34, st = 0.46;
  m.box(u0, y0, z0 - 0.3, u1, y1, z0, Z.deep, 0);
  for (let j = 0; j <= o.ny; j++) m.box(u0, y0 + j * ch - st / 2, z0, u1, y0 + j * ch + st / 2, z1 + (j === o.ny ? 0.14 : 0.05), Z.pale, 0.05);
  for (let i = 0; i <= o.nx; i++) m.box(u0 + i * cw - ft / 2, y0, z0, u0 + i * cw + ft / 2, y1, z1 - 0.07, Z.wall, 0.04);
  for (let j = 0; j < o.ny; j++) {
    const yb = y0 + j * ch + st / 2, wh = ch - st - 0.85;
    lip(k, u0, u1, [[z0, yb], [z1 - 0.2, yb], [z0, yb + 0.85]], Z.smooth);
    for (let i = 0; i < o.nx; i++) {
      const u = u0 + (i + 0.5) * cw, ww = cw - ft - 0.16, q = k.r();
      if (q < (o.blank ?? 0.1)) {
        m.box(u - cw / 2 + ft / 2, yb, z0, u + cw / 2 - ft / 2, yb + ch - st, z1 - 0.26 - k.r() * 0.2, Z.wall, 0.03);
        continue;
      }
      k.window([u, yb + 0.85 + wh / 2, z0 + 0.02], 0, ww, wh, 0, '#8a97a5');
      m.box(u - 0.035, yb + 0.6, z0, u + 0.035, yb + ch - st, z0 + 0.1, Z.steel, 0);
      if (k.r() < (o.lit ?? 0.2)) {
        const red = k.r() < 0.6;
        k.glowBox(u - ww * 0.42, yb + ch - st - 0.16, z0 + 0.12, u + ww * 0.42, yb + ch - st - 0.1, z0 + 0.2, red ? X.CRIMSON : WHITE, red ? 7 : 8, k.r() < 0.12 ? 0.82 : 0);
        if (k.r() < 0.4) k.lamp([u, yb + ch * 0.6, z0 + 0.8], red ? X.CRIMSON : WHITE, 1.1, 5);
      }
    }
  }
}

/** A long slot of dark glass between a hood and a sill. */
function ribbon(k: Kit, u0: number, u1: number, y0: number, y1: number, z: number, hex: string | null = null): void {
  const m = k.m, n = Math.max(1, Math.round((u1 - u0) / 2.2)), w = (u1 - u0) / n;
  m.box(u0, y0, z, u1, y1, z + 0.02, Z.deep, 0);
  lip(k, u0 - 0.2, u1 + 0.2, [[z, y1], [z + 0.85, y1 + 0.25], [z + 0.85, y1 + 0.7], [z, y1 + 0.95]], Z.pale);
  lip(k, u0 - 0.2, u1 + 0.2, [[z, y0], [z, y0 - 0.5], [z + 0.36, y0 - 0.5], [z + 0.36, y0 - 0.25]], Z.smooth);
  for (let i = 0; i < n; i++) {
    const u = u0 + (i + 0.5) * w;
    k.window([u, (y0 + y1) / 2, z + 0.03], 0, w - 0.16, y1 - y0, 0, '#7d8794');
    m.box(u - w / 2 - 0.08, y0, z, u - w / 2 + 0.08, y1, z + 0.3, Z.wall, 0.02);
  }
  m.box(u1 - 0.08, y0, z, u1 + 0.08, y1, z + 0.3, Z.wall, 0.02);
  if (hex) {
    k.glowBox(u0 + 0.1, y1 - 0.1, z + 0.06, u1 - 0.1, y1 - 0.04, z + 0.14, hex, 7);
    k.stripLamps([u0, y0, z + 1.2], [u1, y0, z + 1.2], hex, 2.4, 9, 5);
  }
}

/** Blade fins that lean out as they rise. */
function fins(k: Kit, u0: number, u1: number, n: number, poly: Pt[], t: number, a: Mat = Z.wall): void {
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) / n) * (u1 - u0);
    lip(k, u - t / 2, u + t / 2, poly, a);
  }
}

/** Facets cast into a wall, every peak pushed off its middle. */
function facets(k: Kit, u0: number, u1: number, y0: number, y1: number, z: number, nx: number, ny: number, d: number, a: Mat): void {
  const cw = (u1 - u0) / nx, ch = (y1 - y0) / ny;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const u = u0 + (i + 0.5) * cw, y = y0 + (j + 0.5) * ch, s = (i + j) % 2 ? 1 : -1;
    k.m.at(u, y, z, () => k.m.frustum(0, 0, 0, cw - 0.06, ch - 0.06, d * (0.55 + 0.45 * k.r()), cw * 0.1, ch * 0.1, a, s * cw * 0.26, (j % 2 ? 1 : -1) * ch * 0.22), 0, Math.PI / 2);
  }
}

/** A letter cut from strokes, bottom left at the origin, standing `d` off the wall; a line of light behind its edge. */
function letter(k: Kit, ch: 'Z' | 'E' | 'R' | 'O', w: number, h: number, t: number, z: number, d: number, a: Mat, hex: string | null): void {
  const bars: [number, number, number, number][] = [];
  const polys: Pt[][] = [];
  if (ch === 'Z') {
    bars.push([0, h - t, w, h], [0, 0, w, t]);
    polys.push([[0, t], [t * 1.35, t], [w, h - t], [w - t * 1.35, h - t]]);
  } else if (ch === 'E') bars.push([0, 0, t, h], [t, h - t, w, h], [t, 0, w, t], [t, (h - t) / 2, w * 0.82, (h + t) / 2]);
  else if (ch === 'R') {
    bars.push([0, 0, t, h], [t, h - t, w, h], [w - t, h * 0.42, w, h - t], [t, h * 0.42, w - t, h * 0.42 + t]);
    polys.push([[w - t * 1.15, 0], [w, 0], [w * 0.56 + t * 0.3, h * 0.42], [w * 0.56 - t * 0.85, h * 0.42]]);
  } else bars.push([0, 0, t, h], [w - t, 0, w, h], [t, h - t, w - t, h], [t, 0, w - t, t]);
  const g = 0.1;
  for (const [x0, y0, x1, y1] of bars) {
    k.m.box(x0, y0, z + (hex ? 0.14 : 0), x1, y1, z + d, a, 0.03);
    if (hex) k.glowBox(x0 - g, y0 - g, z + 0.02, x1 + g, y1 + g, z + 0.12, hex, 2.2);
  }
  for (const p of polys) {
    k.m.prism(p, z + (hex ? 0.14 : 0), z + d, a);
    if (hex) for (let i = 0; i < 14; i++) {
      const t0 = i / 14, t1 = (i + 1) / 14, x0 = p[0][0] + (p[3][0] - p[0][0]) * t0, x1 = p[1][0] + (p[2][0] - p[1][0]) * t1;
      const ya = p[0][1] + (p[3][1] - p[0][1]) * t0, yb = p[0][1] + (p[3][1] - p[0][1]) * t1;
      k.glowBox(Math.min(x0, p[0][0] + (p[3][0] - p[0][0]) * t1) - g, ya, z + 0.02, Math.max(x1, p[1][0] + (p[2][0] - p[1][0]) * t0) + g, yb, z + 0.12, hex, 2.2);
    }
  }
}

/** A watching eye on a bracket. */
function eye(k: Kit, u: number, y: number, z: number): void {
  k.m.box(u - 0.06, y + 0.2, z, u + 0.06, y + 0.3, z + 0.6, Z.steel, 0.01);
  k.m.at(u, y, z + 0.55, () => {
    k.m.lathe([[0.02, -0.26], [0.2, -0.16], [0.26, 0.02], [0.2, 0.2], [0.02, 0.24]], Z.black, 14);
    k.glowBall([0, -0.08, 0.2], 0.07, 0.07, X.CRIMSON, 18, 0.05, 6);
  });
}

/** Four horns round a pole, shouting. */
function horns(k: Kit, x: number, y: number, z: number, yaw0 = 0): void {
  const m = k.m;
  m.rod([x, y, z], [x, y + 3.2, z], 0.07, Z.steel, 8);
  for (let i = 0; i < 4; i++) k.m.at(x, y + 2.4 + (i % 2) * 0.5, z, () => k.m.at(0, 0, 0.1, () => m.lathe([[0.06, 0], [0.09, 0.2], [0.2, 0.5], [0.38, 0.72], [0.34, 0.7], [0.06, 0.3]], Z.grey, 14), 0, Math.PI / 2 - 0.15), yaw0 + i * 1.2 - 1.8);
}

/** A chimney for what the building burns. */
function stack(k: Kit, x: number, z: number, w: number, d: number, y0: number, y1: number): void {
  const m = k.m;
  m.frustum(x, y0, z, w, d, y1, w * 0.8, d * 0.8, Z.wall);
  m.box(x - w * 0.46, y1 - 0.9, z - d * 0.46, x + w * 0.46, y1 - 0.1, z + d * 0.46, Z.pale, 0.06);
  m.box(x - w * 0.36, y1 - 0.1, z - d * 0.36, x + w * 0.36, y1 + 0.5, z + d * 0.36, Z.soot, 0.05);
  for (const q of [-1, 1]) k.glowBox(x + q * w * 0.4 - 0.12, y1 - 1.4, z + d * 0.42, x + q * w * 0.4 + 0.12, y1 - 1.1, z + d * 0.46, X.CRIMSON, 14, 0.3);
  for (let y = y0 + 2; y < y1 - 2; y += 3.2) m.box(x - w * 0.5, y, z - d * 0.5, x + w * 0.5, y + 0.3, z + d * 0.5, Z.pale, 0.04);
}

/** A solid block that also counts in the light. */
function mass(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, a: Mat = Z.wall, c = 0.08): void {
  k.m.box(x0, y0, z0, x1, y1, z1, a, c);
  k.vox.box(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), new THREE.Vector3((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2), null, [0.27, 0.265, 0.26]);
}

/** A thick roof plate with a drip edge. */
function plate(k: Kit, x0: number, y: number, z0: number, x1: number, z1: number, t = 0.9, o = 0.5): void {
  k.m.box(x0 - o, y, z0 - o, x1 + o, y + t, z1 + o, Z.pale, 0.06);
  k.m.box(x0 - o + 0.3, y + t, z0 - o + 0.3, x1 + o - 0.3, y + t + 0.06, z1 + o - 0.3, Z.soot, 0.02);
}

/** Beams under a slab, with strip lights between. */
function soffit(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, bay: number): void {
  const m = k.m, n = Math.max(1, Math.round((x1 - x0) / bay)), w = (x1 - x0) / n;
  for (let i = 0; i <= n; i++) m.box(x0 + i * w - 0.25, y - 0.9, z0, x0 + i * w + 0.25, y, z1, Z.wall, 0.04);
  for (const z of [z0 + 0.3, (z0 + z1) / 2, z1 - 0.3]) m.box(x0, y - 0.7, z - 0.25, x1, y, z + 0.25, Z.smooth, 0.04);
  for (let i = 0; i < n; i++) {
    const u = x0 + (i + 0.5) * w;
    if (i % 2 === 0) {
      k.glowBox(u - w * 0.32, y - 0.1, (z0 + z1) / 2 - 2.1, u + w * 0.32, y - 0.04, (z0 + z1) / 2 - 1.9, WHITE, 11, k.r() < 0.1 ? 0.85 : 0);
      k.lamp([u, y - 0.8, (z0 + z1) / 2 - 2], WHITE, 15, 24, [0, -1, 0], 78);
    }
  }
}

// ---------------------------------------------------------------- the Line

const SOLID: Pt[] = [[-60, -56.6], [-39.4, -26.5], [-23.5, -10.6], [10.6, 29.4], [40.6, 49.5], [52.5, 60]];
const GATES = [[-56, -40, '1', 'RAIL'], [-10, 10, '2', 'AVENUE'], [30, 40, '3', 'SPIRE']] as const;

function portal(k: Kit, c: number, w: number, num: string, front: boolean): void {
  const m = k.m;
  // Jambs and lintel in steel-edged concrete.
  for (const q of [-1, 1]) {
    m.box(q * (w / 2), 0, 0, q * (w / 2 + 0.55), 6.6, 0.36, Z.dark, 0.04);
    m.box(q * (w / 2) - q * 0.02, 0, 0.3, q * (w / 2 + 0.1), 6.5, 0.4, Z.steel, 0.01);
    k.glowBox(q * (w / 2 + 0.24), 0.8, 0.36, q * (w / 2 + 0.32), 6.2, 0.39, X.CRIMSON, 7);
    k.lamp([q * (w / 2 - 0.4), 3.2, 1.0], X.CRIMSON, 4, 10);
  }
  m.box(-w / 2 - 0.55, 6.5, 0, w / 2 + 0.55, 7.1, 0.38, Z.dark, 0.04);
  k.decal(hazard(k), [0, 6.8, 0.39], 0, w, 0.46, '#b9b2a2', 0, 0.22);
  if (!front) return;
  for (let x = -w / 2 + 1.5; x < w / 2; x += 3) {
    k.glowBox(x - 0.8, 6.42, -0.6, x + 0.8, 6.48, -0.4, WHITE, 11, k.r() < 0.12 ? 0.85 : 0);
    k.lamp([x, 6.0, -0.5], WHITE, 8, 13, [0, -1, 0], 75);
  }
  void c;
  void num;
}

function line(k: Kit): void {
  const m = k.m;
  // Street level, both faces.
  for (const [a, b] of SOLID) {
    const office = a > -40 && b < -23;
    onF(k, 'front', 0, () => {
      panels(k, a, b, 6.9, 2.4, office ? 0.7 : 1, [-37.8, -12.2, 42.2]);
      if (!office) seam(k, a, b, 7.06, 0.34);
    });
    onF(k, 'back', 0, () => {
      panels(k, -b, -a, 6.9, 2.4, 1, [37.8, 12.2, -42.2]);
      seam(k, -b, -a, 7.06, 0.34);
    });
  }
  for (const [x0, x1, num] of GATES) {
    const c = (x0 + x1) / 2, w = x1 - x0;
    onF(k, 'front', c, () => portal(k, c, w, num, true));
    onF(k, 'back', c, () => portal(k, c, w, num, false));
    // The gate's number on the wall beside it.
    const t = k.text(num, { color: '#ffffff', px: 220 });
    for (const [side, u] of [['front', num === '1' ? x1 + 2.2 : num === '2' ? x0 - 2.2 : x1 + 2.2], ['back', num === '1' ? -(x1 + 2.2) : num === '2' ? -(x0 - 2.2) : -(x1 + 2.2)]] as const) onF(k, side, 0, () => {
      m.box(u - 1.1, 1.2, 0.3, u + 1.1, 4.6, 0.36, Z.red, 0.02);
      k.decal(t.uv, [u, 2.9, 0.37], 0, 2.0, 2.9, '#e6e0d6', 0, 0.35);
    });
  }
  for (const x of [-25, 51]) for (const [ff, dir] of [[F, 1], [B, -1]] as const) X.onFace(k, 'z', ff, dir, x, 0, () => {
    X.frame(k, 2, 2.6, { metal: Z.black, sill: Z.dark, light: X.CRIMSON }, true);
    m.box(-1.5, 2.9, 0, 1.5, 6.9, 0.2, Z.wall, 0.04);
    lip(k, -1.6, 1.6, [[0, 2.9], [0.9, 3.15], [0.9, 3.35], [0, 3.6]], Z.pale);
  });

  // ---- the avenue face above the street
  onF(k, 'front', 0, () => {
    // West: two rows of cells hung out over a sloped belly.
    lip(k, -39.6, -11.7, [[0, 7.35], [0.4, 7.35], [1.7, 8.7], [1.7, 9.05], [0, 9.05]], Z.pale);
    m.box(-39.6, 9.0, 0, -11.7, 15, 0.6, Z.wall, 0);
    cells(k, -39.6, -11.7, 9.2, 15, { nx: 12, ny: 2, front: 1.7, lit: 0.24 });
    // Over the first gate.
    lip(k, -56.4, -39.8, [[0, 7.1], [0.34, 7.3], [0.34, 14.9], [0, 14.9]], Z.wall);
    m.box(-60, 7.3, 0, -56.6, 15, 0.36, Z.dark, 0.05);
    // Over the third gate and on to the east.
    lip(k, 29.8, 40.2, [[0, 7.1], [0.9, 8.1], [0.9, 14.6], [0, 14.6]], Z.wall);
    lip(k, 40.4, 60, [[0, 7.35], [0.4, 7.35], [1.5, 8.6], [1.5, 15], [0, 15]], Z.wall);
    ribbon(k, 41.4, 59, 10.3, 12.1, 1.5, X.CRIMSON);
    const t3 = k.text('3', { color: '#ffffff', px: 220 });
    k.decal(t3.uv, [35, 11.3, 0.92], 0, 3.6, 5.0, '#b3121f', 0, 0.35);
    // East of the main gate: a wall of blades.
    m.box(11.8, 7.2, 0, 29.4, 15.4, 0.1, Z.dark, 0);
    fins(k, 11.7, 29.5, 13, [[0, 3.4], [0.34, 3.4], [0.36, 4.8], [1.7, 9.6], [1.7, 15.6], [0, 15.6]], 0.46);
    for (let i = 0; i < 12; i++) {
      const u = 11.7 + ((i + 1) / 13) * 17.8;
      k.window([u, 12.4, 0.12], 0, 0.62, 4.6, 0, '#7d8794');
      if (i % 3 === 1) k.glowBox(u - 0.04, 9.6, 0.14, u + 0.04, 14.9, 0.18, X.CRIMSON, 6);
    }
    k.stripLamps([12, 8.6, 0.8], [29, 8.6, 0.8], WHITE, 3, 9, 4);
    // The visor over the main gate.
    const vis: Pt[] = [[0, 7.1], [0.45, 7.1], [2.4, 9.5], [2.4, 16], [-1.1, 16], [-1.1, 15], [0, 15]];
    lip(k, -11.3, 11.3, vis, Z.wall);
    k.vox.box(new THREE.Vector3(0, 12.4, F + 1.2), new THREE.Vector3(11.3, 3.4, 1.2), null, [0.27, 0.265, 0.26]);
    for (const u of [-11.3, 11.3]) lip(k, u - 0.35, u + 0.35, [[0, 6.6], [0.36, 6.6], [2.75, 9.4], [2.75, 16.4], [-1.2, 16.4], [-1.2, 15], [0, 15]], Z.pale);
    m.box(-11.6, 16, -1.2, 11.6, 16.5, 2.9, Z.pale, 0.06);
    // The slot the words stand in.
    m.box(-10.9, 10.3, 2.4, 10.9, 14.9, 2.44, Z.deep, 0);
    for (const [y0, y1] of [[14.9, 15.3], [9.9, 10.3]]) m.box(-10.95, y0, 2.36, 10.95, y1, 2.85, Z.pale, 0.05);
    for (const u of [-10.95, 10.95]) m.box(u - 0.2, 9.9, 2.36, u + 0.2, 15.3, 2.85, Z.pale, 0.05);
    // The name in full, on two lines of one width.
    const gate = (words: string, spacing: number) => k.text(words, { color: '#ff2038', glow: true, px: 116, weight: 800, spacing: `${spacing}px` });
    const lines = [gate('ZERO-CASUALTY ENGAGEMENT', 6), gate('& REMOTE OPERATIONS', 8)];
    lines.forEach((t, i) => k.neon(t.uv, [0.06, i ? 11.76 : 13.57, 2.52 + i * 0.01], 0, 20.4, 20.4 / t.ratio, 3.4, 0.15));
    for (const y of [10.5, 14.7]) k.glowBox(-10.6, y - 0.03, 2.44, 10.6, y + 0.03, 2.5, X.CRIMSON, 5);
    for (const x of [-8, -2.7, 2.7, 8]) k.lamp([x, 12.4, 4.4], X.CRIMSON, 9, 15);
    // Coffers in the belly of the visor, each with a light.
    for (let i = 0; i < 8; i++) {
      const u = -9.6 + i * 2.743;
      m.at(u, 8.3, 1.43, () => {
        m.box(-1.0, -1.1, 0, 1.0, 1.1, 0.05, Z.deep, 0);
        for (const q of [-1, 1]) m.box(q * 1.0 - 0.09, -1.2, 0, q * 1.0 + 0.09, 1.2, 0.18, Z.pale, 0.02);
        k.glowBox(-0.7, -0.05, 0.06, 0.7, 0.05, 0.12, WHITE, 12, i === 5 ? 0.86 : 0);
      }, 0, 0.683);
      k.lamp([u, 7.9, 2.3], WHITE, 13, 18, [0, -1, 0.3], 70);
    }
    for (const u of [-7.4, 7.4]) {
      m.box(u - 0.5, 8.8, 2.1, u + 0.5, 9.2, 2.74, Z.steel, 0.04);
      k.glowBox(u - 0.4, 8.76, 2.24, u + 0.4, 8.8, 2.68, '#ffffff', 22);
      k.cone([u, 8.6, 2.8], [u * 0.02, -1, 0.5], 11, 0.4, 3.6, WHITE, 0.22);
      k.lamp([u, 8.4, 3.0], WHITE, 70, 24, [0, -1, 0.5], 36);
    }
    for (const u of [-11.9, 11.9, -40, 29.8, 41]) eye(k, u, 6.9, 0.36);
    X.railing(k, [-11.4, 16.5, 2.7], [11.4, 16.5, 2.7], 1.0, Z.steel, 1.9);
  });

  // ---- the yard face above the street
  onF(k, 'back', 0, () => {
    lip(k, -60, 60, [[0, 7.35], [0.5, 7.35], [1.5, 8.4], [1.5, 15], [0, 15]], Z.wall);
    for (const [a, b] of [[-59, -42], [-28, -12], [12, 38], [42, 58]]) ribbon(k, a, b, 10, 12, 1.5, (a + 59) % 2 === 0 ? WHITE : X.CRIMSON);
    const t = k.text('09', { color: '#ffffff', px: 220, weight: 800 });
    m.box(-7, 8.8, 1.5, 7, 14.6, 1.62, Z.red, 0.02);
    k.decal(t.uv, [0, 11.7, 1.64], 0, 5.4, 5.2, '#e6e0d6', 0, 0.35);
    for (const u of [-9.6, 9.6]) m.box(u - 0.35, 8.0, 1.4, u + 0.35, 15, 1.82, Z.pale, 0.05);
  });
}

// ---------------------------------------------------------------- what stands on the Line

function above(k: Kit): void {
  const m = k.m;
  // West block: two storeys of cells, each hung further out than the one below.
  mass(k, -40, 15, -66, -11.2, 20.6, F + 1.2);
  X.onFace(k, 'z', F, 1, 0, 0, () => {
    cells(k, -40, -11.2, 15.3, 20.6, { nx: 12, ny: 2, front: 2.4, lit: 0.26, blank: 0.12 });
    lip(k, -40.05, -11.0, [[1.2, 14.6], [2.5, 14.9], [2.5, 15.4], [0, 15.4], [0, 14.6]], Z.pale);
  });
  mass(k, -37, 20.6, -64, -7.4, 26.6, F + 2.2);
  X.onFace(k, 'z', F, 1, 0, 0, () => {
    lip(k, -37.2, -7.2, [[0, 20.2], [3.2, 20.5], [3.5, 20.9], [3.5, 21.2], [0, 21.2]], Z.pale);
    cells(k, -37, -14.2, 21, 26.6, { nx: 9, ny: 2, front: 3.4, lit: 0.2, blank: 0.1 });
    // The blank end and its number.
    m.box(-14.2, 20.9, 2, -7.4, 26.75, 3.4, Z.wall, 0.06);
    m.box(-13.4, 21.5, 3.4, -8.2, 26.0, 3.5, Z.red, 0.03);
    const t = k.text('09', { color: '#ffffff', px: 220, weight: 800 });
    k.decal(t.uv, [-10.8, 23.75, 3.52], 0, 4.4, 4.0, '#e6e0d6', 0, 0.3);
    k.lamp([-10.8, 21.4, 5.2], WHITE, 12, 10, [0, 1, -0.6], 60);
    k.glowBox(-13.3, 20.96, 3.6, -8.3, 21.06, 3.7, WHITE, 8);
  });
  plate(k, -37, 26.6, -64, -7.4, F + 3.4, 0.9, 0.5);
  m.box(-40, 20.6, -66, -37, 21.0, F + 2.4, Z.pale, 0.05);
  // Its flank over the gate, with one slot of light.
  X.onFace(k, 'x', -7.4, 1, -59, 0, () => {
    m.box(-3.4, 21.6, 0, 4.2, 25.8, 0.12, Z.dark, 0.03);
    k.glowBox(-0.1, 21.6, 0.12, 0.1, 25.8, 0.16, X.CRIMSON, 7);
    k.lamp([0, 23.6, 1.2], X.CRIMSON, 8, 10);
  });
  // On its roof.
  mass(k, -34, 27.5, -62, -27.4, 32, -57.2);
  plate(k, -34, 32, -62, -27.4, -57.2, 0.6, 0.4);
  X.onFace(k, 'z', -57.2, 1, -30.7, 0, () => {
    for (let y = 28.2; y < 31.4; y += 0.5) m.box(-2.4, y, 0, 2.4, y + 0.28, 0.2, Z.steel, 0.02);
  });
  mass(k, -24.5, 27.5, -61.5, -21, 29.8, -58);
  mass(k, -19.4, 27.5, -60.5, -16.4, 29.2, -57.4, Z.dark);
  m.rod([-30.7, 32.6, -59.6], [-30.7, 42, -59.6], 0.16, Z.steel, 8, 0.05);
  for (const y of [34.5, 36.6, 38.6]) m.bar([-32.2 + (y - 34.5) * 0.15, y, -59.6], [-29.2 - (y - 34.5) * 0.15, y, -59.6], 0.07, 0.07, Z.steel, 0);
  k.glowBox(-30.85, 42, -59.75, -30.55, 42.4, -59.45, X.CRIMSON, 18, 0.3);
  horns(k, -38.6, 21, F + 1.4, 0.2);
  horns(k, -12.4, 27.5, F + 1.6, -0.2);
  X.railing(k, [-37.2, 27.5, F + 3.5], [-7.3, 27.5, F + 3.5], 1.05, Z.steel, 2.6);

  // The monolith: a blank shaft with one slot of light, a second shaft beside it.
  mass(k, 13.5, 15.5, -65.5, 21.9, 31, F + 1.2);
  X.onFace(k, 'z', F + 1.2, 1, 0, 0, () => {
    // Two great cast leaves, the slot between them off the middle.
    m.box(13.4, 15.6, 0, 16.0, 31.6, 0.75, Z.wall, 0.06);
    m.box(17.2, 15.6, 0, 22.0, 31.6, 0.75, Z.wall, 0.06);
    m.box(16.0, 15.6, 0, 17.2, 31.6, 0.06, Z.deep, 0);
    for (let y = 16.4; y < 31; y += 1.6) m.box(16.0, y, 0, 17.2, y + 0.3, 0.45, Z.smooth, 0.02);
    k.glowBox(16.52, 15.8, 0.07, 16.68, 31.2, 0.12, X.CRIMSON, 9);
    k.stripLamps([16.6, 17, 1.4], [16.6, 30.5, 1.4], X.CRIMSON, 8, 9, 3.4);
    // A block of slits high up, louvres low down.
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
      const x = 18.3 + i * 0.95, y = 23.2 + j * 1.5;
      m.box(x - 0.16, y, 0.75, x + 0.16, y + 1.0, 0.76, Z.black, 0);
      if (k.r() < 0.2) k.glowBox(x - 0.1, y + 0.82, 0.76, x + 0.1, y + 0.9, 0.79, k.r() < 0.5 ? X.CRIMSON : WHITE, 7);
    }
    lip(k, 17.9, 21.6, [[0.75, 22.2], [1.3, 22.4], [1.3, 22.7], [0.75, 22.9]], Z.pale);
    m.box(18.0, 16.6, 0.75, 21.4, 20.6, 0.9, Z.dark, 0.04);
    for (let y = 16.9; y < 20.4; y += 0.5) m.box(18.2, y, 0.86, 21.2, y + 0.26, 1.02, Z.steel, 0.02);
  });
  plate(k, 13.5, 31.4, -65.5, 21.9, F + 1.9, 0.9, 0.6);
  mass(k, 14.6, 32.3, -64, 18.4, 34.6, -58.4);
  mass(k, 23.2, 15.5, -66.5, 27.4, 29.0, F + 0.2);
  plate(k, 23.2, 29.0, -66.5, 27.4, F + 0.2, 0.7, 0.4);
  m.box(21.9, 15.5, -64, 23.2, 30, -58.6, Z.deep, 0);
  for (let y = 16.2; y < 29.4; y += 0.9) m.box(21.9, y, -58.6, 23.2, y + 0.22, -57.8, Z.smooth, 0.02);
  k.glowBox(22.46, 15.8, -58.58, 22.64, 29.6, -58.5, X.CRIMSON, 8);
  k.stripLamps([22.55, 17, -56.6], [22.55, 29, -56.6], X.CRIMSON, 5, 9, 4);
  // A stair folded up the second shaft.
  X.onFace(k, 'z', F + 0.2, 1, 25.3, 0, () => {
    for (let i = 0; i < 4; i++) {
      const y0 = 15.9 + i * 3.1, y1 = y0 + 3.1, s = i % 2 ? -1 : 1;
      m.bar([-s * 1.5, y0 + 0.4, 0.55], [s * 1.5, y1 + 0.1, 0.55], 1.1, 0.3, Z.pale, 0.03);
      m.bar([-s * 1.5, y0 + 1.1, 1.06], [s * 1.5, y1 + 0.8, 1.06], 0.14, 1.1, Z.wall, 0.02);
      m.box(s * 1.2, y1 - 0.1, 0, s * 2.1, y1 + 1.15, 1.2, Z.wall, 0.04);
      k.glowBox(s * 1.3, y1 - 0.14, 0.3, s * 2.0, y1 - 0.1, 0.9, WHITE, 9, i === 2 ? 0.86 : 0);
      k.lamp([s * 1.6, y1 - 0.5, 0.8], WHITE, 3, 7);
    }
  });
  // The watch box, hung off the shaft over the avenue.
  mass(k, 10.4, 22.4, -62, 13.6, 26.4, F + 2.2, Z.wall, 0.1);
  lip2(k, 10.4, 13.6, 20.9, 22.4);
  plate(k, 10.4, 26.4, -62, 13.6, F + 2.2, 0.5, 0.35);
  X.onFace(k, 'z', F + 2.2, 1, 12, 0, () => {
    m.box(-1.4, 24, 0, 1.4, 25.4, 0.04, Z.black, 0);
    k.glowBox(-1.3, 24.55, 0.04, 1.3, 24.8, 0.08, X.CRIMSON, 12);
    lip(k, -1.5, 1.5, [[0, 25.4], [0.7, 25.2], [0.7, 25.6], [0, 25.9]], Z.pale);
    k.lamp([0, 24.6, 1.6], X.CRIMSON, 16, 16);
  });
  X.onFace(k, 'x', 10.4, -1, -58, 0, () => {
    m.box(-2.8, 24, 0, 2.6, 25.4, 0.04, Z.black, 0);
    k.glowBox(-2.6, 24.6, 0.04, 2.4, 24.76, 0.08, X.CRIMSON, 9);
  });
  k.cone([12, 24.6, F + 2.6], [-0.35, -0.62, 1], 34, 0.5, 5.5, '#ff4a50', 0.16);
  for (const [x, h] of [[19.2, 4], [20.4, 7], [21.2, 3]] as const) {
    m.rod([x, 32.3, -62], [x, 32.3 + h, -62], 0.09, Z.steel, 6, 0.03);
    k.glowBox(x - 0.1, 32.3 + h, -62.1, x + 0.1, 32.6 + h, -61.9, X.CRIMSON, 16, 0.3);
  }
  horns(k, 20.8, 32.3, F + 0.6, 0.1);

  // East block: long, low, lidded.
  mass(k, 27.6, 15, -66, 60, 19.6, F + 0.8);
  X.onFace(k, 'z', F, 1, 0, 0, () => {
    cells(k, 28, 59.6, 15.4, 19.6, { nx: 14, ny: 1, front: 1.9, lit: 0.3, blank: 0.14, d: 1.2 });
  });
  plate(k, 27.6, 19.6, -66, 60, F + 1.9, 1.0, 0.7);
  mass(k, 35, 20.6, -66, 60, 24.6, -57.6, Z.wall);
  X.onFace(k, 'z', -57.6, 1, 0, 0, () => {
    fins(k, 35.4, 59.6, 17, [[0, 20.7], [0.4, 20.7], [1.1, 24.6], [0, 24.6]], 0.4, Z.smooth);
  });
  plate(k, 35, 24.6, -66, 60, -57, 0.7, 0.5);
  for (const x of [39, 44.5]) {
    mass(k, x - 1.6, 25.3, -63.5, x + 1.6, 28.6, -60, Z.dark);
    for (let y = 25.8; y < 28.2; y += 0.45) m.box(x - 1.4, y, -60, x + 1.4, y + 0.24, -59.8, Z.steel, 0.02);
  }
  X.railing(k, [28, 20.6, F + 2.4], [59.6, 20.6, F + 2.4], 1.0, Z.steel, 2.4);
  // Ducts along the roof.
  for (const z of [-59.2, -61]) {
    m.box(28.5, 20.7, z - 0.55, 34.6, 21.9, z + 0.55, Z.grey, 0.06);
    for (let x = 29.4; x < 34.4; x += 1.6) m.box(x, 20.64, z - 0.62, x + 0.14, 21.97, z + 0.62, Z.grey, 0.01);
  }

  // Undersides over the yard.
  soffit(k, -40, -11.2, -66, B, 15, 4.1);
  m.box(13.5, 15, -65.5, 27.4, 15.1, B, Z.wall, 0);
  soffit(k, 13.5, 60, -66, B, 15, 4.1);
  // Piers opening upward off the two buttresses.
  for (const x of [-19, 19]) k.m.at(x, 0, 0, () => {
    m.prism([[-1, 8], [1, 8], [3.2, 14.4], [-3.2, 14.4]], -61.4, -57.7, Z.wall);
    m.box(-1.2, 7.7, -61.6, 1.2, 8.2, -57.5, Z.pale, 0.05);
    for (const q of [-1, 1]) m.box(q * 1 - 0.04, 0, -61.2, q * 1 + q * 0.14, 7.7, -57.8, Z.smooth, 0.02);
    m.box(-0.7, 0.4, -61.66, 0.7, 7.4, -61.5, Z.smooth, 0.03);
    k.glowBox(-0.05, 0.9, -61.7, 0.05, 7, -61.66, X.CRIMSON, 6);
    k.lamp([0, 3.4, -62.6], X.CRIMSON, 4, 10);
  });
  // The yard side of the blocks.
  X.onFace(k, 'z', -66, -1, 0, 0, () => {
    cells(k, 11.6, 39.6, 15.4, 20.6, { nx: 11, ny: 2, front: 0.9, d: 0.8, lit: 0.22 });
    ribbon(k, -59, -29, 16.6, 18.4, 0, X.CRIMSON);
    m.box(-21.6, 16, 0, -13.8, 33, 0.2, Z.dark, 0.04);
  });
}

/** The sloped foot of the watch box. */
function lip2(k: Kit, x0: number, x1: number, y0: number, y1: number): void {
  k.m.at((x0 + x1) / 2, 0, F, () => k.m.prism([[-5.5, y1], [2.2, y1], [0.2, y0], [-5.5, y0]], -(x1 - x0) / 2, (x1 - x0) / 2, Z.pale), -Math.PI / 2);
}

// ---------------------------------------------------------------- the yard

function blast(k: Kit, u: number, w: number, h: number, words: string, num: string): void {
  const m = k.m;
  for (const q of [-1, 1]) m.box(u + q * (w / 2), 0, 0, u + q * (w / 2 + 0.9), h + 0.9, 0.36, Z.pale, 0.05);
  m.box(u - w / 2 - 0.9, h, 0, u + w / 2 + 0.9, h + 0.9, 0.38, Z.pale, 0.05);
  m.box(u - w / 2, 0, 0, u + w / 2, h, 0.04, Z.black, 0);
  const n = 6;
  for (let i = 0; i < n; i++) m.box(u - w / 2 + 0.05, (i / n) * h + 0.04, 0, u + w / 2 - 0.05, ((i + 1) / n) * h - 0.04, 0.14 + (i % 2) * 0.05, i === 2 ? Z.red : Z.grey, 0.03);
  for (const q of [-0.36, 0, 0.36]) m.box(u + q * w - 0.12, 0, 0, u + q * w + 0.12, h, 0.24, Z.steel, 0.02);
  k.decal(hazard(k), [u, 0.28, 0.25], 0, w, 0.5, '#e8e2d8', 0, 0.45);
  const t = k.text(words, { color: '#ffffff', px: 100, weight: 800, spacing: '6px' }), tw = Math.min(w * 0.86, 1.2 * t.ratio);
  k.decal(t.uv, [u, h * 0.416, 0.26], 0, tw, tw / t.ratio, '#efe9df', 0, 0.35);
  const g = k.text(num, { color: '#ffffff', px: 220 });
  k.decal(g.uv, [u + w / 2 + 0.46, h - 1.0, 0.37], 0, 0.7, 1.0, '#b3121f', 0, 0.35);
  k.glowBox(u - w / 2, h - 0.06, 0.2, u + w / 2, h, 0.3, WHITE, 10);
  k.stripLamps([u - w / 2, h - 0.6, 1.1], [u + w / 2, h - 0.6, 1.1], WHITE, 8, 13, 3);
  for (const q of [-1, 1]) {
    k.glowBox(u + q * (w / 2 + 0.45) - 0.12, h + 0.3, 0.38, u + q * (w / 2 + 0.45) + 0.12, h + 0.54, 0.46, '#ff8a1a', 14, 0.5);
    k.lamp([u + q * (w / 2 + 0.45), h + 0.4, 1], '#ff7a1a', 3, 8);
  }
}

function yard(k: Kit): void {
  const m = k.m;
  // Floor: cast slabs over the whole yard.
  k.ground.box(-60, -0.4, E, 60, 0.03, B, Z.floor, 0);
  for (const z of [-64.4, -78.4]) {
    k.ground.box(-58, 0, z - 0.16, 58, 0.036, z + 0.16, Z.soot, 0);
    for (let x = -57; x < 57; x += 3.8) k.glowBox(x, 0.03, z - 0.03, x + 2.2, 0.04, z + 0.03, X.CRIMSON, 4);
  }

  // Screens behind the gates: monoliths with a cast relief.
  for (const [x0, x1, , words] of [[-58, -38, 0, 'RAIL'], [-13, 13, 0, 'AVENUE'], [28, 42, 0, 'SPIRE']] as const) {
    const c = (x0 + x1) / 2, w = x1 - x0;
    for (const [z, dir] of [[-61.5, 1], [-63, -1]] as const) X.onFace(k, 'z', z, dir, c, 0, () => {
      m.box(-w / 2, 0, 0, w / 2, 0.6, 0.34, Z.dark, 0.05);
      facets(k, -w / 2 + 0.5, w / 2 - 0.5, 0.75, 2.0, 0, Math.round(w / 1.25), 1, 0.3, Z.smooth);
      m.box(-w / 2, 2.1, 0, w / 2, 2.3, 0.3, Z.pale, 0.03);
      const bays = Math.round(w / 5), bw = w / bays;
      for (let i = 0; i <= bays; i++) m.box(-w / 2 + i * bw - 0.22, 2.3, 0, -w / 2 + i * bw + 0.22, 6.5, 0.3, Z.pale, 0.04);
      for (let i = 0; i < bays; i++) {
        const c0 = -w / 2 + (i + 0.5) * bw, mid = bays % 2 === 1 && i === (bays - 1) / 2;
        if (mid && dir > 0) {
          m.box(c0 - bw / 2 + 0.3, 2.4, 0, c0 + bw / 2 - 0.3, 5.5, 0.12, Z.red, 0.03);
          const n = k.text('09', { color: '#ffffff', px: 220, weight: 800 });
          k.decal(n.uv, [c0, 3.95, 0.13], 0, 2.7, 2.6, '#e6e0d6', 0, 0.3);
          continue;
        }
        // Upright slots cast in the slab.
        for (let q = 0; q < 6; q++) {
          const g = (bw - 1.1) / 6, u = c0 - bw / 2 + 0.55 + q * g;
          m.box(u - 0.12, 2.7, 0, u + 0.12, 5.3, 0.012, Z.deep, 0);
          m.box(u + 0.16, 2.5, 0, u + g - 0.16, 5.5, 0.2, (i + q) % 5 === 0 ? Z.pale : Z.wall, 0.03);
        }
      }
      k.glowBox(-w / 2 + 0.3, 5.86, 0.02, w / 2 - 0.3, 5.94, 0.08, WHITE, 8);
      k.stripLamps([-w / 2 + 1, 5.2, 1.2], [w / 2 - 1, 5.2, 1.2], WHITE, 6, 11, 4);
      if (dir < 0) {
        const t = k.text(words, { color: '#ffffff', px: 220, spacing: '10px', arrow: 1 });
        const tw = Math.min(w * 0.6, 1.7 * t.ratio);
        m.box(-tw / 2 - 0.4, 3.0, 0.2, tw / 2 + 0.4, 5.0, 0.36, Z.red, 0.03);
        k.decal(t.uv, [0, 4.0, 0.37], 0, tw, tw / t.ratio, '#e6e0d6', 0, 0.35);
      }
    });
    m.box(x0 - 0.25, 6.25, -63.28, x1 + 0.25, 6.7, -61.22, Z.pale, 0.06);
  }

  // T-walls in front of the small doors.
  for (const x of [-25, 51]) for (let i = 0; i < 4; i++) k.m.at(x - 2.25 + i * 1.5, 0, -60, () => {
    k.m.at(0, 0, 0, () => m.prism([[-0.5, 0], [0.5, 0], [0.5, 0.35], [0.3, 0.9], [0.26, 3], [-0.26, 3], [-0.3, 0.9], [-0.5, 0.35]], -0.73, 0.73, i % 2 ? Z.wall : Z.pale), Math.PI / 2);
    for (const q of [-1, 1]) k.m.at(0, 0, q * 0.3, () => m.box(-0.14, 2.5, -0.02, 0.14, 2.6, 0.04, Z.rust, 0.01));
  });
  for (const x of [-39, 39]) k.m.at(x, 0, -68.5, () => {
    k.m.at(0, 0, 0, () => m.prism([[-0.5, 0], [0.5, 0], [0.5, 0.3], [0.38, 1.2], [-0.38, 1.2], [-0.5, 0.3]], -3, 3, Z.wall), Math.PI / 2);
    for (const q of [-1, 1]) k.decal(hazard(k), [0, 0.85, q * 0.46], q > 0 ? 0 : Math.PI, 5.6, 0.3, '#e8e2d8', 0.13, 0.4);
  });

  // Depot: a bunker with shutters.
  for (const q of [-1, 1]) {
    for (const z of [66.5, 71.5, 76.5]) X.onFace(k, 'x', q * 3, q, -z, 0, () => {
      m.box(-1.8, 0, 0, 1.8, 3.0, 0.05, Z.shutter, 0.01);
      for (const e of [-1, 1]) m.box(e * 1.8, 0, 0, e * 2.4, 3.6, 0.3, Z.pale, 0.04);
      m.box(-2.4, 3.0, 0, 2.4, 3.6, 0.34, Z.pale, 0.04);
      k.glowBox(-1.6, 2.94, 0.06, 1.6, 2.99, 0.14, WHITE, 8);
      k.lamp([0, 2.4, 1.2], WHITE, 5, 9);
      const t = k.text(String(Math.round((z - 61.5) / 5)), { color: '#ffffff', px: 220 });
      k.decal(t.uv, [0, 1.6, 0.06], 0, 1.1, 1.4, '#ff3a3a', 0, 0.5);
    });
    m.box(q * 2.9, 3.7, -80, q * 3.3, 4.25, -62.7, Z.pale, 0.05);
  }
  m.box(-3.3, 3.7, -63.3, 3.3, 4.25, -62.7, Z.pale, 0.05);
  X.onFace(k, 'z', -63, 1, 0, 0, () => {
    m.box(-2.6, 0, 0, 2.6, 0.5, 0.2, Z.dark, 0.03);
    k.glowBox(-1.9, 3.3, 0.02, 1.9, 3.38, 0.08, X.CRIMSON, 7);
  });
  for (const z of [66, 70, 74, 78]) {
    m.frustum(0, 4, -z, 2.6, 1.8, 4.9, 2.0, 1.2, Z.dark);
    m.box(-0.9, 4.9, -z - 0.5, 0.9, 5.0, -z + 0.5, Z.black, 0.01);
  }

  // ---- the north wall
  onF(k, 'end', 0, () => {
    for (const [a, b] of [[-60, -35.4], [-24.6, -3.7], [3.7, 24.6], [35.4, 60]] as const) {
      panels(k, a, b, 7.2, 3.0);
      seam(k, a, b, 7.36, 0.34, WHITE, 9, 7);
    }
    blast(k, -30, 9, 6.6, 'PROCESSING', '1');
    blast(k, 30, 9, 6.6, 'INTAKE', '2');
    m.box(-35.4, 7.5, 0, -24.6, 8.4, 0.3, Z.dark, 0.03);
    m.box(24.6, 7.5, 0, 35.4, 8.4, 0.3, Z.dark, 0.03);
    // West half: cells, each storey further out.
    lip(k, -60, -16.5, [[0, 7.7], [0.4, 7.7], [1.5, 8.8], [1.5, 9.1], [0, 9.1]], Z.pale);
    cells(k, -60, -16.5, 9.2, 14.8, { nx: 17, ny: 2, front: 1.5, lit: 0.28 });
    lip(k, -60, -15.5, [[0, 14.6], [1.6, 14.6], [2.6, 15.4], [2.6, 15.8], [0, 15.8]], Z.pale);
    cells(k, -60, -15.5, 15.9, 21.4, { nx: 17, ny: 2, front: 2.6, lit: 0.2, blank: 0.14 });
    // East half: blades over a blank wall.
    lip(k, 16.5, 60, [[0, 7.7], [0.4, 7.7], [1.4, 8.8], [1.4, 11], [0, 11]], Z.wall);
    ribbon(k, 18, 59, 11.8, 13.4, 0.5, X.CRIMSON);
    m.box(16.5, 11, 0, 60, 20.4, 0.5, Z.wall, 0.05);
    fins(k, 17, 60, 22, [[0.4, 14.2], [0.7, 14.2], [2.6, 17], [2.6, 20.2], [0.4, 20.2]], 0.5);
    // Middle: the name, over the depot.
    m.box(-15.4, 8.6, 0, 16.4, 19.6, 0.8, Z.wall, 0.08);
    for (const u of [-15.2, 16.2]) m.box(u - 0.5, 7.6, 0, u + 0.5, 20.4, 1.5, Z.pale, 0.06);
    m.box(-15.4, 9.6, 0.8, 16.4, 10.0, 1.2, Z.pale, 0.04);
    k.glowBox(-14.4, 9.5, 0.84, 15.4, 9.6, 1.0, X.CRIMSON, 7);
    const sl = k.text('COUNTED   SORTED   KEPT', { color: '#ffffff', px: 90, weight: 800, spacing: '10px' });
    const sw = Math.min(16, 0.9 * sl.ratio);
    k.decal(sl.uv, [0.5, 9.05, 0.82], 0, sw, sw / sl.ratio, '#a8141f', 0, 0.35);
    const L4 = ['Z', 'E', 'R', 'O'] as const;
    L4.forEach((c, i) => k.m.at(-11.6 + i * 6.3, 11.2, 0, () => letter(k, c, 5.0, 6.2, 1.25, 0.8, 0.6, Z.red, X.CRIMSON)));
    k.stripLamps([-12, 10.4, 3], [13, 10.4, 3], X.CRIMSON, 9, 14, 6);
    for (const u of [-16.6, 17.4, -36.6, 36.6]) eye(k, u, 6.4, 0.36);
  });
  // Behind it, outside the map.
  mass(k, -62, 12, -104, -15.5, 21.4, E - 0.5);
  plate(k, -62, 21.4, -104, -15.5, E + 2.6, 0.9, 0.5);
  mass(k, -15.4, 12, -100, 16.4, 19.6, E);
  plate(k, -15.4, 19.6, -100, 16.4, E + 0.8, 0.8, 0.5);
  mass(k, 16.4, 12, -104, 62, 20.4, E);
  plate(k, 16.4, 20.4, -104, 62, E + 2.6, 1.0, 0.4);
  for (const [x, z, w, d, y0, y1] of [[-58, -92, 4.2, 4.2, 22, 36], [-51.5, -92, 4.2, 4.2, 22, 32], [57, -92, 4.6, 4.6, 21, 35], [50, -92, 4.6, 4.6, 21, 31]] as const) stack(k, x, z, w, d, y0, y1);
  for (const [x0, x1, z] of [[-40, -30, -90], [-26, -20, -94], [22, 32, -90], [38, 43, -95]] as const) {
    mass(k, x0, 21, z - 5, x1, 23.6, z, Z.dark);
    for (let x = x0 + 0.4; x < x1 - 0.4; x += 0.6) m.box(x, 21.8, z, x + 0.3, 23.2, z + 0.14, Z.steel, 0.02);
  }

  // ---- both sides
  onF(k, 'west', -68.75, () => {
    m.box(-11.25, 0, -0.1, 11.25, 8.2, 0.2, Z.wall, 0);
    k.m.at(0, 0, 0.2, () => panels(k, -11.25, 11.25, 7.0, 2.8, 0.42));
    for (let u = -10.6; u < 10; u += 3.8) k.glowBox(u, 3.82, 0.335, u + 2.2, 3.88, 0.36, X.CRIMSON, 5);
    seam(k, -11.25, 11.25, 7.2, 0.36);
    lip(k, -11.25, 11.25, [[0, 7.6], [0.4, 7.6], [1.3, 8.5], [1.3, 8.9], [0, 8.9]], Z.pale);
    cells(k, -11.25, 11.25, 9, 14.6, { nx: 9, ny: 2, front: 1.3, lit: 0.24 });
    lip(k, -11.25, 11.25, [[0, 14.4], [1.4, 14.4], [2.3, 15.2], [2.3, 15.6], [0, 15.6]], Z.pale);
    cells(k, -11.25, 11.25, 15.7, 21.2, { nx: 9, ny: 2, front: 2.3, lit: 0.18 });
    m.box(-11.25, 8.9, -6, 11.25, 21.2, 0.2, Z.wall, 0);
  });
  plate(k, -66, 21.2, -80, -57.7, -57.5, 0.9, 0);
  onF(k, 'east', -68.75, () => {
    m.box(-11.25, 0, -0.1, 11.25, 8.2, 0.2, Z.wall, 0);
    k.m.at(0, 0, 0.2, () => panels(k, -11.25, 11.25, 7.0, 2.8, 0.42));
    for (let u = -10.6; u < 10; u += 3.8) k.glowBox(u, 3.82, 0.335, u + 2.2, 3.88, 0.36, X.CRIMSON, 5);
    seam(k, -11.25, 11.25, 7.2, 0.36);
    lip(k, -11.25, 11.25, [[0, 7.6], [0.4, 7.6], [1.3, 8.5], [1.3, 24.4], [0, 24.4]], Z.wall);
    ribbon(k, -10, 10, 10.2, 12, 1.3, WHITE);
    fins(k, -11, 11, 12, [[1.2, 13.6], [1.4, 13.6], [2.4, 16], [2.4, 24], [1.2, 24]], 0.5);
  });
  plate(k, 57.6, 24.4, -80, 66, -57.5, 0.9, 0);

  // Pad, as before.
  const pad = k.atlas.add('pad', 512, 512, () => {});
  k.floorDecal(pad, 27, -74, 10, 8, Math.PI, '#ff3a3a', 0.045, 0.5);
  for (const x of [22, 24.5, 27, 29.5, 32]) for (const z of [70, 78]) {
    k.glowBox(x - 0.08, 0, -z - 0.08, x + 0.08, 0.09, -z + 0.08, X.CRIMSON, 14, 0.1);
    if (x === 22 || x === 27 || x === 32) k.lamp([x, 0.5, -z], X.CRIMSON, 1.6, 6);
  }
  void P;
}

export function zeroSpawn(k: Kit): void {
  own(k, 909, () => {
    line(k);
    above(k);
    yard(k);
  });
}
