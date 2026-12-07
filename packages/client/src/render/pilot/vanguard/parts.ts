import * as THREE from 'three';
import type { BoneName } from '../rig';
import { SuitForge, cyl, dome, lathe, limb, rbox, segments, sphere, type BoneMeshes, type V3 } from './forge';
import type { LauncherMount } from './launcher';
import { KIND, surf, type Surface } from './surface';

/**
 * What both Vanguard suits share: the bodies under the armour (a human in an
 * undersuit; a synthetic frame), gloves, boots, thruster cans, and what a suit
 * build hands to the game.
 */

export type { V3 };
export const HALF_PI = Math.PI / 2;

/** One build of a suit, at one detail level. */
export interface SuitBuild {
  bones: Partial<Record<BoneName, BoneMeshes>>;
  /** The lift arm that carries the shoulder launcher (launcher.ts). */
  mount: LauncherMount;
  /**
   * The gimballed nozzles, one per thruster: the bell turns on a ball joint at
   * each pivot (chest space), and its flame leaves from `flameAt` in the
   * nozzle's own space.
   */
  nozzle: BoneMeshes;
  /** The weapon's coolant cell, in its own space: it sits at `cellAt` on the weapon forearm, and the free hand swaps it on a reload. */
  cell: BoneMeshes;
  cellAt: V3;
  pivots: V3[];
  flameAt: V3;
  flameSize: number;
  flame: string;
  glow: string;
  /** 0..1: dirt on the whole suit. */
  grime: number;
  /** How hard the lights burn. */
  glowBoost: number;
  emissive?: string;
  emissiveIntensity?: number;
  triangles: number;
}

export interface BodySurfaces {
  suit: Surface;
  /** A second shade for panels sewn into the undersuit. */
  suit2: Surface;
}

/** Surfaces used across suits. */
export const COMMON = {
  rubber: surf('#1b1c1e', 0.82, 0, 0.5, KIND.rubber),
  steel: surf('#a4a9ae', 0.3, 1, 0.3, KIND.metal),
  darkSteel: surf('#55595e', 0.38, 1, 0.4, KIND.metal),
  chrome: surf('#d4d8dc', 0.12, 1, 0.1, KIND.metal),
  copper: surf('#b4693a', 0.3, 1, 0.2, KIND.metal),
  brass: surf('#a88a4a', 0.35, 1, 0.3, KIND.metal),
};

/**
 * A pilot's body in an undersuit, at the game's proportions: torso in three
 * pieces (pelvis, belly, ribcage) that overlap so bending never opens a gap,
 * limbs lofted with real muscle shapes. `slim` narrows it (0..1).
 */
export function humanBody(f: SuitForge, s: BodySurfaces, slim = 0, limbBulk = 0): void {
  const k = 1 - slim * 0.12;
  const kl = k * (1 + limbBulk);
  const sc = (keys: number[][], m = k) => keys.map(([y, rx, rz, dz = 0, dx = 0]) => [y, rx * m, rz * m, dz, dx]);
  f.add('hips', limb(sc([[-0.155, 0.07, 0.065, 0.006], [-0.12, 0.138, 0.094, 0.008], [-0.05, 0.164, 0.107, 0.008], [0.03, 0.157, 0.102, 0.004], [0.12, 0.147, 0.097]])), s.suit);
  f.add('spine', limb(sc([[-0.04, 0.149, 0.099], [0.06, 0.139, 0.093], [0.14, 0.147, 0.099], [0.22, 0.161, 0.109]])), s.suit);
  f.add('chest', limb(sc([[-0.03, 0.159, 0.107], [0.06, 0.174, 0.117], [0.16, 0.185, 0.121], [0.23, 0.17, 0.112], [0.29, 0.115, 0.086], [0.33, 0.07, 0.066]])), s.suit);
  f.add('neck', limb([[-0.03, 0.058, 0.06], [0.08, 0.052, 0.055], [0.14, 0.05, 0.054]]), s.suit2);
  f.pair('upperArmL', sphere(0.058 * kl, 16, 12), s.suit, [0, -0.015, 0], { scale: [1, 1.15, 1.05] });
  f.pair('upperArmL', limb(sc([[-0.31, 0.04, 0.041], [-0.2, 0.048, 0.05], [-0.09, 0.054, 0.056], [0.0, 0.054, 0.054]], kl)), s.suit);
  f.pair('foreArmL', limb(sc([[-0.27, 0.03, 0.026], [-0.17, 0.038, 0.034], [-0.06, 0.045, 0.043], [0.025, 0.04, 0.04]], kl)), s.suit);
  f.pair('thighL', limb(sc([[-0.44, 0.052, 0.054], [-0.33, 0.064, 0.066], [-0.18, 0.078, 0.082, 0.004], [-0.04, 0.088, 0.09], [0.05, 0.08, 0.085]], kl)), s.suit);
  f.pair('shinL', limb(sc([[-0.41, 0.032, 0.034], [-0.3, 0.042, 0.046, 0.004], [-0.17, 0.052, 0.06, 0.012], [-0.05, 0.048, 0.052, 0.004], [0.035, 0.05, 0.05]], kl)), s.suit);
  // Seams: sewn-in panels down the sides of the legs and arms in the second shade.
  f.pair('thighL', limb([[-0.4, 0.012, 0.03], [-0.05, 0.012, 0.04]], { sides: 8 }), s.suit2, [-0.078 * k, 0, 0]);
  f.pair('shinL', limb([[-0.36, 0.01, 0.024], [-0.06, 0.01, 0.03]], { sides: 8 }), s.suit2, [-0.046 * k, 0, 0.004]);
}

