import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { reach } from '../src/render/pilot/reach';
import { buildSkeleton } from '../src/render/pilot/rig';
import { RELOAD, cellPlace } from '../src/render/weapon/reload';

/** The free arm's reach, as the pilot seen from outside braces the gun and swaps its cell with it. */
describe('the free arm', () => {
  const root = new THREE.Object3D();
  const b = buildSkeleton(root);
  const shoulder = b.upperArmL.position.clone();
  const pole = new THREE.Vector3(-0.5, -1, 0.2).normalize();
  const out = { upper: new THREE.Quaternion(), fore: new THREE.Quaternion(), hand: new THREE.Quaternion() };
  const hand = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, -0.8, 1.1));

  /** Turn the arm as `reach` says; where the wrist ends up and how the hand lies, in chest space. */
  const pose = (wrist: THREE.Vector3) => {
    reach(shoulder, wrist, hand, pole, out);
    b.upperArmL.quaternion.copy(out.upper);
    b.foreArmL.quaternion.copy(out.fore);
    b.handL.quaternion.copy(out.hand);
    root.updateMatrixWorld(true);
    const at = b.chest.worldToLocal(b.handL.getWorldPosition(new THREE.Vector3()));
    const lies = b.chest.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(b.handL.getWorldQuaternion(new THREE.Quaternion()));
    return { at, lies, bend: new THREE.Euler().setFromQuaternion(out.fore).x };
  };

  it('puts the wrist and the hand where they are asked to be, the elbow bent the one way it goes', () => {
    for (const wrist of [new THREE.Vector3(0.1, 0.1, -0.35), new THREE.Vector3(-0.2, -0.22, -0.02), new THREE.Vector3(0.2, 0.3, -0.3)]) {
      const { at, lies, bend } = pose(wrist);
      expect(at.distanceTo(wrist)).toBeLessThan(1e-4);
      expect(lies.angleTo(hand)).toBeLessThan(1e-4);
      expect(bend).toBeGreaterThan(0);
    }
  });

  it('reaches along the line for a point out of reach', () => {
    const far = new THREE.Vector3(0.8, 0.2, -0.6);
    const { at } = pose(far);
    const want = far.clone().sub(shoulder).normalize();
    const got = at.clone().sub(shoulder);
    expect(got.length()).toBeGreaterThan(0.56);
    expect(got.normalize().dot(want)).toBeGreaterThan(0.9999);
  });

  it('swaps the cell in order: in the port, out in the hand, thrown, a fresh one in the hand, back in the port', () => {
    const R = RELOAD;
    expect([R.grab, R.out, R.toss, R.belt, R.port, R.seated, R.release]).toEqual([R.grab, R.out, R.toss, R.belt, R.port, R.seated, R.release].sort((a, b) => a - b));
    const seen = [0, R.out, R.toss, R.belt, R.release].map(cellPlace);
    expect(seen).toEqual(['port', 'hand', 'loose', 'hand', 'port']);
  });
});
