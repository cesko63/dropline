import * as THREE from 'three';
import type { Standing } from './touch';
import { LEVEL_AT, LEVEL_SLACK, LEVELS, type Block } from './blocks';

/** One thing that is drawn or skipped as a whole: a block of the map, or a copy of a part standing in one. */
export interface Piece {
  block: Block;
  levels: (THREE.BufferGeometry | null)[];
  /** Where each copy stands; a block has one, at the origin. */
  at: { matrix: THREE.Matrix4; block: Block }[];
}

interface Item {
  id: number;
  /** Geometry of each level in the batch, or -1, and its triangles. */
  geo: number[];
  tris: number[];
  box: THREE.Box3;
  block: Block;
  level: number;
}

type Half = { isFloat16BufferAttribute?: boolean };

const corner = new THREE.Vector3();
const frustum = new THREE.Frustum();
const vp = new THREE.Matrix4();

/** Metres from a point to a box, 0 inside it. */
function reach(b: THREE.Box3, x: number, y: number, z: number): number {
  const dx = Math.max(b.min.x - x, 0, x - b.max.x), dy = Math.max(b.min.y - y, 0, y - b.max.y), dz = Math.max(b.min.z - z, 0, z - b.max.z);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Many pieces in one draw call, each in the level of detail its distance asks for. */
export class Batch {
  readonly mesh: THREE.BatchedMesh;
  private readonly items: Item[] = [];
  /** Triangles of each level, over every piece. */
  readonly tris: number[] = new Array(LEVELS).fill(0);
  /** Triangles last picked. */
  drawn = 0;
  /** Bytes of vertices and indices. */
  readonly bytes: number;

  constructor(pieces: Piece[], material: THREE.Material) {
    let copies = 0, nv = 0, ni = 0, stride = 0;
    for (const p of pieces) {
      copies += p.at.length;
      for (const g of new Set(p.levels)) {
        if (!g) continue;
        nv += g.getAttribute('position').count;
        ni += g.index!.count;
        stride ||= Object.values(g.attributes).reduce((s, a) => s + a.itemSize * (a.array as Float32Array).BYTES_PER_ELEMENT, 0);
      }
    }
    this.bytes = nv * stride + ni * 4;
    const mesh = (this.mesh = new THREE.BatchedMesh(copies, nv, ni, material));
    mesh.frustumCulled = false;
    mesh.perObjectFrustumCulled = false;
    const box = new THREE.Box3();
    for (const p of pieces) {
      box.makeEmpty();
      const known = new Map<THREE.BufferGeometry, number>();
      const geo = p.levels.map((g) => {
        if (!g) return -1;
        let id = known.get(g);
        if (id === undefined) {
          g.computeBoundingBox();
          box.union(g.boundingBox!);
          known.set(g, (id = mesh.addGeometry(g)));
          // The batch makes its attributes from the first geometry's, but forgets which hold half floats.
          for (const k in g.attributes) (mesh.geometry.attributes[k] as Half).isFloat16BufferAttribute = (g.attributes[k] as Half).isFloat16BufferAttribute;
        }
        return id;
      });
      const tris = p.levels.map((g) => (g ? g.index!.count / 3 : 0));
      tris.forEach((t, n) => (this.tris[n] += t * p.at.length));
      const some = geo.find((g) => g >= 0);
      if (some === undefined) continue;
      for (const a of p.at) {
        const id = mesh.addInstance(some);
        mesh.setMatrixAt(id, a.matrix);
        this.items.push({ id, geo, tris, box: box.clone().applyMatrix4(a.matrix), block: a.block, level: 0 });
      }
    }
  }

  /** Every piece where it stands, in one level. */
  standing(level: number): Standing[] {
    const { position } = this.mesh.geometry.attributes, index = this.mesh.geometry.index!;
    return this.items.flatMap((i) => {
      if (i.geo[level] < 0) return [];
      const { start, count } = this.mesh.getGeometryRangeAt(i.geo[level])!;
      return [{ position: position as THREE.BufferAttribute, index, start, count, matrix: this.mesh.getMatrixAt(i.id, new THREE.Matrix4()), box: i.box }];
    });
  }

  /** Every piece in one level, wherever it is: for the sun's shadow. */
  all(level: number): void {
    this.drawn = 0;
    for (const i of this.items) this.set(i, level);
  }

  /** What to draw from this camera. `zoom` is how much nearer a narrow view brings things; `hidden` says which blocks to leave out. */
  pick(camera: THREE.Camera, zoom: number, hidden: (b: Block) => boolean, fixed = -1): void {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    corner.setFromMatrixPosition(camera.matrixWorld);
    const { x, y, z } = corner;
    this.drawn = 0;
    for (const i of this.items) {
      if (hidden(i.block) || !frustum.intersectsBox(i.box)) {
        this.mesh.setVisibleAt(i.id, false);
        continue;
      }
      if (fixed >= 0) {
        this.set(i, fixed);
        continue;
      }
      const d = reach(i.box, x, y, z) / zoom;
      while (i.level < LEVEL_AT.length && d > LEVEL_AT[i.level]) i.level++;
      while (i.level > 0 && d < LEVEL_AT[i.level - 1] - LEVEL_SLACK) i.level--;
      this.set(i, i.level);
    }
  }

  private set(i: Item, level: number): void {
    const geo = i.geo[level];
    this.mesh.setVisibleAt(i.id, geo >= 0);
    if (geo >= 0) this.mesh.setGeometryIdAt(i.id, geo);
    this.drawn += i.tris[level];
  }
}
