import * as THREE from 'three';
import { LEVELS, MIRROR_LEVEL, blockOf, type Block } from './blocks';
import type { Layer } from './textures';

/** A paint job: texture layer, tint, roughness factor, weathering. */
export interface Mat {
  l: Layer;
  c: [number, number, number];
  r: number;
  w: number;
  /** 1 = raw board-marked concrete, 2 = plain; both stay free of Z.E.R.O's veins. */
  k?: number;
}

export function lin(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
export const mat = (l: Layer, hex: string, r = 1, w = 1): Mat => ({ l, c: lin(hex), r, w });

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type V3 = [number, number, number];

/** Bits for the levels of detail a shape is part of. */
const FULL = 1;
const LESS = 2;
const LEAST = 4;
const MIRROR = 8;
const ALL = FULL | LESS | LEAST | MIRROR;
/** Shapes smaller than this (metres, corner to corner) are left out of each level. */
const SMALLEST = [0, 0.1, 0.3];
/** A reflection shows only what is broad enough to make out in wet ground: the side of a square as big as its broadest face, in the map and beyond it. */
const BROAD = 1.25;
const BROAD_FAR = 4;

/** One shape, in world space: `ps`, `ns` x y z each, and triangles. */
interface Shape {
  ps: Float32Array;
  ns: Float32Array;
  tri: number[];
  paint: Mat;
  levels: number;
}

/** Everything drawn inside one `at` or `with`, so a part that comes back can be drawn as a copy. */
interface Scope {
  matrix: THREE.Matrix4;
  shapes: Shape[];
  inner: Scope[];
  tris: number;
  /** What it looks like in its own space, or '' when it is too small or too big to be worth copying. */
  key: string;
}

/** Copies are made of parts between these sizes (triangles), drawn at least this often. */
const COPY_MIN = 100;
const COPY_MAX = 6000;
const COPY_TIMES = 3;

/** A part drawn more than once: its shapes, where the first one stands, and where all of them do. */
export interface Copies {
  solid: Solid;
  first: THREE.Matrix4;
  at: { matrix: THREE.Matrix4; block: Block }[];
}

/** Collects solid geometry, in several levels of detail, into blocks of the map and repeated parts. */
export class Mesher {
  private root: Scope = { matrix: new THREE.Matrix4(), shapes: [], inner: [], tris: 0, key: '' };
  private scope = this.root;
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private flip = false;
  private p = new THREE.Vector3();
  private n = new THREE.Vector3();

  /** With `keep` false, what is drawn is thrown away. */
  constructor(private readonly keep = true) {}

  /** Triangles at full detail. */
  get tris(): number {
    return this.root.tris;
  }

  /** Draw `fn` in local space placed at a point, turned (yaw, pitch, roll) and scaled (negative mirrors). */
  at(x: number, y: number, z: number, fn: () => void, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1): void {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    this.with(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)), fn);
  }
  with(matrix: THREE.Matrix4, fn: () => void): void {
    const was = this.m, outer = this.scope;
    this.m = was.clone().multiply(matrix);
    this.refresh();
    const inner: Scope = { matrix: this.m, shapes: [], inner: [], tris: 0, key: '' };
    this.scope = inner;
    fn();
    this.scope = outer;
    this.m = was;
    this.refresh();
    outer.tris += inner.tris;
    if (inner.tris > 0) {
      inner.key = keyOf(inner);
      outer.inner.push(inner);
    }
  }
  /** Where a local point lands in the world. */
  world(p: V3): THREE.Vector3 {
    return new THREE.Vector3(...p).applyMatrix4(this.m);
  }
  get matrix(): THREE.Matrix4 {
    return this.m;
  }
  private refresh(): void {
    this.nm.getNormalMatrix(this.m);
    this.flip = this.m.determinant() < 0;
  }

  /** Raw triangles: vertices with normals, all in one paint. */
  raw(ps: V3[], ns: V3[], tri: number[], paint: Mat, levels = ALL): void {
    if (!this.keep) return;
    const P = new Float32Array(ps.length * 3), N = new Float32Array(ps.length * 3);
    for (let k = 0, i = 0; k < ps.length; k++, i += 3) {
      this.p.set(...ps[k]).applyMatrix4(this.m);
      this.n.set(...ns[k]).applyMatrix3(this.nm).normalize();
      P[i] = this.p.x;
      P[i + 1] = this.p.y;
      P[i + 2] = this.p.z;
      N[i] = this.n.x;
      N[i + 1] = this.n.y;
      N[i + 2] = this.n.z;
    }
    let t = tri;
    if (this.flip) {
      t = [];
      for (let k = 0; k < tri.length; k += 3) t.push(tri[k], tri[k + 2], tri[k + 1]);
    }
    this.scope.shapes.push({ ps: P, ns: N, tri: t, paint, levels });
    if (levels & FULL) this.scope.tris += tri.length / 3;
  }

  /** Box from two corners (any order), its edges rounded over by `c`. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, a: Mat, c = 0.03): void {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const lo = [x0, y0, z0], hi = [x1, y1, z1];
    const d = Math.min(x1 - x0, y1 - y0, z1 - z0);
    if (d <= 0) return;
    c = Math.min(c, d * 0.3);
    const ps: V3[] = [], ns: V3[] = [], tri: number[] = [];
    const id = new Map<string, number>();
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      const four: number[] = [];
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0], n = [0, 0, 0];
        p[ax] = s < 0 ? lo[ax] : hi[ax];
        p[u] = su < 0 ? lo[u] + c : hi[u] - c;
        p[v] = sv < 0 ? lo[v] + c : hi[v] - c;
        n[ax] = s;
        const sg = [0, 0, 0];
        sg[ax] = s;
        sg[u] = su;
        sg[v] = sv;
        id.set(`${ax}:${sg.join()}`, ps.length);
        four.push(ps.length);
        ps.push(p as V3);
        ns.push(n as V3);
      }
      if (s > 0) tri.push(four[0], four[1], four[2], four[0], four[2], four[3]);
      else tri.push(four[0], four[2], four[1], four[0], four[3], four[2]);
    }
    const round = c > 1e-4;
    if (round) {
      const add = (a0: number, b0: number, c0: number, out: V3): void => {
        const [A, B, C] = [ps[a0], ps[b0], ps[c0]];
        const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
        if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) tri.push(a0, b0, c0);
        else tri.push(a0, c0, b0);
      };
      for (let ax = 0; ax < 3; ax++) {
        const u = (ax + 1) % 3, v = (ax + 2) % 3;
        for (const su of [-1, 1]) for (const sv of [-1, 1]) {
          const A = [0, 0, 0], B = [0, 0, 0];
          A[u] = B[u] = su;
          A[v] = B[v] = sv;
          A[ax] = -1;
          B[ax] = 1;
          const out: V3 = [0, 0, 0];
          out[u] = su;
          out[v] = sv;
          const i0 = id.get(`${u}:${A.join()}`)!, i1 = id.get(`${u}:${B.join()}`)!, j0 = id.get(`${v}:${A.join()}`)!, j1 = id.get(`${v}:${B.join()}`)!;
          add(i0, i1, j1, out);
          add(i0, j1, j0, out);
        }
      }
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const k = [sx, sy, sz].join();
        add(id.get(`0:${k}`)!, id.get(`1:${k}`)!, id.get(`2:${k}`)!, [sx, sy, sz]);
      }
    }
    if (!round) {
      this.raw(ps, ns, tri, a);
      return;
    }
    // Further off the rounded edge is thinner than a pixel: a plain box then (12 triangles for 44).
    const near = c > 0.07 ? FULL | LESS : FULL;
    this.raw(ps, ns, tri, a, near);
    for (let i = 0; i < ps.length; i++) for (let k = 0; k < 3; k++) if (ns[i][k] === 0) ps[i][k] = ps[i][k] < (lo[k] + hi[k]) / 2 ? lo[k] : hi[k];
    this.raw(ps, ns, tri.slice(0, 36), a, ALL & ~near);
  }
  /** Box by centre and full size. */
  cbox(x: number, y: number, z: number, w: number, h: number, d: number, a: Mat, c = 0.03): void {
    this.box(x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2, a, c);
  }

  /** A bar from p to q: width w (level) and height t. */
  bar(p: V3, q: V3, w: number, t: number, a: Mat, c = 0.02): void {
    const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const len = d.length();
    if (len < 1e-4) return;
    d.divideScalar(len);
    const up = Math.abs(d.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(up, d).normalize();
    const u2 = new THREE.Vector3().crossVectors(d, side);
    const M = new THREE.Matrix4().makeBasis(side, u2, d).setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
    this.with(M, () => this.cbox(0, 0, 0, w, t, len, a, c));
  }

  /** Round bar from p to q. */
  rod(p: V3, q: V3, r: number, a: Mat, seg = 8, r2 = r, caps = true): void {
    const big = Math.max(r, r2);
    this.rodOf(p, q, r, a, seg, r2, caps, FULL);
    this.rodOf(p, q, r, a, Math.min(seg, Math.max(5, Math.round(seg * 0.6))), r2, caps && big > 0.12, LESS);
    if (big > 0.025) this.rodOf(p, q, r, a, Math.min(seg, big > 0.5 ? 8 : 4), r2, caps && big > 0.5, LEAST);
    if (big > 0.12) this.rodOf(p, q, r, a, Math.min(seg, big > 0.5 ? 6 : 4), r2, caps && big > 0.5, MIRROR);
  }
  private rodOf(p: V3, q: V3, r: number, a: Mat, seg: number, r2: number, caps: boolean, levels: number): void {
    const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
    const up = Math.abs(d.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(up, d).normalize();
    const t = new THREE.Vector3().crossVectors(d, s);
    const ps: V3[] = [], ns: V3[] = [], tri: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const a2 = (i / seg) * Math.PI * 2, c = Math.cos(a2), k = Math.sin(a2);
      const n: V3 = [s.x * c + t.x * k, s.y * c + t.y * k, s.z * c + t.z * k];
      ps.push([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], [q[0] + n[0] * r2, q[1] + n[1] * r2, q[2] + n[2] * r2]);
      ns.push(n, n);
      if (i < seg) tri.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 2, i * 2 + 3, i * 2 + 1);
    }
    if (caps) for (const [end, rr, sg] of [[p, r, -1], [q, r2, 1]] as const) {
      const b = ps.length;
      const dn: V3 = [d.x * sg, d.y * sg, d.z * sg];
      ps.push([end[0], end[1], end[2]]);
      ns.push(dn);
      for (let i = 0; i <= seg; i++) {
        const a2 = (i / seg) * Math.PI * 2, c = Math.cos(a2) * rr, k = Math.sin(a2) * rr;
        ps.push([end[0] + s.x * c + t.x * k, end[1] + s.y * c + t.y * k, end[2] + s.z * c + t.z * k]);
        ns.push(dn);
        if (i < seg) sg > 0 ? tri.push(b, b + 1 + i, b + 2 + i) : tri.push(b, b + 2 + i, b + 1 + i);
      }
    }
    this.raw(ps, ns, tri, a, levels);
  }

  /** Smooth tube through points. */
  tube(pts: V3[], r: number, a: Mat, seg = 6): void {
    const half = pts.length > 4 ? pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1) : pts;
    this.tubeOf(pts, r, a, seg, FULL);
    this.tubeOf(pts, r, a, Math.min(seg, r > 0.2 ? 6 : 4), LESS);
    if (r > 0.025) this.tubeOf(half, r, a, Math.min(seg, r > 0.2 ? 5 : 3), LEAST);
    if (r > 0.12) this.tubeOf(half, r, a, 3, MIRROR);
  }
  private tubeOf(pts: V3[], r: number, a: Mat, seg: number, levels: number): void {
    const ps: V3[] = [], ns: V3[] = [], tri: number[] = [];
    const P = pts.map((p) => new THREE.Vector3(...p));
    let side = new THREE.Vector3(0.3, 0.1, 0.95);
    for (let i = 0; i < P.length; i++) {
      const d = P[Math.min(i + 1, P.length - 1)].clone().sub(P[Math.max(i - 1, 0)]).normalize();
      side = side.clone().sub(d.clone().multiplyScalar(side.dot(d)));
      if (side.lengthSq() < 1e-5) side = new THREE.Vector3(d.y, d.z, d.x);
      side.normalize();
      const t = new THREE.Vector3().crossVectors(d, side);
      for (let k = 0; k <= seg; k++) {
        const a2 = (k / seg) * Math.PI * 2, c = Math.cos(a2), s = Math.sin(a2);
        const n: V3 = [side.x * c + t.x * s, side.y * c + t.y * s, side.z * c + t.z * s];
        ps.push([P[i].x + n[0] * r, P[i].y + n[1] * r, P[i].z + n[2] * r]);
        ns.push(n);
        if (i < P.length - 1 && k < seg) {
          const b = i * (seg + 1) + k;
          tri.push(b, b + 1, b + seg + 1, b + 1, b + seg + 2, b + seg + 1);
        }
      }
    }
    this.raw(ps, ns, tri, a, levels);
  }
  /** A slack cable between two points. */
  cable(p: V3, q: V3, sag: number, r: number, a: Mat, n = 10): void {
    const pts: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t]);
    }
    this.tube(pts, r, a, 5);
  }

  /** A counter-clockwise polygon in the xy plane pushed along z from z0 to z1. */
  prism(poly: [number, number][], z0: number, z1: number, a: Mat, caps = true): void {
    const n = poly.length;
    let area = 0;
    for (let i = 0; i < n; i++) area += poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1];
    if (area < 0) poly = [...poly].reverse();
    const ps: V3[] = [], ns: V3[] = [], tri: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      const nn: V3 = [dy / l, -dx / l, 0];
      const b = ps.length;
      ps.push([p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]);
      ns.push(nn, nn, nn, nn);
      tri.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    if (caps) {
      const faces = THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(p[0], p[1])), []);
      for (const [z, s] of [[z0, -1], [z1, 1]] as const) {
        const b = ps.length;
        for (const p of poly) {
          ps.push([p[0], p[1], z]);
          ns.push([0, 0, s]);
        }
        for (const f of faces) s > 0 ? tri.push(b + f[0], b + f[1], b + f[2]) : tri.push(b + f[0], b + f[2], b + f[1]);
      }
    }
    this.raw(ps, ns, tri, a);
  }

  /** A four-cornered frustum: bottom rect w0 x d0, top rect w1 x d1, the top shifted by (ox, oz). */
  frustum(x: number, y0: number, z: number, w0: number, d0: number, y1: number, w1: number, d1: number, a: Mat, ox = 0, oz = 0): void {
    const B: V3[] = [[x - w0 / 2, y0, z - d0 / 2], [x + w0 / 2, y0, z - d0 / 2], [x + w0 / 2, y0, z + d0 / 2], [x - w0 / 2, y0, z + d0 / 2]];
    const T: V3[] = [[x + ox - w1 / 2, y1, z + oz - d1 / 2], [x + ox + w1 / 2, y1, z + oz - d1 / 2], [x + ox + w1 / 2, y1, z + oz + d1 / 2], [x + ox - w1 / 2, y1, z + oz + d1 / 2]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(B[j], B[i], T[i], T[j], a);
    }
    this.quad(B[0], B[1], B[2], B[3], a);
    this.quad(T[3], T[2], T[1], T[0], a);
  }

  /** Flat quad, counter-clockwise seen from its front. */
  quad(p0: V3, p1: V3, p2: V3, p3: V3, a: Mat): void {
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const n: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    this.raw([p0, p1, p2, p3], [n, n, n, n], [0, 1, 2, 0, 2, 3], a);
  }
  /** Surface of revolution about y: profile of [radius, y], bottom to top. */
  lathe(profile: [number, number][], a: Mat, seg = 16): void {
    this.latheOf(profile, a, seg, FULL);
    this.latheOf(profile, a, Math.min(seg, Math.max(6, Math.round(seg * 0.6))), LESS);
    this.latheOf(profile, a, Math.min(seg, Math.max(5, Math.round(seg * 0.45))), LEAST | MIRROR);
  }
  private latheOf(profile: [number, number][], a: Mat, seg: number, levels: number): void {
    const ps: V3[] = [], ns: V3[] = [], tri: number[] = [];
    if (profile.length < 2) return;
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      const l = Math.hypot(r1 - r0, y1 - y0) || 1;
      const nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      const b = ps.length;
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        ps.push([c * r0, y0, s * r0], [c * r1, y1, s * r1]);
        ns.push([c * nr, ny, s * nr], [c * nr, ny, s * nr]);
        if (k < seg) tri.push(b + k * 2, b + k * 2 + 1, b + k * 2 + 2, b + k * 2 + 2, b + k * 2 + 1, b + k * 2 + 3);
      }
    }
    this.raw(ps, ns, tri, a, levels);
  }

  /** A lump of broken stuff, flat sided. */
  rock(c: V3, r: number, a: Mat, rand: () => number): void {
    const vs: V3[] = [];
    const P = new THREE.IcosahedronGeometry(1, 0).getAttribute('position');
    const seen = new Map<string, V3>();
    const sx = 0.6 + rand() * 0.7, sy = 0.45 + rand() * 0.5, sz = 0.6 + rand() * 0.7;
    for (let i = 0; i < P.count; i++) {
      const k = `${P.getX(i).toFixed(2)},${P.getY(i).toFixed(2)},${P.getZ(i).toFixed(2)}`;
      let v = seen.get(k);
      if (!v) {
        const f = r * (0.62 + rand() * 0.6);
        seen.set(k, (v = [c[0] + P.getX(i) * f * sx, c[1] + P.getY(i) * f * sy, c[2] + P.getZ(i) * f * sz]));
      }
      vs.push(v);
    }
    for (let i = 0; i < vs.length; i += 3) this.raw3(vs[i], vs[i + 1], vs[i + 2], a);
  }
  private raw3(p: V3, q: V3, r: V3, a: Mat): void {
    const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n: V3 = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    this.raw([p, q, r], [n, n, n], [0, 1, 2], a);
  }

  /** Everything drawn as one geometry, at full detail. */
  whole(): THREE.BufferGeometry {
    const all = new Solid();
    const put = (s: Scope): void => {
      all.shapes.push(...s.shapes);
      s.inner.forEach(put);
    };
    put(this.root);
    return all.level(0)!;
  }

  /** Everything drawn, sorted into the blocks of the map, and the parts drawn as copies. */
  finish(): { blocks: Map<string, { block: Block; solid: Solid }>; copies: Copies[] } {
    const times = new Map<string, number>();
    const count = (s: Scope): void => {
      if (s.key) times.set(s.key, (times.get(s.key) ?? 0) + 1);
      s.inner.forEach(count);
    };
    count(this.root);
    const blocks = new Map<string, { block: Block; solid: Solid }>();
    const parts = new Map<string, Copies>();
    const put = (s: Scope): void => {
      if (s.key && times.get(s.key)! >= COPY_TIMES) {
        let known = parts.get(s.key);
        if (!known) {
          known = { solid: new Solid(), first: s.matrix, at: [] };
          const all = (q: Scope): void => {
            known!.solid.shapes.push(...q.shapes);
            q.inner.forEach(all);
          };
          all(s);
          parts.set(s.key, known);
        }
        const e = s.matrix.elements;
        known.at.push({ matrix: s.matrix, block: blockOf(e[12], e[13], e[14]) });
        return;
      }
      for (const q of s.shapes) {
        const [lo, hi] = extent(q.ps);
        const block = blockOf((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
        let b = blocks.get(block.id);
        if (!b) blocks.set(block.id, (b = { block, solid: new Solid() }));
        b.solid.shapes.push(q);
      }
      s.inner.forEach(put);
    };
    put(this.root);
    return { blocks, copies: [...parts.values()] };
  }
}

function extent(ps: ArrayLike<number>): [V3, V3] {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < ps.length; i++) {
    const a = i % 3;
    if (ps[i] < lo[a]) lo[a] = ps[i];
    if (ps[i] > hi[a]) hi[a] = ps[i];
  }
  return [lo, hi];
}
function sizeOf(ps: Float32Array): number {
  const [lo, hi] = extent(ps);
  return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
}
/** The side of a square as big as a shape's broadest face, about. */
export function breadthOf(ps: ArrayLike<number>): number {
  const [lo, hi] = extent(ps);
  const d = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].sort((a, b) => b - a);
  return Math.sqrt(d[0] * d[1]);
}

