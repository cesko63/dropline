import type * as THREE from 'three';

/**
 * The bounced light: for every metre of the map, how much light arrives, from
 * where, and how much of the sky is open. `pnpm bake:spire-nine` traces it
 * (`bake/trace.ts`) and packs it into a file; the game unpacks that into two
 * volume textures, which surfaces and fog read.
 */

export interface Lamp {
  p: [number, number, number];
  /** Radiant intensity, linear rgb. */
  c: [number, number, number];
  range: number;
  /** Optional aim and cosine of the cone's half angle. */
  d?: [number, number, number];
  cone?: number;
}

/** What the map's boxes are put into while it is built: the voxels the light is traced through, or nothing in the game. */
export interface VoxSink {
  /** Oriented box: centre, half size, rotation. Emission is radiance, linear rgb. */
  box(c: THREE.Vector3, h: THREE.Vector3, q: THREE.Quaternion | null, rgb: [number, number, number], glow?: [number, number, number]): void;
}

/** Metres a voxel is wide, the grid's low corner, its voxels, and its probes (1 m apart). */
export const VOX = 0.5;
export const ORG = [-70, -2, -90] as const;
export const VD = [280, 72, 360] as const;
export const PD = [140, 36, 180] as const;
const [X, Y, Z] = PD;
export const PROBES = X * Y * Z;

// ---- the file
//
// 13 numbers for every probe: light of each colour (steps of 1/32 of a doubling), the
// direction it comes from (x y z over light, for each colour) and the share of open sky.
// Each is kept as its difference from what its neighbours lead one to expect, which is
// mostly near nothing and packs well. Probes inside walls have no light.

const STEPS = 32;
/** Darkest light kept is 2^-DARK. */
const DARK = 12;
const DIR = 96;
const PLANES = 13;
/** The plane a plane is likened to (another colour of the same thing), or -1. */
const LIKE = [-1, 0, 1, -1, -1, -1, 3, 4, 5, 6, 7, 8, -1];
const LIKELY = 0.85;
/** Bytes before packing: which probes are open, light in two bytes, the rest in one. */
export const PACKED = PROBES * (1 + 3 * 2 + 10);

/** Goes through a plane in order: `at` is given the place and the expected value, and returns the value there. */
function walk(open: Uint8Array, v: Int16Array, like: Int16Array | null, at: (i: number, expected: number) => number): void {
  for (let z = 0, i = 0; z < Z; z++) {
    for (let y = 0; y < Y; y++) {
      for (let x = 0; x < X; x++, i++) {
        if (!open[i]) continue;
        let s = 0, l = 0, n = 0;
        if (x && open[i - 1]) {
          s += v[i - 1];
          if (like) l += like[i - 1];
          n++;
        }
        if (y && open[i - X]) {
          s += v[i - X];
          if (like) l += like[i - X];
          n++;
        }
        if (z && open[i - X * Y]) {
          s += v[i - X * Y];
          if (like) l += like[i - X * Y];
          n++;
        }
        let e = n ? s / n : 0;
        if (like && n) e += (like[i] - l / n) * LIKELY;
        v[i] = at(i, Math.round(e));
      }
    }
  }
}

/** From the tracer's four volumes: light and direction of each colour, and (open, sky). */
export function packLight(r: Float32Array, g: Float32Array, b: Float32Array, a: Float32Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(PACKED);
  const open = out.subarray(0, PROBES);
  for (let i = 0; i < PROBES; i++) open[i] = a[i * 4] > 0.5 ? 1 : 0;
  const rgb = [r, g, b];
  const value = (p: number, i: number): number => {
    if (p < 3) return Math.round((Math.log2(Math.max(rgb[p][i * 4], 2 ** -DARK)) + DARK) * STEPS);
    if (p === 12) return Math.round(Math.min(1, a[i * 4 + 1]) * 255);
    const c = rgb[Math.floor((p - 3) / 3)];
    return Math.round(Math.max(-1, Math.min(1, c[i * 4 + 1 + ((p - 3) % 3)] / Math.max(c[i * 4], 1e-5))) * DIR);
  };
  const planes: Int16Array[] = [];
  let o = PROBES;
  for (let p = 0; p < PLANES; p++) {
    const v = new Int16Array(PROBES);
    planes.push(v);
    walk(open, v, LIKE[p] < 0 ? null : planes[LIKE[p]], (i, e) => {
      const x = value(p, i);
      const d = x - e, u = d < 0 ? -2 * d - 1 : 2 * d;
      out[o + i] = p < 3 ? u : d;
      if (p < 3) out[o + PROBES + i] = u >> 8;
      return x;
    });
    o += p < 3 ? 2 * PROBES : PROBES;
  }
  return out;
}

