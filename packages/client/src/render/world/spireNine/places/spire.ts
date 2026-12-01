import { mat, type Mat, type V3 } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { gabion, hazard, slabs } from './avenue';
import { conduit } from './houses';
import { P } from './paint';
import * as X from './props';
import { unseen } from './zero';

/** East lane: the unfinished tower, its scaffold, the crane. */

const X0 = 22, X1 = 50;

function columns(k: Kit): void {
  const m = k.m;
  const cols: [number, number][] = [];
  for (let z = -19.5; z <= 19.5; z += 3) cols.push([X0, z], [X1, z]);
  for (let x = 25.5; x <= 46.5; x += 3) cols.push([x, -20], [x, 20]);
  let n = 1;
  for (const [x, z] of cols) {
    const zero = z < -2;
    m.box(x - 0.56, 0, z - 0.56, x + 0.56, 0.28, z + 0.56, P.steelDark, 0.03);
    for (const y of [4.0, 8.5]) m.box(x - 0.54, y - 0.12, z - 0.54, x + 0.54, y, z + 0.54, P.steelDark, 0.02);
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(x + a * 0.52, 0.28, z + b * 0.52, x + a * 0.44, 1.5, z + b * 0.44, zero ? P.black : P.yellow, 0.01);
    if (!zero) {
      const t = k.text(String(n).padStart(2, '0'), { color: '#2a2723', px: 120 });
      if (x === X0) k.decal(t.uv, [x - 0.505, 2.3, z], -Math.PI / 2, 0.7, 0.56, '#ffffff', 0, 0.5);
      if (z === 20) k.decal(t.uv, [x, 2.3, z + 0.505], 0, 0.7, 0.56, '#ffffff', 0, 0.5);
    }
    n++;
    // Upper run, to the bare tops with starter bars.
    m.box(x - 0.5, 13.5, z - 0.5, x + 0.5, 96, z + 0.5, P.concMid, 0.04);
    for (let i = 0; i < 4; i++) m.rod([x + (i % 2 ? 0.3 : -0.3), 96, z + (i < 2 ? 0.3 : -0.3)], [x + (i % 2 ? 0.34 : -0.34), 97.2, z + (i < 2 ? 0.3 : -0.3)], 0.03, P.rust, 4, 0.03, false);
  }
}

/** Lit work floors above the playable ones. */
/** The first floor nobody gets to: high enough over the third for someone to stand on the site cabins there. */
const UP = 14.4;

/** Cloth on one storey of the tower, both sides of it. */
function sheet(m: Kit['m'], a: V3, b: V3, p: Mat): void {
  const y = a[1] + 4;
  m.quad(a, b, [b[0], y, b[2]], [a[0], y, a[2]], p);
  m.quad(b, a, [a[0], y, a[2]], [b[0], y, b[2]], p);
}

