import * as THREE from 'three';
import { SuitForge, cyl, panel, rbox, tube, type PanelOpts, type V3 } from './forge';
import { HALF_PI } from './parts';
import type { Surface } from './surface';

/** Plates with slanted edges on a body's surface, and what is fixed to them: bolts, pouches, light seams. */

export type Bone = Parameters<SuitForge['add']>[0];
export const across: V3 = [0, 0, HALF_PI];
export const along: V3 = [HALF_PI, 0, 0];
/** The pilot's own outer side of a left limb, as an angle round Y. */
export const OUT = -HALF_PI;
export const smooth: PanelOpts = { edge: 0.005, edgeSegs: 2 };
export const hard: PanelOpts = { edge: 0.0045, edgeSegs: 1, crease: 26 };
export const flat = (y: number) => (): number => y;
export const lerp = (a: number, b: number) => (t: number): number => a + (b - a) * t;

/** Catmull-Rom through [y, rx, rz, dz] keys, by height. */
function section(rings: number[][], y: number): [number, number, number] {
  const n = rings.length - 1;
  let i = 0;
  while (i < n - 1 && y > rings[i + 1][0]) i++;
  const u = THREE.MathUtils.clamp((y - rings[i][0]) / (rings[i + 1][0] - rings[i][0]), -0.3, 1.3);
  const p = [rings[Math.max(0, i - 1)], rings[i], rings[i + 1], rings[Math.min(n, i + 2)]];
  const at = (k: number): number => {
    const [a, b, c, d] = p.map((r) => r[k] ?? 0);
    return 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  };
  return [at(1), at(2), at(3)];
}

export interface CutOpts extends PanelOpts {
  /** Outwards, metres: a second layer on the same body. */
  lift?: number;
  /** A crease down the middle of the span, metres. */
  ridge?: number;
}

/** A plate on a body's surface with slanted or curved edges: `lo` and `hi` give its edge heights across the span (0..1). */
export function cut(rings: number[][], a0: number, a1: number, lo: (t: number) => number, hi: (t: number) => number, o: CutOpts = {}): THREE.BufferGeometry {
  const [mx, mz] = section(rings, (lo(0.5) + hi(0.5)) / 2);
  return panel(
    (u, v) => {
      const a = a0 + (a1 - a0) * v;
      const y = lo(v) + (hi(v) - lo(v)) * u;
      const [rx, rz, dz] = section(rings, y);
      const r = (o.lift ?? 0) + (o.ridge ?? 0) * (1 - Math.abs(v * 2 - 1));
      return new THREE.Vector3((rx + r) * Math.sin(a), y, dz - (rz + r) * Math.cos(a));
    },
    { nu: 7, nv: 12, thick: 0.015, size: [Math.abs(hi(0.5) - lo(0.5)), (Math.abs(a1 - a0) * (mx + mz)) / 2], ...smooth, ...o },
  );
}

/** A point on a body's surface, and the turn about Y that faces a part outwards there. */
export function on(rings: number[][], a: number, y: number, lift = 0): { at: V3; rot: V3 } {
  const [rx, rz, dz] = section(rings, y);
  return { at: [(rx + lift) * Math.sin(a), y, dz - (rz + lift) * Math.cos(a)], rot: [0, -a, 0] };
}

/** Hex fasteners on a body's surface (mirrored on centre bones, paired on limbs). */
export function bolts(f: SuitForge, bone: Bone, rings: number[][], spots: [number, number][], s: Surface, lift: number, r = 0.0045, how: 'sym' | 'pair' | 'add' = 'sym'): void {
  for (const [a, y] of spots) {
    const g = cyl(r, 0.005, 6);
    g.rotateX(HALF_PI);
    f[how](bone, g, s, on(rings, a, y, lift).at, { rot: [0, -a, 0] });
  }
}

/** A pouch on a body's surface: a bag, its flap, and a buckle. */
export function pouch(f: SuitForge, bone: Bone, rings: number[][], a: number, y: number, size: V3, bag: Surface, flap: Surface, buckle: Surface, how: 'sym' | 'add' = 'sym'): void {
  const [w, h, d] = size;
  const { at, rot } = on(rings, a, y, d / 2);
  const out = (k: number, dy: number): V3 => [at[0] + k * Math.sin(a), y + dy, at[2] - k * Math.cos(a)];
  f[how](bone, rbox(w, h, d, 0.008, 2), bag, at, { rot });
  f[how](bone, rbox(w * 1.06, h * 0.34, d * 0.5, 0.006, 2), flap, out(d * 0.32, h * 0.36), { rot });
  f[how](bone, rbox(w * 0.26, h * 0.3, 0.005, 0.002), flap, out(d * 0.54, h * 0.1), { rot });
  f[how](bone, rbox(w * 0.34, 0.01, 0.006, 0.002), buckle, out(d * 0.56, h * 0.02), { rot });
}

/** A light line lying on a body's surface. */
export function seam(f: SuitForge, bone: Bone, rings: number[][], from: [number, number], to: [number, number], glow: string, how: 'glow' | 'glowSym' | 'glowPair', lift = 0.001, r = 0.0018): void {
  const pts = Array.from({ length: 6 }, (_, i) => on(rings, from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5, lift).at);
  f[how](bone, tube(pts, r, 5), glow);
}
