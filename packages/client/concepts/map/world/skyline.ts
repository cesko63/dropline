import * as THREE from 'three';
import type { MapData } from '@dropline/shared';
import { mat, rng, type V3 } from '../build';
import { L } from '../textures';
import type { Kit } from '../kit';
import { P } from './paint';
import * as X from './props';

/** CONCEPT ONLY. What stands beyond the walls (the game's backdrop anchors), and the air. */

function tower(k: Kit, x: number, z: number, w: number, d: number, h: number, south: boolean, r: () => number): void {
  const m = k.m, side = south ? 1 : -1;
  const lit = south ? 0.34 + r() * 0.3 : 0.04 + r() * 0.06;
  if (!south && r() < 0.6) {
    // Stripped to its frame: a broken stump with floors showing.
    const nx = 4, nz = 3;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const hh = h * (0.45 + 0.55 * Math.pow(r(), 0.7)), xa = x - w / 2 + (i / nx) * w, za = z - d / 2 + (j / nz) * d;
      k.towerBox(xa, 0, za, xa + w / nx, hh, za + d / nz, lit, -1, 0.37 + i * 0.01);
      for (let q = 0; q < 5; q++) m.bar([xa + r() * (w / nx), hh - 1, za + r() * (d / nz)], [xa + r() * (w / nx), hh + 1 + r() * 5, za + r() * (d / nz)], 0.25, 0.25, P.steelDark, 0);
      if (r() < 0.5) m.at(xa + w / nx / 2, hh + 0.4, za + d / nz / 2, () => m.box(-w / nx * 0.6, 0, -d / nz * 0.5, w / nx * 0.6, 0.5, d / nz * 0.5, P.concN2, 0), r() * 0.4, (r() - 0.5) * 0.7, (r() - 0.5) * 0.7);
    }
    if (r() < 0.6) k.glowBox(x - w * 0.3, h * 0.35, z + d / 2, x + w * 0.3, h * 0.37, z + d / 2 + 0.3, X.CRIMSON, 5);
    return;
  }
  // Stepped tower: base, shaft, crown.
  const n = h > 80 ? 3 : 2;
  let y = 0;
  let ww = w, dd = d;
  for (let i = 0; i < n; i++) {
    const hh = i === 0 ? h * (n === 3 ? 0.45 : 0.62) : i === 1 ? h * (n === 3 ? 0.33 : 0.38) : h * 0.22;
    k.towerBox(x - ww / 2, y, z - dd / 2, x + ww / 2, y + hh, z + dd / 2, lit, side);
    y += hh;
    m.box(x - ww / 2 - 0.4, y - 0.6, z - dd / 2 - 0.4, x + ww / 2 + 0.4, y + 0.3, z + dd / 2 + 0.4, P.cladDark, 0.1);
    ww *= 0.74;
    dd *= 0.74;
  }
  if (south) {
    const c = [X.CYAN, X.AMBER, X.MAGENTA, X.GOLD, '#4affc0', '#ff5a3a'][Math.floor(r() * 6)];
    if (r() < 0.75) for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) k.glowBar([x + (a * w) / 2, h * 0.12, z + (b * d) / 2], [x + (a * w) / 2, h * 0.44, z + (b * d) / 2], 0.28, c, 4);
    if (r() < 0.6) k.glowBox(x - w / 2 - 0.5, h * 0.44, z - d / 2 - 0.5, x + w / 2 + 0.5, h * 0.45, z + d / 2 + 0.5, c, 5);
    // A picture the size of a house, turned to the arena.
    if (r() < 0.7) {
      const toX = Math.abs(x) > Math.abs(z);
      const yaw = toX ? (x < 0 ? Math.PI / 2 : -Math.PI / 2) : z < 0 ? 0 : Math.PI;
      const px = toX ? x - Math.sign(x) * (w / 2 + 0.6) : x, pz = toX ? z : z - Math.sign(z) * (d / 2 + 0.6);
      k.holo([px, h * 0.3 + 6, pz], yaw, (toX ? d : w) * 0.6, Math.min(26, h * 0.36), c, 1.4, Math.floor(r() * 4) as 0 | 1 | 2 | 3);
    }
  }
  m.rod([x, y, z], [x, y + 8 + r() * 12, z], 0.3, P.steelDark, 5, 0.08);
  k.glowBox(x - 0.4, y + 8, z - 0.4, x + 0.4, y + 8.8, z + 0.4, south ? '#ff3a20' : X.CRIMSON, 16, 0.3);
}

