import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { limb, rbox, sphere, torus } from '../pilot/vanguard/forge';
import { CASES, CASE_KINDS, Casings, MuzzleFlash, NearFx, caseGeometry, roundLength, type CaseKind } from './casings';
import { ArmGun } from './gun';
import { GM } from './marks';
import { DECAL, FACE, HALF_PI, Shop, band, front, heatMaterial, plan, rrect, screw, setHeat, side, stadium, xcyl, zcyl, type GF, type P2, type V3 } from './parts';
import { RELOAD, between } from './reload';

/**
 * The suit's weapon arm as the player sees it: the housing round the wrist
 * that carries the barrel (./gun), on the anchors the viewmodel places it by.
 *
 * - The ammo printer sits behind its window on the player's side, a bay you
 *   can see into: copper coil packs turning on a spindle that glows while it
 *   prints, a print head at the back, and a feed track carrying the rounds it
 *   has made forward to the breech, one round on for every shot. The rounds
 *   are the weapon's own (shells, rifle rounds or magnum rounds), swapped as
 *   the printer reshapes the barrel.
 * - The cooling chamber on top: three heat-sink pads glowing through their
 *   slotted covers as the cell fills, under seven louvres that open to vent.
 * - The coolant cell clamped in its port behind them. On a reload (./reload.ts)
 *   the clamps open, the free hand comes up, pulls the cell and throws it out
 *   hot and steaming; the housing vents while the hand fetches a fresh cell,
 *   which it slides in until the clamps close on it.
 * - A readout on the back: rounds left, the weapon, heat, and what it is doing.
 * - The hand and forearm of the suit it belongs to: the Corps hardsuit's
 *   glove and undersuit with a shell bracer, or the Z.E.R.O frame's steel
 *   fingers over crimson fibre. The free hand, seen only on a reload, is the
 *   same hand mirrored.
 */

const BARREL_Y = 0.05;
const GUN_Z = -0.183;
const CELL_SEAT = new THREE.Vector3(-0.03, 0.094, 0.05);
/** The cell's grab handle, from its middle: the free hand holds it here. */
const HANDLE = new THREE.Vector3(-0.0248, 0, 0.03);
/** Where the cell goes on a reload (./reload.ts): popped up by the clamps, pulled clear, thrown, and the fresh one behind the port. */
const CELL_LIFT = CELL_SEAT.clone().add(new THREE.Vector3(0, 0.03, 0));
const CELL_PULLED = CELL_SEAT.clone().add(new THREE.Vector3(-0.08, 0.1, 0.04));
const CELL_FLUNG = CELL_SEAT.clone().add(new THREE.Vector3(-0.2, 0.13, 0.07));
const CELL_READY = CELL_SEAT.clone().add(new THREE.Vector3(0, 0.025, 0.2));
/** The spent cell tips this far as the hand flings it. */
const FLING_TIP = 0.7;
/** The free hand out of sight, below the view to the left. */
const HAND_AWAY = new THREE.Vector3(-0.3, -0.32, 0.3);
/** The free hand where it lets the spent cell go. */
const HAND_FLUNG = HANDLE.clone().applyEuler(new THREE.Euler(0, 0, FLING_TIP)).add(CELL_FLUNG);
/** How the free hand turns holding the cell's handle (knuckles up, the forearm down toward the player), and out of sight. */
const HAND_GRIP_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(HALF_PI - 0.35, 0, -0.35));
const HAND_AWAY_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(HALF_PI - 0.7, 0, -0.8));
/**
 * Each suit's hand as the arm has it (`buildHand`): the middle of its grip, and
 * the turn that lays the grip along Y with the knuckles to -Z. The free hand is
 * that hand mirrored, held there.
 */
const OFF_GRIP: [V3, V3][] = [
  [[0.004, -0.08, -0.163], [0, 0, 0]],
  [[0, -0.1, -0.19], [0, 0, HALF_PI]],
];
const CASE_OF: Record<string, CaseKind> = { scattergun: 'shell', carbine: 'rifle', longshot: 'magnum' };
/** The print head's face, where each round's base sits as it is printed, and the bay's front wall. */
const PRINT_Z = -0.0136;
const FEED_Z = -0.162;
const ROW_MOVE = 0.07;
/** How each case is thrown, metres a second in the arm's own space: out to its right, and up. */
const THROW: Record<CaseKind, { out: number; up: number }> = {
  shell: { out: 1.35, up: 1.75 },
  rifle: { out: 1.4, up: 1.85 },
  magnum: { out: 1.4, up: 1.8 },
};
/** The feed track: rounds nose to tail, one pitch apart, as many as fit; how long the head takes to print the next. */
const feedRow = (kind: CaseKind, print: number) => {
  const pitch = roundLength(kind) + 0.0025;
  return { pitch, n: Math.floor((PRINT_Z - FEED_Z - roundLength(kind)) / pitch) + 1, print };
};
const ROW: Record<CaseKind, { pitch: number; n: number; print: number }> = {
  shell: feedRow('shell', 0.38),
  rifle: feedRow('rifle', 0.075),
  magnum: feedRow('magnum', 0.42),
};

const damp = (c: number, t: number, rate: number, dt: number): number => c + (t - c) * (1 - Math.exp(-rate * dt));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const tv = new THREE.Vector3();
const tq = new THREE.Quaternion();
const fwd = new THREE.Vector3();
const vel = new THREE.Vector3();

/** What the arm shows of the weapon in use. */
export interface ArmState {
  /** The arm's weapon, or 'none' with the barrel drawn in (the pod is up). */
  id: string;
  ammo: number;
  mag: number;
  /** How far through the reload, 0..1, or -1. */
  reloading: number;
  /** How full the coolant cell is, 0..1. */
  filled: number;
  /** A change of weapons is under way. */
  changing: boolean;
}

interface Spent {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

export class FirstPersonArm {
  readonly root = new THREE.Group();
  readonly gun: ArmGun;
  readonly casings: Casings;
  readonly flash = new MuzzleFlash();
  private readonly shop: Shop;
  private readonly hand = new THREE.Group();

