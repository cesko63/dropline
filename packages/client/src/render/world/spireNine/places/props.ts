import { mat, type Mat, type V3 } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { P } from './paint';

/** Parts placed all over the map. On a face, local +z points out of the wall, +y up. */

export const AMBER = '#ffb15a', CYAN = '#2fd2ff', CRIMSON = '#ff1230', MAGENTA = '#ff2f8e', GOLD = '#ffc94a', LIME = '#b8ff4a', VIOLET = '#9a5cff';
export const AUTUMN = ['#e8742a', '#f2a233', '#d9492b', '#f5c542', '#c8631f'];
export const GREEN = ['#4f8f2f', '#7fb23a', '#3d7a35', '#a5c94a', '#2f6b3c'];
export const BLOSSOM = ['#ff8fb0', '#ffb3c7', '#f56a94', '#ffd0d8'];
export const RED_LEAF = ['#7a0f1a', '#b3152a', '#4a0a14', '#d92038'];

/** Work on a wall face: its normal axis, where it is, which way it looks, a point along it, a height. */
export function onFace(k: Kit, normal: 'x' | 'z', f: number, dir: number, along: number, y: number, fn: () => void): void {
  if (normal === 'x') k.m.at(f, y, along, fn, dir > 0 ? Math.PI / 2 : -Math.PI / 2);
  else k.m.at(along, y, f, fn, dir > 0 ? 0 : Math.PI);
}

export interface FrameStyle {
  metal: Mat;
  sill: Mat;
  light?: string;
}

/** Surround of an opening w x h, origin at its bottom middle on the face. */
export function frame(k: Kit, w: number, h: number, st: FrameStyle, doorway: boolean): void {
  const m = k.m, t = 0.12, d = 0.1;
  m.box(-w / 2 - t, 0, -0.52, -w / 2, h, d, st.metal, 0.02);
  m.box(w / 2, 0, -0.52, w / 2 + t, h, d, st.metal, 0.02);
  m.box(-w / 2 - t - 0.06, h, -0.54, w / 2 + t + 0.06, h + 0.16, d + 0.06, st.metal, 0.02);
  if (!doorway) {
    m.box(-w / 2 - t - 0.05, -0.1, -0.54, w / 2 + t + 0.05, 0, d + 0.1, st.sill, 0.02);
    // What is left of the glass: shards in the corners.
    for (const s of [-1, 1]) {
      k.glassQuad([[s * w / 2, 0, -0.2], [s * (w / 2 - 0.35), 0.02, -0.2], [s * (w / 2 - 0.08), 0.5, -0.2], [s * w / 2, 0.62, -0.2]], '#8fd0e0', 0.12);
      k.glassQuad([[s * w / 2, h, -0.2], [s * (w / 2 - 0.5), h, -0.2], [s * (w / 2 - 0.1), h - 0.3, -0.2], [s * w / 2, h - 0.5, -0.2]], '#8fd0e0', 0.12);
    }
  }
  if (st.light) {
    k.glowBox(-w / 2 + 0.1, h - 0.05, -0.34, w / 2 - 0.1, h, -0.26, st.light, 7);
    k.lamp([0, h - 0.25, -0.2], st.light, 3.2, 8);
  }
}

export function awning(k: Kit, w: number, depth: number, cloth: Mat, drop = 0.55): void {
  const m = k.m;
  const n = Math.max(3, Math.round(w / 0.5));
  for (let i = 0; i < n; i++) {
    const a = -w / 2 + (i / n) * w, b = -w / 2 + ((i + 1) / n) * w;
    const c = i % 2 ? cloth : P.cloth;
    m.quad([a, -drop, depth], [b, -drop, depth], [b, 0, 0.02], [a, 0, 0.02], c);
    m.quad([b, -drop - 0.01, depth], [a, -drop - 0.01, depth], [a, -0.01, 0.02], [b, -0.01, 0.02], c);
    m.quad([a, -drop - 0.22, depth + 0.01], [b, -drop - 0.22, depth + 0.01], [b, -drop, depth], [a, -drop, depth], c);
  }
  m.bar([-w / 2, -drop, depth], [w / 2, -drop, depth], 0.04, 0.04, P.steelDark);
  for (const s of [-1, 1]) m.bar([s * w * 0.46, -0.7, 0.02], [s * w * 0.46, -drop, depth - 0.02], 0.03, 0.03, P.steelDark);
}

export function acUnit(k: Kit, s = 1): void {
  const m = k.m;
  m.cbox(0, 0, 0.2 * s, 0.85 * s, 0.6 * s, 0.36 * s, P.white, 0.04);
  m.at(-0.12 * s, 0, 0.385 * s, () => {
    m.rod([0, 0, 0], [0, 0, 0.02], 0.22 * s, P.black, 16);
    for (let i = 0; i < 4; i++) m.bar([0, 0, 0.03], [Math.cos(i * 1.57) * 0.2 * s, Math.sin(i * 1.57) * 0.2 * s, 0.03], 0.02, 0.02, P.steel, 0);
  });
  m.box(-0.45 * s, -0.36 * s, 0, 0.45 * s, -0.31 * s, 0.4 * s, P.rust, 0.01);
  m.tube([[0.35 * s, -0.2 * s, 0.1], [0.55 * s, -0.5 * s, 0.06], [0.55 * s, -1.4 * s, 0.04]], 0.025, P.black, 5);
}

export function pipeRun(k: Kit, h: number, r = 0.07, paint: Mat = P.steel): void {
  const m = k.m;
  m.rod([0, 0, 0.1], [0, h, 0.1], r, paint, 8);
  for (let y = 0.5; y < h; y += 1.6) {
    m.rod([0, y, 0.1], [0, y + 0.09, 0.1], r * 1.35, P.steelDark, 8);
    m.box(-0.03, y, 0, 0.03, y + 0.09, 0.1, P.steelDark, 0);
  }
}