function upper(k: Kit): void {
  const m = k.m;
  for (let y = UP, i = 0; y <= 85; y += 4.5, i++) {
    const open = i % 3 === 2 ? 8 : 0;
    m.box(21.5, y - 0.5, -20.5, 50.5 - open, y, 20.5, P.slab, 0.04);
    m.box(21.3, y - 0.62, -20.7, 21.6, y + 0.06, 20.7, P.steelDark, 0.02);
    m.box(21.3, y - 0.62, 20.4, 50.6 - open, y + 0.06, 20.7, P.steelDark, 0.02);
    m.box(21.3, y - 0.62, -20.7, 50.6 - open, y + 0.06, -20.4, P.steelDark, 0.02);
    // The storey over the third floor is shut all round: sheeting wherever there is no glass (nobody gets in).
    if (i === 0) {
      for (let z = -20; z < 20; z += 2.5) sheet(m, [50.5, y, z], [50.5, y, z + 2.5], z < 0 ? P.clothOrange : P.clothTeal);
      for (const s of [1, -1]) for (let x = 42; x < 50; x += 2) sheet(m, [x, y, s * 20.45], [x + 2, y, s * 20.45], s < 0 ? P.clothOrange : P.clothTeal);
    }
    if (i === 0) for (const s of [1, -1]) {
      sheet(m, [21.35, y, s * 3.55], [21.35, y, s * 4], P.clothTeal);
      sheet(m, [21.35, y, s * 19.5], [21.35, y, s * 20.45], P.clothTeal);
      sheet(m, [21.35, y, s * 20.45], [22, y, s * 20.45], P.clothTeal);
      sheet(m, [50.5, y, s * 20], [50.5, y, s * 20.45], P.clothTeal);
      sheet(m, [50, y, s * 20.45], [50.5, y, s * 20.45], P.clothTeal);
    }
    // Work lights: warm in the south bays, red in the north ones.
    const glassed = y < 58;
    for (const z of [-17, -12, -7, 7, 12, 17]) {
      const dead = k.r() < (z < 0 ? 0.45 : 0.18);
      if (dead) continue;
      const hex = z < 0 ? (k.r() < 0.7 ? '#ff4a38' : '#ffb070') : k.r() < 0.75 ? '#ffc37a' : '#9fe4ff';
      k.glowBox(24, y - 0.62, z - 0.07, 28.5, y - 0.55, z + 0.07, hex, 9);
      k.glowBox(43, y - 0.62, z - 0.07, 48, y - 0.55, z + 0.07, hex, 8);
      if (y < 34) k.lamp([26, y - 1.2, z], hex, z < 0 ? 7 : 12, 14);
    }
    if (!glassed) {
      // Safety nets and orange sheeting on the unglazed floors.
      for (const z of [-14, 2, 13]) if (k.r() < 0.55) m.quad([21.25, y - 4.2, z - 2.4], [21.25, y - 4.2, z + 2.6], [21.25, y - 0.6, z + 2.6], [21.25, y - 0.6, z - 2.4], k.r() < 0.5 ? P.clothOrange : P.clothTeal);
    }
  }
  // Curtain wall from the fourth floor to 58 m: panes and mullions.
  for (const s of [1, -1]) {
    for (let y = UP; y < 58; y += 4.5) for (let i = 0; i < 5; i++) {
      const za = s * (4 + i * 3.1), zb = s * (4 + (i + 1) * 3.1);
      if (k.r() < (s < 0 ? 0.3 : 0.05)) {
        // A missing pane on the shut storey has sheeting in it.
        if (y < 15) sheet(m, [21.35, y, za], [21.35, y, zb], s < 0 ? P.clothOrange : P.clothTeal);
        continue;
      }
      k.glassQuad(s > 0 ? [[21.35, y + 0.1, za], [21.35, y + 0.1, zb], [21.35, y + 3.9, zb], [21.35, y + 3.9, za]] : [[21.35, y + 0.1, zb], [21.35, y + 0.1, za], [21.35, y + 3.9, za], [21.35, y + 3.9, zb]], k.r() < 0.8 ? '#6fc6d8' : '#ffd9a0', 0.16 + k.r() * 0.12);
    }
    for (let i = 0; i <= 5; i++) m.box(21.2, UP, s * (4 + i * 3.1) - 0.07, 21.42, 58.9, s * (4 + i * 3.1) + 0.07, P.cladDark, 0.02);
    for (let y = UP + 2.2; y < 58; y += 4.5) m.box(21.24, y - 0.05, s * 4, 21.4, y + 0.05, s * 19.5, P.cladDark, 0.01);
    for (let y = UP; y < 47; y += 4.5) for (let x = 22; x < 42; x += 4) {
      if (k.r() < (s < 0 ? 0.35 : 0.06)) {
        if (y < 15) sheet(m, [x, y, s * 20.45], [x + 4, y, s * 20.45], s < 0 ? P.clothOrange : P.clothTeal);
        continue;
      }
      k.glassQuad([[x + 0.1, y + 0.1, s * 20.6], [x + 3.9, y + 0.1, s * 20.6], [x + 3.9, y + 3.9, s * 20.6], [x + 0.1, y + 3.9, s * 20.6]], '#6fc6d8', 0.16 + k.r() * 0.1);
      m.box(x - 0.07, y, s * 20.5, x + 0.07, y + 4.5, s * 20.72, P.cladDark, 0.02);
    }
  }
  // The tower's own name, two storeys high, read from the avenue.
  const nine = k.text('IX', { glow: true, color: '#ffb35a', px: 260, weight: 800, spacing: '10px' });
  k.neon(nine.uv, [29.9, 94, 0], -Math.PI / 2, 13 * nine.ratio * 0.62, 13, 5);
  for (const s of [-1, 1]) k.neon(nine.uv, [35.5, 94.5, s * 4.1], s > 0 ? 0 : Math.PI, 8.4, 12, 5);
  // Tall picture wall on its west face.
  m.box(20.7, 15, -3.6, 21.2, 46, 3.6, P.screen, 0.1);
  k.holo([20.62, 38.5, 0], -Math.PI / 2, 6.8, 13.4, '#ffa63a', 1.15, 0);
  k.holo([20.62, 24, 0], -Math.PI / 2, 6.8, 14.4, '#27b6ff', 1.1, 1);
  const sp = k.text('SPIRE NINE', { vertical: true, glow: true, color: '#fff0d8', px: 150 });
  k.neon(sp.uv, [20.58, 24.6, 0], -Math.PI / 2, 12.5 * sp.ratio, 12.5, 2.6);
  for (const y of [18, 24, 30]) k.lamp([17, y, 0], '#49b8ff', 70, 30);
  k.lamp([17, 36, 0], '#ffa63a', 70, 32);
  for (const z of [-3.7, 3.7]) k.glowBar([20.6, 15, z], [20.6, 46, z], 0.07, X.AMBER, 8);
}

