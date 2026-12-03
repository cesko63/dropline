import * as THREE from 'three';
import { cyl, rbox, slab, tube, type V3 } from '../../pilot/vanguard/forge';
import { KIND, surf, type Surface } from '../../pilot/vanguard/surface';
import {
  HALF_PI,
  antenna,
  autocannon,
  birdFoot,
  bolts,
  breaker,
  corpsPal,
  finishKit,
  fistArm,
  foot,
  forge,
  hatch,
  inset,
  lamp,
  lance,
  layoutOf,
  legWorks,
  liftEye,
  louvres,
  nozzle,
  plate,
  radiator,
  rocketPod,
  sensorArm,
  shieldArm,
  sideSlab,
  slewRing,
  smokeBank,
  windscreen,
  zeroPal,
  type Layout,
  type MechModel,
  type MF,
  type Pal,
} from './kit';
import { MARK } from './marks';
import type { MechBone } from '../kit';

/**
 * The mechs' armour, "Bulwark": a tank that walks. Everything is built to be
 * shot at: a hull of thick plate set at steep angles, bricks of reactive
 * armour on the faces that take hits, a sealed cab with no glass, bar armour
 * caged round the radiator, spaced skirts on the legs, smoke launchers, and
 * the stowage a crew straps on in the field. Olive drab for the Corps, whose
 * pilot sits shut in and sees the world on screens fed by cameras outside;
 * gunmetal and red optics for Z.E.R.O.
 */

type P2 = [number, number];

/** Each frame's hull in side view (forward, up): the game's outline, re-cut with steeper faces. */
const HULL: Record<string, { profile: P2[]; lower: [P2, P2]; upper: [P2, P2] }> = {
  halberd: {
    profile: [[-0.85, 0.3], [0.38, 0.3], [1.02, 0.86], [1.02, 1.08], [0.5, 1.92], [0.36, 2.0], [-0.6, 2.0], [-0.9, 1.72]],
    lower: [[0.38, 0.3], [1.02, 0.86]],
    upper: [[1.02, 1.08], [0.5, 1.92]],
  },
  bastion: {
    profile: [[-0.95, 0.25], [0.5, 0.25], [1.15, 0.78], [1.15, 1.0], [0.6, 1.84], [0.4, 1.92], [-0.6, 1.92], [-0.98, 1.6]],
    lower: [[0.5, 0.25], [1.15, 0.78]],
    upper: [[1.15, 1.0], [0.6, 1.84]],
  },
  lynx: {
    profile: [[-0.65, 0.3], [0.3, 0.28], [1.1, 0.72], [1.06, 0.88], [0.45, 1.34], [-0.5, 1.38], [-0.72, 1.12]],
    lower: [[0.3, 0.28], [1.1, 0.72]],
    upper: [[1.06, 0.88], [0.45, 1.34]],
  },
};

/** A face of the hull between two profile points: the plane's tilt, and points on it (t along, `out` off the face). */
function face(a: P2, b: P2) {
  const dz = -(b[0] - a[0]);
  const dy = b[1] - a[1];
  const len = Math.hypot(dz, dy);
  const tilt = Math.atan2(dz, dy);
  const n: P2 = [Math.sin(tilt), -Math.cos(tilt)];
  const at = (t: number, out: number, x = 0): V3 => [x, a[1] + dy * t + n[0] * out, -a[0] + dz * t + n[1] * out];
  const yAt = (y: number) => (y - a[1]) / dy;
  return { len, tilt, at, yAt };
}

/** Reactive armour: a grid of bricks on a face, each with its bolt. `x0..x1` across, `t0..t1` along the face. */
function era(f: MF, bone: MechBone, F: ReturnType<typeof face>, x0: number, x1: number, t0: number, t1: number, cols: number, rows: number, s: Surface, P: Pal, sym = false): void {
  const tw = (x1 - x0) / cols;
  const th = ((t1 - t0) * F.len) / rows;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const x = x0 + (i + 0.5) * tw;
      const t = t0 + ((j + 0.5) * th) / F.len;
      const at = F.at(t, 0.05, x);
      const add = sym ? f.sym.bind(f) : f.add.bind(f);
      add(bone, rbox(tw - 0.035, th - 0.035, 0.08, 0.014), s, at, { rot: [F.tilt, 0, 0] });
      add(bone, cyl(0.022, 0.03, 6), P.steel, F.at(t, 0.095, x), { rot: [F.tilt - HALF_PI, 0, 0] });
    }
}