/** Wall lamp on a bracket, lighting the pavement. */
export function wallLamp(k: Kit, hex: string, power = 10, reach = 1.1, cone = true): void {
  const m = k.m;
  m.box(-0.08, -0.25, 0, 0.08, 0.15, 0.08, P.steelDark, 0.01);
  m.tube([[0, 0, 0.05], [0, 0.22, 0.3], [0, 0.24, reach * 0.7], [0, 0.12, reach]], 0.03, P.steelDark, 6);
  m.at(0, 0.06, reach, () => m.lathe([[0.02, 0.12], [0.2, -0.02], [0.22, -0.08]], P.steelDark, 12));
  k.glowBox(-0.11, -0.05, reach - 0.11, 0.11, -0.01, reach + 0.11, hex, 22);
  k.lamp([0, -0.2, reach], hex, power, 15, [0, -1, 0.1], 72);
  if (cone) k.cone([0, -0.05, reach], [0, -1, 0.06], 3.6, 0.12, 1.7, hex, 0.5);
}

export function balcony(k: Kit, w: number, d: number, rail: Mat, plant: boolean): void {
  const m = k.m;
  m.box(-w / 2, -0.16, 0, w / 2, 0, d, P.concS2, 0.03);
  for (const s of [-1, 1]) m.bar([s * (w / 2 - 0.15), -0.16, 0.05], [s * (w / 2 - 0.15), -0.16, d - 0.1], 0.12, 0.18, P.steelDark);
  m.bar([-w / 2, 1.0, d - 0.03], [w / 2, 1.0, d - 0.03], 0.05, 0.05, rail);
  for (const s of [-1, 1]) m.bar([s * w / 2, 1.0, 0], [s * w / 2, 1.0, d - 0.03], 0.05, 0.05, rail);
  const n = Math.round(w / 0.14);
  for (let i = 0; i <= n; i++) m.box(-w / 2 + (i / n) * w - 0.01, 0, d - 0.04, -w / 2 + (i / n) * w + 0.01, 1, d - 0.02, rail, 0);
  if (plant) {
    m.box(-w * 0.35, 0.72, d, w * 0.35, 0.96, d + 0.22, P.brick, 0.02);
    for (let i = 0; i < 5; i++) k.leafCloud([-w * 0.3 + (i / 4) * w * 0.6, 1.0, d + 0.12], 0.3, 34, i % 2 ? GREEN : BLOSSOM, 0.11, 0.8, 0.1);
    for (let i = 0; i < 26; i++) k.leaf([-w * 0.34 + k.r() * w * 0.68, 0.7 - k.r() * 0.7, d + 0.24], 0.12, GREEN);
  }
}

export function laundry(k: Kit, a: V3, b: V3, n: number): void {
  k.m.cable(a, b, 0.22, 0.012, P.black, 8);
  const c = [P.clothBlue, P.clothRed, P.cloth, P.clothOrange, P.clothTeal];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.7) / (n + 0.5);
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - 0.22 * 4 * t * (1 - t), z = a[2] + (b[2] - a[2]) * t;
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const ux = ((b[0] - a[0]) / len) * 0.2, uz = ((b[2] - a[2]) / len) * 0.2, h = 0.4 + k.r() * 0.35, sw = (k.r() - 0.5) * 0.12;
    const p = c[Math.floor(k.r() * c.length)];
    k.m.quad([x - ux, y - h, z - uz + sw], [x + ux, y - h, z + uz + sw], [x + ux, y, z + uz], [x - ux, y, z - uz], p);
    k.m.quad([x + ux, y - h, z + uz + sw], [x - ux, y - h, z - uz + sw], [x - ux, y, z - uz], [x + ux, y, z + uz], p);
  }
}

/** A projecting sign: a lit box hung off the wall, read from both sides. Local x is thickness. */
export function blade(k: Kit, words: string, hex: string, h: number, out = 0.25, flick = 0): void {
  const t = k.text(words, { vertical: true, glow: true, color: hex, px: 110 });
  const w = h * t.ratio, m = k.m;
  m.box(-0.09, 0, out, 0.09, h, out + w, P.black, 0.02);
  for (const y of [h * 0.12, h * 0.88]) m.bar([0, y, 0], [0, y, out], 0.06, 0.06, P.steelDark);
  for (const s of [-1, 1]) {
    k.neon(t.uv, [s * 0.1, h / 2, out + w / 2], s * (Math.PI / 2), w, h, 4.2, flick);
    for (const z of [out + 0.04, out + w - 0.04]) k.glowBar([s * 0.1, 0.06, z], [s * 0.1, h - 0.06, z], 0.018, hex, 7, flick);
  }
  for (let i = 0; i < Math.max(1, Math.round(h / 1.6)); i++) for (const s of [-1, 1]) k.lamp([s * 0.6, ((i + 0.5) / Math.max(1, Math.round(h / 1.6))) * h, out + w / 2], hex, 2.6, 11);
}
/** Flat lit sign on the wall; origin is its middle. */
export function marquee(k: Kit, words: string, hex: string, h: number, o: { box?: boolean; power?: number; flick?: number; weight?: number; spacing?: string; kk?: number; sub?: string } = {}): number {
  const t = k.text(words, { glow: true, color: hex, px: 150, weight: o.weight ?? 700, spacing: o.spacing ?? '6px', sub: o.sub });
  const w = h * t.ratio, m = k.m;
  if (o.box) {
    m.box(-w / 2 - 0.1, -h / 2, 0, w / 2 + 0.1, h / 2, 0.12, P.black, 0.03);
    for (const y of [-h / 2 + 0.03, h / 2 - 0.03]) k.glowBar([-w / 2, y, 0.14], [w / 2, y, 0.14], 0.018, hex, 6, o.flick ?? 0);
  }
  k.neon(t.uv, [0, 0, 0.14], 0, w, h, o.kk ?? 4.5, o.flick ?? 0);
  const n = Math.max(1, Math.round(w / 2.2));
  for (let i = 0; i < n; i++) k.lamp([-w / 2 + ((i + 0.5) / n) * w, 0, 0.9], hex, (o.power ?? 3) * Math.min(1.4, h), 13);
  return w;
}

