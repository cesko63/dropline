import { mat, type V3 } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { conduit } from './houses';
import { P } from './paint';
import * as X from './props';

/** CONCEPT ONLY. West lane: the elevated line, its station and concourse. */

function track(k: Kit, x: number, z0: number, z1: number, y: number): void {
  const m = k.m;
  if (z0 > z1) [z0, z1] = [z1, z0];
  for (let z = z0 + 0.3; z < z1 - 0.1; z += 0.62) m.box(x - 1.25, y, z - 0.12, x + 1.25, y + 0.05, z + 0.12, P.woodGrey, 0.01);
  for (const s of [-0.72, 0.72]) {
    m.box(x + s - 0.07, y + 0.03, z0, x + s + 0.07, y + 0.055, z1, P.rust, 0);
    m.box(x + s - 0.035, y + 0.05, z0, x + s + 0.035, y + 0.13, z1, mat(L.paint, '#b7bcc4', 0.45, 0.3), 0.01);
  }
}

/** A deck from z0 to z1: edge beams, ribs under it, cable trays, drains. */
function deck(k: Kit, z0: number, z1: number, zero: boolean): void {
  const m = k.m;
  if (z0 > z1) [z0, z1] = [z1, z0];
  const edge = zero ? P.concN : P.concS;
  for (const [x, s] of [[-54, -1], [-44, 1]] as const) {
    m.box(x, 7.5, z0, x + s * 0.22, 8.06, z1, edge, 0.04);
    m.box(x, 6.5, z0, x - s * 0.5, 6.85, z1, edge, 0.04);
    m.rod([x + s * 0.1, 7.2, z0], [x + s * 0.1, 7.2, z1], 0.07, P.steelDark, 8);
    m.rod([x + s * 0.12, 7.0, z0], [x + s * 0.12, 7.0, z1], 0.045, zero ? P.crimson : P.teal, 8);
  }
  for (let z = z0 + 1; z < z1; z += 2.2) {
    m.frustum(-49, 6.2, z, 8.6, 0.34, 6.82, 9.6, 0.4, edge);
    m.box(-54.3, 6.95, z - 0.1, -54, 7.35, z + 0.1, P.steelDark, 0.01);
    m.box(-44, 6.95, z - 0.1, -43.7, 7.35, z + 0.1, P.steelDark, 0.01);
  }
  for (const x of [-51.6, -46.4]) {
    m.box(x - 0.2, 6.3, z0, x + 0.2, 6.8, z1, edge, 0.04);
    for (let z = z0 + 2.1; z < z1 - 1; z += 5.5) {
      k.glowBox(x - 0.1, 6.24, z - 0.7, x + 0.1, 6.3, z + 0.7, zero ? X.CRIMSON : X.AMBER, zero ? 5 : 11);
      k.lamp([x, 6.0, z], zero ? X.CRIMSON : X.AMBER, zero ? 3 : 8, 12, [0, -1, 0], 80);
    }
  }
  track(k, -51.3, z0, z1, 8);
  track(k, -46.7, z0, z1, 8);
  m.box(-49.25, 8, z0, -48.75, 8.04, z1, P.tread, 0.01);
}

/** Torn end of a deck: rebar, hanging slab bits, sparks. */
function torn(k: Kit, z: number, dir: number, zero: boolean): void {
  const m = k.m;
  for (let i = 0; i < 34; i++) {
    const x = -53.7 + k.r() * 9.4, y = 6.9 + k.r() * 1.0, l = 0.4 + k.r() * 1.0;
    m.tube([[x, y, z - dir * 0.2], [x + (k.r() - 0.5) * 0.2, y, z + dir * l * 0.5], [x + (k.r() - 0.5) * 0.5, y - l * 0.35 * k.r(), z + dir * l]], 0.018, P.rust, 4);
  }
  for (let i = 0; i < 16; i++) {
    const x = -53.5 + k.r() * 9, y = 6.9 + k.r() * 0.9, s = 0.25 + k.r() * 0.5;
    m.at(x, y, z, () => m.box(-s, -s * 0.5, -s * 0.5, s, s * 0.5, s * 0.5, zero ? P.concN2 : P.concS2, 0.04), k.r() * 3, k.r() * 2, k.r() * 2);
  }
  for (const x of [-52.4, -50.5, -47.5]) m.cable([x, 6.4, z], [x + 0.6, 3.8 + k.r(), z + dir * 0.8], -0.2, 0.03, P.black, 6);
  k.lamp([-47.4, 3.9, z + dir * 0.8], zero ? X.CRIMSON : '#ffd08a', 1.5, 6);
  for (let i = 0; i < 18; i++) k.point([-47 + k.r(), 2 + k.r() * 2.4, z + dir * 0.8], 0.02, 3, 0, '#ffb050', 5);
}