/**
 * A synthetic body: the same outline built as bundles of fibre over a frame.
 * The limbs are fluted, so they read as muscle cord rather than cloth.
 */
export function synthBody(f: SuitForge, s: { fibre: Surface; frame: Surface }, slim = 0.1, limbBulk = 0): void {
  const k = 1 - slim * 0.15;
  const kl = k * (1 + limbBulk);
  const fl = (keys: number[][], flutes = 9, depth = 0.12, m = kl) => fluted(keys.map(([y, rx, rz, dz = 0, dx = 0]) => [y, rx * m, rz * m, dz, dx]), flutes, depth);
  f.add('hips', fl([[-0.15, 0.06, 0.055, 0.006], [-0.11, 0.125, 0.085, 0.008], [-0.04, 0.145, 0.095, 0.006], [0.04, 0.13, 0.088], [0.12, 0.12, 0.085]], 14, 0.06, k), s.fibre);
  f.add('spine', fl([[-0.04, 0.122, 0.085], [0.06, 0.108, 0.078], [0.14, 0.118, 0.085], [0.22, 0.14, 0.098]], 16, 0.09, k), s.fibre);
  f.add('chest', fl([[-0.03, 0.14, 0.098], [0.07, 0.162, 0.108], [0.16, 0.172, 0.112], [0.24, 0.158, 0.104], [0.3, 0.1, 0.078], [0.33, 0.062, 0.06]], 18, 0.07, k), s.fibre);
  f.pair('upperArmL', sphere(0.05 * k, 16, 12), s.frame, [0, -0.015, 0], { scale: [1, 1.1, 1] });
  f.pair('upperArmL', fl([[-0.31, 0.034, 0.036], [-0.2, 0.043, 0.046], [-0.09, 0.05, 0.052], [0.0, 0.048, 0.048]]), s.fibre);
  f.pair('foreArmL', fl([[-0.27, 0.026, 0.023], [-0.17, 0.034, 0.03], [-0.06, 0.041, 0.039], [0.025, 0.035, 0.035]]), s.fibre);
  f.pair('thighL', fl([[-0.44, 0.045, 0.047], [-0.33, 0.056, 0.06], [-0.18, 0.072, 0.077, 0.004], [-0.04, 0.08, 0.083], [0.05, 0.07, 0.075]], 11), s.fibre);
  f.pair('shinL', fl([[-0.41, 0.026, 0.028], [-0.3, 0.036, 0.04, 0.004], [-0.17, 0.045, 0.054, 0.012], [-0.05, 0.04, 0.045, 0.004], [0.035, 0.042, 0.042]], 10), s.fibre);
}

/** A loft whose sections are fluted: cords of fibre round the limb. */
export function fluted(keys: number[][], flutes: number, depth: number, sides = 36): THREE.BufferGeometry {
  const g = limb(keys, { sides, rows: Math.max(10, keys.length * 5) });
  // Too few sides to carry the cords at this detail: a plain loft.
  if (segments(sides, 6) < flutes * 2.5) return g;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  // Push each vertex in or out by its angle round the limb's axis.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const a = Math.atan2(x, -z);
    const f = 1 - depth * (0.5 + 0.5 * Math.cos(a * flutes));
    p.setXYZ(i, x * f, y, z * f);
  }
  g.computeVertexNormals();
  return g;
}

/** A gloved hand on handL (mirrored to handR): palm to +X, fingers down and curled in. */
export function glove(f: SuitForge, s: { palm: Surface; armour: Surface; finger: Surface }): void {
  f.pair('handL', rbox(0.034, 0.088, 0.082, 0.013, 3), s.palm, [0.004, -0.05, 0]);
  for (const [i, z] of [-0.03, -0.01, 0.01, 0.029].entries()) {
    const len = i === 3 ? 0.85 : i === 0 ? 0.95 : 1;
    f.pair('handL', rbox(0.02, 0.042 * len, 0.019, 0.008, 2), s.finger, [0.006, -0.112, z], { rot: [0, 0, 0.18] });
    f.pair('handL', rbox(0.018, 0.036 * len, 0.017, 0.007, 2), s.finger, [0.016, -0.149 * (0.97 + 0.03 * len), z], { rot: [0, 0, 0.5] });
  }
  f.pair('handL', rbox(0.022, 0.05, 0.022, 0.009, 2), s.finger, [0.02, -0.06, -0.046], { rot: [0.55, 0, 0.45] });
  // Hard knuckles and a plate over the back of the hand.
  f.pair('handL', rbox(0.012, 0.028, 0.084, 0.005, 2), s.armour, [-0.017, -0.09, 0]);
  f.pair('handL', rbox(0.01, 0.05, 0.07, 0.006, 2), s.armour, [-0.016, -0.045, 0.002]);
}

