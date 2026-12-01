import * as THREE from 'three';
import type { Layer } from './textures';

/** CONCEPT ONLY. A paint job: texture layer, tint, roughness factor, weathering. */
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

class Buf {
  v = 0;
  i = 0;
  pos = new Float32Array(1 << 14);
  nor = new Int8Array(1 << 14);
  col = new Uint8Array(1 << 14);
  mat = new Uint8Array(1 << 14);
  idx = new Uint32Array(1 << 14);
  grow(nv: number, ni: number): void {
    const g = <T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(a: T, need: number): T => {
      if (a.length >= need) return a;
      let n = a.length;
      while (n < need) n *= 2;
      const b = new (a.constructor as new (n: number) => T)(n);
      b.set(a as never);
      return b;
    };
    this.pos = g(this.pos, (this.v + nv) * 3);
    this.nor = g(this.nor, (this.v + nv) * 4);
    this.col = g(this.col, (this.v + nv) * 4);
    this.mat = g(this.mat, (this.v + nv) * 4);
    this.idx = g(this.idx, this.i + ni);
  }
}

export type V3 = [number, number, number];
const CELL = 45;

/** Collects solid geometry into a few big meshes, one per 45 m square of the map. */
export class Mesher {
  private chunks = new Map<string, Buf>();
  private m = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  private flip = false;
  private stack: THREE.Matrix4[] = [];
  private p = new THREE.Vector3();
  private n = new THREE.Vector3();
  tris = 0;

  /** Draw `fn` in local space placed at a point, turned (yaw, pitch, roll) and scaled (negative mirrors). */
  at(x: number, y: number, z: number, fn: () => void, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1): void {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
    this.with(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)), fn);
  }
  with(matrix: THREE.Matrix4, fn: () => void): void {
    this.stack.push(this.m.clone());
    this.m.multiply(matrix);
    this.refresh();
    fn();
    this.m = this.stack.pop()!;
    this.refresh();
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
  private chunk(x: number, z: number): Buf {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let b = this.chunks.get(k);
    if (!b) this.chunks.set(k, (b = new Buf()));
    return b;
  }

  /** Raw triangles: vertices with normals, all in one paint. */
  raw(ps: V3[], ns: V3[], tri: number[], a: Mat): void {
    this.p.set(...ps[0]).applyMatrix4(this.m);
    const b = this.chunk(this.p.x, this.p.z);
    b.grow(ps.length, tri.length);
    const base = b.v;
    const cr = Math.round(Math.sqrt(Math.min(1, a.c[0])) * 255);
    const cg = Math.round(Math.sqrt(Math.min(1, a.c[1])) * 255);
    const cb = Math.round(Math.sqrt(Math.min(1, a.c[2])) * 255);
    for (let k = 0; k < ps.length; k++) {
      this.p.set(...ps[k]).applyMatrix4(this.m);
      this.n.set(...ns[k]).applyMatrix3(this.nm).normalize();
      const v = b.v++;
      b.pos[v * 3] = this.p.x;
      b.pos[v * 3 + 1] = this.p.y;
      b.pos[v * 3 + 2] = this.p.z;
      b.nor[v * 4] = this.n.x * 127;
      b.nor[v * 4 + 1] = this.n.y * 127;
      b.nor[v * 4 + 2] = this.n.z * 127;
      b.col[v * 4] = cr;
      b.col[v * 4 + 1] = cg;
      b.col[v * 4 + 2] = cb;
      b.mat[v * 4] = a.l;
      b.mat[v * 4 + 1] = Math.min(255, Math.round(a.r * 128));
      b.mat[v * 4 + 2] = Math.min(255, Math.round(a.w * 128));
      b.mat[v * 4 + 3] = a.k ?? 0;
    }
    for (let k = 0; k < tri.length; k += 3) {
      b.idx[b.i++] = base + tri[k];
      b.idx[b.i++] = base + tri[this.flip ? k + 2 : k + 1];
      b.idx[b.i++] = base + tri[this.flip ? k + 1 : k + 2];
    }
    this.tris += tri.length / 3;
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
    if (c > 1e-4) {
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
    this.raw(ps, ns, tri, a);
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
    this.raw(ps, ns, tri, a);
  }

  /** Smooth tube through points. */
  tube(pts: V3[], r: number, a: Mat, seg = 6): void {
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
    this.raw(ps, ns, tri, a);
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
    this.raw(ps, ns, tri, a);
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

  finish(material: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    for (const b of this.chunks.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(b.pos.slice(0, b.v * 3), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(b.nor.slice(0, b.v * 4), 4, true));
      geo.setAttribute('aCol', new THREE.BufferAttribute(b.col.slice(0, b.v * 4), 4, true));
      geo.setAttribute('aMat', new THREE.BufferAttribute(b.mat.slice(0, b.v * 4), 4, false));
      geo.setIndex(new THREE.BufferAttribute(b.idx.slice(0, b.i), 1));
      geo.computeBoundingSphere();
      g.add(new THREE.Mesh(geo, material));
    }
    this.chunks.clear();
    return g;
  }
}
