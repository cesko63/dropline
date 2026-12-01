import { mat, type Mat, type V3 } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { P } from './paint';
import * as X from './props';

/** The mech street: jib, wrecks, cover, road paint, what hangs over it. */

// ---------------------------------------------------------------- pictures painted on the ground

type G = CanvasRenderingContext2D;
export function bar(k: Kit): [number, number, number, number] {
  return k.atlas.add('bar', 32, 128, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(3, 3, w - 6, h - 6);
  });
}
export function hazard(k: Kit): [number, number, number, number] {
  return k.atlas.add('hazard', 512, 64, (g, w, h) => {
    g.fillStyle = '#f2b21c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#17161a';
    for (let x = -64; x < w; x += 64) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 32, h);
      g.lineTo(x + 64 + 32, 0);
      g.lineTo(x + 64, 0);
      g.fill();
    }
  });
}
function blots(k: Kit, key: string, seed: number, n: number, spread: number): [number, number, number, number] {
  return k.atlas.add(key, 256, 256, (g) => {
    let s = seed;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.pow(r(), 1.4) * spread, rad = 8 + r() * 46 * (1 - d / 140);
      const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
      const q = g.createRadialGradient(x, y, 0, x, y, rad);
      q.addColorStop(0, 'rgba(255,255,255,.5)');
      q.addColorStop(0.6, 'rgba(255,255,255,.22)');
      q.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = q;
      g.fillRect(0, 0, 256, 256);
    }
  });
}
function scorch(k: Kit): [number, number, number, number] {
  return k.atlas.add('scorch', 256, 256, (g) => {
    let s = 77;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    const q = g.createRadialGradient(128, 128, 8, 128, 128, 110);
    q.addColorStop(0, 'rgba(255,255,255,.95)');
    q.addColorStop(0.5, 'rgba(255,255,255,.65)');
    q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.283, l = 60 + r() * 66;
      g.strokeStyle = `rgba(255,255,255,${0.15 + r() * 0.3})`;
      g.lineWidth = 1 + r() * 5;
      g.beginPath();
      g.moveTo(128 + Math.cos(a) * 30, 128 + Math.sin(a) * 30);
      g.lineTo(128 + Math.cos(a) * l, 128 + Math.sin(a) * l);
      g.stroke();
    }
  });
}
function tyre(k: Kit): [number, number, number, number] {
  return k.atlas.add('tyre', 64, 512, (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h);
    q.addColorStop(0, 'rgba(255,255,255,0)');
    q.addColorStop(0.2, 'rgba(255,255,255,.8)');
    q.addColorStop(0.7, 'rgba(255,255,255,.55)');
    q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q;
    for (let x = 8; x < w - 8; x += 9) g.fillRect(x, 0, 6, h);
    g.globalCompositeOperation = 'destination-out';
    for (let y = 0; y < h; y += 14) g.fillRect(0, y, w, 2);
  });
}
function cracks(k: Kit, seed: number): [number, number, number, number] {
  return k.atlas.add(`crack${seed}`, 512, 512, (g) => {
    let s = seed;
    const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.strokeStyle = '#fff';
    const walk = (x: number, y: number, a: number, w: number, n: number): void => {
      for (let i = 0; i < n; i++) {
        const nx = x + Math.cos(a) * 14, ny = y + Math.sin(a) * 14;
        g.lineWidth = w * (1 - i / n) + 0.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, ny);
        g.stroke();
        x = nx;
        y = ny;
        a += (r() - 0.5) * 1.2;
        if (r() < 0.12 && w > 1.2) walk(x, y, a + (r() < 0.5 ? 1 : -1) * 0.9, w * 0.6, Math.floor(n * 0.5));
      }
    };
    for (let i = 0; i < 6; i++) walk(256, 256, (i / 6) * 6.283 + r(), 5, 16);
  });
}
function manhole(k: Kit): [number, number, number, number] {
  return k.atlas.add('manhole', 200, 200, (g) => {
    g.translate(100, 100);
    g.fillStyle = '#4a4744';
    g.beginPath();
    g.arc(0, 0, 96, 0, 6.3);
    g.fill();
    g.strokeStyle = '#191817';
    g.lineWidth = 6;
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 82, 0, 6.3);
    g.stroke();
    g.fillStyle = '#23211f';
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (i * i + j * j < 20) g.fillRect(i * 16 - 5, j * 16 - 5, 10, 10);
  });
}
function roundel(k: Kit): [number, number, number, number] {
  return k.atlas.add('roundel', 320, 320, (g: G) => {
    g.translate(160, 160);
    g.strokeStyle = '#fff';
    g.lineWidth = 20;
    g.beginPath();
    g.arc(0, 0, 138, 0, 6.3);
    g.stroke();
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, -108);
    g.lineTo(92, 70);
    g.lineTo(34, 70);
    g.lineTo(0, 4);
    g.lineTo(-34, 70);
    g.lineTo(-92, 70);
    g.fill();
    g.fillRect(-60, 84, 120, 16);
  });
}
export { roundel };

// ---------------------------------------------------------------- cover