/** Overhead line masts along a deck edge. */
function mast(k: Kit, z: number, zero: boolean): void {
  const m = k.m;
  // Bolted to the outside of the deck, so nothing new stands on it.
  m.box(-54.34, 6.9, z - 0.15, -54.04, 14.4, z + 0.15, P.steelDark, 0.03);
  for (const y of [7.0, 7.7]) m.box(-54.4, y, z - 0.24, -53.98, y + 0.12, z + 0.24, P.steel, 0.02);
  X.truss(k, [-54.1, 13.6, z], [-45.6, 13.6, z], 0.4, 0.5, P.steelDark, 0.9, 0.07);
  m.bar([-54.1, 11.6, z], [-50.8, 13.4, z], 0.08, 0.08, P.steelDark, 0.01);
  for (const x of [-51.3, -46.7]) {
    m.rod([x, 13.4, z], [x, 12.7, z], 0.03, P.steel, 6);
    m.rod([x, 12.85, z], [x, 12.65, z], 0.09, zero ? P.crimson : P.teal, 8);
  }
  k.glowBox(-54.3, 14.4, z - 0.08, -54.08, 14.52, z + 0.08, zero ? X.CRIMSON : '#ff2a1a', 9, 0.2);
}

function carriage(k: Kit, s: 1 | -1): void {
  // Collision: 3 wide, 3.4 thick, 14.4 long, its top face running from (z 30, y 8) to (z 18, y 0).
  const m = k.m, zero = s < 0;
  const len = 14.42, ang = Math.atan2(8, 12);
  k.m.at(-49, 4, s * 24, () => {
    // Local: z along the carriage (up toward +z), y out of its roof. The roof is y = 0.
    const body = mat(L.paint, zero ? '#26262c' : '#e9dfcf', 0.6, 0.8), st = mat(L.paint, zero ? '#7a0f1c' : '#0f8f8a', 0.55, 0.8), am = mat(L.paint, zero ? '#3a0a12' : '#f2a02a', 0.55, 0.8);
    const hl = len / 2, w = 1.5;
    m.prism([[-w, -3.1], [w, -3.1], [w, -0.75], [w * 0.95, -0.35], [w * 0.75, -0.06], [w * 0.4, 0], [-w * 0.4, 0], [-w * 0.75, -0.06], [-w * 0.95, -0.35], [-w, -0.75]], -hl, hl, body);
    for (const q of [-1, 1]) {
      m.box(q * w, -2.9, -hl + 0.1, q * (w + 0.012), -2.2, hl - 0.1, st, 0);
      m.box(q * w, -2.18, -hl + 0.1, q * (w + 0.012), -2.08, hl - 0.1, am, 0);
      for (let i = 0; i < 6; i++) {
        const z0 = -hl + 0.7 + i * 2.2;
        if (i === 1 || i === 4) {
          m.box(q * (w - 0.04), -3.0, z0, q * (w + 0.02), -0.8, z0 + 1.3, zero ? P.black : P.teal, 0.02);
          m.box(q * (w - 0.02), -1.9, z0 + 0.15, q * (w + 0.03), -1.0, z0 + 0.6, mat(L.clad, '#12161c', 0.25, 0.3), 0.01);
          m.box(q * (w - 0.02), -1.9, z0 + 0.72, q * (w + 0.03), -1.0, z0 + 1.15, mat(L.clad, '#12161c', 0.25, 0.3), 0.01);
        } else {
          m.box(q * (w - 0.04), -1.95, z0, q * (w + 0.02), -0.95, z0 + 1.75, mat(L.clad, '#141a22', 0.22, 0.3), 0.02);
          if (!zero && i % 2 === 0) k.window([q * (w + 0.024), -1.45, z0 + 0.875], (q * Math.PI) / 2, 1.6, 0.86, 0.9, '#ffd9a0');
        }
      }
      for (const z of [-hl + 2, hl - 2]) for (const d of [-0.6, 0.6]) m.rod([q * 0.7, -3.2, z + d], [q * 0.86, -3.2, z + d], 0.36, P.rust, 14);
    }
    for (let z = -hl + 1; z < hl - 1; z += 2.4) m.box(-0.8, -0.02, z, 0.8, 0.0, z + 1.6, P.steelDark, 0.02);
    for (const q of [-1, 1]) m.box(q * 0.4 - 0.04, -0.02, -hl + 0.2, q * 0.4 + 0.04, 0.012, hl - 0.2, P.steel, 0.01);
    for (const e of [-1, 1]) {
      m.at(0, -1.55, e * hl, () => {
        m.box(-1.2, -0.1, -0.02, 1.2, 1.05, 0.05, mat(L.clad, '#12161c', 0.25, 0.3), 0.03);
        for (const q of [-1, 1]) k.glowBox(q * 1.0 - 0.15, -1.1, 0, q * 1.0 + 0.15, -0.95, 0.05, e < 0 ? '#fff2d0' : '#ff2a1a', zero ? 1 : 7, 0.5);
        const t = k.text('9  SPIRE', { color: '#ffb53a', glow: true, px: 80 });
        k.neon(t.uv, [0, 1.2, 0.06], 0, 1.2, 0.34, zero ? 0.8 : 4, zero ? 0.95 : 0.4);
      }, e > 0 ? 0 : Math.PI);
    }
    if (zero) for (const z of [-5, -1, 3.5]) for (const q of [-1, 1]) k.m.at(q * w, -3, z, () => X.growth(k, 2.6, 2.6, 12, 0.35, false), (q * Math.PI) / 2);
  }, s > 0 ? 0 : Math.PI, -ang);
  for (let i = 0; i < 4; i++) k.lamp([-47, 1.5 + i * 1.6, s * (19.5 + i * 2.4)], zero ? X.CRIMSON : '#ffcf94', 1.6, 7);
  void 0;
}