/** A machine hand: steel finger bones with knuckle joints, a plated back. */
export function machineHand(f: SuitForge, s: { frame: Surface; joint: Surface; armour: Surface }): void {
  f.pair('handL', rbox(0.03, 0.078, 0.074, 0.008, 2), s.frame, [0.003, -0.047, 0]);
  f.pair('handL', rbox(0.012, 0.07, 0.07, 0.004, 1), s.armour, [-0.017, -0.048, 0.002]);
  for (const [i, z] of [-0.028, -0.009, 0.01, 0.028].entries()) {
    const len = i === 3 ? 0.85 : 1;
    f.pair('handL', sphere(0.0095, 8, 6), s.joint, [0.004, -0.09, z]);
    f.pair('handL', cyl(0.0065, 0.042 * len, 6), s.frame, [0.008, -0.112, z], { rot: [0, 0, 0.18] });
    f.pair('handL', sphere(0.008, 8, 6), s.joint, [0.012, -0.134, z]);
    f.pair('handL', cyl(0.0055, 0.034 * len, 6, 0.0035), s.frame, [0.02, -0.152, z], { rot: [0, 0, 0.55] });
  }
  f.pair('handL', cyl(0.007, 0.05, 6), s.frame, [0.02, -0.06, -0.046], { rot: [0.55, 0, 0.45] });
}

/** A combat boot on footL (mirrored): leather shaft, toe cap, lugged sole, two straps. `low`: the shaft closes at the ankle, so a flexed foot shows no open cuff. */
export function boot(f: SuitForge, s: { leather: Surface; sole: Surface; strap: Surface; armour?: Surface; low?: boolean }): void {
  f.pair('footL', limb(s.low ? [[-0.035, 0.046, 0.053, 0.006], [0.02, 0.045, 0.049, 0.002], [0.046, 0.034, 0.037], [0.056, 0.01, 0.01]] : [[-0.035, 0.046, 0.053, 0.006], [0.05, 0.043, 0.047], [0.13, 0.049, 0.052]]), s.leather);
  f.pair('footL', rbox(0.098, 0.07, 0.235, 0.028, 3), s.leather, [0, -0.026, -0.055]);
  f.pair('footL', dome({ rx: 0.05, ry: 0.042, rz: 0.06, lat0: 0, lat1: 1.25, lon0: -1.45, lon1: 1.45, thick: 0.01 }), s.sole, [0, -0.048, -0.118]);
  f.pair('footL', rbox(0.106, 0.026, 0.262, 0.009, 2), s.sole, [0, -0.049, -0.058]);
  for (let i = 0; i < 6; i++) f.pair('footL', rbox(0.1, 0.008, 0.016, 0.003, 1), s.sole, [0, -0.061, -0.165 + i * 0.045]);
  f.pair('footL', rbox(0.108, 0.014, 0.034, 0.005, 2), s.strap, [0, 0.005, -0.06], { rot: [0.45, 0, 0] });
  f.pair('footL', rbox(0.104, 0.012, 0.03, 0.005, 2), s.strap, [0, -0.012, -0.105], { rot: [0.3, 0, 0] });
  f.pair('footL', cyl(0.006, 0.014, 8), COMMON.darkSteel, [-0.054, 0.005, -0.06], { rot: [0, 0, HALF_PI] });
  if (s.armour) {
    f.pair('footL', dome({ rx: 0.056, ry: 0.06, rz: 0.06, lat0: -0.6, lat1: 0.9, lon0: -HALF_PI - 0.9, lon1: -HALF_PI + 0.9, thick: 0.01 }), s.armour, [0, 0.01, 0.005]);
    f.pair('footL', dome({ rx: 0.055, ry: 0.05, rz: 0.065, lat0: -0.3, lat1: 1.1, lon0: Math.PI - 1.1, lon1: Math.PI + 1.1, thick: 0.01 }), s.armour, [0, -0.025, 0.02]);
  }
}

/** A thruster can along -Y without its bell: armoured body down to a closed throat, at y = -len/2. */
export function thrusterBody(r: number, len: number): THREE.BufferGeometry {
  return lathe(
    [
      [0.0001, -len / 2],
      [r * 0.6, -len / 2 + 0.002],
      [r * 0.95, -len / 2 + 0.01],
      [r, -len / 2 + 0.02],
      [r, len / 2 - 0.02],
      [r * 0.85, len / 2],
      [0.0001, len / 2 + 0.004],
    ],
    20,
  );
}

/** The bell that hangs from a thrusterBody on a ball joint: pivot at the origin, mouth at y = -bell - 0.004. */
export function nozzleBell(r: number, bell: number): THREE.BufferGeometry {
  return lathe(
    [
      [r * 0.5, 0.002],
      [r * 0.72, -0.01],
      [r * 0.98, -bell + 0.002],
      [r * 1.05, -bell - 0.004],
    ],
    20,
  );
}
