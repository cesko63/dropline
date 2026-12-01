import { mat, type Mat } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { P } from './paint';
import * as X from './props';
import { unseen } from './zero';

/** West row: Transit Hall, the apartment blocks, the checkpoint offices, and the site huts. */

const metalS: X.FrameStyle = { metal: P.cladTeal, sill: P.concS2 };
const metalN: X.FrameStyle = { metal: P.black, sill: P.concDark };

function door(k: Kit, n: 'x' | 'z', f: number, dir: number, at: number, y: number, st: X.FrameStyle, light?: string): void {
  X.onFace(k, n, f, dir, at, y, () => X.frame(k, 2, 2.6, { ...st, light }, true));
}
function win(k: Kit, n: 'x' | 'z', f: number, dir: number, at: number, floor: number, st: X.FrameStyle, light?: string): void {
  X.onFace(k, n, f, dir, at, floor + 1, () => X.frame(k, 2.4, 1.6, { ...st, light }, false));
}

/** Cornice along a roof edge, outside the wall. */
function cornice(k: Kit, n: 'x' | 'z', f: number, dir: number, a0: number, a1: number, y: number, p: Mat, out = 0.32): void {
  const mid = (a0 + a1) / 2, len = Math.abs(a1 - a0);
  X.onFace(k, n, f, dir, mid, y, () => {
    const m = k.m;
    m.box(-len / 2, -0.5, 0, len / 2, -0.3, out * 0.45, p, 0.03);
    m.box(-len / 2 - 0.05, -0.3, 0, len / 2 + 0.05, 0.12, out, p, 0.04);
    m.box(-len / 2 - 0.05, 0.12, -0.3, len / 2 + 0.05, 0.18, out + 0.03, p, 0.03);
    const q = Math.round(len / 0.7);
    for (let i = 0; i < q; i++) m.cbox(-len / 2 + ((i + 0.5) / q) * len, -0.38, out * 0.6, 0.22, 0.18, out * 0.6, p, 0.02);
  });
}
function band(k: Kit, n: 'x' | 'z', f: number, dir: number, a0: number, a1: number, y: number, h: number, out: number, p: Mat): void {
  const mid = (a0 + a1) / 2, len = Math.abs(a1 - a0);
  X.onFace(k, n, f, dir, mid, y, () => k.m.box(-len / 2, 0, 0, len / 2, h, out, p, 0.02));
}
/** The light strip the layout puts along a face, as a real fitting. */
export function conduit(k: Kit, n: 'x' | 'z', f: number, dir: number, a0: number, a1: number, y: number, hex: string, kk = 6, h = 0.18): void {
  const mid = (a0 + a1) / 2, len = Math.abs(a1 - a0);
  X.onFace(k, n, f, dir, mid, y, () => {
    const m = k.m;
    m.box(-len / 2, -h * 0.9, 0, len / 2, -h * 0.45, 0.14, P.steelDark, 0.01);
    m.box(-len / 2, h * 0.45, 0, len / 2, h * 0.9, 0.14, P.steelDark, 0.01);
    k.glowBox(-len / 2, -h * 0.34, 0, len / 2, h * 0.34, 0.07, hex, kk);
    const q = Math.round(len / 2.4);
    for (let i = 0; i <= q; i++) m.cbox(-len / 2 + (i / q) * len, 0, 0.08, 0.1, h * 2, 0.17, P.steelDark, 0.01);
    k.stripLamps([-len / 2, 0, 0.6], [len / 2, 0, 0.6], hex, 1.9, 10, 3.2);
  });
}

