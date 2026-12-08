import * as THREE from 'three';
import { RELOAD, between } from '../weapon/reload';
import { reach, type ArmTurns } from './reach';
import type { Skeleton } from './rig';

type V3 = [number, number, number];

/**
 * The cell as the free hand holds it, in the hand's space (handL): pressed to
 * the palm with its top to the palm, along the palm under the curled fingers.
 */
export const CELL_IN_HAND = {
  pos: new THREE.Vector3(0.032, -0.08, 0),
  quat: new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0)),
  ),
};
/** How far the clamps lift the cell out of its port before the hand pulls it, along the port's way out. */
export const CELL_LIFT = 0.012;

/** Where the hand braces the weapon housing, on the forearm (foreArmR): under it, a little ahead of the middle. */
const BRACE_AT = new THREE.Vector3(-0.015, -0.17, 0.072);
/** The middle of the palm, in the hand's own space: what touches the housing. */
const PALM = new THREE.Vector3(0.021, -0.055, 0);
/** The hand at the left hip, taking a fresh cell from the belt (chest space): hanging, palm in. */
const BELT = new THREE.Vector3(-0.19, -0.22, -0.02);
/** Where the throw ends (chest space): out to the left and ahead. */
const FLUNG = new THREE.Vector3(-0.4, 0.04, -0.3);
/** The elbow bends out and down, as it does round a rifle. */
const POLE = new THREE.Vector3(-0.5, -1, 0.2).normalize();
const SHOULDER = new THREE.Vector3();

interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}
const pose = (): Pose => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion() });
const tm = new THREE.Matrix4();
const tq = new THREE.Quaternion();
const tv = new THREE.Vector3();
const bx = new THREE.Vector3();
const by = new THREE.Vector3();
const bz = new THREE.Vector3();
const IDENTITY = new THREE.Quaternion();

/**
 * The pilot's free (left) hand seen from outside. While the weapon arm aims,
 * it holds the housing from underneath; on a reload it swaps the coolant cell
 * (../weapon/reload.ts), as the first-person arm shows it: takes hold of the
 * cell, pulls and throws it, fetches a fresh one from the belt and slides it
 * into the port. The hand works in chest space, against where the weapon arm
 * is this frame, and the arm follows it (./reach.ts).
 */
export class FreeHand {
  /** The turns the arm needs (upperArmL, foreArmL, handL) ... */
  readonly turns: ArmTurns = { upper: new THREE.Quaternion(), fore: new THREE.Quaternion(), hand: new THREE.Quaternion() };
  /** ... and how far they win over the arm's own swing, 0..1. */
  weight = 0;
  /** The weapon forearm in chest space. */
  private readonly fore = new THREE.Matrix4();
  private readonly cell: THREE.Vector3;
  private readonly brace = pose();
  private readonly grip = pose();
  private readonly ready = pose();
  private readonly swapping = pose();
  private readonly target = pose();
  /** The hand from underneath the housing, in the forearm's space. */
  private readonly braceLocal = pose();

  constructor(
    private readonly bones: Skeleton,
    /** Where the cell sits on the weapon forearm (the suit's `cellAt`). */
    cellAt: V3,
  ) {
    this.cell = new THREE.Vector3(...cellAt);
    // Bracing: the palm up against the housing, the fingers round its right side.
    bx.set(0, 0, -1);
    by.set(-1, 0.3, 0).normalize();
    bz.crossVectors(bx, by);
    this.braceLocal.quat.setFromRotationMatrix(tm.makeBasis(bx, by, bz));
    this.braceLocal.pos.copy(BRACE_AT).sub(tv.copy(PALM).applyQuaternion(this.braceLocal.quat));
    SHOULDER.copy(bones.upperArmL.position);
  }