export function railing(k: Kit, a: V3, b: V3, h = 1, paint: Mat = P.steelDark, every = 1.5): void {
  const m = k.m;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(1, Math.round(len / every));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    m.rod(p, [p[0], p[1] + h, p[2]], 0.025, paint, 6);
  }
  for (const y of [h, h * 0.55]) m.rod([a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], y === h ? 0.032 : 0.018, paint, 6);
}

/** Stairs drawn over a ramp: local x across (w), climbing from z=0,y=0 to z=len,y=rise. */
export function stairs(k: Kit, w: number, len: number, rise: number, tread: Mat, edge: string | null): void {
  const m = k.m, n = Math.round(rise / 0.18);
  for (const s of [-1, 1]) {
    m.bar([s * (w / 2 - 0.06), -0.16, 0], [s * (w / 2 - 0.06), rise - 0.16, len], 0.1, 0.36, P.steelDark);
    if (edge) k.glowBar([s * (w / 2 - 0.12), 0.06, 0], [s * (w / 2 - 0.12), rise + 0.04, len], 0.02, edge, 4);
    railing(k, [s * (w / 2 - 0.06), 0.08, 0.2], [s * (w / 2 - 0.06), rise + 0.02, len - 0.1], 0.95, P.steelDark, 1.6);
  }
  for (let i = 0; i < n; i++) {
    const z0 = (i / n) * len, y = ((i + 0.55) / n) * rise;
    m.box(-w / 2 + 0.1, y - 0.06, z0, w / 2 - 0.1, y, z0 + len / n + 0.03, tread, 0.01);
    if (edge && i % 1 === 0) k.glowBox(-w / 2 + 0.14, y - 0.03, z0 - 0.006, w / 2 - 0.14, y - 0.018, z0, edge, 0.5);
  }
}

// ---------------------------------------------------------------- vehicles (length along local z, ground at y = 0)

type Ring = [number, number][];
/** Skin over cross-sections: hard along the sides, smooth along the length. */
function loft(k: Kit, sec: { z: number; r: Ring }[], paint: Mat, caps = true): void {
  const n = sec[0].r.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const qn: V3[] = [];
    for (let s = 0; s < sec.length - 1; s++) {
      const a = sec[s], b = sec[s + 1];
      const e1 = [a.r[j][0] - a.r[i][0], a.r[j][1] - a.r[i][1], 0], e2 = [b.r[i][0] - a.r[i][0], b.r[i][1] - a.r[i][1], b.z - a.z];
      const c: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(...c) || 1;
      qn.push([c[0] / l, c[1] / l, c[2] / l]);
    }
    const ps: V3[] = [], ns: V3[] = [], tri: number[] = [];
    for (let s = 0; s < sec.length; s++) {
      const p = qn[Math.max(0, s - 1)], q = qn[Math.min(qn.length - 1, s)];
      const v: V3 = [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
      ps.push([sec[s].r[i][0], sec[s].r[i][1], sec[s].z], [sec[s].r[j][0], sec[s].r[j][1], sec[s].z]);
      ns.push(v, v);
      if (s < sec.length - 1) tri.push(s * 2, s * 2 + 1, s * 2 + 3, s * 2, s * 2 + 3, s * 2 + 2);
    }
    k.m.raw(ps, ns, tri, paint);
  }
  if (caps) for (const [e, sg] of [[sec[0], -1], [sec[sec.length - 1], 1]] as const) {
    const ps: V3[] = e.r.map((p) => [p[0], p[1], e.z]);
    const tri: number[] = [];
    for (let i = 1; i < n - 1; i++) sg > 0 ? tri.push(0, i, i + 1) : tri.push(0, i + 1, i);
    k.m.raw(ps, ps.map(() => [0, 0, sg] as V3), tri, paint);
  }
}

export function wheel(k: Kit, x: number, z: number, r: number, w: number): void {
  const s = Math.sign(x);
  k.m.rod([x - (s * w) / 2, r, z], [x + (s * w) / 2, r, z], r, P.rubber, 18);
  k.m.rod([x + s * w * 0.5, r, z], [x + s * w * 0.56, r, z], r * 0.62, P.steel, 12);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.2566;
    k.m.bar([x + s * w * 0.58, r, z], [x + s * w * 0.58, r + Math.sin(a) * r * 0.56, z + Math.cos(a) * r * 0.56], 0.06, 0.05, P.steelDark, 0);
  }
}

const gloss = (hex: string): Mat => mat(L.paint, hex, 0.55, 0.75);
const lacquer = (hex: string): Mat => mat(L.clad, hex, 0.75, 0.35);
const glassBlack: Mat = mat(L.clad, '#12161c', 0.25, 0.35);