export function jersey(k: Kit, len: number, h: number, d: number, zero: boolean): void {
  const m = k.m;
  if (zero) {
    m.prism([[-d / 2, 0], [d / 2, 0], [d * 0.36, h * 0.55], [d * 0.42, h], [-d * 0.42, h], [-d * 0.36, h * 0.55]], -len / 2, len / 2, P.machine);
    for (const s of [-1, 1]) {
      k.glowBox(-len * 0.4, h * 0.6, 0, len * 0.4, h * 0.64, 0, X.CRIMSON, 0);
      k.glowBox(s * d * 0.4, h * 0.5, -len * 0.42, s * (d * 0.4 + 0.012), h * 0.56, len * 0.42, X.CRIMSON, 6);
    }
    return;
  }
  m.prism([[-d / 2, 0], [d / 2, 0], [d / 2, 0.14], [d * 0.28, h * 0.42], [d * 0.2, h], [-d * 0.2, h], [-d * 0.28, h * 0.42], [-d / 2, 0.14]], -len / 2, len / 2, P.concS2);
  for (const s of [-1, 1]) k.decal(hazard(k), [s * (d * 0.235 + 0.02), h * 0.72, 0], (s * Math.PI) / 2, len * 0.96, 0.28, '#ffffff', 0.08, 0.5);
}

/** Wire baskets full of earth, two rows high: w along x, len along z. */
export function gabion(k: Kit, w: number, h: number, len: number): void {
  const m = k.m, nx = Math.max(1, Math.round(w / 1.0)), nz = Math.max(1, Math.round(len / 1.25)), ny = 2;
  const cloth = mat(L.fabric, '#b79b6a', 1, 1.2);
  for (let y = 0; y < ny; y++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x0 = -w / 2 + (i / nx) * w, z0 = -len / 2 + (j / nz) * len, hh = h / ny;
    m.box(x0 + 0.03, y * hh, z0 + 0.03, x0 + w / nx - 0.03, (y + 1) * hh - 0.05, z0 + len / nz - 0.03, cloth, 0.1);
    m.box(x0 + 0.1, (y + 1) * hh - 0.1, z0 + 0.1, x0 + w / nx - 0.1, (y + 1) * hh - 0.01, z0 + len / nz - 0.1, P.dirt, 0.04);
  }
  // Wire mesh on the long and short sides.
  for (const s of [-1, 1]) {
    for (let z = -len / 2; z <= len / 2 + 0.01; z += 0.25) m.box(s * w * 0.5 - 0.012, 0, z - 0.008, s * w * 0.5 + 0.012, h, z + 0.008, P.steel, 0);
    for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.25) m.box(x - 0.008, 0, s * len * 0.5 - 0.012, x + 0.008, h, s * len * 0.5 + 0.012, P.steel, 0);
    for (let y = 0.02; y <= h + 0.01; y += 0.25) {
      m.box(s * w * 0.5 - 0.012, y - 0.008, -len / 2, s * w * 0.5 + 0.012, y + 0.008, len / 2, P.steel, 0);
      m.box(-w / 2, y - 0.008, s * len * 0.5 - 0.012, w / 2, y + 0.008, s * len * 0.5 + 0.012, P.steel, 0);
    }
  }
  for (let i = 0; i < 14; i++) k.grass((k.r() - 0.5) * w * 0.8, (k.r() - 0.5) * len * 0.9, 0.2, 7, ['#8fa03a', '#c2b24a', '#6f8a35'], h - 0.06);
}

/** Z.E.R.O block cover: w x h x len of stacked black slabs with light between them. */
export function slabs(k: Kit, w: number, h: number, len: number): void {
  const m = k.m, n = Math.max(2, Math.round(len / 1.25));
  for (let i = 0; i < n; i++) {
    const z0 = -len / 2 + (i / n) * len + 0.03, z1 = -len / 2 + ((i + 1) / n) * len - 0.03;
    const top = h * (0.97 + 0.03 * ((i * 37) % 10) / 10), a = w / 2;
    m.prism([[-a, 0], [a, 0], [a, top * 0.55], [a * 0.86, top * 0.62], [a * 0.86, top * 0.96], [a * 0.6, top], [-a * 0.6, top], [-a * 0.86, top * 0.96], [-a * 0.86, top * 0.62], [-a, top * 0.55]], z0, z1, i % 2 ? P.machine : P.machineHi);
    if (i < n - 1) k.glowBox(-a * 0.8, 0.1, z1 + 0.005, a * 0.8, top * 0.9, z1 + 0.05, X.CRIMSON, 3.5);
    for (const s of [-1, 1]) k.glowBox(s * a, 0.5, (z0 + z1) / 2 - 0.03, s * (a + 0.012), top * 0.42, (z0 + z1) / 2 + 0.03, X.CRIMSON, 7);
  }
  for (const s of [-1, 1]) k.lamp([s * (w / 2 + 0.7), h * 0.4, 0], X.CRIMSON, 2.2, 8);
}

// ---------------------------------------------------------------- the road