  /**
   * `aim` 0..1: how far the weapon arm is raised. `r`: how far through the
   * reload, 0..1, or -1. Call once the weapon arm has its turns for the frame.
   */
  update(dt: number, aim: number, r: number): void {
    const b = this.bones;
    b.upperArmR.updateMatrix();
    b.foreArmR.updateMatrix();
    this.fore.multiplyMatrices(b.upperArmR.matrix, b.foreArmR.matrix);
    this.place(this.braceLocal.pos, this.braceLocal.quat, this.brace);

    const swap = r < 0 ? 0 : between(r, 0, RELOAD.grab * 0.8) * (1 - between(r, RELOAD.release, 1));
    const want = Math.max(aim, swap);
    this.weight += (want - this.weight) * (1 - Math.exp(-14 * dt));
    if (this.weight < 0.001) return;

    const t = this.target;
    t.pos.copy(this.brace.pos);
    t.quat.copy(this.brace.quat);
    if (swap > 0) {
      this.swapPose(r);
      const k = aim > 0 ? swap : 1;
      t.pos.lerp(this.swapping.pos, k);
      t.quat.slerp(this.swapping.quat, k);
    }
    reach(SHOULDER, t.pos, t.quat, POLE, this.turns);
  }

  /** The hand at `r` through the swap, into `swapping`. */
  private swapPose(r: number): void {
    const R = RELOAD;
    const out = this.swapping;
    // Holding the cell in its port, lifted as far as the clamps have pushed it.
    this.holdCell(tv.copy(this.cell).setZ(this.cell.z - CELL_LIFT * between(r, R.grab, R.out)), this.grip);
    if (r < R.out || r >= R.seated) {
      if (r >= R.seated) this.holdCell(this.cell, this.grip);
      out.pos.copy(this.grip.pos);
      out.quat.copy(this.grip.quat);
      return;
    }
    if (r < R.toss) {
      // Out of the port, then flung out to the left.
      const s = (r - R.out) / (R.toss - R.out);
      const u = 1 - s;
      tv.set(0, 0.02, -0.1).applyMatrix4(tm.extractRotation(this.fore));
      const mid = tv.add(this.grip.pos).add(bx.set(-0.06, 0.04, 0));
      out.pos
        .copy(this.grip.pos)
        .multiplyScalar(u * u)
        .addScaledVector(mid, 2 * u * s)
        .addScaledVector(FLUNG, s * s);
      out.quat.copy(this.grip.quat);
      return;
    }
    // The fresh cell, just behind the port: it slides in from there.
    this.holdCell(tv.copy(this.cell).add(by.set(0, 0.1, -0.025)), this.ready);
    if (r < R.belt) {
      const k = between(r, R.toss, R.belt);
      out.pos.lerpVectors(FLUNG, BELT, k);
      out.quat.slerpQuaternions(this.grip.quat, IDENTITY, k);
    } else if (r < R.port) {
      const k = between(r, R.belt, R.port);
      out.pos.lerpVectors(BELT, this.ready.pos, k);
      out.quat.slerpQuaternions(IDENTITY, this.ready.quat, k);
    } else {
      this.holdCell(this.cell, this.grip);
      const k = between(r, R.port, R.seated);
      out.pos.lerpVectors(this.ready.pos, this.grip.pos, k);
      out.quat.slerpQuaternions(this.ready.quat, this.grip.quat, k);
    }
  }

  /** The hand holding the cell at `at` on the weapon forearm (square to it), in chest space. */
  private holdCell(at: THREE.Vector3, out: Pose): void {
    // The cell's pose, less the cell's place in the hand.
    tq.copy(CELL_IN_HAND.quat).invert();
    const p = bz.copy(CELL_IN_HAND.pos).negate().applyQuaternion(tq).add(at);
    this.place(p, tq, out);
  }

  /** A pose in the weapon forearm's space, into chest space. */
  private place(pos: THREE.Vector3, quat: THREE.Quaternion, out: Pose): void {
    out.pos.copy(pos).applyMatrix4(this.fore);
    out.quat.setFromRotationMatrix(tm.extractRotation(this.fore)).multiply(quat);
  }
}
