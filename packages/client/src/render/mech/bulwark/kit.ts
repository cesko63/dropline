import * as THREE from 'three';
import { FRAMES, type MechFrame } from '@dropline/shared';
import { FOOT, shapeOf, torsoBase, type MechBone, type MechShape } from '../kit';
import { SuitForge, cyl, lathe, rbox, slab, torus, tube, type BoneMeshes, type V3 } from '../../pilot/vanguard/forge';
import { KIND, surf, type Surface } from '../../pilot/vanguard/surface';
import { MARK } from './marks';

/**
 * What every mech shares under its armour, built on the game's mech skeleton
 * (render/mech/kit.ts) in the forge the pilot suits use (pilot/vanguard), so
 * it is cut at three detail levels from the same code:
 *
 * - pin joints with bearing caps and bolt circles at hips, knees and ankles
 * - hydraulic actuators across every leg joint (they extend and retract as
 *   the legs move; see mechAvatar.ts), with clevis eyes
 * - a slewing ring at the waist, which the hull turns on
 * - feet with a hinged toe, a heel and rubber tread pads
 * - the radiator on the back (the vent: the weak point glows)
 * - the cab face: the Corps' sealed plate with its cameras and sensors bolted
 *   on outside, Z.E.R.O's armoured shutter with an optic cluster
 * - the weapons, one design per frame: autocannon, breaker, lance, the fist,
 *   the shield emitter, the sensor arm and the rocket pod
 *
 * The armour over it is the Bulwark's (bulwark.ts). Conventions match the
 * game: metres, facing -Z, +X the mech's right, legs hanging down their
 * bone's -Y. Positions for paired parts are for the left.
 */

export type MF = SuitForge<MechBone>;
export const HALF_PI = Math.PI / 2;

/** A hydraulic cylinder from a point on one bone to a point on another. Paired parts are given for the left. */
export interface Actuator {
  a: MechBone;
  pa: V3;
  b: MechBone;
  pb: V3;
  /** Barrel radius; the rod is a little under half of it. */
  r: number;
}

/** One build of a mech at one detail level, and what the avatar needs to know about it. */
/** A thruster nozzle's mouth, its radius, which way it burns (down, else back) and how far it is tipped down more. */
export interface Thruster {
  at: V3;
  r: number;
  down: boolean;
  tilt?: number;
}

export interface MechModel {
  frame: string;
  faction: 0 | 1;
  bones: Partial<Record<MechBone, BoneMeshes>>;
  actuators: Actuator[];
  /** Actuator barrels' colour. */
  barrel: string;
  /** Back thrusters (dash or jump jets) in torso space: the nozzle's mouth and radius, and whether the flame points down (else back). */
  thrusters: Thruster[];
  /** The cannon's muzzle in the right arm's space, and where rockets leave the pod. */
  muzzle: V3;
  podMuzzle: V3;
  grime: number;
  glowBoost: number;
  emissive?: string;
  emissiveIntensity?: number;
  triangles: number;
}

/** One side's surfaces. Styles start from a base and change what they need. */
export interface Pal {
  faction: 0 | 1;
  paint: Surface;
  paint2: Surface;
  /** Hazard and accent paint. */
  accent: Surface;
  frame: Surface;
  dark: Surface;
  steel: Surface;
  chrome: Surface;
  rubber: Surface;
  /** Canvas dust covers over joints. */
  cloth: Surface;
  light: string;
  /** Optics and sensors. */
  lens: string;
  /** The Corps: a sealed cab with its cameras outside. Z.E.R.O: shut behind armour and red optics. */
  open: boolean;
  barrel: string;
}

export const corpsPal = (o: Partial<Pal> = {}): Pal => ({
  faction: 0,
  paint: surf('#6d7781', 0.55, 0.3, 0.75, KIND.paint),
  paint2: surf('#5b646e', 0.6, 0.3, 0.75, KIND.paint),
  accent: surf('#d4a42a', 0.55, 0.2, 0.8, KIND.paint),
  frame: surf('#363a40', 0.6, 0.5, 0.6, KIND.paint),
  dark: surf('#1f2226', 0.55, 0.6, 0.5, KIND.paint),
  steel: surf('#8f959c', 0.35, 1, 0.5, KIND.metal),
  chrome: surf('#b8bdc3', 0.24, 1, 0.15, KIND.metal),
  rubber: surf('#1a1b1d', 0.85, 0, 0.6, KIND.rubber),
  cloth: surf('#4e5536', 0.9, 0, 0.7, KIND.fabric),
  light: '#5fe0ff',
  lens: '#7fe8ff',
  open: true,
  barrel: '#3a3f46',
  ...o,
});

export const zeroPal = (o: Partial<Pal> = {}): Pal => ({
  faction: 1,
  paint: surf('#2b2d32', 0.42, 0.45, 0.4, KIND.paint),
  paint2: surf('#222428', 0.45, 0.45, 0.4, KIND.paint),
  accent: surf('#8c1622', 0.5, 0.3, 0.4, KIND.paint),
  frame: surf('#18191c', 0.5, 0.6, 0.35, KIND.paint),
  dark: surf('#0f1012', 0.5, 0.6, 0.3, KIND.paint),
  steel: surf('#5c6169', 0.32, 1, 0.3, KIND.metal),
  chrome: surf('#a9aeb4', 0.24, 1, 0.12, KIND.metal),
  rubber: surf('#141416', 0.85, 0, 0.4, KIND.rubber),
  cloth: surf('#1e2024', 0.9, 0, 0.4, KIND.fabric),
  light: '#ff2a3a',
  lens: '#ff3344',
  open: false,
  barrel: '#1c1d20',
  ...o,
});

/** The vent's glow: the same hot orange on every frame and side, so the weak point always reads. */
export const VENT_HOT = '#ff8a24';

// ---------------------------------------------------------------------------
// Shapes

/** A cylinder along X (a pin, a drum). */
export const drumX = (r: number, len: number, sides = 20, r2 = r): THREE.BufferGeometry => cyl(r, len, sides, r2).rotateZ(-HALF_PI);
/** A cylinder along Z (a barrel, a tube); `r2` is the front (-Z) end. */
export const tubeZ = (r: number, len: number, sides = 16, r2 = r): THREE.BufferGeometry => cyl(r, len, sides, r2).rotateX(-HALF_PI);
/** A side profile (x forward, y up) extruded `width` across: hulls, plates seen from the side. */
export const sideSlab = (profile: [number, number][], width: number, bevel = 0.03): THREE.BufferGeometry => slab(profile, width, bevel).rotateY(HALF_PI);
/** A plan outline (x right, y forward) extruded `height` up: decks, roof plates, foot soles. */
export const planSlab = (outline: [number, number][], height: number, bevel = 0.02): THREE.BufferGeometry => slab(outline, height, bevel).rotateX(HALF_PI);