export function rail(k: Kit): void {
  const m = k.m;
  // ---- station
  const tz = [-14, 14];
  m.box(-60, 7.5, tz[0], -59.7, 8.06, tz[1], P.concMid, 0.04);
  for (const s of [1, -1]) {
    const zero = s < 0;
    m.box(-60, 7.45, s * 14, -54, 8.06, s * 14.2, zero ? P.concN : P.concS, 0.04);
    m.box(-44, 7.45, s * 14, -36, 8.06, s * 14.2, zero ? P.concN : P.concS, 0.04);
  }
  track(k, -51.3, -14, -3.1, 8);
  track(k, -51.3, 3.1, 14, 8);
  track(k, -46.7, -14, -3.1, 8);
  track(k, -46.7, 3.1, 14, 8);
  // Platform paving and its yellow line.
  for (const [x0, x1] of [[-60, -53.1], [-44.9, -36]] as const) {
    m.box(x0, 8, -14, x1, 8.02, 14, mat(L.tile, '#cfc3ae', 1.6, 0.8), 0);
    const e = x0 < -50 ? x1 : x0, d = x0 < -50 ? -1 : 1;
    m.box(e, 8, -14, e + d * 0.3, 8.03, 14, P.yellow, 0.01);
    m.box(e + d * 0.45, 8, -14, e + d * 0.85, 8.028, 14, mat(L.tread, '#f0c12a'), 0.01);
  }
  // Canopy: a winged roof of steel ribs and glass over the same slab.
  for (const z of [-9, -6, -3, 0, 3, 6, 9]) {
    m.bar([-56, 12.75, z], [-48, 12.2, z], 0.16, 0.34, P.cladTeal);
    m.bar([-48, 12.2, z], [-40, 12.75, z], 0.16, 0.34, P.cladTeal);
  }
  for (const x of [-56, -52, -44, -40]) m.box(x - 0.1, 12.35, -9.2, x + 0.1, 12.62, 9.2, P.cladTeal, 0.03);
  m.box(-56.3, 12.82, -9.3, -55.9, 13.02, 9.3, P.bronze, 0.04);
  m.box(-40.1, 12.82, -9.3, -39.7, 13.02, 9.3, P.bronze, 0.04);
  for (const z of [-9.3, 9.3]) m.box(-56.3, 12.4, z - 0.12, -39.7, 13.0, z + 0.12, P.bronze, 0.04);
  for (const x of [-54, -42]) for (const z of [-7, 7]) {
    m.at(x, 8, z, () => {
      m.box(-0.5, 0, -0.5, 0.5, 0.25, 0.5, P.concMid, 0.05);
      for (const [a, b] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) m.bar([a * 0.15, 3.0, b * 0.15], [a, 4.4, b], 0.14, 0.18, P.cladTeal);
    });
  }
  for (const x of [-57.5, -55, -41, -38.5]) for (const z of [-6, 0, 6]) {
    if (x < -56.2 || x > -39.6) continue;
    k.glowBox(x - 0.06, 12.3, z - 1.2, x + 0.06, 12.36, z + 1.2, '#ffdcae', 14);
    k.lamp([x, 11.9, z], '#ffcf94', 9, 14);
  }
  // Signal box with the station's name.
  for (const s of [1, -1]) {
    X.onFace(k, 'x', -44, 1, s * 1.5, 8, () => void 0);
    X.onFace(k, 'z', s * 3, s, -49, 9.0, () => {
      k.m.box(-4.2, 0.2, 0, 4.2, 1.7, 0.06, mat(L.clad, '#141a22', 0.25, 0.3), 0.02);
      k.holo([0, 0.95, 0.09], 0, 8, 1.3, s > 0 ? '#ffb347' : '#ff3050', 1.5, 2);
      k.m.box(-5.0, 2.36, -0.2, 5.0, 2.6, 0.5, P.bronze, 0.04);
      k.lamp([0, 1, 1.4], s > 0 ? '#ffb347' : '#ff3050', 7, 12);
    });
  }
  X.onFace(k, 'x', -44, 1, 0, 9.9, () => X.marquee(k, 'SPIRE NINE', X.AMBER, 0.95, { box: true, spacing: '12px', power: 4 }));
  X.onFace(k, 'x', -54, -1, 0, 9.9, () => X.marquee(k, 'SPIRE NINE', X.AMBER, 0.95, { box: true, spacing: '12px', power: 4 }));
  m.box(-54.2, 11.5, -3.2, -43.8, 11.7, 3.2, P.bronze, 0.04);
  // Benches, bins and planters close to the columns.
  for (const s of [1, -1]) for (const x of [-57.2, -39.4]) {
    k.m.at(x, 8, s * 5, () => {
      m.box(-0.28, 0.4, -1, 0.28, 0.47, 1, P.wood, 0.02);
      m.box(x < -50 ? -0.3 : 0.24, 0.47, -1, x < -50 ? -0.24 : 0.3, 0.9, 1, P.wood, 0.02);
      for (const z of [-0.8, 0.8]) m.box(-0.26, 0, z - 0.04, 0.26, 0.4, z + 0.04, P.steelDark, 0.01);
    });
  }
  for (const s of [1, -1]) {
    const zero = s < 0;
    // Parapet glass at the platform's outer edges.
    for (const z of [8.5, 12]) k.glassQuad([[-36.02, 8, s * (z - 1.6)], [-36.02, 8, s * (z + 1.6)], [-36.02, 9, s * (z + 1.6)], [-36.02, 9, s * (z - 1.6)]], '#9fd8e8', 0.05);
    // Concourse front: tiled band, sign, lamps.
    X.onFace(k, 'z', s * 14, s, -48, 0, () => {
      for (const x of [-9, -3, 6]) X.frame(k, 0, 0, { metal: P.steelDark, sill: P.concS2 }, true);
      for (const [a, b] of [[-12, -10.2], [-7.8, -4.2], [-1.8, 4.8], [7.2, 12]] as const) m.box(a * s, 0, 0, b * s, 3.0, 0.05, zero ? mat(L.tile, '#4a4550', 1, 1.2) : P.tileTeal, 0.01);
      m.box(-12, 3.0, 0, 12, 3.25, 0.12, zero ? P.black : P.bronze, 0.02);
      k.m.at(0, 4.3, 0, () => X.marquee(k, 'SPIRE NINE STATION', zero ? '#ff5a3a' : X.AMBER, 0.8, { box: true, power: zero ? 1.6 : 4, kk: zero ? 2 : 4.6, flick: zero ? 0.9 : 0, spacing: '8px' }));
      for (const x of [-9, -3, 6]) {
        k.m.at(x * s, 0, 0, () => X.frame(k, 2, 2.6, { metal: zero ? P.black : P.bronze, sill: P.concS2, light: zero ? X.CRIMSON : X.AMBER }, true));
      }
    });
    if (!zero) {
      k.ivy(14, 3.3, 7.4, -60, -56, 'z', 1, 0.6, X.GREEN, true);
      k.ivy(14.2, 5.2, 8, -41, -36, 'z', 1, 0.6, X.GREEN, true);
    } else {
      X.onFace(k, 'z', -14, -1, -59, 0, () => X.growth(k, 2, 6.5, 16, 0.5));
      X.onFace(k, 'z', -14, -1, -46.5, 0, () => X.growth(k, 2.4, 6, 18, 0.5));
      X.onFace(k, 'z', -14, -1, -38, 0, () => X.growth(k, 3, 6.5, 20, 0.5));
    }
    // Kiosk and gates in the concourse.
    k.m.at(-44, 0, s * 6, () => {
      for (const q of [-1, 1]) {
        k.holo([q * 2.03, 1.7, 0], (q * Math.PI) / 2, 3.4, 1.0, zero ? '#ff3050' : '#ff9a3a', 1.4, 1);
        m.box(q * 2.0, 0, -2, q * 2.04, 1.1, 2, zero ? P.black : P.tileOchre, 0.01);
      }
      m.box(-2.1, 2.7, -2.1, 2.1, 2.86, 2.1, P.bronze, 0.03);
      k.lamp([2.8, 1.8, 0], zero ? X.CRIMSON : X.AMBER, 4, 9);
      k.lamp([-2.8, 1.8, 0], zero ? X.CRIMSON : X.AMBER, 4, 9);
    });
    for (let x = -58; x <= -52; x += 1.2) m.box(x - 0.16, 0, s * 3.45, x + 0.16, 1.1, s * 4.15, P.cladWhite, 0.05);
    for (let x = -57.4; x < -52; x += 1.2) k.glowBox(x - 0.25, 0.75, s * 3.6, x + 0.25, 0.8, s * 3.63, zero ? X.CRIMSON : '#3cff9a', 5);
  }
  for (const [x0, x1] of [[-60, -55.5], [-52.5, -49.6], [-44, -40]] as const) for (const q of [-1, 1]) {
    const c = (x0 + x1) / 2;
    k.holo([c, 1.6, q * 0.43], q > 0 ? 0 : Math.PI, x1 - x0 - 0.2, 1.9, q > 0 ? '#ffb347' : '#ff5a50', 1.5, 2);
    k.lamp([c, 1.8, q * 1.6], q > 0 ? '#ffb347' : '#ff5a50', 4, 10);
  }
  k.ground.box(-60, 0, -13.5, -36, 0.012, 13.5, mat(L.tile, '#a69c90', 1.1, 0.3), 0);
  for (const z of [-11, -7.4, -2.4, 2.4, 7.4, 11]) for (const x of [-56, -52, -45.5, -39]) {
    k.glowBox(x - 1.1, 6.7, z - 0.07, x + 1.1, 6.78, z + 0.07, z < 0 ? '#ff6a58' : '#ffe0b4', z < 0 ? 5 : 11);
    k.lamp([x, 6.2, z], z < 0 ? '#ff5a48' : '#ffd29a', z < 0 ? 4 : 8, 12);
  }
  for (const z of [-10, 0, 10]) {
    m.frustum(-49, 5.2, z, 1.3, 4.1, 6.82, 3.2, 5.2, P.concMid);
    m.box(-49.7, 0, z - 2.1, -48.3, 1.4, z + 2.1, z < 0 ? mat(L.tile, '#5a4a50') : P.tileTeal, 0.04);
  }

  for (const s of [1, -1] as const) {
    const zero = s < 0;
    deck(k, s * 14, s * 20, zero);
    deck(k, s * 28, s * 56, zero);
    torn(k, s * 20, s, zero);
    torn(k, s * 28, -s, zero);
    carriage(k, s);
    for (const z of [18, 33, 43]) mast(k, s * z, zero);
    for (const x of [-51.3, -46.7]) {
      m.cable([x, 12.6, s * 33], [x, 12.6, s * 43], 0.12, 0.022, P.black, 8);
      m.cable([x, 12.6, s * 43], [x, 11.5, s * 52], 0.1, 0.022, P.black, 8);
      m.cable([x, 12.6, s * 33], [x + 0.4, 8.2, s * 27], -0.5, 0.022, P.black, 8);
      m.cable([x, 12.6, s * 18], [x, 12.2, s * 9], 0.1, 0.022, P.black, 8);
    }
    // Piers: flared heads, collars, numbers.
    for (const z of [17.5, 32, 42, 49]) {
      m.frustum(-49, 5.0, s * z, 1.3, 4.1, 6.4, 5.2, 4.8, zero ? P.concN : P.concS);
      m.box(-49.75, 0, s * (z - 2.12), -48.25, 0.5, s * (z + 2.12), zero ? P.concN2 : P.concS2, 0.06);
      if (!zero) {
        const t = k.text(`P${Math.round(z)}`, { color: '#f2c14a', px: 110 });
        for (const q of [-1, 1]) k.decal(t.uv, [-49 + q * 0.62, 2.6, z], (q * Math.PI) / 2, 0.9, 0.9 / t.ratio, '#ffffff', 0, 0.5);
        for (const q of [-1, 1]) m.box(-49 + q * 0.6, 0.5, z - 2.02, -49 + q * 0.64, 1.1, z + 2.02, mat(L.paint, '#f0b01c'), 0);
      } else {
        for (const q of [-1, 1]) k.m.at(-49 + q * 0.6, 0, -z, () => X.growth(k, 3.4, 6, 18, 0.4), (q * Math.PI) / 2);
      }
    }
    // Parapet caps and rails.
    for (const [x, a, b] of [[-53.85, 28, 44], [-53.85, 50, 52], [-44.15, 28, 37], [-44.15, 40.3, 52]] as const) {
      m.box(x - 0.22, 8.95, s * a, x + 0.22, 9.08, s * b, zero ? P.concN2 : P.concS2, 0.04);
      if (!zero) for (let z = a + 2; z < b - 1; z += 4.5) k.leafCloud([x, 9.15, z], 0.36, 46, k.r() < 0.4 ? X.BLOSSOM : X.GREEN, 0.12, 0.7, 0.1);
    }
    conduit(k, 'x', -44, 1, s * 28, s * 52, 7.4, zero ? X.CRIMSON : X.CYAN, 6, 0.18);
    if (!zero) {
      k.ivy(-43.76, 4.6, 8, 29, 36, 'x', 1, 0.6, X.GREEN, true);
      k.ivy(-43.76, 5.6, 8, 42, 51, 'x', 1, 0.45, X.GREEN, true);
      k.ivy(-54.24, 4.8, 8, 33, 43, 'x', -1, 0.5, X.GREEN, true);
    } else {
      X.tendril(k, [[-43.4, 0.1, -30], [-43.5, 3, -32], [-43.5, 6, -35], [-43.6, 8, -38], [-45, 8.6, -42], [-47, 8.3, -48]], 0.18);
      X.tendril(k, [[-55.5, 0.1, -52], [-54.8, 3, -48], [-54.4, 6, -45], [-54.4, 7.8, -40], [-53, 8.6, -36]], 0.16);
    }
    // Stairs drawn over the ramps.
    k.m.at(-58.3, 0, s * 31, () => X.stairs(k, 2.6, 14, 8, P.treadDark, zero ? X.CRIMSON : X.CYAN), s > 0 ? Math.PI : 0);
    k.m.at(-42, 0, s * 54, () => X.stairs(k, 2.8, 14, 8, P.treadDark, zero ? X.CRIMSON : X.CYAN), s > 0 ? Math.PI : 0);
    for (const [x, z] of [[-58.3, 26], [-58.3, 21], [-42, 49], [-42, 44]] as const) {
      const h = x === -58.3 ? ((31 - z) / 14) * 8 : ((54 - z) / 14) * 8;
      for (const q of [-1.1, 1.1]) m.box(x + q - 0.09, 0, s * z - 0.09, x + q + 0.09, h - 0.5, s * z + 0.09, P.steelDark, 0.02);
      m.box(x - 1.2, h - 0.6, s * z - 0.1, x + 1.2, h - 0.4, s * z + 0.1, P.steelDark, 0.02);
    }
    m.box(-59.6, 8, s * 14, -54, 8.02, s * 17.3, P.tread, 0.01);
    m.box(-44, 8, s * 37, -40.6, 8.02, s * 40.3, P.tread, 0.01);
    X.railing(k, [-59.5, 8, s * 17.2], [-59.5, 8, s * 14], 1, P.steelDark);
    X.railing(k, [-40.65, 8, s * 37.1], [-40.65, 8, s * 40.2], 1, P.steelDark);
    for (const [x, z] of [[-58.8, 15], [-55, 15], [-41, 37.6], [-43.4, 39.6]] as const) m.box(x - 0.1, 0, s * z - 0.1, x + 0.1, 7.6, s * z + 0.1, P.steelDark, 0.02);
    // The end box: signals and a platform number.
    X.onFace(k, 'z', s * 52, -s, -49, 8, () => {
      m.box(-5, 4.3, -0.2, 5, 4.6, 0.4, zero ? P.machineHi : P.bronze, 0.04);
      m.box(-1.2, 0, 0, 1.2, 2.6, 0.06, zero ? P.black : P.teal, 0.02);
      k.m.at(0, 3.4, 0, () => X.marquee(k, zero ? 'NO SERVICE' : 'END OF LINE', zero ? X.CRIMSON : X.AMBER, 0.6, { box: true, power: 3, flick: zero ? 0.8 : 0 }));
      for (const q of [-2.3, 2.3]) {
        m.box(q - 0.2, 1.0, 0, q + 0.2, 2.6, 0.3, P.black, 0.04);
        for (const [y, c] of [[2.3, '#ff2a1a'], [1.8, '#ffb020'], [1.3, '#30ff80']] as const) k.glowBox(q - 0.1, y - 0.1, 0.3, q + 0.1, y + 0.1, 0.33, c, c === '#ff2a1a' ? 14 : 0.5);
        k.lamp([q, 2.3, 0.8], '#ff2a1a', 2, 8);
      }
    });
    k.m.at(-58.1, 0, s * 47, () => X.container(k, 6, 2.6, 2.6, zero ? P.corrBlack : P.corrYellow, zero ? 'Z 04' : 'UEFC 41', zero ? '#ff2a3a' : '#1a1a1a'), Math.PI / 2);
    k.m.at(-58.1, 2.6, s * 48, () => X.container(k, 4, 2.6, 2.6, zero ? P.corrBlack : P.corrRed, zero ? 'Z 11' : 'RELIEF', '#f2e6d0'), Math.PI / 2);
    // Street under the deck: barriers of light, rubble, weeds.
    for (const z of [24, 38]) for (let i = 0; i < 6; i++) {
      const a: V3 = [-50 + (k.r() - 0.5) * 7, 0, s * z + (k.r() - 0.5) * 6];
      const q = 0.12 + k.r() * 0.3;
      m.at(a[0], q * 0.3, a[2], () => m.box(-q, -q * 0.5, -q * 0.7, q, q * 0.5, q * 0.7, zero ? P.concN2 : P.concS2, 0.03), k.r() * 3, k.r(), k.r());
    }
  }
}