/** One frame's mech for one side (0 the Corps, 1 Z.E.R.O), at the forge's current detail level. */
export function bulwark(frame: string, faction: 0 | 1): MechModel {
  const Lo = layoutOf(frame);
  const { F, S } = Lo;
  const P: Pal = faction
    ? zeroPal({
        paint: surf('#3b3e43', 0.45, 0.55, 0.55, KIND.paint),
        paint2: surf('#33363a', 0.5, 0.55, 0.55, KIND.paint),
        accent: surf('#8a1a22', 0.5, 0.3, 0.6, KIND.paint),
      })
    : corpsPal({
        paint: surf('#5d6250', 0.72, 0.2, 0.75, KIND.paint),
        paint2: surf('#4f5446', 0.75, 0.2, 0.75, KIND.paint),
        accent: surf('#b89c48', 0.7, 0.15, 0.8, KIND.paint),
        frame: surf('#32352e', 0.65, 0.4, 0.6, KIND.paint),
        cloth: surf('#5b5a40', 0.95, 0, 0.8, KIND.fabric),
      });
  const tile = faction ? surf('#45484e', 0.5, 0.5, 0.6, KIND.paint) : surf('#666b57', 0.75, 0.2, 0.8, KIND.paint);
  const f = forge();
  const acts = legWorks(f, S, P);
  slewRing(f, S.torso[0] * 0.26, P);
  radiator(f, F.vent.radius, P, P.paint2);

  hull(f, Lo, P, tile);
  pelvis(f, Lo, P);
  legArmour(f, Lo, P, tile);
  if (S.reverse) birdFoot(f, S, P, P.paint2);
  else foot(f, S, P, F.id === 'bastion' ? 3 : 0, P.paint2);
  shoulders(f, Lo, P, tile);

  let muzzle: V3;
  if (F.id === 'bastion') {
    muzzle = breaker(f, P, P.paint);
    shieldArm(f, P, P.paint);
  } else if (F.id === 'lynx') {
    muzzle = lance(f, P, P.paint);
    sensorArm(f, P, P.paint);
  } else {
    muzzle = autocannon(f, P, P.paint);
    fistArm(f, P, P.paint);
  }
  const thrusters = signature(f, Lo, P);

  return finishKit(f, {
    frame,
    faction,
    actuators: acts,
    barrel: P.barrel,
    thrusters,
    muzzle,
    podMuzzle: [0, 0.3, -0.75],
    grime: faction ? 0.6 : 0.95,
    glowBoost: 2.4,
    emissive: faction ? '#120203' : undefined,
    emissiveIntensity: faction ? 0.3 : undefined,
  });
}

