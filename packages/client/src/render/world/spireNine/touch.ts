import * as THREE from 'three';

/** Triangles tested together: enough to skip most of a shape without looking at it. */
const CHUNK = 32;

/** One shape where it stands. */
export interface Standing {
  position: THREE.BufferAttribute;
  index: THREE.BufferAttribute;
  /** Its part of the index. */
  start: number;
  count: number;
  matrix: THREE.Matrix4;
  box: THREE.Box3;
}

/** A point of the drawn surface, how far along the ray it is, and which way it faces. */
export interface Touched {
  dist: number;
  normal: THREE.Vector3;
}

const o = new THREE.Vector3(), d = new THREE.Vector3(), inv = new THREE.Matrix4();
const a = new THREE.Vector3(), turn = new THREE.Matrix3();
const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), s = new THREE.Vector3();
const seg = new THREE.Box3(), end = new THREE.Vector3();

/** Short rays against what is drawn, for marks and dust that have to sit on it rather than on the boxes that stop a shot. */
export class Touch {
  /** The box of every `CHUNK` triangles of a shape, made when a ray first comes near it. */
  private readonly chunks = new Map<string, Float32Array>();

  constructor(private readonly all: Standing[]) {}

  ray(from: THREE.Vector3, dir: THREE.Vector3, reach: number): Touched | null {
    seg.makeEmpty().expandByPoint(from).expandByPoint(end.copy(from).addScaledVector(dir, reach));
    const hit: Touched = { dist: reach, normal: new THREE.Vector3() };
    let any = false;
    for (const t of this.all) {
      if (!t.box.intersectsBox(seg)) continue;
      inv.copy(t.matrix).invert();
      o.copy(from).applyMatrix4(inv);
      // A copy may stand there at another size.
      const size = d.copy(dir).applyMatrix3(turn.setFromMatrix4(inv)).length();
      d.divideScalar(size);
      const was = hit.dist;
      hit.dist *= size;
      if (this.look(t, hit)) {
        any = true;
        hit.normal.transformDirection(t.matrix);
        hit.dist /= size;
      } else hit.dist = was;
    }
    if (!any) return null;
    if (hit.normal.dot(dir) > 0) hit.normal.negate();
    return hit;
  }

  /** The nearest triangle of one shape that `o` + `d` meets, if nearer than `hit`. */
  private look(t: Standing, hit: Touched): boolean {
    const chunks = this.chunksOf(t), idx = t.index.array, pos = t.position.array;
    let any = false;
    for (let n = 0; n * 6 < chunks.length; n++) {
      if (!slab(chunks, n * 6, hit.dist)) continue;
      const to = Math.min(t.start + t.count, t.start + (n + 1) * CHUNK * 3);
      for (let i = t.start + n * CHUNK * 3; i < to; i += 3) {
        a.fromArray(pos, idx[i] * 3);
        e1.fromArray(pos, idx[i + 1] * 3).sub(a);
        e2.fromArray(pos, idx[i + 2] * 3).sub(a);
        p.crossVectors(d, e2);
        const det = e1.dot(p);
        if (Math.abs(det) < 1e-10) continue;
        s.subVectors(o, a);
        const u = s.dot(p) / det;
        if (u < -1e-4 || u > 1.0001) continue;
        q.crossVectors(s, e1);
        const v = d.dot(q) / det;
        if (v < -1e-4 || u + v > 1.0001) continue;
        const dist = e2.dot(q) / det;
        if (dist < 0 || dist >= hit.dist) continue;
        hit.dist = dist;
        hit.normal.crossVectors(e1, e2).normalize();
        any = true;
      }
    }
    return any;
  }

  private chunksOf(t: Standing): Float32Array {
    const key = `${t.position.id} ${t.start}`;
    let out = this.chunks.get(key);
    if (out) return out;
    out = new Float32Array(Math.ceil(t.count / 3 / CHUNK) * 6);
    for (let n = 0; n * 6 < out.length; n++) {
      out.fill(Infinity, n * 6, n * 6 + 3).fill(-Infinity, n * 6 + 3, n * 6 + 6);
      const to = Math.min(t.start + t.count, t.start + (n + 1) * CHUNK * 3);
      for (let i = t.start + n * CHUNK * 3; i < to; i++)
        for (let k = 0; k < 3; k++) {
          const v = t.position.array[t.index.array[i] * 3 + k];
          out[n * 6 + k] = Math.min(out[n * 6 + k], v - 1e-3);
          out[n * 6 + 3 + k] = Math.max(out[n * 6 + 3 + k], v + 1e-3);
        }
    }
    this.chunks.set(key, out);
    return out;
  }
}

/** Does `o` + `d` pass through a box within `reach`? */
function slab(box: Float32Array, at: number, reach: number): boolean {
  let near = 0, far = reach;
  for (let k = 0; k < 3; k++) {
    const x = o.getComponent(k), y = d.getComponent(k);
    if (Math.abs(y) < 1e-9) {
      if (x < box[at + k] || x > box[at + 3 + k]) return false;
      continue;
    }
    const t0 = (box[at + k] - x) / y, t1 = (box[at + 3 + k] - x) / y;
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
    if (near > far) return false;
  }
  return true;
}