function hall(k: Kit): void {
  const m = k.m;
  const x0 = -36, x1 = -18;
  // Avenue front.
  for (const z of [0]) door(k, 'x', x1, 1, z, 0, { metal: P.bronze, sill: P.concS2 }, X.AMBER);
  for (const z of [-5, 5]) win(k, 'x', x1, 1, z, 0, { metal: P.bronze, sill: P.concS2 }, X.AMBER);
  for (const z of [-8, -3, 3, 8]) win(k, 'x', x1, 1, z, 4, { metal: P.bronze, sill: P.concS2 });
  for (const z of [-7, 7]) door(k, 'x', x0, -1, z, 0, { metal: P.bronze, sill: P.concS2 }, X.AMBER);
  for (const z of [-3, 3]) win(k, 'x', x0, -1, z, 4, { metal: P.bronze, sill: P.concS2 });
  for (const s of [1, -1]) {
    door(k, 'z', s * 12, s, -22, 0, { metal: P.bronze, sill: P.concS2 }, X.AMBER);
    win(k, 'z', s * 12, s, -31, 0, { metal: P.bronze, sill: P.concS2 }, X.AMBER);
    win(k, 'z', s * 12, s, -26, 4, { metal: P.bronze, sill: P.concS2 });
    cornice(k, 'z', s * 12, s, x0, x1, 8, P.concMid);
    band(k, 'z', s * 12, s, x0, x1, 3.62, 0.26, 0.12, P.concMid);
  }
  cornice(k, 'x', x1, 1, -12, 12, 8, P.concMid, 0.32);
  cornice(k, 'x', x0, -1, -12, 12, 8, P.concMid);
  // Upright bronze fins between the windows, a deep band, the big name.
  for (const z of [-11.6, -10.6, -6, -5.6, -1.4, -0.6, 0.6, 1.4, 5.6, 6, 10.6, 11.6]) X.onFace(k, 'x', x1, 1, z, 3.7, () => m.box(-0.09, 0, 0, 0.09, 3.85, 0.26, P.bronze, 0.02));
  band(k, 'x', x1, 1, -12, 12, 3.6, 0.28, 0.34, P.concMid);
  for (const s of [1, -1]) conduit(k, 'x', x1, 1, s * 1.8, s * 11.5, 3.3, s > 0 ? X.CYAN : X.CRIMSON);
  X.onFace(k, 'x', x1, 1, 0, 7.28, () => X.marquee(k, 'TRANSIT HALL', X.AMBER, 1.0, { spacing: '22px', power: 5, kk: 5.5 }));
  // Glass canopy over the doors, held from above.
  X.onFace(k, 'x', x1, 1, 0, 3.2, () => {
    m.box(-3.1, 0, 0.05, 3.1, 0.12, 2.0, P.bronze, 0.03);
    m.box(-3.0, -0.06, 0.1, 3.0, 0, 1.9, P.cladWhite, 0.01);
    k.glowBox(-2.8, -0.075, 1.6, 2.8, -0.06, 1.68, X.AMBER, 16);
    k.glowBox(-2.8, -0.075, 0.5, 2.8, -0.06, 0.58, X.AMBER, 16);
    k.stripLamps([-2.4, -0.3, 1.2], [2.4, -0.3, 1.2], X.AMBER, 6, 12, 1.6);
    for (const s of [-2.6, 2.6]) m.rod([s, 0.1, 1.8], [s, 1.6, 0.05], 0.03, P.steelDark, 6);
    const l = k.text('LINE 9', { color: '#1c130a', bg: '#ffb84d', px: 90, spacing: '4px' });
    k.neon(l.uv, [0, 0.06, 2.01], 0, 0.5 * l.ratio, 0.22, 2.2);
  });
  for (const z of [-9.8, 9.8]) X.onFace(k, 'x', x1, 1, z, 2.6, () => X.wallLamp(k, X.AMBER, 12, 1.0));
  // A round clock over the concourse door.
  X.onFace(k, 'x', x1, 1, 0, 5.4, () => {
    m.rod([0, 0, 0.02], [0, 0, 0.2], 0.62, P.bronze, 28);
    m.rod([0, 0, 0.2], [0, 0, 0.22], 0.54, P.cladWhite, 28);
    for (let i = 0; i < 12; i++) m.bar([Math.sin(i * 0.5236) * 0.42, Math.cos(i * 0.5236) * 0.42, 0.23], [Math.sin(i * 0.5236) * 0.5, Math.cos(i * 0.5236) * 0.5, 0.23], 0.03, 0.02, P.black, 0);
    k.glowBar([0, 0, 0.24], [-0.22, 0.2, 0.24], 0.018, X.AMBER, 6);
    k.glowBar([0, 0, 0.24], [0.1, 0.4, 0.24], 0.013, X.AMBER, 6);
  });
  // Inside: polished floor, lit ceiling grid, boards, benches.
  k.ground.box(x0 + 0.5, 0, -11.5, x1 - 0.5, 0.012, 11.5, mat(L.clad, '#c3c6c6', 0.7, 0.15), 0);
  for (const z of [-9, -3.3, 3.3, 9]) k.ground.box(x0 + 0.5, 0.01, z - 0.12, x1 - 0.5, 0.016, z + 0.12, P.tileTeal, 0);
  for (const x of [-32.5, -27, -21.5]) k.ground.box(x - 0.12, 0.01, -11.5, x + 0.12, 0.016, 11.5, P.bronze, 0);
  for (const z of [-9.5, -5.8, 0, 5.8, 9.5]) for (const x of [-33.4, -20.8]) {
    if (Math.abs(z) < 1 && x > -22) continue;
    k.glowBox(x - 0.9, 3.56, z - 0.06, x + 0.9, 3.6, z + 0.06, '#ffeedd', 9);
    k.lamp([x, 3.2, z], '#ffe6cc', 2.6, 10);
  }
  for (const z of [-10, -5, 0, 5, 10]) {
    k.glowBox(x0 + 1.5, 7.52, z - 0.05, x1 - 1.5, 7.58, z + 0.05, '#ffe2b8', 10);
    k.stripLamps([x0 + 2, 7.1, z], [x1 - 2, 7.1, z], '#ffeedd', 3, 11, 4.5);
    m.box(x0 + 0.5, 7.3, z - 0.18, x1 - 0.5, 7.6, z + 0.18, P.concMid, 0.04);
  }
  for (const z of [-11.4, 11.4]) for (const [a, b] of [[x0 + 0.55, -23], [-21, x1 - 0.55]]) m.box(a, 0, z - 0.06, b, 1.2, z + 0.06, P.tileTeal, 0);
  for (const [a, b] of [[-11.4, -8.1], [-5.9, 5.9], [8.1, 11.4]]) m.box(x0 + 0.5, 0, a, x0 + 0.56, 1.25, b, P.tileTeal, 0);
  // Lit picture panels along the inside walls, thin as a poster case.
  const pics: [number, number, number, string, 0 | 1 | 2 | 3][] = [[-34.2, -11.4, 0, '#ff6a3a', 1], [-28.6, -11.4, 0, '#29c4ff', 0], [-25.4, -11.4, 0, '#ff3a8a', 3], [-34.0, 11.4, Math.PI, '#ffb02e', 0], [-28.4, 11.4, Math.PI, '#35e0a0', 1], [-25.6, 11.4, Math.PI, '#ff4a6a', 3]];
  for (const [x, z, yaw, hex, kind] of pics) k.m.at(x, 2.1, z, () => {
    const q = Math.cos(yaw) > 0 ? 1 : 1;
    m.box(-0.75, -1.0, 0.06 * q, 0.75, 1.0, 0.1, P.screen, 0.01);
    for (const e of [-0.78, 0.78]) m.box(e - 0.04, -1.05, 0.06, e + 0.04, 1.05, 0.14, P.bronze, 0.01);
    for (const e of [-1.03, 1.03]) m.box(-0.8, e - 0.04, 0.06, 0.8, e + 0.04, 0.14, P.bronze, 0.01);
    k.holo([0, 0, 0.105], 0, 1.46, 1.96, hex, 1.5, kind);
    k.lamp([0, 0, 0.9], hex, 1.3, 6);
  }, yaw);
  // Hanging signs and lamps over the floor.
  for (const [x, z, w2, hex] of [[-27, 8.2, 3.2, X.CYAN], [-27, -8.2, 3.2, X.CRIMSON]] as const) {
    for (const q of [-1, 1]) m.rod([x + q * w2 * 0.4, 3.15, z], [x + q * w2 * 0.4, 3.6, z], 0.02, P.steelDark, 5);
    m.box(x - w2 / 2, 2.72, z - 0.07, x + w2 / 2, 3.16, z + 0.07, P.screen, 0.02);
    const g = k.text(z > 0 ? 'SOUTH GATE' : 'NORTH GATE', { glow: true, color: '#ffffff', px: 90, spacing: '3px', arrow: 1 });
    for (const q of [1, -1]) k.neon(g.uv, [x, 2.94, z + q * 0.08], q > 0 ? 0 : Math.PI, Math.min(w2 * 0.9, 0.3 * g.ratio), Math.min((w2 * 0.9) / g.ratio, 0.3), 3);
    k.glowBox(x - w2 / 2, 2.68, z - 0.04, x + w2 / 2, 2.72, z + 0.04, hex, 8);
    k.lamp([x, 2.4, z], hex, 2, 8);
  }
  for (const [x, z] of [[-31, 4.6], [-31, -4.6], [-23.4, 3.6], [-23.4, -3.6]] as const) k.m.at(x, 2.75, z, () => {
    m.rod([0, 0.3, 0], [0, 0.85, 0], 0.012, P.black, 4);
    m.lathe([[0.34, -0.04], [0.3, 0.06], [0.1, 0.26], [0.03, 0.3]], P.bronze, 18);
    k.glowBall([0, -0.02, 0], 0.15, 0.1, '#ffd9a6', 12);
    k.lamp([0, -0.25, 0], '#ffd9a6', 1.8, 7);
  });
  for (const x of [-22.9, -20.6]) for (let i = 0; i < 3; i++) k.leafCloud([x + i * 0.3, 2.16, 0.6 - i * 0.5], 0.28, 60, X.GREEN, 0.11, 0.6, 0.1);
  // Counter, pillar and its screens.
  m.box(-24.05, 1.9, -1.1, -19.45, 2.02, 1.1, P.bronze, 0.03);
  m.box(-24.1, 0, -1.06, -19.4, 0.16, 1.06, P.black, 0.02);
  for (const s of [-1, 1]) {
    m.box(-23.8, 0.3, s * 1.0, -19.7, 1.7, s * 1.025, P.screen, 0.01);
    k.holo([-21.75, 1.0, s * 1.03], s > 0 ? 0 : Math.PI, 4.0, 1.3, '#25b7ff', 1.3, 1);
    k.lamp([-21.75, 1.2, s * 2.0], '#39bfff', 4, 9);
  }
  for (const [y, c, kind] of [[2.5, '#ffb347', 2], [1.2, '#37c8ff', 1]] as const) for (const yaw of [0, 1, 2, 3]) {
    const a = (yaw * Math.PI) / 2;
    k.m.at(-31 + Math.sin(a) * 1.0, y, Math.cos(a) * 1.0, () => m.box(-0.92, -0.6, 0, 0.92, 0.6, 0.032, P.screen, 0.01), a);
    k.holo([-31 + Math.sin(a) * 1.04, y, Math.cos(a) * 1.04], a, 1.7, 1.1, c, 1.3, kind);
  }
  k.lamp([-31, 2.2, 2.2], '#ffb347', 2.2, 10);
  k.lamp([-31, 2.2, -2.2], '#ffb347', 2.2, 10);
  m.box(-32.1, 3.4, -1.1, -29.9, 3.6, 1.1, P.bronze, 0.03);
  // The void's edge: glass balustrade upstairs.
  for (const z of [-3, 3]) {
    k.glassQuad([[-31, 4, z], [-23, 4, z], [-23, 5, z], [-31, 5, z]], '#9fd8e8', 0.12);
    m.bar([-31, 5.03, z], [-23, 5.03, z], 0.07, 0.05, P.bronze);
  }
  for (const x of [-31, -23]) {
    k.glassQuad([[x, 4, -3], [x, 4, 3], [x, 5, 3], [x, 5, -3]], '#9fd8e8', 0.12);
    m.bar([x, 5.03, -3], [x, 5.03, 3], 0.07, 0.05, P.bronze);
  }
  // A hanging board over the void.
  m.box(-27.1, 5.6, -2.4, -26.9, 6.9, 2.4, P.screen, 0.04);
  for (const s of [-1, 1]) {
    k.holo([-27 + s * 0.12, 6.25, 0], (s * Math.PI) / 2, 4.6, 1.15, '#ffa63a', 2.0, 2);
    k.lamp([-27 + s * 1, 6, 0], '#ffa63a', 5, 11);
    for (const z of [-2, 2]) m.rod([-27, 6.9, z], [-27, 7.6, z], 0.03, P.steelDark, 6);
  }
  for (const s of [1, -1]) {
    k.m.at(-33, 0, s * 9.8, () => X.stairs(k, 2.2, 7, 4, P.treadDark, s > 0 ? X.CYAN : X.CRIMSON), Math.PI / 2);
    for (const x of [-29, -27]) {
      m.box(x - 0.7, 0.3, s * 5.6, x + 0.7, 0.38, s * 6.2, P.wood, 0.02);
      for (const q of [-0.5, 0.5]) m.box(x + q - 0.04, 0, s * 5.65, x + q + 0.04, 0.3, s * 6.15, P.steelDark, 0.01);
    }
  }
  // Roof: stair house, gravel, solar, vents, aerials against the stair house.
  m.box(-30.1, 11, -2.6, -21.9, 11.14, 2.6, P.steelDark, 0.04);
  for (const s of [1, -1]) {
    X.onFace(k, 'z', s * 2.5, s, -26, 8, () => {
      m.box(-0.55, 0, 0, 0.55, 2.2, 0.05, P.teal, 0.02);
      m.box(-0.68, 0, 0, -0.55, 2.34, 0.1, P.steelDark, 0.01);
      m.box(0.55, 0, 0, 0.68, 2.34, 0.1, P.steelDark, 0.01);
      m.box(-0.68, 2.2, 0, 0.68, 2.34, 0.14, P.steelDark, 0.01);
      k.m.at(0, 2.5, 0, () => X.wallLamp(k, X.AMBER, 7, 0.5, false));
    });
    for (const x of [-28.4, -23.6]) X.onFace(k, 'z', s * 2.5, s, x, 9.6, () => X.acUnit(k));
  }
  k.m.at(-27.5, 11.1, 0, () => {
    m.rod([0, 0, 0], [0, 4.4, 0], 0.05, P.steel, 6, 0.02);
    for (let i = 0; i < 5; i++) m.bar([-0.5 + i * 0.08, 2 + i * 0.45, 0], [0.5 - i * 0.08, 2 + i * 0.45, 0], 0.025, 0.025, P.steel, 0);
    k.glowBox(-0.06, 4.4, -0.06, 0.06, 4.5, 0.06, '#ff2a1a', 18, 0.2);
  });
  k.m.at(-24, 11.1, -0.6, () => {
    m.lathe([[0.1, 0], [0.12, 0.8], [0.1, 1]], P.steel, 10);
    m.at(0, 1.1, 0, () => m.lathe([[0.02, -0.2], [0.5, -0.08], [0.95, 0.28], [0.98, 0.3], [0.5, 0.0], [0.02, -0.1]], P.cladWhite, 22), 0.6, -0.9);
  });
}

