import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ArmGun, GUN_FINISH } from '../armGun';

/**
 * The arm gun of a pilot far off: the same model, settled on one weapon, merged
 * into a single mesh with its parts' colours in its vertices. Close up the gun is
 * two dozen moving parts, each its own draw and its own shadow; past the suit's
 * far detail level they are a few pixels, and one draw does.
 */

const geos = new Map<string, THREE.BufferGeometry | null>();
const mats: THREE.MeshStandardMaterial[] = [];

/** The far gun's material for a finish (0 Corps, 1 Z.E.R.O), shared by every pilot wearing it. */
export function farGunMaterial(finish: number): THREE.MeshStandardMaterial {
  return (mats[finish] ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.55, flatShading: true }));
}

/** The gun of finish `finish` showing weapon `id` ('none': barrel drawn in), in the gun's own space; null if nothing shows. */
export function farGunGeometry(finish: number, id: string): THREE.BufferGeometry | null {
  const key = `${finish} ${id}`;
  if (geos.has(key)) return geos.get(key)!;
  const f = GUN_FINISH[finish];
  const own = [f.gun, f.plate, f.dark, f.steel].map((c) => new THREE.MeshStandardMaterial({ color: c }));
  const gun = new ArmGun({ gun: own[0], plate: own[1], dark: own[2], steel: own[3] }, true);
  gun.update(0, id);
  gun.root.updateMatrixWorld(true);
  const toRoot = gun.root.matrixWorld.clone().invert();
  const parts: THREE.BufferGeometry[] = [];
  const colour = new THREE.Color();
  gun.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (let p: THREE.Object3D | null = o; p && p !== gun.root; p = p.parent) if (!p.visible) return;
    const src = o.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position').clone());
    if (src.index) g.setIndex(src.index.clone());
    const one = g.index ? g.toNonIndexed() : g;
    one.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld));
    colour.copy((o.material as THREE.MeshStandardMaterial).color ?? colour.set('#333'));
    const n = one.getAttribute('position').count, rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colour.toArray(rgb, i * 3);
    one.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    parts.push(one);
    if (one !== g) g.dispose();
  });
  const merged = parts.length ? mergeGeometries(parts, false) : null;
  for (const p of parts) p.dispose();
  merged?.computeVertexNormals();
  merged?.computeBoundingSphere();
  gun.dispose();
  for (const m of own) m.dispose();
  geos.set(key, merged);
  return merged;
}