/** A chamfered plate: a box whose edges are cut at 45 degrees. */
export const plate = (w: number, h: number, d: number, c = Math.min(w, h) * 0.12): THREE.BufferGeometry =>
  slab(
    [
      [-w / 2 + c, -h / 2],
      [w / 2 - c, -h / 2],
      [w / 2, -h / 2 + c],
      [w / 2, h / 2 - c],
      [w / 2 - c, h / 2],
      [-w / 2 + c, h / 2],
      [-w / 2, h / 2 - c],
      [-w / 2, -h / 2 + c],
    ],
    d,
    Math.min(0.012, d * 0.3),
  );

/** Bolt heads on a face: `axis` is the way the face looks. */
export function bolts(f: MF, bone: MechBone, pts: V3[], P: Pal, r = 0.028, axis: 'x' | 'y' | 'z' | '-z' | '-x' = '-z'): void {
  const rot: V3 = axis === 'x' ? [0, 0, -HALF_PI] : axis === '-x' ? [0, 0, HALF_PI] : axis === 'y' ? [0, 0, 0] : axis === 'z' ? [HALF_PI, 0, 0] : [-HALF_PI, 0, 0];
  for (const p of pts) f.add(bone, cyl(r, r * 0.8, 6), P.steel, p, { rot });
}

/** A ring of bolts round `at`, on a face looking along `axis`. */
export function boltRing(f: MF, bone: MechBone, at: V3, R: number, n: number, P: Pal, r = 0.022, axis: 'x' | '-x' | 'z' | '-z' | 'y' = 'x'): void {
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a) * R;
    const s = Math.sin(a) * R;
    pts.push(axis === 'x' || axis === '-x' ? [at[0], at[1] + c, at[2] + s] : axis === 'y' ? [at[0] + c, at[1], at[2] + s] : [at[0] + c, at[1] + s, at[2]]);
  }
  bolts(f, bone, pts, P, r, axis);
}

/** A pin joint along X: a drum, bearing caps on both ends with bolt circles, a grease nipple. */
export function pinJoint(f: MF, bone: MechBone, at: V3, r: number, len: number, P: Pal, caps = true): void {
  f.add(bone, drumX(r, len, 24), P.dark, at);
  if (!caps) return;
  for (const side of [-1, 1]) {
    const x = at[0] + side * (len / 2 + 0.02);
    f.add(bone, drumX(r * 0.78, 0.05, 24), P.steel, [x, at[1], at[2]])
      .add(bone, drumX(r * 0.36, 0.07, 16), P.frame, [x + side * 0.02, at[1], at[2]]);
    boltRing(f, bone, [x + side * 0.028, at[1], at[2]], r * 0.58, 8, P, Math.max(0.012, r * 0.06), side > 0 ? 'x' : '-x');
  }
}

/** A clevis eye: where an actuator pins to a part. `lug` is how far the mounting block reaches back from the pin. */
export function eye(f: MF, bone: MechBone, at: V3, r: number, P: Pal, lug: V3 = [0, 0, 0]): void {
  f.add(bone, drumX(r * 1.25, r * 3.2, 14), P.steel, at);
  for (const s of [-1, 1]) f.add(bone, rbox(r * 0.5, r * 2.6, r * 2.6, r * 0.3), P.frame, [at[0] + s * r * 1.35, at[1], at[2]]);
  if (lug[0] || lug[1] || lug[2]) f.add(bone, rbox(r * 2.6, r * 2 + Math.abs(lug[1]), r * 2 + Math.abs(lug[2]), r * 0.4), P.frame, [at[0], at[1] + lug[1] / 2, at[2] + lug[2] / 2]);
}

/** A light with a guard. */
export function lamp(f: MF, bone: MechBone, at: V3, r: number, P: Pal, color: string, rot: V3 = [0, 0, 0]): void {
  f.add(bone, cyl(r * 1.3, r * 0.9, 12), P.dark, at, { rot: [rot[0] - HALF_PI, rot[1], rot[2]] });
  f.glow(bone, cyl(r, r * 0.95, 12), color, at, { rot: [rot[0] - HALF_PI, rot[1], rot[2]] });
}

/** Louvres: `n` slats across a `w` x `h` opening, angled down. */
export function louvres(f: MF, bone: MechBone, at: V3, w: number, h: number, n: number, s: Surface, rot: V3 = [0, 0, 0]): void {
  for (let i = 0; i < n; i++) {
    const y = -h / 2 + (i + 0.5) * (h / n);
    const p = new THREE.Vector3(0, y, 0).applyEuler(new THREE.Euler(...rot));
    f.add(bone, rbox(w, 0.018, h / n * 1.1, 0.006, 1), s, [at[0] + p.x, at[1] + p.y, at[2] + p.z], { rot: [rot[0] + 0.55, rot[1], rot[2]] });
  }
}

// ---------------------------------------------------------------------------
// Machinery shared by every style

/**
 * The slewing ring the hull turns on: a bolted bearing race between the
 * hips and the hull, with the hip housing under it.
 */
export function slewRing(f: MF, R: number, P: Pal): void {
  f.add('torso', cyl(R, 0.12, 40), P.dark, [0, 0.02, 0])
    .add('torso', cyl(R + 0.05, 0.05, 40), P.steel, [0, 0.07, 0])
    .add('hips', cyl(R - 0.05, 0.14, 40), P.frame, [0, 0.24, 0]);
  const pts: V3[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    pts.push([Math.sin(a) * (R + 0.02), 0.1, Math.cos(a) * (R + 0.02)]);
  }
  bolts(f, 'torso', pts, P, 0.02, 'y');
}

/**
 * The radiator on the back: a finned core that glows hot behind armoured
 * louvres, fans either side, in a housing on the vent bone. The core is the
 * hit zone's tell, as in the game.
 */
export function radiator(f: MF, r: number, P: Pal, housing: Surface = P.frame): void {
  const w = r * 1.7;
  const h = r * 1.5;
  // The housing's face stops just behind the core, so the core shows.
  f.add('vent', rbox(w + 0.16, h + 0.16, 0.46, 0.04), housing, [0, 0, -0.26])
    .add('vent', rbox(w + 0.24, 0.1, 0.5, 0.03), P.paint2, [0, h / 2 + 0.1, -0.2])
    .add('vent', rbox(w + 0.24, 0.1, 0.5, 0.03), P.paint2, [0, -h / 2 - 0.1, -0.2]);
  // Its sides run forward round the core and fins.
  for (const sx of [-1, 1]) f.add('vent', rbox(0.06, h + 0.16, 0.2, 0.02), housing, [sx * (w / 2 + 0.05), 0, 0.03]);
  f.glow('vent', rbox(w * 0.92, h * 0.9, 0.05, 0.01), VENT_HOT, [0, 0, 0.0]);
  // Fins in front of the glow, so it shows between them.
  for (let i = 0; i < 9; i++) f.add('vent', rbox(0.016, h * 0.9, 0.12), P.dark, [-w * 0.44 + i * (w * 0.88) / 8, 0, 0.06]);
  louvres(f, 'vent', [0, 0, 0.13], w, h * 0.92, 5, P.dark);
  // A bolted guard frame and two straps across the core.
  for (const sx of [-1, 1]) f.add('vent', rbox(0.05, h + 0.1, 0.06, 0.01), P.steel, [sx * w * 0.18, 0, 0.17]);
  bolts(f, 'vent', [[-w / 2 - 0.02, h / 2 + 0.02, 0.06], [w / 2 + 0.02, h / 2 + 0.02, 0.06], [-w / 2 - 0.02, -h / 2 - 0.02, 0.06], [w / 2 + 0.02, -h / 2 - 0.02, 0.06]], P, 0.03, 'z');
}