/** A low car, w x h x len. */
export function car(k: Kit, w: number, h: number, len: number, hex: string, lights: 'hazard' | 'off' | 'on' = 'off', taxi = false): void {
  const m = k.m, body = lacquer(hex), hl = len / 2, a = w / 2;
  const trim = mat(L.clad, '#15171b', 1.6, 0.4), chrome = mat(L.clad, '#aeb4ba', 0.6, 0.4);
  // Body: bumpers, wings, a long bonnet and a short tail, all one skin.
  const ring = (f: number, y0: number, y1: number): Ring => {
    const A = a * f, H = y1 - y0;
    const R: Ring = [[A * 0.86, y0], [A * 0.965, y0 + H * 0.1], [A, y0 + H * 0.34], [A * 0.985, y0 + H * 0.58], [A * 0.965, y0 + H * 0.72], [A * 0.925, y0 + H * 0.88], [A * 0.84, y0 + H * 0.97], [A * 0.6, y1 + 0.012]];
    return [[-A * 0.86, y0], ...R, [0, y1 + 0.028], ...R.slice(1).reverse().map(([x, y]) => [-x, y] as [number, number])];
  };
  const S: [number, number, number, number][] = [
    [-hl, 0.8, 0.33, 0.52], [-hl + 0.05, 0.88, 0.27, 0.575], [-hl + 0.18, 0.955, 0.22, 0.605], [-hl + 0.45, 0.99, 0.19, 0.625], [-hl + 0.85, 1, 0.175, 0.63], [-hl + 1.5, 0.985, 0.165, 0.615],
    [0, 0.98, 0.165, 0.605], [hl - 1.55, 0.985, 0.165, 0.605], [hl - 1.25, 0.99, 0.165, 0.59], [hl - 0.85, 1, 0.175, 0.56], [hl - 0.5, 0.985, 0.19, 0.525], [hl - 0.22, 0.95, 0.22, 0.485], [hl - 0.06, 0.88, 0.26, 0.445], [hl, 0.8, 0.31, 0.4],
  ];
  loft(k, S.map(([z, f, y0, y1]) => ({ z, r: ring(f, y0 * h, y1 * h) })), body);
  // Glasshouse, roof and pillars.
  const belt = h * 0.6, G = a * 0.86, T = a * 0.66;
  const gh = (z: number, t: number): { z: number; r: Ring } => {
    const W = G + (T - G) * t, y = belt + (h * 0.965 - belt) * t;
    return { z, r: [[-G, belt - 0.03], [G, belt - 0.03], [W, y], [0, y + 0.018], [-W, y]] };
  };
  loft(k, [gh(-hl + 0.5, 0.04), gh(-hl + 0.82, 0.5), gh(-hl + 1.18, 0.95), gh(-hl + 1.5, 1), gh(-0.1, 1), gh(0.3, 0.92), gh(hl - 1.65, 0.45), gh(hl - 1.22, 0.03)], mat(L.clad, '#06080b', 0.6, 0.1));
  loft(k, [-hl + 1.12, -hl + 1.5, -0.1, 0.26].map((z, i) => ({ z, r: [[-T * 1.02, h * 0.93], [T * 1.02, h * 0.93], [T * 0.96, h * (i % 3 ? 0.988 : 0.965)], [0, h * (i % 3 ? 1.0 : 0.975)], [-T * 0.96, h * (i % 3 ? 0.988 : 0.965)]] as Ring })), body);
  // Sheets of glass that catch the sky.
  k.glassQuad([[G * 0.93, belt + 0.02, hl - 1.2], [-G * 0.93, belt + 0.02, hl - 1.2], [-T * 0.96, h * 0.94, 0.34], [T * 0.96, h * 0.94, 0.34]].reverse() as V3[], '#8fb7c4', 0.12);
  k.glassQuad([[-G * 0.93, belt + 0.02, -hl + 0.48], [G * 0.93, belt + 0.02, -hl + 0.48], [T * 0.96, h * 0.94, -hl + 1.14], [-T * 0.96, h * 0.94, -hl + 1.14]].reverse() as V3[], '#8fb7c4', 0.12);
  for (const s of [-1, 1]) {
    for (const [z0, z1, u0, u1] of [[-hl + 0.72, -0.62, -hl + 1.22, -0.6], [-0.5, hl - 1.42, -0.48, 0.24]] as const) k.glassQuad([[s * (G + 0.006), belt + 0.03, z0], [s * (G + 0.006), belt + 0.03, z1], [s * (T + 0.012), h * 0.93, u1], [s * (T + 0.012), h * 0.93, u0]], '#8fb7c4', 0.1);
    // Pillars, sill line, door cuts, handles, mirrors.
    m.bar([s * G * 1.0, belt, hl - 1.26], [s * T * 1.02, h * 0.955, 0.28], 0.06, 0.05, body, 0.01);
    m.bar([s * G * 1.0, belt, -hl + 0.52], [s * T * 1.02, h * 0.955, -hl + 1.14], 0.12, 0.06, body, 0.01);
    m.bar([s * G * 1.005, belt, -0.55], [s * T * 1.03, h * 0.94, -0.54], 0.02, 0.07, trim, 0);
    m.box(s * a * 0.955, h * 0.16, -hl + 1.25, s * a * 0.992, h * 0.215, hl - 1.25, trim, 0.01);
    for (const z of [-hl + 1.28, -0.55, hl - 1.5]) m.box(s * a * 0.975, h * 0.22, z - 0.006, s * a * 0.992, h * 0.585, z + 0.006, trim, 0);
    for (const z of [-0.78, 0.2]) m.box(s * a * 0.97, h * 0.5, z - 0.09, s * (a * 0.985 + 0.012), h * 0.52, z + 0.09, chrome, 0.004);
    m.at(s * a * 0.96, h * 0.63, hl - 1.36, () => m.cbox(s * 0.05, 0, 0, 0.14, 0.1, 0.1, body, 0.03));
    // Wheels set into dark arches.
    for (const z of [-hl + 0.85, hl - 0.85]) {
      m.rod([s * a * 0.8, h * 0.25, z], [s * (a + 0.004), h * 0.25, z], h * 0.262, P.black, 24);
      wheel(k, s * (a - 0.1), z, h * 0.222, 0.2);
      m.rod([s * (a + 0.005), h * 0.222, z], [s * (a + 0.02), h * 0.222, z], h * 0.13, chrome, 18);
      m.rod([s * (a + 0.02), h * 0.222, z], [s * (a + 0.026), h * 0.222, z], h * 0.05, trim, 10);
      for (let i = 0; i < 5; i++) { const q = i * 1.2566; m.bar([s * (a + 0.023), h * 0.222, z], [s * (a + 0.023), h * 0.222 + Math.sin(q) * h * 0.125, z + Math.cos(q) * h * 0.125], 0.035, 0.02, trim, 0); }
    }
    // Lamps.
    m.at(s * a * 0.62, h * 0.385, hl - 0.045, () => {
      m.cbox(0, 0, 0, a * 0.42, h * 0.085, 0.09, trim, 0.02);
      for (const q of [-0.1, 0.09]) k.glowBox(q * a * 1.9 - 0.06, -0.03, 0.04, q * a * 1.9 + 0.06, 0.03, 0.05, '#fff2d0', lights === 'on' ? 18 : 0.9);
    }, s * 0.16);
    m.at(s * a * 0.6, h * 0.5, -hl + 0.02, () => {
      m.cbox(0, 0, 0, a * 0.46, h * 0.07, 0.06, trim, 0.015);
      k.glowBox(-a * 0.2, -0.022, -0.04, a * 0.2, 0.022, -0.03, '#ff2a1a', lights === 'off' ? 0.5 : 9, lights === 'hazard' ? 0.5 : 0);
    }, s * 0.12);
    if (lights === 'hazard') k.lamp([s * w * 0.35, h * 0.5, -hl - 0.4], '#ff3010', 1.1, 7);
    if (lights === 'on') {
      k.lamp([s * w * 0.3, h * 0.36, hl + 0.4], '#ffe6b8', 9, 16, [0, -0.12, 1], 34);
      k.cone([s * w * 0.3, h * 0.36, hl], [0, -0.06, 1], 5, 0.1, 0.9, '#ffe6b8', 0.35);
    }
  }
  // Grille, bumpers, plates, wipers.
  m.cbox(0, h * 0.365, hl - 0.005, a * 0.8, h * 0.06, 0.05, trim, 0.01);
  for (let i = 0; i < 3; i++) m.cbox(0, h * 0.345 + i * h * 0.02, hl + 0.022, a * 0.76, 0.008, 0.012, chrome, 0);
  m.cbox(0, h * 0.255, hl - 0.06, a * 1.55, h * 0.09, 0.16, trim, 0.03);
  m.cbox(0, h * 0.29, -hl + 0.07, a * 1.55, h * 0.1, 0.16, trim, 0.03);
  m.cbox(0, h * 0.26, hl + 0.025, 0.46, 0.11, 0.01, P.white, 0);
  m.cbox(0, h * 0.42, -hl - 0.012, 0.46, 0.11, 0.01, P.white, 0);
  for (const q of [-0.35, 0.15]) m.bar([q * a, belt + 0.02, hl - 1.17], [q * a + 0.42, belt + 0.13, hl - 1.4], 0.02, 0.012, trim, 0);
  if (taxi) {
    const t = k.text('TAXI', { color: '#ffe9a8', glow: true, px: 80 });
    k.neon(t.uv, [0, h * 0.75, -hl + 0.62], Math.PI, 0.5, 0.24, 3);
  }
}