function playable(k: Kit): void {
  const m = k.m;
  // Lobby floor: polished stone with brass lines.
  k.ground.box(21.6, 0, -20.4, 50.4, 0.012, 20.4, mat(L.paver, '#b7aea2', 0.8, 0.3), 0);
  for (const x of [25.5, 46.5]) k.ground.box(x - 0.05, 0.01, -20, x + 0.05, 0.018, 20, P.bronze, 0);
  for (const z of [-10.5, 10.5]) k.ground.box(21.6, 0.01, z - 0.05, 50.4, 0.018, z + 0.05, P.bronze, 0);
  // Ceilings: light tracks over both halves.
  for (const [y, p] of [[3.96, 9], [8.46, 8]] as const) for (const z of [-17.5, -10, -1.5 - 4, 5.5, 10, 17.5]) for (const x of [24.6, 28, 43, 47]) {
    if (y > 5 && x > 41 && Math.abs(z) < 11) continue;
    const zero = z < 0;
    if (zero && (x * 7 + z * 3) % 5 > 2.4) continue;
    const hex = zero ? '#ff3a3a' : '#cfe6ff';
    k.glowBox(x - 1.1, y - 0.03, z - 0.06, x + 1.1, y + 0.03, z + 0.06, hex, zero ? 7 : 13);
    m.box(x - 1.2, y + 0.02, z - 0.1, x + 1.2, y + 0.06, z + 0.1, P.steelDark, 0.01);
    k.lamp([x, y - 0.5, z], hex, zero ? 4 : p, 11);
  }
  // Core: clad to the second floor with stone and bronze, lift doors, level numbers.
  for (const s of [1, -1]) {
    const zero = s < 0;
    for (const [y, f] of [[0, '1'], [4.5, '2'], [9, '3']] as const) {
      X.onFace(k, 'z', s * 4, s, 35.5, y, () => {
        m.box(-5.45, 0.02, 0, 5.45, 3.6, 0.04, y < 4 ? (zero ? mat(L.tile, '#4b4550') : P.tileTeal) : P.concMid, 0.01);
        for (const x of [-3.2, 0, 3.2]) {
          m.box(x - 1.05, 0, 0.02, x + 1.05, 2.75, 0.14, P.bronze, 0.03);
          m.box(x - 0.9, 0, 0.1, x - 0.01, 2.6, 0.17, P.cladWhite, 0.01);
          m.box(x + 0.01, 0, 0.1, x + 0.9, 2.6, 0.17, P.cladWhite, 0.01);
          k.glowBox(x - 0.3, 2.85, 0.1, x + 0.3, 2.92, 0.16, zero ? X.CRIMSON : X.AMBER, 10);
          k.lamp([x, 2.6, 0.9], zero ? X.CRIMSON : X.AMBER, zero ? 1.6 : 2.6, 7);
        }
        const t = k.text(`L${f}`, { color: '#ffffff', px: 200 });
        k.decal(t.uv, [4.75, 1.7, 0.06], 0, 1.0, 0.95, zero ? '#ff5a5a' : '#ffd9a0', 0, 0.7);
      });
    }
    X.onFace(k, 'x', 30, -1, s * 2, 0, () => m.box(-1.95, 0.02, 0, 1.95, 3.6, 0.04, zero ? mat(L.tile, '#4b4550') : P.tileTeal, 0.01));
  }
  X.onFace(k, 'x', 30, -1, 0, 1.75, () => X.marquee(k, 'SPIRE NINE', X.AMBER, 0.9, { spacing: '10px', power: 5, kk: 5.5 }));
  X.onFace(k, 'x', 30, -1, 0, 6.5, () => {
    k.holo([0, 0, 0.2], 0, 5.6, 2.2, '#35c6ff', 1.2, 0);
    k.lamp([0, 0, 1.4], '#35c6ff', 5, 11);
  });
  X.onFace(k, 'x', 30, -1, 0, 10.6, () => {
    const t = k.text('LEVEL 03', { color: '#ffffff', px: 200, spacing: '8px' });
    k.decal(t.uv, [0, 0, 0.03], 0, 6, 6 / t.ratio, '#f2b34a', 0, 0.35);
  });
  X.onFace(k, 'x', 41, 1, 0, 10.6, () => {
    const t = k.text('LEVEL 03', { color: '#ffffff', px: 200, spacing: '8px' });
    k.decal(t.uv, [0, 0, 0.03], 0, 6, 6 / t.ratio, '#f2b34a', 0, 0.35);
  });
  for (const s of [1, -1] as const) {
    const zero = s < 0, edge = zero ? X.CRIMSON : X.CYAN;
    k.m.at(28, 0, s * 7, () => X.stairs(k, 3, 12, 4.5, P.treadDark, edge), Math.PI / 2);
    k.m.at(44, 4.5, s * 12, () => X.stairs(k, 3, 12, 4.5, P.treadDark, edge), -Math.PI / 2);
    k.m.at(51.25, 0, s * 26, () => X.stairs(k, 2.1, 8, 4.5, P.treadDark, edge), s > 0 ? Math.PI : 0);
    conduit(k, 'z', s * 20.5, s, 23, 49, 4.1, zero ? X.CRIMSON : X.CYAN);
    // Second-floor glass, framed.
    for (let i = 0; i < 5; i++) {
      const za = s * (4 + i * 3.1), zb = s * (4 + (i + 1) * 3.1);
      for (const x of [21.18, 21.52]) k.glassQuad([[x, 4.5, za], [x, 4.5, zb], [x, 9, zb], [x, 9, za]], '#7fd0e0', 0.07);
      m.box(21.12, 4.45, zb - 0.06, 21.58, 9, zb + 0.06, P.cladDark, 0.02);
    }
    m.box(21.12, 4.45, s * 4 - 0.06, 21.58, 9, s * 4 + 0.06, P.cladDark, 0.02);
    m.box(21.12, 4.4, s * 4, 21.58, 4.56, s * 19.5, P.bronze, 0.02);
    m.box(21.12, 8.86, s * 4, 21.58, 9.02, s * 19.5, P.bronze, 0.02);
    m.box(21.2, 6.7, s * 4, 21.5, 6.78, s * 19.5, P.cladDark, 0.01);
    // Lobby: tiled wall with a wave of light, desk, second wall.
    k.m.at(26.5, 0, s * 14.2, () => {
      m.box(-4, 0, -0.2, 4, 3, 0.2, zero ? mat(L.tile, '#50484f') : P.tileCream, 0.02);
      for (const q of [-1, 1]) {
        k.holo([0, 1.6, q * 0.215], q > 0 ? 0 : Math.PI, 7.2, 1.8, zero ? '#ff2440' : '#ffb04a', 1.2, 1);
        k.lamp([0, 1.6, q * 1.3], zero ? X.CRIMSON : X.AMBER, zero ? 3 : 5, 10);
        m.box(-4, 2.86, q * 0.2, 4, 3.0, q * 0.26, P.bronze, 0.01);
      }
    });
    k.m.at(45, 0, s * 15.2, () => {
      m.box(-4.5, 0, -0.2, 4.5, 3, 0.2, zero ? P.concN : P.plasterTeal, 0.02);
      const t = k.text('LEVELS 1 TO 90', { color: '#fff4de', px: 130, spacing: '6px', sub: 'HOMES   GARDENS   SKY' });
      for (const q of [-1, 1]) k.decal(t.uv, [0, 1.75, q * 0.215], q > 0 ? 0 : Math.PI, 5.6, 5.6 / t.ratio, zero ? '#b08a90' : '#ffffff', 0, zero ? 0.05 : 0.4);
    });
    k.m.at(43, 0, s * 5.6, () => {
      m.box(-2, 0, -0.6, 2, 1.0, 0.6, P.wood, 0.03);
      m.box(-2.05, 1.0, -0.65, 2.05, 1.1, 0.65, P.bronze, 0.02);
      k.glowBox(-1.9, 0.08, 0.6, 1.9, 0.12, 0.62, zero ? X.CRIMSON : X.AMBER, 10);
      k.glowBox(-1.9, 0.08, -0.62, 1.9, 0.12, -0.6, zero ? X.CRIMSON : X.AMBER, 10);
      k.lamp([0, 0.4, 1.2], zero ? X.CRIMSON : X.AMBER, 2, 6);
    });
    // Stud walls: boarded on one side, open ribs on the other.
    for (const [x0, x1, z, h] of [[22.5, 33, 16.15, 4], [36, 49.5, 15.15, 4]] as const) {
      for (let x = x0; x < x1 - 0.1; x += 1.2) m.box(x + 0.01, 4.5, s * z - 0.02, Math.min(x1, x + 1.2) - 0.01, 8.5, s * z + 0.02, zero ? P.plasterGrey : mat(L.plaster, '#cfc8b6', 1, 0.6), 0.005);
      for (let x = x0; x <= x1 + 0.01; x += 0.6) for (const q of [-1, 1]) m.box(x - 0.03, 4.5, s * z + q * 0.03, x + 0.03, 4.5 + h, s * z + q * 0.15, P.steel, 0.005);
      for (const y of [4.5, 6.4, 8.42]) for (const q of [-1, 1]) m.box(x0, y, s * z + q * 0.03, x1, y + 0.08, s * z + q * 0.15, P.steel, 0.005);
    }
    k.m.at(45, 4.5, s * 3, () => (zero ? slabs(k, 2, 1.2, 2) : crate(k, 2, 1.2, 2)));
    // Site cabins on the third floor.
    for (const [x0, x1, z0, z1, hex] of [[22.5, 31, 13, 15.5, '#1f8b8a'], [31, 38, 17, 19.5, '#e0a32a'], [38, 49.5, 13, 15.5, '#c8412b']] as const) cabin(k, (x0 + x1) / 2, 9, s * (z0 + z1) / 2, x1 - x0, 2.8, 2.5, zero, hex);
    k.m.at(27.2, 9, s * 6, () => pallet(k, 2.4, 1.2, 4, zero));
    // Hoarding on the walk beside the tower: site store with posters.
    k.m.at(19, 0, s * 9, () => hoarding(k, zero));
    // Scaffold braces and nets.
    for (let z = 0; z < 18; z += 6) for (const [y0, y1] of [[0.1, 4.3], [4.5, 8.8]] as const) m.rod([52.4, y0, s * z], [52.4, y1, s * (z + 6)], 0.035, P.ochre, 6);
    for (const y of [5.5, 5.0, 9.5]) m.rod([52.42, y, 0], [52.42, y, s * 18], 0.03, P.ochre, 6);
    for (let z = 0; z <= 18; z += 1.5) m.box(50.6, 4.27, s * z - 0.06, 52.4, 4.3, s * z + 0.06, P.steelDark, 0);
    if (zero) {
      for (const z of [-19.5, -10.5, -4.5]) X.onFace(k, 'x', 21.5, -1, z, 0, () => X.growth(k, 0.7, 4, 10, 0.4));
      X.tendril(k, [[20.5, 0.1, -21.5], [21, 3, -20.6], [21.1, 7, -18], [21.2, 12, -15], [20.9, 20, -12], [20.9, 30, -6], [21, 42, -8], [21, 56, -14]], 0.3);
      X.tendril(k, [[48, 0.1, -23], [49.5, 5, -21], [50.8, 11, -18], [51, 20, -12], [51, 34, -8]], 0.26);
      X.tendril(k, [[30, 0.1, -22.5], [31, 5, -21], [33, 12, -20.9], [36, 22, -21], [33, 36, -21], [36, 52, -21]], 0.28);
      // Not over the open floors: what hangs there hides whoever stands behind it.
      for (const [x, y] of [[31, 5], [34, 14], [35, 24], [34, 40]] as const) {
        const grow = (): void => X.onFace(k, 'z', -20.7, -1, x, y, () => X.growth(k, 5, 6, 12, 0.7));
        if (y < 13) unseen(k, grow);
        else grow();
      }
    } else {
      // Plants have moved into the south floors.
      k.ivy(20.5, 5.2, 9, 22, 33, 'z', 1, 0.5, X.GREEN, true);
      k.ivy(20.5, 0.3, 4.4, 47, 50.4, 'z', 1, 0.6, X.GREEN);
      for (const [x, z] of [[23.5, 19.3], [26.5, 19.2], [46, 19.2], [48.6, 18.8]] as const) for (let i = 0; i < 3; i++) k.leafCloud([x + (k.r() - 0.5), 9.2, z + (k.r() - 0.5) * 0.6], 0.5, 60, i ? X.GREEN : X.BLOSSOM, 0.14, 0.6, 0.1);
      k.thin = 7;
      k.tree(48.4, 9, 17.6, 4.2, 1.3, X.BLOSSOM, 0.8);
      k.thin = 1;
    }
  }
  // Scaffold decks: boards.
  for (const y of [4.5, 9.0]) for (let i = 0; i < 6; i++) m.box(50.55 + i * 0.325, y - 0.06, -18, 50.55 + i * 0.325 + 0.3, y + 0.015, 18, P.woodGrey, 0.01);
  for (let z = -18; z <= 18; z += 6) {
    m.rod([52.4, 0, z], [52.4, 10.2, z], 0.1, P.ochre, 8);
    m.rod([50.7, 4.4, z], [52.4, 4.4, z], 0.04, P.ochre, 6);
    m.rod([50.7, 8.9, z], [52.4, 8.9, z], 0.04, P.ochre, 6);
  }
  for (let z = -15; z <= 15; z += 6) {
    k.glowBox(52.2, 8.5, z - 0.3, 52.35, 8.65, z + 0.3, z < 0 ? X.CRIMSON : X.AMBER, 10);
    k.lamp([52.6, 8.2, z], z < 0 ? X.CRIMSON : X.AMBER, z < 0 ? 4 : 7, 12);
  }
}

