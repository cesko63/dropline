import { SuitForge, bellows, cyl, dome, lathe, limb, rbox, slab, sphere, tube, wrap } from './forge';
import { TILE } from './decals';
import { COMMON, HALF_PI, boot, glove, humanBody, nozzleBell, thrusterBody, type SuitBuild, type V3 } from './parts';
import { KIND, surf } from './surface';
import { launcher } from './launcher';
import { OUT, across, along, bolts, cut, flat, hard, lerp, on, pouch, seam, smooth } from './plates';

/**
 * The Corps suit, "Vanguard": a sealed grey hardsuit, broken into plates that fit together with real gaps, seams
 * and fasteners, over ripstop, webbing and rubber. Two greys, so the armour
 * reads as assembled kit instead of one casting. The launcher rides a lift arm
 * bolted to the jump kit (launcher.ts).
 */

const PI = Math.PI;

export function vanguardCorps(): SuitBuild {
  const shell = surf('#747d85', 0.46, 0.28, 0.6, KIND.paint);
  const shell2 = surf('#5d666e', 0.5, 0.28, 0.6, KIND.paint);
  const dark = surf('#262a2f', 0.48, 0.35, 0.5, KIND.paint);
  const under = surf('#1b1d21', 0.82, 0, 0.35, KIND.fabric);
  const under2 = surf('#2a2e33', 0.85, 0, 0.4, KIND.fabric);
  const webbing = surf('#30343a', 0.9, 0, 0.5, KIND.fabric);
  const strap = surf('#22252a', 0.88, 0, 0.4, KIND.fabric);
  const carbon = surf('#1b1d20', 0.34, 0.3, 0.2, KIND.carbon);
  const visor = surf('#10354a', 0.05, 0, 0, KIND.glass);
  const coolant = surf('#1c6f9c', 0.05, 0, 0, KIND.glass);
  const { rubber, darkSteel, steel, chrome, copper } = COMMON;
  const glow = '#5fe0ff';
  const f = new SuitForge(0.05);

  humanBody(f, { suit: under, suit2: under2 }, 0, 0.1);
  glove(f, { palm: under2, armour: shell2, finger: under });
  boot(f, { leather: dark, sole: rubber, strap: webbing, armour: shell2, low: true });
  // Boots: a split toe cap, an instep plate, ankle hubs.
  f.pair('footL', rbox(0.104, 0.048, 0.08, 0.02, 3), shell, [0, -0.02, -0.14])
    .pair('footL', rbox(0.094, 0.018, 0.045, 0.007, 2), shell2, [0, 0.002, -0.095], { rot: [0.35, 0, 0] })
    .pair('footL', rbox(0.088, 0.018, 0.045, 0.007, 2), shell, [0, 0.022, -0.06], { rot: [0.5, 0, 0] })
    .pair('footL', cyl(0.026, 0.01, 18), dark, [-0.054, 0.004, 0.002], { rot: across })
    .pair('footL', cyl(0.014, 0.014, 6), darkSteel, [-0.056, 0.004, 0.002], { rot: across })
    .pair('footL', cyl(0.024, 0.01, 18), dark, [0.054, 0.004, 0.002], { rot: across });

  // --- Torso. Pec plates with a slanted lower edge and a raised inlay, rib plates
  // under them, a keel between; a gap of undersuit at the flanks.
  const C = [[-0.02, 0.166, 0.138], [0.1, 0.19, 0.155], [0.2, 0.194, 0.157], [0.29, 0.146, 0.128]];
  f.sym('chest', cut(C, 0.06, 1.22, (t) => 0.108 + 0.05 * t * t, lerp(0.288, 0.243), { thick: 0.022, lift: 0.004 }), shell)
    .sym('chest', cut(C, 0.36, 1.02, lerp(0.152, 0.182), lerp(0.262, 0.232), { thick: 0.01, lift: 0.009, ...hard, nu: 4, nv: 7 }), shell2)
    .sym('chest', cut(C, 0.06, 1.1, lerp(-0.006, 0.014), (t) => 0.1 + 0.048 * t * t, { thick: 0.016, lift: -0.004 }), dark)
    .sym('chest', cut(C, 1.3, 1.95, lerp(0.02, 0.05), lerp(0.18, 0.17), { thick: 0.014, lift: -0.006, nv: 7 }), shell2)
    .add('chest', cut(C, PI - 1.15, PI + 1.15, flat(0.0), (t) => 0.285 - 0.05 * Math.abs(t * 2 - 1), { thick: 0.02, lift: -0.006, nv: 16 }), dark)
    // The keel between the pecs, with a light set into it.
    .add('chest', slab([[-0.014, -0.085], [0.014, -0.085], [0.012, 0.075], [0.02, 0.09], [-0.02, 0.09], [-0.012, 0.075]], 0.016, 0.004), dark, [0, 0.185, -0.157], { rot: [-0.04, 0, 0] })
    .glow('chest', rbox(0.0035, 0.06, 0.003, 0.001), glow, [0, 0.2, -0.1665], { rot: [-0.04, 0, 0] })
    .add('chest', cyl(0.009, 0.006, 6), steel, [0, 0.255, -0.162], { rot: along })
    .add('chest', cyl(0.009, 0.006, 6), steel, [0, 0.125, -0.166], { rot: along });
  seam(f, 'chest', C, [0.12, 0.104], [1.05, 0.146], glow, 'glowSym', -0.002);
  bolts(f, 'chest', C, [[0.14, 0.27], [0.16, 0.128], [1.12, 0.17], [1.1, 0.225]], darkSteel, 0.004);
  for (let i = 0; i < 4; i++) {
    const p = on(C, 1.62, 0.07 + i * 0.022, -0.005);
    f.sym('chest', rbox(0.05, 0.007, 0.01, 0.002), rubber, p.at, { rot: p.rot });
  }
  // Collar: a rubber neck seal in a two-piece gorget, yokes over the shoulders.
  f.add('chest', wrap({ rings: [[0.262, 0.126, 0.108], [0.335, 0.104, 0.094]], a0: 0.35, a1: 2 * PI - 0.35, thick: 0.015, ...smooth, nv: 26 }), dark)
    .add('chest', wrap({ rings: [[0.27, 0.13, 0.114], [0.318, 0.113, 0.104]], a0: -0.3, a1: 0.3, thick: 0.014, ...smooth, nv: 6 }), shell2)
    .sym('chest', wrap({ rings: [[0.212, 0.186, 0.134], [0.27, 0.158, 0.126], [0.316, 0.126, 0.108]], a0: 0.95, a1: 2.2, thick: 0.018, ...smooth, nv: 9 }), shell)
    .sym('chest', rbox(0.03, 0.02, 0.016, 0.004), darkSteel, [0.135, 0.268, -0.062], { rot: [0.5, -1.0, 0] });
  f.add('neck', bellows(0.07, 0.1, 5, 0.1, 22), rubber, [0, 0.045, 0.004]);
  f.decal('chest', TILE.uefc, 0.085, 0.021, [-0.0975, 0.213, -0.1515], { rot: [0, 0.58, 0] });
  f.decal('chest', TILE.bloodType, 0.042, 0.021, [0.052, 0.126, -0.1645], { rot: [0, -0.28, 0] });

  // The rig: a webbing band, two magazine pouches, a radio on the left, a light on the right.
  f.add('chest', cut(C, -1.2, 1.2, flat(0.026), flat(0.052), { thick: 0.005, lift: 0.003, edge: 0.0015, nu: 2, nv: 22 }), strap);
  pouch(f, 'chest', C, 0.3, 0.038, [0.054, 0.084, 0.03], webbing, strap, darkSteel);
  const radio = on(C, -0.82, 0.05, 0.014);
  f.add('chest', rbox(0.044, 0.1, 0.03, 0.006, 2), dark, radio.at, { rot: radio.rot })
    .add('chest', rbox(0.032, 0.03, 0.006, 0.002), rubber, on(C, -0.82, 0.07, 0.03).at, { rot: radio.rot })
    .add('chest', cyl(0.0035, 0.15, 6, 0.002), rubber, [radio.at[0] - 0.012, 0.165, radio.at[2]], { rot: [0.05, 0, 0.1] })
    .add('chest', cyl(0.013, 0.07, 14), dark, on(C, 0.84, 0.066, 0.016).at)
    .add('chest', cyl(0.017, 0.018, 14), darkSteel, on(C, 0.84, 0.106, 0.016).at)
    .add('chest', tube([on(C, -0.82, 0.1, 0.02).at, on(C, -0.6, 0.16, 0.02).at, on(C, -0.5, 0.24, 0.016).at, [-0.07, 0.3, -0.1]], 0.0035, 6), rubber);

  // Belly: four lames with a centre crease, cinch straps at the sides.
  const B = [[-0.05, 0.146, 0.114], [0.06, 0.147, 0.113], [0.14, 0.151, 0.117], [0.22, 0.162, 0.125]];
  for (let i = 0; i < 4; i++) {
    const y = i * 0.05;
    f.add('spine', cut(B, -0.78 - i * 0.03, 0.78 + i * 0.03, (t) => y - 0.004 + 0.02 * Math.abs(t * 2 - 1), (t) => y + 0.04 + 0.02 * Math.abs(t * 2 - 1), { thick: 0.012, lift: 0.006 - i * 0.001, ridge: 0.006, ...hard, nu: 3, nv: 12 }), i % 2 ? dark : shell2);
  }
  for (const y of [0.045, 0.125]) {
    f.sym('spine', cut(B, 0.86, 2.2, flat(y - 0.009), flat(y + 0.009), { thick: 0.005, lift: 0.005, edge: 0.0015, nu: 2 }), strap)
      .sym('spine', rbox(0.026, 0.026, 0.008, 0.003), darkSteel, on(B, 1.15, y, 0.009).at, { rot: [0, -1.15, 0] });
  }
  for (let i = 0; i < 3; i++) f.add('spine', cut(B, PI - 0.6, PI + 0.6, flat(i * 0.06), flat(0.05 + i * 0.06), { thick: 0.014, lift: 0.006, ridge: 0.008, ...hard, nu: 2, nv: 8 }), dark);

  // Belt: a buckle, pouches of different sizes, a knife on the left, hip plates and a cod plate.
  const H = [[-0.2, 0.18, 0.126], [-0.1, 0.172, 0.12], [0.0, 0.166, 0.116], [0.1, 0.16, 0.112]];
  f.add('hips', cut(H, -3.05, 3.05, flat(0.022), flat(0.07), { thick: 0.01, lift: 0.006, edge: 0.003, nu: 2, nv: 34 }), strap)
    .add('hips', rbox(0.06, 0.044, 0.014, 0.005, 2), shell2, [0, 0.046, -0.128])
    .add('hips', rbox(0.034, 0.02, 0.006, 0.002), darkSteel, [0, 0.046, -0.1365])
    .sym('hips', rbox(0.012, 0.052, 0.012, 0.003), darkSteel, on(H, 0.36, 0.046, 0.012).at, { rot: [0, -0.36, 0] });
  pouch(f, 'hips', H, 0.66, 0.026, [0.05, 0.07, 0.03], webbing, strap, darkSteel);
  pouch(f, 'hips', H, 1.06, 0.034, [0.042, 0.052, 0.034], under2, strap, darkSteel);
  pouch(f, 'hips', H, -2.4, 0.02, [0.085, 0.08, 0.036], webbing, strap, darkSteel, 'add');
  pouch(f, 'hips', H, 2.4, 0.03, [0.05, 0.06, 0.036], under2, strap, darkSteel, 'add');
  const knife = on(H, -1.75, -0.02, 0.02).at;
  f.add('hips', rbox(0.024, 0.13, 0.026, 0.006, 2), dark, knife, { rot: [0.1, 0, 0] })
    .add('hips', rbox(0.02, 0.07, 0.022, 0.007, 2), rubber, [knife[0], 0.085, knife[2] + 0.01], { rot: [0.1, 0, 0] })
    .add('hips', cut(H, -0.5, 0.5, (t) => -0.115 + 0.06 * Math.abs(t * 2 - 1), flat(0.014), { thick: 0.014, lift: -0.002, ridge: 0.008, ...hard, nu: 4, nv: 8 }), dark)
    .add('hips', cut(H, -0.3, 0.3, (t) => -0.075 + 0.03 * Math.abs(t * 2 - 1), flat(-0.004), { thick: 0.008, lift: 0.005, ridge: 0.006, ...hard, nu: 3, nv: 6 }), shell2)
    .sym('hips', cut(H, 1.18, 1.98, (t) => -0.135 - 0.05 * t * (2 - t), flat(0.012), { thick: 0.014, lift: 0.012, nv: 8 }), shell)
    .sym('hips', cut(H, 1.3, 1.86, lerp(-0.11, -0.14), flat(-0.03), { thick: 0.007, lift: 0.0165, ...hard, nu: 3, nv: 5 }), shell2)
    .add('hips', cut(H, PI - 0.85, PI + 0.85, (t) => -0.1 + 0.04 * Math.abs(t * 2 - 1), flat(0.014), { thick: 0.014, lift: 0.002 }), dark);
  bolts(f, 'hips', H, [[1.26, -0.008], [1.88, -0.008]], darkSteel, 0.012);

  // --- Jump kit: a sealed core, two turbine cans with gimballed nozzles, finned intakes,
  // a carry handle, hoses to the collar, jet warnings.
  const pz = 0.158;
  f.add('chest', rbox(0.2, 0.3, 0.06, 0.02, 3), dark, [0, 0.13, pz + 0.025])
    .add('chest', rbox(0.11, 0.2, 0.05, 0.016, 3), shell, [0, 0.175, pz + 0.056])
    .add('chest', rbox(0.11, 0.07, 0.05, 0.014, 3), shell2, [0, 0.03, pz + 0.054])
    .add('chest', rbox(0.07, 0.03, 0.02, 0.005), rubber, [0, 0.092, pz + 0.07])
    .glow('chest', rbox(0.05, 0.005, 0.004, 0.0015), glow, [0, 0.092, pz + 0.0815])
    .add('chest', tube([[-0.04, 0.285, pz + 0.04], [-0.035, 0.315, pz + 0.05], [0.035, 0.315, pz + 0.05], [0.04, 0.285, pz + 0.04]], 0.008, 8), rubber);
  for (let i = 0; i < 4; i++) f.add('chest', rbox(0.06, 0.005, 0.008, 0.0015), rubber, [0, 0.145 + i * 0.018, pz + 0.081]);
  f.sym('chest', thrusterBody(0.043, 0.2), shell2, [0.098, 0.11, pz + 0.05])
    // The throat down to the ball joint, so the bell can swing well back clear of the can.
    .sym('chest', cyl(0.017, 0.03, 14), darkSteel, [0.098, -0.001, pz + 0.05])
    .sym('chest', cyl(0.0455, 0.016, 20), dark, [0.098, 0.17, pz + 0.05])
    .sym('chest', cyl(0.0455, 0.012, 20), darkSteel, [0.098, 0.045, pz + 0.05])
    .sym('chest', cyl(0.047, 0.05, 20), dark, [0.098, 0.232, pz + 0.05])
    .sym('chest', sphere(0.036, 18, 10), darkSteel, [0.098, 0.252, pz + 0.05], { scale: [1, 0.6, 1] })

    .sym('chest', tube([[0.06, 0.25, pz + 0.06], [0.1, 0.31, pz + 0.02], [0.12, 0.315, 0.06], [0.105, 0.3, -0.01]], 0.011, 10), rubber)
    .sym('chest', rbox(0.02, 0.06, 0.06, 0.006, 2), dark, [0.148, 0.1, pz + 0.04]);
  // The nozzles, on ball joints under the cans: the bell, a copper liner.
  const nz = new SuitForge<'n'>(0.02);
  nz.add('n', sphere(0.028, 16, 10), darkSteel)
    .add('n', nozzleBell(0.043, 0.045), shell2)
    .add('n', lathe([[0.026, 0.0], [0.037, -0.03], [0.041, -0.03], [0.03, 0.0]], 22), copper, [0, -0.04, 0])
    .glow('n', cyl(0.024, 0.004, 20), glow, [0, -0.044, 0]);
  const nozzle = nz.build().n!;
  // The coolant cell in the weapon housing: glass between steel caps.
  const cl = new SuitForge<'c'>(0.02);
  cl.add('c', rbox(0.034, 0.07, 0.016, 0.005), coolant)
    .add('c', rbox(0.036, 0.008, 0.019, 0.003), darkSteel, [0, 0.034, 0])
    .add('c', rbox(0.036, 0.008, 0.019, 0.003), darkSteel, [0, -0.034, 0]);
  const cell = cl.build().c!;
  for (let i = 0; i < 7; i++) {
    const a = i * 0.4 - 1.2;
    f.sym('chest', rbox(0.004, 0.034, 0.018, 0.001), darkSteel, [0.098 + 0.044 * Math.sin(a), 0.232, pz + 0.05 + 0.044 * Math.cos(a)], { rot: [0, a, 0] });
  }
  f.decal('chest', TILE.corpsMark, 0.056, 0.056, [0, 0.238, pz + 0.0825], { rot: [0, PI, 0] });
  f.decal('chest', TILE.jetWarn, 0.092, 0.023, [0, 0.032, pz + 0.0805], { rot: [0, PI, 0] });

  // --- Helmet: crown shells either side of a ridge, a framed smoked visor under a
  // brow, a jaw with filter cans, ear modules, a rail and lamp, nape lames.
  const h: V3 = [0, 0.08, 0.012];
  f.add('head', limb([[-0.035, 0.074, 0.078], [0.04, 0.1, 0.112], [0.16, 0.06, 0.08]], { sides: 20 }), rubber, [0, 0, 0.01])
    .add('head', sphere(1, 26, 16), rubber, h, { scale: [0.12, 0.124, 0.14] })
    .sym('head', dome({ rx: 0.13, ry: 0.134, rz: 0.152, lat0: 0.36, lat1: 1.42, lon0: 0.12, lon1: 1.75, thick: 0.013, ...smooth, nu: 7, nv: 10 }), shell, h)
    .sym('head', dome({ rx: 0.13, ry: 0.134, rz: 0.152, lat0: -0.12, lat1: 1.42, lon0: 1.79, lon1: PI - 0.12, thick: 0.013, ...smooth, nu: 8, nv: 8 }), shell, h)
    .add('head', dome({ rx: 0.129, ry: 0.139, rz: 0.156, lat0: 0.5, lat1: 1.5, lon0: -0.1, lon1: 0.1, thick: 0.02, ...hard, nu: 7, nv: 2 }), shell2, h)
    .add('head', dome({ rx: 0.129, ry: 0.139, rz: 0.156, lat0: -0.1, lat1: 1.5, lon0: PI - 0.1, lon1: PI + 0.1, thick: 0.02, ...hard, nu: 9, nv: 2 }), shell2, h)
    // Brow, visor and its frame.
    .add('head', dome({ rx: 0.139, ry: 0.134, rz: 0.168, lat0: 0.34, lat1: 0.56, lon0: -1.15, lon1: 1.15, thick: 0.018, ...hard, nu: 3, nv: 14 }), shell2, h)
    .add('head', dome({ rx: 0.1235, ry: 0.126, rz: 0.148, lat0: -0.26, lat1: 0.36, lon0: -1.2, lon1: 1.2, thick: 0.008, edge: 0.003, nv: 20 }), visor, [0, 0.08, 0.006])
    .add('head', dome({ rx: 0.128, ry: 0.13, rz: 0.153, lat0: 0.3, lat1: 0.37, lon0: -1.22, lon1: 1.22, thick: 0.01, edge: 0.003, edgeSegs: 1, nu: 2, nv: 18 }), rubber, [0, 0.08, 0.006])
    .add('head', dome({ rx: 0.128, ry: 0.13, rz: 0.153, lat0: -0.32, lat1: -0.24, lon0: -1.22, lon1: 1.22, thick: 0.01, edge: 0.003, edgeSegs: 1, nu: 2, nv: 18 }), rubber, [0, 0.08, 0.006])
    // Jaw: a centre piece with a grille, cheeks, filter cans.
    .add('head', dome({ rx: 0.124, ry: 0.128, rz: 0.152, lat0: -1.05, lat1: -0.33, lon0: -0.36, lon1: 0.36, thick: 0.018, ...hard, nu: 4, nv: 6 }), dark, [0, 0.08, 0.004])
    .sym('head', dome({ rx: 0.13, ry: 0.13, rz: 0.15, lat0: -1.0, lat1: -0.3, lon0: 0.4, lon1: 1.02, thick: 0.018, ...hard, nu: 4, nv: 5 }), shell2, [0, 0.08, 0.006])
    .sym('head', dome({ rx: 0.135, ry: 0.133, rz: 0.154, lat0: -0.82, lat1: 0.28, lon0: 1.06, lon1: 1.62, thick: 0.016, ...hard, nu: 6, nv: 5 }), shell, [0, 0.08, 0.008])
    .sym('head', cyl(0.023, 0.03, 16), dark, [0.072, -0.012, -0.108], { rot: [HALF_PI - 0.25, 0, 0.5] })
    .sym('head', cyl(0.018, 0.036, 16), darkSteel, [0.073, -0.0125, -0.1095], { rot: [HALF_PI - 0.25, 0, 0.5] })
    .sym('head', cyl(0.028, 0.02, 18), dark, [0.134, 0.066, 0.028], { rot: across })
    .sym('head', cyl(0.019, 0.026, 18), shell2, [0.135, 0.066, 0.028], { rot: across })
    .sym('head', rbox(0.008, 0.026, 0.007, 0.002), rubber, [0.149, 0.066, 0.028])
    .add('head', rbox(0.013, 0.014, 0.1, 0.003), darkSteel, [0.117, 0.152, -0.002], { rot: [0, 0.06, -0.55] })
    .add('head', rbox(0.028, 0.028, 0.06, 0.007, 2), dark, [0.134, 0.146, -0.03], { rot: [0, 0.06, -0.4] })
    .glow('head', cyl(0.009, 0.004, 14), '#d8f4ff', [0.1365, 0.1455, -0.0615], { rot: along })
    .add('head', cyl(0.0035, 0.12, 6, 0.0018), rubber, [-0.134, 0.15, 0.06], { rot: [-0.18, 0, 0.05] })
    .add('head', cyl(0.007, 0.03, 8), darkSteel, [-0.133, 0.085, 0.07])
    .add('head', rbox(0.03, 0.026, 0.014, 0.004), darkSteel, [0, 0.187, -0.114], { rot: [-0.6, 0, 0] });
  for (let i = 0; i < 3; i++) f.add('head', dome({ rx: 0.122 - i * 0.006, ry: 0.13, rz: 0.146 - i * 0.004, lat0: -0.38 - i * 0.24, lat1: -0.16 - i * 0.24, lon0: PI - 1.2, lon1: PI + 1.2, thick: 0.012, ...hard, nu: 2, nv: 12 }), i % 2 ? dark : shell2, h);
  for (let i = 0; i < 4; i++) f.add('head', rbox(0.05 - i * 0.005, 0.004, 0.008, 0.001), rubber, [0, 0.022 - i * 0.011, -0.143 + i * 0.005], { rot: [-0.5, 0, 0] });
  f.decal('head', TILE.num12, 0.032, 0.032, [-0.1185, 0.165, 0.028], { rot: [0, HALF_PI, -0.62] });

  // --- Arms.
  const U = [[-0.3, 0.05, 0.052], [-0.2, 0.062, 0.064], [-0.1, 0.066, 0.068], [0, 0.07, 0.072]];
  f.pair('upperArmL', dome({ rx: 0.104, ry: 0.092, rz: 0.115, lat0: -0.35, lat1: 1.4, lon0: OUT - 1.5, lon1: OUT + 1.5, thick: 0.02, ...smooth, nu: 8, nv: 14 }), shell, [-0.012, -0.004, 0])
    .pair('upperArmL', dome({ rx: 0.108, ry: 0.096, rz: 0.119, lat0: 0.28, lat1: 1.3, lon0: OUT - 1.0, lon1: OUT + 1.0, thick: 0.01, ...hard, nu: 4, nv: 7 }), shell2, [-0.012, -0.003, 0])
    .pair('upperArmL', dome({ rx: 0.108, ry: 0.098, rz: 0.119, lat0: -0.42, lat1: -0.28, lon0: OUT - 1.45, lon1: OUT + 1.45, thick: 0.014, ...hard, nu: 2, nv: 14 }), dark, [-0.012, -0.004, 0])
    .pair('upperArmL', wrap({ rings: [[-0.14, 0.076, 0.08], [-0.05, 0.092, 0.098]], a0: OUT - 1.4, a1: OUT + 1.4, thick: 0.014, ...smooth }), shell2)
    .glowPair('upperArmL', rbox(0.0035, 0.004, 0.06, 0.001), glow, [-0.1195, 0.012, 0])
    .pair('upperArmL', cut(U, OUT - 1.5, OUT + 1.2, lerp(-0.25, -0.275), lerp(-0.155, -0.165), { thick: 0.013, lift: 0.004 }), shell)
    .pair('upperArmL', cut(U, -PI, PI, flat(-0.216), flat(-0.198), { thick: 0.005, lift: 0.007, edge: 0.0015, nu: 2, nv: 24 }), strap)
    .pair('upperArmL', rbox(0.01, 0.024, 0.026, 0.003), darkSteel, [-0.072, -0.207, -0.01]);
  f.pair('foreArmL', bellows(0.05, 0.075, 5, 0.12, 18), rubber, [0, 0.005, 0])
    .pair('foreArmL', dome({ rx: 0.056, ry: 0.06, rz: 0.06, lat0: -0.6, lat1: 0.95, lon0: PI - 1.25, lon1: PI + 1.25, thick: 0.014, ...hard, nu: 5, nv: 8 }), shell2, [0, 0.004, 0.004])
    .pair('foreArmL', cyl(0.016, 0.012, 6), darkSteel, [-0.052, 0.004, 0.004], { rot: across });
  bolts(f, 'upperArmL', [[-0.14, 0.076, 0.08], [-0.05, 0.092, 0.098]], [[OUT - 1.2, -0.11], [OUT + 1.2, -0.11]], darkSteel, 0.001, 0.004, 'pair');
  const F = [[-0.25, 0.044, 0.04], [-0.14, 0.056, 0.053], [-0.03, 0.06, 0.057]];
  f.add('foreArmL', cut(F, OUT - 1.5, OUT + 1.35, lerp(-0.16, -0.135), lerp(-0.035, -0.045), { thick: 0.014, lift: 0.004 }), shell)
    .add('foreArmL', cut(F, OUT - 1.55, OUT + 1.4, flat(-0.248), lerp(-0.167, -0.142), { thick: 0.013, lift: 0.003 }), shell2)
    .add('foreArmL', cut(F, OUT - 2.9, OUT - 1.6, flat(-0.24), flat(-0.05), { thick: 0.01, nv: 8 }), dark)
    .add('foreArmL', cut(F, -PI, PI, flat(-0.212), flat(-0.198), { thick: 0.005, lift: 0.006, edge: 0.0015, nu: 2, nv: 24 }), strap)
    .add('foreArmL', cyl(0.047, 0.014, 20), dark, [0, -0.252, 0])
    // The wrist computer: a hinged case with a lit screen.
    .add('foreArmL', rbox(0.018, 0.085, 0.062, 0.006, 2), dark, [0.062, -0.145, -0.012], { rot: [0, -0.2, 0.06] })
    .add('foreArmL', rbox(0.004, 0.05, 0.042, 0.0015), coolant, [0.0715, -0.138, -0.0135], { rot: [0, -0.2, 0.06] })
    .add('foreArmL', cyl(0.006, 0.06, 10), darkSteel, [0.062, -0.188, -0.012], { rot: along });
  for (let i = 0; i < 3; i++) f.add('foreArmL', rbox(0.004, 0.006, 0.01, 0.001), rubber, [0.0725, -0.176, -0.028 + i * 0.015], { rot: [0, -0.2, 0.06] });
  // Weapon housing: a hatch, a heat sink under a slotted cover, the coolant cell, guide rods.
  const G = [[-0.26, 0.083, 0.074], [-0.02, 0.085, 0.076]];
  f.add('foreArmR', rbox(0.146, 0.25, 0.136, 0.02, 3), dark, [0, -0.14, -0.005])
    .add('foreArmR', cut(G, HALF_PI - 1.0, HALF_PI + 1.0, lerp(-0.25, -0.235), flat(-0.035), { thick: 0.013 }), shell, [0, 0, -0.004])
    .add('foreArmR', cut(G, HALF_PI - 0.6, HALF_PI + 0.6, lerp(-0.215, -0.2), flat(-0.075), { thick: 0.008, lift: 0.005, ...hard, nu: 3, nv: 6 }), shell2, [0, 0, -0.004])
    .add('foreArmR', rbox(0.012, 0.15, 0.1, 0.005, 2), shell2, [-0.074, -0.13, -0.002])
    .add('foreArmR', rbox(0.07, 0.1, 0.012, 0.004), shell2, [-0.004, -0.08, -0.0745])
    .sym('foreArmR', rbox(0.008, 0.084, 0.02, 0.003), steel, [0.024, -0.08, -0.078])
    .add('foreArmR', rbox(0.156, 0.02, 0.146, 0.006), darkSteel, [0, -0.262, 0])
    .add('foreArmR', rbox(0.152, 0.012, 0.142, 0.005), darkSteel, [0, -0.022, -0.005])
    .sym('foreArmR', cyl(0.011, 0.15, 12), darkSteel, [0.045, -0.19, 0.073])
    .sym('foreArmR', cyl(0.016, 0.05, 12), dark, [0.045, -0.13, 0.073])
    .add('foreArmR', tube([[-0.06, -0.03, 0.05], [-0.07, 0.03, 0.06], [-0.045, 0.08, 0.05], [-0.03, 0.11, 0.045]], 0.008, 8), rubber);
  for (let i = 0; i < 5; i++) f.add('foreArmR', rbox(0.006, 0.014, 0.076, 0.001), rubber, [-0.0795, -0.082 - i * 0.024, -0.002]);
  for (let i = 0; i < 4; i++) f.glow('foreArmR', rbox(0.002, 0.003, 0.05, 0.0008), glow, [-0.0805, -0.094 - i * 0.024, -0.002]);
  for (const [y, z] of [[-0.06, -0.045], [-0.06, 0.04], [-0.2, -0.045], [-0.2, 0.04]]) f.add('foreArmR', cyl(0.005, 0.006, 6), darkSteel, [-0.08, y, z], { rot: across });
  f.decal('foreArmR', TILE.hazard, 0.06, 0.02, [0.0842, -0.228, -0.004], { rot: [0, -HALF_PI, 0] });
  f.decal('upperArmL', TILE.patch, 0.05, 0.05, [-0.0895, -0.095, 0], { rot: [0, HALF_PI, 0] })
    .decal('upperArmR', TILE.num12, 0.04, 0.04, [0.0895, -0.095, 0], { rot: [0, -HALF_PI, 0] });

  // --- Legs: a thigh guard split on the slant, a hamstring plate, straps; a layered
  // knee on a hinge; a ridged shin guard over a calf plate.
  const T = [[-0.4, 0.07, 0.073], [-0.3, 0.084, 0.088], [-0.18, 0.096, 0.101], [-0.06, 0.102, 0.107], [0.02, 0.098, 0.102]];
  f.pair('thighL', cut(T, -1.95, 0.72, lerp(-0.24, -0.155), lerp(-0.02, -0.045), { thick: 0.017, lift: 0.003 }), shell)
    .pair('thighL', cut(T, -1.85, 0.66, (t) => -0.36 + 0.015 * Math.abs(t * 2 - 1), lerp(-0.25, -0.165), { thick: 0.015 }), shell2)
    .pair('thighL', cut(T, -1.5, -0.55, lerp(-0.2, -0.165), lerp(-0.055, -0.063), { thick: 0.009, lift: 0.009, ...hard, nu: 4, nv: 6 }), shell2)
    .pair('thighL', cut(T, -0.28, 0.2, lerp(-0.172, -0.157), flat(-0.06), { thick: 0.008, lift: 0.008, ...hard, nu: 3, nv: 4 }), dark)
    .pair('thighL', cut(T, PI - 1.0, PI + 0.95, flat(-0.33), flat(-0.1), { thick: 0.013, lift: -0.004 }), dark)
    .pair('thighL', cut(T, PI - 0.65, PI + 0.6, flat(-0.29), lerp(-0.13, -0.15), { thick: 0.009, lift: 0.002, ridge: 0.006, ...hard, nu: 4, nv: 8 }), shell2)
    .pair('thighL', cut(T, -PI, PI, flat(-0.32), flat(-0.3), { thick: 0.005, lift: 0.005, edge: 0.0015, nu: 2, nv: 26 }), strap)
    .pair('thighL', rbox(0.008, 0.026, 0.03, 0.003), darkSteel, [-0.0915, -0.31, 0]);
  seam(f, 'thighL', T, [-1.75, -0.235], [-0.6, -0.199], glow, 'glowPair', -0.001);
  bolts(f, 'thighL', T, [[-1.8, -0.05], [-1.8, -0.2], [0.58, -0.06], [-1.6, -0.335], [0.4, -0.33]], darkSteel, 0.003, 0.0045, 'pair');
  // Right thigh: a holstered sidearm. Left: a drop pouch.
  f.add('thighR', rbox(0.026, 0.15, 0.07, 0.009, 2), strap, [0.118, -0.18, 0.006], { rot: [0.06, 0, 0] })
    .add('thighR', rbox(0.03, 0.1, 0.06, 0.008, 2), carbon, [0.126, -0.19, 0.006], { rot: [0.06, 0, 0] })
    .add('thighR', rbox(0.024, 0.04, 0.062, 0.006, 2), darkSteel, [0.126, -0.116, 0.004], { rot: [0.06, 0, 0] })
    .add('thighR', rbox(0.024, 0.07, 0.03, 0.008, 2), rubber, [0.126, -0.1, 0.044], { rot: [-1.1, 0, 0] })
    .add('thighR', rbox(0.006, 0.02, 0.03, 0.002), shell2, [0.142, -0.15, 0.006]);
  pouch(f, 'thighL', T, OUT - 0.5, -0.19, [0.056, 0.09, 0.03], webbing, strap, darkSteel, 'add');
  const S = [[-0.38, 0.05, 0.056, 0], [-0.3, 0.056, 0.062, -0.002], [-0.18, 0.066, 0.076, -0.004], [-0.07, 0.063, 0.069, -0.005]];
  f.pair('shinL', bellows(0.061, 0.1, 5, 0.1, 22), rubber, [0, 0.006, 0.004])
    .pair('shinL', dome({ rx: 0.07, ry: 0.082, rz: 0.083, lat0: -0.72, lat1: 0.95, lon0: -1.15, lon1: 1.15, thick: 0.02, ...hard, nu: 6, nv: 10 }), shell2, [0, 0, -0.012])
    .pair('shinL', dome({ rx: 0.073, ry: 0.085, rz: 0.088, lat0: -0.3, lat1: 0.62, lon0: -0.62, lon1: 0.62, thick: 0.014, ...hard, nu: 4, nv: 6 }), shell, [0, 0, -0.012])
    .pair('shinL', bellows(0.047, 0.085, 5, 0.08, 22), rubber, [0, -0.372, 0.002])
    .pair('shinL', rbox(0.05, 0.016, 0.01, 0.003), rubber, [0, 0.008, -0.0995])
    .pair('shinL', rbox(0.044, 0.012, 0.01, 0.003), rubber, [0, -0.014, -0.099])
    .pair('shinL', cyl(0.024, 0.012, 18), dark, [-0.069, 0, 0.0], { rot: across })
    .pair('shinL', cyl(0.013, 0.016, 6), darkSteel, [-0.071, 0, 0.0], { rot: across })
    .pair('shinL', cyl(0.022, 0.012, 18), dark, [0.067, 0, 0.0], { rot: across })
    .pair('shinL', cut(S, -1.5, 1.5, (t) => -0.35 + 0.02 * Math.abs(t * 2 - 1), (t) => -0.062 - 0.016 * Math.abs(t * 2 - 1), { thick: 0.016, lift: 0.004, ridge: 0.004 }), shell)
    .pair('shinL', cut(S, -0.5, 0.5, (t) => -0.33 + 0.03 * Math.abs(t * 2 - 1), (t) => -0.115 - 0.02 * Math.abs(t * 2 - 1), { thick: 0.009, lift: 0.0085, ridge: 0.007, ...hard, nu: 5, nv: 6 }), shell2)
    .pair('shinL', cut(S, PI - 1.4, PI + 1.4, flat(-0.33), flat(-0.07), { thick: 0.013 }), dark)
    .pair('shinL', cut(S, PI - 0.8, PI + 0.8, flat(-0.24), flat(-0.1), { thick: 0.009, lift: 0.006, ridge: 0.006, ...hard, nu: 4, nv: 8 }), shell2)
    .pair('shinL', cut(S, -PI, PI, flat(-0.292), flat(-0.272), { thick: 0.005, lift: 0.008, edge: 0.0015, nu: 2, nv: 26 }), strap)
    .pair('shinL', rbox(0.008, 0.024, 0.028, 0.003), darkSteel, [-0.07, -0.282, 0]);
  for (let i = 0; i < 3; i++) f.pair('shinL', rbox(0.04, 0.005, 0.016, 0.0015), rubber, [0, -0.15 - i * 0.02, 0.0785]);
  seam(f, 'shinL', S, [-1.35, -0.12], [-1.35, -0.25], glow, 'glowPair', 0.005);
  bolts(f, 'shinL', S, [[1.25, -0.12], [1.25, -0.31], [-1.2, -0.31]], darkSteel, 0.004, 0.0045, 'pair');

  const mount = launcher(f, { body: shell, panel: shell2, dark, mount: surf('#22262a', 0.72, 0.1, 0.5, KIND.paint), steel: darkSteel, chrome, hose: rubber, glow, zero: false });
  const bones = f.build();

  return {
    bones,
    mount,
    nozzle,
    cell,
    cellAt: [-0.004, -0.08, -0.079],
    pivots: [[0.098, -0.016, pz + 0.05], [-0.098, -0.016, pz + 0.05]],
    flameAt: [0, -0.059, 0],
    flameSize: 0.85,
    flame: '#8fd8ff',
    glow,
    grime: 0.4,
    glowBoost: 2.4,
    triangles: f.triangles + mount.triangles + nz.triangles * 2 + cl.triangles,
  };
}