/**
 * The leg's working parts: box beams, a hip yoke, a knee pin with its lever,
 * an ankle pin, the actuators across all three joints, and hose runs. Armour
 * goes on top in each style. `back` puts the hip and ankle actuators behind
 * the leg (forward knees) or in front (bird legs). Returns the actuators.
 */
export function legWorks(f: MF, S: MechShape, P: Pal): Actuator[] {
  const w = S.legW;
  const L = S.thigh;
  const L2 = S.shin;
  // Forward knees keep the knee actuator in front; bird legs flip everything.
  const s = S.reverse ? -1 : 1;
  // Thigh: a box beam with a yoke round the hip drum and a yoke round the knee pin.
  f.pair('thighL', rbox(w * 0.56, L * 0.78, w * 0.62, 0.04), P.frame, [0, -L * 0.5, 0])
    .pair('thighL', rbox(w * 0.14, w * 0.9, w * 0.95, 0.03), P.frame, [-(w * 0.42), -0.05, 0])
    .pair('thighL', rbox(w * 0.14, w * 0.9, w * 0.95, 0.03), P.frame, [w * 0.42, -0.05, 0])
    .pair('thighL', rbox(w * 0.13, w * 0.85, w * 0.9, 0.03), P.frame, [-(w * 0.46), -L + 0.06, 0])
    .pair('thighL', rbox(w * 0.13, w * 0.85, w * 0.9, 0.03), P.frame, [w * 0.46, -L + 0.06, 0]);
  // Hip drum (on the hips, so it stays when the thigh swings), knee pin, ankle pin.
  pinJoint(f, 'hips', [-S.hipX, 0, 0], w * 0.36, w * 0.7, P, false);
  pinJoint(f, 'hips', [S.hipX, 0, 0], w * 0.36, w * 0.7, P, false);
  f.pair('thighL', drumX(w * 0.3, w * 1.06, 20), P.steel, [0, 0, 0]);
  boltRing(f, 'thighL', [-(w * 0.5 + 0.005), 0, 0], w * 0.2, 6, P, 0.02, '-x');
  boltRing(f, 'thighR', [w * 0.5 + 0.005, 0, 0], w * 0.2, 6, P, 0.02, 'x');
  pinJoint(f, 'shinL', [0, 0, 0], w * 0.32, w * 0.76, P);
  pinJoint(f, 'shinR', [0, 0, 0], w * 0.32, w * 0.76, P);
  // Shin: a beam, a lever horn above the knee for the knee actuator, a yoke round the ankle.
  f.pair('shinL', rbox(w * 0.5, L2 * 0.8, w * 0.56, 0.04), P.frame, [0, -L2 * 0.48, 0])
    .pair('shinL', slab([[-w * 0.2, 0.0], [w * 0.28, 0.0], [w * 0.34, w * 0.46], [w * 0.12, w * 0.5]], w * 0.32, 0.015), P.frame, [0, 0, 0], { rot: [0, s > 0 ? HALF_PI : -HALF_PI, 0] })
    .pair('shinL', rbox(w * 0.12, w * 0.7, w * 0.75, 0.03), P.frame, [-(w * 0.36), -L2 + 0.05, 0])
    .pair('shinL', rbox(w * 0.12, w * 0.7, w * 0.75, 0.03), P.frame, [w * 0.36, -L2 + 0.05, 0]);
  pinJoint(f, 'footL', [0, 0, 0], w * 0.24, w * 0.62, P);
  pinJoint(f, 'footR', [0, 0, 0], w * 0.24, w * 0.62, P);

  // The actuators, and their eyes. Points on the front are -z for forward knees.
  const z = (v: number) => v * s;
  const knee: Actuator = { a: 'thighL', pa: [0, -L * 0.28, z(-w * 0.6)], b: 'shinL', pb: [0, w * 0.42, z(-w * 0.4)], r: w * 0.13 };
  const hip: Actuator = { a: 'hips', pa: [-S.hipX, 0.36, z(w * 0.62)], b: 'thighL', pb: [0, -L * 0.42, z(w * 0.5)], r: w * 0.11 };
  const ank: Actuator = { a: 'shinL', pa: [0, -L2 * 0.36, z(w * 0.5)], b: 'footL', pb: [0, -0.04, z(0.4)], r: w * 0.09 };
  eye(f, 'thighL', knee.pa, knee.r * 0.8, P, [0, 0, z(w * 0.32)]);
  eye(f, 'shinL', knee.pb, knee.r * 0.8, P);
  eye(f, 'thighL', hip.pb, hip.r * 0.8, P, [0, 0, z(-w * 0.22)]);
  eye(f, 'shinL', ank.pa, ank.r * 0.8, P, [0, 0, z(-w * 0.24)]);
  eye(f, 'footL', ank.pb, ank.r * 0.8, P);
  // Mirror the eyes the pair helpers did not.
  eye(f, 'thighR', knee.pa, knee.r * 0.8, P, [0, 0, z(w * 0.32)]);
  eye(f, 'shinR', knee.pb, knee.r * 0.8, P);
  eye(f, 'thighR', hip.pb, hip.r * 0.8, P, [0, 0, z(-w * 0.22)]);
  eye(f, 'shinR', ank.pa, ank.r * 0.8, P, [0, 0, z(-w * 0.24)]);
  eye(f, 'footR', ank.pb, ank.r * 0.8, P);
  // The hip actuator's top mount on the pelvis.
  f.sym('hips', rbox(w * 0.5, 0.26, 0.3, 0.03), P.frame, [S.hipX, 0.34, z(w * 0.62)]);
  eye(f, 'hips', [-S.hipX, 0.36, z(w * 0.62)], hip.r * 0.8, P);
  eye(f, 'hips', [S.hipX, 0.36, z(w * 0.62)], hip.r * 0.8, P);

  // Hoses down the inside of each leg, with clamps.
  f.pair('thighL', tube([[w * 0.3, -0.1, z(w * 0.2)], [w * 0.33, -L * 0.5, z(w * 0.36)], [w * 0.3, -L + 0.2, z(w * 0.3)]], 0.022, 8), P.rubber)
    .pair('thighL', tube([[w * 0.3, -0.12, z(w * 0.1)], [w * 0.34, -L * 0.5, z(w * 0.26)], [w * 0.3, -L + 0.22, z(w * 0.2)]], 0.018, 8), P.rubber)
    .pair('shinL', tube([[w * 0.28, -0.12, z(w * 0.26)], [w * 0.3, -L2 * 0.5, z(w * 0.34)], [w * 0.26, -L2 + 0.18, z(w * 0.26)]], 0.02, 8), P.rubber);
  for (const y of [-L * 0.3, -L * 0.62]) f.pair('thighL', rbox(0.05, 0.05, 0.1, 0.01, 1), P.steel, [w * 0.32, y, z(w * 0.31)]);

  return [knee, hip, ank];
}