  private readonly heatMat = heatMaterial('#2a2420', 0.75);
  private readonly coilMat = heatMaterial('#3a2a1e', 0.9);
  private readonly spentMat = heatMaterial('#2a2420', 0.75);
  private readonly coils = new THREE.Group();
  private readonly fins: THREE.Object3D[] = [];
  private readonly rods: THREE.Object3D[] = [];
  private readonly latches: THREE.Object3D[] = [];
  private readonly cell: THREE.Group;
  private readonly spent: Spent;
  /** Where steam leaves the housing, and the breech's mouth. */
  readonly vents = new THREE.Object3D();
  private readonly breech = new THREE.Object3D();
  private readonly rows = {} as Record<CaseKind, { row: THREE.Object3D; lead: THREE.Object3D; fresh: THREE.Object3D }>;
  private rowKind: CaseKind = 'rifle';
  /** Seconds since the feed track last moved. */
  private rowT = 9;

  private recoil = 0;
  private coilSpin = 0;
  /** How hot the housing is, 0..1, as the heat sinks show it. */
  heat = 0;
  private pulse = 0;
  /** The free hand, which comes into view only to swap the cell: the suit's own hand, mirrored. */
  private readonly offHand = new THREE.Group();
  private cellOut = false;
  private cellThrown = false;
  private steamT = 0;
  private idle = 0;
  private scale = 1;
  /** The readout on the back: rounds left, the weapon, heat, and what the gun is doing. */
  private readonly screen: HTMLCanvasElement | null = typeof document === 'undefined' ? null : document.createElement('canvas');
  private readonly screenTex: THREE.CanvasTexture | null;
  private readonly screenMat: THREE.MeshBasicMaterial;
  private screenKey = '';

