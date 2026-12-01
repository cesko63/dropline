import { mat, type Mat } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { hazard, jersey, roundel, slabs, gabion } from './avenue';
import { conduit } from './houses';
import { P } from './paint';
import * as X from './props';
import { crate, steelPile } from './spire';
import { skip, zeroSpawn } from './zero';

/** East yard, the Line, the spawn yards behind it. */

function eastYard(k: Kit, s: 1 | -1): void {
  const m = k.m, zero = s < 0;
  const box = (id: string, x0: number, x1: number, y: number, z0: number, p: Mat, label: string, hex: string): void => {
    k.m.at((x0 + x1) / 2, y, s * (z0 + 1.3), () => X.container(k, x1 - x0, 2.6, 2.6, p, label, hex));
    void id;
  };
  if (zero) {
    box('c1', 20, 32, 0, 44, P.corrBlack, 'ZERO 01', '#ff2a3a');
    box('c2', 36, 48, 0, 44, mat(L.corrugated, '#3a2226'), 'HARVEST', '#ff5a5a');
    box('c3', 24, 32, 2.6, 44, mat(L.corrugated, '#2a2a33'), 'ZERO 07', '#ff2a3a');
    box('c4', 20, 32, 0, 50, mat(L.corrugated, '#33262b'), 'INTAKE', '#ff5a5a');
    box('c5', 36, 48, 0, 50, P.corrBlack, 'ZERO 12', '#ff2a3a');
    box('c6', 36, 44, 2.6, 50, mat(L.corrugated, '#3a2226'), 'SORTED', '#ff5a5a');
    for (const [x, z] of [[21.9, 44], [29, 44], [38, 44], [46, 44], [40, 50]] as const) X.onFace(k, 'z', s * z, -s, x, 0, () => X.growth(k, 2.2, x === 29 ? 3.4 : 1.9, 12, 0.45));
    X.tendril(k, [[33.5, 0.1, -42], [33.2, 2.2, -44], [31.8, 5.2, -45.4], [28, 5.6, -46.4], [25, 5.4, -48], [24, 2.8, -50], [26, 2.9, -53]], 0.2);
  } else {
    box('c1', 20, 32, 0, 44, P.corrRed, 'KESTREL LINES', '#f7e6cf');
    box('c2', 36, 48, 0, 44, P.corrTeal, 'HARBOUR 9', '#fff2dc');
    box('c3', 24, 32, 2.6, 44, P.corrYellow, 'SPIRE NINE', '#1c1a17');
    box('c4', 20, 32, 0, 50, P.corrBlue, 'NORTH SEA', '#e8f1ff');
    box('c5', 36, 48, 0, 50, P.corrGrey, 'RELIEF 22', '#1d3b66');
    box('c6', 36, 44, 2.6, 50, P.corrRed, 'KESTREL', '#f7e6cf');
    for (const [x, y, z] of [[22, 2.65, 45.4], [46.6, 2.65, 45.2], [46, 2.65, 51.4]] as const) for (let i = 0; i < 3; i++) k.leafCloud([x + i * 0.5, y + 0.1, z], 0.3, 40, X.GREEN, 0.12, 0.6, 0.1);
    X.festoon(k, [32, 5.3, 45.3], [44, 5.4, 51], 0.9, ['#ffc27a', '#ffd9a0'], 1.0, 0.8);
  }
  // Generator by the wall: casing, stacks, lit panel.
  k.m.at(18, 0, s * 54.75, () => {
    const c = zero ? P.machine : mat(L.paint, '#2f7d5a', 0.8, 1.2);
    m.box(-1.95, 0.2, -1.7, 1.95, 2.9, 1.7, c, 0.06);
    m.box(-2, 0, -1.75, 2, 0.24, 1.75, P.steelDark, 0.04);
    m.box(-2, 2.82, -1.75, 2, 3.0, 1.75, P.steelDark, 0.04);
    for (const x of [-1, 1]) for (let i = 0; i < 7; i++) m.box(x * 0.95 - 0.7, 0.6 + i * 0.24, s * -1.7, x * 0.95 + 0.7, 0.72 + i * 0.24, s * -1.75, P.black, 0.01);
    for (const x of [-1.1, 0, 1.1]) {
      m.rod([x, 2.9, 0.8], [x, 5.2, 0.8], 0.2, P.rust, 10);
      m.rod([x, 5.2, 0.8], [x, 5.4, 0.8], 0.25, P.steelDark, 10);
    }
    k.glowBox(-0.5, 2.3, s * -1.77, 0.5, 2.55, s * -1.76, zero ? X.CRIMSON : '#3cff9a', 8);
    k.lamp([0, 2.2, s * -2.4], zero ? X.CRIMSON : '#3cff9a', 3, 9);
    for (let i = 0; i < 5; i++) m.tube([[-1.9, 0.6 + i * 0.12, -1], [-2.4, 0.2, -1.4 + i * 0.2], [-3.5 - i * 0.3, 0.05, -2 + i * 0.3], [-6, 0.05, -2.6 + i * 0.25]], 0.05, P.black, 6);
  });
  k.m.at(30, 0, s * 24.7, () => steelPile(k, 8, 1.2, 1.4, zero));
  k.m.at(43, 0, s * 26.6, () => steelPile(k, 6, 2.4, 1.2, zero));
  k.m.at(41, 0, s * 48.5, () => (zero ? slabs(k, 2, 2.4, 3) : (crate(k, 2, 1.2, 3), k.m.at(0, 1.2, 0, () => crate(k, 2, 1.2, 3)))));
  // Ground: planks over mud, tracks, drums.
  if (!zero) for (let i = 0; i < 150; i++) k.grass(k.r() < 0.5 ? 58.9 + k.r() : 17 + k.r() * 42, 30 + k.r() * 26, 0.34, 42, ['#8a9a3c', '#c0b04a', '#62863a'], 0);
}