/** A van taxi that fills 3 x 2.2 x 4. */
export function vanTaxi(k: Kit, w: number, h: number, len: number, hex: string): void {
  const m = k.m, body = gloss(hex), hl = len / 2;
  const R = (wf: number, y0: number, ym: number, yt: number, tf: number): Ring => {
    const a = (w / 2) * wf;
    return [[-a, y0], [a, y0], [a, ym], [a * tf, yt], [-a * tf, yt], [-a, ym]];
  };
  loft(k, [{ z: -hl, r: R(0.94, 0.5, h * 0.55, h * 0.9, 0.86) }, { z: -hl + 0.2, r: R(1, 0.34, h * 0.58, h, 0.88) }, { z: hl - 1.2, r: R(1, 0.34, h * 0.58, h, 0.88) }, { z: hl - 0.45, r: R(0.98, 0.34, h * 0.52, h * 0.62, 0.9) }, { z: hl, r: R(0.86, 0.5, h * 0.4, h * 0.46, 0.9) }], body);
  for (const s of [-1, 1]) {
    for (const [z0, z1] of [[-hl + 0.35, -hl + 1.35], [-hl + 1.5, hl - 1.35]]) m.at(s * w * 0.472, h * 0.76, (z0 + z1) / 2, () => m.cbox(0, 0, 0, 0.06, h * 0.28, z1 - z0, glassBlack, 0.02), 0, 0, s * 0.13);
    for (const z of [-hl + 0.8, hl - 0.8]) {
      m.rod([s * w * 0.45, 0.42, z], [s * w * 0.504, 0.42, z], 0.5, P.black, 18);
      wheel(k, s * w * 0.46, z, 0.4, 0.24);
    }
    k.glowBox(s * w * 0.3, h * 0.45, -hl, s * w * 0.42, h * 0.6, -hl - 0.03, '#ff2a1a', 6, 0.5);
    k.glowBox(s * w * 0.24, h * 0.3, hl + 0.02, s * w * 0.4, h * 0.36, hl - 0.02, '#fff2d0', 2);
    for (let i = 0; i < 18; i++) m.box(s * w * 0.501, h * 0.46 + (i % 2) * 0.09, -hl + 0.3 + i * 0.17, s * w * 0.506, h * 0.46 + 0.09 + (i % 2) * 0.09, -hl + 0.47 + i * 0.17, P.black, 0);
  }
  m.at(0, h * 0.78, hl - 0.83, () => {
    m.cbox(0, 0, 0, w * 0.8, 0.06, 0.95, glassBlack, 0.02);
    k.glassQuad([[-w * 0.39, 0.04, 0.46], [w * 0.39, 0.04, 0.46], [w * 0.39, 0.04, -0.46], [-w * 0.39, 0.04, -0.46]], '#8fb7c4', 0.1);
  }, 0, 0.86);
  m.cbox(0, 0.5, hl - 0.02, w * 0.84, 0.24, 0.14, P.steelDark, 0.04);
  m.cbox(0, h * 0.36, hl + 0.0, w * 0.4, 0.12, 0.05, P.black, 0.01);
  for (const s of [-1, 1]) {
    for (const z of [-hl + 1.42, hl - 1.3]) m.box(s * w * 0.499, 0.4, z - 0.008, s * w * 0.503, h * 0.58, z + 0.008, P.black, 0);
    m.at(s * w * 0.5, h * 0.62, hl - 1.15, () => m.cbox(s * 0.02, 0, 0, 0.12, 0.2, 0.12, P.black, 0.03));
    k.glassQuad([[s * (w * 0.5 + 0.004), h * 0.63, -hl + 1.52], [s * (w * 0.5 + 0.004), h * 0.63, hl - 1.38], [s * (w * 0.46 + 0.012), h * 0.9, hl - 1.38], [s * (w * 0.46 + 0.012), h * 0.9, -hl + 1.52]], '#8fb7c4', 0.08);
  }
  m.at(0, h * 0.76, -hl + 0.07, () => m.cbox(0, 0, 0, w * 0.74, h * 0.24, 0.05, glassBlack, 0.02));
  const t = k.text('TAXI', { color: '#ffe9a8', glow: true, px: 80 });
  m.box(-0.55, h - 0.12, -0.5, 0.55, h + 0.02, 0.1, P.black, 0.03);
  for (const s of [0, 1]) k.neon(t.uv, [0, h * 0.94, s ? 0.12 : -0.52], s ? 0 : Math.PI, 0.7, 0.26, 4);
  k.lamp([0, h + 0.5, 0], '#ffcf5a', 1.6, 7);
}