function hull(f: MF, Lo: Layout, P: Pal, tile: Surface): void {
  const { F, top } = Lo;
  const H = HULL[F.id];
  const w = Lo.w - 0.3;
  f.add('torso', sideSlab(H.profile, w, 0.05), P.paint);
  // Side cheeks: a plate on each flank leaning in toward the roof, stood off the hull.
  const cheek = inset(H.profile, 0.1);
  const mid = (top + 0.3) / 2;
  f.sym('torso', sideSlab(cheek, 0.09, 0.015).translate(0, -mid, 0), P.paint2, [w / 2 + 0.06, mid, 0], { rot: [0, 0, 0.1] });
  const lean = (y: number) => w / 2 + 0.115 - (y - mid) * Math.tan(0.1);
  // Markings on the cheeks: unit number and side.
  const mark = F.id === 'bastion' ? MARK.bs12 : F.id === 'lynx' ? MARK.lx04 : MARK.hb07;
  const my = top * 0.62;
  f.decal('torso', mark, 0.9, 0.3, [lean(my), my, -0.05], { rot: [0, -HALF_PI, 0.1] })
    .decal('torso', mark, 0.9, 0.3, [-lean(my), my, -0.05], { rot: [0, HALF_PI, -0.1] })
    .decal('torso', P.open ? MARK.corps : MARK.zmark, 0.42, 0.42, [-lean(my - 0.42), my - 0.42, 0.45], { rot: [0, HALF_PI, -0.1] });

  // The front: a heavy lower glacis under reactive bricks, tow hooks, guarded headlamps.
  const lower = face(...H.lower);
  const upper = face(...H.upper);
  era(f, 'torso', lower, -w / 2 + 0.08, w / 2 - 0.08, 0.12, 0.92, F.id === 'lynx' ? 4 : 5, 3, tile, P);
  for (const s of [-1, 1]) {
    const hook = lower.at(0.1, 0.08, s * (w / 2 - 0.25));
    f.add('torso', rbox(0.16, 0.12, 0.16, 0.02), P.frame, hook)
      .add('torso', cyl(0.05, 0.22, 10), P.steel, [hook[0], hook[1] - 0.04, hook[2] - 0.08], { rot: [0, 0, HALF_PI] });
    const hl = upper.at(0.04, 0.05, s * (w / 2 - 0.2));
    f.add('torso', rbox(0.3, 0.22, 0.2, 0.03), P.frame, hl);
    lamp(f, 'torso', [hl[0], hl[1], hl[2] - 0.08], 0.065, P, P.open ? '#ffe2b0' : P.light);
    for (const k of [-1, 0, 1]) f.add('torso', rbox(0.02, 0.2, 0.02, 0.005, 1), P.steel, [hl[0] + k * 0.07, hl[1], hl[2] - 0.13]);
  }

  if (Lo.cockpit) {
    // An armoured cab proud of the upper glacis: a narrow slit, a brow over it, periscopes on its roof.
    const C = Lo.cockpit;
    const slit = 0.3;
    const cw = C.w + 0.3;
    const gz = -upper.at(upper.yAt(C.y), 0)[2];
    const cf = gz + 0.4;
    const yb = C.y - slit / 2 - 0.26;
    const yt = C.y + slit / 2 + 0.3;
    const gb = -upper.at(upper.yAt(yb), 0)[2];
    const gt = -upper.at(upper.yAt(yt), 0)[2];
    const prof: P2[] = [[gb - 0.1, yb], [cf - 0.06, yb], [cf, yb + 0.1], [cf, yt - 0.14], [cf - 0.2, yt], [gt - 0.1, yt]];
    f.sym('torso', sideSlab(prof, 0.12, 0.02), P.paint2, [cw / 2 - 0.06, 0, 0]);
    f.add('torso', sideSlab([[gt - 0.1, yt - 0.12], [cf - 0.2, yt - 0.12], [cf - 0.2, yt], [gt - 0.1, yt]], cw - 0.02, 0.02), P.paint2)
      .add('torso', sideSlab([[gb - 0.1, yb], [cf - 0.06, yb], [cf - 0.06, yb + 0.12], [gb - 0.1, yb + 0.12]], cw - 0.02, 0.02), P.paint2)
      // Faces above and below the slit.
      .add('torso', rbox(cw - 0.1, yt - 0.14 - (C.y + slit / 2), 0.1, 0.02), P.paint, [0, (yt - 0.14 + C.y + slit / 2) / 2, -cf + 0.05])
      .add('torso', rbox(cw - 0.1, C.y - slit / 2 - (yb + 0.1), 0.1, 0.02), P.paint, [0, (C.y - slit / 2 + yb + 0.1) / 2, -cf + 0.05])
      // The brow, angled out over the slit to keep rain and splinters off it.
      .add('torso', rbox(cw + 0.06, 0.06, 0.24, 0.02), P.paint2, [0, C.y + slit / 2 + 0.09, -cf - 0.06], { rot: [-0.35, 0, 0] })
      .add('torso', rbox(cw - 0.12, slit + 0.1, 0.04, 0.01), P.dark, [0, C.y, -gz + 0.02]);
    // Z.E.R.O shutters the slit; the Corps seals it too and bolts its cameras on outside.
    windscreen(f, [0, C.y, -cf + 0.02], cw - 0.42, slit, 0, P, P.frame);
    if (P.open) {
      // Two camera heads on the cab roof looking out to either side, a lidar drum between them.
      for (const s of [-1, 1]) {
        const x = s * 0.36;
        f.add('torso', rbox(0.2, 0.14, 0.16, 0.02), P.frame, [x, yt + 0.07, -cf + 0.32], { rot: [0, -s * 0.25, 0] })
          .add('torso', cyl(0.04, 0.03, 16), lensGlassOf(), [x - s * 0.02, yt + 0.08, -cf + 0.235], { rot: [-HALF_PI, -s * 0.25, 0] });
        f.glow('torso', cyl(0.014, 0.01, 10), P.lens, [x - s * 0.024, yt + 0.08, -cf + 0.218], { rot: [-HALF_PI, -s * 0.25, 0] });
      }
      f.add('torso', cyl(0.03, 0.1, 8), P.steel, [0, yt + 0.05, -cf + 0.32])
        .add('torso', cyl(0.1, 0.03, 20), P.frame, [0, yt + 0.11, -cf + 0.32])
        .add('torso', cyl(0.085, 0.12, 20), P.dark, [0, yt + 0.185, -cf + 0.32])
        .add('torso', cyl(0.095, 0.03, 20, 0.07), P.frame, [0, yt + 0.26, -cf + 0.32]);
      f.glow('torso', cyl(0.088, 0.016, 20), P.light, [0, yt + 0.185, -cf + 0.32]);
    } else {
      // Periscope heads along the cab roof.
      for (const x of [-0.36, 0, 0.36]) {
        f.add('torso', rbox(0.2, 0.14, 0.16, 0.02), P.frame, [x, yt + 0.07, -cf + 0.32]);
        f.add('torso', rbox(0.16, 0.07, 0.02, 0.005), surf('#1a0507', 0.05, 0, 0, KIND.glass), [x, yt + 0.08, -cf + 0.235]);
      }
    }
    f.decal('torso', MARK.nums, 0.42, 0.21, [cw / 2 + 0.005, C.y + 0.05, -cf + 0.25], { rot: [0, -HALF_PI, 0] });
  }
  if (Lo.canopy) {
    // The Lynx: an armoured cupola ringed with vision blocks; no bubble to shoot through.
    const { z } = Lo.canopy;
    f.add('torso', cyl(0.5, 0.12, 10), P.paint2, [0, top + 0.06, z])
      .add('torso', cyl(0.44, 0.34, 10, 0.36), P.paint, [0, top + 0.29, z])
      .add('torso', cyl(0.37, 0.08, 10, 0.32), P.paint2, [0, top + 0.5, z]);
    // One block on each of the six front facets of the ten-sided cupola, lying
    // flat on the facet: centred on it, leaning back with its slope.
    const slope = Math.atan(((0.44 - 0.36) * Math.cos(Math.PI / 10)) / 0.34);
    const yb = top + 0.32;
    const apothem = (0.4 - (yb - (top + 0.29)) * ((0.44 - 0.36) / 0.34)) * Math.cos(Math.PI / 10);
    // Facet centres sit every 36 degrees from 18 either side of straight ahead.
    for (const k of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
      const { out, rot, lensRot } = onFacet((k * Math.PI) / 5, slope, apothem, [0, yb, z]);
      if (P.open) {
        // The Corps: no vision blocks, a ring of small cameras instead.
        f.add('torso', rbox(0.15, 0.08, 0.03, 0.006), P.frame, out(0.01), { rot });
        f.add('torso', cyl(0.028, 0.02, 14), lensGlassOf(), out(0.03), { rot: lensRot });
        f.glow('torso', cyl(0.01, 0.01, 8), P.lens, out(0.042), { rot: lensRot });
      } else {
        f.add('torso', rbox(0.15, 0.08, 0.03, 0.006), surf('#1a0507', 0.05, 0, 0, KIND.glass), out(0.01), { rot });
      }
    }
    f.add('torso', rbox(0.52, 0.16, 0.14, 0.03), P.frame, [0.2, top + 0.6, z + 0.08]);
    if (P.open) {
      f.glow('torso', rbox(0.06, 0.06, 0.02, 0.005), P.light, [0.2, top + 0.6, z - 0.0]);
    } else {
      f.glow('torso', cyl(0.045, 0.02, 12), P.lens, [0.2, top + 0.6, z - 0.0], { rot: [HALF_PI, 0, 0] });
    }
    era(f, 'torso', upper, -w / 2 + 0.1, w / 2 - 0.1, 0.1, 0.55, 4, 1, tile, P);
  } else {
    // Bricks on the upper glacis either side of the cab.
    const C = Lo.cockpit!;
    const cw = C.w + 0.3;
    era(f, 'torso', upper, cw / 2 + 0.04, w / 2 - 0.06, 0.06, 0.62, 1, 3, tile, P, true);
  }

  // The roof: a cupola ring round the hatch, smoke launchers on the front corners, a rolled tarp behind.
  const roofY = top + 0.0;
  smokeBank(f, 'torso', [w / 2 - 0.18, roofY + 0.06, -0.15], 4, P, 1);
  smokeBank(f, 'torso', [-(w / 2 - 0.18), roofY + 0.06, -0.15], 4, P, -1);
  const hz = 0.55 - Lo.hatch.d / 2;
  f.add('torso', cyl(Lo.hatch.d * 0.62, 0.12, 12), P.paint2, [Lo.hatch.x, roofY + 0.04, hz]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    f.add('torso', rbox(0.12, 0.09, 0.08, 0.01), P.frame, [Lo.hatch.x + Math.sin(a) * Lo.hatch.d * 0.6, roofY + 0.13, hz - Math.cos(a) * Lo.hatch.d * 0.6], { rot: [0, -a, 0] });
  }
  hatch(f, Lo.hatch.w, Lo.hatch.d, P, Lo.hatch.x);
  f.add('torso', cyl(0.16, w * 0.7, 12), P.cloth, [0, roofY + 0.16, Lo.back - 0.32], { rot: [0, 0, HALF_PI] });
  for (const x of [-w * 0.22, w * 0.22]) f.add('torso', cyl(0.17, 0.04, 12), P.dark, [x, roofY + 0.16, Lo.back - 0.32], { rot: [0, 0, HALF_PI] });
  for (const s of [-1, 1]) liftEye(f, 'torso', [s * (w / 2 - 0.3), roofY + 0.04, 0.2], P, 0.9);
  antenna(f, 'torso', [-(w / 2 - 0.25), roofY + 0.04, Lo.back - 0.15], 1.6, P, [0.18, 0, -0.08]);
  antenna(f, 'torso', [w / 2 - 0.25, roofY + 0.04, Lo.back - 0.15], 1.1, P, [0.12, 0, 0.08]);

  // Stowage on the flanks behind the cheeks: jerry cans in a rack, a tow cable.
  for (const s of [-1, 1]) {
    const x = s * (lean(0.9) + 0.14);
    const z0 = Lo.back - 0.45;
    f.add('torso', rbox(0.06, 0.06, 0.62, 0.01), P.frame, [x - s * 0.02, 0.62, z0]);
    for (const dz of [-0.15, 0.15]) {
      f.add('torso', rbox(0.17, 0.42, 0.28, 0.025), s > 0 ? P.paint2 : surf(P.open ? '#4a5040' : '#2a2c30', 0.7, 0.2, 0.7, KIND.paint), [x, 0.88, z0 + dz])
        .add('torso', rbox(0.12, 0.05, 0.05, 0.01), P.dark, [x, 1.12, z0 + dz - 0.08]);
    }
    f.add('torso', rbox(0.2, 0.04, 0.66, 0.01), P.dark, [x, 0.98, z0]);
  }
  f.sym('torso', tube([[lean(1.4) + 0.05, 1.4, -0.5], [lean(1.3) + 0.07, 1.32, 0.0], [lean(1.4) + 0.05, 1.4, 0.4]], 0.03, 6), P.steel);

  // The back: bar armour caged round the radiator, its frame bolted to the hull.
  const v = Lo.vent;
  const r = F.vent.radius;
  const cwid = r * 1.7 + 0.55;
  const chgt = r * 1.5 + 0.5;
  const cz = v[2] + 0.42;
  for (const s of [-1, 1]) {
    f.add('torso', rbox(0.06, chgt, 0.06, 0.01, 1), P.frame, [s * cwid / 2, v[1], cz])
      .add('torso', rbox(0.05, 0.05, 0.5, 0.01, 1), P.frame, [s * cwid / 2, v[1] + chgt / 2 - 0.03, cz - 0.25])
      .add('torso', rbox(0.05, 0.05, 0.5, 0.01, 1), P.frame, [s * cwid / 2, v[1] - chgt / 2 + 0.03, cz - 0.25]);
  }
  for (let i = 0; i < 8; i++) f.add('torso', rbox(cwid, 0.028, 0.07, 0.006, 1), P.steel, [0, v[1] - chgt / 2 + 0.05 + (i * (chgt - 0.1)) / 7, cz]);
  f.add('torso', rbox(cwid + 0.08, 0.06, 0.08, 0.01, 1), P.frame, [0, v[1] + chgt / 2, cz])
    .add('torso', rbox(cwid + 0.08, 0.06, 0.08, 0.01, 1), P.frame, [0, v[1] - chgt / 2, cz]);
  // Engine deck louvres over the radiator.
  louvres(f, 'torso', [0, top - 0.02, Lo.back - 0.75], w * 0.5, 0.42, 4, P.dark, [-HALF_PI, 0, 0]);
  f.decal('torso', P.open ? MARK.exhaust : MARK.zeroWarn, 0.9, 0.22, [0, v[1] + r * 0.75 + 0.36, Lo.back + 0.005], { rot: [0, Math.PI, 0] });
}

