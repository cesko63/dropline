import { SuitForge, cyl, dome, limb, rbox, slab, sphere, tube, wrap } from './forge';
import { TILE } from './decals';
import { COMMON, HALF_PI, fluted, machineHand, nozzleBell, synthBody, thrusterBody, type SuitBuild, type V3 } from './parts';
import { KIND, surf } from './surface';
import { launcher } from './launcher';
import { OUT, across, bolts, cut, flat, hard, lerp, on, seam, smooth } from './plates';

/**
 * The Z.E.R.O frame, "Vanguard": an android, not a lacquered doll. Satin shells in two blacks over dull
 * oxblood fibre, a steel frame and pistons in the open, a cut face plate over
 * a recessed eye. The launcher rides a lift arm bolted to the back plate.
 */

const PI = Math.PI;

export function vanguardZero(): SuitBuild {
  const black = surf('#17181b', 0.44, 0.12, 0.4, KIND.ceramic);
  const black2 = surf('#26282c', 0.5, 0.15, 0.4, KIND.ceramic);
  const graphite = surf('#3a3d42', 0.42, 0.85, 0.35, KIND.metal);
  const joint = surf('#5f6369', 0.46, 1, 0.3, KIND.metal);
  const fibre = surf('#3a1216', 0.58, 0.05, 0.4, KIND.rubber);
  const tendon = surf('#22090c', 0.5, 0.05, 0.3, KIND.rubber);
  const gap = surf('#08080a', 0.75, 0, 0.1, KIND.rubber);
  const hose = surf('#54141b', 0.45, 0.05, 0.3, KIND.rubber);
  const { chrome, darkSteel } = COMMON;
  // The big pistons: dull, so a lamp along one does not flare.
  const rod = surf('#70747a', 0.5, 0.75, 0.3, KIND.metal);
  const glow = '#ff2236';
  const f = new SuitForge(0.05);

  synthBody(f, { fibre, frame: graphite }, -0.15, 0.1);
  machineHand(f, { frame: joint, joint: graphite, armour: black });
  // Deeper strands over the fibre: hamstrings, calves, biceps, obliques.
  for (const x of [0.03, -0.034]) f.pair('thighL', fluted([[-0.42, 0.016, 0.018], [-0.2, 0.034, 0.03], [-0.02, 0.026, 0.024]], 6, 0.2, 20), tendon, [x, 0, 0.056]);
  for (const x of [0.02, -0.02]) f.pair('shinL', fluted([[-0.32, 0.012, 0.012], [-0.15, 0.03, 0.028], [-0.03, 0.02, 0.02]], 6, 0.2, 18), tendon, [x, 0, 0.044]);
  f.pair('upperArmL', fluted([[-0.28, 0.018, 0.018], [-0.16, 0.034, 0.032], [-0.04, 0.026, 0.026]], 5, 0.2, 18), tendon, [0.012, 0, -0.03])
    .sym('spine', fluted([[-0.06, 0.02, 0.022], [0.06, 0.028, 0.03], [0.2, 0.034, 0.034]], 6, 0.2, 18), tendon, [0.085, 0, -0.05], { rot: [0, 0, 0.06] });

  // --- Feet: a split armoured toe on an ankle hub, a heel spur.
  f.pair('footL', cyl(0.028, 0.085, 18), graphite, [0, 0, 0], { rot: across })
    .pair('footL', cyl(0.021, 0.094, 6), joint, [0, 0, 0], { rot: across })
    .pair('footL', rbox(0.072, 0.05, 0.12, 0.012, 2), black2, [0, -0.026, -0.03], { rot: [0.1, 0, 0] })
    .pair('footL', rbox(0.064, 0.022, 0.1, 0.008, 2), black, [0, 0.006, -0.07], { rot: [0.42, 0, 0] })
    .pair('footL', rbox(0.046, 0.04, 0.11, 0.012, 2), black, [-0.026, -0.04, -0.135], { rot: [0.08, 0.07, 0] })
    .pair('footL', rbox(0.046, 0.04, 0.11, 0.012, 2), black, [0.026, -0.04, -0.135], { rot: [0.08, -0.07, 0] })
    .pair('footL', rbox(0.04, 0.05, 0.06, 0.01, 2), black, [0, -0.032, 0.052], { rot: [-0.25, 0, 0] })
    .pair('footL', rbox(0.095, 0.012, 0.245, 0.004, 1), graphite, [0, -0.06, -0.06])
    .pair('footL', rbox(0.03, 0.034, 0.04, 0.009, 2), graphite, [0, -0.004, 0.034], { rot: [-0.25, 0, 0] });

  // --- Chest: pec shells with a slanted lower edge, a keel, side plates off the ribs,
  // blade plates either side of an open spine.
  const C = [[-0.02, 0.152, 0.118], [0.1, 0.184, 0.135], [0.2, 0.188, 0.138], [0.29, 0.138, 0.112]];
  f.sym('chest', cut(C, 0.1, 1.3, (t) => 0.075 + 0.075 * t * t, lerp(0.288, 0.238), { thick: 0.018, lift: 0.002 }), black)
    .sym('chest', cut(C, 0.24, 1.0, lerp(0.185, 0.205), lerp(0.268, 0.233), { thick: 0.009, lift: 0.0075, ...hard, nu: 4, nv: 8 }), black2)
    .sym('chest', cut(C, 0.1, 0.92, lerp(-0.015, 0.02), (t) => 0.066 + 0.045 * t * t, { thick: 0.013, lift: -0.004 }), black2)
    .sym('chest', cut(C, 1.38, 1.95, lerp(0.085, 0.11), lerp(0.2, 0.18), { thick: 0.012, lift: -0.004, nv: 7 }), black2)
    .sym('chest', cut(C, PI - 1.15, PI - 0.22, lerp(0.05, 0.02), lerp(0.23, 0.28), { thick: 0.016, lift: 0.002 }), black)
    .sym('chest', cut(C, PI - 0.95, PI - 0.4, flat(0.1), lerp(0.2, 0.225), { thick: 0.008, lift: 0.007, ...hard, nu: 3, nv: 5 }), black2)
    .add('chest', slab([[-0.012, -0.1], [0.012, -0.1], [0.018, 0.04], [0.026, 0.085], [-0.026, 0.085], [-0.018, 0.04]], 0.018, 0.004), graphite, [0, 0.175, -0.134], { rot: [-0.06, 0, 0] })
    .glow('chest', rbox(0.004, 0.05, 0.004, 0.001), glow, [0, 0.16, -0.1445], { rot: [-0.06, 0, 0] })
    .add('chest', wrap({ rings: [[0.262, 0.144, 0.112], [0.332, 0.086, 0.08]], a0: 0.4, a1: 2 * PI - 0.4, thick: 0.013, ...hard, nu: 2, nv: 22 }), black2)
    .sym('chest', wrap({ rings: [[0.232, 0.184, 0.128], [0.306, 0.126, 0.106]], a0: 1.0, a1: 2.1, thick: 0.015, ...smooth, nv: 8 }), black);
  seam(f, 'chest', C, [0.2, 0.073], [1.1, 0.122], glow, 'glowSym', -0.004);
  bolts(f, 'chest', C, [[0.2, 0.275], [1.2, 0.215], [1.18, 0.16]], joint, 0.003, 0.004);
  for (let i = 0; i < 3; i++) {
    const p = on(C, 1.7, 0.02 + i * 0.022, 0.002);
    f.sym('chest', rbox(0.06, 0.009, 0.012, 0.003), graphite, p.at, { rot: p.rot });
  }
  // Open spine: vertebrae with side processes, hoses down either side.
  for (let i = 0; i < 7; i++) f.add('chest', rbox(0.034, 0.026, 0.034, 0.007, 2), joint, [0, -0.04 + i * 0.05, 0.126]).add('chest', rbox(0.062, 0.009, 0.022, 0.003, 1), graphite, [0, -0.022 + i * 0.05, 0.118]);
  for (let i = 0; i < 5; i++) f.add('spine', rbox(0.032, 0.026, 0.032, 0.007, 2), joint, [0, -0.02 + i * 0.05, 0.096]).add('spine', rbox(0.054, 0.009, 0.02, 0.003, 1), graphite, [0, -0.002 + i * 0.05, 0.09]);
  f.sym('chest', tube([[0.026, 0.27, 0.12], [0.03, 0.14, 0.14], [0.028, 0.02, 0.13], [0.024, -0.05, 0.118]], 0.0065, 8), hose);
  f.decal('chest', TILE.zero, 0.07, 0.0175, [-0.094, 0.235, -0.132], { rot: [0, 0.6, 0] });

  // --- Belly: lames over the fibre, pistons and hoses at the flanks.
  const B = [[-0.05, 0.126, 0.096], [0.06, 0.116, 0.09], [0.14, 0.126, 0.097], [0.22, 0.148, 0.11]];
  for (let i = 0; i < 4; i++) {
    const y = -0.005 + i * 0.048;
    f.add('spine', cut(B, -0.62, 0.62, (t) => y + 0.028 * Math.abs(t * 2 - 1), (t) => y + 0.036 + 0.02 * Math.abs(t * 2 - 1), { thick: 0.011, lift: 0.008, ridge: 0.005, ...hard, nu: 3, nv: 10 }), i % 2 ? black2 : black);
  }
  f.sym('spine', cyl(0.007, 0.18, 10), chrome, [0.118, 0.1, 0.02], { rot: [0, 0, -0.1] })
    .sym('spine', cyl(0.013, 0.085, 12), graphite, [0.123, 0.15, 0.02], { rot: [0, 0, -0.1] })
    .sym('spine', sphere(0.013, 12, 8), joint, [0.109, 0.01, 0.02])
    .sym('spine', tube([[0.126, 0.21, -0.04], [0.136, 0.12, -0.05], [0.122, 0.03, -0.04], [0.11, -0.03, -0.02]], 0.008, 8), hose);

  // --- Pelvis: a cut front plate, hip hubs, side blades, a tail plate.
  const H = [[-0.18, 0.15, 0.1], [-0.1, 0.152, 0.104], [0.0, 0.146, 0.102], [0.1, 0.132, 0.095]];
  f.add('hips', cut(H, -3.05, 3.05, flat(0.05), flat(0.082), { thick: 0.011, lift: 0.006, ...hard, nu: 2, nv: 30 }), graphite)
    .add('hips', cut(H, -0.62, 0.62, (t) => -0.122 + 0.1 * Math.abs(t * 2 - 1), flat(0.044), { thick: 0.015, lift: 0.006, ridge: 0.008, ...hard, nu: 6, nv: 10 }), black)
    .add('hips', cut(H, -0.32, 0.32, (t) => -0.075 + 0.06 * Math.abs(t * 2 - 1), flat(0.03), { thick: 0.009, lift: 0.013, ridge: 0.006, ...hard, nu: 4, nv: 6 }), black2)
    .add('hips', cut(H, PI - 0.95, PI + 0.95, (t) => -0.1 + 0.05 * Math.abs(t * 2 - 1), flat(0.044), { thick: 0.014, lift: 0.004 }), black)
    .sym('hips', cyl(0.036, 0.034, 20), graphite, [0.134, -0.045, 0], { rot: across })
    .sym('hips', cyl(0.02, 0.042, 6), joint, [0.136, -0.045, 0], { rot: across })
    .sym('hips', cut(H, 1.2, 1.95, lerp(-0.12, -0.16), lerp(0.04, 0.03), { thick: 0.013, lift: 0.022, nv: 8 }), black2);
  bolts(f, 'hips', H, [[1.3, 0.018], [1.86, 0.012]], joint, 0.022, 0.004);

  // --- Head: a cranium in two shells along a seam, a cut face plate with cheek planes
  // over a recessed band, a hairline eye inside it, side hubs, cables to the spine.
  const h: V3 = [0, 0.085, 0.01];
  f.add('head', limb([[-0.02, 0.055, 0.062, 0.006], [0.04, 0.084, 0.1, 0.01], [0.12, 0.092, 0.116, 0.012], [0.2, 0.06, 0.08, 0.014]], { sides: 24 }), gap)
    .sym('head', dome({ rx: 0.106, ry: 0.134, rz: 0.135, lat0: 0.34, lat1: 1.48, lon0: 0.025, lon1: 1.62, thick: 0.012, ...smooth, nu: 8, nv: 10 }), black, h)
    .sym('head', dome({ rx: 0.106, ry: 0.134, rz: 0.135, lat0: -0.32, lat1: 1.46, lon0: 1.66, lon1: PI - 0.09, thick: 0.012, ...smooth, nu: 9, nv: 8 }), black, h)
    .add('head', dome({ rx: 0.104, ry: 0.137, rz: 0.138, lat0: -0.36, lat1: 1.2, lon0: PI - 0.08, lon1: PI + 0.08, thick: 0.014, ...hard, nu: 8, nv: 2 }), graphite, h)
    // Brow: a hard edge over the eye.
    .add('head', dome({ rx: 0.109, ry: 0.134, rz: 0.143, lat0: 0.2, lat1: 0.42, lon0: -1.05, lon1: 1.05, thick: 0.02, ...hard, nu: 3, nv: 10 }), black2, h)
    // Face plate: a centre blade and two cheek planes.
    .add('head', slab([[-0.034, 0.02], [-0.022, -0.06], [-0.012, -0.076], [0.012, -0.076], [0.022, -0.06], [0.034, 0.02], [0.028, 0.048], [-0.028, 0.048]], 0.05, 0.007), black2, [0, 0.032, -0.116], { rot: [-0.16, 0, 0] })
    // The jaw the blade closes, under the cheek planes.
    .add('head', limb([[-0.05, 0.038, 0.05, -0.03], [-0.015, 0.064, 0.082, -0.022], [0.03, 0.084, 0.104, -0.006], [0.06, 0.088, 0.11, 0.004]], { sides: 20 }), graphite)
    .sym('head', dome({ rx: 0.105, ry: 0.128, rz: 0.138, lat0: -0.88, lat1: 0.02, lon0: 0.27, lon1: 0.92, thick: 0.016, ...hard, nu: 5, nv: 4 }), black, [0, 0.085, 0.006])
    .sym('head', dome({ rx: 0.107, ry: 0.13, rz: 0.136, lat0: -0.7, lat1: 0.16, lon0: 0.96, lon1: 1.62, thick: 0.014, ...hard, nu: 5, nv: 4 }), black2, [0, 0.085, 0.008])
    .add('head', dome({ rx: 0.1, ry: 0.124, rz: 0.132, lat0: -0.06, lat1: 0.26, lon0: -1.1, lon1: 1.1, thick: 0.008, edge: 0.002, nu: 4, nv: 14 }), gap, h)
    .sym('head', cyl(0.026, 0.016, 20), graphite, [0.106, 0.088, 0.018], { rot: across })
    .sym('head', cyl(0.015, 0.022, 6), joint, [0.107, 0.088, 0.018], { rot: across })
    .sym('head', rbox(0.014, 0.05, 0.016, 0.004), graphite, [0.094, 0.032, -0.01], { rot: [0.35, 0, -0.4] });
  const eye: V3[] = Array.from({ length: 9 }, (_, i) => {
    const a = -0.78 + (1.56 * i) / 8;
    return [0.103 * Math.sin(a), 0.1 + 0.004 * Math.abs(a), 0.01 - 0.1345 * Math.cos(a)];
  });
  f.glow('head', tube(eye, 0.0036, 6), glow);
  f.sym('head', tube([[0.04, 0.02, 0.1], [0.05, -0.03, 0.1], [0.04, -0.08, 0.09]], 0.0075, 8), hose);
  f.decal('head', TILE.zeroMark, 0.024, 0.024, [-0.099, 0.15, 0.05], { rot: [0, HALF_PI + 0.2, -0.3] });
  for (let i = 0; i < 4; i++) f.add('neck', cyl(0.05 - i * 0.002, 0.013, 18), i % 2 ? black2 : graphite, [0, -0.01 + i * 0.032, 0.004]).add('neck', rbox(0.026, 0.02, 0.026, 0.006, 1), joint, [0, -0.006 + i * 0.032, 0.05]);
  f.sym('neck', cyl(0.005, 0.12, 8), chrome, [0.044, 0.04, -0.026], { rot: [-0.12, 0, -0.1] })
    .sym('neck', tube([[0.05, -0.04, -0.01], [0.062, 0.03, -0.004], [0.05, 0.1, 0.01]], 0.0075, 8), hose);

  // --- Arms: layered caps, arm shells, hubs and pistons at the elbow.
  const U = [[-0.3, 0.0484, 0.0506], [-0.2, 0.0616, 0.0638], [-0.1, 0.0671, 0.0693], [0, 0.0682, 0.0704]];
  f.pair('upperArmL', dome({ rx: 0.096, ry: 0.086, rz: 0.106, lat0: -0.35, lat1: 1.42, lon0: OUT - 1.45, lon1: OUT + 1.45, thick: 0.016, ...smooth, nu: 8, nv: 13 }), black, [-0.01, -0.006, 0])
    .pair('upperArmL', dome({ rx: 0.1, ry: 0.09, rz: 0.11, lat0: 0.3, lat1: 1.25, lon0: OUT - 0.85, lon1: OUT + 0.85, thick: 0.009, ...hard, nu: 4, nv: 6 }), black2, [-0.01, -0.005, 0])
    .pair('upperArmL', wrap({ rings: [[-0.13, 0.068, 0.072], [-0.05, 0.084, 0.09]], a0: OUT - 1.35, a1: OUT + 1.35, thick: 0.012, ...smooth }), black2)
    .pair('upperArmL', cut(U, OUT - 1.35, OUT + 1.2, lerp(-0.25, -0.272), lerp(-0.148, -0.16), { thick: 0.012, lift: 0.003 }), black)
    .pair('upperArmL', cyl(0.0065, 0.14, 8), chrome, [0.012, -0.24, 0.05], { rot: [0.08, 0, 0] })
    .pair('upperArmL', cyl(0.011, 0.07, 10), graphite, [0.012, -0.19, 0.054], { rot: [0.08, 0, 0] })
    .pair('foreArmL', cyl(0.034, 0.086, 20), graphite, [0, 0, 0], { rot: across })
    .pair('foreArmL', cyl(0.022, 0.096, 6), joint, [0, 0, 0], { rot: across })
    .pair('foreArmL', dome({ rx: 0.046, ry: 0.052, rz: 0.054, lat0: -0.6, lat1: 0.9, lon0: PI - 1.0, lon1: PI + 1.0, thick: 0.012, ...hard, nu: 4, nv: 6 }), black2, [0, 0.002, 0.004]);
  seam(f, 'upperArmL', U, [OUT + 0.7, -0.17], [OUT + 0.7, -0.25], glow, 'glowPair', 0.005);
  const F = [[-0.25, 0.0421, 0.0389], [-0.14, 0.054, 0.0508], [-0.03, 0.0583, 0.0551]];
  f.add('foreArmL', cut(F, OUT - 1.4, OUT + 1.3, lerp(-0.165, -0.14), lerp(-0.045, -0.05), { thick: 0.013, lift: 0.003 }), black)
    .add('foreArmL', cut(F, OUT - 1.4, OUT + 1.3, flat(-0.245), lerp(-0.173, -0.148), { thick: 0.012, lift: 0.002 }), black2)
    .add('foreArmL', slab([[-0.075, 0], [-0.055, -0.02], [0.05, -0.016], [0.07, 0]], 0.01, 0.003), graphite, [-0.054, -0.145, 0], { rot: [0, 0, -HALF_PI] })
    .add('foreArmL', cyl(0.041, 0.014, 18), graphite, [0, -0.25, 0]);
  seam(f, 'foreArmL', F, [OUT + 0.9, -0.06], [OUT + 0.9, -0.15], glow, 'glow', 0.004);
  // Weapon housing: shells over a graphite block, a fin bank with light between the fins, the cell.
  const G = [[-0.26, 0.081, 0.073], [-0.02, 0.083, 0.075]];
  f.add('foreArmR', rbox(0.14, 0.25, 0.13, 0.02, 3), black2, [0, -0.14, -0.005])
    .add('foreArmR', cut(G, HALF_PI - 1.0, HALF_PI + 1.0, lerp(-0.25, -0.23), flat(-0.04), { thick: 0.012 }), black, [0, 0, -0.004])
    .add('foreArmR', cut(G, HALF_PI - 0.5, HALF_PI + 0.5, lerp(-0.2, -0.19), flat(-0.08), { thick: 0.008, lift: 0.005, ...hard, nu: 3, nv: 5 }), black2, [0, 0, -0.004])
    .add('foreArmR', rbox(0.012, 0.16, 0.1, 0.004, 2), black, [-0.071, -0.135, -0.004])
    .add('foreArmR', slab([[-0.058, -0.1], [0.04, -0.1], [0.058, -0.075], [0.058, 0.03], [0.03, 0.06], [-0.058, 0.06]], 0.014, 0.005), black, [0, -0.125, -0.071])
    .add('foreArmR', slab([[-0.04, -0.03], [0.04, -0.06], [0.04, 0.01], [-0.04, 0.04]], 0.01, 0.003), black2, [0, -0.105, -0.079])
    .add('foreArmR', rbox(0.07, 0.008, 0.01, 0.002), gap, [0.002, -0.19, -0.076], { rot: [0, 0, -0.36] })
    .glow('foreArmR', rbox(0.06, 0.003, 0.003, 0.001), glow, [0.002, -0.19, -0.0805], { rot: [0, 0, -0.36] })
    .add('foreArmR', rbox(0.15, 0.018, 0.14, 0.005), joint, [0, -0.262, 0])
    .add('foreArmR', rbox(0.146, 0.012, 0.136, 0.004), black2, [0, -0.022, -0.005])
    .sym('foreArmR', cyl(0.01, 0.15, 12), rod, [0.045, -0.19, 0.07])
    .sym('foreArmR', cyl(0.015, 0.05, 12), black2, [0.045, -0.13, 0.07])
    .add('foreArmR', tube([[-0.05, -0.03, 0.05], [-0.062, 0.03, 0.06], [-0.04, 0.08, 0.05], [-0.025, 0.11, 0.04]], 0.008, 8), hose);
  for (let i = 0; i < 6; i++) f.add('foreArmR', rbox(0.008, 0.006, 0.084, 0.0015), graphite, [-0.079, -0.085 - i * 0.02, -0.004]);
  for (let i = 0; i < 5; i++) f.glow('foreArmR', rbox(0.002, 0.003, 0.05, 0.0008), glow, [-0.0772, -0.095 - i * 0.02, -0.004]);

  // --- Legs: thigh shells split on the slant, knee hubs under a cut cap, pistons, shin blades.
  const T = [[-0.4, 0.0648, 0.068], [-0.3, 0.0788, 0.0832], [-0.18, 0.094, 0.0994], [-0.06, 0.1015, 0.1069], [0.02, 0.0972, 0.1015]];
  f.pair('thighL', cut(T, -1.85, 0.6, lerp(-0.225, -0.135), lerp(-0.015, -0.045), { thick: 0.015, lift: 0.003 }), black)
    .pair('thighL', cut(T, -1.7, 0.5, (t) => -0.36 + 0.03 * Math.abs(t * 2 - 1), lerp(-0.234, -0.144), { thick: 0.013 }), black2)
    .pair('thighL', cut(T, -1.35, -0.45, lerp(-0.175, -0.14), lerp(-0.05, -0.06), { thick: 0.008, lift: 0.008, ...hard, nu: 4, nv: 6 }), black2)
    .pair('thighL', cut(T, -0.22, 0.14, flat(-0.32), flat(-0.24), { thick: 0.008, lift: 0.005, ...hard, nu: 3, nv: 3 }), graphite)
    .pair('thighL', cyl(0.009, 0.3, 10), chrome, [-0.004, -0.22, 0.092], { rot: [0.06, 0, 0] })
    .pair('thighL', cyl(0.016, 0.14, 12), graphite, [-0.004, -0.12, 0.099], { rot: [0.06, 0, 0] })
    .pair('thighL', sphere(0.018, 12, 8), joint, [-0.004, -0.045, 0.1]);
  seam(f, 'thighL', T, [-1.65, -0.222], [0.3, -0.15], glow, 'glowPair', -0.003, 0.0016);
  bolts(f, 'thighL', T, [[-1.7, -0.04], [-1.7, -0.18], [0.46, -0.06]], joint, 0.003, 0.004, 'pair');
  const S = [[-0.38, 0.0432, 0.0497, 0], [-0.3, 0.0497, 0.0562, -0.002], [-0.18, 0.0594, 0.0724, -0.004], [-0.07, 0.0583, 0.0659, -0.005]];
  f.pair('shinL', cyl(0.034, 0.118, 20), graphite, [0, 0, 0], { rot: across })
    .pair('shinL', cyl(0.024, 0.128, 6), joint, [0, 0, 0], { rot: across })
    .pair('shinL', dome({ rx: 0.062, ry: 0.078, rz: 0.076, lat0: -0.75, lat1: 0.95, lon0: -1.05, lon1: 1.05, thick: 0.018, ...hard, nu: 6, nv: 8 }), black2, [0, 0, -0.012])
    .pair('shinL', slab([[-0.032, 0.01], [-0.012, -0.052], [0.012, -0.052], [0.032, 0.01], [0.024, 0.042], [-0.024, 0.042]], 0.024, 0.004), black, [0, 0.002, -0.08], { rot: [-0.06, 0, 0] })
    .pair('shinL', cut(S, -1.4, 1.4, (t) => -0.36 + 0.05 * Math.abs(t * 2 - 1), (t) => -0.062 - 0.016 * Math.abs(t * 2 - 1), { thick: 0.014, lift: 0.003, ridge: 0.006 }), black)
    .pair('shinL', cut(S, -0.42, 0.42, (t) => -0.32 + 0.05 * Math.abs(t * 2 - 1), (t) => -0.11 - 0.03 * Math.abs(t * 2 - 1), { thick: 0.008, lift: 0.009, ridge: 0.008, ...hard, nu: 5, nv: 6 }), black2)
    .pair('shinL', cyl(0.008, 0.19, 10), rod, [0, -0.17, 0.07], { rot: [0.1, 0, 0] })
    .pair('shinL', rbox(0.022, 0.026, 0.05, 0.007, 2), graphite, [0, -0.262, 0.05])
    .pair('shinL', cyl(0.015, 0.12, 12), graphite, [0, -0.12, 0.075], { rot: [0.1, 0, 0] });
  seam(f, 'shinL', S, [-1.2, -0.12], [-1.2, -0.26], glow, 'glowPair', 0.004);
  seam(f, 'shinL', S, [1.2, -0.12], [1.2, -0.26], glow, 'glowPair', 0.004);

  // --- Thrusters: two finned cans low on the back, either side of the spine, braced to it.
  f.sym('chest', thrusterBody(0.032, 0.16), black2, [0.074, 0.1, 0.168])
    .sym('chest', cyl(0.013, 0.03, 12), joint, [0.074, 0.009, 0.168])
    .sym('chest', cyl(0.034, 0.02, 18), graphite, [0.074, 0.15, 0.168])
    .sym('chest', sphere(0.028, 14, 8), black, [0.074, 0.178, 0.168], { scale: [1, 0.7, 1] })
    .sym('chest', rbox(0.06, 0.02, 0.03, 0.005), graphite, [0.04, 0.12, 0.145])
    .sym('chest', rbox(0.06, 0.02, 0.03, 0.005), graphite, [0.04, 0.05, 0.145])
    .sym('chest', tube([[0.074, 0.19, 0.165], [0.085, 0.24, 0.14], [0.07, 0.28, 0.1]], 0.008, 8), hose);
  // The nozzles, on ball joints: a bare bell with fins, a glowing throat.
  const nz = new SuitForge<'n'>(0.02);
  nz.add('n', sphere(0.021, 14, 8), joint)
    .add('n', nozzleBell(0.032, 0.035), black2)
    .glow('n', cyl(0.02, 0.004, 18), glow, [0, -0.028, 0]);
  for (let i = 0; i < 4; i++) nz.add('n', rbox(0.003, 0.02, 0.012, 0.001), graphite, [0.036 * Math.sin(i * HALF_PI + 0.78), -0.026, 0.036 * Math.cos(i * HALF_PI + 0.78)], { rot: [0, i * HALF_PI + 0.78, 0] });
  const nozzle = nz.build().n!;
  // The coolant cell on the weapon housing: graphite between steel caps, lit along its back.
  const cl = new SuitForge<'c'>(0.02);
  cl.add('c', rbox(0.03, 0.066, 0.014, 0.004), graphite)
    .add('c', rbox(0.032, 0.006, 0.016, 0.002), joint, [0, 0.033, 0])
    .add('c', rbox(0.032, 0.006, 0.016, 0.002), joint, [0, -0.033, 0])
    .glow('c', rbox(0.004, 0.05, 0.002, 0.0008), glow, [0, 0, -0.0075]);
  const cell = cl.build().c!;
  for (let i = 0; i < 6; i++) f.sym('chest', cyl(0.0355, 0.004, 18), graphite, [0.074, 0.06 + i * 0.012, 0.168]);

  // A shoulder block for the launcher's bracket: Z.E.R.O has no jump kit to bolt it to.
  f.add('chest', rbox(0.075, 0.13, 0.05, 0.012, 2), graphite, [0.118, 0.14, 0.158], { rot: [0, -0.3, 0] })
    .add('chest', rbox(0.05, 0.05, 0.012, 0.004), darkSteel, [0.112, 0.14, 0.186], { rot: [0, -0.3, 0] });
  const mount = launcher(f, { body: black, panel: black2, dark: graphite, mount: surf('#1b1c1f', 0.72, 0.1, 0.4, KIND.paint), steel: joint, chrome, hose, glow, zero: true });
  const bones = f.build();

  return {
    bones,
    mount,
    nozzle,
    cell,
    cellAt: [0, -0.105, -0.091],
    pivots: [[0.074, -0.006, 0.168], [-0.074, -0.006, 0.168]],
    flameAt: [0, -0.044, 0],
    flameSize: 0.75,
    flame: '#ff8a7a',
    glow,
    grime: 0.2,
    glowBoost: 3.0,
    emissive: '#200406',
    emissiveIntensity: 0.06,
    triangles: f.triangles + mount.triangles + nz.triangles * 2 + cl.triangles,
  };
}