function road(k: Kit): void {
  const m = k.m;
  const b = bar(k);
  const curb = mat(L.concrete, '#cfc5b6', 0.9, 0.8);
  for (const x of [-12, 12]) k.ground.box(x - 0.16, -0.02, -80, x + 0.16, 0.02, 80, curb, 0.01);
  for (const x of [-16, 16, -38]) k.ground.box(x - 0.1, -0.02, -80, x + 0.1, 0.012, 80, curb, 0.005);
  for (const x of [-11.2, 11.2]) k.ground.box(x - 0.22, 0, -80, x + 0.22, 0.006, 80, mat(L.concrete, '#8f8a84', 0.8, 1), 0);
  for (const s of [1, -1]) {
    const keep = s > 0 ? 0.35 : 0.1, tint = s > 0 ? '#f3ece0' : '#9b8f92';
    for (let z = 4; z < 56; z += 8) k.floorDecal(b, 0, s * (z + 2), 0.18, 4, 0, s > 0 ? '#f6c23a' : '#8a6a3a', 0.012, keep);
    for (const x of [-11.0 + 0.3, 11.0 - 0.3]) for (let z = 4; z < 56; z += 4) k.floorDecal(b, x, s * (z + 2), 0.14, 4, 0, tint, 0.012, keep);
    for (const x of [-5.6, 5.6]) for (let z = 5; z < 56; z += 6) k.floorDecal(b, x, s * (z + 1), 0.13, 2, 0, tint, 0.012, keep);
    // Zebra crossings either side of the cross street, and stop bars.
    for (const z of [31.6, 40.4]) for (let x = -10.4; x <= 10.5; x += 1.3) k.floorDecal(b, x, s * z, 0.7, 2.4, 0, s > 0 ? '#cfc7b8' : '#7f7478', 0.013, keep * 0.3);
    for (const [x0, z] of [[-5.5, 43.2], [5.5, 28.8]] as const) k.floorDecal(b, x0, s * z, 0.4, 10.4, Math.PI / 2, tint, 0.013, keep);
    // Zebra from hall doors to the plaza.
    for (let x = -10.4; x <= 10.5; x += 1.3) k.floorDecal(b, x, s * 10.2, 0.7, 2.2, 0, s > 0 ? '#cfc7b8' : '#7f7478', 0.013, keep * 0.2);
    const bus = k.text('BUS', { color: '#ffffff', px: 180, weight: 600 });
    k.floorDecal(bus.uv, -8.4, s * 36, 2.4, 4.6, s > 0 ? 0 : Math.PI, tint, 0.013, keep);
    const ev = k.text('EVAC', { color: '#ffffff', px: 180, weight: 700, arrow: 1 });
    k.floorDecal(ev.uv, 8.4, s * 46, 6.2, 1.7, s > 0 ? Math.PI / 2 : -Math.PI / 2, '#39d0ff', 0.013, keep * 0.6);
    k.floorDecal(hazard(k), 0, s * 55.6, 20, 1.2, 0, '#ffffff', 0.012, 0.4);
    for (const [x, z] of [[-3, 21], [7, 33], [-6, 45], [3, 52]] as const) k.floorDecal(manhole(k), x, s * z, 0.9, 0.9, 0.4, '#8d8780', 0.011, 1);
    for (let i = 0; i < 20; i++) k.floorDecal(blots(k, `blot${i % 4}`, 91 + (i % 4) * 37, 26, 100), -11 + k.r() * 22, s * (3 + k.r() * 52), 2 + k.r() * 4, 2 + k.r() * 4, k.r() * 6, '#15130f', 0.008, 0.4);
    for (let i = 0; i < 9; i++) {
      const x = -9 + k.r() * 18, z = s * (8 + k.r() * 44), rot = (k.r() - 0.5) * 0.7;
      for (const d of [-0.8, 0.8]) k.floorDecal(tyre(k), x + d * Math.cos(rot), z + d * Math.sin(rot) * 0, 0.3, 7 + k.r() * 4, rot, '#0d0c0b', 0.009, 0.5);
    }
    for (let i = 0; i < 12; i++) k.floorDecal(cracks(k, 11 + (i % 3) * 29), -11 + k.r() * 22, s * (4 + k.r() * 50), 3 + k.r() * 4, 3 + k.r() * 4, k.r() * 6, '#0a0908', 0.009, 0.8);
    for (const [x, z, r] of [[-1, 33, 5], [5.2, 24.8, 4], [-9, 24, 5], [9.5, 42, 4.4], [-48, 23, 6], [34, 33, 6]] as const) k.floorDecal(scorch(k), x, s * z, r, r, k.r() * 6, '#0b0908', 0.01, 0.8);
    // Western street.
    for (let z = 16; z < 56; z += 7) k.floorDecal(b, -51.8, s * (z + 1.5), 0.16, 3, 0, tint, 0.012, keep);
    for (const x of [-41, -59]) for (let z = 15; z < 56; z += 4) k.floorDecal(b, x, s * (z + 2), 0.12, 4, 0, s > 0 ? '#f6c23a' : '#8a6a3a', 0.012, keep * 0.7);
    for (let i = 0; i < 12; i++) k.floorDecal(blots(k, `blot${i % 4}`, 91 + (i % 4) * 37, 26, 100), -59 + k.r() * 20, s * (15 + k.r() * 40), 2 + k.r() * 4, 2 + k.r() * 4, k.r() * 6, '#15130f', 0.008, 0.4);
    // Paved squares west: worn tracks and planted joints.
    for (let i = 0; i < 14; i++) k.floorDecal(blots(k, `blot${i % 4}`, 91 + (i % 4) * 37, 26, 100), -37 + k.r() * 20, s * (31 + k.r() * 10), 2 + k.r() * 4, 2 + k.r() * 4, k.r() * 6, '#2a241c', 0.008, 0.4);
    if (s > 0) for (let i = 0; i < 70; i++) {
      const e = [[-12.6, 0.4], [-17.6, 0.3], [12.5, 0.4], [-37.4, 0.4], [16.4, 0.4]][Math.floor(k.r() * 5)];
      k.grass(e[0] + (k.r() - 0.5) * e[1], 12.5 + k.r() * 43, 0.22, 46, ['#7f9a38', '#a9b04a', '#5f7f33'], 0);
    }
    // Fallen leaves, drifted to the kerbs in the south; ash and red leaf in the north.
    const n = s > 0 ? 2600 : 500;
    for (let i = 0; i < n; i++) {
      const side = k.r() < 0.5 ? -1 : 1, drift = Math.pow(k.r(), 2.2);
      const x = k.r() < 0.6 ? side * (12.2 - drift * 5 * side * 0 - drift * 4) : -37 + k.r() * 53;
      const z = s * (10 + k.r() * 46);
      if (x < -17.8 && x > -36.5 && (Math.abs(z) < 31 || Math.abs(z) > 41)) continue;
      const tilt = 0.02 + k.r() * 0.03;
      k.leaf([x, tilt, z], 0.1 + k.r() * 0.07, s > 0 ? X.AUTUMN : X.RED_LEAF, [0, 1, 0]);
    }
  }
  void m;
}

