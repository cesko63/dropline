import { mat, type Mat } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { roundel } from './avenue';
import { conduit } from './houses';
import { P } from './paint';
import * as X from './props';
import { unseen } from './zero';

/** CONCEPT ONLY. The neighbours along both long edges, on the same flat faces as in the game. */

interface Block {
  f: number;
  dir: 1 | -1;
  z0: number;
  z1: number;
  h: number;
  wall: Mat;
  base: Mat;
  trim: Mat;
  tint: string;
  style: 'tenement' | 'office' | 'works';
  zero: boolean;
  signs?: { words: string; hex: string; y: number; at: number; h: number }[];
}

/** One facade: work in face space, u along (−w/2..w/2), y up, z out. */
function facade(k: Kit, b: Block): void {
  const m = k.m, w = Math.abs(b.z1 - b.z0), mid = (b.z0 + b.z1) / 2;
  X.onFace(k, 'x', b.f, b.dir, mid, 0, () => {
    const hw = w / 2;
    const gh = 4.2, fl = b.style === 'office' ? 3.6 : 3.4;
    const floors = Math.floor((b.h - gh - 0.8) / fl);
    const bay = b.style === 'office' ? 3.5 : 3.5;
    const n = Math.max(2, Math.floor((w - 1.0) / bay)), bw = w / n;
    // Skin over the collision face: ground floor, upper wall, corner stones, cornice.
    m.box(-hw, 0, -0.1, hw, gh, 0.02, b.base, 0);
    m.box(-hw, gh, -0.1, hw, b.h, 0.015, b.wall, 0);
    m.box(-hw, gh - 0.14, 0, hw, gh + 0.16, 0.22, b.trim, 0.03);
    m.box(-hw - 0.1, b.h - 0.6, -0.2, hw + 0.1, b.h - 0.2, 0.3, b.trim, 0.04);
    m.box(-hw - 0.15, b.h - 0.2, -0.4, hw + 0.15, b.h + 0.15, 0.5, b.trim, 0.04);
    m.box(-hw, b.h, -20, hw, b.h + 0.1, 0.1, P.roof, 0.02);
    m.box(-hw, 0, -20, hw, b.h - 0.01, -0.3, b.wall, 0);
    for (const q of [-1, 1]) for (let y = 0; y < b.h - 0.8; y += 0.9) m.box(q * hw, y + 0.02, 0, q * (hw - (Math.round(y / 0.9) % 2 ? 0.45 : 0.6)), y + 0.86, 0.1, b.trim, 0.03);
    const q = Math.round(w / 0.9);
    for (let i = 0; i < q; i++) m.cbox(-hw + ((i + 0.5) / q) * w, b.h - 0.75, 0.14, 0.26, 0.3, 0.28, b.trim, 0.03);
    // Upper windows.
    for (let f = 0; f < floors; f++) {
      const y = gh + f * fl + 1.0;
      for (let i = 0; i < n; i++) {
        const u = -hw + (i + 0.5) * bw;
        const wide = b.style === 'office' ? bw * 0.82 : 1.5, tall = b.style === 'office' ? 2.2 : 1.9;
        const burnt = b.zero && k.r() < 0.4;
        m.box(u - wide / 2 - 0.12, y - 0.14, 0, u + wide / 2 + 0.12, y, 0.2, b.trim, 0.02);
        m.box(u - wide / 2 - 0.14, y + tall, 0, u + wide / 2 + 0.14, y + tall + 0.2, 0.16, b.trim, 0.02);
        for (const e of [-1, 1]) m.box(u + e * (wide / 2), y, 0, u + e * (wide / 2 + 0.12), y + tall, 0.1, b.trim, 0.02);
        if (burnt) {
          m.box(u - wide / 2, y, 0.01, u + wide / 2, y + tall, 0.03, P.black, 0);
          if (k.r() < 0.35) k.glowBox(u - wide * 0.4, y + 0.1, 0.03, u + wide * 0.4, y + 0.2, 0.05, X.CRIMSON, 4, 0.3);
        } else k.window([u, y + tall / 2, 0.03], 0, wide, tall, b.zero ? 0.12 : b.style === 'office' ? 0.62 : 0.66, b.tint);
        if (b.style === 'tenement' && !b.zero) {
          const r = k.r();
          if (r < 0.3 && y > 8) k.m.at(u, y - 0.16, 0, () => X.balcony(k, bw * 0.8, 0.85, P.steelDark, k.r() < 0.75));
          else if (r < 0.5) k.m.at(u + 0.1, y - 0.5, 0, () => X.acUnit(k, 0.85));
          else if (r < 0.66) {
            m.box(u - wide / 2, y - 0.24, 0.1, u + wide / 2, y - 0.02, 0.36, P.brick, 0.02);
            for (let j = 0; j < 4; j++) k.leafCloud([u - 0.55 + j * 0.37, y + 0.04, 0.24], 0.2, 24, j % 2 ? X.GREEN : X.BLOSSOM, 0.1, 0.8, 0.1);
          } else if (r < 0.78 && y > 8) for (const e of [-1, 1]) m.box(u + e * (wide / 2 + 0.12), y, 0.02, u + e * (wide / 2 + 0.62), y + tall, 0.07, k.r() < 0.5 ? P.teal : P.blue, 0.01);
        } else if (b.style === 'tenement' && k.r() < 0.25) k.m.at(u, y - 0.5, 0, () => X.acUnit(k, 0.85));
      }
      if (b.style === 'office') m.box(-hw, gh + f * fl + 0.1, 0, hw, gh + f * fl + 0.4, 0.14, b.trim, 0.02);
    }
    // Ground floor: shops, shutters, doors (all flat on the wall).
    for (let i = 0; i < n; i++) {
      const u = -hw + (i + 0.5) * bw, r = k.r(), ww = bw * 0.8;
      m.box(u - bw / 2 - 0.14, 0, 0, u - bw / 2 + 0.14, gh, 0.14, b.trim, 0.03);
      if (b.style === 'works') {
        m.box(u - ww / 2, 0.2, 0, u + ww / 2, 3.1, 0.06, r < 0.5 ? P.corrGrey : P.corrTeal, 0.01);
        continue;
      }
      if (b.zero) {
        m.box(u - ww / 2, 0.1, 0, u + ww / 2, 2.9, 0.05, r < 0.6 ? P.corrBlack : P.black, 0.01);
        if (r < 0.2) k.glowBox(u - ww / 2, 0.12, 0.05, u + ww / 2, 0.18, 0.07, X.CRIMSON, 4);
        continue;
      }
      if (r < 0.46) {
        m.box(u - ww / 2, 0, 0, u + ww / 2, 0.6, 0.12, b.trim, 0.02);
        k.window([u, 1.75, 0.04], 0, ww, 2.2, 1, r < 0.2 ? '#ffc98a' : r < 0.33 ? '#8fe0e8' : '#ff9a7a');
        k.lamp([u, 1.6, 0.9], '#ffc27a', 2.6, 9);
        k.m.at(u, 3.15, 0, () => X.awning(k, ww, 0.5, [P.clothRed, P.clothTeal, P.clothOrange, P.clothBlue][Math.floor(k.r() * 4)], 0.28));
      } else if (r < 0.7) {
        m.box(u - ww / 2, 0, 0, u + ww / 2, 2.9, 0.05, [P.corrTeal, P.corrRed, P.corrBlue, P.corrGrey][Math.floor(k.r() * 4)], 0.01);
        const g = k.text(['OPEN LATE', 'REPAIRS', 'LAUNDRY', 'TEA', 'RADIO', 'KEYS CUT'][Math.floor(k.r() * 6)], { color: '#fff3dc', px: 90, spacing: '3px' });
        k.decal(g.uv, [u, 1.6, 0.06], 0, Math.min(ww * 0.8, 0.7 * g.ratio), Math.min((ww * 0.8) / g.ratio, 0.7), '#ffffff', 0, 0.3);
      } else {
        m.box(u - 0.6, 0, 0, u + 0.6, 2.4, 0.06, [P.teal, P.red, P.wood][Math.floor(k.r() * 3)], 0.02);
        m.box(u - 0.72, 0, 0, u - 0.6, 2.5, 0.14, b.trim, 0.02);
        m.box(u + 0.6, 0, 0, u + 0.72, 2.5, 0.14, b.trim, 0.02);
        k.m.at(u, 2.95, 0, () => X.wallLamp(k, X.AMBER, 6, 0.5, false));
      }
    }
    // Pipes.
    for (let i = 1; i < n; i += 2) k.m.at(-hw + i * bw, gh, 0, () => X.pipeRun(k, b.h - gh - 1, 0.07, b.zero ? P.black : P.rust));
    // Roof: tanks, vents, aerials, gardens.
    for (let i = 0; i < Math.round(w / 6); i++) {
      const u = -hw + 3 + k.r() * (w - 6), r = k.r(), back = -1.2 - k.r() * 3;
      if (r < 0.3) k.m.at(u, b.h, back, () => {
        for (const [a, c] of [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]]) m.rod([a, 0, c], [a * 0.9, 1.6, c * 0.9], 0.07, P.rust, 5);
        m.lathe([[0, 1.6], [1.15, 1.6], [1.2, 3.6], [0.1, 4.4]], b.zero ? P.black : P.wood, 16);
        for (const y of [1.9, 2.6, 3.3]) m.lathe([[1.2, y], [1.23, y], [1.23, y + 0.06], [1.2, y + 0.06]], P.steelDark, 16);
      });
      else if (r < 0.55) m.box(u - 1, b.h, back - 0.8, u + 1, b.h + 1.1, back + 0.8, P.corrGrey, 0.05);
      else if (r < 0.8) {
        m.rod([u, b.h, back], [u, b.h + 4.5, back], 0.04, P.steel, 5);
        for (let j = 0; j < 4; j++) m.bar([u - 0.5 + j * 0.1, b.h + 2.4 + j * 0.5, back], [u + 0.5 - j * 0.1, b.h + 2.4 + j * 0.5, back], 0.025, 0.025, P.steel, 0);
        k.glowBox(u - 0.08, b.h + 4.5, back - 0.08, u + 0.08, b.h + 4.62, back + 0.08, '#ff2a1a', 14, 0.3);
      } else if (!b.zero) k.tree(u, b.h, back, 3.6, 1.4, k.r() < 0.5 ? X.AUTUMN : X.GREEN, 0.45);
    }
    if (b.zero) {
      // Not in Z.E.R.O's yard: that is concrete (zero.ts).
      const inYard = (u: number): boolean => k.m.world([u, 0, 0]).z < -55;
      for (let i = 0; i < w / 5; i++) {
        const u = -hw + 2 + k.r() * (w - 4), y = k.r() < 0.5 ? 0 : 5 + k.r() * 9;
        const grow = (): void => k.m.at(u, y, 0, () => X.growth(k, 5, 7, 14, 0.55));
        if (inYard(u)) unseen(k, grow);
        else grow();
      }
      for (let i = 0; i < 2; i++) {
        const u = -hw + 4 + k.r() * (w - 8);
        if (inYard(u)) continue;
        X.tendril(k, [[u, 0.1, 2.2], [u + 1, 4, 0.3], [u - 1.4, 9, 0.35], [u + 1.2, 14, 0.3], [u, b.h + 0.4, 0.4], [u - 1, b.h + 2, -3]], 0.26);
      }
    }
    for (const sg of b.signs ?? []) k.m.at(sg.at, sg.y, 0, () => X.blade(k, sg.words, sg.hex, sg.h, 0.3, b.zero ? 0.95 : k.r() < 0.3 ? 0.2 : 0));
  });
}

