import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { BoneName } from '../rig';
import type { Surface } from './surface';

/**
 * Shapes for suits that read as manufactured gear instead of blocks: armour
 * panels that follow a curved surface with a real thickness and rounded edges,
 * limbs lofted through elliptical sections, rounded boxes, cables, bellows.
 * Every shape comes back with smooth normals where it is smooth and hard
 * normals where it turns sharply.
 *
 * Conventions match the game's rig: metres, facing -Z, +X the pilot's right,
 * limbs hanging down their bone's -Y.
 *
 * Every shape is cut as finely as the detail level being built asks
 * (`withDetail`): a suit is built once close up, once for the middle distance
 * and once far off, from the same code, so the three always match.
 */

export type V3 = [number, number, number];

/** How finely one build of a suit is cut. */
export interface Detail {
  /** Segment counts are multiplied by this (curves, edges, rings). */
  seg: number;
  /** Body parts smaller than this (bounding radius, metres) are left off: bolts, rivets, slits. */
  minPart: number;
  /** Printed markings. */
  decals: boolean;
}

/** Close up, the middle distance, far off. */
export const DETAIL: readonly Detail[] = [
  { seg: 1, minPart: 0, decals: true },
  { seg: 0.5, minPart: 0.011, decals: true },
  { seg: 0.26, minPart: 0.028, decals: false },
];

let detail: Detail = DETAIL[0];

/** Builds whatever `build` makes at detail `d`. */
export function withDetail<T>(d: Detail, build: () => T): T {
  const was = detail;
  detail = d;
  try {
    return build();
  } finally {
    detail = was;
  }
}

/** `n` segments at the current detail, never fewer than `min` (or `n`, if that is smaller). */
export const segments = (n: number, min: number): number => Math.max(Math.min(n, min), Math.round(n * detail.seg));
/** Rounds round an edge at the current detail: a single chamfer once a level is coarse, a sharp edge far off. */
const edgeRounds = (n: number): number => (detail.seg < 0.4 ? 0 : detail.seg < 0.75 ? Math.min(n, 1) : n);
/** Far off, the inside of a plate lying on the body is never seen. */
const backFaces = (): boolean => detail.seg >= 0.4;

type Fn = (u: number, v: number) => THREE.Vector3;

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

function normalAt(fn: Fn, u: number, v: number): THREE.Vector3 {
  const h = 1e-3;
  tmpA.subVectors(fn(Math.min(1, u + h), v), fn(Math.max(0, u - h), v));
  tmpB.subVectors(fn(u, Math.min(1, v + h)), fn(u, Math.max(0, v - h)));
  return new THREE.Vector3().crossVectors(tmpA, tmpB).normalize();
}

export interface PanelOpts {
  nu?: number;
  nv?: number;
  /** Thickness of the plate, metres. */
  thick?: number;
  /** Radius of the rounded edge, metres (at most the thickness). */
  edge?: number;
  /** Segments round the edge: 1 is a hard chamfer, 3 a rounded edge. */
  edgeSegs?: number;
  /** Rough size of the panel along u and v, metres, to turn the edge into parameter space. */
  size?: [number, number];
  /** Faces meeting at more than this many degrees shade as separate facets (default 38). */
  crease?: number;
}

/**
 * A plate following the surface `fn` over u, v in 0..1, with `cross(dP/du,
 * dP/dv)` its outer side. It is a closed solid: the outer face, a rounded edge
 * all round, a wall, and the inner face.
 */