/** A city bus, w x h x len. */
export function bus(k: Kit, w: number, h: number, len: number, hex: string, stripe: string, route: string, dead = false): void {
  const m = k.m, body = gloss(hex), st = gloss(stripe), hl = len / 2, a = w / 2;
  const R = (f: number, y0: number, yt: number): Ring => [[-a * f, y0], [a * f, y0], [a * f, h * 0.36], [a * f * 0.99, yt - 0.28], [a * f * 0.88, yt], [-a * f * 0.88, yt], [-a * f * 0.99, yt - 0.28], [-a * f, h * 0.36]];
  loft(k, [{ z: -hl, r: R(0.94, 0.42, h - 0.12) }, { z: -hl + 0.18, r: R(1, 0.32, h) }, { z: hl - 0.5, r: R(1, 0.32, h) }, { z: hl - 0.12, r: R(0.97, 0.36, h - 0.06) }, { z: hl, r: R(0.9, 0.5, h - 0.3) }], body);
  for (const s of [-1, 1]) {
    m.box(s * a, 0.4, -hl + 0.3, s * (a + 0.012), 0.78, hl - 0.4, st, 0);
    m.prism([[-hl + 2, 0.8], [-hl + 4.5, 0.8], [-hl + 6, h * 0.42], [-hl + 3.5, h * 0.42]], 0, 0.001, st, false);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const z0 = -hl + 0.5 + i * ((len - 1.4) / n), z1 = z0 + (len - 1.4) / n - 0.12;
      m.box(s * (a - 0.02), h * 0.43, z0, s * (a + 0.02), h * 0.82, z1, glassBlack, 0.02);
      if (!dead) k.window([s * (a + 0.024), h * 0.625, (z0 + z1) / 2], (s * Math.PI) / 2, z1 - z0 - 0.06, h * 0.37, 0.85, '#ffd9a0');
      m.box(s * (a + 0.0), 0.4, z1 + 0.045, s * (a + 0.016), h * 0.43, z1 + 0.06, P.black, 0);
    }
    for (const z of [-hl + 2, -hl + 3.1, hl - 2]) {
      m.rod([s * (a - 0.1), 0.52, z], [s * (a + 0.015), 0.52, z], 0.6, P.black, 20);
      wheel(k, s * (a - 0.12), z, 0.5, 0.28);
    }
    m.box(s * (a + 0.02), h * 0.15, hl - 3.5, s * (a + 0.03), h * 0.82, hl - 3.46, P.black, 0);
    k.glowBox(s * a * 0.55, 0.7, hl + 0.03, s * a * 0.85, 0.85, hl - 0.05, '#fff2d0', dead ? 0.4 : 10);
    k.glowBox(s * a * 0.6, 0.8, -hl - 0.02, s * a * 0.85, 1.1, -hl + 0.05, '#ff2a1a', dead ? 0.4 : 7, 0.4);
  }
  m.at(0, h * 0.62, hl - 0.03, () => {
    m.cbox(0, 0, 0, w * 0.84, h * 0.42, 0.06, glassBlack, 0.03);
    k.glassQuad([[-w * 0.41, -h * 0.2, 0.035], [w * 0.41, -h * 0.2, 0.035], [w * 0.41, h * 0.2, 0.035], [-w * 0.41, h * 0.2, 0.035]], '#8fb7c4', 0.1);
    m.cbox(0, 0, 0.04, 0.03, h * 0.41, 0.02, P.black, 0);
    for (const q of [-0.5, 0.3]) m.bar([q, -h * 0.2, 0.05], [q + 0.5, h * 0.02, 0.05], 0.03, 0.02, P.black, 0);
  }, 0, -0.07);
  m.cbox(0, 0.56, hl + 0.0, w * 0.92, 0.3, 0.12, P.steelDark, 0.05);
  m.cbox(0, h * 0.33, hl + 0.005, w * 0.5, 0.1, 0.04, P.black, 0.01);
  for (const s of [-1, 1]) m.at(s * (a + 0.06), h * 0.72, hl - 0.1, () => { m.cbox(0, 0, 0, 0.12, 0.4, 0.14, P.black, 0.04); m.bar([0, 0.2, 0], [-s * 0.12, 0.36, 0], 0.04, 0.04, P.black, 0); });
  for (const z of [-hl + 4.6, 0.6]) m.box(-a * 0.7, h - 0.02, z, a * 0.7, h + 0.16, z + 1.8, P.white, 0.06);
  m.box(-w * 0.4, h * 0.5, -hl - 0.015, w * 0.4, h * 0.8, -hl + 0.02, glassBlack, 0.02);
  const t = k.text(route, { color: '#ffb53a', glow: true, px: 80, spacing: '4px' });
  const tw = Math.min(w * 0.75, 0.36 * t.ratio);
  m.box(-w * 0.42, h * 0.85, hl - 0.2, w * 0.42, h * 0.96, hl + 0.02, P.black, 0.02);
  k.neon(t.uv, [0, h * 0.905, hl + 0.03], 0, tw, 0.34, dead ? 1.2 : 5, dead ? 0.9 : 0.1);
  for (const s of [-1, 1]) k.neon(t.uv, [s * (a + 0.03), h * 0.885, hl - 2.4], s * Math.PI / 2, 1.5, 0.3, dead ? 1 : 4, dead ? 0.9 : 0);
  m.box(-a * 0.6, h - 0.03, -hl + 1.2, a * 0.6, h + 0.0, -hl + 3.4, P.steelDark, 0.03);
  if (!dead) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) k.lamp([s * (a + 0.5), h * 0.6, -hl + 2 + i * 4], '#ffd9a0', 1.2, 6);
}