// ---------------------------------------------------------------- the jib and what it fell on

function jib(k: Kit): void {
  const m = k.m;
  const a: V3 = [-7, 0.8, 0], b: V3 = [24, 10.6, 0];
  X.truss(k, a, b, 1.46, 1.46, P.ochre, 1.55, 0.15);
  const d = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(d[0], d[1]), u = [d[0] / len, d[1] / len];
  const at = (q: number, up: number, z: number): V3 => [a[0] + u[0] * q - u[1] * up, a[1] + u[1] * q + u[0] * up, z];
  // Walkway along the top, so it reads as the way up.
  for (let q = 0.4; q < len - 0.4; q += 1.3) m.bar(at(q, 0.785, 0), at(q + 1.22, 0.785, 0), 1.1, 0.04, P.treadDark, 0.01);
  for (const z of [-0.62, 0.62]) m.bar(at(0.2, 0.8, z), at(len - 0.2, 0.8, z), 0.06, 0.06, P.yellow);
  for (let q = 1.6; q < len; q += 2.6) for (const z of [-0.78, 0.78]) {
    k.glowBox(at(q, 0.4, z)[0] - 0.09, at(q, 0.4, z)[1] - 0.09, z - 0.04, at(q, 0.4, z)[0] + 0.09, at(q, 0.4, z)[1] + 0.09, z + 0.04, q % 5.2 < 2.6 ? X.AMBER : '#ff6a1f', 16, 0.15);
    if (q % 5.2 < 2.6) k.lamp(at(q, 0.1, z * 1.7), X.AMBER, 3.4, 11);
  }
  // Torn tip beyond its foot, snapped stays, hoist ropes.
  for (let i = 0; i < 7; i++) m.tube([at(-0.1, 0.7 - (i % 2) * 1.4, -0.6 + (i % 3) * 0.6), at(-0.6, 0.5 - (i % 2) * 1.2, -0.7 + (i % 3) * 0.7), at(-1.0 - k.r() * 0.5, 0.1 - (i % 2) * 0.6, -0.9 + k.r() * 1.8)], 0.05, P.ochre, 5);
  for (const z of [-0.5, 0.2, 0.6]) m.cable(at(8, 0.8, z), at(27, 0.8, z * 2), 0.5 + z * 0.2, 0.025, P.black, 14);
  m.tube([at(15, -0.8, 0.6), [7.6, 4, 2.6], [6.8, 2.6, 5.4], [6.5, 2.45, 7]], 0.03, P.black, 6);
  m.tube([at(17, -0.8, -0.6), [9.5, 4.2, -2.8], [7.2, 2.9, -5.6], [6.5, 2.45, -7]], 0.03, P.black, 6);
  const t = k.text('SPIRE NINE WORKS', { color: '#17161a', bg: '#f5b81f', px: 110, spacing: '8px' });
  for (const s of [-1, 1]) {
    const c = at(11.5, 0, s * 0.79);
    k.m.at(c[0], c[1], c[2], () => {
      m.box(-2.4, -0.4, s * 0.0, 2.4, 0.4, s * 0.03, P.yellow, 0.01);
      k.decal(t.uv, [0, 0, s * 0.04], s > 0 ? 0 : Math.PI, 4.6, 4.6 / t.ratio, '#ffffff', 0, 0.6);
    }, 0, 0, Math.atan2(u[1], u[0]));
  }
  // Sparks where it lies on the truck.
  for (let i = 0; i < 26; i++) k.point([-1 + k.r() * 4, 2.6 + k.r() * 1.2, -1.4 + k.r() * 2.8], 0.022, 2.6, 1, '#ffa040', 6);
  k.lamp([0.6, 3.6, 1.6], '#ff8a2a', 7, 12);
  k.lamp([0.6, 3.6, -1.6], '#ff6a2a', 6, 12);

  // Counterweight: cast blocks in a steel cradle.
  m.box(8.95, 0, -2.55, 14.05, 0.3, 2.55, P.ochre, 0.04);
  for (const z of [-1.7, 0, 1.7]) m.box(9.05, 0.3, z - 0.78, 13.95, 2.16, z + 0.78, P.concMid, 0.08);
  for (const x of [9.6, 11.5, 13.4]) {
    m.box(x - 0.12, 0, -2.56, x + 0.12, 2.22, -2.46, P.ochre, 0.02);
    m.box(x - 0.12, 0, 2.46, x + 0.12, 2.22, 2.56, P.ochre, 0.02);
    m.box(x - 0.12, 2.12, -2.56, x + 0.12, 2.22, 2.56, P.ochre, 0.02);
  }
  const kg = k.text('24 T', { color: '#1a1918', px: 160 });
  for (const s of [-1, 1]) k.decal(kg.uv, [10.55, 1.2, s * 2.492], s > 0 ? 0 : Math.PI, 1.4, 0.8, '#ffffff', 0, 0.6);

  // The truck it fell on: a heavy ten-wheeler, its cab caved in.
  k.m.at(0.75, 0, 0, () => {
    const body = mat(L.paint, '#d8791e', 0.7, 1.3), dark = P.steelDark;
    m.box(-2.9, 0.75, -2.7, 2.9, 1.15, 2.7, dark, 0.05);
    for (const x of [-2.55, 2.55]) for (const z of [-2.0, 0, 2.0]) {
      m.rod([x - 0.42, 0.72, z], [x + 0.42, 0.72, z], 0.72, P.rubber, 20);
      m.rod([x + Math.sign(x) * 0.42, 0.72, z], [x + Math.sign(x) * 0.47, 0.72, z], 0.42, P.steel, 14);
      m.rod([x + Math.sign(x) * 0.47, 0.72, z], [x + Math.sign(x) * 0.52, 0.72, z], 0.14, body, 8);
    }
    m.prism([[-2.95, 1.1], [2.95, 1.1], [3.1, 1.5], [2.95, 2.1], [2.1, 2.5], [0.8, 2.15], [-0.6, 2.1], [-2.2, 2.45], [-2.95, 2.0], [-3.1, 1.5]], -2.9, 0.4, body);
    m.prism([[-2.8, 1.1], [2.8, 1.1], [2.9, 1.6], [2.6, 2.3], [1.4, 2.55], [-0.4, 2.0], [-2.6, 2.4], [-2.9, 1.6]], 0.4, 2.85, body);
    for (const s of [-1, 1]) {
      m.box(-2.3, 1.55, s * 2.86, 2.3, 2.05, s * 2.93, mat(L.clad, '#12161c', 0.25, 0.4), 0.03);
      m.box(-2.95, 0.5, s * 2.86, 2.95, 0.95, s * 3.0, dark, 0.05);
      for (const x of [-2.2, 2.2]) {
        k.glowBox(x - 0.28, 1.08, s * 2.9, x + 0.28, 1.28, s * 3.0, '#fff0d0', s > 0 ? 26 : 1.2);
        if (s > 0) {
          k.lamp([x, 1.2, 3.4], '#ffe9c4', 26, 24, [0, -0.06, 1], 30);
          k.cone([x, 1.18, 3.0], [x * 0.03, -0.03, 1], 12, 0.16, 2.3, '#ffe9c4', 0.38);
        }
      }
      k.decal(hazard(k), [0, 0.74, s * 3.01], s > 0 ? 0 : Math.PI, 5.6, 0.36, '#ffffff', 0, 0.6);
      k.glowBox(s * 2.96, 1.3, -2.2, s * 3.02, 1.4, -1.4, '#ff3a1a', 8, 0.5);
    }
    m.tube([[1.9, 1.2, -2.6], [1.95, 2.2, -2.7], [2.0, 2.6, -2.5]], 0.12, dark, 8);
  });
}

