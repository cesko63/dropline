import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BONES } from '../rig';
import type { BoneMeshes } from './forge';
import type { SuitBuild } from './parts';

/**
 * One build of a suit as three skinned meshes (body, lights, markings) instead
 * of a mesh per bone: every part is rigidly bound to the one thing that moves
 * it, so the whole suit draws in three calls and casts its shadow in one.
 *
 * The parts stay in their bones' own space (the skeleton's bind is identity),
 * so the surface detail, which is cut in that space, never swims as a limb moves.
 */

/** What moves the suit's parts: the skeleton's bones, the launcher's arm, ram and rod, the two jet nozzles and the weapon's coolant cell. */
export const SLOTS = [...BONES, 'boom', 'ram', 'rod', 'nozzle0', 'nozzle1', 'cell'] as const;
export type Slot = (typeof SLOTS)[number];

export interface SkinnedLevel {
  body: THREE.BufferGeometry;
  glow?: THREE.BufferGeometry;
  decal?: THREE.BufferGeometry;
}

/**
 * What the card keeps of a drawn suit, in fewer bytes: the facing in a byte a
 * axis, the colour in two bytes a channel (dark suit colours need more than one),
 * and roughness, metal, wear and kind in a byte each. 60 bytes a corner become 33,
 * and then repeated corners are kept once.
 */
export function pack(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const to = (name: string, Kind: Int8ArrayConstructor | Uint8ArrayConstructor | Uint16ArrayConstructor, scale: number): void => {
    const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!a) return;
    const out = new Kind(a.array.length);
    const lo = Kind === Int8Array ? -scale : 0;
    for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.min(scale, Math.max(lo, a.array[i] * scale)));
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize, true));
  };
  to('normal', Int8Array, 127);
  to('color', Uint16Array, 65535);
  to('surf', Uint8Array, 255);
  return weld(g);
}

type Numbers = Float32Array | Int8Array | Uint8Array | Uint16Array;

/**
 * Corners that match to the last byte are kept once and shared by index: three of
 * every four corners of a suit repeat one before them, so this keeps about a quarter
 * of them. The picture is the same, the card holds and shades fewer corners.
 */
function weld(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const attrs = Object.entries(g.attributes) as [string, THREE.BufferAttribute][];
  const n = g.getAttribute('position').count;
  const raw = attrs.map(([, a]) => {
    const t = a.array as Numbers;
    return { b: new Uint8Array(t.buffer, t.byteOffset, t.byteLength), s: t.BYTES_PER_ELEMENT * a.itemSize };
  });
  const same = (i: number, j: number): boolean => {
    for (const { b, s } of raw) for (let k = 0; k < s; k++) if (b[i * s + k] !== b[j * s + k]) return false;
    return true;
  };
  const size = 1 << Math.ceil(Math.log2(n * 2 + 1));
  const table = new Int32Array(size).fill(-1);
  const index = new Uint32Array(n);
  const kept: number[] = [];
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (const { b, s } of raw) for (let k = i * s, end = k + s; k < end; k++) h = Math.imul(h ^ b[k], 16777619);
    for (let slot = h & (size - 1); ; slot = (slot + 1) & (size - 1)) {
      const j = table[slot];
      if (j < 0) {
        table[slot] = i;
        index[i] = kept.length;
        kept.push(i);
        break;
      }
      if (same(i, j)) {
        index[i] = index[j];
        break;
      }
    }
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of attrs) {
    const src = a.array as Numbers, s = a.itemSize;
    const dst = new (src.constructor as new (n: number) => Numbers)(kept.length * s);
    kept.forEach((v, i) => dst.set(src.subarray(v * s, v * s + s), i * s));
    out.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
  }
  out.setIndex(new THREE.BufferAttribute(kept.length > 65535 ? index : Uint16Array.from(index), 1));
  g.dispose();
  return out;
}

/** Merges a suit build into one skinned geometry per material. */
export function skinLevel(b: SuitBuild): SkinnedLevel {
  const parts = (slot: Slot): BoneMeshes | undefined => {
    if (slot === 'boom' || slot === 'ram' || slot === 'rod') return b.mount.parts[slot];
    if (slot === 'nozzle0' || slot === 'nozzle1') return b.nozzle;
    if (slot === 'cell') return b.cell;
    return b.bones[slot];
  };
  const merged = (kind: keyof BoneMeshes): THREE.BufferGeometry | undefined => {
    const list: THREE.BufferGeometry[] = [];
    SLOTS.forEach((slot, i) => {
      const geo = parts(slot)?.[kind];
      if (!geo) return;
      const g = geo.clone();
      const n = g.getAttribute('position').count;
      const index = new Uint8Array(n * 4);
      const weight = new Uint8Array(n * 4);
      for (let v = 0; v < n; v++) {
        index[v * 4] = i;
        weight[v * 4] = 255;
      }
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(index, 4));
      g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(weight, 4, true));
      list.push(g);
    });
    if (!list.length) return undefined;
    const m = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!m) throw new Error(`suit ${kind} parts do not share their attributes`);
    return pack(m);
  };
  return { body: merged('body')!, glow: merged('glow'), decal: merged('decal') };
}
