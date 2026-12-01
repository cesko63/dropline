import * as THREE from 'three';
import { SUN_DIR } from '../glsl';
import { ORG, VD, VOX, type VoxSink } from '../light';

/** The map's boxes in a 0.5 m voxel grid: what the bounced light is traced through. */
export class Voxels implements VoxSink {
  alb = new Uint8Array(VD[0] * VD[1] * VD[2] * 4);
  emi = new Uint8Array(VD[0] * VD[1] * VD[2] * 4);
  private at(i: number, j: number, k: number): number {
    return (i + VD[0] * (j + VD[1] * k)) * 4;
  }
  /** Oriented box: centre, half size, rotation. Emission is radiance, linear rgb. */
  box(c: THREE.Vector3, h: THREE.Vector3, q: THREE.Quaternion | null, rgb: [number, number, number], glow?: [number, number, number]): void {
    const r = q ? Math.hypot(h.x, h.y, h.z) : 0;
    const ex = q ? new THREE.Vector3(r, r, r) : h;
    const lo = [0, 1, 2].map((a) => Math.max(0, Math.floor((c.getComponent(a) - ex.getComponent(a) - ORG[a]) / VOX - 0.5)));
    const hi = [0, 1, 2].map((a) => Math.min(VD[a] - 1, Math.ceil((c.getComponent(a) + ex.getComponent(a) - ORG[a]) / VOX + 0.5)));
    const inv = q ? q.clone().invert() : null;
    const p = new THREE.Vector3();
    const hx = Math.max(h.x, 0.251), hy = Math.max(h.y, 0.251), hz = Math.max(h.z, 0.251);
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
      p.set(ORG[0] + (i + 0.5) * VOX - c.x, ORG[1] + (j + 0.5) * VOX - c.y, ORG[2] + (k + 0.5) * VOX - c.z);
      if (inv) p.applyQuaternion(inv);
      if (Math.abs(p.x) >= hx || Math.abs(p.y) >= hy || Math.abs(p.z) >= hz) continue;
      const o = this.at(i, j, k);
      this.alb[o] = rgb[0] * 255;
      this.alb[o + 1] = rgb[1] * 255;
      this.alb[o + 2] = rgb[2] * 255;
      this.alb[o + 3] = 255;
      if (glow) for (let a = 0; a < 3; a++) this.emi[o + a] = Math.min(255, Math.sqrt(glow[a] / 8) * 255);
    }
  }
  /** Which surface voxels the sun reaches. */
  sunlight(): void {
    const s = SUN_DIR;
    const step = [Math.sign(s.x), Math.sign(s.y), Math.sign(s.z)];
    const inv = [1 / Math.abs(s.x), 1 / Math.abs(s.y), 1 / Math.abs(s.z)];
    const A = this.alb;
    for (let k = 1; k < VD[2] - 1; k++) for (let j = 1; j < VD[1] - 1; j++) for (let i = 1; i < VD[0] - 1; i++) {
      const o = this.at(i, j, k);
      if (!A[o + 3]) continue;
      // Only voxels with an open side toward the sun.
      const open = !A[this.at(i + step[0], j, k) + 3] || !A[this.at(i, j + 1, k) + 3] || !A[this.at(i, j, k + step[2]) + 3];
      if (!open) continue;
      let x = i, y = j, z = k;
      const t = [0.5 * inv[0], 0.5 * inv[1], 0.5 * inv[2]];
      let hit = false;
      let first = true;
      for (let n = 0; n < 260; n++) {
        if (t[0] < t[1] && t[0] < t[2]) {
          x += step[0];
          t[0] += inv[0];
        } else if (t[1] < t[2]) {
          y += step[1];
          t[1] += inv[1];
        } else {
          z += step[2];
          t[2] += inv[2];
        }
        if (x < 0 || y < 0 || z < 0 || x >= VD[0] || y >= VD[1] || z >= VD[2]) break;
        if (A[this.at(x, y, z) + 3]) {
          if (first && n < 2) continue;
          hit = true;
          break;
        }
        first = false;
      }
      if (!hit) this.emi[o + 3] = 255;
    }
  }
  textures(): [THREE.Data3DTexture, THREE.Data3DTexture] {
    return [this.alb, this.emi].map((d) => {
      const t = new THREE.Data3DTexture(d, VD[0], VD[1], VD[2]);
      t.format = THREE.RGBAFormat;
      t.type = THREE.UnsignedByteType;
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.unpackAlignment = 4;
      t.needsUpdate = true;
      return t;
    }) as [THREE.Data3DTexture, THREE.Data3DTexture];
  }
}