/** The crane's hook block lying in the road, 5 x 2.4 x 3. */
function hook(k: Kit, zero: boolean): void {
  const m = k.m, y = zero ? mat(L.rust, '#7a3b24') : P.yellow;
  m.prism([[-2.4, 0], [2.4, 0], [2.45, 1.0], [2.1, 1.95], [1.3, 2.38], [-1.3, 2.38], [-2.1, 1.95], [-2.45, 1.0]], -1.45, -0.9, y);
  m.prism([[-2.4, 0], [2.4, 0], [2.45, 1.0], [2.1, 1.95], [1.3, 2.38], [-1.3, 2.38], [-2.1, 1.95], [-2.45, 1.0]], 0.9, 1.45, y);
  m.box(-2.2, 0, -0.95, 2.2, 1.9, 0.95, P.steelDark, 0.06);
  for (const x of [-1.15, 1.15]) for (const z of [-0.6, 0, 0.6]) m.rod([x, 1.25, z - 0.16], [x, 1.25, z + 0.16], 1.02, P.steel, 24);
  for (const x of [-1.15, 1.15]) m.rod([x, 1.25, -1.5], [x, 1.25, 1.5], 0.26, P.steel, 14);
  for (const s of [-1, 1]) {
    k.decal(hazard(k), [0, 0.35, s * 1.46], s > 0 ? 0 : Math.PI, 4.4, 0.4, '#ffffff', 0, 0.5);
    const t = k.text('40 T', { color: '#17161a', px: 150 });
    k.decal(t.uv, [0, 1.45, s * 1.46], s > 0 ? 0 : Math.PI, 0.9, 0.5, '#ffffff', 0, 0.5);
  }
  if (zero) k.m.at(0, 0.2, 1.46, () => X.growth(k, 3.6, 1.6, 12, 0.3));
}