export function panel(fn: Fn, o: PanelOpts = {}): THREE.BufferGeometry {
  const nu = segments(o.nu ?? 10, 2);
  const nv = segments(o.nv ?? 10, 2);
  const thick = o.thick ?? 0.012;
  const edge = Math.min(o.edge ?? thick * 0.8, thick);
  const segs = edgeRounds(o.edgeSegs ?? 3);
  const [su, sv] = o.size ?? [0.2, 0.2];
  const eu = Math.min(0.3, edge / Math.max(su, 1e-3));
  const ev = Math.min(0.3, edge / Math.max(sv, 1e-3));

  // The boundary of a (nu+1) x (nv+1) grid, as grid coordinates, in order round it.
  const loop: [number, number][] = [];
  for (let i = 0; i < nu; i++) loop.push([i, 0]);
  for (let j = 0; j < nv; j++) loop.push([nu, j]);
  for (let i = nu; i > 0; i--) loop.push([i, nv]);
  for (let j = nv; j > 0; j--) loop.push([0, j]);

  const pos: number[] = [];
  const idx: number[] = [];
  const vert = (p: THREE.Vector3): number => {
    pos.push(p.x, p.y, p.z);
    return pos.length / 3 - 1;
  };
  // A point at grid (i, j), with the domain inset by `s` (0 = the full edge, 1 = the edge allowance), pushed `off` along the normal.
  const at = (i: number, j: number, s: number, off: number): THREE.Vector3 => {
    const u = s * eu + (1 - 2 * s * eu) * (i / nu);
    const v = s * ev + (1 - 2 * s * ev) * (j / nv);
    const p = fn(u, v).clone();
    if (off !== 0) p.addScaledVector(normalAt(fn, u, v), off);
    return p;
  };

  // Outer face.
  const outer: number[][] = [];
  for (let i = 0; i <= nu; i++) {
    outer.push([]);
    for (let j = 0; j <= nv; j++) outer[i].push(vert(at(i, j, 1, 0)));
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = outer[i][j], b = outer[i + 1][j], c = outer[i + 1][j + 1], d = outer[i][j + 1];
      idx.push(a, b, c, a, c, d);
    }

  // Rings: the outer face's edge, round the rounded edge, down the wall.
  const rings: number[][] = [loop.map(([i, j]) => outer[i][j])];
  for (let m = 1; m <= segs; m++) {
    const th = (m / segs) * (Math.PI / 2);
    rings.push(loop.map(([i, j]) => vert(at(i, j, 1 - Math.sin(th), -edge * (1 - Math.cos(th))))));
  }
  if (thick - edge > 1e-4) rings.push(loop.map(([i, j]) => vert(at(i, j, 0, -thick))));
  const n = loop.length;
  for (let r = 0; r < rings.length - 1; r++) {
    const A = rings[r];
    const B = rings[r + 1];
    for (let k = 0; k < n; k++) {
      const k2 = (k + 1) % n;
      idx.push(A[k], B[k], B[k2], A[k], B[k2], A[k2]);
    }
  }

  // Inner face, facing the other way.
  const inner: number[][] = [];
  for (let i = 0; i <= nu && backFaces(); i++) {
    inner.push([]);
    for (let j = 0; j <= nv; j++) inner[i].push(vert(at(i, j, 0, -thick)));
  }
  for (let i = 0; i < nu && inner.length > 0; i++)
    for (let j = 0; j < nv; j++) {
      const a = inner[i][j], b = inner[i + 1][j], c = inner[i + 1][j + 1], d = inner[i][j + 1];
      idx.push(a, c, b, a, d, c);
    }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return toCreasedNormals(g, THREE.MathUtils.degToRad(o.crease ?? 38));
}

/** Interpolates a list of keys smoothly (Catmull-Rom), for profiles. */
function spline(raw: number[][], t: number): number[] {
  // Keys may leave off their trailing offsets; they default to 0.
  const width = Math.max(...raw.map((k) => k.length));
  const keys = raw.map((k) => (k.length === width ? k : [...k, ...Array<number>(width - k.length).fill(0)]));
  const n = keys.length - 1;
  const f = Math.max(0, Math.min(n, t * n));
  const i = Math.min(n - 1, Math.floor(f));
  const u = f - i;
  const p0 = keys[Math.max(0, i - 1)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(n, i + 2)];
  return p1.map((_, k) => {
    const a = p0[k], b = p1[k], c = p2[k], d = p3[k];
    return 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  });
}

