import * as THREE from 'three';
import { eulerDegToQuat, type MapBox, type MapData } from '@dropline/shared';
import { mat, type Mat } from '../build';
import type { Kit } from '../kit';
import { L } from '../textures';
import { avenue } from './avenue';
import { edges } from './edges';
import { houses } from './houses';
import { P, Z } from './paint';
import { rail } from './rail';
import { skyline } from './skyline';
import { spire } from './spire';
import { yards } from './yards';

/**
 * The layout is the game's own box list. Every solid box is drawn
 * here or by one of the modules (which stay within a hand's width of it), and
 * all of them shape the light.
 */

/** Boxes a module draws as something else. Their collision is unchanged. */
const DRAWN = /^(jib|jib-cab|jib-counterweight|[sn]-(bus|taxi(-hood)?|newsstand|hook(-top)?|blastwall|car2?(-top)?|jersey.*|planter|cross-[abcd]|carriage|rail-stair|deck-stair|cont-[ab]|apt-stair|apt-tank[23]?|spire-stair[12]|scaffold-stair|spire-glass|lobby-wall2?|lobby-desk|l2-studs2?|l2-crates|l3-.*|hoarding|girders[12]|c[1-6]|generator|pallets|screen-door[12]|yard-b[12]|office-crate)|hall-stair-[sn]|crane-base|scaffold-(pole|l[23]).*)$/;

const wallSkin = (id: string): { out: Mat; low?: Mat; inn: Mat; ax: 0 | 2; sgn: number } | null => {
  let k: RegExpMatchArray | null;
  if ((k = id.match(/^hall-([wesn])-\d+$/))) return { out: P.concS, low: P.tileCream, inn: mat(L.plaster, '#d8d2c4', 0.9, 0.5), ax: k[1] === 'w' || k[1] === 'e' ? 0 : 2, sgn: k[1] === 'e' || k[1] === 's' ? 1 : -1 };
  if ((k = id.match(/^([sn])-apt-(w|e|in|out)-\d+$/))) {
    const zero = k[1] === 'n', s = zero ? -1 : 1;
    const ax = k[2] === 'w' || k[2] === 'e' ? 0 : 2;
    const sgn = k[2] === 'e' ? 1 : k[2] === 'w' ? -1 : k[2] === 'out' ? s : -s;
    return { out: zero ? P.plasterPlum : P.plasterOchre, low: zero ? P.brickDark : P.tileTeal, inn: zero ? P.plasterGrey : P.plasterCream, ax, sgn };
  }
  if ((k = id.match(/^([sn])-office-(w|e|in)-\d+$/))) {
    const zero = k[1] === 'n', s = zero ? -1 : 1;
    return { out: zero ? P.concN : P.concS, inn: zero ? P.plasterGrey : mat(L.plaster, '#dfe6ea'), ax: k[2] === 'in' ? 2 : 0, sgn: k[2] === 'e' ? 1 : k[2] === 'w' ? -1 : -s };
  }
  if ((k = id.match(/^([sn])-hut-(w|in|out)-\d+$/))) {
    const zero = k[1] === 'n', s = zero ? -1 : 1;
    return { out: zero ? P.corrBlack : P.corrYellow, inn: P.plasterCream, ax: k[2] === 'w' ? 0 : 2, sgn: k[2] === 'w' ? -1 : k[2] === 'out' ? s : -s };
  }
  if ((k = id.match(/^concourse-([sn])-\d+$/))) return { out: k[1] === 's' ? P.concS : P.concN, inn: P.tileCream, ax: 2, sgn: k[1] === 's' ? 1 : -1 };
  return null;
};

function paintFor(b: MapBox): Mat {
  const id = b.id, zero = b.pos[2] < -2, c = zero ? P.concN : P.concS;
  if (/apt-roof|office-roof|hall-roof-/.test(id)) return P.roof;
  if (/apt-floor2/.test(id)) return zero ? P.concN2 : P.wood;
  if (/hall-floor2/.test(id)) return mat(L.clad, '#dcdad4', 1.3, 0.3);
  if (/hut-roof/.test(id)) return P.corrGrey;
  if (id === 'hall-roofhouse') return P.tileTeal;
  if (id === 'hall-counter') return P.wood;
  if (id === 'hall-pillar') return P.tileTeal;
  if (id === 'station-box') return P.tileCream;
  if (id === 'station-canopy') return P.cladWhite;
  if (/^station-col/.test(id)) return P.cladTeal;
  if (/^station-pier/.test(id)) return P.concMid;
  if (/concourse-gates/.test(id)) return P.cladWhite;
  if (/concourse-kiosk/.test(id)) return zero ? P.black : P.tileOchre;
  if (/concourse-board/.test(id)) return P.black;
  if (/deck-box/.test(id)) return zero ? P.machine : P.tileCream;
  if (/landing/.test(id)) return P.treadDark;
  if (/^col-/.test(id)) return P.concMid;
  if (id === 'spire-core') return P.concMid;
  if (/^spire-l[23]/.test(id)) return P.slab;
  if (/depot/.test(id)) return zero ? Z.wall : P.concS;
  if (/^n-(line|screen|buttress|end)/.test(id)) return Z.wall;
  if (/^s-(line|screen|buttress|end)/.test(id)) return P.concS;
  if (/office-desk/.test(id)) return P.wood;
  if (/edge/.test(id)) return zero ? P.concN2 : P.concS2;
  if (b.mat === 'steel') return P.steel;
  if (b.mat === 'girder') return P.ochre;
  return c;
}

const bounce = (p: Mat): [number, number, number] => p.c.map((v) => Math.min(0.75, 0.05 + v * 0.6)) as [number, number, number];