/**
 * A walking foot: an ankle yoke, a sole with tread pads, a toe hinged at the
 * front, a heel. `toes` splits the front into separate toes (the heavy frame).
 */
export function foot(f: MF, S: MechShape, P: Pal, toes = 0, armour: Surface = P.paint): void {
  const w = S.legW;
  const fw = w + 0.3;
  const len = 1.35;
  f.pair('footL', rbox(w * 0.16, 0.42, 0.5, 0.03), P.frame, [-(w * 0.33), -0.12, 0])
    .pair('footL', rbox(w * 0.16, 0.42, 0.5, 0.03), P.frame, [w * 0.33, -0.12, 0])
    .pair('footL', rbox(fw, 0.18, len * 0.72, 0.04), P.frame, [0, -FOOT + 0.12, -0.12])
    .pair('footL', planSlab([[-fw / 2, -0.35], [fw / 2, -0.35], [fw / 2 + 0.02, 0.2], [fw / 2 - 0.08, 0.36], [-fw / 2 + 0.08, 0.36], [-fw / 2 - 0.02, 0.2]], 0.1, 0.02), armour, [0, -0.13, -0.18])
    // Heel with a spur, and a block over the ankle actuator's foot mount.
    .pair('footL', rbox(fw * 0.7, 0.2, 0.36, 0.04), P.frame, [0, -FOOT + 0.12, 0.42])
    .pair('footL', slab([[0, 0], [0.22, 0], [0.12, 0.16]], fw * 0.4, 0.01), P.frame, [0, -FOOT + 0.02, 0.58], { rot: [0, -HALF_PI, 0] });
  // Tread pads under the sole.
  for (const zz of [-0.62, -0.28, 0.06, 0.4]) f.pair('footL', rbox(fw * 0.92, 0.05, 0.26, 0.015, 1), P.rubber, [0, -FOOT + 0.025, zz]);
  if (toes <= 1) {
    // One toe plate, hinged across the front.
    f.pair('footL', drumX(0.06, fw * 0.9, 12), P.steel, [0, -FOOT + 0.1, -0.55])
      .pair('footL', planSlab([[-fw / 2, 0], [fw / 2, 0], [fw / 2 - 0.06, 0.38], [-fw / 2 + 0.06, 0.38]], 0.14, 0.03), armour, [0, -FOOT + 0.13, -0.55], { rot: [0.08, 0, 0] })
      .pair('footL', rbox(fw - 0.06, 0.05, 0.34, 0.015, 1), P.rubber, [0, -FOOT + 0.035, -0.74]);
  } else {
    for (let i = 0; i < toes; i++) {
      const x = (i - (toes - 1) / 2) * (fw / toes);
      const yaw = -x * 0.35;
      f.pair('footL', drumX(0.06, fw / toes - 0.06, 12), P.steel, [x, -FOOT + 0.1, -0.55])
        .pair('footL', planSlab([[-(fw / toes) / 2 + 0.03, 0], [fw / toes / 2 - 0.03, 0], [fw / toes / 2 - 0.08, 0.46], [-(fw / toes) / 2 + 0.08, 0.46]], 0.16, 0.03), armour, [x, -FOOT + 0.13, -0.55], { rot: [0.06, yaw, 0] })
        .pair('footL', rbox(fw / toes - 0.1, 0.05, 0.38, 0.015, 1), P.rubber, [x + Math.sin(-yaw) * 0.2, -FOOT + 0.035, -0.76]);
    }
  }
}

/** A bird foot: three long toes forward on hinge pins, one claw behind, an ankle block. */
export function birdFoot(f: MF, S: MechShape, P: Pal, armour: Surface = P.paint): void {
  const w = S.legW;
  f.pair('footL', rbox(w * 0.14, 0.34, 0.36, 0.03), P.frame, [-(w * 0.3), -0.1, 0])
    .pair('footL', rbox(w * 0.14, 0.34, 0.36, 0.03), P.frame, [w * 0.3, -0.1, 0])
    .pair('footL', rbox(w + 0.06, 0.16, 0.5, 0.04), P.frame, [0, -0.2, 0]);
  for (const [yaw, len] of [[0.32, 0.78], [0, 0.86], [-0.32, 0.78]] as [number, number][]) {
    const x = Math.sin(yaw) * 0.12;
    f.pair('footL', drumX(0.055, 0.16, 12), P.steel, [-x, -FOOT + 0.1, -0.2], { rot: [0, -yaw, 0] })
      .pair('footL', planSlab([[-0.075, 0], [0.075, 0], [0.05, len * 0.62], [0.0, len], [-0.05, len * 0.62]], 0.12, 0.02), armour, [-x, -FOOT + 0.1, -0.2], { rot: [0.04, -yaw, 0] })
      .pair('footL', rbox(0.1, 0.045, len * 0.55, 0.015, 1), P.rubber, [-x - Math.sin(-yaw) * len * 0.35, -FOOT + 0.025, -0.2 - Math.cos(yaw) * len * 0.35], { rot: [0, -yaw, 0] });
  }
  f.pair('footL', planSlab([[-0.07, 0], [0.07, 0], [0.0, -0.5]], 0.12, 0.02), armour, [0, -FOOT + 0.12, 0.18], { rot: [-0.12, 0, 0] });
}

/**
 * The cab's face in a bezel on the torso: `w` x `h` at `at`, tipped back
 * `tilt`. No glass on either side: the Corps closes it with plate and bolts
 * its cameras and sensors on outside (see sensorMount); Z.E.R.O shuts it
 * behind an armoured shutter with an optic cluster.
 */