export interface WrapOpts extends PanelOpts {
  /** Keys from bottom to top: [y, rx, rz] or [y, rx, rz, dz, dx]; interpolated smoothly. */
  rings: number[][];
  /** Angles round the Y axis, radians: 0 is the front (-Z), +π/2 the right (+X). */
  a0: number;
  a1: number;
  /** Bulge outwards in the middle of the angle span, metres. */
  bulge?: number;
}

/** A plate curved round the Y axis through elliptical sections: chest plates, thigh plates, shin guards, collars. */
export function wrap(o: WrapOpts): THREE.BufferGeometry {
  const fn: Fn = (u, v) => {
    const [y, rx, rz, dz = 0, dx = 0] = spline(o.rings, u);
    const a = o.a0 + (o.a1 - o.a0) * v;
    const b = (o.bulge ?? 0) * Math.sin(v * Math.PI);
    return new THREE.Vector3(dx + (rx + b) * Math.sin(a), y, dz - (rz + b) * Math.cos(a));
  };
  const h = Math.abs(o.rings[o.rings.length - 1][0] - o.rings[0][0]);
  const r = o.rings[Math.floor(o.rings.length / 2)];
  const w = Math.abs(o.a1 - o.a0) * (r[1] + r[2]) * 0.5;
  return panel(fn, { nu: 6, nv: 12, edgeSegs: 2, size: [h, w], ...o });
}

export interface DomeOpts extends PanelOpts {
  rx: number;
  ry: number;
  rz: number;
  /** Latitude span, radians (-π/2 bottom .. π/2 top). */
  lat0: number;
  lat1: number;
  /** Longitude span, radians, 0 at the front (-Z), +π/2 the right. */
  lon0: number;
  lon1: number;
}

/** A plate on an ellipsoid: helmet shells, visors, pauldrons, knee caps. */
export function dome(o: DomeOpts): THREE.BufferGeometry {
  const fn: Fn = (u, v) => {
    const la = o.lat0 + (o.lat1 - o.lat0) * u;
    const lo = o.lon0 + (o.lon1 - o.lon0) * v;
    return new THREE.Vector3(o.rx * Math.cos(la) * Math.sin(lo), o.ry * Math.sin(la), -o.rz * Math.cos(la) * Math.cos(lo));
  };
  const r = (o.rx + o.ry + o.rz) / 3;
  return panel(fn, { nu: 8, nv: 12, edgeSegs: 2, size: [Math.abs(o.lat1 - o.lat0) * r, Math.abs(o.lon1 - o.lon0) * r], ...o });
}

/**
 * A closed body lofted along Y through elliptical sections: torsos, limbs,
 * fingers. Keys bottom to top: [y, rx, rz] or [y, rx, rz, dz, dx].
 */