/** A 2.6 m shipping container, len along local x. */
export function container(k: Kit, len: number, h: number, d: number, paint: Mat, label: string, hex = '#ffffff'): void {
  const m = k.m, hl = len / 2, hd = d / 2;
  m.box(-hl + 0.06, 0.12, -hd + 0.06, hl - 0.06, h - 0.1, hd - 0.06, paint, 0.01);
  const fr: Mat = { ...paint, l: L.paint };
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    m.box(x * hl, 0, z * hd, x * (hl - 0.14), h, z * (hd - 0.14), fr, 0.02);
    for (const y of [0, h - 0.16]) m.box(x * (hl + 0.005), y, z * (hd + 0.005), x * (hl - 0.18), y + 0.16, z * (hd - 0.18), P.steelDark, 0.02);
  }
  for (const z of [-1, 1]) for (const y of [0.02, h - 0.14]) m.box(-hl, y, z * hd, hl, y + 0.13, z * (hd - 0.1), fr, 0.02);
  for (const x of [-1, 1]) for (const y of [0.02, h - 0.14]) m.box(x * hl, y, -hd, x * (hl - 0.1), y + 0.13, hd, fr, 0.02);
  for (const z of [-0.75, -0.3, 0.3, 0.75]) {
    m.rod([hl + 0.02, 0.15, z * hd], [hl + 0.02, h - 0.15, z * hd], 0.025, P.steel, 6);
    m.box(hl, 1.0, z * hd - 0.06, hl + 0.05, 1.1, z * hd + 0.14, P.steelDark, 0);
  }
  const t = k.text(label, { color: hex, px: 110, weight: 600, spacing: '3px' });
  const tw = Math.min(len * 0.6, 0.9 * t.ratio);
  for (const z of [-1, 1]) k.decal(t.uv, [len * 0.12 * z, h * 0.62, z * (hd - 0.03)], z > 0 ? 0 : Math.PI, tw, tw / t.ratio, '#ffffff', 0, 0.7);
}

/** Concrete blast-wall segments standing in a row: len along x, height h, thickness d. */
export function blastWall(k: Kit, len: number, h: number, d: number, paint: Mat, zero: boolean): void {
  const m = k.m;
  const n = Math.max(1, Math.round(len / 1.5));
  for (let i = 0; i < n; i++) {
    const a = -len / 2 + (i / n) * len + 0.015, b = -len / 2 + ((i + 1) / n) * len - 0.015;
    if (zero) {
      const lean = 0.06 * (i % 2 ? 1 : -1);
      m.prism([[a, 0], [b, 0], [b, h * 0.87], [(a + b) / 2 + lean, h], [a, h * 0.9]], -d * 0.5, d * 0.5, P.machine);
      k.glowBox(b + 0.005, 0.15, -d * 0.3, b + 0.025, h * 0.8, d * 0.3, CRIMSON, 5);
      m.box(a + 0.18, h * 0.2, d * 0.5, b - 0.18, h * 0.62, d * 0.5 + 0.04, P.machineHi, 0.03);
      m.box(a + 0.18, h * 0.2, -d * 0.5 - 0.04, b - 0.18, h * 0.62, -d * 0.5, P.machineHi, 0.03);
    } else {
      m.at(0, 0, 0, () => m.prism([[-d / 2, 0], [d / 2, 0], [d / 2, 0.3], [d * 0.42, 0.6], [d * 0.4, h - 0.05], [d * 0.36, h], [-d * 0.36, h], [-d * 0.4, h - 0.05], [-d * 0.42, 0.6], [-d / 2, 0.3]], a, b, paint), Math.PI / 2);
      m.tube([[(a + b) / 2 - 0.12, h - 0.02, 0], [(a + b) / 2 - 0.1, h + 0.06, 0], [(a + b) / 2 + 0.1, h + 0.06, 0], [(a + b) / 2 + 0.12, h - 0.02, 0]], 0.02, P.rust, 5);
    }
  }
  if (zero) {
    k.lamp([0, h * 0.5, d * 0.5 + 0.8], CRIMSON, 2.2, 8);
    k.lamp([0, h * 0.5, -d * 0.5 - 0.8], CRIMSON, 2.2, 8);
  }
}

