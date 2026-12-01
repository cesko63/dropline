import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Touch, type Standing } from '../src/render/world/spireNine/touch';

/** A shape where it stands, as the map hands them over. */
function standing(geo: THREE.BufferGeometry, matrix = new THREE.Matrix4()): Standing {
  const position = geo.getAttribute('position') as THREE.BufferAttribute;
  const box = new THREE.Box3().setFromBufferAttribute(position).applyMatrix4(matrix);
  return { position, index: geo.index!, start: 0, count: geo.index!.count, matrix, box };
}

const X = new THREE.Vector3(1, 0, 0);

describe('rays against what is drawn', () => {
  // A wall with its face at x = 4 and a sill standing 0.3 out of it.
  const touch = new Touch([
    standing(new THREE.BoxGeometry(2, 6, 6, 4, 12, 12), new THREE.Matrix4().makeTranslation(5, 0, 0)),
    standing(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4().compose(new THREE.Vector3(4, 1, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), new THREE.Vector3(2, 0.2, 0.6))),
  ]);

  it('finds the wall and which way it faces', () => {
    const hit = touch.ray(new THREE.Vector3(3, -1.37, 0.61), X, 2)!;
    expect(hit.dist).toBeCloseTo(1, 4);
    expect(hit.normal.x).toBeCloseTo(-1, 4);
  });

  it('finds what stands out of it, at the size and turn it has there', () => {
    const hit = touch.ray(new THREE.Vector3(3, 1.02, 0.13), X, 2)!;
    expect(hit.dist).toBeCloseTo(0.7, 4);
    expect(hit.normal.x).toBeCloseTo(-1, 4);
  });

  it('looks no further than it is told, and finds nothing where nothing is drawn', () => {
    expect(touch.ray(new THREE.Vector3(3, -1.37, 0.61), X, 0.9)).toBeNull();
    expect(touch.ray(new THREE.Vector3(3, 9, 0), X, 2)).toBeNull();
  });

  it('faces the one who looks, from behind too', () => {
    const hit = touch.ray(new THREE.Vector3(5, -1.37, 0.61), X, 2)!;
    expect(hit.dist).toBeCloseTo(1, 4);
    expect(hit.normal.x).toBeCloseTo(-1, 4);
  });

  it('agrees with three.js on a thousand random rays', () => {
    const geo = new THREE.TorusKnotGeometry(2, 0.6, 90, 12), matrix = new THREE.Matrix4().compose(new THREE.Vector3(1, 2, 3), new THREE.Quaternion(0.1, 0.5, -0.3, 0.8).normalize(), new THREE.Vector3(1.5, 1.5, 1.5));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.matrixWorld.copy(matrix);
    const knot = new Touch([standing(geo, matrix)]), caster = new THREE.Raycaster(undefined, undefined, 0, 12);
    let seed = 7, hits = 0;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
    for (let i = 0; i < 1000; i++) {
      const from = new THREE.Vector3(1 + rnd() * 6, 2 + rnd() * 6, 3 + rnd() * 6), dir = new THREE.Vector3(rnd(), rnd(), rnd()).normalize();
      caster.set(from, dir);
      const want = caster.intersectObject(mesh)[0], got = knot.ray(from, dir, 12);
      expect(got === null).toBe(want === undefined);
      if (!got) continue;
      hits++;
      expect(got.dist).toBeCloseTo(want.distance, 3);
    }
    expect(hits).toBeGreaterThan(200);
  });
});