/** A big moving-picture board flat on a facade. */
function board(k: Kit, f: number, dir: number, z: number, y: number, w: number, h: number, hex: string, kind: 0 | 1 | 2 | 3, words: string, power: number): void {
  X.onFace(k, 'x', f, dir, z, y, () => {
    const m = k.m;
    m.box(-w / 2 - 0.25, -h / 2 - 0.25, 0, w / 2 + 0.25, h / 2 + 0.25, 0.35, P.screen, 0.06);
    for (const u of [-w / 2 + 0.6, w / 2 - 0.6]) m.box(u - 0.15, -h / 2 - 1.2, 0, u + 0.15, h / 2 + 0.6, 0.25, P.steelDark, 0.03);
    k.holo([0, 0, 0.37], 0, w, h, hex, 1.1, kind);
    const t = k.text(words, { glow: true, color: '#fff6e6', px: 150, spacing: '8px', weight: 800 });
    const tw = Math.min(w * 0.86, h * 0.34 * t.ratio);
    k.neon(t.uv, [0, -h * 0.28, 0.4], 0, tw, tw / t.ratio, 2.2);
    for (const u of [-w / 2 - 0.2, w / 2 + 0.2]) k.glowBar([u, -h / 2, 0.36], [u, h / 2, 0.36], 0.05, hex, 7);
    const n = Math.max(1, Math.round(w / 4));
    for (let i = 0; i < n; i++) k.lamp([-w / 2 + ((i + 0.5) / n) * w, 0, 2.4], hex, power, 24);
  });
}