/** Two scopes with the same key look the same in their own space, to half a millimetre. */
function keyOf(s: Scope): string {
  if (s.tris < COPY_MIN || s.tris > COPY_MAX) return '';
  // Only moved, turned or evenly scaled: anything else would bend the normals of a copy.
  const e = s.matrix.elements;
  const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
  if (Math.abs(sx - sy) > 1e-4 || Math.abs(sx - sz) > 1e-4 || s.matrix.determinant() < 0) return '';
  const inv = s.matrix.clone().invert(), p = new THREE.Vector3();
  let a = 7, b = 11;
  const mix = (v: number): void => {
    a = (Math.imul(a, 31) + v) | 0;
    b = Math.imul(b ^ (v + 0x9e3779b9), 0x85ebca6b);
    b ^= b >>> 13;
  };
  const walk = (q: Scope): void => {
    for (const t of q.shapes) {
      mix(t.ps.length);
      mix(t.levels);
      const c = t.paint;
      mix(c.l * 4 + (c.k ?? 0));
      for (const v of [c.c[0], c.c[1], c.c[2], c.r, c.w]) mix(Math.round(v * 4096));
      for (let i = 0; i < t.ps.length; i += 3) {
        p.set(t.ps[i], t.ps[i + 1], t.ps[i + 2]).applyMatrix4(inv);
        // Offset, so that round numbers do not sit on a rounding edge.
        mix(Math.floor(p.x * 2000 + 0.37));
        mix(Math.floor(p.y * 2000 + 0.37));
        mix(Math.floor(p.z * 2000 + 0.37));
      }
    }
    q.inner.forEach(walk);
  };
  walk(s);
  return `${a},${b},${s.tris}`;
}