function pelvis(f: MF, Lo: Layout, P: Pal): void {
  const { S } = Lo;
  const w = S.hipX * 2;
  // A V-hull belly: two plates meeting under the hips, angled to throw a blast aside.
  f.add('hips', rbox(w - 0.5, 0.5, 1.0, 0.05), P.frame, [0, 0.05, 0])
    .add('hips', plate(w - 0.55, 0.55, 0.1, 0.12), P.paint2, [0, -0.08, -0.5], { rot: [0.55, 0, 0] })
    .add('hips', plate(w - 0.7, 0.5, 0.1, 0.12), P.paint2, [0, -0.08, 0.5], { rot: [-0.5, 0, 0] })
    .sym('hips', plate(0.62, 0.8, 0.09, 0.1), P.paint2, [0.22, -0.3, 0], { rot: [HALF_PI, 0, 0.55] });
  bolts(f, 'hips', [[-(w / 2 - 0.4), 0.1, -0.64], [w / 2 - 0.4, 0.1, -0.64], [0, 0.1, -0.64]], P, 0.03, '-z');
}

/** Leg armour: boxed thighs with spaced skirts over the hip, a sloped shin plate under reactive bricks. */
function legArmour(f: MF, Lo: Layout, P: Pal, tile: Surface): void {
  const { S, F } = Lo;
  const w = S.legW;
  const L = S.thigh;
  const L2 = S.shin;
  const s = S.reverse ? -1 : 1;
  // Thigh: an outer plate with a sloped front, and a spaced skirt on stand-offs over the hip.
  const thigh: P2[] = [[-w * 0.55, 0.08], [w * 0.45, 0.08], [w * 0.66, -L * 0.3], [w * 0.4, -L * 0.86], [-w * 0.42, -L * 0.86], [-w * 0.6, -L * 0.4]].map(([x, y]) => [x * s, y]);
  f.pair('thighL', sideSlab(thigh, 0.1, 0.02), P.paint, [-(w * 0.5 + 0.08), 0, 0])
    .pair('thighL', sideSlab(inset(thigh, 0.14), 0.05, 0.01), P.paint2, [-(w * 0.5 + 0.15), 0, 0]);
  const skirtH = L * 0.55;
  f.pair('thighL', plate(w * 1.5, skirtH, 0.05, 0.1), P.paint2, [-(w * 0.5 + 0.34), 0.05 - skirtH / 2 + 0.2, 0], { rot: [0, HALF_PI, 0] });
  for (const zz of [-w * 0.5, w * 0.5]) f.pair('thighL', cyl(0.035, 0.2, 8), P.steel, [-(w * 0.5 + 0.23), -0.05, zz], { rot: [0, 0, HALF_PI] });
  f.decal('thighL', P.open ? MARK.chevron : MARK.redStripe, 0.28, 0.28, [-(w * 0.5 + 0.37), -0.1, 0], { rot: [0, HALF_PI, 0] })
    .decal('thighR', P.open ? MARK.chevron : MARK.redStripe, 0.28, 0.28, [w * 0.5 + 0.37, -0.1, 0], { rot: [0, -HALF_PI, 0] });
  // Shin: a plate down the front tipped back at the top, under a column of bricks; side plates.
  const gz = -s * (w * 0.33 + 0.08);
  f.pair('shinL', plate(w * 0.92, L2 * 0.74, 0.1, 0.1), P.paint, [0, -L2 * 0.5, gz], { rot: [s * 0.1, 0, 0] });
  for (let j = 0; j < 3; j++) for (const x of [-w * 0.22, w * 0.22]) f.pair('shinL', rbox(w * 0.4, L2 * 0.2, 0.07, 0.012), tile, [x, -L2 * (0.25 + j * 0.23), gz - s * (0.08 - j * 0.02)], { rot: [s * 0.1, 0, 0] });
  f.pair('shinL', plate(L2 * 0.62, w * 0.78, 0.06, 0.08), P.paint2, [-(w * 0.33), -L2 * 0.5, 0], { rot: [0, HALF_PI, HALF_PI] });
  // A wedge over the knee.
  f.pair('shinL', slab([[0, 0], [w * 0.5, 0], [w * 0.36, w * 0.28], [0.0, w * 0.32]], w * 0.8, 0.02), P.paint2, [0, w * 0.05, gz + s * 0.02], { rot: [0, s > 0 ? HALF_PI : -HALF_PI, 0] });
  if (F.id === 'bastion') {
    // Stomp rams down the shin's sides, behind skirts.
    for (const x of [-w * 0.44, w * 0.44]) {
      f.pair('shinL', cyl(0.11, L2 * 0.42, 14), P.frame, [x, -L2 * 0.24, 0.12])
        .pair('shinL', cyl(0.075, L2 * 0.5, 12), P.chrome, [x, -L2 * 0.64, 0.12])
        .pair('shinL', rbox(0.26, 0.12, 0.26, 0.03), P.frame, [x, -L2 * 0.92, 0.12]);
    }
  }
}