/** A painting the height of a house, made in the atlas. */
function mural(k: Kit): [number, number, number, number] {
  return k.atlas.add('mural', 700, 1000, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0f6f86');
    bg.addColorStop(0.55, '#f08a3c');
    bg.addColorStop(1, '#f6c65a');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // Sun and its rings.
    for (let i = 5; i >= 0; i--) {
      g.fillStyle = ['#fff0c0', '#ffd77a', '#ffb54a', '#f7923a', '#e8702f', '#c9502c'][i];
      g.beginPath();
      g.arc(w * 0.5, h * 0.36, 70 + i * 34, 0, 6.3);
      g.fill();
    }
    // Towers.
    let s = 5;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let layer = 0; layer < 3; layer++) {
      g.fillStyle = ['#2c7f86', '#1c5a6b', '#123a4c'][layer];
      for (let x = -20; x < w; x += 46 + r() * 30) {
        const hh = 120 + r() * 260 - layer * 50, ww = 30 + r() * 40;
        g.fillRect(x, h * 0.78 - hh + layer * 60, ww, hh + 200);
      }
    }
    // A crane bird over them.
    g.fillStyle = '#fff8ea';
    g.beginPath();
    g.moveTo(90, 520);
    g.quadraticCurveTo(250, 380, 350, 470);
    g.quadraticCurveTo(460, 350, 640, 420);
    g.quadraticCurveTo(500, 450, 400, 560);
    g.quadraticCurveTo(330, 600, 250, 570);
    g.quadraticCurveTo(190, 520, 90, 520);
    g.fill();
    g.strokeStyle = '#c9502c';
    g.lineWidth = 10;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(400 + i * 34, 500 - i * 16);
      g.lineTo(500 + i * 34, 430 - i * 6);
      g.stroke();
    }
    g.fillStyle = '#d8402c';
    g.beginPath();
    g.arc(116, 512, 17, 0, 6.3);
    g.fill();
    // Waves at the foot.
    for (let i = 0; i < 6; i++) {
      g.fillStyle = ['#123a4c', '#17607a', '#1e8a94', '#39b3ae', '#8fdcc8', '#f4ead0'][i];
      g.beginPath();
      g.moveTo(0, h);
      g.lineTo(0, h * 0.82 + i * 30);
      for (let x = 0; x <= w; x += 20) g.lineTo(x, h * 0.82 + i * 30 + Math.sin(x * 0.02 + i * 1.3) * 16);
      g.lineTo(w, h);
      g.fill();
    }
  });
}