export function limb(keys: number[][], o: { sides?: number; rows?: number; capTop?: boolean; capBottom?: boolean } = {}): THREE.BufferGeometry {
  const sides = segments(o.sides ?? 16, 6);
  const rows = segments(o.rows ?? Math.max(8, keys.length * 4), 3);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const [y, rx, rz, dz = 0, dx = 0] = spline(keys, r / rows);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      pos.push(dx + rx * Math.sin(a), y, dz - rz * Math.cos(a));
    }
  }
  for (let r = 0; r < rows; r++)
    for (let s = 0; s < sides; s++) {
      const a = r * sides + s;
      const b = r * sides + ((s + 1) % sides);
      const c = (r + 1) * sides + ((s + 1) % sides);
      const d = (r + 1) * sides + s;
      idx.push(a, c, b, a, d, c);
    }
  const cap = (row: number, up: boolean) => {
    const [y, , , dz = 0, dx = 0] = spline(keys, row / rows);
    pos.push(dx, y, dz);
    const ci = pos.length / 3 - 1;
    for (let s = 0; s < sides; s++) {
      const a = row * sides + s;
      const b = row * sides + ((s + 1) % sides);
      if (up) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  };
  if (o.capTop !== false) cap(rows, true);
  if (o.capBottom !== false) cap(0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A box with rounded edges: pouches, packs, housings. */
export function rbox(w: number, h: number, d: number, r = 0.008, segs = 2): THREE.BufferGeometry {
  // Small parts get one segment round each edge: the shading does the rest.
  const s = edgeRounds(Math.min(segs, Math.min(w, h, d) < 0.03 ? 1 : segs));
  if (s === 0) return new THREE.BoxGeometry(w, h, d);
  return new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
}

/** A cylinder along Y with hard caps; `r2` is the top radius. */
export function cyl(r: number, len: number, sides = 14, r2 = r): THREE.BufferGeometry {
  return toCreasedNormals(new THREE.CylinderGeometry(r2, r, len, segments(sides, 5)), THREE.MathUtils.degToRad(40));
}

/** A lathe round Y from [radius, y] points, bottom to top, with hard creases. */
export function lathe(points: [number, number][], sides = 18, crease = 40): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments(sides, 5));
  return toCreasedNormals(g, THREE.MathUtils.degToRad(crease));
}

/** A ribbed rubber boot round a joint, along Y. */
export function bellows(r: number, len: number, folds = 5, depth = 0.25, sides = 16): THREE.BufferGeometry {
  const pts: [number, number][] = [];
  const steps = folds * 4;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const k = 1 - depth * (0.5 + 0.5 * Math.cos(t * folds * Math.PI * 2));
    pts.push([r * k, -len / 2 + len * t]);
  }
  return lathe(pts, sides, 70);
}

/** A cable or hose through points. */
export function tube(points: V3[], r: number, sides = 8, tension = 0.5): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', tension);
  return new THREE.TubeGeometry(curve, segments(Math.max(8, points.length * 8), 3), r, segments(sides, 3), false);
}

/** An extruded outline (XY, depth along Z) with a rounded bevel. */
export function slab(points: [number, number][], depth: number, bevel = 0.004): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const b = edgeRounds(2) > 0 ? Math.min(bevel, depth * 0.45) : 0;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0005, depth - 2 * b),
    bevelEnabled: b > 0.0003,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: edgeRounds(2),
    curveSegments: segments(6, 1),
  });
  g.translate(0, 0, -(depth - 2 * b) / 2);
  return toCreasedNormals(g, THREE.MathUtils.degToRad(38));
}

/** A trapezoid outline: `top` and `bottom` widths over `h`. */
export const taper = (top: number, bottom: number, h: number, shift = 0): [number, number][] => [
  [-bottom / 2, -h / 2],
  [bottom / 2, -h / 2],
  [top / 2 + shift, h / 2],
  [-top / 2 + shift, h / 2],
];

export function torus(r: number, tube: number, sides = 20, arc = Math.PI * 2): THREE.BufferGeometry {
  return new THREE.TorusGeometry(r, tube, segments(8, 3), segments(sides, 4), arc);
}

export function sphere(r: number, w = 14, h = 10): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, segments(w, 6), segments(h, 4));
}

// ---------------------------------------------------------------------------
// The builder: parts onto bones, merged per bone into one body mesh (the suit
// material), one light mesh and one decal mesh.

export interface PartOpts {
  rot?: V3;
  scale?: V3;
}

interface BoneParts {
  body: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
  decal: THREE.BufferGeometry[];
}

export interface BoneMeshes {
  body?: THREE.BufferGeometry;
  glow?: THREE.BufferGeometry;
  decal?: THREE.BufferGeometry;
}

const mat4 = new THREE.Matrix4();
const quat = new THREE.Quaternion();
const euler = new THREE.Euler();
const vPos = new THREE.Vector3();
const vScale = new THREE.Vector3();
const col = new THREE.Color();
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);