/** Sloped wedge housings over the shoulder drums, with bricks on their faces and smoke launchers. */
function shoulders(f: MF, Lo: Layout, P: Pal, tile: Surface): void {
  const k = Lo.F.id === 'bastion' ? 1.15 : Lo.F.id === 'lynx' ? 0.72 : 1;
  const prof: P2[] = [[-0.55 * k, 0.02], [0.42 * k, 0.02], [0.62 * k, 0.3 * k], [0.36 * k, 0.66 * k], [-0.42 * k, 0.7 * k], [-0.6 * k, 0.36 * k]];
  for (const [bone, s] of [['armR', 1], ['armL', -1]] as const) {
    f.add(bone, sideSlab(prof, 0.92 * k, 0.03), P.paint, [s * 0.06, 0, 0])
      // A cheek plate down the outside, leaning out at the bottom.
      .add(bone, plate(1.05 * k, 0.62 * k, 0.07, 0.1), P.paint2, [s * (0.06 + 0.52 * k), 0.12 * k, 0], { rot: [0, HALF_PI, s * 0.18] });
    const fc = face([0.62 * k, 0.3 * k], [0.36 * k, 0.66 * k]);
    for (const x of [-0.22 * k, 0.22 * k]) {
      const at = fc.at(0.5, 0.05, s * 0.06 + x);
      f.add(bone, rbox(0.38 * k, 0.3 * k, 0.07, 0.012), tile, at, { rot: [fc.tilt, 0, 0] });
    }
    bolts(f, bone, [[s * 0.06 - 0.3 * k, 0.72 * k, -0.15 * k], [s * 0.06 + 0.3 * k, 0.72 * k, -0.15 * k], [s * 0.06 - 0.3 * k, 0.72 * k, 0.25 * k], [s * 0.06 + 0.3 * k, 0.72 * k, 0.25 * k]], P, 0.03, 'y');
    f.decal(bone, P.open ? MARK.hazard : MARK.hazardRed, 0.84 * k, 0.09, [s * 0.06, 0.19 * k, -0.55 * k - 0.02]);
  }
  smokeBank(f, 'armL', [-0.06, 0.72 * k, 0.12 * k], 3, P, -1);
}