export function crate(k: Kit, w: number, h: number, d: number): void {
  const m = k.m;
  m.box(-w / 2 + 0.05, 0.05, -d / 2 + 0.05, w / 2 - 0.05, h - 0.05, d / 2 - 0.05, P.wood, 0.02);
  for (const x of [-1, 1]) for (const z of [-1, 1]) m.box(x * w * 0.5, 0, z * d * 0.5, x * (w * 0.5 - 0.14), h, z * (d * 0.5 - 0.14), P.woodGrey, 0.02);
  for (const y of [0, h - 0.14]) for (const s of [-1, 1]) {
    m.box(-w / 2, y, s * d * 0.5, w / 2, y + 0.14, s * (d * 0.5 - 0.1), P.woodGrey, 0.02);
    m.box(s * w * 0.5, y, -d / 2, s * (w * 0.5 - 0.1), y + 0.14, d / 2, P.woodGrey, 0.02);
  }
  const t = k.text('UEFC  SUPPLY', { color: '#24364e', px: 90 });
  for (const s of [-1, 1]) k.decal(t.uv, [0, h * 0.5, s * (d / 2 - 0.04)], s > 0 ? 0 : Math.PI, w * 0.6, (w * 0.6) / t.ratio, '#ffffff', 0, 0.5);
}