/** The solid geometry of one block or part. */
export class Solid {
  readonly shapes: Shape[] = [];

  /** One level of detail, or null when nothing is left in it. `by` moves it (a copied part, to its own space). */
  level(n: number, by?: THREE.Matrix4, near = true): THREE.BufferGeometry | null {
    const list = this.shapes.filter((s) => {
      if (!(s.levels & (1 << n))) return false;
      if (n === MIRROR_LEVEL) return breadthOf(s.ps) >= (near ? BROAD : BROAD_FAR);
      return SMALLEST[n] === 0 || sizeOf(s.ps) >= SMALLEST[n];
    });
    let nv = 0, ni = 0;
    for (const s of list) {
      nv += s.ps.length / 3;
      ni += s.tri.length;
    }
    if (ni === 0) return null;
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), paint = new Uint8Array(nv * 4), idx = new Uint32Array(ni);
    const p = new THREE.Vector3(), q = new THREE.Vector3(), nm = by && new THREE.Matrix3().getNormalMatrix(by);
    let v = 0, i = 0;
    for (const s of list) {
      const a = s.paint;
      const c = a.c.map((x) => Math.round(Math.sqrt(Math.min(1, x)) * 255));
      for (const t of s.tri) idx[i++] = v + t;
      for (let k = 0; k < s.ps.length; k += 3, v++) {
        p.fromArray(s.ps, k);
        q.fromArray(s.ns, k);
        if (by) {
          p.applyMatrix4(by);
          q.applyMatrix3(nm!).normalize();
        }
        pos[v * 3] = p.x;
        pos[v * 3 + 1] = p.y;
        pos[v * 3 + 2] = p.z;
        nor[v * 4] = q.x * 127;
        nor[v * 4 + 1] = q.y * 127;
        nor[v * 4 + 2] = q.z * 127;
        col[v * 4] = c[0];
        col[v * 4 + 1] = c[1];
        col[v * 4 + 2] = c[2];
        paint[v * 4] = a.l;
        paint[v * 4 + 1] = Math.min(255, Math.round(a.r * 128));
        paint[v * 4 + 2] = Math.min(255, Math.round(a.w * 128));
        paint[v * 4 + 3] = a.k ?? 0;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true));
    g.setAttribute('aMat', new THREE.BufferAttribute(paint, 4, false));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }

  /** All levels, finest first. */
  levels(by?: THREE.Matrix4, near = true): (THREE.BufferGeometry | null)[] {
    return Array.from({ length: LEVELS }, (_, n) => this.level(n, by, near));
  }
}