/** Each frame's own kit: the Halberd's armoured pod and boosters, the Bastion's cowled exhausts, the Lynx's jump packs. */
function signature(f: MF, Lo: Layout, P: Pal): { at: V3; down: boolean; tilt?: number }[] {
  const { F, top, back } = Lo;
  const w = Lo.w - 0.3;
  if (F.id === 'halberd') {
    rocketPod(f, P, P.paint, 0.3);
    // Armour cheeks on the pod.
    for (const s of [-1, 1]) f.add('pod', plate(1.2, 0.7, 0.06, 0.1), P.paint2, [s * 0.52, 0.3, 0.02], { rot: [0, HALF_PI, 0] });
    // Dash boosters on the upper back over the radiator cage, nozzles tipped down under armoured hoods.
    const out: { at: V3; down: boolean; tilt: number }[] = [];
    const y = 1.58;
    for (const s of [-1, 1]) {
      const x = s * 0.55;
      f.add('torso', rbox(0.6, 0.5, 0.5, 0.05), P.paint2, [x, y, back + 0.08])
        .add('torso', rbox(0.66, 0.08, 0.5, 0.02), P.paint, [x, y + 0.2, back + 0.42], { rot: [-0.25, 0, 0] })
        .sym('torso', rbox(0.06, 0.4, 0.42, 0.02), P.paint, [x + 0.3 * s, y, back + 0.4]);
      for (const dx of [-0.13, 0.13]) {
        f.add('torso', nozzle(0.1, 0.24), P.dark, [x + dx, y - 0.04, back + 0.42], { rot: [-HALF_PI + 0.65, 0, 0] });
        out.push({ at: [x + dx, y - 0.12, back + 0.56], down: false, tilt: 0.65 });
      }
    }
    return out;
  }
  if (F.id === 'bastion') {
    // Two exhausts under armoured cowls on the upper back, louvred to the side.
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.3);
      f.add('torso', rbox(0.5, 0.7, 0.5, 0.05), P.paint2, [x, top - 0.3, back + 0.1])
        .add('torso', rbox(0.56, 0.08, 0.56, 0.02), P.paint, [x, top + 0.07, back + 0.1]);
      louvres(f, 'torso', [x + s * 0.26, top - 0.3, back + 0.1], 0.4, 0.5, 4, P.dark, [0, HALF_PI, 0]);
    }
    return [];
  }
  // Lynx: jump packs in armoured boxes, nozzles down between skirt plates; a periscope mast.
  f.add('torso', rbox(0.12, 0.7, 0.12, 0.02), P.frame, [0.3, top + 0.35, 0.45])
    .add('torso', rbox(0.24, 0.16, 0.22, 0.03), P.paint2, [0.3, top + 0.74, 0.45]);
  f.glow('torso', rbox(0.14, 0.06, 0.02, 0.005), P.lens, [0.3, top + 0.74, 0.335]);
  const out: { at: V3; down: boolean }[] = [];
  for (const t of Lo.thrusters) {
    const [x, y, z] = t.at;
    f.add('torso', rbox(0.42, 1.25, 0.56, 0.05), P.paint2, [x, y + 1.05, z])
      .add('torso', rbox(0.48, 0.1, 0.62, 0.03), P.paint, [x, y + 1.7, z])
      .add('torso', nozzle(0.16, 0.3), P.dark, [x, y + 0.3, z]);
    for (const dz of [-0.26, 0.26]) f.add('torso', rbox(0.46, 0.34, 0.04, 0.01), P.paint, [x, y + 0.36, z + dz]);
    f.decal('torso', P.open ? MARK.hazard : MARK.hazardRed, 0.4, 0.08, [x, y + 0.82, z + 0.285], { rot: [0, Math.PI, 0] });
    out.push({ at: [x, y + 0.14, z], down: true });
  }
  return out;
}

