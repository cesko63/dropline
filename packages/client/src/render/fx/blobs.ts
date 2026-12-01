import * as THREE from 'three';
import type { Vec3 } from '@dropline/shared';
import { floorBelow, type Surfaces } from './surfaces';

/** How far above the floor a thing still darkens it. */
const REACH = 6;
const UP = { x: 0, y: 1, z: 0 };

/** A soft dark spot under whoever stands there, where the graphics setting has no real shadows. */
export class Blobs {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private readonly size = new THREE.Vector3();

  constructor(
    private readonly surfaces: Surfaces,
    capacity: number,
  ) {
    const N = 64, data = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      const r = Math.hypot((i % N) - 31.5, Math.floor(i / N) - 31.5) / 32, a = Math.min(1, Math.max(0, 1.5 - 1.5 * r));
      data.set([0, 0, 0, 255 * a * a * (3 - 2 * a)], i * 4);
    }
    const map = new THREE.DataTexture(data, N, N);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  begin(): void {
    this.mesh.count = 0;
  }

  /** One under a thing this wide whose feet are at `p`: smaller the higher it is off the floor. */
  put(p: Vec3, width: number): void {
    const solid = floorBelow(this.surfaces, p.x, p.y + 0.3, p.z), w = width * (1 - (p.y - solid) / REACH);
    if (w < 0.1 || this.mesh.count >= this.mesh.instanceMatrix.count) return;
    const floor = this.surfaces.drawn?.({ x: p.x, y: solid, z: p.z }, UP)?.pos.y ?? solid;
    this.m.compose(this.at.set(p.x, floor + 0.02, p.z), this.q, this.size.set(w, 1, w));
    this.mesh.setMatrixAt(this.mesh.count++, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