/** Steel stacked on timber, w x h x len. */
export function pallet(k: Kit, w: number, h: number, len: number, zero: boolean): void {
  const m = k.m;
  for (const z of [-len * 0.35, 0, len * 0.35]) m.box(-w / 2, 0, z - 0.1, w / 2, 0.14, z + 0.1, P.woodGrey, 0.01);
  m.box(-w / 2 + 0.06, 0.14, -len / 2 + 0.06, w / 2 - 0.06, h - 0.2, len / 2 - 0.06, P.steelDark, 0.02);
  const n = Math.round(w / 0.3);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) / n) * w;
    X.ibeam(k, [x, h - 0.12, -len / 2], [x, h - 0.12, len / 2], (w / n) * 0.92, 0.24, zero ? P.rust : P.ochre);
    for (let y = 0.28; y < h - 0.3; y += 0.28) X.ibeam(k, [x, y, -len / 2 + (i % 2) * 0.04], [x, y, len / 2 - (i % 2) * 0.04], (w / n) * 0.92, 0.26, zero ? P.rust : P.ochre);
  }
}

/** Steel stacked along x, len x h x d. */
export function steelPile(k: Kit, len: number, h: number, d: number, zero: boolean): void {
  k.m.at(0, 0, 0, () => pallet(k, d, h, len, zero), Math.PI / 2);
}