/** Dark camera glass, for lenses on the outside of the Corps hull. */
function lensGlassOf(): Surface {
  return surf('#0c1418', 0.06, 0.2, 0, KIND.glass);
}

/**
 * A point on a sloped facet of a cupola and the rotations that lay a part
 * flat on it. `a` is the facet's bearing from straight ahead (-Z), `slope`
 * how far the facet leans back, `r` its distance from the axis at `at`.
 * `out(d)` steps `d` off the face along its normal; `rot` lays a box on the
 * face, `lensRot` points a Y-axis cylinder out of it.
 */
function onFacet(a: number, slope: number, r: number, at: V3): { out: (d: number) => V3; rot: V3; lensRot: V3 } {
  // Lean back first (in the part's own frame), then turn to the bearing.
  const q = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), slope));
  const n = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const p = new THREE.Vector3(at[0] + Math.sin(a) * r, at[1], at[2] - Math.cos(a) * r);
  const euler = (qq: THREE.Quaternion): V3 => {
    const e = new THREE.Euler().setFromQuaternion(qq, 'XYZ');
    return [e.x, e.y, e.z];
  };
  const qLens = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -HALF_PI));
  return {
    out: (d) => [p.x + n.x * d, p.y + n.y * d, p.z + n.z * d],
    rot: euler(q),
    lensRot: euler(qLens),
  };
}
