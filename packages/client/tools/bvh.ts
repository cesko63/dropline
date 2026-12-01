// Rays through a soup of triangles, for the tools and tests.

const stack = new Int32Array(256);

/** A tree of boxes over triangles, nine numbers each. */
export class Bvh {
  readonly tri: Float32Array;
  private readonly order: Uint32Array;
  private readonly box: Float32Array;
  private readonly kid: Uint32Array;
  private readonly count: Uint32Array;
  /** Where the last `look` ended. */
  dist = 0;
  /** True when the last hit was on the back of a triangle. */
  back = false;

  constructor(tris: ArrayLike<number>) {
    const T = (this.tri = Float32Array.from(tris));
    const N = T.length / 9;
    const order = (this.order = Uint32Array.from({ length: N }, (_, i) => i));
    const mid = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) mid[i * 3 + a] = (T[i * 9 + a] + T[i * 9 + 3 + a] + T[i * 9 + 6 + a]) / 3;
    const box: number[] = [], kid: number[] = [], count: number[] = [];
    const node = (from: number, to: number): number => {
      const id = kid.length;
      kid.push(0);
      count.push(0);
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], cl = [...lo], ch = [...hi];
      for (let i = from; i < to; i++) {
        const t = order[i] * 9;
        for (let a = 0; a < 3; a++) {
          for (let k = a; k < 9; k += 3) {
            lo[a] = Math.min(lo[a], T[t + k]);
            hi[a] = Math.max(hi[a], T[t + k]);
          }
          cl[a] = Math.min(cl[a], mid[order[i] * 3 + a]);
          ch[a] = Math.max(ch[a], mid[order[i] * 3 + a]);
        }
      }
      box.push(...lo, ...hi);
      const ext = [0, 1, 2].map((a) => ch[a] - cl[a]), ax = ext.indexOf(Math.max(...ext));
      if (to - from <= 4 || ext[ax] < 1e-6) {
        kid[id] = from;
        count[id] = to - from;
        return id;
      }
      // Best of 12 cuts across the longest axis by area times triangles.
      const bins = 12;
      const n = new Array(bins).fill(0), bl = Array.from({ length: bins }, () => [Infinity, Infinity, Infinity]), bh = Array.from({ length: bins }, () => [-Infinity, -Infinity, -Infinity]);
      const at = (i: number): number => Math.min(bins - 1, Math.floor(((mid[order[i] * 3 + ax] - cl[ax]) / ext[ax]) * bins));
      for (let i = from; i < to; i++) {
        const b = at(i), t = order[i] * 9;
        n[b]++;
        for (let k = 0; k < 9; k++) {
          bl[b][k % 3] = Math.min(bl[b][k % 3], T[t + k]);
          bh[b][k % 3] = Math.max(bh[b][k % 3], T[t + k]);
        }
      }
      const cost = (b0: number, b1: number): number => {
        const l = [Infinity, Infinity, Infinity], h = [-Infinity, -Infinity, -Infinity];
        let c = 0;
        for (let b = b0; b < b1; b++) {
          c += n[b];
          for (let a = 0; a < 3; a++) {
            l[a] = Math.min(l[a], bl[b][a]);
            h[a] = Math.max(h[a], bh[b][a]);
          }
        }
        if (!c) return 0;
        const d = [h[0] - l[0], h[1] - l[1], h[2] - l[2]];
        return c * (d[0] * d[1] + d[1] * d[2] + d[2] * d[0]);
      };
      let best = 1, least = Infinity;
      for (let c = 1; c < bins; c++) {
        const s = cost(0, c) + cost(c, bins);
        if (s < least) [best, least] = [c, s];
      }
      let m = from;
      for (let i = from; i < to; i++) if (at(i) < best) {
        const o = order[i];
        order[i] = order[m];
        order[m++] = o;
      }
      if (m === from || m === to) m = (from + to) >> 1;
      node(from, m);
      kid[id] = node(m, to);
      return id;
    };
    node(0, N);
    this.box = Float32Array.from(box);
    this.kid = Uint32Array.from(kid);
    this.count = Uint32Array.from(count);
  }

  /** The nearest triangle in the way within `far`, or -1; where is `dist`. */
  look(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
    const { box: B, kid: K, count: C, order, tri: T } = this;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    let found = -1, top = 0, back = false;
    stack[top++] = 0;
    while (top) {
      const n = stack[--top], b = n * 6;
      const x0 = (B[b] - ox) * ix, x1 = (B[b + 3] - ox) * ix, y0 = (B[b + 1] - oy) * iy, y1 = (B[b + 4] - oy) * iy, z0 = (B[b + 2] - oz) * iz, z1 = (B[b + 5] - oz) * iz;
      const t0 = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), t1 = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), far);
      if (!(t0 <= t1)) continue;
      if (!C[n]) {
        // The nearer side first, by where their boxes' middles lie along the ray.
        const p = n + 1, q = K[n];
        const pm = (B[p * 6] + B[p * 6 + 3]) * dx + (B[p * 6 + 1] + B[p * 6 + 4]) * dy + (B[p * 6 + 2] + B[p * 6 + 5]) * dz;
        const qm = (B[q * 6] + B[q * 6 + 3]) * dx + (B[q * 6 + 1] + B[q * 6 + 4]) * dy + (B[q * 6 + 2] + B[q * 6 + 5]) * dz;
        stack[top++] = pm < qm ? q : p;
        stack[top++] = pm < qm ? p : q;
        continue;
      }
      for (let i = K[n]; i < K[n] + C[n]; i++) {
        const t = order[i] * 9;
        const ax = T[t + 3] - T[t], ay = T[t + 4] - T[t + 1], az = T[t + 5] - T[t + 2], cx = T[t + 6] - T[t], cy = T[t + 7] - T[t + 1], cz = T[t + 8] - T[t + 2];
        const px = dy * cz - dz * cy, py = dz * cx - dx * cz, pz = dx * cy - dy * cx;
        const det = ax * px + ay * py + az * pz;
        if (Math.abs(det) < 1e-12) continue;
        const sx = ox - T[t], sy = oy - T[t + 1], sz = oz - T[t + 2];
        const u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax;
        const w = (dx * qx + dy * qy + dz * qz) / det;
        if (w < 0 || u + w > 1) continue;
        const d = (cx * qx + cy * qy + cz * qz) / det;
        if (d > 1e-3 && d < far) {
          far = d;
          found = order[i];
          back = det < 0;
        }
      }
    }
    this.dist = far;
    this.back = back;
    return found;
  }
  /** How far a point is from the nearest triangle, or `most` when none is nearer. */
  near(x: number, y: number, z: number, most: number): number {
    const B = this.box, C = this.count, K = this.kid, T = this.tri, order = this.order;
    let best = most * most, top = 0;
    stack[top++] = 0;
    while (top) {
      const n = stack[--top], b = n * 6;
      const gx = Math.max(B[b] - x, 0, x - B[b + 3]), gy = Math.max(B[b + 1] - y, 0, y - B[b + 4]), gz = Math.max(B[b + 2] - z, 0, z - B[b + 5]);
      if (gx * gx + gy * gy + gz * gz >= best) continue;
      if (!C[n]) {
        stack[top++] = n + 1;
        stack[top++] = K[n];
        continue;
      }
      for (let i = K[n]; i < K[n] + C[n]; i++) best = Math.min(best, toTriangle(T, order[i] * 9, x, y, z));
    }
    return Math.sqrt(best);
  }
}