/** Portable site cabin, standing on y, w along x. */
export function cabin(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, zero: boolean, hex: string): void {
  const m = k.m;
  k.m.at(x, y, z, () => {
    const p = zero ? P.corrBlack : mat(L.corrugated, hex);
    m.box(-w / 2 + 0.05, 0.12, -d / 2 + 0.05, w / 2 - 0.05, h - 0.12, d / 2 - 0.05, p, 0.02);
    for (const yy of [0, h - 0.16]) m.box(-w / 2, yy, -d / 2, w / 2, yy + 0.16, d / 2, P.steelDark, 0.03);
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * w * 0.5, 0, b * d * 0.5, a * (w * 0.5 - 0.16), h, b * (d * 0.5 - 0.16), P.steelDark, 0.02);
    const n = Math.max(2, Math.round(w / 2.6));
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const xx = -w / 2 + ((i + 0.5) / n) * w, f = s * (d / 2 - 0.05);
      if ((i + (s > 0 ? 0 : 1)) % 3 === 1) {
        m.box(xx - 0.5, 0.12, f, xx + 0.5, 2.2, f + s * 0.05, P.cladWhite, 0.02);
        m.box(xx - 0.3, 1.4, f, xx + 0.3, 2.0, f + s * 0.06, mat(L.clad, '#12161c', 0.3), 0.01);
      } else {
        m.box(xx - 0.78, 1.0, f, xx + 0.78, 2.1, f + s * 0.045, P.cladWhite, 0.02);
        k.window([xx, 1.55, f + s * 0.052], s > 0 ? 0 : Math.PI, 1.4, 0.95, zero ? 0.15 : 0.85, zero ? '#ff3040' : '#ffcf8a');
        if (!zero) k.lamp([xx, 1.5, f + s * 0.8], '#ffcf8a', 1.8, 7);
      }
    }
    m.box(-w * 0.3, h, -0.3, -w * 0.3 + 0.8, h + 0.3, 0.3, P.white, 0.03);
    if (zero) k.m.at(0, 0, d / 2, () => X.growth(k, w * 0.8, h * 0.8, 10, 0.3));
  });
}