const mirrorBone = <B extends string>(b: B): B =>
  (b.endsWith('L') ? b.slice(0, -1) + 'R' : b.endsWith('R') ? b.slice(0, -1) + 'L' : b) as B;

function flipWinding(g: THREE.BufferGeometry): void {
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    const s = a.itemSize;
    const arr = a.array;
    for (let i = 0; i < a.count; i += 3)
      for (let k = 0; k < s; k++) {
        const t = arr[(i + 1) * s + k];
        arr[(i + 1) * s + k] = arr[(i + 2) * s + k];
        arr[(i + 2) * s + k] = t;
      }
    a.needsUpdate = true;
  }
}

export interface DecalTile {
  /** Tile in the atlas: column, row, columns wide, rows tall (of an 8x8 grid). */
  c: number;
  r: number;
  w: number;
  h: number;
}

/** Builds parts onto bones: the pilot skeleton by default, or any other named parts (the launcher's arm, a nozzle). */
export class SuitForge<B extends string = BoneName> {
  private readonly parts = new Map<B, BoneParts>();
  private seed = 7;
  triangles = 0;

  constructor(
    /** How much each part's shade varies, so a suit looks assembled from parts rather than printed. */
    private readonly variance = 0.04,
  ) {}

  private list(bone: B): BoneParts {
    let l = this.parts.get(bone);
    if (!l) this.parts.set(bone, (l = { body: [], glow: [], decal: [] }));
    return l;
  }

  /** The part as built at the current detail, or null where it is too small to keep. */
  private body(geo: THREE.BufferGeometry, at: V3, o: PartOpts): THREE.BufferGeometry | null {
    if (detail.minPart > 0) {
      geo.computeBoundingSphere();
      const k = o.scale ? Math.max(...o.scale.map(Math.abs)) : 1;
      if (geo.boundingSphere!.radius * k < detail.minPart) {
        geo.dispose();
        return null;
      }
    }
    return this.place(geo, at, o);
  }

  private place(geo: THREE.BufferGeometry, at: V3, o: PartOpts): THREE.BufferGeometry {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const r = o.rot ?? [0, 0, 0];
    const s = o.scale ?? [1, 1, 1];
    quat.setFromEuler(euler.set(r[0], r[1], r[2]));
    g.applyMatrix4(mat4.compose(vPos.set(...at), quat, vScale.set(...s)));
    const p = g.getAttribute('position').array;
    for (let i = 0; i < p.length; i++)
      if (!Number.isFinite(p[i])) {
        console.warn('suit part with NaN position', new Error().stack);
        break;
      }
    return g;
  }

  private paint(g: THREE.BufferGeometry, s: Surface): void {
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    col.set(s.color);
    const jitter = 1 + (this.rand() - 0.5) * 2 * this.variance * (s.kind === 4 ? 0 : 1);
    col.multiplyScalar(jitter);
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    const sf = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      c[i * 3] = col.r;
      c[i * 3 + 1] = col.g;
      c[i * 3 + 2] = col.b;
      sf[i * 4] = s.rough;
      sf[i * 4 + 1] = s.metal;
      sf[i * 4 + 2] = s.wear;
      // The kind over 8, so it fits a byte from 0 to 1 when the suit is packed (skinned.ts).
      sf[i * 4 + 3] = s.kind / 8;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('surf', new THREE.BufferAttribute(sf, 4));
  }

  /** A part on a bone. */
  add(bone: B, geo: THREE.BufferGeometry, s: Surface, at: V3 = [0, 0, 0], o: PartOpts = {}): this {
    const g = this.body(geo, at, o);
    if (!g) return this;
    this.paint(g, s);
    this.list(bone).body.push(g);
    return this;
  }