export function windscreen(f: MF, at: V3, w: number, h: number, tilt: number, P: Pal, frameS: Surface = P.dark): void {
  const [x, y, z] = at;
  const rot: V3 = [tilt, 0, 0];
  if (P.open) {
    // Set back in the slot, so what is mounted on it sits about flush with the bezel.
    f.add('torso', rbox(w + 0.02, h + 0.02, 0.1, 0.02), P.paint2, [x, y, z + 0.12], { rot });
    sensorMount(f, at, w, h, P);
  } else {
    f.add('torso', rbox(w + 0.02, h + 0.02, 0.1, 0.02), P.paint2, [x, y, z + 0.03], { rot })
      .add('torso', rbox(w * 0.86, 0.04, 0.04, 0.01), P.dark, [x, y + h * 0.18, z - 0.025], { rot });
    // The optic cluster: one big lens and three small ones.
    const lens = (dx: number, dy: number, r: number) => {
      const p = new THREE.Vector3(dx, dy, -0.03).applyEuler(new THREE.Euler(...rot));
      f.add('torso', cyl(r * 1.35, 0.08, 18), P.frame, [x + p.x, y + p.y, z + p.z], { rot: [tilt - HALF_PI, 0, 0] });
      f.glow('torso', cyl(r, 0.085, 18), P.lens, [x + p.x, y + p.y, z + p.z - 0.004], { rot: [tilt - HALF_PI, 0, 0] });
    };
    lens(0, -h * 0.12, Math.min(w, h) * 0.16);
    lens(-w * 0.26, -h * 0.18, Math.min(w, h) * 0.07);
    lens(w * 0.26, -h * 0.18, Math.min(w, h) * 0.07);
    lens(w * 0.36, h * 0.0, Math.min(w, h) * 0.05);
  }
  // The bezel.
  const b = 0.09;
  const p = (dx: number, dy: number) => {
    const v = new THREE.Vector3(dx, dy, 0).applyEuler(new THREE.Euler(...rot));
    return [x + v.x, y + v.y, z + v.z + 0.01] as V3;
  };
  f.add('torso', rbox(w + 2 * b, b, 0.16, 0.02), frameS, p(0, h / 2 + b / 2), { rot })
    .add('torso', rbox(w + 2 * b, b, 0.16, 0.02), frameS, p(0, -h / 2 - b / 2), { rot })
    .add('torso', rbox(b, h, 0.16, 0.02), frameS, p(-w / 2 - b / 2, 0), { rot })
    .add('torso', rbox(b, h, 0.16, 0.02), frameS, p(w / 2 + b / 2, 0), { rot });
}

/**
 * The Corps' sealed cab face: no glass, the pilot sits shut in and sees the
 * world on screens. What feeds them is bolted on outside, across a plate `w`
 * x `h` at `at` (facing -Z, no tilt), off-centre so it reads as kit and not a
 * face: an armoured sight box with the main camera and a thermal eye, an IR
 * lamp, and a stereo unit under its own brow.
 */
export function sensorMount(f: MF, at: V3, w: number, h: number, P: Pal): void {
  const [x, y, z] = at;
  const fwd: V3 = [-HALF_PI, 0, 0];
  const lensGlass = surf('#0c1418', 0.06, 0.2, 0, KIND.glass);
  // The plate sits back in the slot (see windscreen); everything on it is
  // shallow, so its faces come out about level with the bezel, z - 0.07.
  const zf = z + 0.07; // the plate's front

  // A seam and bolt heads across the plate.
  f.add('torso', rbox(w * 0.9, 0.025, 0.02, 0.008), P.dark, [x, y + h * 0.36, zf - 0.005]);
  for (const dx of [-0.44, -0.15, 0.15, 0.44]) f.add('torso', cyl(0.018, 0.02, 6), P.steel, [x + dx * w, y - h * 0.38, zf - 0.008], { rot: fwd });

  // The sight box, to the mech's left (+X): an armoured housing on the plate, a brow over it.
  const bx = x + w * 0.22;
  const bd = 0.15;
  const fz = zf - bd; // its face
  f.add('torso', rbox(0.38, 0.24, bd, 0.025), P.paint, [bx, y - 0.005, zf - bd / 2])
    .add('torso', rbox(0.42, 0.03, bd + 0.03, 0.01), P.paint2, [bx, y + 0.13, zf - bd / 2 - 0.015]);
  for (const s of [-1, 1]) f.add('torso', rbox(0.03, 0.2, bd + 0.02, 0.008), P.paint2, [bx + s * 0.2, y - 0.01, zf - bd / 2 - 0.01]);
  // The main camera: a rim, dark glass, a small lit iris.
  const mx = bx - 0.06;
  f.add('torso', cyl(0.085, 0.02, 22), P.frame, [mx, y, fz - 0.008], { rot: fwd })
    .add('torso', cyl(0.066, 0.01, 22), lensGlass, [mx, y, fz - 0.017], { rot: fwd });
  f.glow('torso', cyl(0.024, 0.01, 16), P.lens, [mx, y, fz - 0.021], { rot: fwd });
  // A square thermal eye beside it, unlit.
  f.add('torso', rbox(0.09, 0.09, 0.016, 0.006), P.frame, [bx + 0.11, y + 0.03, fz - 0.006])
    .add('torso', rbox(0.065, 0.065, 0.01, 0.004), lensGlass, [bx + 0.11, y + 0.03, fz - 0.014]);
  f.glow('torso', rbox(0.016, 0.016, 0.01, 0.004), '#58e07a', [bx + 0.11, y - 0.07, fz - 0.003]);

  // The stereo unit, to the mech's right (-X): one long housing, two lenses, its own brow.
  const sx = x - w * 0.28;
  // An IR lamp under it: a dark panel of emitters.
  f.add('torso', rbox(0.26, 0.07, 0.04, 0.01), P.frame, [sx, y - 0.075, zf - 0.02]);
  for (let i = 0; i < 5; i++) f.add('torso', cyl(0.014, 0.01, 8), P.dark, [sx - 0.09 + i * 0.045, y - 0.075, zf - 0.043], { rot: fwd });
  const sd = 0.13;
  const sf = zf - sd; // its face
  const sz = zf - sd / 2;
  f.add('torso', rbox(0.3, 0.1, sd, 0.02), P.paint, [sx, y + 0.03, sz])
    .add('torso', rbox(0.34, 0.025, sd + 0.03, 0.008), P.paint2, [sx, y + 0.092, sz - 0.015]);
  for (const s of [-1, 1]) {
    f.add('torso', cyl(0.034, 0.016, 16), P.frame, [sx + s * 0.08, y + 0.03, sf - 0.006], { rot: fwd })
      .add('torso', cyl(0.025, 0.01, 16), lensGlass, [sx + s * 0.08, y + 0.03, sf - 0.013], { rot: fwd });
    f.glow('torso', cyl(0.01, 0.01, 10), P.lens, [sx + s * 0.08, y + 0.03, sf - 0.017], { rot: fwd });
  }
  // Conduit from each head along the plate.
  f.add('torso', tube([[bx - 0.19, y - 0.08, zf - 0.05], [bx - 0.26, y - 0.11, zf - 0.015]], 0.018, 8), P.rubber)
    .add('torso', tube([[sx + 0.15, y + 0.0, zf - 0.05], [sx + 0.22, y - 0.04, zf - 0.015]], 0.014, 8), P.rubber);
}

// ---------------------------------------------------------------------------
// Weapons and hands: one design per frame, shared by every style.