/** Site store on the walk, 4 x 2.5 x 2. */
function hoarding(k: Kit, zero: boolean): void {
  const m = k.m;
  if (zero) {
    k.m.at(0, 0, 0, () => slabs(k, 2, 2.5, 4), Math.PI / 2);
    return;
  }
  m.box(-2, 0, -1, 2, 2.4, 1, mat(L.wood, '#1f8f88', 1, 1), 0.03);
  m.box(-2.05, 2.38, -1.05, 2.05, 2.5, 1.05, P.steelDark, 0.02);
  const a = k.text('SPIRE NINE', { color: '#fff6e0', px: 150, sub: 'A CITY IN ONE TOWER' });
  const b = k.text('HARD HATS', { color: '#17161a', bg: '#f5b81f', px: 120, sub: 'BEYOND THIS POINT' });
  for (const s of [-1, 1]) {
    k.decal(a.uv, [s * -0.3, 1.5, s * 1.012], s > 0 ? 0 : Math.PI, 2.6, 2.6 / a.ratio, '#ffe1a8', 0, 0.6);
    k.decal(b.uv, [s * 1.45, 0.75, s * 1.012], s > 0 ? 0 : Math.PI, 0.9, 0.9 / b.ratio, '#ffffff', 0, 0.8);
    k.decal(hazard(k), [0, 0.2, s * 1.013], s > 0 ? 0 : Math.PI, 3.9, 0.3, '#ffffff', 0, 0.5);
  }
  void gabion;
}

