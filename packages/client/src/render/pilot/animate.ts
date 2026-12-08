import * as THREE from 'three';
import type { PlayerState } from '@dropline/shared';
import { RELOAD, between } from '../weapon/reload';
import { FreeHand } from './freeHand';
import { BONES, HIP_HEIGHT, SHIN_LEN, THIGH_LEN, type BoneName, type Skeleton } from './rig';

/** What the animation reads each frame. Everything comes from synced state, so remote pilots move the same. */
export interface AnimInput {
  s: PlayerState;
  alive: boolean;
  /** Horizontal speed, m/s. */
  speed: number;
  /** Horizontal velocity against the body's heading, m/s: ahead and to the right. */
  fwd: number;
  side: number;
  /** Signed turn rate of the body this frame, rad/s. */
  turnRate: number;
  /** View yaw less the body's heading, radians; the head and chest turn toward it. */
  lookYaw: number;
  /** View pitch with recoil, radians; up is positive. */
  aimPitch: number;
  /** 0..1, the weapon arm raised to aim. */
  raise: number;
  /** The shoulder pod is the weapon in use: the arm stays down. */
  shoulder: boolean;
  /** 0..1, how far the pod is swung up. */
  podUp: number;
  /**
   * How far through swapping the coolant cell (../weapon/reload.ts), 0..1, or -1:
   * the weapon forearm comes up in front of the chest and the free hand swaps the cell.
   */
  reload: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** An angle brought into -π..π. */
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Leg length from hip to ankle with the thigh swung `a` forward and the knee bent `b`. */
const reach = (a: number, b: number): number => THIGH_LEN * Math.cos(a) + SHIN_LEN * Math.cos(a - b);
const REST_REACH = THIGH_LEN + SHIN_LEN;
/** Aiming, the chest turns this far to the right (radians), bringing the free shoulder round toward the weapon. */
const BLADE = 0.45;
const FREE_ARM = ['upperArmL', 'foreArmL', 'handL'] as const;
/** Seconds a jump pushes off through the toes before the knees come up. */
const PUSH = 0.14;
const tq = new THREE.Quaternion();

/**
 * Drives the pilot skeleton from movement state. Each frame builds a target
 * pose for the state (stand, run, crouch, slide, wallrun, air, jet, mantle,
 * land, die) and every bone eases toward it, which cross-fades states in about
 * a tenth of a second. Grounded poses lower the hips until the longer leg
 * touches the ground, so feet stay on the floor in every stance, and the run
 * cycle advances with distance travelled, so feet do not slide.
 */
export class PilotAnimator {
  private readonly target = {} as Record<BoneName, THREE.Vector3>;
  private hipsY = 0;
  private hipsZ = 0;
  private phase = 0;
  private gait = 0;
  private time = Math.random() * 10;
  private land = 0;
  private flip = 0;
  private flinch = 0;
  private kick = 0;
  private jet = 0;
  private mantleT = 0;
  private wasGrounded = true;
  private wasMantling = false;
  private lastVy = 0;
  private deadT = -1;
  /** Seconds since the pilot last left the ground or a wall. */
  private airT = 0;
  private wasAirborne = false;
  /** The leg that leads through the air: the one swinging forward as the pilot left the ground. */
  private leadL = true;
  /** The pilot left the ground by jumping, not by stepping off an edge. */
  private pushOff = false;
  /** Way of travel against the heading, as a smoothed unit vector (ahead, right). */
  private dirF = 1;
  private dirS = 0;
  /** Smoothed acceleration against the heading, m/s². */
  private accF = 0;
  private accS = 0;
  private lastFwd = 0;
  private lastSide = 0;
  /** Pod angle in chest space, for the avatar to read. */
  podPitch = 1.15;
  /** A foot came down this frame (running, or running along a wall): the footstep sound goes here. */
  footfall = false;
  private readonly free: FreeHand;
  /** The free arm as the stride, the jump or the fall would swing it, before the hand reaches for anything. */
  private readonly swing = { upperArmL: new THREE.Euler(), foreArmL: new THREE.Euler(), handL: new THREE.Euler() };