/** The Halberd's autocannon: a receiver under the shoulder, a jacketed barrel with a muzzle brake, an ammo bin with a feed chute, recoil buffers. Returns the muzzle. */
export function autocannon(f: MF, P: Pal, armour: Surface): V3 {
  f.add('armR', drumX(0.34, 0.36, 24), P.dark, [-0.18, 0, 0])
    .add('armR', rbox(0.62, 0.56, 1.25, 0.06), P.frame, [0.02, -0.18, -0.28])
    .add('armR', rbox(0.66, 0.2, 1.05, 0.04), armour, [0.02, 0.16, -0.3])
    .add('armR', tubeZ(0.2, 0.9, 20), P.dark, [0.02, -0.1, -1.25])
    // Cooling jacket: a perforated shroud, rings along the barrel.
    .add('armR', tubeZ(0.155, 1.55, 18), P.frame, [0.02, -0.1, -1.75])
    .add('armR', tubeZ(0.09, 2.3, 14), P.steel, [0.02, -0.1, -1.9])
    .add('armR', tubeZ(0.14, 0.34, 8), P.dark, [0.02, -0.1, -2.95])
    .add('armR', rbox(0.3, 0.07, 0.22, 0.02), P.dark, [0.02, -0.1, -2.98]);
  for (let i = 0; i < 6; i++) f.add('armR', tubeZ(0.17, 0.05, 18), P.steel, [0.02, -0.1, -1.08 - i * 0.26]);
  // Recoil buffers either side of the barrel root.
  for (const s of [-1, 1]) f.add('armR', tubeZ(0.06, 0.7, 12), P.chrome, [0.02 + s * 0.24, -0.26, -1.05]).add('armR', tubeZ(0.08, 0.36, 12), P.dark, [0.02 + s * 0.24, -0.26, -0.75]);
  // Ammo bin outboard, a segmented feed chute curving into the receiver.
  f.add('armR', rbox(0.42, 0.72, 0.7, 0.04), armour, [0.56, -0.38, 0.1])
    .add('armR', rbox(0.44, 0.08, 0.72, 0.02), P.accent, [0.56, -0.05, 0.1]);
  const chute: V3[] = [[0.5, -0.72, -0.1], [0.42, -0.82, -0.36], [0.3, -0.6, -0.55]];
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const a = chute[0].map((v, k) => (1 - t) * (1 - t) * v + 2 * t * (1 - t) * chute[1][k] + t * t * chute[2][k]) as V3;
    f.add('armR', rbox(0.18, 0.1, 0.14, 0.02, 1), P.dark, a, { rot: [t * -0.8, 0, 0] });
  }
  f.add('armR', rbox(0.04, 0.4, 0.4, 0.01), P.steel, [-0.29, -0.2, -0.5]);
  f.decal('armR', MARK.ammo, 0.62, 0.16, [0.775, -0.38, 0.1], { rot: [0, -HALF_PI, 0] });
  return [0.02, -0.1, -3.12];
}

/** The Bastion's breaker: a short heavy bore with a slotted brake, a revolving shell drum under it, recoil springs. */
export function breaker(f: MF, P: Pal, armour: Surface): V3 {
  f.add('armR', drumX(0.38, 0.36, 24), P.dark, [-0.24, 0, 0])
    .add('armR', rbox(0.84, 0.74, 1.3, 0.07), armour, [0.04, -0.2, -0.32])
    .add('armR', rbox(0.7, 0.6, 1.0, 0.05), P.frame, [0.04, -0.2, -0.95])
    .add('armR', tubeZ(0.3, 1.15, 24), P.dark, [0.04, -0.12, -1.45])
    .add('armR', tubeZ(0.36, 0.42, 10), P.frame, [0.04, -0.12, -2.08])
    .add('armR', tubeZ(0.23, 0.06, 20), P.rubber, [0.04, -0.12, -2.3]);
  for (let i = 0; i < 4; i++) f.add('armR', rbox(0.08, 0.42, 0.06), P.dark, [0.04, -0.12, -1.95 - i * 0.08]);
  // Shell drum: a cylinder along Z with flutes.
  f.add('armR', tubeZ(0.34, 0.62, 10), P.steel, [0.04, -0.78, -0.55]).add('armR', tubeZ(0.12, 0.7, 12), P.dark, [0.04, -0.78, -0.55]);
  for (const s of [-1, 1]) f.add('armR', tubeZ(0.05, 0.7, 10), P.chrome, [0.04 + s * 0.3, 0.08, -1.3]);
  f.add('armR', rbox(0.88, 0.08, 0.36, 0.02), P.accent, [0.04, 0.18, 0.08]);
  return [0.04, -0.12, -2.34];
}

/** The Lynx's lance: two rails with capacitor banks along them, coolant lines, lit coils between the rails. */
export function lance(f: MF, P: Pal, armour: Surface): V3 {
  f.add('armR', drumX(0.24, 0.28, 20), P.dark, [-0.14, 0, 0])
    .add('armR', rbox(0.44, 0.44, 0.7, 0.05), armour, [0, 0.04, -0.1])
    .add('armR', rbox(0.4, 0.5, 1.0, 0.04), P.frame, [0, -0.14, -0.6])
    .add('armR', rbox(0.1, 0.2, 2.7, 0.02), P.dark, [-0.11, -0.06, -1.95])
    .add('armR', rbox(0.1, 0.2, 2.7, 0.02), P.dark, [0.11, -0.06, -1.95])
    .add('armR', rbox(0.06, 0.06, 2.6, 0.01), P.steel, [-0.11, 0.06, -1.95])
    .add('armR', rbox(0.06, 0.06, 2.6, 0.01), P.steel, [0.11, 0.06, -1.95]);
  for (const z of [-1.0, -1.6, -2.2, -2.8]) {
    f.add('armR', rbox(0.36, 0.08, 0.1, 0.02), P.frame, [0, -0.17, z]).add('armR', rbox(0.36, 0.06, 0.08, 0.02), P.frame, [0, 0.07, z]);
  }
  for (const z of [-1.3, -1.9, -2.5]) f.glow('armR', rbox(0.1, 0.09, 0.22, 0.01), P.light, [0, -0.06, z]);
  // Capacitor banks under the breech, coolant lines along the rails.
  for (let i = 0; i < 3; i++) f.add('armR', cyl(0.07, 0.36, 12), P.steel, [-0.12 + i * 0.12, -0.5, -0.6], { rot: [HALF_PI, 0, 0] });
  f.add('armR', tube([[0.2, -0.2, -0.3], [0.2, -0.12, -1.2], [0.17, -0.12, -2.4]], 0.022), P.rubber).add('armR', tube([[-0.2, -0.2, -0.3], [-0.2, -0.12, -1.2], [-0.17, -0.12, -2.4]], 0.022), P.rubber);
  return [0, -0.06, -3.3];
}