/** Street kiosk, 6 x 2.4 x 3 (x -18..-12). */
function newsstand(k: Kit, s: 1 | -1): void {
  const m = k.m, zero = s < 0;
  const body = zero ? P.black : P.teal, hex = zero ? X.CRIMSON : X.AMBER;
  k.m.at(-15, 0, s * 9.5, () => {
    m.box(-2.95, 0, -1.42, 2.95, 2.1, 1.42, zero ? P.machine : mat(L.tile, '#20706f'), 0.04);
    m.box(-3, 2.08, -1.5, 3, 2.4, 1.5, body, 0.05);
    for (const z of [-1, 1]) {
      m.box(-2.6, 0.9, z * 1.42, 2.6, 2.0, z * 1.46, P.black, 0.02);
      m.box(-2.7, 0.8, z * 1.4, 2.7, 0.9, z * 1.62, P.wood, 0.02);
      k.holo([-1.35, 1.45, z * 1.48], z > 0 ? 0 : Math.PI, 2.4, 0.98, zero ? '#ff2040' : '#36c9ff', zero ? 1.2 : 1.6, 1);
      k.holo([1.35, 1.45, z * 1.48], z > 0 ? 0 : Math.PI, 2.4, 0.98, zero ? '#ff4050' : '#ff9a3a', zero ? 1.0 : 1.6, 2);
      const t = k.text(zero ? 'NO SIGNAL' : 'LATE EDITION', { color: hex, glow: true, px: 110, spacing: '6px' });
      k.neon(t.uv, [0, 2.24, z * 1.52], z > 0 ? 0 : Math.PI, 0.26 * t.ratio, 0.26, zero ? 2 : 4, zero ? 0.9 : 0);
      k.lamp([-1.4, 1.5, z * 2.2], zero ? X.CRIMSON : '#45c8ff', zero ? 1.4 : 3, 9);
      k.lamp([1.4, 1.5, z * 2.2], zero ? X.CRIMSON : X.AMBER, zero ? 1.4 : 3.5, 9);
    }
    for (const x of [-1, 1]) {
      m.box(x * 2.95, 0.4, -1.0, x * 3.0, 1.9, 1.0, P.black, 0.02);
      k.neon(k.text('9', { color: hex, glow: true, px: 200 }).uv, [x * 3.02, 1.15, 0], (x * Math.PI) / 2, 0.9, 1.2, zero ? 1.5 : 3.6, zero ? 0.9 : 0);
      k.lamp([x * 3.6, 1.2, 0], hex, zero ? 1 : 2.4, 8);
    }
    if (!zero) {
      X.onFace(k, 'z', 1.42, 1, 0, 2.5, () => X.awning(k, 5.6, 0.8, P.clothOrange, 0.3));
      X.onFace(k, 'z', -1.42, -1, 0, 2.5, () => X.awning(k, 5.6, 0.8, P.clothOrange, 0.3));
      for (let i = 0; i < 5; i++) k.leafCloud([-2.2 + i * 1.1, 2.55, 0], 0.42, 46, i % 2 ? X.GREEN : X.BLOSSOM, 0.13, 0.6, 0.1);
    } else k.m.at(0.4, 0, -1.42, () => X.growth(k, 5, 2.2, 18, 0.35), Math.PI);
  });
}

function planter(k: Kit, s: 1 | -1): void {
  const m = k.m, zero = s < 0;
  k.m.at(14.5, 0, s * 14, () => {
    const c = zero ? P.concN : P.concS;
    m.box(-1, 0, -2, 1, 0.9, -1.75, c, 0.05);
    m.box(-1, 0, 1.75, 1, 0.9, 2, c, 0.05);
    m.box(-1, 0, -2, -0.75, 0.9, 2, c, 0.05);
    m.box(0.75, 0, -2, 1, 0.9, 2, c, 0.05);
    m.box(-0.8, 0, -1.8, 0.8, 0.8, 1.8, P.dirt, 0.02);
    for (const x of [-1, 1]) m.box(x * 0.98, 0.12, -1.6, x * 1.04, 0.3, 1.6, zero ? P.black : P.tileTeal, 0.01);
    if (!zero) {
      k.thin = 2;
      k.tree(0, 0.8, -0.5, 7.2, 2.7, X.AUTUMN, 1.35);
      k.thin = 1;
      for (let i = 0; i < 8; i++) k.leafCloud([(k.r() - 0.5) * 1.2, 0.95, -1.6 + i * 0.45], 0.36, 46, i % 3 ? X.GREEN : X.BLOSSOM, 0.13, 0.7, 0.1);
      k.glowBox(-0.5, 0.8, -1.2, -0.42, 0.95, -1.12, X.AMBER, 20);
      k.lamp([0, 1.1, -0.5], X.AMBER, 9, 9, [0, 1, 0], 60);
    } else {
      k.tree(0, 0.8, 0, 5.2, 1.6, X.RED_LEAF, 0.3);
      k.m.at(-1, 0, 0, () => X.growth(k, 3, 0.7, 10, 0.3), -Math.PI / 2);
    }
  });
}