function place(b: MapBox): { q: THREE.Quaternion; h: THREE.Vector3; p: THREE.Vector3 } {
  const e = eulerDegToQuat(b.rot);
  return { q: new THREE.Quaternion(e.x, e.y, e.z, e.w), h: new THREE.Vector3(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2), p: new THREE.Vector3(b.pos[0], b.pos[1], b.pos[2]) };
}

function ground(k: Kit): void {
  const g = k.ground;
  g.box(-60, -1, -80, -38, 0, 80, P.asphalt, 0);
  g.box(-38, -1, -80, -16, 0, 80, P.paver, 0);
  g.box(-16, -1, -80, -12, 0, 80, P.paver, 0);
  g.box(-12, -1, -80, 12, 0, 80, P.asphalt, 0);
  g.box(12, -1, -80, 16, 0, 80, P.paver, 0);
  // The site: plaza round the tower, mud and slabs behind it, the yards paved.
  g.box(16, -1, -22, 60, 0, 22, P.slab, 0);
  for (const s of [1, -1]) {
    g.box(16, -1, s * 22, 60, 0, s * 41, P.paver, 0);
    g.box(16, -1, s * 41, 60, 0, s * 56.5, P.dirt, 0);
    g.box(16, -1, s * 56.5, 60, 0, s * 80, P.slab, 0);
    g.box(53, -0.5, s * 2, 60, 0.004, s * 41, P.dirt, 0);
    for (let i = 0; i < 7; i++) g.box(33 + (i % 2) * 0.2, 0, s * (41.6 + i * 2.1), 35.4, 0.025, s * (43.4 + i * 2.1), P.woodGrey, 0.01);
  }
  // Apartments: boards and tiles indoors.
  g.box(-35.5, 0, 14.9, -18.5, 0.012, 30.5, mat(L.wood, '#d6b68c', 0.9, 0.3), 0);
  g.box(-35.5, 0, -30.5, -18.5, 0.012, -14.9, mat(L.wood, '#7a5e54', 1, 1), 0);
  g.box(-35.5, 0, 41.5, -18.5, 0.012, 56.5, mat(L.tile, '#c6ccd0', 1.2, 0.4), 0);
  g.box(-35.5, 0, -56.5, -18.5, 0.012, -41.5, mat(L.tile, '#6a636c', 1.2, 1), 0);
}

export function dress(k: Kit, map: MapData): void {
  ground(k);
  for (const b of map.boxes) {
    // `fit` boxes are only there to be solid where the modules draw something.
    if (b.mat === 'clip' || b.id.startsWith('fit-')) continue;
    const { q, h, p } = place(b);
    const gnd = b.id.startsWith('ground');
    const skin = wallSkin(b.id);
    const paint = gnd ? P.asphalt : skin ? skin.out : paintFor(b);
    if (b.mat !== 'glass' && !/^jib$|scaffold-(l|pole)|girders|stair/.test(b.id)) k.vox.box(p, h, b.rot ? q : null, gnd ? [0.2, 0.19, 0.18] : bounce(paint));
    if (gnd || DRAWN.test(b.id) || b.id.startsWith('ground')) continue;
    if (skin) {
      const lo = [p.x - h.x, p.y - h.y, p.z - h.z], hi = [p.x + h.x, p.y + h.y, p.z + h.z];
      const mid = (lo[skin.ax] + hi[skin.ax]) / 2;
      const cut = (a: number, c: number, y0: number, y1: number, m: Mat): void => {
        const A = [...lo], B = [...hi];
        A[skin.ax] = a;
        B[skin.ax] = c;
        A[1] = y0;
        B[1] = y1;
        k.m.box(A[0], A[1], A[2], B[0], B[1], B[2], m, 0.012);
      };
      const [oa, ob, ia, ib] = skin.sgn > 0 ? [mid, hi[skin.ax], lo[skin.ax], mid] : [lo[skin.ax], mid, mid, hi[skin.ax]];
      cut(ia, ib, lo[1], hi[1], skin.inn);
      if (skin.low && lo[1] < 3.6 && hi[1] > 3.8) {
        cut(oa, ob, lo[1], 3.7, skin.low);
        cut(oa, ob, 3.7, hi[1], skin.out);
      } else cut(oa, ob, lo[1], hi[1], skin.low && hi[1] <= 3.8 ? skin.low : skin.out);
      continue;
    }
    k.m.with(new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)), () => k.m.box(-h.x, -h.y, -h.z, h.x, h.y, h.z, paint, Math.min(0.06, Math.min(h.x, h.y, h.z) * 0.3)));
  }
  for (const s of [1, -1]) {
    // The office crate beside the checkpoint.
    k.m.at(-17.3, 0, s * 50.7, () => k.m.box(-0.7, 0, -0.7, 0.7, 1.4, 0.7, s > 0 ? P.teal : P.machine, 0.04));
  }
  avenue(k);
  houses(k);
  rail(k);
  spire(k);
  yards(k);
  edges(k);
  skyline(k, map);
  // Tower slabs above the playable floors shade the street, so they count in the light.
  for (let y = 14.4; y < 33; y += 4.5) k.vox.box(new THREE.Vector3(36, y - 0.25, 0), new THREE.Vector3(14.5, 0.3, 20.5), null, [0.4, 0.38, 0.35]);
  for (const z of [-20, 20]) for (let x = 22; x <= 50; x += 3) k.vox.box(new THREE.Vector3(x, 23, z), new THREE.Vector3(0.5, 10, 0.5), null, [0.4, 0.38, 0.35]);
  k.vox.box(new THREE.Vector3(20.9, 30.5, 0), new THREE.Vector3(0.3, 4, 3.6), null, [0.02, 0.02, 0.02]);
}
