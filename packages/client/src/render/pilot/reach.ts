import * as THREE from 'three';

/** The arm's two lengths: shoulder to elbow, elbow to wrist (rig.ts). */
const UPPER = 0.3;
const FORE = 0.27;

const dir = new THREE.Vector3();
const side = new THREE.Vector3();
const elbow = new THREE.Vector3();
const up = new THREE.Vector3();
const fore = new THREE.Vector3();
const bx = new THREE.Vector3();
const by = new THREE.Vector3();
const bz = new THREE.Vector3();
const basis = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);
const BACK = new THREE.Vector3(0, 0, 1);

/** An arm's three turns, each against its parent bone. */
export interface ArmTurns {
  upper: THREE.Quaternion;
  fore: THREE.Quaternion;
  hand: THREE.Quaternion;
}

/**
 * Turns an arm so its wrist reaches `wrist` and its hand lies at `hand`, both
 * in the space the shoulder sits in (the chest), with the elbow bent out
 * toward `pole`. A point out of reach is reached for along the same line.
 * The rig's limbs hang down their own -Y and the elbow bends toward the
 * forearm's -Z (rig.ts), and only that way.
 */
export function reach(shoulder: THREE.Vector3, wrist: THREE.Vector3, hand: THREE.Quaternion, pole: THREE.Vector3, out: ArmTurns): ArmTurns {
  dir.subVectors(wrist, shoulder);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(UPPER - FORE) + 0.01, UPPER + FORE - 0.002);
  dir.normalize();
  // The elbow swings out of the shoulder-wrist line toward the pole.
  side.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (side.lengthSq() < 1e-8) side.copy(BACK).addScaledVector(dir, -BACK.dot(dir));
  side.normalize();
  const cos = (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d);
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  elbow.copy(dir).multiplyScalar(cos).addScaledVector(side, sin);
  up.copy(elbow);
  fore.copy(dir).multiplyScalar(d).sub(elbow.multiplyScalar(UPPER)).normalize();
  // The upper arm's own axes: -Y down the bone, -Z the way the elbow bends.
  by.copy(up).negate();
  bz.copy(fore).addScaledVector(up, -fore.dot(up)).normalize().negate();
  bx.crossVectors(by, bz);
  out.upper.setFromRotationMatrix(basis.makeBasis(bx, by, bz));
  out.fore.setFromAxisAngle(X, Math.acos(THREE.MathUtils.clamp(fore.dot(up), -1, 1)));
  out.hand.copy(out.upper).multiply(out.fore).invert().multiply(hand);
  return out;
}