export interface LightVolumes {
  /** Light of each colour, 0 inside walls; RGB9E5. */
  light: Uint32Array<ArrayBuffer>;
  /** Three tiers, one over the other: (Rx Ry Rz Gx), (Gy Gz Bx By), (Bz, 0, sky, open), all 0 inside walls. */
  dir: Uint8Array<ArrayBuffer>;
}

export function unpackLight(file: Uint8Array): LightVolumes {
  if (file.length !== PACKED) throw new Error(`the baked light is ${file.length} bytes, not ${PACKED}`);
  const open = file.subarray(0, PROBES);
  const light = new Uint32Array(PROBES);
  const dir = new Uint8Array(PROBES * 12);
  const planes: Int16Array[] = [];
  let o = PROBES;
  for (let p = 0; p < PLANES; p++) {
    const v = new Int16Array(PROBES), low = file.subarray(o, o + PROBES);
    planes.push(v);
    const like = LIKE[p] < 0 ? null : planes[LIKE[p]];
    if (p < 3) {
      const high = file.subarray(o + PROBES, o + 2 * PROBES);
      walk(open, v, like, (i, e) => {
        const u = low[i] | (high[i] << 8);
        return e + (u & 1 ? -(u + 1) / 2 : u / 2);
      });
      o += 2 * PROBES;
      continue;
    }
    // Values span less than 256, so one byte of the difference says it all.
    walk(open, v, like, p === 12 ? (i, e) => (low[i] + e) & 255 : (i, e) => ((low[i] + e) << 24) >> 24);
    o += PROBES;
    // Where it goes: which tier of four numbers, and which of them.
    const slot = p === 12 ? 10 : p - 3;
    spread(dir, slot >> 2, slot & 3, (i) => (open[i] ? (p === 12 ? v[i] : Math.round((v[i] / DIR) * 127.5 + 127.5)) : 0));
  }
  spread(dir, 2, 3, (i) => open[i] * 255);
  const [r, g, b] = planes;
  for (let i = 0; i < PROBES; i++) if (open[i]) light[i] = rgb9e5(level(r[i]), level(g[i]), level(b[i]));
  return { light, dir };
}

/** Fills one number of one tier of the volume of directions. */
function spread(dir: Uint8Array, tier: number, part: number, f: (i: number) => number): void {
  for (let z = 0, i = 0; z < Z; z++) {
    let o = X * Y * (tier + 3 * z) * 4 + part;
    for (let n = 0; n < X * Y; n++, i++, o += 4) dir[o] = f(i);
  }
}
const LEVELS = Float64Array.from({ length: STEPS * 24 }, (_, i) => 2 ** (i / STEPS - DARK));
const level = (v: number): number => LEVELS[Math.max(0, Math.min(LEVELS.length - 1, v))];

/** Three numbers that share an exponent. */
export function rgb9e5(r: number, g: number, b: number): number {
  const m = Math.max(r, g, b);
  let e = Math.max(-15, Math.floor(Math.log2(m)) + 1);
  if (Math.round(m * 2 ** (9 - e)) > 511) e++;
  const s = 2 ** (9 - e);
  return (((e + 15) << 27) | (Math.round(b * s) << 18) | (Math.round(g * s) << 9) | Math.round(r * s)) >>> 0;
}