export function edges(k: Kit): void {
  const S = true;
  void S;
  const w = -60, e = 60;
  const blocks: Block[] = [
    // West, Corps side.
    { f: w, dir: 1, z0: 2, z1: 30, h: 22, wall: P.plasterCoral, base: P.tileTeal, trim: P.concS2, tint: '#ffcf9a', style: 'tenement', zero: false, signs: [{ words: 'DAYDREAM', hex: X.MAGENTA, y: 9.2, at: 6, h: 6 }, { words: 'BATHS', hex: X.CYAN, y: 10, at: -9, h: 4.4 }] },
    { f: w, dir: 1, z0: 30, z1: 58, h: 26, wall: P.plasterTeal, base: P.brick, trim: P.concS2, tint: '#ffd9a8', style: 'tenement', zero: false, signs: [{ words: 'NOODLE', hex: '#ff7a3a', y: 9.4, at: 9, h: 4.8 }, { words: 'ARCADE', hex: X.CYAN, y: 11, at: -5, h: 5.2 }] },
    { f: w, dir: 1, z0: 58, z1: 80, h: 20, wall: P.plasterOchre, base: P.tileTeal, trim: P.concS2, tint: '#ffe0b0', style: 'tenement', zero: false },
    { f: w, dir: 1, z0: -2, z1: 2, h: 22, wall: P.brick, base: P.concMid, trim: P.concMid, tint: '#ffcf9a', style: 'tenement', zero: false },
    // East, Corps side.
    { f: e, dir: -1, z0: 2, z1: 31, h: 20, wall: P.brick, base: P.concS2, trim: P.concS2, tint: '#ffd08a', style: 'office', zero: false, signs: [{ words: 'SUNDECK', hex: X.GOLD, y: 8.5, at: 4, h: 5.2 }] },
    { f: e, dir: -1, z0: 31, z1: 80, h: 24, wall: P.plasterCream, base: P.tileOchre, trim: P.concS2, tint: '#ffe2b8', style: 'office', zero: false, signs: [{ words: 'KITE RADIO', hex: '#ff5a7a', y: 8.8, at: -10, h: 7 }] },
    { f: e, dir: -1, z0: -2, z1: 2, h: 20, wall: P.brick, base: P.concMid, trim: P.concMid, tint: '#ffd08a', style: 'office', zero: false },
    // Z.E.R.O side.
    { f: w, dir: 1, z0: -30, z1: -2, h: 22, wall: P.plasterPlum, base: P.brickDark, trim: P.concN2, tint: '#ff4a4a', style: 'tenement', zero: true, signs: [{ words: 'DAYDREAM', hex: X.CRIMSON, y: 9.2, at: -4, h: 6 }] },
    { f: w, dir: 1, z0: -58, z1: -30, h: 26, wall: P.brickDark, base: P.concN, trim: P.concN2, tint: '#ff4a4a', style: 'tenement', zero: true },
    { f: w, dir: 1, z0: -80, z1: -58, h: 20, wall: P.plasterGrey, base: P.concN, trim: P.concN2, tint: '#ff4a4a', style: 'tenement', zero: true },
    { f: e, dir: -1, z0: -31, z1: -2, h: 20, wall: P.brickDark, base: P.concN, trim: P.concN2, tint: '#ff4a4a', style: 'office', zero: true },
    { f: e, dir: -1, z0: -80, z1: -31, h: 24, wall: P.plasterPlum, base: P.concN, trim: P.concN2, tint: '#ff4a4a', style: 'office', zero: true },
  ];
  for (const b of blocks) {
    if (b.zero && b.f < 0 && b.z0 === -80) unseen(k, () => facade(k, b));
    else facade(k, b);
  }
  for (const s of [1, -1]) {
    const hex = s > 0 ? X.CYAN : X.CRIMSON;
    conduit(k, 'x', w, 1, s * 4, s * 78, 3.85, hex, 6);
    conduit(k, 'x', e, -1, s * 4, s * 78, 3.85, hex, 6);
  }
  // Lamps on wires over the outer west street, floodlights over the yard.
  for (const s of [1, -1]) {
    const zero = s < 0, hex = zero ? '#ff4a3a' : '#ffc98a';
    for (const z of [21, 29, 37, 45, 53]) {
      k.m.cable([-60, 7.4, s * z], [-54.2, 7.3, s * z], 0.35, 0.02, P.black, 8);
      k.m.at(-57.2, 6.6, s * z, () => {
        k.m.rod([0, 0.2, 0], [0, 0.45, 0], 0.02, P.black, 5);
        k.m.lathe([[0.36, -0.08], [0.3, 0.06], [0.08, 0.2], [0.02, 0.22]], P.steelDark, 14);
        k.glowBall([0, -0.06, 0], 0.14, 0.1, hex, zero ? 8 : 18, zero ? 0.4 : 0);
        k.lamp([0, -0.3, 0], hex, zero ? 8 : 22, 16, [0, -1, 0], 74);
        k.cone([0, -0.1, 0], [0, -1, 0], 4.6, 0.3, 2.6, hex, zero ? 0.2 : 0.4);
      });
    }
    for (const z of [12, 24, 36, 50]) X.onFace(k, 'x', e, -1, s * z, 8.4, () => {
      k.m.rod([0, 0, 0], [0, 0.4, 1.1], 0.04, P.steelDark, 6);
      k.m.at(0, 0.4, 1.2, () => {
        k.m.box(-0.5, -0.12, -0.14, 0.5, 0.16, 0.14, P.steelDark, 0.03);
        k.glowBox(-0.44, -0.14, -0.1, 0.44, -0.12, 0.1, hex, zero ? 8 : 22);
      }, 0, 0.5);
      k.lamp([0, 0.2, 1.5], hex, zero ? 10 : 30, 20, [0, -1, 0.5], 62);
      k.cone([0, 0.3, 1.2], [0, -1, 0.45], 7.5, 0.3, 3, hex, 0.2);
    });
  }
  // Festoons, lanterns and washing over the outer west street (all above head height).
  for (const [z0, z1] of [[24, 29], [33, 37], [41, 46], [50, 54]] as const) X.festoon(k, [-59.8, 6.6, z0], [-54.3, 6.9, z1], 0.7, ['#ffc27a', '#ff8a5a', '#ffd9a0'], 0.7, 0.8);
  for (const [z, hex] of [[22.5, '#ff5a3a'], [26.6, '#ffb02e'], [34, '#ff3a8a'], [39, '#39d0ff'], [47.4, '#ffb02e'], [51.5, '#ff5a3a']] as const) {
    k.m.cable([-60, 6.2, z], [-54.3, 6.4, z + 0.8], 0.3, 0.014, P.black, 8);
    for (const t of [0.3, 0.66]) k.m.at(-60 + 5.7 * t, 5.45, z + 0.8 * t, () => {
      k.m.rod([0, 0.3, 0], [0, 0.55, 0], 0.01, P.black, 4);
      k.glowBall([0, 0, 0], 0.22, 0.25, hex, 1.5);
      for (const y of [-0.16, -0.08, 0, 0.08, 0.16]) k.m.lathe([[0.222 * Math.sqrt(1 - (y / 0.26) ** 2), y - 0.006], [0.228 * Math.sqrt(1 - (y / 0.26) ** 2), y], [0.222 * Math.sqrt(1 - (y / 0.26) ** 2), y + 0.006]], P.red, 14);
      k.m.lathe([[0.1, 0.25], [0.12, 0.28], [0.02, 0.31]], P.black, 10);
      k.lamp([0, 0, 0], hex, 2.2, 7);
    });
  }
  X.laundry(k, [-59.7, 7.6, 28.2], [-54.4, 7.4, 30.6], 8);
  X.laundry(k, [-59.7, 8.4, 42.5], [-54.4, 8.2, 44], 8);
  // Boards and paintings on the Corps side.
  board(k, w, 1, 22.5, 16.4, 9, 6, '#ff9a3a', 1, 'DAYDREAM', 34);
  board(k, e, -1, 24, 14.4, 11, 6.4, '#2ab8ff', 0, 'SKY GARDENS', 34);
  board(k, e, -1, 46, 17, 8, 9, '#ff5a8a', 2, 'KITE 99.9', 34);
  board(k, w, 1, -20, 16, 10, 6, '#ff1e36', 3, 'ZERO', 26);
  board(k, e, -1, -24, 14.2, 9, 6, '#ff1e36', 3, 'ZERO', 26);
  const mu = mural(k);
  k.m.box(-60, 8.0, 50.6, -59.95, 24.2, 57.4, P.plasterCream, 0.01);
  k.decal(mu, [-59.93, 16.1, 54], Math.PI / 2, 6.6, 15.8, '#ffffff', 0, 0.55);
  k.decal(roundel(k), [59.95, 12, 66], -Math.PI / 2, 5, 5, '#1f56c4', 0, 0.5);
  // Washing across the gap under the deck stair, high over the street.
  X.laundry(k, [-59.7, 10.6, 33.4], [-59.0, 11.2, 41], 7);
  X.laundry(k, [-59.6, 14.4, 6], [-59.2, 14.2, 13], 6);
  k.ivy(-59.95, 4.4, 14, 44, 50, 'x', 1, 0.5, X.GREEN, true);
  k.ivy(-59.95, 5, 21, 25, 30, 'x', 1, 0.4, X.GREEN, true);
  k.ivy(59.95, 4.4, 19, 2, 9, 'x', -1, 0.45, X.GREEN, true);
  k.ivy(59.95, 4.4, 23, 33, 38, 'x', -1, 0.4, X.GREEN, true);
  void mat;
  void L;
}