function apartments(k: Kit, s: 1 | -1): void {
  const m = k.m, zero = s < 0;
  const x0 = -36, x1 = -18, za = 14.4, zb = 31;
  const st = zero ? metalN : metalS;
  const warm = zero ? X.CRIMSON : X.AMBER;
  door(k, 'x', x1, 1, s * 18, 0, st, warm);
  win(k, 'x', x1, 1, s * 26, 0, st, zero ? undefined : X.AMBER);
  for (const z of [18, 22.5, 27]) win(k, 'x', x1, 1, s * z, 4, st, zero ? (z === 27 ? X.CRIMSON : undefined) : X.AMBER);
  door(k, 'x', x0, -1, s * 22, 0, st, warm);
  for (const z of [18, 27]) win(k, 'x', x0, -1, s * z, 4, st, zero ? undefined : X.AMBER);
  door(k, 'z', s * za, -s, -20, 0, st, warm);
  door(k, 'z', s * zb, s, -23, 0, st, warm);
  for (const x of [-31, -23]) win(k, 'z', s * zb, s, x, 4, st, zero ? undefined : X.AMBER);
  const trim = zero ? P.concDark : P.concS2;
  cornice(k, 'x', x1, 1, s * za, s * zb, 8, trim, 0.33);
  cornice(k, 'x', x0, -1, s * za, s * zb, 8, trim);
  cornice(k, 'z', s * zb, s, x0, x1, 8, trim);
  band(k, 'x', x1, 1, s * za, s * zb, 3.72, 0.3, 0.16, trim);
  band(k, 'z', s * zb, s, x0, x1, 3.72, 0.3, 0.16, trim);
  conduit(k, 'x', x1, 1, s * 15, s * 30.5, 3.3, zero ? X.CRIMSON : X.CYAN);
  // Corner stones.
  for (const z of [za + 0.35, zb - 0.35]) for (let y = 0; y < 8; y += 0.8) X.onFace(k, 'x', x1, 1, s * z, y, () => m.box(-0.35 + (Math.round(y / 0.8) % 2) * 0.1, 0.02, -0.02, 0.35, 0.78, 0.07, trim, 0.03));
  // Interiors: warm rooms.
  for (const [x, z] of [[-32, 20], [-32, 26], [-23, 20], [-23, 26]]) {
    if (!zero) {
      k.glowBox(x - 0.5, 3.54, s * z - 0.06, x + 0.5, 3.6, s * z + 0.06, '#ffd0a0', 9);
      k.lamp([x, 3.1, s * z], '#ffc07a', 5, 9);
      k.lamp([x, 7.0, s * z], '#ffb86e', 5, 9);
      k.glowBox(x - 0.4, 7.5, s * z - 0.05, x + 0.4, 7.56, s * z + 0.05, '#ffd0a0', 9);
    } else {
      k.lamp([x, 1.4, s * z], X.CRIMSON, 2.4, 8);
      k.lamp([x, 5.6, s * z], X.CRIMSON, 2.2, 8);
    }
  }
  k.m.at(-34, 0, s * 29.2, () => X.stairs(k, 2.2, 7, 4, P.treadDark, zero ? X.CRIMSON : X.CYAN), Math.PI / 2);
  // The tank on the roof, as a water tower on legs inside its box.
  k.m.at(-24, 8, s * 22, () => {
    m.lathe([[0, 0.45], [1.9, 0.45], [1.96, 0.55], [1.96, 2.0], [1.9, 2.06], [0.2, 2.5], [0, 2.5]], zero ? P.black : P.corrTeal, 24);
    for (const y of [0.8, 1.3, 1.8]) m.lathe([[1.97, y - 0.03], [2.0, y - 0.03], [2.0, y + 0.03], [1.97, y + 0.03]], P.rust, 24);
    for (const [a, b] of [[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]]) m.box(a - 0.14, 0, b - 0.14, a + 0.14, 0.5, b + 0.14, P.rust, 0.02);
    if (zero) {
      k.m.at(0, 0.4, 1.65, () => X.growth(k, 1, 1.2, 12, 0.35));
      k.m.at(1.65, 0.4, 0, () => X.growth(k, 1, 1.2, 10, 0.35, false), Math.PI / 2);
    } else {
      const t = k.text('9', { color: '#f3e7cf', px: 200 });
      for (const a of [0, 1.5708, 3.1416, 4.7124]) k.decal(t.uv, [Math.sin(a) * 1.99, 1.3, Math.cos(a) * 1.99], a, 0.8, 1.1, '#ffffff', 0, 0.6);
    }
  });
  for (const x of [-33, -29.5]) k.m.at(x, 8, s * 17, () => {
    // What grew there before stood in the open, with nothing solid behind it.
    if (zero) unseen(k, () => X.growth(k, 1.2, 0.8, 5, 0.4, false));
    else {
      m.box(-0.9, 0, -0.5, 0.9, 0.06, 0.5, P.steelDark, 0.01);
    }
  });
  // Pipes, air units, lamps.
  for (const z of [16.2, 20.4, 24.2, 29.4]) X.onFace(k, 'x', x1, 1, s * z, 0, () => X.pipeRun(k, 7.4, 0.06, zero ? P.black : P.steel));
  for (const [z, y] of [[20.4, 5.2], [24.75, 5.4], [29, 5.2]]) X.onFace(k, 'x', x1, 1, s * z, y, () => X.acUnit(k));
  for (const x of [-34, -27, -20]) X.onFace(k, 'z', s * zb, s, x, 4.9, () => X.acUnit(k));
  X.onFace(k, 'z', s * zb, s, -28, 0, () => X.pipeRun(k, 7.4, 0.08, P.rust));
  if (!zero) {
    // Shops on the ground floor, a hotel above.
    X.onFace(k, 'x', x1, 1, 26, 3.25, () => X.awning(k, 3.4, 0.85, P.clothRed, 1));
    X.onFace(k, 'x', x1, 1, 18, 3.25, () => X.awning(k, 2.8, 0.85, P.clothTeal, 1));
    X.onFace(k, 'x', x1, 1, 22.2, 2.35, () => X.marquee(k, 'SALT & SMOKE', '#ff7a3a', 0.62, { box: true, power: 4, sub: 'NOODLES  ALL NIGHT' }));
    X.onFace(k, 'x', x1, 1, 15.6, 4.1, () => X.blade(k, 'KESTREL', X.CYAN, 3.5, 0.25));
    X.onFace(k, 'x', x1, 1, 30.4, 4.0, () => X.blade(k, 'HOTEL', X.MAGENTA, 2.9, 0.25, 0.5));
    for (const z of [18, 22.5, 27]) X.onFace(k, 'x', x1, 1, z, 4.9, () => planter(k, 2.2));
    for (const x of [-31, -23]) X.onFace(k, 'z', zb, 1, x, 4.9, () => planter(k, 2.2));
    k.ivy(x1, 4.1, 8, 28.2, 31, 'x', 1, 0.7, X.GREEN, true);
    k.ivy(zb, 0, 8, -36, -32.4, 'z', 1, 0.6, X.GREEN);
    k.ivy(x1, 5.8, 8.2, 14.4, 20, 'x', 1, 0.55, X.GREEN, true);
    for (const x of [-35, -32.5, -20, -18.8]) for (let i = 0; i < 3; i++) k.leafCloud([x + i * 0.35, 8.15, zb - 0.7], 0.42, 60, i % 2 ? X.GREEN : X.BLOSSOM, 0.13, 0.7, 0.1);
    X.laundry(k, [-18, 6.9, 16.2], [-18 + 0.01, 6.9, 14.2], 0);
    const poster = k.text('EVAC ROUTE', { color: '#ffffff', bg: '#1d5fd1', px: 90, arrow: 1, sub: 'UEFC  KEEP LEFT' });
    k.decal(poster.uv, [x1 + 0.015, 1.9, 29.2], Math.PI / 2, 1.5, 1.5 / poster.ratio, '#ffffff', 0, 0.7);
  } else {
    X.onFace(k, 'x', x1, 1, s * 22.4, 2.4, () => X.marquee(k, 'SALT & SMOKE', '#ff7a3a', 0.62, { box: true, power: 1.0, kk: 1.3, flick: 0.9, sub: 'NOODLES  ALL NIGHT' }));
    X.onFace(k, 'x', x1, 1, s * 30.4, 4.0, () => X.blade(k, 'HOTEL', X.CRIMSON, 2.9, 0.25, 0.95));
    for (const z of [15.4, 20.6, 24.6, 30.2]) X.onFace(k, 'x', x1, 1, s * z, 0, () => X.growth(k, 1.4, 7, 16, 0.5));
    X.onFace(k, 'z', s * zb, s, -33.6, 0, () => X.growth(k, 3.4, 7, 26, 0.6));
    X.onFace(k, 'z', s * zb, s, -20, 0, () => X.growth(k, 2.6, 6, 18, 0.5));
    X.tendril(k, [[-17.4, 0.1, -32.5], [-17.5, 3, -30.6], [-17.7, 5.8, -28], [-17.6, 7.6, -24], [-18.4, 8.4, -20], [-21, 8.3, -18]], 0.16);
    X.tendril(k, [[-17.2, 0.1, -15.5], [-17.6, 2.8, -16.6], [-17.6, 5, -19.7], [-17.7, 7.8, -20.6], [-19, 8.3, -24]], 0.12);
  }
}