/** Open steelwork between two points: chords and zigzag, w wide and h tall. */
export function truss(k: Kit, a: V3, b: V3, w: number, h: number, paint: Mat, bay = 1.6, t = 0.14): void {
  const m = k.m;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const u = d.map((v) => v / len);
  const hz = Math.hypot(u[0], u[2]) || 1;
  const s: V3 = Math.abs(u[1]) > 0.98 ? [1, 0, 0] : [-u[2] / hz, 0, u[0] / hz];
  const up: V3 = Math.abs(u[1]) > 0.98 ? [0, 0, 1] : [s[1] * u[2] - s[2] * u[1], s[2] * u[0] - s[0] * u[2], s[0] * u[1] - s[1] * u[0]].map((v) => -v * 1) as V3;
  const at = (q: number, i: number, j: number): V3 => [a[0] + u[0] * q + s[0] * i * w * 0.5 + up[0] * j * h * 0.5, a[1] + u[1] * q + s[1] * i * w * 0.5 + up[1] * j * h * 0.5, a[2] + u[2] * q + s[2] * i * w * 0.5 + up[2] * j * h * 0.5];
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.bar(at(0, i, j), at(len, i, j), t, t, paint);
  const n = Math.max(1, Math.round(len / bay));
  for (let q = 0; q < n; q++) {
    const z0 = (q / n) * len, z1 = ((q + 1) / n) * len, f = q % 2 ? 1 : -1;
    for (const i of [-1, 1]) m.bar(at(z0, i, f), at(z1, i, -f), t * 0.55, t * 0.55, paint, 0.01);
    for (const j of [-1, 1]) m.bar(at(z0, f, j), at(z1, -f, j), t * 0.55, t * 0.55, paint, 0.01);
    for (const i of [-1, 1]) m.bar(at(z0, i, -1), at(z0, i, 1), t * 0.6, t * 0.6, paint, 0.01);
    for (const j of [-1, 1]) m.bar(at(z0, -1, j), at(z0, 1, j), t * 0.6, t * 0.6, paint, 0.01);
  }
}

/** I-beam from a to b. */
export function ibeam(k: Kit, a: V3, b: V3, w: number, h: number, paint: Mat): void {
  const m = k.m, t = Math.min(0.06, h * 0.12);
  const dy = (h - t) / 2;
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d), flat = Math.hypot(d[0], d[2]);
  const up: V3 = flat < 1e-3 ? [1, 0, 0] : [(-d[0] * d[1]) / (flat * len), flat / len, (-d[2] * d[1]) / (flat * len)];
  for (const s of [-1, 1]) m.bar([a[0] + up[0] * dy * s, a[1] + up[1] * dy * s, a[2] + up[2] * dy * s], [b[0] + up[0] * dy * s, b[1] + up[1] * dy * s, b[2] + up[2] * dy * s], w, t, paint, 0.01);
  m.bar(a, b, t, h - t, paint, 0);
}

/** Cables with small bulbs. */
export function festoon(k: Kit, a: V3, b: V3, sag: number, hex: string[], every = 1.1, power = 0.5): void {
  k.m.cable(a, b, sag, 0.014, P.black, 14);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.round(len / every);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t) - 0.1, a[2] + (b[2] - a[2]) * t];
    const c = hex[i % hex.length];
    k.m.rod([p[0], p[1] + 0.04, p[2]], [p[0], p[1] + 0.12, p[2]], 0.025, P.black, 5);
    k.glowBall(p, 0.055, 0.075, c, 11, 0, 6);
    if (i % 3 === 1) k.lamp([p[0], p[1] - 0.2, p[2]], c, power * 3, 9);
  }
}

/** Red plates of Z.E.R.O growth, crawling over a surface: origin on it, +z out. */
export function growth(k: Kit, w: number, h: number, n: number, deep = 0.5, light = true): void {
  for (let i = 0; i < n; i++) {
    const x = (k.r() - 0.5) * w, v = Math.pow(k.r(), 1.4), y = v * h;
    const s = (0.35 + k.r() * 0.9) * (1.15 - v * 0.7);
    k.m.at(x, y, 0, () => {
      // Thick plates are set into the surface, so none stands out of it further than what is solid.
      const deepest = deep * (0.2 + k.r() * 0.8) * (1.1 - v), t = Math.min(deepest, Math.max(0.06, 0.36 - s * 0.2));
      k.m.prism([[-s * 0.5, -s * 0.6], [s * 0.35, -s * 0.75], [s * 0.55, s * 0.1], [s * 0.1, s * 0.9], [-s * 0.45, s * 0.3]], -0.05, t, k.r() < 0.3 ? P.machineHi : P.machine);
      if (k.r() < 0.45) k.glowBox(-s * 0.3, -s * 0.5, t, s * 0.18, -s * 0.44, t + 0.012, CRIMSON, 6);
    }, (k.r() - 0.5) * 0.5, (k.r() - 0.5) * 0.4, (k.r() - 0.5) * 1.2);
  }
  if (light) k.lamp([0, h * 0.3, 1.0], CRIMSON, 1.5 + n * 0.06, 9);
}

/** A thick machine cable with ribs, glowing between them. */
export function tendril(k: Kit, pts: V3[], r: number): void {
  const m = k.m;
  // Catmull-Rom through the points.
  const out: V3[] = [];
  const g = (i: number): V3 => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < 7; s++) {
    const t = s / 7, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    out.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)) as V3);
  }
  out.push(g(pts.length - 1));
  m.tube(out, r, P.machine, 10);
  for (let i = 2; i < out.length - 1; i += 2) {
    const a = out[i], b = out[i + 1];
    const e: V3 = [a[0] + (b[0] - a[0]) * 0.35, a[1] + (b[1] - a[1]) * 0.35, a[2] + (b[2] - a[2]) * 0.35];
    m.rod(a, e, r * 1.22, P.machineHi, 10);
    if (i % 6 === 2) {
      const f: V3 = [a[0] + (b[0] - a[0]) * 0.5, a[1] + (b[1] - a[1]) * 0.5, a[2] + (b[2] - a[2]) * 0.5];
      k.glowBar(e, f, r * 0.85, CRIMSON, 5);
    }
  }
}