/** The Corps' Line (Z.E.R.O's is in zero.ts). */
function lineWall(k: Kit): void {
  const m = k.m, s = 1;
  const hex = X.CYAN;
  const f = s * 56.5;
  // Pilaster ribs between openings, both faces, set out of reach of the gates.
  const ribs = [-58, -38, -34, -30, -20, -15, -11.5, 11.5, 15, 20, 25, 28, 42, 46, 55, 58.5];
  for (const x of ribs) for (const side of [-1, 1]) {
    const ff = side < 0 ? f : s * 57.5, dir = side < 0 ? -s : s;
    X.onFace(k, 'z', ff, dir, x, 0, () => {
      m.box(-0.6, 0, 0, 0.6, 14.4, 0.34, P.concS2, 0.06);
      m.box(-0.75, 0, 0, 0.75, 1.0, 0.39, P.concDark, 0.06);
      m.box(-0.5, 13, 0.3, 0.5, 14.6, 0.8, P.concS2, 0.06);
    });
  }
  m.box(-60, 14.7, s * 56.2, 60, 15.1, s * 58.6, P.concS2, 0.06);
  X.railing(k, [-60, 15.1, s * 56.3], [60, 15.1, s * 56.3], 1.05, P.steelDark, 2.5);
  for (let x = -57; x < 58; x += 9.5) {
    m.box(x - 1.3, 15.1, s * 57.2, x + 1.3, 17.2, s * 58.5, P.blue, 0.06);
    m.box(x - 1.4, 17.2, s * 57.05, x + 1.4, 17.4, s * 58.7, P.steelDark, 0.03);
    k.window([x, 16.2, s * 57.19], Math.PI, 2.2, 1.2, 0.9, '#ffd39a');
  }
  for (const x of [-34, -15, 15, 25, 46]) {
    X.onFace(k, 'z', f, -s, x, 13.2, () => {
      m.rod([0, 0, 0], [0, 0.6, 1.8], 0.05, P.steelDark, 6);
      m.at(0, 0.6, 1.9, () => {
        m.box(-1.0, -0.2, -0.2, 1.0, 0.25, 0.2, P.steelDark, 0.04);
        k.glowBox(-0.9, -0.22, -0.16, 0.9, -0.2, 0.16, '#fff0d6', 26);
      }, 0, 0.5);
      k.lamp([0, 0.4, 2.2], '#ffe6c0', 120, 34, [0, -1, 0.42], 46);
      k.cone([0, 0.4, 1.95], [0, -1, 0.42], 13, 0.5, 5.2, '#ffe6c0', 0.28);
    });
  }
  // Painted on the wall.
  const t = k.text('HOLD THE LINE', { color: '#ffffff', px: 260, weight: 800, spacing: '12px' });
  k.decal(t.uv, [0, 11.2, f - s * 0.012], Math.PI, 17, 17 / t.ratio, '#f4ead6', 0, 0.35);
  k.decal(roundel(k), [-25, 10.8, f - s * 0.012], Math.PI, 5.4, 5.4, '#1f56c4', 0, 0.35);
  k.decal(roundel(k), [35, 10.8, f - s * 0.012], Math.PI, 5.4, 5.4, '#1f56c4', 0, 0.35);
  // Cloth banners.
  for (const x of [-32, -18, 22, 50]) {
    m.quad([x + 1.1, 7.6, f - s * 0.4], [x - 1.1, 7.6, f - s * 0.4], [x - 1.1, 13.0, f - s * 0.36], [x + 1.1, 13.0, f - s * 0.36], P.clothBlue);
    m.box(x - 1.3, 13.0, f - s * 0.45, x + 1.3, 13.1, f, P.steelDark, 0.02);
    k.decal(roundel(k), [x, 11.2, f - s * 0.42], Math.PI, 1.5, 1.5, '#ffffff', 0, 0.8);
  }
  k.ivy(f, 0.2, 5, -36, -27, 'z', -s, 0.45, X.GREEN);
  k.ivy(f, 0.2, 6, 42, 49, 'z', -s, 0.5, X.GREEN);
  k.ivy(f, 8, 14.6, 10, 19, 'z', -s, 0.5, X.GREEN, true);
  for (const [x0, x1] of [[-40, -10], [10, 30], [-60, -56], [40, 60]] as const) conduit(k, 'z', f, -s, x0 + 0.4, x1 - 0.4, 9, hex, 7, 0.35);
  // Gate frames.
  for (const [x0, x1, name] of [[-56, -40, 'A'], [-10, 10, 'B'], [30, 40, 'C']] as const) {
    const c = (x0 + x1) / 2, w = x1 - x0;
    X.onFace(k, 'z', f, -s, c, 0, () => {
      const p = P.steelDark;
      m.box(-w / 2 - 0.5, 0, 0, -w / 2, 6.5, 0.3, p, 0.04);
      m.box(w / 2, 0, 0, w / 2 + 0.5, 6.5, 0.3, p, 0.04);
      m.box(-w / 2 - 0.5, 6.5, 0, w / 2 + 0.5, 7.1, 0.37, p, 0.04);
      k.decal(hazard(k), [0, 6.8, 0.38], 0, w, 0.5, '#ffffff', 0, 0.6);
      for (const q of [-1, 1]) {
        k.glowBox(q * (w / 2) - 0.04, 0.6, 0.3, q * (w / 2) + 0.04 + q * 0.1, 6.2, 0.34, hex, 7);
        k.lamp([q * (w / 2 - 0.4), 3.4, 1.0], hex, 7, 13);
      }
      {
        const t = k.text(`GATE ${name}`, { color: '#eaf6ff', glow: true, px: 140, spacing: '8px' });
        m.box(-1.9, 7.15, 0, 1.9, 8.25, 0.3, P.black, 0.04);
        k.neon(t.uv, [0, 7.7, 0.32], 0, 0.9 * t.ratio, 0.9, 4);
        k.lamp([0, 7.4, 1.4], '#cfeaff', 5, 12);
      }
      // Lights under the lintel.
      for (let x = -w / 2 + 1.5; x < w / 2; x += 3) {
        k.glowBox(x - 0.6, 6.42, -0.6, x + 0.6, 6.48, -0.4, '#ffe2b8', 16);
        k.lamp([x, 6.0, -0.5], '#ffd9a4', 11, 13, [0, -1, 0], 75);
      }
    });
  }
  for (const x of [-25, 51]) for (const [ff, dir] of [[f, -s], [s * 57.5, s]] as const) X.onFace(k, 'z', ff, dir, x, 0, () => X.frame(k, 2, 2.6, { metal: P.steelDark, sill: P.concDark, light: X.AMBER }, true));
}