/** A working hand on the left arm: upper arm, elbow pin, forearm with its actuator, a palm, three fingers and a thumb. */
export function fistArm(f: MF, P: Pal, armour: Surface, scale = 1): void {
  const k = scale;
  f.add('armL', drumX(0.3 * k, 0.34, 24), P.dark, [0.18, 0, 0])
    .add('armL', rbox(0.4 * k, 0.8 * k, 0.44 * k, 0.04), P.frame, [0, -0.45 * k, 0]);
  pinJoint(f, 'armL', [0, -0.88 * k, 0], 0.2 * k, 0.46 * k, P);
  f.add('armL', rbox(0.48 * k, 0.72 * k, 0.5 * k, 0.05), armour, [0, -1.28 * k, -0.04])
    .add('armL', tube([[0, -0.3 * k, -0.24 * k], [0, -0.7 * k, -0.3 * k], [0, -1.0 * k, -0.28 * k]], 0.06 * k, 10), P.chrome);
  // The hand: a palm block, knuckle pin, three fingers in two segments, a thumb.
  const hy = -1.72 * k;
  f.add('armL', rbox(0.5 * k, 0.32 * k, 0.5 * k, 0.05), P.frame, [0, hy, -0.04]);
  f.add('armL', drumX(0.05 * k, 0.46 * k, 12), P.steel, [0, hy - 0.16 * k, -0.2 * k]);
  for (const x of [-0.15, 0, 0.15]) {
    f.add('armL', rbox(0.13 * k, 0.2 * k, 0.15 * k, 0.03), armour, [x * k, hy - 0.26 * k, -0.24 * k], { rot: [0.25, 0, 0] })
      .add('armL', rbox(0.12 * k, 0.17 * k, 0.13 * k, 0.03), P.frame, [x * k, hy - 0.42 * k, -0.2 * k], { rot: [-0.3, 0, 0] });
  }
  f.add('armL', rbox(0.12 * k, 0.24 * k, 0.14 * k, 0.03), armour, [-0.28 * k, hy - 0.1 * k, -0.12 * k], { rot: [0, 0, -0.5] });
}

/** The Bastion's left arm: the shield emitter, a heavy slab on the forearm with a lit emitter strip and bracing. */
export function shieldArm(f: MF, P: Pal, armour: Surface): void {
  f.add('armL', drumX(0.36, 0.34, 24), P.dark, [0.22, 0, 0])
    .add('armL', rbox(0.5, 0.9, 0.56, 0.05), P.frame, [0, -0.5, 0]);
  pinJoint(f, 'armL', [0, -0.98, 0], 0.24, 0.54, P);
  f.add('armL', rbox(0.56, 0.86, 0.62, 0.05), armour, [0, -1.42, -0.06])
    // The slab, braced off the forearm.
    .add('armL', plate(0.2, 2.2, 1.75, 0.18), armour, [-0.38, -0.95, -0.4], { rot: [0, HALF_PI, 0] })
    .add('armL', rbox(0.24, 2.05, 0.1, 0.02), P.frame, [-0.38, -0.95, -1.27])
    .add('armL', rbox(0.3, 0.16, 0.5, 0.03), P.frame, [-0.2, -0.5, -0.3])
    .add('armL', rbox(0.3, 0.16, 0.5, 0.03), P.frame, [-0.2, -1.45, -0.3]);
  f.glow('armL', rbox(0.04, 1.85, 0.05, 0.01), P.light, [-0.49, -0.95, -1.22]);
  for (const y of [-0.2, -0.95, -1.7]) f.glow('armL', rbox(0.03, 0.05, 1.3, 0.01), P.light, [-0.49, y, -0.45]);
  f.add('armL', rbox(0.2, 0.06, 0.5, 0.01), P.accent, [-0.49, -1.9, -0.45]);
}

/** The Lynx's left arm: slim, with a sensor head of lenses and a small gripper. */
export function sensorArm(f: MF, P: Pal, armour: Surface): void {
  f.add('armL', drumX(0.22, 0.26, 20), P.dark, [0.14, 0, 0])
    .add('armL', rbox(0.28, 0.66, 0.3, 0.03), P.frame, [0, -0.36, 0]);
  pinJoint(f, 'armL', [0, -0.72, 0], 0.14, 0.32, P);
  f.add('armL', rbox(0.32, 0.5, 0.34, 0.04), armour, [0, -1.0, -0.02])
    .add('armL', rbox(0.44, 0.3, 0.46, 0.05), P.frame, [0, -1.36, -0.06])
    .add('armL', cyl(0.11, 0.06, 18), P.dark, [0, -1.34, -0.3], { rot: [HALF_PI, 0, 0] })
    .add('armL', cyl(0.05, 0.06, 14), P.dark, [0.15, -1.3, -0.3], { rot: [HALF_PI, 0, 0] });
  f.glow('armL', cyl(0.08, 0.065, 18), P.lens, [0, -1.34, -0.303], { rot: [HALF_PI, 0, 0] })
    .glow('armL', cyl(0.032, 0.065, 14), P.lens, [0.15, -1.3, -0.303], { rot: [HALF_PI, 0, 0] });
  for (const s of [-1, 1]) f.add('armL', rbox(0.06, 0.24, 0.08, 0.02), P.steel, [s * 0.12, -1.6, -0.08], { rot: [0, 0, s * 0.2] });
}

/** The rocket pod: a launcher box of four tubes with blast doors open, on an elevating trunnion, its exhaust vents behind. `lift` raises it clear of the roof. */
export function rocketPod(f: MF, P: Pal, armour: Surface, lift = 0): void {
  const y = (v: number) => v + lift;
  f.add('pod', rbox(0.95, 0.66, 1.25, 0.06), armour, [0, y(0), 0])
    .add('pod', drumX(0.14, 1.15, 16), P.dark, [0, y(-0.2), 0.15])
    .add('pod', rbox(0.5, 0.36 + lift, 0.6, 0.04), P.frame, [0, y(-0.44) - lift / 2, 0.15])
    .add('pod', rbox(0.99, 0.09, 0.32, 0.02), P.accent, [0, y(0.2), 0.3])
    .add('pod', rbox(0.8, 0.48, 0.06, 0.02), P.dark, [0, y(0), 0.64]);
  louvres(f, 'pod', [0, y(0), 0.66], 0.7, 0.4, 4, P.frame);
  for (const [x, yy] of [[-0.2, 0.13], [0.2, 0.13], [-0.2, -0.13], [0.2, -0.13]]) {
    f.add('pod', tubeZ(0.11, 0.08, 14), P.dark, [x, y(yy), -0.62]).add('pod', tubeZ(0.085, 0.06, 14), P.frame, [x, y(yy), -0.6]);
    f.glow('pod', tubeZ(0.07, 0.02, 12), P.light, [x, y(yy), -0.64]);
  }
  // Blast doors folded up and down off the face.
  f.add('pod', rbox(0.9, 0.04, 0.26, 0.01), armour, [0, y(0.33), -0.72], { rot: [-0.9, 0, 0] })
    .add('pod', rbox(0.9, 0.04, 0.26, 0.01), armour, [0, y(-0.33), -0.72], { rot: [0.9, 0, 0] });
}