/** The harvester, built over the same five beams. */
function harvester(k: Kit): void {
  const m = k.m;
  const beam = (a: V3, b: V3, w: number, t: number, n: number, taper = 0.6): void => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    d.normalize();
    const up = Math.abs(d.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(up, d).normalize(), u = new THREE.Vector3().crossVectors(d, s);
    k.m.with(new THREE.Matrix4().makeBasis(s, u, d).setPosition(A), () => {
      for (let i = 0; i < n; i++) {
        const z0 = (i / n) * len, z1 = ((i + 0.94) / n) * len, f = 1 - (1 - taper) * (i / n), q = 1 + 0.16 * Math.sin(i * 1.7);
        const a2 = (w / 2) * f * q, b2 = (t / 2) * f * q;
        m.prism([[-a2, -b2 * 0.5], [-a2 * 0.55, -b2], [a2 * 0.55, -b2], [a2, -b2 * 0.5], [a2, b2 * 0.5], [a2 * 0.55, b2], [-a2 * 0.55, b2], [-a2, b2 * 0.5]], z0, z1, i % 2 ? P.machine : P.machineHi);
        k.glowBox(-a2 * 0.5, -b2 * 0.7, z1, a2 * 0.5, b2 * 0.7, z1 + (len / n) * 0.06, X.CRIMSON, 4.5);
        for (const e of [-1, 1]) if (i % 2) m.prism([[0, 0], [3 * f, -1], [5.5 * f, 1.4], [2.4 * f, 1.6]].map(([x, y]) => [e * x + e * a2 * 0.9, y] as [number, number]), (z0 + z1) / 2 - 1, (z0 + z1) / 2 + 1, P.machine);
      }
    });
  };
  beam([-40, 20, -170], [40, 110, -150], 34, 26, 12, 0.7);
  beam([-70, 0, -140], [-30, 90, -160], 10, 10, 12);
  beam([70, 0, -140], [30, 95, -165], 10, 10, 12);
  beam([0, 0, -120], [10, 70, -150], 8, 8, 10);
  beam([-60, 0, -95], [-88, 60, -110], 4, 4, 9, 0.3);
  beam([-120, 10, -90], [-90, 50, -108], 4, 4, 8, 0.3);
  // A crown of blades over the spine.
  for (let i = 0; i < 9; i++) {
    const t = i / 8, x = -34 + t * 68, y = 34 + t * 72;
    k.m.at(x, y, -152, () => m.prism([[-3, 0], [3, 0], [1.2, 16 + (i % 3) * 8], [0, 30 + (i % 3) * 9], [-1.8, 14]], -1.6, 1.6, P.machineHi), 0, 0, -0.7 + t * 0.3);
  }
  // The furnace: rings of fire-red light in its belly, and what hangs under it.
  k.m.at(0, 62, -137, () => {
    for (const [r, w, kk] of [[13, 1.2, 8], [9.4, 0.8, 11], [6, 0.9, 16]] as const) for (let i = 0; i < 40; i++) {
      const a = (i / 40) * 6.283, b = ((i + 0.8) / 40) * 6.283;
      k.glowBar([Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(b) * r, Math.sin(b) * r, 0], w * 0.4, r < 7 ? '#ff5a30' : X.CRIMSON, kk, 0.1);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283;
      k.m.at(Math.cos(a) * 16, Math.sin(a) * 16, -1, () => m.prism([[-2.6, -1.6], [2.6, -1.6], [1.4, 5.4], [-1.4, 5.4]], -2, 2.4, P.machine), 0, 0, a - Math.PI / 2);
    }
    k.holo([0, 0, -0.6], 0, 24, 24, '#ff2a1a', 3.4, 0);
  });
  for (const [x0, x1, y0, y1, z] of [[-24, 24, 40, 47, -150], [-60, -20, 10, 22, -126], [20, 52, 6, 16, -110]] as const) {
    m.box(x0, y0 - 2, z - 3, x1, y1 + 2, z, P.machine, 0.4);
    for (let x = x0 + 1.5; x < x1 - 1; x += 3.4) k.glowBox(x, y0 + 1, z, x + 1.3, y1 - 1, z + 0.4, k.r() < 0.5 ? X.CRIMSON : '#ff5a2a', 5 + k.r() * 6, 0.2);
  }
  // Feeding hoses down into the city.
  for (let i = 0; i < 9; i++) {
    const x = -70 + i * 17 + k.r() * 6;
    X.tendril(k, [[x * 0.4, 54 + k.r() * 24, -146], [x * 0.7, 40 + k.r() * 16, -138], [x, 18, -124 - k.r() * 10], [x * 1.1, 0, -108 - k.r() * 8]], 0.9 + k.r() * 0.6);
  }
  // Rubble lifted off the ground.
  for (let i = 0; i < 130; i++) {
    const s = 0.3 + Math.pow(k.r(), 2.5) * 2.6, a = k.r() * 6.283, d = 14 + k.r() * 46;
    m.rock([Math.cos(a) * d, 20 + k.r() * 64, -124 + Math.sin(a) * 16], s * 0.8, P.concN2, k.r);
  }
}