function craneTop(k: Kit): void {
  const m = k.m;
  // Core above the roof of the solid part, with formwork at its top.
  m.box(29.8, 100, -4.2, 41.2, 104.2, 4.2, P.ochre, 0.1);
  for (let y = 31; y < 100; y += 4.5) m.box(29.94, y, -4.06, 41.06, y + 0.2, 4.06, P.steelDark, 0.02);
  for (const s of [-1, 1]) for (let x = 30.5; x < 41; x += 1.7) m.rod([x, 104, s * 4.1], [x, 106, s * 4.1], 0.04, P.rust, 5);
  X.truss(k, [36, 104, 0], [36, 130, 0], 2.8, 2.8, P.yellow, 2.8, 0.26);
  X.truss(k, [37.5, 127, 0], [62, 127, 0], 1.8, 1.8, P.yellow, 2.0, 0.2);
  X.truss(k, [34.5, 127, 0], [20, 122, 0], 1.5, 1.5, P.yellow, 1.7, 0.18);
  m.box(56, 121, -2, 62, 126, 2, P.concDark, 0.15);
  m.box(34, 125, -2.4, 38, 128.6, -0.6, P.cladTeal, 0.1);
  k.glowBox(33.95, 126.4, -2.2, 34, 127.8, -0.8, '#ffdca0', 6);
  m.frustum(36, 130, 0, 2.6, 2.6, 138, 0.5, 0.5, P.yellow);
  for (const z of [-0.6, 0.6]) {
    m.rod([36, 137.5, z], [61, 128, z], 0.06, P.black, 5);
    m.rod([36, 137.5, z], [24, 123.6, z], 0.06, P.black, 5);
  }
  for (const [x, y, z] of [[20, 122, 0.5], [20.4, 122.3, -0.5], [21, 122.6, 0]] as V3[]) m.tube([[x, y, z], [x - 1, y - 5, z * 2], [x - 0.4, y - 14, z * 3], [x - 0.8, y - 22 - z * 5, z * 2]], 0.05, P.black, 5);
  for (const [x, y] of [[36, 138.4], [61.6, 128.4], [20.2, 122.8]] as const) {
    k.glowBox(x - 0.4, y - 0.2, -0.4, x + 0.4, y + 0.5, 0.4, '#ff2410', 22, 0.2);
  }
  // The crane's foot in the yard: grillage, ballast, and the base of a mast.
  m.box(52.5, 0, -2, 60, 0.5, 2, P.concMid, 0.06);
  for (const x of [53.1, 55, 57.5, 59.4]) m.box(x - 0.35, 0.5, -1.95, x + 0.35, 2.6, 1.95, x === 55 || x === 57.5 ? P.ochre : P.concMid, 0.06);
  for (const z of [-1.5, 0, 1.5]) m.box(52.6, 2.5, z - 0.4, 59.9, 3.2, z + 0.4, P.ochre, 0.05);
  m.box(53.3, 0.5, -1.6, 59.6, 2.55, 1.6, P.steelDark, 0.04);
  for (const s of [-1, 1]) {
    k.decal(hazard(k), [56.2, 2.85, s * 2.01], s > 0 ? 0 : Math.PI, 6.8, 0.5, '#ffffff', 0, 0.5);
    k.glowBox(52.45, 1.2, s * 1.6 - 0.12, 52.5, 1.5, s * 1.6 + 0.12, X.AMBER, 14, 0.2);
    k.lamp([51.8, 1.4, s * 1.6], X.AMBER, 4, 9);
  }
}

export function spire(k: Kit): void {
  columns(k);
  upper(k);
  playable(k);
  craneTop(k);
}