function planter(k: Kit, w: number): void {
  k.m.box(-w / 2, -0.3, 0.02, w / 2, -0.02, 0.3, P.brick, 0.02);
  const n = Math.round(w / 0.36);
  for (let i = 0; i < n; i++) k.leafCloud([-w / 2 + ((i + 0.5) / n) * w, 0.06, 0.18], 0.22, 26, i % 3 ? X.GREEN : X.BLOSSOM, 0.1, 0.9, 0.1);
  for (let i = 0; i < w * 14; i++) k.leaf([-w / 2 + k.r() * w, -0.1 - k.r() * 0.75, 0.32], 0.1, X.GREEN);
}

function office(k: Kit, s: 1 | -1): void {
  const m = k.m, zero = s < 0, x0 = -36, x1 = -18, za = 41, zb = 56.5;
  const st = zero ? metalN : { metal: P.blue, sill: P.concS2 };
  const lit = zero ? X.CRIMSON : '#cfe9ff';
  door(k, 'x', x1, 1, s * 44, 0, st, lit);
  for (const z of [48.5, 53]) win(k, 'x', x1, 1, s * z, 0, st, zero ? undefined : lit);
  door(k, 'x', x0, -1, s * 46, 0, st, lit);
  win(k, 'x', x0, -1, s * 51, 0, st, lit);
  for (const x of [-31, -25]) door(k, 'z', s * za, -s, x, 0, st, lit);
  const trim = zero ? P.machineHi : P.concS2;
  cornice(k, 'x', x1, 1, s * za, s * zb, 4.5, trim, 0.3);
  cornice(k, 'x', x0, -1, s * za, s * zb, 4.5, trim, 0.3);
  cornice(k, 'z', s * za, -s, x0, x1, 4.5, trim, 0.3);
  conduit(k, 'z', s * za, -s, -35, -19, 3.6, zero ? X.CRIMSON : X.CYAN);
  for (const z of [43.2, 47, 50.5, 54.8]) for (const x of [-32, -22]) {
    k.glowBox(x - 0.6, 4.04, s * z - 0.05, x + 0.6, 4.1, s * z + 0.05, zero ? X.CRIMSON : '#d8ecff', 8);
    k.lamp([x, 3.6, s * z], zero ? X.CRIMSON : '#bfe0ff', zero ? 2 : 5, 9);
  }
  if (!zero) {
    X.onFace(k, 'x', x1, 1, 46.6, 3.5, () => X.marquee(k, 'CHECKPOINT 9', X.CYAN, 0.7, { box: true, power: 4, spacing: '10px' }));
    X.onFace(k, 'z', za, -1, -28, 3.0, () => X.wallLamp(k, '#cfe6ff', 8, 0.9));
    const u = k.text('UEFC', { color: '#e9f1ff', px: 220, spacing: '10px' });
    k.decal(u.uv, [-20.6, 2.2, za - 0.015], Math.PI, 1.7, 1.7 / u.ratio, '#bcd6ff', 0, 0.2);
    // Sandbags on the roof edge, aerial, dish.
    for (let i = 0; i < 26; i++) m.at(x1 - 0.45, 4.6 + (i % 2) * 0.18, 42 + i * 0.5, () => m.lathe([[0, -0.1], [0.2, -0.09], [0.27, 0], [0.2, 0.09], [0, 0.1]], mat(L.fabric, '#b09a72'), 8), 0, 0, 0, 1, 1, 1.5);
    k.m.at(-33, 4.5, 54, () => {
      m.rod([0, 0, 0], [0, 6, 0], 0.06, P.steel, 6, 0.03);
      for (let i = 0; i < 4; i++) m.cable([0, 5.2, 0], [Math.cos(i * 1.57) * 1.4, 0, Math.sin(i * 1.57) * 1.4], 0.04, 0.012, P.black, 4);
      k.glowBox(-0.07, 6, -0.07, 0.07, 6.14, 0.07, '#ff2a1a', 20, 0.2);
    });
    k.ivy(x1, 2.7, 4.6, 54.4, 56.5, 'x', 1, 0.8, X.GREEN, true);
  } else {
    for (const z of [42.2, 46.4, 51, 55.4]) X.onFace(k, 'x', x1, 1, s * z, 0, () => X.growth(k, 1.2, 4, 12, 0.5));
    for (const x of [-35, -28, -21]) X.onFace(k, 'z', s * za, -s, x, 0, () => X.growth(k, 1.6, 4, 12, 0.5));
    X.tendril(k, [[-17, 0.1, -40], [-17.6, 2.5, -42.5], [-18.4, 4.8, -46], [-24, 5.0, -49], [-30, 4.8, -53], [-34, 6, -57]], 0.2);
  }
  m.box(-30.05, 1.1, s * 46.95, -23.95, 1.18, s * 48.25, zero ? P.machineHi : P.wood, 0.02);
}