function corpsWall(k: Kit): void {
  const m = k.m;
  m.box(-140, 0, 96, 140, 14, 100, P.concS, 0.2);
  for (let x = -136; x <= 136; x += 8) {
    m.box(x - 1.2, 0, 95.2, x + 1.2, 15, 96, P.concS2, 0.1);
    if ((x / 8) % 4 === 1) {
      m.box(x - 3, 14, 95, x + 3, 22, 101, P.concS, 0.2);
      k.window([x, 18.5, 94.98], Math.PI, 4.4, 2, 1, '#ffd9a0');
    }
  }
  k.glowBox(-140, 12, 95.1, 140, 12.4, 95.2, X.CYAN, 8);
  for (const [x, dx, dz] of [[-100, 0.3, -0.12], [-58, -0.16, -0.22], [-14, 0.1, -0.2], [34, -0.22, -0.16], [84, 0.18, -0.2], [118, -0.3, -0.1]] as const) {
    k.cone([x, 16, 97], [dx, 1, dz], 150, 0.8, 9, '#dff0ff', 0.16);
    k.glowBox(x - 0.9, 15.4, 96.2, x + 0.9, 16, 97.8, '#ffffff', 22);
  }
}

/** Dropships crossing the dusk: hull, wings, lights. */
function ship(k: Kit, x: number, y: number, z: number, yaw: number, s: number, hex: string): void {
  const m = k.m;
  k.m.at(x, y, z, () => {
    m.prism([[-1, -0.5], [1, -0.5], [1.3, 0.2], [0.7, 0.9], [-0.7, 0.9], [-1.3, 0.2]], -4, 3, P.steel);
    m.frustum(0, 0, 3.4, 2.4, 1.2, 0.8, 1.2, 0.6, P.steelDark);
    for (const q of [-1, 1]) {
      m.prism([[0, 0], [4.6, 0.5], [4.6, 0.8], [0, 0.5]].map(([a, b]) => [q * (a + 1), b] as [number, number]), -2.4, 0.8, P.steelDark);
      m.rod([q * 4.6, 0.6, -2.6], [q * 4.6, 0.6, 1.4], 0.8, P.steel, 10);
      k.glowBox(q * 4.6 - 0.5, 0.1, -2.8, q * 4.6 + 0.5, 1.1, -2.6, hex, 20);
      k.glowBox(q * 5.4 - 0.1, 0.6, 0.6, q * 5.4 + 0.1, 0.8, 0.8, q < 0 ? '#ff2a1a' : '#2aff6a', 24, 0.4);
    }
    k.cone([0, -0.6, 2.6], [0.1, -1, 0.35], 26, 0.3, 4.5, '#eaf4ff', 0.2);
  }, yaw, 0.05, 0.08, s, s, s);
}

function air(k: Kit): void {
  // Dust in the warm light; embers and ash off the harvester.
  for (let i = 0; i < 2600; i++) k.point([-58 + k.r() * 116, 0.4 + k.r() * 16, -20 + k.r() * 78], 0.008 + k.r() * 0.014, 0.4 + k.r() * 0.6, 0, '#ffcf94', 1.1);
  for (let i = 0; i < 1700; i++) k.point([-58 + k.r() * 116, 0.2 + k.r() * 18, -78 + k.r() * 84], 0.012 + k.r() * 0.026, 0.8 + k.r() * 1.6, 1, k.r() < 0.7 ? '#ff3a1e' : '#ff8a3a', 6);
  for (let i = 0; i < 400; i++) k.point([-90 + k.r() * 180, 10 + k.r() * 90, -150 + k.r() * 50], 0.12 + k.r() * 0.3, 1.5 + k.r() * 2, 1, '#ff4a20', 7);
  // Smoke and dust on the skyline.
  for (const [x, y, z, w, h, t] of [[-128, 0, -158, 60, 120, 2], [126, 0, -150, 60, 110, 2], [0, 10, -116, 130, 34, 2], [-176, 0, 10, 50, 110, 0], [176, 0, -46, 60, 130, 0], [-70, 4, -104, 80, 30, 2], [74, 4, -106, 80, 30, 2]] as const) k.puff(x, y, z, w, h, t);
  for (const [x, z] of [[-3, 21.4], [7, 33], [-6, -21], [3, -33], [-40, 27], [56, 30], [-20.5, 36], [27, 34]] as const) {
    k.steam.push(new THREE.Vector4(x, 0, z, 4.2));
    for (let i = 0; i < 2; i++) k.puff(x + (k.r() - 0.5), 1.4 + i * 1.2, z + (k.r() - 0.5), 2.4, 3.6, z < 0 ? 2 : 1);
  }
}