function yard(k: Kit): void {
  const m = k.m, s = 1, hex = X.CYAN;
  for (const [x0, x1] of [[-58, -38], [-13, 13], [28, 42]] as const) {
    const w = x1 - x0, c = (x0 + x1) / 2;
    X.onFace(k, 'z', s * 61.5, -s, c, 0, () => {
      for (let x = -w / 2 + 1.2; x < w / 2; x += 3) m.box(x - 0.16, 0, 0, x + 0.16, 6.5, 0.22, P.concS2, 0.04);
      m.box(-w / 2 - 0.1, 6.3, -1.6, w / 2 + 0.1, 6.7, 0.2, P.concS2, 0.05);
      k.decal(hazard(k), [0, 0.5, 0.23], 0, w - 0.4, 0.5, '#ffffff', 0, 0.5);
      k.glowBox(-w / 2 + 0.4, 5.6, 0.02, w / 2 - 0.4, 5.7, 0.05, hex, 6);
      k.stripLamps([-w / 2 + 1, 5.2, 1.1], [w / 2 - 1, 5.2, 1.1], hex, 5, 11, 4);
      const t = k.text(c < -20 ? 'RAIL' : c < 10 ? 'AVENUE' : 'SPIRE', { color: '#ffffff', px: 220, spacing: '10px', arrow: 1 });
      k.decal(t.uv, [0, 3.4, 0.232], 0, 2.1 * t.ratio * 0.9, 2.1, '#f2ead8', 0, 0.4);
    });
  }
  for (const [x, z] of [[-25, 60], [51, 60]] as const) k.m.at(x, 0, s * z, () => gabion(k, 1, 3, 6), Math.PI / 2);
  for (const x of [-39, 39]) k.m.at(x, 0, s * 68.5, () => jersey(k, 6, 1.2, 1, false), Math.PI / 2);
  // Depot: roller doors, roof plant, signs.
  for (const q of [-1, 1]) {
    for (const z of [66.5, 71.5, 76.5]) X.onFace(k, 'x', q * 3, q, s * z, 0, () => {
      m.box(-1.8, 0, 0, 1.8, 3.0, 0.05, P.corrBlue, 0.01);
      m.box(-2.0, 0, 0, -1.8, 3.1, 0.14, P.steelDark, 0.02);
      m.box(1.8, 0, 0, 2.0, 3.1, 0.14, P.steelDark, 0.02);
      m.box(-2.0, 3.0, 0, 2.0, 3.1, 0.2, P.steelDark, 0.02);
      const t = k.text(String(Math.round((z - 61.5) / 5)), { color: '#ffffff', px: 220 });
      k.decal(t.uv, [0, 1.6, 0.06], 0, 1.1, 1.4, '#f2ead8', 0, 0.5);
    });
    conduit(k, 'x', q * 3, q, s * 64, s * 79, 3.4, hex);
  }
  for (const z of [66, 70, 74, 78]) {
    m.box(-1.4, 4, s * z - 1, 1.4, 4.9, s * z + 1, P.corrGrey, 0.06);
    m.rod([0, 4.9, s * z], [0, 5.1, s * z], 0.7, P.black, 18);
  }
  // End wall.
  for (let x = -58; x <= 58; x += 5.8) X.onFace(k, 'z', s * 80, -s, x, 0, () => {
    m.box(-0.45, 0, 0, 0.45, 11.6, 0.3, P.concS2, 0.05);
  });
  for (const [x0, x1] of [[-60, -20], [20, 60]] as const) conduit(k, 'z', s * 80, -s, x0 + 0.4, x1 - 0.4, 6, hex, 7, 0.3);
  m.box(-66, 11.8, s * 79.65, 66, 12.2, s * 84.2, P.concS2, 0.06);
  const t = k.text('UEFC  NINTH LINE', { color: '#ffffff', px: 240, weight: 800, spacing: '10px' });
  k.decal(t.uv, [-30, 8.8, s * 79.99], Math.PI, 16, 16 / t.ratio, '#f2ead8', 0, 0.4);
  k.decal(roundel(k), [30, 8.4, s * 79.99], Math.PI, 5, 5, '#1f56c4', 0, 0.4);
  // Pad.
  const pad = k.atlas.add('pad', 512, 512, (g) => {
    g.strokeStyle = '#fff';
    g.lineWidth = 14;
    g.strokeRect(14, 14, 484, 484);
    g.beginPath();
    g.arc(256, 256, 180, 0, 6.3);
    g.stroke();
    g.font = '800 220px "Barlow Condensed", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText('09', 256, 270);
  });
  k.floorDecal(pad, 27, s * 74, 10, 8, 0, '#f6c23a', 0.013, 0.5);
  for (const x of [22, 24.5, 27, 29.5, 32]) for (const z of [70, 78]) {
    k.glowBox(x - 0.08, 0, s * z - 0.08, x + 0.08, 0.06, s * z + 0.08, hex, 14, 0.1);
    if (x === 22 || x === 27 || x === 32) k.lamp([x, 0.5, s * z], hex, 1.6, 6);
  }
}

export function yards(k: Kit): void {
  eastYard(k, 1);
  lineWall(k);
  yard(k);
  eastYard(k, -1);
  // The old black wall used this many throws; everything built after it depends on them.
  skip(k, 5848);
  zeroSpawn(k);
}