/** A lifting eye: the machine is flown in under a drop ship, so it has hard points on top. */
export function liftEye(f: MF, bone: MechBone, at: V3, P: Pal, s = 1): void {
  f.add(bone, rbox(0.22 * s, 0.08 * s, 0.22 * s, 0.02), P.frame, at)
    .add(bone, torus(0.08 * s, 0.025 * s, 24), P.steel, [at[0], at[1] + 0.12 * s, at[2]], { rot: [0, HALF_PI, 0] });
}

/** A whip antenna on a sprung base. */
export function antenna(f: MF, bone: MechBone, at: V3, len: number, P: Pal, lean: V3 = [0, 0, 0]): void {
  f.add(bone, cyl(0.05, 0.12, 10), P.dark, at, { rot: lean })
    .add(bone, cyl(0.012, len, 6, 0.006), P.dark, [at[0], at[1] + len / 2 + 0.06, at[2]], { rot: lean });
}

/** Smoke grenade launchers: a bank of short tubes angled up and out. */
export function smokeBank(f: MF, bone: MechBone, at: V3, n: number, P: Pal, side: number): void {
  f.add(bone, rbox(0.14, 0.18, n * 0.13 + 0.06, 0.02), P.frame, at);
  for (let i = 0; i < n; i++) f.add(bone, cyl(0.05, 0.22, 10), P.dark, [at[0] + side * 0.05, at[1] + 0.1, at[2] - (n - 1) * 0.065 + i * 0.13], { rot: [-0.35, 0, -side * 0.6] });
}

/** The hatch on top of the hull (the game opens it while the mech stands empty). */
export function hatch(f: MF, w: number, d: number, P: Pal, x = 0): void {
  f.add('hatch', rbox(w, 0.12, d, 0.03), P.paint2, [x, 0.06, -d / 2])
    .add('hatch', rbox(w * 0.6, 0.05, 0.05, 0.01, 1), P.steel, [x, 0.14, -d + 0.12])
    .add('hatch', drumX(0.05, w * 0.8, 10), P.steel, [x, 0.02, 0]);
  for (const zz of [-d * 0.25, -d * 0.75]) bolts(f, 'hatch', [[x - w / 2 + 0.06, 0.125, zz], [x + w / 2 - 0.06, 0.125, zz]], P, 0.022, 'y');
}

/** A lathe-turned thruster nozzle pointing down (bell open at -Y). */
export function nozzle(r: number, len: number): THREE.BufferGeometry {
  return lathe([[r * 0.55, len / 2], [r * 0.6, len * 0.2], [r * 0.85, -len * 0.2], [r, -len / 2], [r * 0.92, -len / 2 + 0.02], [r * 0.5, len * 0.15]], 20, 50);
}

/** Every built mech's shared tail: its bones' meshes and how many triangles they hold. */
export function finishKit(f: MF, k: Omit<MechModel, 'bones' | 'triangles'>): MechModel {
  const bones = f.build();
  return { ...k, bones, triangles: f.triangles };
}

/** A new builder: a little shade variance so plates read as separate parts. */
export const forge = (): MF => new SuitForge<MechBone>(0.035);

// ---------------------------------------------------------------------------
// Each frame's layout: the outline, the cockpit, the vent and the pod where
// the simulation and its hit zones expect them.

export interface Layout {
  F: MechFrame;
  S: MechShape;
  /** Hull width, and its side profile in torso space: x forward, y up. */
  w: number;
  profile: [number, number][];
  top: number;
  /** How far the hull reaches forward and back of the torso's origin. */
  front: number;
  back: number;
  /** A windscreen in the front face (Halberd, Bastion), or a canopy on the nose (Lynx). */
  cockpit: { y: number; front: number; w: number; h: number } | null;
  canopy: { y: number; z: number } | null;
  hatch: { w: number; d: number; x: number };
  /** Where the vent bone sits on the torso. */
  vent: V3;
  /** Rocket pod (Halberd) on the torso, or null. */
  pod: V3 | null;
  /** Back thrusters, torso space. */
  thrusters: Thruster[];
}

export function layoutOf(id: string): Layout {
  const F = FRAMES[id];
  const S = shapeOf(F);
  const base = torsoBase(S);
  const vent: V3 = [0, F.vent.height - base, F.vent.back - 0.12];
  const A = F.ability;
  const pod: V3 | null = A.kind === 'salvo' ? [A.side, A.height - base, 0.05] : null;
  if (id === 'bastion') {
    const top = 1.85;
    return {
      F, S, w: 2.6, top, front: 1.05, back: 0.95, vent, pod,
      profile: [[-0.95, 0.25], [0.7, 0.25], [1.05, 0.6], [1.05, 1.25], [0.75, 1.7], [0.2, top + 0.05], [-0.6, top + 0.05], [-0.95, 1.6]],
      cockpit: { y: 1.25, front: 1.05, w: 1.1, h: 0.5 },
      canopy: null,
      hatch: { w: 1.1, d: 1.1, x: 0 },
      thrusters: [],
    };
  }
  if (id === 'lynx') {
    const top = 1.35;
    const ty = S.torso[3];
    const td = S.torso[2];
    return {
      F, S, w: 1.6, top, front: 1.05, back: 0.65, vent, pod,
      profile: [[-0.65, 0.3], [0.4, 0.25], [1.05, 0.7], [0.9, 1.0], [0.4, top], [-0.55, top], [-0.65, 1.1]],
      cockpit: null,
      canopy: { y: top + 0.12, z: -0.2 },
      hatch: { w: 0.8, d: 0.8, x: 0 },
      thrusters: [-0.58, 0.58].map((x) => ({ at: [x, ty - 0.75, td / 2 + 0.2] as V3, r: 0.16, down: true })),
    };
  }
  const top = 2.0;
  return {
    F, S, w: 2.2, top, front: 0.95, back: 0.85, vent, pod,
    profile: [[-0.85, 0.3], [0.55, 0.3], [0.95, 0.72], [0.95, 1.6], [0.65, top], [-0.65, top], [-0.85, 1.78]],
    cockpit: { y: 1.42, front: 0.95, w: 1.14, h: 0.62 },
    canopy: null,
    hatch: { w: 0.8, d: 1.1, x: 0.15 },
    thrusters: [-0.75, 0.75].map((x) => ({ at: [x, 1.3, 1.45] as V3, r: 0.1, down: false })),
  };
}

/** A profile pulled `d` metres toward its middle: an inset plate outline. */
export function inset(profile: [number, number][], d: number): [number, number][] {
  const cx = profile.reduce((a, p) => a + p[0], 0) / profile.length;
  const cy = profile.reduce((a, p) => a + p[1], 0) / profile.length;
  return profile.map(([x, y]) => {
    const dx = x - cx;
    const dy = y - cy;
    const l = Math.hypot(dx, dy) || 1;
    return [x - (dx / l) * d, y - (dy / l) * d];
  });
}