/** The squared distance from a point to a triangle. */
function toTriangle(T: Float32Array, t: number, x: number, y: number, z: number): number {
  const ux = T[t + 3] - T[t], uy = T[t + 4] - T[t + 1], uz = T[t + 5] - T[t + 2], vx = T[t + 6] - T[t], vy = T[t + 7] - T[t + 1], vz = T[t + 8] - T[t + 2];
  const wx = x - T[t], wy = y - T[t + 1], wz = z - T[t + 2];
  const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
  const wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz;
  const det = uu * vv - uv * uv;
  const at = (a: number, b: number): number => (wx - ux * a - vx * b) ** 2 + (wy - uy * a - vy * b) ** 2 + (wz - uz * a - vz * b) ** 2;
  const clamp = (q: number): number => (q < 0 ? 0 : q > 1 ? 1 : q);
  if (det > 1e-14) {
    const a = (vv * wu - uv * wv) / det, b = (uu * wv - uv * wu) / det;
    if (a >= 0 && b >= 0 && a + b <= 1) return at(a, b);
  }
  // Outside: one of the edges.
  const a = uu > 0 ? clamp(wu / uu) : 0, b = vv > 0 ? clamp(wv / vv) : 0;
  const ee = uu - 2 * uv + vv, c = ee > 0 ? clamp((wv - wu + uu - uv) / ee) : 0;
  return Math.min(at(a, 0), at(0, b), at(1 - c, c));
}