function wrecks(k: Kit, s: 1 | -1): void {
  const zero = s < 0, yaw = zero ? Math.PI : 0;
  // Bus: 3 wide, 3.2 tall, 12 long.
  k.m.at(-10.5, 0, s * 24, () => X.bus(k, 3, 3.2, 12, zero ? '#3a3034' : '#e9e2d2', zero ? '#6a1420' : '#12958f', zero ? 'OUT OF SERVICE' : '9 HARBOUR', zero), yaw);
  k.m.at(-8.5, 0, s * 15, () => X.vanTaxi(k, 3, 2.2, 4, zero ? '#5a4020' : '#f4b71d'), yaw);
  k.m.at(1, 0, s * 32.25, () => X.car(k, 2, 1.5, 4.5, zero ? '#3a1418' : '#c43324', zero ? 'off' : 'hazard'), yaw);
  k.m.at(10, 0, s * 42.25, () => X.car(k, 2, 1.5, 4.5, zero ? '#26262c' : '#1f7fc4', zero ? 'off' : 'hazard'), yaw + Math.PI);
  if (zero) {
    X.onFace(k, 'x', -9, 1, -24, 0, () => X.growth(k, 10, 2.6, 26, 0.35));
    k.m.at(-10.5, 3.2, -24, () => X.growth(k, 2.4, 5, 12, 0.35), 0, -Math.PI / 2);
    X.tendril(k, [[-13.5, 0.1, -32], [-12.6, 1.6, -29.5], [-11.4, 3.3, -27], [-10.2, 3.5, -23], [-9.2, 3.2, -19], [-8.4, 0.8, -17.2]], 0.16);
  }
  k.m.at(5, 0, s * 26, () => {
    X.blastWall(k, 6, 3, 1, P.concS2, zero);
    if (!zero) {
      const t = k.text('HOLD HERE', { color: '#1c1a18', px: 150, spacing: '6px' });
      k.decal(t.uv, [0, 1.75, -0.47], Math.PI, 3.6, 3.6 / t.ratio, '#ffffff', 0, 0.4);
      k.decal(roundel(k), [0, 1.8, 0.46], 0, 1.5, 1.5, '#2459b8', 0, 0.4);
      k.decal(hazard(k), [0, 0.34, 0.49], 0, 5.8, 0.4, '#ffffff', 0, 0.5);
      k.decal(hazard(k), [0, 0.34, -0.49], Math.PI, 5.8, 0.4, '#ffffff', 0, 0.5);
    }
  });
  for (const x of [-10.5, -4.5, 4.5, 10.5]) k.m.at(x, 0, s * 48.4, () => jersey(k, 3, 1.1, 0.8, zero), Math.PI / 2);
  if (!zero) for (const x of [-10.5, -4.5, 4.5, 10.5]) {
    k.glowBox(x - 0.08, 1.1, 48.32, x + 0.08, 1.24, 48.48, '#ff9a1f', 20, 0.4);
    k.lamp([x, 1.4, 48.4], '#ff9a1f', 1.4, 6);
  }
  for (const [x, z, t] of [[-15, 33.5, 'CROSS A'], [-25, 38.5, 'CROSS B'], [15, 38.5, 'CROSS C'], [31, 33.5, 'CROSS D']] as const) {
    k.m.at(x, 0, s * z, () => {
      if (zero) slabs(k, 2, 3, 5);
      else {
        gabion(k, 2, 3, 5);
        for (const q of [-1, 1]) {
          const g = k.text(t, { color: '#f2ead8', bg: '#1d4f9e', px: 70, sub: 'UEFC CIVIL DEFENCE' });
          k.m.box(q * 1.0, 1.55, -0.9, q * 1.04, 2.35, 0.9, P.blue, 0.01);
          k.decal(g.uv, [q * 1.05, 1.95, 0], (q * Math.PI) / 2, 1.7, 1.7 / g.ratio, '#ffffff', 0, 0.6);
        }
      }
    });
  }
  k.m.at(6.5, 0, s * 7.5, () => hook(k, zero), zero ? Math.PI : 0);
  newsstand(k, s);
  planter(k, s);
}

// ---------------------------------------------------------------- overhead