  constructor(
    private readonly fx: NearFx,
    readonly side: 0 | 1,
    /** Detail level of the housing and barrel: 0 close up, 1 on a slow computer. */
    level: number,
  ) {
    this.shop = new Shop('arm', side, level, false, true);
    this.casings = new Casings(side, 24, level, false);
    this.casings.puff = (p, vx, vy, vz, s0, s1, life, alpha) => this.fx.puff(p, vx, vy, vz, s0, s1, life, alpha);
    this.gun = new ArmGun(side, level, false, true);
    this.gun.root.position.set(0, BARREL_Y, GUN_Z);
    this.root.add(this.gun.root);
    this.gun.muzzle.add(this.flash.root);
    this.gun.onEject = (e) => this.eject(e.kind, e.port);

    if (this.screen) {
      this.screen.width = 256;
      this.screen.height = 112;
      this.screenTex = new THREE.CanvasTexture(this.screen);
      this.screenTex.colorSpace = THREE.SRGBColorSpace;
      this.screenTex.anisotropy = 4;
    } else this.screenTex = null;
    this.screenMat = new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false });
    this.buildHousing();
    this.root.add(this.shop.single(() => new THREE.PlaneGeometry(0.0455, 0.0199), this.screenMat, [-0.02, 0.0, 0.1613]));
    this.buildPrinter();
    this.buildCooling();
    this.cell = this.buildCell(this.heatMat);
    this.cell.position.copy(CELL_SEAT);
    this.root.add(this.cell);
    const spent = this.buildCell(this.spentMat, false);
    spent.visible = false;
    this.spent = { obj: spent, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 };
    this.buildHand();
    this.buildOffHand();
    this.root.add(this.hand, this.offHand, this.vents, this.breech);
    this.vents.position.set(0, 0.1, -0.1);
    this.breech.position.set(0, BARREL_Y, GUN_Z - 0.046);
  }

  /** Things thrown clear of the arm live in the scene, not on it. */
  get loose(): THREE.Object3D[] {
    return [this.casings.root, this.spent.obj];
  }

  get kickBack(): number {
    return this.gun.kickBack;
  }
  get kickUp(): number {
    return this.gun.kickUp;
  }
  get muzzle(): THREE.Object3D {
    return this.gun.muzzle;
  }

  /** Triangles and draws: the housing, the barrel (every form) and the hand. */
  get stats(): { tris: number; calls: number } {
    return { tris: this.shop.stats.tris + this.gun.stats.tris, calls: this.shop.stats.calls + this.gun.stats.calls };
  }

  setScale(s: number): void {
    this.scale = s;
    this.root.scale.setScalar(s);
    this.casings.scale = s;
    this.spent.obj.scale.setScalar(s);
  }

  /** A shot: the barrel's action, the slide back on the pistons, the flash and the gun smoke. */
  fire(): void {
    this.gun.fire();
    this.recoil = 1;
    this.pulse = 1;
    this.rowT = 0;
    const f = this.gun.form;
    if (!f) return;
    this.flash.fire(f.flash);
    // Gun smoke from the muzzle, heavier when the barrel is hot.
    this.gun.muzzle.getWorldPosition(tv);
    this.gun.muzzle.getWorldQuaternion(tq);
    fwd.set(0, 0, -1).applyQuaternion(tq);
    const n = f.id === 'carbine' ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const k = 0.15 + Math.random() * 0.35;
      this.fx.puff(tv, fwd.x * k, fwd.y * k + 0.05, fwd.z * k, 0.02 * this.scale, (0.09 + 0.05 * this.heat) * this.scale, 0.7 + Math.random() * 0.5, 0.18 + 0.12 * this.heat, 0.62);
    }
    if (this.heat > 0.55) this.steam(this.vents, 1, 0.8);
    if (f.id === 'scattergun' && Math.random() < 0.7)
      for (let i = 0; i < 3; i++) this.fx.spark(tv, vel.copy(fwd).multiplyScalar(2 + Math.random() * 3).add(tv.clone().randomDirection().multiplyScalar(0.8)), 0.12 + Math.random() * 0.1, 0.004 * this.scale);
  }

  update(dt: number, s: ArmState): void {
    this.idle += dt;
    const reloading = s.reloading;
    this.gun.update(dt, s.id);
    if (this.gun.justLocked) {
      // The barrel slams home: the breech blows off the printer's steam and a few sparks.
      this.steam(this.breech, 4, 0.6);
      this.sparks(this.breech, 6);
    }

    this.recoil = Math.max(0, this.recoil - dt * 14);
    const slide = 0.016 * this.recoil * this.recoil;
    this.gun.root.position.z = GUN_Z + slide;
    for (const r of this.rods) r.position.z = -0.175 + slide;

    // The printer: the coils turn slowly, fast after a shot and through a
    // reload, fastest while it prints a barrel; the spindle glows as it works.
    this.coilSpin = damp(this.coilSpin, 1.5 + 30 * this.pulse + (reloading >= 0 ? 14 : 0) + 60 * this.gun.printing, 6, dt);
    this.coils.rotation.z += this.coilSpin * dt;
    setHeat(this.coilMat, Math.min(1, 0.15 + 0.55 * this.gun.printing + 0.45 * this.pulse), 1.1);
    // The feed track carries one round on for every shot; the next is printed at the back.
    if (this.gun.printing > 0.25 && CASE_OF[s.id]) this.rowKind = CASE_OF[s.id];
    this.rowT = Math.min(9, this.rowT + dt);
    for (const k of CASE_KINDS) {
      const r = this.rows[k];
      const on = k === this.rowKind;
      r.row.visible = on;
      r.fresh.visible = false;
      if (!on) continue;
      const { pitch, print } = ROW[k];
      const done = this.rowT >= Math.max(ROW_MOVE, print);
      const move = done ? 0 : smooth(clamp01(this.rowT / ROW_MOVE));
      r.row.position.z = -pitch * move;
      // The lead round is taken into the breech feed as the row steps on.
      r.lead.scale.setScalar(Math.max(0.001, 1 - move));
      r.fresh.visible = !done;
      r.fresh.scale.z = Math.max(0.001, smooth(clamp01(this.rowT / print)));
    }

    // Heat fills the cell with every shot and drains while it vents.
    const cooled = reloading < 0 ? 1 : clamp01(1 - (reloading - RELOAD.out) / (RELOAD.port - RELOAD.out));
    this.heat = damp(this.heat, s.filled * cooled, 10, dt);
    this.pulse = Math.max(0, this.pulse - dt * 9);
    const h = this.heat;
    // A full cell flickers, so "about to vent" reads without looking at the count.
    const flicker = h > 0.85 ? 0.12 * Math.sin(this.idle * 26) : 0;
    this.drawScreen(s, h);
    setHeat(this.heatMat, Math.min(1, h * 0.95 + 0.12 * this.pulse + flicker), 1.25);

    const venting = reloading >= RELOAD.out && reloading < RELOAD.seated ? 1 : 0;
    this.fins.forEach((fin, i) => (fin.rotation.x = damp(fin.rotation.x, venting * (0.95 - i * 0.04), 15 - i * 1.2, dt)));
    this.updateCell(dt, reloading);

    this.flash.update(dt);
    this.casings.update(dt);
    this.updateSpent(dt);
  }

  dispose(): void {
    this.gun.dispose();
    this.flash.dispose();
    for (const m of [this.heatMat, this.coilMat, this.spentMat, this.screenMat]) m.dispose();
    this.screenTex?.dispose();
  }

  /**
   * A spent case leaves the port, hot at the mouth and tumbling. It is thrown
   * up and out to the arm's right, with next to no speed back along the bore:
   * it arcs clear of the aim and off the side of the screen, and never comes
   * toward the eye.
   */
  private eject(kind: CaseKind, port: THREE.Object3D): void {
    const t = THROW[kind];
    this.root.getWorldQuaternion(tq);
    vel.set(t.out + Math.random() * 0.3, t.up + Math.random() * 0.25, -0.05 + Math.random() * 0.2).applyQuaternion(tq);
    port.getWorldPosition(tv);
    port.getWorldQuaternion(tq);
    this.casings.spawn(kind, tv, vel, tq, null, 1);
    this.fx.puff(tv, vel.x * 0.15, 0.1, vel.z * 0.15, 0.008 * this.scale, 0.05 * this.scale, 0.5, 0.28, 0.7);
  }

  /** Let steam out at `at`: `count` puffs. */
  steam(at: THREE.Object3D, count: number, alpha: number): void {
    for (let i = 0; i < count; i++) {
      at.getWorldPosition(tv);
      tv.x += (Math.random() - 0.5) * 0.03 * this.scale;
      tv.z += (Math.random() - 0.5) * 0.08 * this.scale;
      this.fx.puff(tv, -0.05 - Math.random() * 0.08, 0.16 + Math.random() * 0.16, (Math.random() - 0.5) * 0.08, 0.02 * this.scale, (0.12 + Math.random() * 0.06) * this.scale, 0.45 + Math.random() * 0.3, 0.42 * alpha, 1);
    }
  }

  private sparks(at: THREE.Object3D, count: number): void {
    at.getWorldPosition(tv);
    for (let i = 0; i < count; i++) {
      vel.randomDirection().multiplyScalar(0.6 + Math.random() * 0.9);
      vel.y = Math.abs(vel.y) + 0.3;
      this.fx.spark(tv, vel, 0.18 + Math.random() * 0.15, 0.003 * this.scale);
    }
  }

  /**
   * The cell swap (./reload.ts): the clamps open, the free hand pulls the spent
   * cell and throws it, the housing vents while the hand is away, and the hand
   * brings a fresh cell in behind the port and pushes it home.
   */
  private updateCell(dt: number, r: number): void {
    const R = RELOAD;
    const cell = this.cell;
    const hand = this.offHand;
    // The clamps stand open from the grab until just after the fresh cell seats.
    const clampOpen = r < 0 ? 0 : between(r, R.grab, R.grab + 0.04) * (1 - between(r, R.seated, R.seated + 0.05));
    this.latches.forEach((l, i) => (l.rotation.x = (i ? 1 : -1) * 1.15 * clampOpen));
    hand.visible = r >= 0;
    cell.visible = true;
    cell.rotation.set(0, 0, 0);
    if (r < 0) {
      this.cellOut = this.cellThrown = false;
      cell.position.copy(CELL_SEAT);
      return;
    }
    if (r >= R.out && !this.cellOut) {
      // The port opens: the housing blows off its steam.
      this.cellOut = true;
      this.steam(this.vents, 6, 1);
    }
    if (r >= R.toss && !this.cellThrown) {
      this.cellThrown = true;
      this.throwCell();
    }

    // Where the cell is, and how close the hand is to it (1: holding it).
    let near = 1;
    if (r < R.grab) {
      cell.position.copy(CELL_SEAT);
      near = between(r, 0, R.grab);
      hand.position.lerpVectors(HAND_AWAY, tv.addVectors(CELL_SEAT, HANDLE), near);
    } else if (r < R.toss) {
      const t = r < R.out ? 0 : (r - R.out) / (R.toss - R.out);
      if (r < R.out) cell.position.lerpVectors(CELL_SEAT, CELL_LIFT, between(r, R.grab, R.out));
      else this.cellPath(t, cell);
      if (t > 0 && Math.random() < dt * 25) this.steam(cell, 1, 0.6);
    } else if (r < R.belt) {
      cell.visible = false;
      near = 1 - between(r, R.toss, R.toss + 0.12);
      hand.position.lerpVectors(HAND_AWAY, HAND_FLUNG, near);
    } else if (r < R.port) {
      near = between(r, R.belt, R.port);
      cell.position.lerpVectors(tv.subVectors(HAND_AWAY, HANDLE), CELL_READY, near);
      cell.rotation.z = 0.6 * (1 - near);
    } else if (r < R.release) {
      cell.position.lerpVectors(CELL_READY, CELL_SEAT, between(r, R.port, R.seated));
    } else {
      cell.position.copy(CELL_SEAT);
      near = 1 - between(r, R.release, 1);
      hand.position.lerpVectors(HAND_AWAY, tv.addVectors(CELL_SEAT, HANDLE), near);
    }
    // Holding the cell, the hand is on its handle.
    const held = cell.visible && r >= R.grab && r < R.release;
    if (held) hand.position.copy(HANDLE).applyEuler(cell.rotation).add(cell.position);
    hand.quaternion.slerpQuaternions(HAND_AWAY_Q, HAND_GRIP_Q, near);

    // The housing vents while the port stands open, thinning as it cools.
    if (r >= R.out && r < R.port) {
      this.steamT += dt * (1.2 - (r - R.out) / (R.port - R.out));
      if (this.steamT > 0.04) {
        this.steamT = 0;
        this.steam(this.vents, 1, 1);
      }
    }
  }

  /** The spent cell on its way out in the hand: pulled clear of the port, then flung, tipping as it goes; `t` 0..1. */
  private cellPath(t: number, cell: THREE.Object3D): void {
    const u = 1 - t;
    cell.position
      .copy(CELL_LIFT)
      .multiplyScalar(u * u)
      .addScaledVector(CELL_PULLED, 2 * u * t)
      .addScaledVector(CELL_FLUNG, t * t);
    cell.rotation.z = FLING_TIP * t;
  }

  /** The hand lets the spent cell go: it flies on, tumbling, glowing and steaming (`updateSpent`). */
  private throwCell(): void {
    const sp = this.spent;
    this.cellPath(1, this.cell);
    this.cell.getWorldPosition(sp.obj.position);
    this.cell.getWorldQuaternion(sp.obj.quaternion);
    sp.vel.set(-1.1 - Math.random() * 0.25, 0.9 + Math.random() * 0.25, 0.15).applyQuaternion(this.root.getWorldQuaternion(tq)).multiplyScalar(this.scale);
    sp.spin.set(5 + Math.random() * 4, 3, 9 + Math.random() * 5);
    sp.life = 1.2;
    sp.obj.visible = true;
    setHeat(this.spentMat, Math.max(0.5, this.heat), 1.4);
  }

  /** The spent cell falls out of view, glowing and steaming as it goes. */
  private updateSpent(dt: number): void {
    const sp = this.spent;
    if (sp.life <= 0) return;
    sp.life -= dt;
    sp.vel.y -= 9.8 * dt;
    sp.obj.position.addScaledVector(sp.vel, dt);
    sp.obj.rotation.x += sp.spin.x * dt;
    sp.obj.rotation.y += sp.spin.y * dt;
    sp.obj.rotation.z += sp.spin.z * dt;
    setHeat(this.spentMat, clamp01(sp.life / 1.2) * 0.95, 1.4);
    if (sp.life > 0.6 && Math.random() < dt * 30) {
      sp.obj.getWorldPosition(tv);
      this.fx.puff(tv, 0, 0.12, 0, 0.012 * this.scale, 0.09 * this.scale, 0.8, 0.35, 1);
    }
    if (sp.life <= 0) sp.obj.visible = false;
  }

  /** Redraw the readout when what it shows changes. */
  private drawScreen(s: ArmState, heat: number): void {
    if (!this.screen || !this.screenTex) return;
    const mode = s.reloading >= 0 ? 'VENT' : this.gun.printing > 0 || s.changing ? 'PRINT' : '';
    const blink = mode !== '' && Math.floor(this.idle * 4) % 2 === 0;
    const code = { scattergun: 'SG', carbine: 'CB', longshot: 'LS' }[s.id] ?? '--';
    const key = `${code}|${s.ammo}|${Math.round(heat * 10)}|${mode}|${blink}`;
    if (key === this.screenKey) return;
    this.screenKey = key;
    const g = this.screen.getContext('2d')!;
    const W = this.screen.width;
    const H = this.screen.height;
    const ink = this.shop.K.ink;
    const dim = this.side ? 'rgba(255,61,78,0.16)' : 'rgba(255,179,71,0.14)';
    g.fillStyle = '#07090a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.025)';
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
    const font = '"Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif';
    g.textBaseline = 'alphabetic';
    // Rounds left, big; the magazine, small.
    g.textAlign = 'right';
    g.font = `600 78px ${font}`;
    g.fillStyle = dim;
    g.fillText('88', 132, 80);
    g.fillStyle = s.ammo <= Math.ceil(s.mag * 0.25) ? '#ffffff' : ink;
    g.fillText(code === '--' ? '--' : String(s.ammo).padStart(2, '0'), 132, 80);
    g.textAlign = 'left';
    g.font = `500 22px ${font}`;
    g.fillStyle = ink;
    if (code !== '--') g.fillText(`/${s.mag}`, 138, 80);
    g.fillText(code, 196, 34);
    if (blink) {
      g.font = `600 20px ${font}`;
      g.fillText(mode, 138, 34);
    }
    // Heat: ten bars, the last three hot.
    for (let i = 0; i < 10; i++) {
      const on = i < Math.round(heat * 10);
      g.fillStyle = on ? (i >= 7 ? '#ff5a2a' : ink) : dim;
      g.fillRect(18 + i * 23, 92, 19, 10);
    }
    this.screenTex.needsUpdate = true;
  }

  // --- Building ------------------------------------------------------------------

  private P(build: (f: GF) => void): THREE.Group {
    return this.shop.piece(build);
  }

  /** The housing round the wrist: a gunmetal body, the suit's armour plate, the hinge plate the barrel locks to, the recoil pistons. */
  private buildHousing(): void {
    const K = this.shop.K;
    const zero = this.side === 1;
    this.root.add(
      this.P((g) => {
        // The body, cut away in front on the player's side for the printer bay.
        g.add('p', side([[-0.15, -0.044], [-0.15, 0.03], [-0.125, 0.055], [0.0, 0.055], [0.0, -0.055], [-0.11, -0.055]], 0.124, 0.006), K.gun);
        g.add('p', side([[-0.002, -0.055], [-0.002, 0.055], [0.161, 0.055], [0.161, -0.045], [0.145, -0.055]], 0.092, 0.005), K.gun, [0.016, 0, 0]);
        // Outer armour in two plates, bolted, with the side's markings.
        g.add('p', side([[0.018, -0.046], [0.018, 0.046], [0.152, 0.046], [0.159, 0.036], [0.159, -0.036], [0.15, -0.046]], 0.011, 0.0022), K.plate, [0.067, 0, 0]);
        g.add('p', side([[-0.144, -0.04], [-0.144, 0.022], [-0.122, 0.046], [0.012, 0.046], [0.012, -0.046], [-0.11, -0.046]], 0.011, 0.0022), K.plate2, [0.067, 0, 0]);
        g.add('p', rbox(0.004, 0.012, 0.13, 0.0012, 1), K.steel, [0.0745, 0.03, -0.085]);
        for (const [f0, y] of [[0.026, 0.038], [0.026, -0.038], [0.146, 0.034], [0.146, -0.034], [-0.135, -0.032], [-0.012, 0.038], [-0.012, -0.038]] as const) screw(g, K, [0.0725, y, -f0], FACE.px, 0.0026);
        g.decal('p', zero ? GM.zero : GM.armory, 0.1, 0.025, [0.0729, 0.006, -0.085], { rot: DECAL.px });
        g.decal('p', zero ? GM.hazardRed : GM.hazard, 0.06, 0.016, [0.0729, -0.03, -0.1], { rot: DECAL.px });
        g.decal('p', zero ? GM.zmark : GM.corps, 0.036, 0.036, [0.0729, -0.005, 0.062], { rot: DECAL.px });
        g.decal('p', zero ? GM.zserial : GM.serial, 0.07, 0.0175, [0.0729, 0.03, 0.06], { rot: DECAL.px });
        // The suit's light along the outer plate's edge, as on its forearm in third person.
        g.glow('p', rbox(0.002, 0.003, 0.1, 0.0008, 1), K.light, [0.0738, -0.041, -0.085]);
        // The player's side behind the printer: a plate with a grab rail.
        g.add('p', side([[-0.142, -0.04], [-0.142, 0.024], [-0.122, 0.046], [-0.006, 0.046], [-0.006, -0.046], [-0.11, -0.046]], 0.011, 0.0022), K.plate, [-0.067, 0, 0]);
        g.add('p', rbox(0.006, 0.008, 0.11, 0.002, 1), K.dark, [-0.075, -0.026, 0.07]);
        for (const z of [0.02, 0.12]) g.add('p', rbox(0.01, 0.01, 0.008, 0.002, 1), K.steel, [-0.0722, -0.026, z]);
        for (const [z, y] of [[0.014, 0.038], [0.014, -0.038], [0.13, -0.03]] as const) screw(g, K, [-0.0725, y, z], FACE.nx, 0.0026);
        g.decal('p', GM.clear, 0.05, 0.0125, [-0.0729, 0.012, 0.075], { rot: DECAL.nx });
        // The back, the face the player sees most: a bolted plate, a vent grille, and the readout's bezel.
        g.add('p', front(rrect(0.108, 0.062, 0.006, 0, -0.007), 0.004, 0.0012), K.plate2, [0, 0, 0.158]);
        g.add('p', front(rrect(0.052, 0.028, 0.004, 0, 0), 0.004, 0.0012, [rrect(0.046, 0.022, 0.002)]), K.black, [-0.02, 0.0, 0.1605]);
        g.add('p', rbox(0.048, 0.024, 0.002, 0.0008, 1), K.dark, [-0.02, 0.0, 0.1595]);
        for (let i = 0; i < 5; i++) g.add('p', rbox(0.0036, 0.028, 0.003, 0.0012, 1), K.dark, [0.021 + i * 0.0068, -0.002, 0.1605]);
        for (const [x, y] of [[-0.048, 0.018], [0.048, 0.018], [-0.048, -0.032], [0.048, -0.032]] as const) screw(g, K, [x, y, 0.16], FACE.back, 0.0022);
        g.decal('p', zero ? GM.hazardRed : GM.hazard, 0.07, 0.008, [0, -0.0305, 0.1603], { rot: DECAL.back });
        // The hinge plate the barrel locks to, and its knuckles.
        g.add('p', front(rrect(0.13, 0.11, 0.012), 0.022, 0.003), K.black, [0, 0, -0.172]);
        g.add('p', front(rrect(0.1, 0.03, 0.006), 0.003, 0.001), K.steel, [0, -0.034, -0.1835]);
        for (const x of [-0.05, 0.05]) {
          g.add('p', xcyl(0.013, 0.03, 18), K.steel, [x, -0.05, -0.172]);
          g.add('p', xcyl(0.0075, 0.034, 12), K.black, [x, -0.05, -0.172]);
        }
        for (const [x, y] of [[-0.055, 0.045], [0.055, 0.045]] as const) screw(g, K, [x, y, -0.183], FACE.fwd, 0.0028);
        // Recoil pistons along the underside: bodies with their fittings.
        for (const x of [-0.045, 0.045]) {
          g.add('p', zcyl(0.011, 0.08, 18), K.black, [x, -0.06, -0.12]);
          g.add('p', band(0.0105, 0.0128, 0.008, 18), K.steel, [x, -0.06, -0.155]);
          g.add('p', band(0.0105, 0.0128, 0.006, 18), K.steel, [x, -0.06, -0.085]);
          g.add('p', xcyl(0.0035, 0.008, 8), K.steel, [x * 1.24, -0.06, -0.1]);
        }
      }),
    );
    for (const x of [-0.045, 0.045]) {
      const rod = this.P((g) => {
        g.add('p', zcyl(0.0062, 0.07, 14), K.steel);
        g.add('p', xcyl(0.008, 0.012, 14), K.black, [0, 0, -0.033]);
      });
      rod.position.set(x, -0.06, -0.175);
      this.rods.push(rod);
      this.root.add(rod);
    }
  }

  /** The ammo printer, in a bay behind a window on the player's side. */
  private buildPrinter(): void {
    const K = this.shop.K;
    // The bay spans z -0.163..0, y -0.0295..0.0375, x -0.061..-0.03.
    const out: P2[] = rrect(0.165, 0.087, 0.008, 0.0815, 0.0045);
    const hole: P2[] = rrect(0.145, 0.067, 0.005, 0.0815, 0.0045);
    this.root.add(
      this.P((g) => {
        g.add('p', side(out, 0.031, 0.001, [hole]), K.dark, [-0.0455, 0, 0]);
        g.add('p', side(rrect(0.17, 0.09, 0.009, 0.0815, 0.0045), 0.008, 0.0016, [hole]), K.gun, [-0.065, 0, 0]);
        g.add('p', rbox(0.002, 0.067, 0.145, 0.001, 1), K.black, [-0.031, 0.0045, -0.0815]);
        for (const f of [0.012, 0.0815, 0.151]) for (const y of [0.043, -0.034]) screw(g, K, [-0.0692, y, -f], FACE.nx, 0.0019);
        // The feed track along the top, from the print head at the back to the breech feed at the front.
        g.add('p', rbox(0.028, 0.002, 0.145, 0.0006, 1), K.steel, [-0.0455, 0.0128, -0.0815]);
        g.add('p', rbox(0.002, 0.006, 0.145, 0.0006, 1), K.steel, [-0.0315, 0.0158, -0.0815]);
        for (let i = 0; i < 7; i++) g.add('p', rbox(0.024, 0.0008, 0.0024, 0.0003, 1), K.black, [-0.0455, 0.0139, -0.024 - i * 0.02]);
        // The print head at the back of the track: each round grows forward out of its glowing face.
        g.add('p', rbox(0.027, 0.0235, 0.0105, 0.002, 1), K.steel, [-0.0455, 0.0258, -0.0076]);
        for (const x of [-0.056, -0.035]) g.add('p', rbox(0.0035, 0.024, 0.004, 0.0008, 1), K.black, [x, 0.0258, -0.0146]);
        // Bearings at either end of the spindle.
        for (const z of [-0.158, -0.012]) g.add('p', front(rrect(0.024, 0.024, 0.004, 0, 0), 0.006, 0.001), K.black, [-0.0455, -0.0075, z]);
        g.decal('p', GM.feed, 0.05, 0.0125, [-0.0694, 0.042, -0.052], { rot: DECAL.nx });
        g.decal('p', GM.warn, 0.011, 0.011, [-0.0694, 0.042, -0.142], { rot: DECAL.nx });
        // A work light along the top of the bay, so the printer can be watched working.
        g.add('p', rbox(0.006, 0.004, 0.136, 0.001, 1), K.black, [-0.0575, 0.0352, -0.0815]);
        g.glow('p', rbox(0.0018, 0.0016, 0.13, 0.0005, 1), '#d6e8ff', [-0.0598, 0.0336, -0.0815]);
      }),
    );
    this.root.add(this.shop.single(() => rbox(0.002, 0.008, 0.13, 0.001, 1), this.heatMat, [-0.0318, -0.02, -0.0815]));
    this.root.add(this.shop.single(() => rbox(0.0175, 0.0185, 0.0012, 0.0005, 1), this.coilMat, [-0.0455, 0.0256, -0.0131]));
    const glass = this.shop.single(() => new THREE.PlaneGeometry(0.146, 0.068).rotateY(-HALF_PI), this.shop.M.glass, [-0.0655, 0.0045, -0.0815]);
    glass.renderOrder = 3;
    this.root.add(glass);

    // The coils: copper packs between steel washers on a spindle that glows while it prints.
    this.coils.add(
      this.P((g) => {
        for (const z of [-0.138, -0.104, -0.07, -0.036]) {
          g.add('p', torus(0.0104, 0.0042, 22), K.copper, [0, 0, z]);
          g.add('p', torus(0.0104, 0.0042, 22), K.copper, [0, 0, z - 0.0075]);
          for (const dz of [0.0052, -0.0127]) g.add('p', band(0.0042, 0.0152, 0.0014, 22), K.steel, [0, 0, z + dz]);
          g.add('p', rbox(0.003, 0.0038, 0.018, 0.0008, 1), K.steel, [0, -0.0158, z - 0.0038]);
        }
      }),
    );
    this.coils.add(this.shop.single(() => zcyl(0.0038, 0.15, 12), this.coilMat, [0, 0, -0.087]));
    this.coils.position.set(-0.0455, -0.0075, 0);
    this.root.add(this.coils);

    // The rounds on the track, side on to the window, nose to tail toward the breech. One row per kind;
    // the next round is printed out of the head's face as the row steps on.
    for (const kind of CASE_KINDS) {
      const { pitch, n } = ROW[kind];
      const { r, len } = CASES[kind];
      const one = () => caseGeometry(kind, K, true).translate(0, 0, -len / 2);
      const y = 0.0138 + r * (kind === 'shell' ? 1.07 : 1.02);
      const OAL = roundLength(kind);
      const row = new THREE.Group();
      row.position.set(-0.0455, y, 0);
      if (n > 1) row.add(this.shop.single(() => mergeGeometries(Array.from({ length: n - 1 }, (_, i) => one().translate(0, 0, PRINT_Z - i * pitch))), this.shop.M.body));
      // The lead round turns about its middle as it is taken in.
      const lead = this.shop.single(() => one().translate(0, 0, OAL / 2), this.shop.M.body, [0, 0, PRINT_Z - (n - 1) * pitch - OAL / 2]);
      row.add(lead);
      const fresh = this.shop.single(one, this.shop.M.body, [-0.0455, y, PRINT_Z]);
      this.root.add(row, fresh);
      this.rows[kind] = { row, lead, fresh };
    }
  }

  /** The cooling chamber on top: heat-sink pads under slotted covers, louvres over them in a vented cage. */
  private buildCooling(): void {
    const K = this.shop.K;
    this.root.add(
      this.P((g) => {
        g.add('p', rbox(0.1, 0.008, 0.152, 0.002, 1), K.black, [0, 0.059, -0.095]);
        for (const s of [-1, 1]) {
          const wall: P2[] = [
            [0.019, 0.055],
            [0.171, 0.055],
            [0.171, 0.086],
            [0.163, 0.097],
            [0.027, 0.097],
            [0.019, 0.089],
          ];
          const slots = [0.04, 0.066, 0.092, 0.118, 0.144].map((f) => stadium(0.016, 0.0055, f, 0.077, true));
          g.add('p', side(wall, 0.006, 0.0012, slots), K.gun, [s * 0.0505, 0, 0]);
          g.add('p', rbox(0.004, 0.022, 0.13, 0.001, 1), K.dark, [s * 0.0465, 0.077, -0.095]);
          screw(g, K, [s * 0.0538, 0.064, -0.026], s < 0 ? FACE.nx : FACE.px, 0.0019);
          screw(g, K, [s * 0.0538, 0.064, -0.164], s < 0 ? FACE.nx : FACE.px, 0.0019);
        }
        g.decal('p', GM.hot, 0.06, 0.015, [-0.0539, 0.0645, -0.095], { rot: DECAL.nx });
        // Each pad: a copper base, the hot core (drawn apart), and a slotted steel cover.
        for (const z of [-0.14, -0.1, -0.06]) {
          g.add('p', rbox(0.078, 0.003, 0.03, 0.001, 1), K.copper, [0, 0.0645, z]);
          for (let i = 0; i < 7; i++) g.add('p', rbox(0.076, 0.0026, 0.0021, 0.0006, 1), K.steel, [0, 0.0696, z - 0.0118 + i * 0.0039]);
          for (const x of [-0.0385, 0.0385]) g.add('p', rbox(0.003, 0.0045, 0.03, 0.0008, 1), K.steel, [x, 0.0685, z]);
        }
      }),
    );
    for (const z of [-0.14, -0.1, -0.06]) this.root.add(this.shop.single(() => rbox(0.074, 0.005, 0.026, 0.0015, 1), this.heatMat, [0, 0.0672, z]));
    // The vent: a bank of thin machined fins on a common pin line, each with its crank; they open in a ripple.
    const blade: P2[] = [
      [-0.0017, 0.0],
      [0.0017, 0.0],
      [0.0013, 0.022],
      [0.0006, 0.0262],
      [-0.0006, 0.0262],
      [-0.0013, 0.022],
    ];
    for (let i = 0; i < 7; i++) {
      const z = -0.153 + i * 0.019;
      const fin = this.P((g) => {
        g.add('p', side(blade, 0.086, 0.0005), K.gun);
        g.add('p', rbox(0.084, 0.0016, 0.0042, 0.0006, 1), K.steel, [0, 0.0262, 0]);
        g.add('p', xcyl(0.0016, 0.095, 10), K.steel);
        g.add('p', rbox(0.0026, 0.01, 0.0036, 0.0007, 1), K.black, [-0.0455, 0.004, 0.0015]);
      });
      fin.position.set(0, 0.07, z);
      this.fins.push(fin);
      this.root.add(fin);
    }
  }

  /** The coolant cell in its clamped port. With `port` false, only the cell (the spent one). */
  private buildCell(heat: THREE.MeshStandardMaterial, port = true): THREE.Group {
    const K = this.shop.K;
    if (port) {
      this.root.add(
        this.P((g) => {
          g.add('p', rbox(0.064, 0.012, 0.15, 0.003, 1), K.black, [-0.03, 0.062, 0.05]);
          for (const z of [-0.022, 0.122]) g.add('p', rbox(0.05, 0.008, 0.01, 0.002, 1), K.gun, [-0.03, 0.071, z]);
          g.add('p', zcyl(0.004, 0.05, 10), K.dark, [-0.03, 0.064, 0.15]);
        }),
      );
      for (const [z, s] of [
        [-0.022, -1],
        [0.122, 1],
      ] as const) {
        // A sprung clamp: two arms on a pin, a hook bar across their tips, a pad where it bears on the cell.
        const latch = this.P((g) => {
          g.add('p', xcyl(0.0028, 0.04, 12), K.steel);
          const arm = [[0, 0], [s * -0.0035, 0], [s * -0.005, 0.025], [s * 0.004, 0.029], [s * 0.004, 0.024], [s * 0.0005, 0.022]].map(([f, y]) => [f, y] as P2);
          for (const x of [-0.013, 0.013]) g.add('p', side(arm, 0.0055, 0.0007), K.steel, [x, 0, 0]);
          g.add('p', rbox(0.032, 0.0035, 0.005, 0.001, 1), K.black, [0, 0.026, s * 0.0005]);
          g.add('p', rbox(0.02, 0.006, 0.0025, 0.0008, 1), K.rubber, [0, 0.019, s * 0.0028]);
        });
        latch.position.set(-0.03, 0.074, z);
        this.latches.push(latch);
        this.root.add(latch);
      }
    }
    const cell = new THREE.Group();
    cell.add(
      this.P((g) => {
        g.add('p', rbox(0.044, 0.037, 0.11, 0.009, 2), K.plate);
        for (const z of [-0.06, 0.06]) g.add('p', rbox(0.047, 0.04, 0.011, 0.005, 2), K.steel, [0, 0, z]);
        for (const z of [-0.035, -0.012, 0.012, 0.035]) g.add('p', rbox(0.0465, 0.0045, 0.006, 0.0015, 1), K.gun, [0, -0.012, z]);
        // The window on top, framed.
        g.add('p', plan(rrect(0.026, 0.094, 0.004), 0.003, 0.0006, [rrect(0.018, 0.084, 0.003)]), K.gun, [0, 0.0195, 0]);
        // A short grab handle at the back of the player's side, the label ahead of it.
        g.add('p', rbox(0.005, 0.009, 0.032, 0.002, 1), K.steel, [-0.0248, 0.0, 0.03]);
        for (const z of [0.017, 0.043]) g.add('p', rbox(0.004, 0.006, 0.004, 0.001, 1), K.black, [-0.0228, 0.0, z]);
        g.add('p', zcyl(0.005, 0.008, 12), K.steel, [0, 0.006, 0.069]);
        g.decal('p', GM.coolant, 0.05, 0.0125, [-0.0223, 0.0, -0.022], { rot: DECAL.nx });
        g.decal('p', this.side ? GM.hazardRed : GM.hazard, 0.03, 0.01, [0.0223, 0.006, 0.03], { rot: DECAL.px });
      }),
    );
    cell.add(this.shop.single(() => rbox(0.018, 0.003, 0.084, 0.001, 1), heat, [0, 0.0188, 0]));
    return cell;
  }

  /** The hand under the housing and the forearm behind it, as the suit has them. */
  private buildHand(): void {
    const K = this.shop.K;
    const fore: V3 = [0.17, 0.12, 0];
    if (this.side === 0) {
      this.hand.add(
        this.P((g) => {
          // The hardsuit's glove: a fist, knuckles forward, palm toward the player, the fingers curled round a grip inside.
          g.add('p', rbox(0.036, 0.072, 0.086, 0.014, 3), K.glove, [0.016, -0.08, -0.142]);
          g.add('p', rbox(0.026, 0.076, 0.032, 0.009, 2), K.plate2, [0.024, -0.08, -0.19]);
          for (const [i, y] of [-0.054, -0.072, -0.0895, -0.1055].entries()) {
            const k = i === 3 ? 0.86 : 1;
            g.add('p', rbox(0.036, 0.0172 * k, 0.021, 0.0075, 2), K.finger, [-0.001, y, -0.193]);
            g.add('p', rbox(0.023, 0.0168 * k, 0.034 * k, 0.0075, 2), K.finger, [-0.017, y, -0.166]);
            g.add('p', rbox(0.019, 0.0158 * k, 0.018, 0.007, 2), K.finger, [-0.008, y, -0.142]);
            g.add('p', rbox(0.03, 0.0135 * k, 0.004, 0.0018, 1), K.plate2, [0.002, y, -0.2043]);
          }
          g.add('p', rbox(0.021, 0.019, 0.052, 0.0085, 2), K.finger, [-0.031, -0.059, -0.158], { rot: [-0.38, 0.1, 0] });
          g.add('p', rbox(0.018, 0.017, 0.022, 0.0075, 2), K.finger, [-0.03, -0.075, -0.188], { rot: [-0.6, 0.1, 0] });
          g.add('p', rbox(0.012, 0.03, 0.04, 0.005, 1), K.rubber, [-0.032, -0.07, -0.16], { rot: [-0.38, 0.1, 0] });
          // The cuff and its strap.
          g.add('p', rbox(0.074, 0.074, 0.034, 0.014, 2), K.glove, [0.002, -0.078, -0.105]);
          g.add('p', rbox(0.078, 0.078, 0.009, 0.004, 1), K.rubber, [0.002, -0.078, -0.098]);
          g.add('p', rbox(0.012, 0.016, 0.012, 0.002, 1), K.steel, [-0.039, -0.07, -0.098]);
          // The undersuit sleeve, the shell bracer on it, and the suit's light along it.
          g.add('p', limb([[0, 0.04, 0.041], [0.2, 0.047, 0.048], [0.45, 0.052, 0.053], [0.62, 0.05, 0.051]], { sides: 20 }).rotateX(HALF_PI), K.sleeve, [0.03, -0.08, -0.08], { rot: fore });
          g.add('p', rbox(0.084, 0.02, 0.3, 0.008, 2), K.plate, [0.076, -0.086, 0.3], { rot: fore });
          g.add('p', rbox(0.05, 0.008, 0.24, 0.003, 1), K.plate2, [0.076, -0.0745, 0.3], { rot: fore });
          g.glow('p', rbox(0.004, 0.003, 0.16, 0.001, 1), K.light, [0.076, -0.07, 0.3], { rot: fore });
          for (const z of [0.1, 0.3]) g.add('p', rbox(0.104, 0.104, 0.016, 0.006, 2), K.rubber, [0.032 + z * 0.12, -0.08 - z * 0.17, -0.08 + z], { rot: fore });
        }),
      );
    } else {
      this.hand.add(
        this.P((g) => {
          // The frame's hand: a plated palm and bare steel fingers on joints.
          g.add('p', rbox(0.08, 0.05, 0.08, 0.01, 2), K.plate, [-0.005, -0.07, -0.13]);
          g.add('p', rbox(0.06, 0.012, 0.05, 0.004, 1), K.black, [-0.005, -0.098, -0.14]);
          for (const x of [-0.034, -0.012, 0.011, 0.033]) {
            g.add('p', sphere(0.0085, 12, 8), K.finger, [x, -0.088, -0.168]);
            g.add('p', rbox(0.012, 0.032, 0.013, 0.003, 1), K.glove, [x, -0.1, -0.18], { rot: [0.55, 0, 0] });
            g.add('p', sphere(0.0072, 10, 8), K.finger, [x, -0.113, -0.192]);
            g.add('p', rbox(0.011, 0.024, 0.011, 0.003, 1), K.glove, [x, -0.118, -0.204], { rot: [1.25, 0, 0] });
            g.add('p', rbox(0.01, 0.008, 0.01, 0.002, 1), K.black, [x, -0.117, -0.217], { rot: [1.25, 0, 0] });
          }
          g.add('p', sphere(0.009, 12, 8), K.finger, [-0.046, -0.07, -0.15]);
          g.add('p', rbox(0.012, 0.012, 0.04, 0.003, 1), K.glove, [-0.05, -0.08, -0.172], { rot: [-0.4, 0.2, 0] });
          // The frame forearm: crimson fibre over a bare piston, black ceramic plates, the frame's light.
          g.add('p', limb([[0, 0.034, 0.036], [0.25, 0.04, 0.042], [0.62, 0.042, 0.044]], { sides: 16 }).rotateX(HALF_PI), K.sleeve, [0.035, -0.085, -0.08], { rot: fore });
          g.add('p', zcyl(0.011, 0.3, 14), K.steel, [-0.02, -0.12, 0.34], { rot: fore });
          g.add('p', zcyl(0.018, 0.12, 16), K.frame, [-0.022, -0.105, 0.24], { rot: fore });
          for (const z of [0.12, 0.42]) g.add('p', rbox(0.1, 0.03, 0.03, 0.006, 1), K.plate2, [0.04 + z * 0.12, -0.04 - z * 0.17, -0.08 + z], { rot: fore });
          g.glow('p', rbox(0.003, 0.003, 0.14, 0.001, 1), K.light, [0.085, -0.075, 0.28], { rot: fore });
        }),
      );
    }
  }

  /** The free hand: the arm's own hand and forearm mirrored, held by the middle of its grip so it can take the cell's handle. */
  private buildOffHand(): void {
    const [grip, turn] = OFF_GRIP[this.side];
    const mirror = this.hand.clone();
    mirror.scale.x = -1;
    mirror.position.set(grip[0], -grip[1], -grip[2]);
    const holder = new THREE.Group();
    holder.rotation.set(...turn);
    holder.add(mirror);
    this.offHand.add(holder);
    this.offHand.visible = false;
  }

  /** Every part out (the spent cell, the flash, a case of each kind), for the card to make their shaders. Returns the way back. */
  showAll(): () => void {
    const spentWas = this.spent.obj.visible;
    this.spent.obj.visible = true;
    const flash = this.flash.showAll();
    const cases = this.casings.showAll();
    return () => {
      this.spent.obj.visible = spentWas;
      flash();
      cases();
    };
  }
}
