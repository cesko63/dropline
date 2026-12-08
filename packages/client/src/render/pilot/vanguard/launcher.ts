import { RingGeometry } from 'three';
import { SuitForge, cyl, lathe, rbox, slab, tube, type BoneMeshes, type V3 } from './forge';
import { TILE } from './decals';
import { HALF_PI } from './parts';
import type { Surface } from './surface';

/**
 * The shoulder launcher, carried by the suit.
 *
 * A bracket is bolted to the side of the jump kit and tied over the shoulder
 * blade to the collar. A lift arm pivots in it, driven by a hydraulic ram, and
 * holds the launcher by a trunnion on its inner side. Stowed, the arm lies back
 * and the tubes stand behind the shoulder beside the jump kit; in use the arm
 * swings up and forward and only the tubes follow the aim. Every joint is drawn
 * and every part touches the next one at any angle.
 */

/** The moving parts between the bracket (on the chest) and the launcher (the pod bone). */
export type MountPart = 'boom' | 'ram' | 'rod';

export interface LauncherMount {
  parts: Partial<Record<MountPart, BoneMeshes>>;
  /** What it is made of, for parts drawn apart from the suit (the first-person view's strut). */
  look: LauncherLook;
  triangles: number;
}

/** Where the arm pivots, on the chest; the arm turns about X. */
export const PIVOT: V3 = [0.186, 0.235, 0.172];
/** Arm length, pivot to trunnion. */
export const BOOM = 0.235;
/** Arm angle from upright (towards the back is positive): stowed, and raised. */
export const STOWED = 0.86;
export const RAISED = -0.36;
/** Where the ram is pinned: on the bracket (chest), and on the arm (its own space). */
export const RAM_BASE: V3 = [0.186, 0.085, 0.252];
export const RAM_AT: V3 = [0, 0.12, 0.03];
/** The launcher's own centre, across from the arm. */
export const POD_X = 0.3;
/** Where rockets leave the launcher, in its own space: between the two tube mouths. */
export const POD_MUZZLE: V3 = [0, 0, -0.16];
/** Each tube's centre, either side of the launcher's own. */
export const TUBE_X = 0.045;
/** The back of each tube, where its end cap is. */
export const TUBE_BACK = 0.1495;

export interface LauncherLook {
  body: Surface;
  panel: Surface;
  dark: Surface;
  /** The bracket and clamps: rough, so their flat faces do not flare. */
  mount: Surface;
  steel: Surface;
  chrome: Surface;
  hose: Surface;
  glow: string;
  /** Angular and bare (Z.E.R.O) or boxed and stencilled (Corps). */
  zero: boolean;
}

const along: V3 = [HALF_PI, 0, 0];
const across: V3 = [0, 0, HALF_PI];