  /** A part on a left bone and its mirror image on the right one (positions for the left). */
  pair(bone: B, geo: THREE.BufferGeometry, s: Surface, at: V3 = [0, 0, 0], o: PartOpts = {}): this {
    const g = this.body(geo, at, o);
    if (!g) return this;
    this.paint(g, s);
    const m = g.clone().applyMatrix4(MIRROR);
    flipWinding(m);
    this.list(bone).body.push(g);
    this.list(mirrorBone(bone)).body.push(m);
    return this;
  }

  /** A part on a centre bone, at x and mirrored at -x. */
  sym(bone: B, geo: THREE.BufferGeometry, s: Surface, at: V3 = [0, 0, 0], o: PartOpts = {}): this {
    const g = this.body(geo, at, o);
    if (!g) return this;
    this.paint(g, s);
    const m = g.clone().applyMatrix4(MIRROR);
    flipWinding(m);
    this.list(bone).body.push(g, m);
    return this;
  }

  private lit(geo: THREE.BufferGeometry, color: string, at: V3, o: PartOpts): THREE.BufferGeometry {
    const g = this.place(geo, at, o);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    col.set(color);
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      c[i * 3] = col.r;
      c[i * 3 + 1] = col.g;
      c[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  }

  /** A light on a bone. */
  glow(bone: B, geo: THREE.BufferGeometry, color: string, at: V3 = [0, 0, 0], o: PartOpts = {}): this {
    this.list(bone).glow.push(this.lit(geo, color, at, o));
    return this;
  }

  glowPair(bone: B, geo: THREE.BufferGeometry, color: string, at: V3 = [0, 0, 0], o: PartOpts = {}): this {
    const g = this.lit(geo, color, at, o);
    const m = g.clone().applyMatrix4(MIRROR);
    flipWinding(m);
    this.list(bone).glow.push(g);
    this.list(mirrorBone(bone)).glow.push(m);
    return this;
  }

  glowSym(bone: B, geo: THREE.BufferGeometry, color: string, at: V3 = [0, 0, 0], o: PartOpts = {}): this {
    const g = this.lit(geo, color, at, o);
    const m = g.clone().applyMatrix4(MIRROR);
    flipWinding(m);
    this.list(bone).glow.push(g, m);
    return this;
  }

  /**
   * A printed marking: a flat quad `w` x `h` showing an atlas tile, facing
   * the part's -Z before `rot` turns it. Placed a hair off the surface.
   */
  decal(bone: B, tile: DecalTile, w: number, h: number, at: V3, o: PartOpts = {}): this {
    if (!detail.decals) return this;
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(Math.PI);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const G = 8;
    for (let i = 0; i < uv.count; i++) {
      // Turned to face -Z, the plane's U already runs left to right as seen from the front.
      const u = uv.getX(i);
      const v = uv.getY(i);
      uv.setXY(i, (tile.c + u * tile.w) / G, 1 - (tile.r + (1 - v) * tile.h) / G);
    }
    const r = o.rot ?? [0, 0, 0];
    quat.setFromEuler(euler.set(r[0], r[1], r[2]));
    const p = g.toNonIndexed();
    g.dispose();
    p.applyMatrix4(mat4.compose(vPos.set(...at), quat, vScale.set(1, 1, 1)));
    this.list(bone).decal.push(p);
    return this;
  }

  build(): Partial<Record<B, BoneMeshes>> {
    const out: Partial<Record<B, BoneMeshes>> = {};
    let tris = 0;
    for (const [bone, l] of this.parts) {
      const merge = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry | undefined => {
        if (geos.length === 0) return undefined;
        const m = mergeGeometries(geos, false);
        if (!m) throw new Error(`could not merge parts on ${bone}`);
        for (const g of geos) g.dispose();
        m.computeBoundingSphere();
        tris += m.getAttribute('position').count / 3;
        return m;
      };
      out[bone] = { body: merge(l.body), glow: merge(l.glow), decal: merge(l.decal) };
    }
    this.parts.clear();
    this.triangles = tris;
    return out;
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
}