function overhead(k: Kit): void {
  const m = k.m;
  // South: light strings and paper lanterns from the apartments to the tower.
  const warm = ['#ffc27a', '#ff9a4a', '#ffd9a0'];
  for (const [z, y] of [[16.5, 7.3], [21, 7.6], [28.6, 7.4]] as const) X.festoon(k, [-17.9, y, z], [21.6, y + 0.6, Math.min(z, 19.5)], 2.0, warm, 1.0, 0.75);
  X.festoon(k, [-17.9, 7.7, 30.5], [20.6, 8.2, 20], 2.3, ['#ff5a8a', '#ffb03a', '#39d0ff'], 1.1, 0.7);
  for (const [x, z, c] of [[-13.6, 18.6, '#ff5a2a'], [-9.5, 21.6, '#ffb03a'], [-14.5, 25, '#ff3a6a'], [-5.5, 17.2, '#ffb03a'], [4, 18.3, '#ff6a2a']] as const) {
    const y = 5.2 + k.r() * 0.6;
    k.m.at(x, y, z, () => {
      m.rod([0, 0.4, 0], [0, 2.0, 0], 0.01, P.black, 4);
      m.lathe([[0.06, -0.42], [0.14, -0.4], [0.1, -0.36]], P.black, 10);
      m.lathe([[0.14, 0.36], [0.1, 0.42], [0.02, 0.44]], P.black, 10);
      k.glowBall([0, 0, 0], 0.34, 0.38, c, 1.7, 0, 16);
      for (let i = 1; i < 6; i++) {
        const yy = -0.38 + i * 0.127, r = 0.345 * Math.sqrt(Math.max(0, 1 - (yy / 0.39) ** 2));
        m.lathe([[r, yy - 0.006], [r + 0.012, yy], [r, yy + 0.006]], P.red, 16);
      }
      k.lamp([0, -0.6, 0], c, 4, 10);
    });
  }
  // Prayer-flag pennants across the cross street, south.
  const pen = [P.clothTeal, P.clothOrange, P.cloth, P.clothRed, P.clothBlue];
  for (const [a, b] of [[[-17.9, 7.2, 31.2], [-2, 5.6, 40.5]], [[-17.8, 4.3, 41], [12, 6.2, 34]]] as [V3, V3][]) {
    m.cable(a, b, 0.7, 0.012, P.black, 12);
    for (let i = 1; i < 24; i++) {
      const t = i / 24, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - 2.8 * t * (1 - t), z = a[2] + (b[2] - a[2]) * t;
      const ux = (b[0] - a[0]) / 30 * 0.22, uz = (b[2] - a[2]) / 30 * 0.22;
      const uw = Math.hypot(ux, uz);
      k.m.at(x, y, z, () => m.prism([[-uw, 0], [0, -0.42], [uw, 0]], -0.006, 0.006, pen[i % 5]), -Math.atan2(uz, ux), 0.08 * Math.sin(i * 1.7));
    }
  }
  // Signals over both crossings, hung from wires.
  for (const s of [1, -1]) {
    m.cable([-17.9, 7.6, s * 30.8], [21.6, 8.4, s * 20.4], 0.9, 0.02, P.black, 14);
    for (const x of [-4.6, 4.6]) {
      const y = 6.0;
      k.m.at(x, y, s * 25.8, () => {
        m.rod([0, 0.5, 0], [0, 1.4, 0], 0.02, P.black, 5);
        m.box(-0.2, -0.6, -0.16, 0.2, 0.55, 0.16, P.yellow, 0.04);
        for (const q of [-1, 1]) for (const [yy, c, kk] of [[0.32, '#ff2a1a', s > 0 ? 18 : 24], [0, '#ffb020', s > 0 ? 0.4 : 0.2], [-0.32, '#26ff8a', 0.4]] as const) {
          m.rod([0, yy, q * 0.15], [0, yy, q * 0.24], 0.15, P.black, 12);
          k.glowBox(-0.09, yy - 0.09, q * 0.2, 0.09, yy + 0.09, q * 0.23, c, kk, s < 0 ? 0.9 : 0);
        }
        k.lamp([0, 0.3, 0.9], '#ff2a1a', 2, 8);
        k.lamp([0, 0.3, -0.9], '#ff2a1a', 2, 8);
      });
    }
  }
  // North: cut wires, black cables, chains.
  for (const [a, b, sg] of [[[-17.9, 7.6, -16], [21.6, 8.6, -18], 1.5], [[-17.9, 7.2, -24], [21.6, 9.2, -19.5], 2.2], [[-17.9, 7.4, -30], [20.5, 8.2, -20.5], 2.6]] as [V3, V3, number][]) {
    m.cable(a, b, sg, 0.05, P.machine, 16);
    m.cable([a[0], a[1] - 0.3, a[2] - 0.4], [b[0], b[1] - 0.6, b[2]], sg * 1.25, 0.03, P.black, 16);
  }
  X.tendril(k, [[-17.8, 6.6, -27], [-12, 5.6, -26], [-5, 6.4, -24], [3, 8.2, -22], [12, 9.2, -20.6], [21.5, 9.6, -19.5]], 0.22);
  for (let i = 0; i < 14; i++) {
    const t = k.r(), x = -14 + t * 32, y = 6 + t * 2.6;
    m.tube([[x, y, -24 + t * 3], [x + 0.2, y - 0.8, -24 + t * 3 + 0.1], [x + 0.1, y - 1.2 - k.r() * 1.6, -24 + t * 3]], 0.03, P.machine, 5);
  }
}

export const jerseyPaint: Mat = P.concS2;

export function avenue(k: Kit): void {
  road(k);
  jib(k);
  for (const s of [1, -1] as const) wrecks(k, s);
  overhead(k);
}