function hut(k: Kit, s: 1 | -1): void {
  const m = k.m, zero = s < 0;
  const st = zero ? metalN : { metal: P.orange, sill: P.concS2 };
  door(k, 'x', 51, -1, s * 46.5, 0, st, zero ? X.CRIMSON : X.AMBER);
  door(k, 'z', s * 41, -s, 55.5, 0, st, zero ? X.CRIMSON : X.AMBER);
  win(k, 'z', s * 52, s, 55.5, 0, st, zero ? X.CRIMSON : X.AMBER);
  m.box(50.8, 3.6, s * 40.8, 60, 3.72, s * 52.2, zero ? P.machineHi : P.corrTeal, 0.02);
  k.lamp([55.5, 3, s * 46.5], zero ? X.CRIMSON : X.AMBER, zero ? 4 : 9, 11);
  k.glowBox(54.4, 3.2, s * 46.4, 56.6, 3.28, s * 46.6, zero ? X.CRIMSON : X.AMBER, 10);
  if (!zero) {
    X.onFace(k, 'x', 51, -1, 43.4, 2.6, () => X.marquee(k, 'SITE OFFICE', X.AMBER, 0.5, { box: true, power: 3 }));
    for (let i = 0; i < 4; i++) k.leafCloud([52 + i * 2, 3.8, 41.5], 0.5, 70, X.GREEN, 0.14, 0.6, 0.1);
  } else X.onFace(k, 'x', 51, -1, s * 43.4, 0, () => X.growth(k, 2, 3.4, 12, 0.5));
}

export function houses(k: Kit): void {
  hall(k);
  for (const s of [1, -1] as const) {
    apartments(k, s);
    office(k, s);
    hut(k, s);
  }
}