  constructor(
    private readonly bones: Skeleton,
    /** The group that holds the hips: it leans and rolls the whole body about the feet. */
    private readonly body: THREE.Object3D,
    /** Where the weapon's coolant cell sits on the weapon forearm (the suit's `cellAt`). */
    cellAt: [number, number, number],
  ) {
    for (const b of BONES) this.target[b] = new THREE.Vector3();
    this.free = new FreeHand(bones, cellAt);
  }

  /** A hit: the chest and head snap back. */
  hit(): void {
    this.flinch = 1;
  }

  /** A shot: the weapon arm kicks up. */
  shot(): void {
    this.kick = 1;
  }

  update(dt: number, inp: AnimInput): void {
    const { s } = inp;
    this.time += dt;
    this.footfall = false;
    this.flinch = Math.max(0, this.flinch - dt * 6);
    this.kick = Math.max(0, this.kick - dt * 12);
    for (const b of BONES) this.target[b].set(0, 0, 0);
    const t = this.target;

    if (!inp.alive) {
      this.die(dt);
      return;
    }
    if (this.deadT >= 0) {
      // Back on our feet: a respawn, not a stand-up.
      this.deadT = -1;
      this.body.rotation.set(0, 0, 0);
      this.body.position.set(0, 0, 0);
    }

    // Events read from state changes, so they work for every pilot on screen.
    if (s.grounded && !this.wasGrounded) this.land = Math.max(this.land, clamp(-this.lastVy / 16, 0.15, 1));
    if (!s.grounded && !s.wallrun.active && !s.thrusting && s.vel.y - this.lastVy > 4 && s.vel.y > 2) this.flip = 1;
    if (s.mantle.active && !this.wasMantling) this.mantleT = 0;
    const airborne = !s.grounded && !s.wallrun.active && !s.mantle.active;
    if (airborne && !this.wasAirborne) {
      this.airT = 0;
      this.leadL = Math.sin(this.phase) >= 0;
      this.pushOff = s.vel.y > 3;
    }
    this.wasAirborne = airborne;
    this.airT += dt;
    this.wasGrounded = s.grounded;
    this.wasMantling = s.mantle.active;
    this.lastVy = s.vel.y;
    this.land = Math.max(0, this.land - dt * 5);
    this.flip = Math.max(0, this.flip - dt * 2.6);
    this.mantleT += dt;
    this.jet += ((s.thrusting ? 1 : 0) - this.jet) * ease(10, dt);
    if (dt > 0) {
      this.accF += (clamp((inp.fwd - this.lastFwd) / dt, -40, 40) - this.accF) * ease(6, dt);
      this.accS += (clamp((inp.side - this.lastSide) / dt, -40, 40) - this.accS) * ease(6, dt);
    }
    this.lastFwd = inp.fwd;
    this.lastSide = inp.side;
    // The way of travel turns smoothly, and holds while standing so a stop does not snap the legs round.
    if (inp.speed > 0.6) {
      const k = ease(10, dt);
      this.dirF += (inp.fwd / inp.speed - this.dirF) * k;
      this.dirS += (inp.side / inp.speed - this.dirS) * k;
    }
    const travel = Math.atan2(this.dirS, this.dirF);
    // Backing off, the legs step backward; otherwise the hips turn toward the
    // way of travel (the chest stays on the view) and the legs swing along what is left.
    const backward = Math.cos(travel) < -0.26;
    const hipTurn = clamp(wrap(backward ? travel - Math.PI : travel) * 0.6, -0.75, 0.75);
    const legWay = travel - hipTurn;
    const ahead = Math.cos(legWay);
    const across = Math.sin(legWay);

    const breath = Math.sin(this.time * 1.7);
    const running = s.grounded && !s.sliding && !s.mantle.active;
    // Turning on the spot shuffles the feet.
    const gaitSpeed = running ? inp.speed + Math.min(3, Math.abs(inp.turnRate) * 1.2) : s.wallrun.active ? inp.speed : 0;
    this.gait += (clamp(gaitSpeed / 8, 0, 1) - this.gait) * ease(8, dt);
    const g = this.gait;
    const sprint = clamp((inp.speed - 6) / 3, 0, 1);
    // One cycle is two steps; steps lengthen with speed.
    const stepLen = 0.9 + 0.14 * Math.max(inp.speed, 2);
    // A foot plants as its thigh reaches the front of the swing, a quarter cycle into each step.
    const plant = (phase: number): number => Math.floor((phase - Math.PI / 2) / Math.PI);
    const planted = plant(this.phase);
    this.phase += (Math.PI * gaitSpeed * dt) / stepLen;
    this.footfall = plant(this.phase) !== planted && g > 0.25 && (running || s.wallrun.active);
    const sinL = Math.sin(this.phase);
    const cosL = Math.cos(this.phase);

    let legLa = 0;
    let legLb = 0.06;
    let legRa = 0;
    let legRb = 0.06;
    let footL: number | null = null;
    let footR: number | null = null;
    let spine = 0.015 * breath;
    let chest = 0;
    let armLx = 0.05;
    let armLz = -0.12 - 0.01 * breath;
    let armRx = 0.05;
    let armRz = 0.12 + 0.01 * breath;
    let elbowL = 0.2;
    let elbowR = 0.2;
    let lean = 0;
    let roll = 0;
    let ground = true;
    let drop = 0;
    /** Hips shifted along the body (+Z is back), to keep the head over the hitbox in low poses. */
    let shift = 0;
    let hipsTwist = 0;
    let chestTwist = 0;

    // Stride: thighs swing the way of travel, knees fold on the swing through,
    // arms counter-swing. Sideways the swing is shorter: a side-step, not a lunge.
    const swingA = g * (0.55 + 0.2 * sprint);
    const fold = g * (0.9 + 0.45 * sprint);
    const stride = (sin: number, cos: number): [number, number] => [
      swingA * sin * ahead + 0.08 * g,
      0.06 + g * 0.25 + fold * Math.max(0, cos),
    ];
    /** The thighs' sideways swing (+ is out to the right) for the stride in progress. */
    let sideL = 0;
    let sideR = 0;
    let turnHips = 0;

    if (s.sliding) {
      // Lead leg out in front, the other folded under, leaning back, a hand trailing.
      ground = false;
      drop = -0.52;
      shift = -0.2;
      legLa = 1.3;
      legLb = 0.15;
      legRa = 0.45;
      legRb = 2.25;
      footL = -0.2;
      t.hips.x = 0.1;
      spine = 0.25;
      chest = 0.2;
      armLx = -0.35;
      armLz = -0.7;
      elbowL = 0.15;
      armRx = 0.7;
      armRz = 0.2;
      elbowR = 1.0;
    } else if (s.mantle.active) {
      // Hands plant on the ledge, then push down while a knee comes up and over.
      ground = false;
      const u = clamp(this.mantleT / 0.3, 0, 1);
      armLx = armRx = mix(2.5, 0.35, u);
      elbowL = elbowR = mix(0.7, 0.1, u);
      armLz = -0.15;
      armRz = 0.15;
      legLa = mix(0.6, 1.5, u);
      legLb = mix(0.9, 2.0, u);
      legRa = -0.2;
      legRb = 0.7;
      spine = -0.35;
      drop = mix(0, -0.15, u);
    } else if (s.wallrun.active) {
      // Feet on the wall: the body tips away from it, a fast stride with high
      // knees, and the hand on the wall's side reaches out to it.
      ground = false;
      const side = s.wallrun.side;
      roll = side * 0.34;
      [legLa, legLb] = stride(sinL, cosL);
      [legRa, legRb] = stride(-sinL, -cosL);
      legLb += 0.3;
      legRb += 0.3;
      spine = -0.12;
      armLx = 0.45 * sinL;
      armRx = -0.45 * sinL;
      elbowL = elbowR = 0.9;
      if (side < 0) {
        armLx = 0.35;
        armLz = -1.15;
        elbowL = 0.25;
      } else {
        armRx = 0.35;
        armRz = 1.15;
        elbowR = 0.25;
      }
      t.spine.z = -side * 0.08;
    } else if (!s.grounded) {
      ground = false;
      // Off the ground the body answers to the way it flies: it pitches into its
      // speed and rolls into a turn about the hips. A jump pushes through the toes,
      // then the knees come up; on the way down the legs reach for the floor and a
      // long drop throws the arms up and out. A running jump strides through the
      // air, the leg that was swinging forward leading and the other trailing.
      const up = clamp((s.vel.y + 4) / 10, 0, 1);
      const deep = clamp((-s.vel.y - 5) / 10, 0, 1);
      const fast = clamp(inp.speed / 9, 0, 1) * Math.max(0, ahead);
      const sway = Math.sin(this.time * 2.4);
      let leadA = mix(0.55, 0.85, up) + 0.1 * deep;
      let leadB = mix(0.85, 1.25, up) - 0.1 * deep;
      let trailA = mix(mix(0.22, 0, fast), mix(0.4, -0.4, fast), up) + 0.12 * deep;
      let trailB = mix(0.6, mix(0.85, 1.05, fast), up);
      let spread = 0.07;
      armLx = mix(0.15, 0.5, up) + 0.35 * deep + fast * up * (this.leadL ? -0.6 : 0.3);
      armRx = mix(0.1, 0.4, up) + 0.2 * deep;
      armLz = mix(-0.55, -0.3, up) - 0.55 * deep + 0.04 * sway;
      armRz = mix(0.5, 0.25, up) + 0.45 * deep;
      elbowL = elbowR = mix(0.45, 0.85, up) - 0.2 * deep;
      spine = mix(0.04, -0.12, up);
      chest = -0.04 * up;
      let pitch = clamp(-0.022 * inp.fwd - 0.01 * this.accF, -0.3, 0.18);
      let bank = clamp(-0.02 * inp.side - 0.01 * this.accS, -0.25, 0.25);
      // The push off the ground: legs straight, toes pointed, arms swinging up.
      const push = this.pushOff ? clamp(1 - this.airT / PUSH, 0, 1) : 0;
      leadA = mix(leadA, 0.08, push);
      leadB = mix(leadB, 0.12, push);
      trailA = mix(trailA, -0.12, push);
      trailB = mix(trailB, 0.2, push);
      armLx = mix(armLx, 0.8, push);
      // The jet pack: carried on the thrust, knees soft and one ahead, feet hanging,
      // arms bent and a little out; it leans harder into the way it drives.
      const j = this.jet;
      leadA = mix(leadA, 0.5 + 0.07 * sway, j);
      leadB = mix(leadB, 0.95, j);
      trailA = mix(trailA, 0.12 - 0.07 * sway, j);
      trailB = mix(trailB, 0.75, j);
      spread = mix(spread, 0.1, j);
      armLx = mix(armLx, 0.12, j);
      armRx = mix(armRx, 0.1, j);
      armLz = mix(armLz, -0.45, j);
      armRz = mix(armRz, 0.4, j);
      elbowL = mix(elbowL, 0.75, j);
      elbowR = mix(elbowR, 0.6, j);
      spine = mix(spine, 0.06, j);
      pitch = mix(pitch, clamp(-0.08 - 0.04 * inp.fwd - 0.015 * this.accF, -0.45, 0.2), j);
      bank = mix(bank, clamp(-0.03 * inp.side - 0.012 * this.accS, -0.3, 0.3), j);
      // The second jump: the jets kick and the pilot tucks hard, rolling forward over it.
      const f = Math.sin(Math.min(1, this.flip) * Math.PI) ** 0.7;
      if (f > 0) {
        leadA = mix(leadA, 1.25, f);
        leadB = mix(leadB, 2.1, f);
        trailA = mix(trailA, 1.1, f);
        trailB = mix(trailB, 1.95, f);
        armLx = mix(armLx, 0.85, f);
        armRx = mix(armRx, 0.85, f);
        elbowL = mix(elbowL, 1.25, f);
        elbowR = mix(elbowR, 1.25, f);
        armLz = mix(armLz, -0.25, f);
        armRz = mix(armRz, 0.25, f);
        spine = mix(spine, -0.35, f);
        spread *= 1 - f;
        pitch -= 0.4 * f;
      }
      if (this.leadL) [legLa, legLb, legRa, legRb] = [leadA, leadB, trailA, trailB];
      else [legLa, legLb, legRa, legRb] = [trailA, trailB, leadA, leadB];
      // Feet: pointed on the push and under the jets, ready for the floor otherwise.
      const point = Math.max(push, 0.6 * j, 0.5 * f);
      footL = mix(clamp(legLb - legLa, -0.7, 1.2), -0.5, point);
      footR = mix(clamp(legRb - legRa, -0.7, 1.2), -0.5, point);
      t.hips.x = pitch;
      t.hips.z = bank;
      t.thighL.z = -spread;
      t.thighR.z = spread;
    } else if (s.crouched) {
      // A deep combat crouch, hunched forward with the hips sat back, so the
      // head stays over the crouched hitbox (1 m tall, its head sphere at 0.85 m).
      const [sa, sb] = [0.25 * g * sinL * ahead, 0.3 * g * Math.max(0, cosL)];
      const [ra, rb] = [-0.25 * g * sinL * ahead, 0.3 * g * Math.max(0, -cosL)];
      sideL = 0.2 * g * sinL * across;
      sideR = -0.2 * g * sinL * across;
      turnHips = hipTurn * 0.6 * g;
      lean = -0.008 * inp.fwd;
      roll = -0.008 * inp.side;
      legLa = 1.35 + sa;
      legLb = 2.45 + sb;
      legRa = 1.35 + ra;
      legRb = 2.45 + rb;
      shift = 0.17;
      spine = -0.55;
      chest = -0.4;
      armLx = armRx = 0.35;
      elbowL = elbowR = 0.7;
    } else {
      // Standing, walking, running, sprinting.
      [legLa, legLb] = stride(sinL, cosL);
      [legRa, legRb] = stride(-sinL, -cosL);
      sideL = 0.75 * swingA * sinL * across;
      sideR = -0.75 * swingA * sinL * across;
      turnHips = hipTurn * g;
      // Lean into the run and into a burst of speed, back against a stop, and
      // into a turn the way a runner leans into a bend.
      lean = clamp(-0.012 * inp.fwd - 0.012 * this.accF, -0.26, 0.14);
      roll = clamp(-0.012 * inp.side - 0.012 * this.accS + clamp(inp.turnRate * inp.speed * 0.012, -0.18, 0.18), -0.24, 0.24);
      const idle = 1 - g;
      t.thighL.z = -0.05 * idle;
      t.thighR.z = 0.05 * idle;
      t.footL.z = 0.05 * idle;
      t.footR.z = -0.05 * idle;
      legLa += 0.02 * breath * idle;
      legRa -= 0.02 * breath * idle;
      spine += -0.1 * g - 0.12 * sprint;
      chest += -0.03 * g;
      const armSwing = g * (0.5 + 0.35 * sprint) * (0.45 + 0.55 * Math.abs(ahead));
      armLx = 0.05 - armSwing * sinL;
      armRx = 0.05 + armSwing * sinL;
      elbowL = elbowR = 0.2 + g * (0.45 + 0.6 * sprint);
      armLz = -0.12 - 0.04 * g;
      armRz = 0.12 + 0.04 * g;
      chestTwist = 0.14 * g * sinL;
      hipsTwist = -0.1 * g * sinL;
    }

    // Landing: knees take the weight, then spring back.
    const l = this.land * (s.grounded ? 1 : 0);
    if (l > 0 && !s.sliding) {
      legLa += 0.5 * l;
      legRa += 0.5 * l;
      legLb += 1.1 * l;
      legRb += 1.1 * l;
      spine -= 0.25 * l;
      elbowL += 0.3 * l;
      elbowR += 0.3 * l;
    }

    t.thighL.x = legLa;
    t.thighL.z += sideL;
    t.thighR.z += sideR;
    // The hips turn toward the way of travel; the spine takes the turn back out so the chest stays on the view.
    t.hips.y -= turnHips;
    t.spine.y += turnHips * 0.6;
    chestTwist += turnHips * 0.4;
    t.shinL.x = -legLb;
    t.footL.x = footL ?? clamp(legLb - legLa, -0.7, 1.2) * (running ? 1 - 0.4 * g : 1);
    t.thighR.x = legRa;
    t.shinR.x = -legRb;
    t.footR.x = footR ?? clamp(legRb - legRa, -0.7, 1.2) * (running ? 1 - 0.4 * g : 1);
    // On the ground, the hips sit as low as the longer leg reaches.
    if (ground) drop = Math.max(reach(legLa, legLb) * Math.cos(sideL), reach(legRa, legRb) * Math.cos(sideR)) - REST_REACH;
    t.hips.y += hipsTwist;

    // The head and chest turn toward the view when the body faces elsewhere (a slide, a wallrun).
    // Aiming, the chest turns to the right behind the weapon and the head turns back to the view.
    const look = clamp(inp.lookYaw, -1.3, 1.3);
    const lift = inp.shoulder ? 0 : inp.raise;
    chestTwist += look * 0.4 - BLADE * lift;
    t.spine.x = spine + 0.06 * this.flinch;
    t.chest.x = chest + 0.18 * this.flinch + 0.04 * this.kick;
    t.chest.y = chestTwist;
    t.head.y = look * 0.6 + BLADE * lift;

    // Ease the body first; the arms and head aim against where it ended up.
    const r = ease(18, dt);
    this.hipsY += (drop - this.hipsY) * r;
    this.hipsZ += (shift - this.hipsZ) * r;
    this.bones.hips.position.y = HIP_HEIGHT + 0.04 + this.hipsY;
    this.bones.hips.position.z = this.hipsZ;
    this.body.rotation.x += (lean - this.body.rotation.x) * ease(12, dt);
    this.body.rotation.z += (roll - this.body.rotation.z) * ease(12, dt);
    for (const b of ['hips', 'spine', 'chest', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'] as const) {
      this.bones[b].rotation.x += (t[b].x - this.bones[b].rotation.x) * r;
      this.bones[b].rotation.y += (t[b].y - this.bones[b].rotation.y) * r;
      this.bones[b].rotation.z += (t[b].z - this.bones[b].rotation.z) * r;
    }
    const tilt = this.body.rotation.x + this.bones.hips.rotation.x + this.bones.spine.rotation.x + this.bones.chest.rotation.x;

    // Aiming: the weapon arm points along the view, held straight (turned back
    // in against the chest's turn), and the free hand braces the housing
    // (./freeHand.ts). The pod keeps the arm down.
    const aim = Math.PI / 2 + inp.aimPitch - tilt;
    armRx = mix(armRx, aim, lift) + 0.12 * this.kick;
    armRz = mix(armRz, -BLADE, lift);
    elbowR = mix(elbowR, 0, lift);
    // A reload: the weapon forearm comes up in front of the chest, its port toward the face, and the head looks down at it.
    const swap = inp.shoulder ? -1 : inp.reload;
    const present = swap < 0 ? 0 : between(swap, 0, 0.08) * (1 - between(swap, RELOAD.release, 1));
    armRx = mix(armRx, 0.75, present);
    armRz = mix(armRz, -0.12, present);
    elbowR = mix(elbowR, 1.55, present);
    t.upperArmL.set(armLx, 0, armLz);
    t.foreArmL.x = elbowL;
    t.upperArmR.set(armRx, 0, armRz);
    t.foreArmR.x = elbowR;
    t.handL.x = 0.1;
    t.handR.x = 0;
    t.neck.x = 0;
    // The head levels itself and looks along the view.
    t.head.x = clamp(inp.aimPitch * 0.8 - tilt * 0.85, -0.9, 0.9) + 0.12 * this.flinch - 0.35 * present;
    t.head.y -= 0.15 * present;

    const ra = ease(20, dt);
    for (const b of ['upperArmR', 'foreArmR', 'handR', 'neck', 'head'] as const) {
      this.bones[b].rotation.x += (t[b].x - this.bones[b].rotation.x) * ra;
      this.bones[b].rotation.y += (t[b].y - this.bones[b].rotation.y) * ra;
      this.bones[b].rotation.z += (t[b].z - this.bones[b].rotation.z) * ra;
    }
    // The free arm swings as the body moves, and the free hand takes it over as it reaches.
    this.free.update(dt, lift, swap);
    const turns = [this.free.turns.upper, this.free.turns.fore, this.free.turns.hand];
    FREE_ARM.forEach((b, i) => {
      const e = this.swing[b];
      e.x += (t[b].x - e.x) * ra;
      e.y += (t[b].y - e.y) * ra;
      e.z += (t[b].z - e.z) * ra;
      this.bones[b].quaternion.setFromEuler(e);
      if (this.free.weight > 0.001) this.bones[b].quaternion.slerp(tq.copy(turns[i]), this.free.weight);
    });

    // The pod follows the view while it is up, and lies folded back otherwise.
    this.podPitch = mix(1.15, inp.aimPitch - tilt, inp.podUp);
  }

  /** Knees go, then the body falls back and lies still; the avatar clears it away. */
  private die(dt: number): void {
    if (this.deadT < 0) this.deadT = 0;
    this.deadT += dt;
    const t = this.target;
    const fall = clamp((this.deadT - 0.08) / 0.5, 0, 1);
    const e = fall * fall;
    this.body.rotation.x = 1.45 * e;
    this.body.rotation.z *= 1 - ease(8, dt);
    this.body.position.y = 0.2 * e;
    t.thighL.x = 0.5;
    t.thighR.x = 0.25;
    t.shinL.x = -0.9;
    t.shinR.x = -0.5;
    t.footL.x = -0.4;
    t.footR.x = -0.3;
    t.upperArmL.set(0.3, 0, -1.2);
    t.upperArmR.set(0.5, 0, 1.0);
    t.foreArmL.x = 0.5;
    t.foreArmR.x = 0.3;
    t.spine.x = -0.2 * (1 - e);
    t.head.x = -0.35;
    t.head.y = 0.4;
    this.hipsY += (-0.25 * (1 - e) - this.hipsY) * ease(10, dt);
    this.bones.hips.position.y = HIP_HEIGHT + 0.04 + this.hipsY * (1 - e);
    this.hipsZ *= 1 - ease(10, dt);
    this.bones.hips.position.z = this.hipsZ;
    const r = ease(10, dt);
    for (const b of BONES) {
      if (b === 'pod') continue;
      this.bones[b].rotation.x += (t[b].x - this.bones[b].rotation.x) * r;
      this.bones[b].rotation.y += (t[b].y - this.bones[b].rotation.y) * r;
      this.bones[b].rotation.z += (t[b].z - this.bones[b].rotation.z) * r;
    }
    this.podPitch = 1.15;
  }
}
