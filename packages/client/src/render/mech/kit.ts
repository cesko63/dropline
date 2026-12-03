import * as THREE from 'three';
import type { MechFrame } from '@dropline/shared';

/**
 * The mech skeleton the three frames share, each frame's proportions, and each
 * side's colours. The models on it are in model.ts (the "Bulwark" armour,
 * bulwark/): the Corps' olive drab with a sealed cab and cameras outside,
 * Z.E.R.O's gunmetal shut behind crimson optics.
 *
 * Conventions: 1 unit = 1 metre, facing -Z, +X is the mech's right. Legs hang
 * down their own -Y. The torso's origin is `base` above the feet when standing;
 * the vent and the rocket pod sit where the simulation puts them.
 */

export const MECH_BONES = [
  'hips',
  'torso',
  'hatch',
  'crew',
  'glass',
  'vent',
  'pod',
  'armL',
  'armR',
  'thighL',
  'shinL',
  'footL',
  'thighR',
  'shinR',
  'footR',
] as const;
export type MechBone = (typeof MECH_BONES)[number];
export type MechSkeleton = Record<MechBone, THREE.Object3D>;

/** Height of the foot block below the ankle. */
export const FOOT = 0.3;

/** The parts of a frame's body that differ. */
export interface MechShape {
  thigh: number;
  shin: number;
  /** Half the distance between the hips. */
  hipX: number;
  /** Thigh and shin thickness. */
  legW: number;
  /** Hull: width, height, depth, and the height of its middle above the torso's origin. */
  torso: [number, number, number, number];
  /** Shoulder joints: out to the side and up from the torso's origin. */
  armX: number;
  armY: number;
  /** Knees that bend backward, like a bird's. */
  reverse: boolean;
  /** Hip and knee angles standing, given for forward knees (reverse knees flip both). */
  stand: [number, number];
}

export const SHAPES: Record<string, MechShape> = {
  halberd: { thigh: 1.1, shin: 1.1, hipX: 0.82, legW: 0.56, torso: [2.2, 1.7, 1.7, 1.15], armX: 1.52, armY: 1.5, reverse: false, stand: [0.28, -0.56] },
  // Squat and wide: short legs set far apart, a deep hull, the arms hung low.
  bastion: { thigh: 0.95, shin: 0.95, hipX: 0.95, legW: 0.68, torso: [2.6, 1.6, 1.9, 1.05], armX: 1.75, armY: 1.25, reverse: false, stand: [0.28, -0.56] },
  // Long, bird-jointed legs, deeply bent, and a small hull carried high.
  lynx: { thigh: 1.2, shin: 1.25, hipX: 0.62, legW: 0.4, torso: [1.6, 1.1, 1.3, 0.8], armX: 1.1, armY: 0.95, reverse: true, stand: [0.5, -1.0] },
};

export const shapeOf = (frame: MechFrame): MechShape => SHAPES[frame.id] ?? SHAPES.halberd;

/** Feet to hip joints for a leg pose. */
export const legReach = (S: MechShape, hip: number, knee: number): number =>
  S.thigh * Math.cos(hip) + S.shin * Math.cos(hip + knee) + FOOT;

/** Torso origin above the feet when standing: what parts placed on the torso are measured from. */
export const torsoBase = (S: MechShape): number => legReach(S, S.stand[0], S.stand[1]) + 0.3;

/** Builds the bones of one mech, posed at rest. The avatar moves them. */
export function buildMechSkeleton(parent: THREE.Object3D, frame: MechFrame): MechSkeleton {
  const S = shapeOf(frame);
  const base = torsoBase(S);
  const [, , , ty] = S.torso;
  const top = ty + S.torso[1] / 2;
  const A = frame.ability;
  const V = frame.vent;
  const at: Record<MechBone, [MechBone | null, number, number, number]> = {
    hips: [null, 0, base - 0.3, 0],
    torso: ['hips', 0, 0.3, 0],
    hatch: ['torso', 0, top + 0.02, 0.55],
    crew: ['torso', 0, 0, 0],
    glass: ['torso', 0, 0, 0],
    vent: ['torso', 0, V.height - base, V.back - 0.12],
    pod: ['torso', A.kind === 'salvo' ? A.side : 0, A.kind === 'salvo' ? A.height - base : 0, 0.05],
    armL: ['torso', -S.armX, S.armY, 0],
    armR: ['torso', S.armX, S.armY, 0],
    thighL: ['hips', -S.hipX, 0, 0],
    shinL: ['thighL', 0, -S.thigh, 0],
    footL: ['shinL', 0, -S.shin, 0],
    thighR: ['hips', S.hipX, 0, 0],
    shinR: ['thighR', 0, -S.thigh, 0],
    footR: ['shinR', 0, -S.shin, 0],
  };
  const bones = {} as MechSkeleton;
  for (const name of MECH_BONES) {
    const b = new THREE.Object3D();
    b.name = name;
    b.position.set(at[name][1], at[name][2], at[name][3]);
    bones[name] = b;
  }
  for (const name of MECH_BONES) {
    const p = at[name][0];
    (p ? bones[p] : parent).add(bones[name]);
  }
  return bones;
}

// ---------------------------------------------------------------------------
// Finishes: each side's colours, for what is drawn to match its mechs (the
// cockpit from inside, wreckage).

export interface Finish {
  paint: string;
  paint2: string;
  frame: string;
  dark: string;
  /** Cable sleeves and soft covers. */
  cloth: string;
  steel: string;
  /** Hazard and unit stripes. */
  stripe: string;
  light: string;
  /** How much each plate's shade varies. */
  wear: number;
}

export const FINISH: Finish[] = [
  { paint: '#5d6250', paint2: '#4f5446', frame: '#32352e', dark: '#1f2226', cloth: '#5b5a40', steel: '#8f959c', stripe: '#b89c48', light: '#5fe0ff', wear: 0.09 },
  { paint: '#3b3e43', paint2: '#33363a', frame: '#18191c', dark: '#0f1012', cloth: '#1e2024', steel: '#5c6169', stripe: '#8a1a22', light: '#ff2a3a', wear: 0.025 },
];