/** The rest of the city: streets and low blocks out to the towers, so no angle shows an edge. */
function blocks(k: Kit, map: MapData): void {
  const r = rng(77), m = k.m;
  m.box(-520, -1.4, -520, 520, -0.08, 520, mat(L.asphalt, '#ffffff', 1, 0), 0);
  const taken = (map.backdrop ?? []).map((b) => [b.pos[0] - b.size[0] / 2 - 3, b.pos[0] + b.size[0] / 2 + 3, b.pos[2] - b.size[2] / 2 - 3, b.pos[2] + b.size[2] / 2 + 3]);
  for (let gx = -9; gx <= 9; gx++) for (let gz = -9; gz <= 9; gz++) {
    const x = gx * 27 + (gx < 0 ? -2 : 2), z = gz * 27 + 4, w = 19 + r() * 3, d = 19 + r() * 3;
    const south = z > -10;
    // Keep the map, its walls and the harvester's ground clear.
    if (Math.abs(x) < 92 && z > -92 && z < 112) continue;
    if (z < -86 && Math.abs(x) < 110 && z > -200) continue;
    if (taken.some(([a, b, c, e]) => x + w / 2 > a && x - w / 2 < b && z + d / 2 > c && z - d / 2 < e)) continue;
    const h = south ? 10 + r() * 22 : 3 + r() * 13;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    k.towerBox(x0, 0, z0, x1, h, z1, south ? 0.42 : 0.05, south ? 1 : -1);
    for (const [a, b, c, e] of [[x0 - 0.2, x1 + 0.2, z0 - 0.2, z0 + 0.3], [x0 - 0.2, x1 + 0.2, z1 - 0.3, z1 + 0.2], [x0 - 0.2, x0 + 0.3, z0, z1], [x1 - 0.3, x1 + 0.2, z0, z1]]) m.box(a, h - 0.2, c, b, h + 0.8, e, south ? P.concMid : P.concN2, 0);
    for (let i = 0; i < 4; i++) {
      const px = x0 + 2 + r() * (w - 5), pz = z0 + 2 + r() * (d - 5), s = 1 + r() * 2.4;
      m.box(px, h, pz, px + s, h + 0.8 + r() * 2, pz + s, r() < 0.5 ? P.corrGrey : south ? P.concS2 : P.concN, 0);
    }
    if (south && r() < 0.4) k.tree(x0 + 3 + r() * (w - 6), h, z0 + 3 + r() * (d - 6), 4, 1.6, r() < 0.5 ? X.AUTUMN : X.GREEN, 0.35);
    if (south && r() < 0.22) k.glowBox(x0 - 0.1, h + 0.8, z0 - 0.1, x1 + 0.1, h + 0.95, z1 + 0.1, [X.CYAN, X.AMBER, X.MAGENTA][Math.floor(r() * 3)], 4);
  }
}

export function skyline(k: Kit, map: MapData): void {
  const r = rng(404);
  blocks(k, map);
  for (const b of map.backdrop ?? []) {
    if (!b.id.startsWith('city-') && b.id !== 'eaten-tower') continue;
    tower(k, b.pos[0], b.pos[2], b.size[0], b.size[2], b.size[1], b.pos[2] > 0, r);
  }
  // A second, hazier ring behind the first.
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * 6.283 + r() * 0.1, d = 230 + r() * 110;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const south = z > -60;
    const h = south ? 90 + r() * 190 : 30 + r() * 70, w = 24 + r() * 26;
    k.towerBox(x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, south ? 0.4 : 0.05, south ? 1 : -1);
    if (h > 130) k.towerBox(x - w * 0.3, h, z - w * 0.3, x + w * 0.3, h * 1.25, z + w * 0.3, south ? 0.4 : 0.05, south ? 1 : -1);
  }
  harvester(k);
  corpsWall(k);
  ship(k, -70, 58, -20, 2.6, 1.2, '#59c8ff');
  ship(k, -96, 66, -6, 2.55, 1.1, '#59c8ff');
  ship(k, 84, 70, 26, 2.9, 1.2, '#59c8ff');
  ship(k, -22, 78, -96, 0.6, 1.6, '#ff2a3a');
  ship(k, 34, 66, -90, 0.4, 1.4, '#ff2a3a');
  air(k);
}