/** The bracket on the chest and the launcher on the pod bone; returns the moving parts between them. */
export function launcher(f: SuitForge, k: LauncherLook): LauncherMount {
  const [px, py, pz] = PIVOT;
  // Where the strut runs, closer to the neck than the pivot.
  const ix = px - 0.018;

  // --- The bracket: two cheeks round the pivot, a foot into the jump kit's side, a
  // lower lug for the ram, and a strut over the shoulder blade to the collar.
  const cheek: [number, number][] = [[-0.052, -0.17], [0.03, -0.17], [0.052, -0.11], [0.04, 0.0], [0.022, 0.03], [-0.02, 0.034], [-0.04, 0.012], [-0.044, -0.06]];
  // Drawn as (back, up): back is +Z.
  for (const x of [-0.024, 0.024]) {
    const g = slab(cheek.map(([z, y]) => [z, y] as [number, number]), 0.01, 0.003);
    g.rotateY(-HALF_PI);
    f.add('chest', g, x < 0 ? k.mount : k.body, [px + x, py, pz + 0.03]);
  }
  f.add('chest', rbox(0.08, 0.1, 0.06, 0.012, 3), k.mount, [px - 0.037, py - 0.085, pz + 0.035])
    .add('chest', rbox(0.05, 0.028, 0.036, 0.008), k.mount, [px, py - 0.15, pz + 0.02])
    .add('chest', cyl(0.015, 0.072, 14), k.steel, [px, py, pz], { rot: across })
    .add('chest', cyl(0.021, 0.008, 6), k.dark, [px + 0.034, py, pz], { rot: across })
    .add('chest', cyl(0.009, 0.066, 10), k.steel, RAM_BASE, { rot: across })
    .add('chest', cyl(0.013, 0.008, 6), k.dark, [px + 0.032, RAM_BASE[1], RAM_BASE[2]], { rot: across });
  for (const [z, y] of [[-0.02, -0.03], [0.012, -0.05], [-0.018, -0.1]] as const) f.add('chest', cyl(0.0055, 0.006, 6), k.steel, [px + 0.03, py + y, pz + 0.03 + z], { rot: across });
  // The strut: over the shoulder blade, clamped to the collar yoke in front.
  f.add('chest', tube([[px - 0.01, py + 0.012, pz - 0.005], [ix - 0.016, py + 0.066, pz - 0.05], [ix - 0.03, py + 0.082, 0.05], [ix - 0.04, py + 0.066, -0.03]], 0.012, 10), k.steel)
    .add('chest', rbox(0.036, 0.026, 0.046, 0.011, 3), k.mount, [ix - 0.04, py + 0.062, -0.03], { rot: [0.2, 0, 0.3] })
    .add('chest', rbox(0.034, 0.03, 0.028, 0.011, 3), k.mount, [ix - 0.026, py + 0.08, 0.06], { rot: [0, 0, 0.3] })
    .add('chest', tube([[px - 0.05, py - 0.02, pz + 0.04], [px - 0.02, py + 0.05, pz + 0.05], [px + 0.002, py + 0.03, pz + 0.035]], 0.008, 8), k.hose);

  // --- The launcher: two tubes in an armoured cradle, hung by a trunnion on its inner side.
  const inner = px - POD_X;
  f.sym('pod', lathe([[0.03, -0.14], [0.0395, -0.14], [0.042, -0.132], [0.042, -0.106], [0.037, -0.1], [0.037, 0.1], [0.041, 0.106], [0.041, 0.122], [0.034, 0.13], [0.026, 0.146], [0.0001, 0.146]], 18), k.body, [TUBE_X, 0, 0], { rot: along })
    .sym('pod', cyl(0.0315, 0.004, 18), k.dark, [TUBE_X, 0, -0.112], { rot: along })
    .sym('pod', cyl(0.018, 0.03, 12, 0.004), k.panel, [TUBE_X, 0, -0.122], { rot: [-HALF_PI, 0, 0] })
    .glowSym('pod', new RingGeometry(0.0225, 0.028, 24), k.glow, [TUBE_X, 0, -0.1145], { rot: [0, Math.PI, 0] })
    .sym('pod', cyl(0.023, 0.004, 14), k.dark, [TUBE_X, 0, TUBE_BACK - 0.002], { rot: along })
    // The cradle: a keel underneath, a top rail, bands round both tubes.
    .add('pod', rbox(0.1, 0.02, 0.2, 0.007, 2), k.dark, [0, -0.037, 0.004])
    .add('pod', rbox(0.05, 0.024, 0.21, 0.008, 2), k.panel, [0, 0.036, 0])
    .add('pod', rbox(0.022, 0.016, 0.12, 0.004), k.dark, [0, 0.05, 0.012]);
  for (const z of [-0.07, 0.066]) f.add('pod', rbox(0.178, 0.084, 0.024, 0.014, 2), k.dark, [0, 0, z]);
  f.sym('pod', rbox(0.012, 0.05, 0.1, 0.005, 2), k.panel, [0.086, 0, 0.0])
    .add('pod', cyl(0.03, 0.02, 18), k.steel, [-0.094, 0, 0], { rot: across })
    .add('pod', cyl(0.016, 0.05, 14), k.steel, [inner + 0.012, 0, 0], { rot: across })
    .add('pod', cyl(0.02, 0.012, 6), k.dark, [inner - 0.02, 0, 0], { rot: across })
    .add('pod', cyl(0.011, 0.008, 6), k.steel, [0.094, 0, 0], { rot: across });
  if (k.zero) {
    // Bare and bladed: a fin under the keel and slits of light.
    f.add('pod', slab([[-0.09, 0], [0.08, 0], [0.05, -0.026], [-0.04, -0.03]], 0.014, 0.003), k.panel, [0, -0.046, 0], { rot: [0, HALF_PI, 0] });
    for (const z of [-0.038, -0.028, 0.028, 0.038]) f.glow('pod', rbox(0.002, 0.03, 0.004, 0.0008), k.glow, [0.0935, 0, z]);
  } else {
    // A sight, a lifting handle, stencils.
    f.add('pod', rbox(0.034, 0.034, 0.06, 0.008, 2), k.dark, [-0.03, 0.064, -0.03])
      .add('pod', cyl(0.012, 0.012, 14), k.steel, [-0.03, 0.066, -0.062], { rot: along })
      .glow('pod', cyl(0.008, 0.003, 14), k.glow, [-0.03, 0.066, -0.0685], { rot: along })
      .add('pod', tube([[0.03, 0.05, 0.02], [0.03, 0.068, 0.028], [0.03, 0.068, 0.072], [0.03, 0.05, 0.08]], 0.005, 8), k.steel);
    f.decal('pod', TILE.hazard, 0.032, 0.016, [0.0927, -0.012, -0.03], { rot: [0, -HALF_PI, 0] });
  }

  // --- The lift arm, from the pivot (origin) along +Y to the trunnion.
  const m = new SuitForge<MountPart>(0.02);
  const web: [number, number][] = [[-0.026, -0.018], [0.02, -0.022], [0.032, 0.03], [0.038, 0.118], [0.026, 0.15], [0.024, BOOM + 0.012], [0.008, BOOM + 0.026], [-0.016, BOOM + 0.022], [-0.026, BOOM], [-0.016, 0.1]];
  const arm = slab(web, 0.026, 0.005);
  arm.rotateY(-HALF_PI);
  m.add('boom', arm, k.body)
    .add('boom', rbox(0.029, 0.07, 0.014, 0.004), k.dark, [0, 0.075, 0.006])
    .add('boom', cyl(0.03, 0.03, 18), k.dark, [0, 0, 0], { rot: across })
    .add('boom', cyl(0.028, 0.03, 18), k.dark, [0, BOOM, 0], { rot: across })
    .add('boom', cyl(0.012, 0.04, 12), k.steel, RAM_AT, { rot: across })
    // The feed line clipped along the arm, to the trunnion.
    .add('boom', tube([[-0.008, 0.0, 0.034], [-0.012, 0.05, -0.026], [-0.012, 0.13, -0.028], [-0.01, BOOM - 0.02, -0.03], [0.0, BOOM + 0.004, -0.026]], 0.0065, 8), k.hose)
    .add('boom', rbox(0.03, 0.01, 0.02, 0.003), k.steel, [-0.004, 0.1, -0.022]);
  if (k.zero) m.glow('boom', rbox(0.002, 0.07, 0.004, 0.0008), k.glow, [0.0148, 0.075, 0.006]);

  // --- The ram: its body from the bracket, its rod from the arm. Both along +Y, towards each other.
  m.add('ram', lathe([[0.0001, -0.008], [0.013, -0.008], [0.015, 0.012], [0.015, 0.15], [0.0175, 0.153], [0.0175, 0.168], [0.009, 0.172]], 16), k.dark)
    .add('ram', cyl(0.0185, 0.012, 16), k.steel, [0, 0.03, 0])
    .add('ram', tube([[0.016, 0.03, 0.004], [0.022, 0.07, 0.006], [0.018, 0.14, 0.006]], 0.004, 6), k.hose)
    .add('rod', cyl(0.008, 0.18, 12), k.chrome, [0, 0.09, 0])
    .add('rod', cyl(0.014, 0.022, 12), k.steel, [0, 0.0, 0]);
  const parts = m.build();
  return { parts, look: k, triangles: m.triangles };
}
