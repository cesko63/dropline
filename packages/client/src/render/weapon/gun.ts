import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WEAPONS } from '@dropline/shared';
import { cyl, rbox } from '../pilot/vanguard/forge';
import type { CaseKind, FlashStyle } from './casings';
import { GM } from './marks';
import {
  DECAL,
  FACE,
  HALF_PI,
  Shop,
  band,
  circle,
  fluteZ,
  front,
  heatMaterial,
  knurl,
  ngon,
  plan,
  prismFace,
  rrect,
  screw,
  setHeat,
  shellZ,
  side,
  stadium,
  xcyl,
  zcyl,
  zlathe,
  type GF,
  type P2,
  type V3,
} from './parts';

/**
 * The weapon on a pilot's right forearm: one barrel that the housing's ammo
 * printer reshapes for each weapon. The same model is drawn in first person
 * (close-up detail) and on every pilot in third person (the middle detail),
 * so what a player holds and what everyone else sees match.
 *
 * Changing weapons runs in three steps over the new weapon's equip time: the
 * barrel in use draws in and its side parts fold away (COLLAPSE); the
 * breech's iris shuts, the charging handle racks back and the ring round the
 * bore glows while the printer makes the next barrel (PRINT); the iris opens
 * and the new barrel runs out piece by piece, overshooting a little before it
 * slams home, collars twisting to lock and sights flipping up last (DEPLOY).
 *
 * Every barrel prints with its own chamber and ejection port: a sprung dust
 * cover, a bolt you see cycle, and a case thrown out to the right at its
 * moment in the cycle (`onEject`).
 * - Scattergun: a heavy jacketed barrel with heat bands, a slotted heat
 *   shield, a crenellated muzzle and four hinged spreader prongs, a magazine
 *   tube and a ribbed pump that racks after each shot and throws the shell.
 * - Carbine: an eight-sided handguard milled with slots, a fluted barrel, an
 *   open baffle brake, a top rail with flip-up iron sights, and a feed box
 *   with a window onto the next rounds; brass streams with each round.
 * - Longshot: three fluted telescoping sections with knurled locking collars,
 *   truss-cut stabiliser rails, a turned scope with turrets and flip-up lens
 *   caps, a baffled brake with fins, and a bolt that lifts and racks.
 *
 * Built along -Z from the front of the housing, +Y on top, -X the side that
 * faces the player in first person. The caller places and scales `root`.
 */

/** Shares of a weapon change: the old barrel draws in, the printer makes the new one, it runs out. */
const COLLAPSE = 0.3;
const PRINT = 0.25;
/** Length of the breech every barrel prints from. */
const COLLAR = 0.04;

interface Pose {
  p: V3;
  r: V3;
  s: V3;
}
/** A piece that moves from where it is stowed to where it is deployed over its own share of the deploy. */
interface Part {
  obj: THREE.Object3D;
  from: Pose;
  to: Pose;
  t0: number;
  t1: number;
  /** Shown from the start of the deploy, not only once its own share begins (collars, caps, sights). */
  keep: boolean;
}

/** The action after a shot: when the case leaves the port, and when the cycle is over (seconds). */
interface Cycle {
  eject: number;
  end: number;
}

/** What a form's own motion reads each frame. */
interface Motion {
  /** 1 on a shot, falling to 0. */
  kick: number;
  /** Seconds since the last shot. */
  since: number;
}

class Form {
  readonly root = new THREE.Group();
  readonly parts: Part[] = [];
  progress = 0;
  animate: (m: Motion) => void = () => {};
  /** The port: where a case leaves (its +Y outward, -Z along the bore), its dust cover and the bolt seen through it. */
  readonly port = new THREE.Object3D();
  cover: THREE.Object3D | null = null;
  bolt: THREE.Object3D | null = null;
  boltRest = 0;
  boltTravel = 0.008;
  constructor(
    readonly id: string,
    /** Muzzle distance along -Z with the barrel all the way out. */
    readonly reach: number,
    /** Kick per shot in first person: backwards (metres) and muzzle climb (radians). */
    readonly kickBack: number,
    readonly kickUp: number,
    readonly casing: CaseKind,
    readonly cycle: Cycle,
    readonly flash: FlashStyle,
  ) {
    this.root.visible = false;
  }
}

/** Runs past the end and settles back, so a part slams into place. */
const backOut = (u: number): number => {
  const c = 1.9;
  const v = u - 1;
  return 1 + (c + 1) * v * v * v + c * v * v;
};
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);
const ss = (a: number, b: number, t: number): number => smooth(clamp01((t - a) / (b - a)));
/** Up between a and b, down between c and d. */
const bump = (t: number, a: number, b: number, c: number, d: number): number => ss(a, b, t) * (1 - ss(c, d, t));

/** A spent case leaving a port. */
export interface Ejection {
  kind: CaseKind;
  /** Just outside the port: its +Y outward, its -Z along the bore. */
  port: THREE.Object3D;
}

export class ArmGun {
  readonly root = new THREE.Group();
  /** Where shots leave the barrel in use (at the breech while there is none). */
  readonly muzzle = new THREE.Object3D();
  /** 0..1 while the printer makes a barrel: the arm's own printer parts can follow it. */
  printing = 0;
  /** True for the one update in which a barrel locked. */
  justLocked = false;
  kickBack = 0;
  kickUp = 0;
  /** The action threw a case. */
  onEject: ((e: Ejection) => void) | null = null;

  private readonly shop: Shop;
  private readonly forms = new Map<string, Form>();
  private shown: Form | null = null;
  /** The weapon the gun is changing to; null before the first update. */
  private target: string | null = null;
  private phase: 'idle' | 'collapse' | 'print' | 'deploy' = 'idle';
  /** Seconds the whole change takes: the equip time of the weapon it changes to. */
  private span = 0.4;
  private printT = 0;
  private kick = 0;
  private since = 99;
  private ejected = true;

  /** The breech's iris leaves, and how open it is (1 open). */
  private readonly iris: THREE.Object3D[] = [];
  private irisOpen = 1;
  /** The charging handle: it racks back while a barrel prints, and with the action. */
  private readonly bolt: THREE.Object3D;
  /** The selector's pointer: it swings to the form being printed. */
  private readonly dial: THREE.Object3D;
  private dialAngle = 0;
  /** The ring round the bore: it glows while the printer lays the next barrel. */
  private readonly printMat: THREE.MeshStandardMaterial;
  private printGlow = 0;
  private cover = 0;
  private coverV = 0;

  constructor(
    readonly side: 0 | 1,
    /** Detail level: 0 in first person, 1 on pilots in third person. */
    readonly level: number,
    /** Pieces cast shadows. */
    shadows = true,
    /** Drawn in the first-person scene. */
    near = false,
  ) {
    this.shop = new Shop('gun', side, level, shadows, near);
    this.printMat = heatMaterial('#2a2622', 0.8);
    const { lever, dial } = this.buildBreech();
    this.bolt = lever;
    this.dial = dial;
    this.forms.set('scattergun', this.scattergun());
    this.forms.set('carbine', this.carbine());
    this.forms.set('longshot', this.longshot());
    for (const f of this.forms.values()) this.root.add(f.root);
    this.muzzle.position.z = -COLLAR;
    this.root.add(this.muzzle);
  }

  /** Triangles and draws of the whole gun (every form). */
  get stats(): { tris: number; calls: number } {
    return this.shop.stats;
  }

  /** The weapon shown while no change is under way ('none' with the barrel drawn in); null mid-change. */
  get steady(): string | null {
    return this.phase === 'idle' ? this.target : null;
  }

  /** The form all the way out now, or null while there is none. */
  get form(): { id: string; flash: FlashStyle; casing: CaseKind } | null {
    return this.shown && this.shown.progress >= 1 ? this.shown : null;
  }

  /** A shot: the form's own reaction (prongs snap open, the brake jumps, the bolt cycles) and, in a moment, the case. */
  fire(): void {
    this.kick = 1;
    this.since = 0;
    this.ejected = false;
  }

  /**
   * `id` is the weapon in use; anything without a barrel (the shoulder pod)
   * draws the barrel in and shuts the breech. The first call shows the weapon
   * without a change.
   */
  update(dt: number, id: string): void {
    const want = this.forms.get(id) ?? null;
    this.justLocked = false;
    if (this.target === null) {
      this.target = id;
      this.snap(want);
    } else if (id !== this.target) {
      this.target = id;
      this.span = Math.max(0.25, WEAPONS[id]?.equipTime ?? 0.4);
      if (this.shown && this.shown === want) this.phase = 'deploy';
      else if (this.shown) this.phase = 'collapse';
      else this.phase = want ? 'print' : 'idle';
      this.printT = 0;
    }

    if (this.phase === 'collapse' && this.shown) {
      this.shown.progress -= dt / (COLLAPSE * this.span);
      if (this.shown.progress <= 0) {
        this.shown.progress = 0;
        this.pose(this.shown);
        this.shown.root.visible = false;
        this.shown = null;
        this.phase = want ? 'print' : 'idle';
        this.printT = 0;
      }
    } else if (this.phase === 'print') {
      this.printT += dt / (PRINT * this.span);
      if (this.printT >= 1) {
        this.shown = want;
        if (want) want.root.visible = true;
        this.phase = want ? 'deploy' : 'idle';
      }
    } else if (this.phase === 'deploy' && this.shown) {
      this.shown.progress += dt / ((1 - COLLAPSE - PRINT) * this.span);
      if (this.shown.progress >= 1) {
        this.shown.progress = 1;
        this.phase = 'idle';
        this.justLocked = true;
      }
    }
    const p = clamp01(this.printT);
    this.printing = this.phase === 'print' ? Math.sin(Math.PI * p) : 0;

    // The iris shuts as the last of a barrel draws in, stays shut while the
    // printer works, and opens again just before the next one runs out.
    let open = this.shown ? 1 : 0;
    if (this.phase === 'collapse' && this.shown) open = clamp01(this.shown.progress / 0.25);
    else if (this.phase === 'print') open = p < 0.6 ? 0 : (p - 0.6) / 0.4;
    this.irisOpen = open;
    this.poseIris();

    const f = this.shown;
    if (f) {
      this.pose(f);
      if (f.progress >= 1) {
        this.kickBack = f.kickBack;
        this.kickUp = f.kickUp;
      }
    }
    this.muzzle.position.z = -(f ? mix(COLLAR, f.reach, clamp01(f.progress)) : COLLAR);

    // The action: the case leaves at its moment in the cycle.
    this.since += dt;
    if (!this.ejected && this.since >= (f?.cycle.eject ?? 0)) {
      this.ejected = true;
      if (f && f.progress >= 1) this.onEject?.({ kind: f.casing, port: f.port });
    }
    this.kick = Math.max(0, this.kick - dt * 9);

    // The charging handle racks back while a barrel prints; the longshot's is a bolt that lifts and racks after every shot.
    const racked = this.phase === 'print' ? Math.sin(Math.PI * p) : 0;
    let bz = 0.032 * racked;
    let lift = 0;
    if (f?.id === 'longshot') {
      bz += 0.03 * bump(this.since, 0.1, 0.17, 0.24, 0.31);
      lift = -0.95 * bump(this.since, 0.03, 0.09, 0.3, 0.37);
    } else if (f?.id === 'carbine') bz += 0.02 * this.kick;
    else bz += 0.004 * this.kick;
    this.bolt.position.z = -0.012 + bz;
    this.bolt.rotation.z = lift;

    // The port's dust cover springs open on a shot and closes once the gun is quiet.
    const goal = this.since < 0.5 ? 1 : 0;
    const step = Math.min(dt, 1 / 30);
    this.coverV += ((goal - this.cover) * (goal ? 1400 : 260) - this.coverV * (goal ? 30 : 22)) * step;
    this.cover = Math.max(-0.05, Math.min(1.1, this.cover + this.coverV * step));
    if (f?.cover) f.cover.rotation.z = -2.3 * this.cover;
    if (f?.bolt) f.bolt.position.z = f.boltRest + f.boltTravel * bump(this.since, 0, f.cycle.eject * 0.85 + 0.003, f.cycle.eject + 0.004, f.cycle.end);

    // The selector swings to the form being printed.
    const dialGoal = { scattergun: -0.75, carbine: 0, longshot: 0.75 }[this.target ?? ''] ?? 0;
    this.dialAngle += (dialGoal - this.dialAngle) * (1 - Math.exp(-14 * dt));
    this.dial.rotation.x = this.dialAngle;

    // The ring round the bore glows while the printer lays the barrel, and cools after.
    this.printGlow = Math.max(this.printing, this.printGlow - dt * 1.4);
    setHeat(this.printMat, this.printGlow * 0.92, 1.4);

    if (f) f.animate({ kick: this.kick, since: this.since });
  }

  dispose(): void {
    // The shapes are shared by every gun of the side; only this gun's own glow goes.
    this.printMat.dispose();
  }

  // --- Changing --------------------------------------------------------------

  private snap(want: Form | null): void {
    for (const f of this.forms.values()) {
      f.progress = f === want ? 1 : 0;
      f.root.visible = f === want;
      this.pose(f);
    }
    this.shown = want;
    this.phase = 'idle';
    this.irisOpen = want ? 1 : 0;
    this.poseIris();
    if (want) {
      this.kickBack = want.kickBack;
      this.kickUp = want.kickUp;
    }
  }

  private pose(f: Form): void {
    for (const part of f.parts) {
      const u = clamp01((f.progress - part.t0) / (part.t1 - part.t0));
      const e = backOut(u);
      const o = part.obj;
      const { from: a, to: b } = part;
      o.position.set(mix(a.p[0], b.p[0], e), mix(a.p[1], b.p[1], e), mix(a.p[2], b.p[2], e));
      o.rotation.set(mix(a.r[0], b.r[0], e), mix(a.r[1], b.r[1], e), mix(a.r[2], b.r[2], e));
      o.scale.set(Math.max(0.001, mix(a.s[0], b.s[0], e)), Math.max(0.001, mix(a.s[1], b.s[1], e)), Math.max(0.001, mix(a.s[2], b.s[2], e)));
      o.visible = part.keep ? f.progress > 0.001 : u > 0.001;
    }
  }

  /** Iris leaves slide in and turn to close over the bore, like a camera's. */
  private poseIris(): void {
    const e = smooth(this.irisOpen);
    for (const blade of this.iris) {
      const leaf = blade.children[0];
      leaf.position.y = mix(0.0115, 0.0305, e);
      leaf.rotation.z = mix(0.75, 0, e);
    }
  }

  // --- Building ---------------------------------------------------------------

  private P(build: (f: GF) => void): THREE.Group {
    return this.shop.piece(build);
  }

  private part(form: Form, parent: THREE.Object3D, obj: THREE.Object3D, to: Partial<Pose>, from: Partial<Pose>, t0: number, t1: number, keep = false): THREE.Object3D {
    const full = (q: Partial<Pose>, base?: Pose): Pose => ({
      p: q.p ?? base?.p ?? [obj.position.x, obj.position.y, obj.position.z],
      r: q.r ?? base?.r ?? [0, 0, 0],
      s: q.s ?? base?.s ?? [1, 1, 1],
    });
    const end = full(to);
    form.parts.push({ obj, to: end, from: full(from, end), t0, t1, keep });
    parent.add(obj);
    return obj;
  }

  /**
   * An ejection port cut into a barrel's jacket at angle `a` from the top
   * (toward +X, the outer side, away from the player): a bolt seen through
   * it, a dust cover hinged on its lower edge, and where the case leaves. The
   * port is `w` wide and `len` long, its outer face at `r`.
   */
  private port(form: Form, parent: THREE.Object3D, z: number, a: number, r: number, w: number, len: number): void {
    const K = this.shop.K;
    const frame = new THREE.Group();
    frame.position.z = z;
    frame.rotation.z = -a;
    parent.add(frame);
    // The bolt: bare steel with an extractor claw, at the back of the port.
    const bolt = this.P((g) => {
      g.add('p', rbox(w * 0.78, 0.006, len * 0.42, 0.0012, 1), K.steel, [0, 0, 0]);
      g.add('p', rbox(w * 0.3, 0.0025, 0.004, 0.0006, 1), K.black, [w * 0.18, 0.0032, -len * 0.21]);
    });
    form.boltRest = len * 0.28;
    form.boltTravel = len * 0.22;
    bolt.position.set(0, r - 0.0062, form.boltRest);
    frame.add(bolt);
    form.bolt = bolt;
    // The dust cover, hinged on the port's lower edge.
    const hinge = new THREE.Group();
    hinge.position.set(w / 2 + 0.0012, r + 0.0006, 0);
    hinge.add(
      this.P((g) => {
        g.add('p', rbox(w + 0.003, 0.0014, len + 0.002, 0.0006, 1), K.gun, [-(w / 2 + 0.0015), 0.0008, 0]);
        g.add('p', zcyl(0.0011, len + 0.004, 8), K.steel);
        g.add('p', rbox(0.003, 0.0012, 0.008, 0.0005, 1), K.steel, [-w - 0.002, 0.0012, 0]);
      }),
    );
    frame.add(hinge);
    form.cover = hinge;
    form.port.position.set(-w * 0.1, r + 0.006, 0);
    frame.add(form.port);
  }

  /** The breech every barrel prints from. Returns the charging handle and the selector's pointer. */
  private buildBreech(): { lever: THREE.Object3D; dial: THREE.Object3D } {
    const K = this.shop.K;
    const oct = ngon(0.042, 8);
    this.root.add(
      this.P((g) => {
        // Three machined sections and a steel locking band.
        g.add('p', front(oct, 0.0155, 0.0012), K.gun, [0, 0, -0.0078]);
        g.add('p', front(ngon(0.0438, 8), 0.0075, 0.0008, [ngon(0.0395, 8)]), K.steel, [0, 0, -0.0198]);
        g.add('p', front(ngon(0.0408, 8), 0.0085, 0.0008), K.black, [0, 0, -0.0198]);
        g.add('p', front(oct, 0.0155, 0.0012), K.gun, [0, 0, -0.0322]);
        // The iris bezel and the dark bore behind the leaves.
        g.add(
          'p',
          zlathe(
            [
              [0.0292, 0],
              [0.0348, 0],
              [0.0354, 0.0016],
              [0.0336, 0.0044],
              [0.031, 0.0044],
              [0.0292, 0.003],
            ],
            32,
          ),
          K.steel,
          [0, 0, -0.04],
        );
        g.add('p', front(circle(0.0298, 28), 0.0012, 0.0002), K.dark, [0, 0, -0.0398]);
        for (let k = 0; k < 4; k++) {
          const a = Math.PI / 4 + (k * Math.PI) / 2;
          screw(g, K, [Math.sin(a) * 0.0371, Math.cos(a) * 0.0371, -0.04], FACE.fwd, 0.0016);
        }
        // Screws round the locking band.
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          screw(g, K, [Math.sin(a) * 0.0404, Math.cos(a) * 0.0404, -0.0198], [0, 0, -a], 0.0015);
        }
        // The mount down to the hinge plate: a machined block with the printer's feed inlet.
        g.add('p', rbox(0.066, 0.044, 0.034, 0.005, 2), K.gun, [0, -0.031, -0.018]);
        g.add('p', rbox(0.07, 0.008, 0.03, 0.002, 1), K.black, [0, -0.047, -0.018]);
        g.add('p', rbox(0.022, 0.01, 0.024, 0.003, 1), K.dark, [-0.026, -0.054, -0.016]);
        for (const z of [-0.006, -0.03]) for (const x of [-0.033, 0.033]) screw(g, K, [x, -0.016, z], x < 0 ? FACE.nx : FACE.px, 0.0019);
        // The charging handle's track on the player's side.
        g.add('p', rbox(0.003, 0.0085, 0.042, 0.001, 1), K.dark, [-0.0392, 0.004, -0.02]);
        // The selector dial on the mount: a steel face with the three positions engraved above it.
        g.add('p', xcyl(0.0095, 0.002, 24), K.steel, [-0.0338, -0.034, -0.018]);
        g.add('p', xcyl(0.0068, 0.0012, 20), K.black, [-0.0348, -0.034, -0.018]);
        g.decal('p', GM.selector, 0.031, 0.0078, [-0.0337, -0.0196, -0.018], { rot: DECAL.nx });
        g.decal('p', this.side ? GM.zserial : GM.serial, 0.044, 0.011, [0.0333, -0.032, -0.018], { rot: DECAL.px });
        g.decal('p', GM.warn, 0.01, 0.01, [0, 0.0392, -0.032], { rot: DECAL.up });
      }),
    );
    this.root.add(this.shop.single(() => band(0.0281, 0.0302, 0.0012, 32), this.printMat, [0, 0, -0.0412]));

    for (let i = 0; i < 6; i++) {
      const around = new THREE.Group();
      around.rotation.z = (i * Math.PI) / 3;
      around.position.z = -0.0425;
      const leaf: P2[] = [
        [-0.0115, -0.0062],
        [0.0115, -0.0062],
        [0.0162, 0.0055],
        [0.0, 0.0072],
        [-0.0162, 0.0055],
      ];
      around.add(this.P((g) => g.add('p', front(leaf, 0.0022, 0.0004), i % 2 ? K.steel : K.black)));
      this.iris.push(around);
      this.root.add(around);
    }

    const lever = this.P((g) => {
      g.add('p', rbox(0.006, 0.0095, 0.024, 0.0015, 1), K.steel, [0.004, 0, 0]);
      g.add('p', xcyl(0.0028, 0.012, 10), K.steel, [-0.005, 0, 0.004]);
      g.add('p', xcyl(0.006, 0.009, 16), K.rubber, [-0.0135, 0, 0.004]);
      g.add('p', xcyl(0.0045, 0.0016, 14), K.steel, [-0.0184, 0, 0.004]);
    });
    lever.position.set(-0.043, 0.004, -0.012);
    this.root.add(lever);

    const dial = this.P((g) => {
      g.add('p', rbox(0.0016, 0.0075, 0.0022, 0.0004, 1), K.accent, [0, 0.0035, 0]);
      g.add('p', xcyl(0.0024, 0.0016, 10), K.steel);
    });
    dial.position.set(-0.0356, -0.034, -0.018);
    this.root.add(dial);
    return { lever, dial };
  }

  // --- Scattergun --------------------------------------------------------------

  private scattergun(): Form {
    const K = this.shop.K;
    const f = new Form('scattergun', 0.165, 0.085, 0.16, 'shell', { eject: 0.12, end: 0.27 }, {
      len: 0.2,
      width: 0.17,
      light: 1.5,
      jets: [-1, 1].flatMap((sx) => [-1, 1].map((sy) => ({ at: [sx * 0.03, sy * 0.03, 0] as V3, dir: [sx * 0.55, sy * 0.55, -0.62] as V3, len: 0.085, width: 0.055 }))),
    });
    // The port sits high on the right, below the heat shield's edge.
    const PA = 1.0;
    const PH = 0.0125 / 0.0362;
    const body = this.P((g) => {
      // A heavy barrel: solid where it is whole, cut back to the chamber under the port.
      g.add(
        'p',
        zlathe(
          [
            [0.0001, -0.045],
            [0.0362, -0.045],
            [0.0362, -0.038],
            [0.0298, -0.038],
            [0.0298, 0.009],
            [0.0362, 0.009],
            [0.0362, 0.044],
            [0.0345, 0.045],
            [0.0001, 0.045],
          ],
          32,
        ),
        K.black,
      );
      // The jacket over the chamber, open at the port.
      g.add('p', shellZ(0.0362, -0.009, 0.038, PA + PH, PA - PH + Math.PI * 2, 0.0064), K.black);
      // Heat bands.
      g.add('p', band(0.0355, 0.0392, 0.006, 32), K.steel, [0, 0, 0.041]);
      for (const z of [-0.017, -0.036]) g.add('p', band(0.0355, 0.0394, 0.0075, 32), K.steel, [0, 0, z]);
      for (const z of [-0.017, -0.036]) screw(g, K, [0, -0.0396, z], FACE.down, 0.002);
      g.decal('p', GM.brawler, 0.044, 0.011, [-0.0364, 0.0, 0.016], { rot: DECAL.nx });
    });
    this.part(f, f.root, body, { p: [0, 0, -0.085] }, { p: [0, 0, -0.025], s: [0.7, 0.7, 0.2] }, 0, 0.45);
    this.port(f, body, 0.0145, PA, 0.0362, 0.025, 0.046);

    const mouth = this.P((g) => {
      g.add(
        'p',
        zlathe(
          [
            [0.0275, -0.012],
            [0.041, -0.012],
            [0.0432, -0.009],
            [0.0442, 0.005],
            [0.0422, 0.012],
            [0.0288, 0.012],
            [0.027, 0.0098],
          ],
          32,
        ),
        K.gun,
      );
      g.add(
        'p',
        zlathe(
          [
            [0.0271, 0.0099],
            [0.0271, -0.008],
            [0.0001, -0.008],
          ],
          28,
        ),
        K.dark,
      );
      g.add('p', band(0.027, 0.0292, 0.0016, 28), K.steel, [0, 0, -0.0112]);
      // Crenellations between the prongs, for breaching.
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        g.add('p', rbox(0.011, 0.0065, 0.009, 0.0015, 1), K.gun, [Math.sin(a) * 0.0375, Math.cos(a) * 0.0375, -0.0145], { rot: [0, 0, -a] });
        const b = a + Math.PI / 4;
        screw(g, K, [Math.sin(b) * 0.0438, Math.cos(b) * 0.0438, 0.0005], [0, 0, -b], 0.002);
      }
    });
    this.part(f, f.root, mouth, { p: [0, 0, -0.142] }, { p: [0, 0, -0.065], s: [0.6, 0.6, 0.5] }, 0.2, 0.6);

    const prongs: THREE.Object3D[] = [];
    const blade: P2[] = [
      [0.0, -0.0048],
      [0.058, -0.0042],
      [0.07, 0.0002],
      [0.0685, 0.0068],
      [0.052, 0.0046],
      [0.012, 0.0072],
      [0.0, 0.0066],
    ];
    for (let k = 0; k < 4; k++) {
      const around = new THREE.Group();
      around.rotation.z = Math.PI / 4 + (k * Math.PI) / 2;
      f.root.add(around);
      const pivot = this.P((g) => {
        g.add('p', xcyl(0.0058, 0.018, 14), K.steel);
        g.add('p', side(blade, 0.014, 0.0012, [stadium(0.024, 0.0042, 0.03, 0.0008)]), K.steel);
        g.add('p', rbox(0.016, 0.011, 0.012, 0.002, 1), K.black, [0, 0.0012, -0.064]);
        g.add('p', xcyl(0.0024, 0.0195, 8), K.black, [0, 0, 0]);
      });
      this.part(f, around, pivot, { p: [0, 0.03, -0.15], r: [0.26, 0, 0] }, { p: [0, 0.012, -0.07], r: [-0.5, 0, 0], s: [0.4, 0.4, 0.4] }, 0.45, 0.95);
      prongs.push(pivot);
    }

    // The heat shield: slotted strips over the top, on two risers.
    const shield = this.P((g) => {
      const R = 0.0445;
      const cy = -0.047;
      for (const s of [-1, 1]) g.add('p', shellZ(R, -0.05, 0.05, s < 0 ? -0.62 : 0.5, s < 0 ? -0.5 : 0.62, 0.0024, cy), K.plate);
      for (const z of [-0.047, 0.047]) g.add('p', shellZ(R, z - 0.003, z + 0.003, -0.5, 0.5, 0.0024, cy), K.plate);
      for (let i = 0; i < 5; i++) {
        const z = -0.034 + i * 0.017;
        g.add('p', shellZ(R, z - 0.0055, z + 0.0055, -0.5, 0.5, 0.0024, cy), K.plate);
      }
      for (const z of [-0.034, 0.034]) g.add('p', rbox(0.009, 0.0062, 0.008, 0.0015, 1), K.steel, [0, -0.0055, z]);
    });
    this.part(f, f.root, shield, { p: [0, 0.047, -0.088] }, { p: [0, 0.03, -0.03], s: [0.8, 0.5, 0.3] }, 0.3, 0.8);

    // The magazine tube with its steel cap, and the pump riding on it: ribbed polymer on steel action bars.
    const mag = this.P((g) => {
      g.add('p', zcyl(0.016, 0.11, 22), K.black);
      g.add(
        'p',
        zlathe(
          [
            [0.0158, 0],
            [0.0176, 0.001],
            [0.0176, 0.009],
            [0.015, 0.012],
            [0.0001, 0.0125],
          ],
          22,
        ),
        K.steel,
        [0, 0, -0.051],
      );
      g.add('p', band(0.0158, 0.0178, 0.005, 22), K.steel, [0, 0, -0.024]);
    });
    this.part(f, f.root, mag, { p: [0, -0.05, -0.095] }, { p: [0, -0.04, -0.03], s: [0.8, 0.8, 0.2] }, 0.2, 0.65);
    const pump = this.P((g) => {
      g.add('p', rbox(0.047, 0.029, 0.062, 0.006, 2), K.rubber);
      for (let i = 0; i < 6; i++) g.add('p', rbox(0.0515, 0.0335, 0.0052, 0.0022, 2), K.rubber, [0, 0, -0.0255 + i * 0.0102]);
      for (const x of [-0.0242, 0.0242]) g.add('p', rbox(0.003, 0.0055, 0.068, 0.0008, 1), K.steel, [x, 0.011, 0.033]);
    });
    this.part(f, f.root, pump, { p: [0, -0.05, -0.07] }, { p: [0, -0.04, -0.03], s: [0.8, 0.6, 0.4] }, 0.35, 0.85);

    f.animate = (m) => {
      for (const p of prongs) p.rotation.x += 0.35 * m.kick;
      // The pump racks back and forward again; the shell leaves at the back of the stroke.
      pump.position.z += 0.026 * bump(m.since, 0.05, 0.115, 0.15, 0.26);
    };
    return f;
  }

  // --- Carbine ------------------------------------------------------------------

  private carbine(): Form {
    const K = this.shop.K;
    const f = new Form('carbine', 0.315, 0.035, 0.05, 'rifle', { eject: 0.012, end: 0.06 }, {
      len: 0.07,
      width: 0.06,
      light: 1,
      jets: [
        ...[-1, 1].flatMap((sx) => [0.012, 0.025].map((z) => ({ at: [sx * 0.02, 0, z] as V3, dir: [sx, 0, -0.28] as V3, len: 0.075, width: 0.04 }))),
        { at: [0, 0.015, 0.02], dir: [0, 1, -0.2], len: 0.04, width: 0.025 },
      ],
    });
    const A = 0.0262;
    const SIDE = 2 * A * Math.tan(Math.PI / 8);
    const PA = Math.PI / 4;
    const shroud = this.P((g) => {
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const slotted = k <= 2 || k >= 6;
        const holes: P2[][] = [];
        // Face 1 is the upper face on the right: it carries the ejection port.
        if (k === 1) holes.push(rrect(0.0135, 0.034, 0.0018, 0, 0.044));
        if (slotted) for (const y of k === 1 ? [-0.046, -0.014] : [-0.046, -0.014, 0.018]) holes.push(stadium(0.024, 0.0074, 0, y, true));
        g.add('p', prismFace(A, a, SIDE + 0.0006, 0.15, 0.0024, holes), K.gun);
        const c = a + Math.PI / 8;
        const R = A / Math.cos(Math.PI / 8) - 0.0009;
        g.add('p', zcyl(0.0021, 0.15, 6), K.gun, [Math.sin(c) * R, Math.cos(c) * R, 0]);
      }
      // The chamber barrel inside, seen through the slots.
      g.add('p', fluteZ(0.0128, 0.15, 6, 0.16), K.black);
      g.add('p', band(0.0262, 0.0296, 0.01, 8), K.steel, [0, 0, 0.069], { rot: [0, 0, Math.PI / 8] });
      g.add('p', band(0.012, 0.0293, 0.006, 8), K.gun, [0, 0, -0.072], { rot: [0, 0, Math.PI / 8] });
      g.decal('p', GM.vk7, 0.028, 0.007, [-0.0264, 0, 0.049], { rot: DECAL.nx });
    });
    this.part(f, f.root, shroud, { p: [0, 0, -0.115] }, { p: [0, 0, -0.045], s: [0.8, 0.8, 0.15] }, 0, 0.45);
    this.port(f, shroud, 0.044, PA, A, 0.0135, 0.034);

    const inner = this.P((g) => {
      g.add('p', fluteZ(0.0135, 0.105, 6, 0.18), K.black);
      g.add('p', band(0.0068, 0.0128, 0.004, 18), K.steel, [0, 0, -0.051]);
    });
    this.part(f, f.root, inner, { p: [0, 0, -0.2175] }, { p: [0, 0, -0.125], s: [1, 1, 0.3] }, 0.2, 0.65);

    // An open brake: three baffles between a top and a bottom spine, so the blast leaves through the sides.
    const brake = this.P((g) => {
      const plate = rrect(0.04, 0.031, 0.007);
      for (const z of [0.019, 0.006, -0.007]) g.add('p', front(plate, 0.0062, 0.0008, [circle(0.0076, 18)]), K.black, [0, 0, z]);
      g.add('p', front(plate, 0.0085, 0.001, [circle(0.0086, 18), circle(0.0022, 8, -0.008, 0.0105), circle(0.0022, 8, 0.008, 0.0105)]), K.gun, [0, 0, -0.019]);
      g.add('p', band(0.0076, 0.0098, 0.0012, 18), K.steel, [0, 0, -0.0236]);
      for (const y of [-0.0136, 0.0136]) g.add('p', rbox(0.03, 0.0044, 0.048, 0.0014, 1), K.gun, [0, y, 0]);
      g.add('p', band(0.0076, 0.0148, 0.006, 18), K.steel, [0, 0, 0.0245]);
      screw(g, K, [0, 0.0158, 0.01], FACE.up, 0.0016);
    });
    this.part(f, f.root, brake, { p: [0, 0, -0.29] }, { p: [0, 0, -0.165], s: [0.5, 0.5, 0.5] }, 0.4, 0.8);

    // The top rail; its iron sights flip up as the barrel locks.
    const rail = this.P((g) => {
      g.add('p', rbox(0.016, 0.007, 0.17, 0.0015, 1), K.gun);
      for (let i = 0; i < 8; i++) g.add('p', rbox(0.02, 0.0045, 0.0085, 0.001, 1), K.gun, [0, 0.0055, 0.074 - i * 0.0211]);
      for (const z of [-0.06, 0.06]) g.add('p', rbox(0.008, 0.012, 0.012, 0.0018, 1), K.dark, [0, -0.0085, z]);
    });
    this.part(f, f.root, rail, { p: [0, 0.038, -0.105] }, { p: [0, 0.0, -0.025], s: [1, 0.3, 0.2] }, 0.3, 0.75);
    const fore = this.P((g) => {
      g.add('p', rbox(0.013, 0.003, 0.009, 0.0008, 1), K.gun, [0, 0.0015, 0]);
      for (const x of [-0.0048, 0.0048]) g.add('p', rbox(0.0022, 0.012, 0.005, 0.0006, 1), K.gun, [x, 0.0065, 0]);
      g.add('p', rbox(0.0026, 0.0118, 0.0026, 0.0005, 1), K.steel, [0, 0.0062, 0]);
    });
    fore.position.set(0, 0.0045, -0.07);
    this.part(f, rail, fore, { r: [0, 0, 0] }, { r: [1.5, 0, 0] }, 0.72, 0.92, true);
    const rear = this.P((g) => {
      g.add('p', rbox(0.014, 0.003, 0.009, 0.0008, 1), K.gun, [0, 0.0015, 0]);
      g.add('p', front(rrect(0.015, 0.0125, 0.003), 0.003, 0.0005, [circle(0.0022, 12, 0, 0.0015)]), K.gun, [0, 0.0085, 0]);
    });
    rear.position.set(0, 0.0045, 0.066);
    this.part(f, rail, rear, { r: [0, 0, 0] }, { r: [-1.5, 0, 0] }, 0.78, 0.98, true);

    // The feed box beside the barrel, on the side the player sees: a window onto the rounds it holds.
    const feed = this.P((g) => {
      g.add('p', rbox(0.018, 0.044, 0.062, 0.005, 2), K.plate, [0.005, 0, 0]);
      g.add('p', side(rrect(0.062, 0.044, 0.005), 0.0105, 0.001, [rrect(0.046, 0.026, 0.0035)]), K.plate, [-0.0093, 0, 0]);
      g.add('p', side(rrect(0.054, 0.034, 0.005), 0.0022, 0.0005, [rrect(0.046, 0.026, 0.0035)]), K.gun, [-0.0152, 0, 0]);
      g.add('p', rbox(0.002, 0.03, 0.05, 0.0005, 1), K.dark, [-0.0036, 0, 0]);
      for (const z of [-0.018, 0, 0.018]) g.add('p', rbox(0.022, 0.0016, 0.0032, 0.0006, 1), K.dark, [0, 0.0222, z]);
      g.add('p', rbox(0.01, 0.012, 0.014, 0.002, 1), K.steel, [-0.008, -0.026, 0.018]);
      for (const [y, z] of [[0.0148, -0.0248], [0.0148, 0.0248], [-0.0148, -0.0248], [-0.0148, 0.0248]] as const) screw(g, K, [-0.0163, y, z], FACE.nx, 0.0014);
      g.decal('p', GM.rifle, 0.022, 0.011, [0.0, 0.0221, 0.0], { rot: DECAL.up });
    });
    this.part(f, f.root, feed, { p: [-0.048, -0.012, -0.062] }, { p: [-0.02, -0.012, -0.03], s: [0.3, 0.6, 0.6] }, 0.25, 0.7);
    feed.add(this.shop.single(() => new THREE.PlaneGeometry(0.047, 0.027).rotateY(-HALF_PI), this.shop.M.glass, [-0.0153, 0, 0]));
    // The rounds: a column of printed cartridges, rising one round with each shot.
    const PITCH = 0.0108;
    const rounds = this.P((g) => {
      for (let i = 0; i < 4; i++) {
        const y = -0.016 + i * PITCH;
        g.add('p', zcyl(0.0052, 0.03, 14), K.rifle, [0, y, 0.006]);
        g.add('p', zcyl(0.0034, 0.012, 12, 0.0008), K.copper, [0, y, -0.015]);
      }
    });
    rounds.position.x = -0.0094;
    feed.add(rounds);

    f.animate = (m) => {
      brake.position.z += 0.006 * m.kick;
      rounds.position.y = -PITCH * (1 - ss(0.0, 0.045, m.since)) * (m.since < 0.08 ? 1 : 0);
    };
    return f;
  }

  // --- Longshot -----------------------------------------------------------------

  private longshot(): Form {
    const K = this.shop.K;
    const f = new Form('longshot', 0.6, 0.07, 0.11, 'magnum', { eject: 0.2, end: 0.34 }, {
      len: 0.11,
      width: 0.08,
      light: 1.6,
      jets: [-1, 1].flatMap((sx) => [0.002, -0.013].map((z) => ({ at: [sx * 0.026, 0, z] as V3, dir: [sx, 0.05, -0.12] as V3, len: 0.15, width: 0.07 }))),
    });
    const sections: [number, number, number, number][] = [
      // radius, deployed centre, stowed centre, start of its share
      [0.025, -0.14, -0.055, 0],
      [0.019, -0.315, -0.145, 0.12],
      [0.014, -0.485, -0.305, 0.25],
    ];
    const PA = Math.PI / 4;
    let tip: THREE.Object3D | null = null;
    sections.forEach(([r, to, from, t0], i) => {
      const seg = this.P((g) => {
        if (i === 0) {
          // The first section carries the chamber: whole in front, cut to the port behind.
          g.add('p', fluteZ(r, 0.118, 8, 0.12), K.gun, [0, 0, -0.041]);
          g.add('p', zcyl(r - 0.0058, 0.07, 24), K.black, [0, 0, 0.051]);
          const ph = 0.0095 / r;
          g.add('p', shellZ(r, 0.018, 0.085, PA + ph, PA - ph + Math.PI * 2, 0.0058), K.gun);
          g.decal('p', GM.lancet, 0.05, 0.0125, [-r - 0.0002, 0, -0.045], { rot: DECAL.nx });
        } else {
          g.add('p', i === 2 ? fluteZ(r, 0.2, 6, 0.1) : fluteZ(r, 0.2, 8, 0.12), i === 2 ? K.black : K.gun);
        }
        if (i === 1) g.decal('p', GM.ticks, 0.05, 0.0075, [0, r + 0.0003, -0.02], { rot: DECAL.up });
        g.add('p', band(r - 0.002, r + 0.0012, 0.004, 24), K.steel, [0, 0, 0.082]);
      });
      this.part(f, f.root, seg, { p: [0, 0, to] }, { p: [0, 0, from], s: [r < 0.02 ? 1 : 0.8, r < 0.02 ? 1 : 0.8, 0.25] }, t0, t0 + 0.4);
      if (i === 0) this.port(f, seg, 0.051, PA, r, 0.0172, 0.058);
      // The locking collar: knurled steel with three lugs; it twists a quarter-turn to lock as the section seats.
      const collar = this.P((g) => {
        g.add('p', knurl(r + 0.0045, 0.016, 30, 0.06), K.steel);
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3;
          g.add('p', rbox(0.0055, 0.0035, 0.007, 0.0008, 1), K.black, [Math.sin(a) * (r + 0.0058), Math.cos(a) * (r + 0.0058), -0.0095], { rot: [0, 0, -a] });
        }
      });
      collar.position.set(0, 0, 0.092);
      this.part(f, seg, collar, { r: [0, 0, 0] }, { r: [0, 0, 0.9] }, t0 + 0.28, t0 + 0.4, true);
      tip = seg;
    });

    const brake = this.P((g) => {
      const plate = rrect(0.05, 0.04, 0.009);
      for (const z of [0.02, 0.004]) g.add('p', front(plate, 0.0085, 0.001, [circle(0.0078, 18)]), K.black, [0, 0, z]);
      g.add('p', front(plate, 0.011, 0.0012, [circle(0.0088, 18), circle(0.0026, 8, -0.011, 0.0135), circle(0.0026, 8, 0.011, 0.0135)]), K.plate, [0, 0, -0.016]);
      g.add('p', band(0.0078, 0.01, 0.0014, 18), K.steel, [0, 0, -0.0222]);
      for (const y of [-0.0176, 0.0176]) g.add('p', rbox(0.041, 0.005, 0.052, 0.0016, 1), K.plate, [0, y, 0]);
      g.add('p', band(0.012, 0.0185, 0.008, 22), K.steel, [0, 0, 0.0245]);
      for (const x of [-0.0205, 0.0205]) screw(g, K, [x, 0.0201, 0.012], FACE.up, 0.0017);
    });
    brake.position.z = -0.12;
    tip!.add(brake);
    for (const sd of [-1, 1]) {
      const fin = this.P((g) => {
        const o: P2[] = [
          [0, -0.022],
          [0.03, -0.013],
          [0.034, 0.016],
          [0, 0.026],
        ].map(([x, y]) => [x * sd, y] as P2);
        g.add('p', plan(sd < 0 ? o.reverse() : o, 0.005, 0.0008, [circle(0.0042, 12, sd * 0.016, 0.002)]), K.steel);
      });
      fin.rotation.z = sd * 0.5;
      const hinge = new THREE.Group();
      hinge.add(fin);
      this.part(f, tip!, hinge, { p: [sd * 0.012, 0, -0.07] }, { p: [0, 0, -0.07], s: [0.05, 0.05, 0.05] }, 0.7, 1);
    }

    // Stabiliser rails: truss-cut plate held off the barrel on two struts.
    const truss: P2[][] = [];
    for (let i = 0; i < 9; i++) {
      const x = -0.136 + i * 0.034;
      const up = i % 2 === 0;
      const h = 0.0072;
      truss.push(up ? [[x - 0.014, -h], [x + 0.014, -h], [x, h]] : [[x - 0.014, h], [x, -h], [x + 0.014, h]]);
    }
    for (const sd of [-1, 1]) {
      const rail = this.P((g) => {
        g.add('p', side(rrect(0.34, 0.024, 0.007), 0.008, 0.0012, truss), K.plate);
        for (const z of [0.1, -0.1]) {
          g.add('p', xcyl(0.0036, 0.018, 10), K.steel, [-sd * 0.0095, 0, z]);
          screw(g, K, [sd * 0.0041, 0, z], sd < 0 ? FACE.nx : FACE.px, 0.0026);
        }
      });
      this.part(f, f.root, rail, { p: [sd * 0.038, -0.006, -0.255] }, { p: [sd * 0.03, -0.006, -0.055], s: [1, 0.5, 0.15] }, 0.4, 0.85);
    }

    // The scope: a turned tube with turrets, on two rings, its lenses under flip-up caps.
    const scope = new THREE.Group();
    scope.add(
      this.P((g) => {
        g.add(
          'p',
          zlathe(
            [
              [0.0001, -0.0622],
              [0.0122, -0.0622],
              [0.0122, -0.066],
              [0.0158, -0.066],
              [0.0166, -0.0605],
              [0.0166, -0.047],
              [0.0118, -0.036],
              [0.0118, 0.026],
              [0.0174, 0.041],
              [0.0184, 0.046],
              [0.0184, 0.064],
              [0.017, 0.066],
              [0.0149, 0.066],
              [0.0149, 0.061],
              [0.0001, 0.061],
            ],
            32,
          ),
          K.gun,
        );
        g.add('p', front(circle(0.0149, 28), 0.0008, 0.0002), K.lens, [0, 0, -0.0612]);
        g.add('p', front(circle(0.0122, 24), 0.0008, 0.0002), K.eyepiece, [0, 0, 0.062]);
        g.add('p', band(0.0164, 0.0176, 0.0085, 28), K.rubber, [0, 0, 0.054]);
        // Turrets: elevation on top, windage outboard, parallax on the player's side.
        g.add('p', cyl(0.0088, 0.004, 20), K.gun, [0, 0.0135, 0.0]);
        g.add('p', knurl(0.0078, 0.009, 22, 0.08).rotateX(HALF_PI), K.steel, [0, 0.0198, 0]);
        g.add('p', cyl(0.0058, 0.0016, 16), K.black, [0, 0.0248, 0]);
        g.add('p', xcyl(0.0088, 0.004, 20), K.gun, [0.0135, 0, 0]);
        g.add('p', knurl(0.0078, 0.009, 22, 0.08).rotateZ(-HALF_PI), K.steel, [0.0198, 0, 0]);
        g.add('p', xcyl(0.0068, 0.004, 18), K.gun, [-0.0132, 0, 0.004]);
        g.add('p', knurl(0.006, 0.006, 18, 0.08).rotateZ(HALF_PI), K.steel, [-0.0176, 0, 0.004]);
        // Rings and their base.
        for (const z of [-0.03, 0.03]) {
          g.add('p', band(0.0117, 0.0144, 0.009, 28), K.gun, [0, 0, z]);
          g.add('p', rbox(0.012, 0.012, 0.009, 0.0018, 1), K.gun, [0, -0.0165, z]);
          for (const x of [-0.0058, 0.0058]) screw(g, K, [x, 0.0132, z], [0, 0, -x * 60], 0.0017);
          g.add('p', xcyl(0.0042, 0.006, 12), K.steel, [0.0098, -0.0252, z]);
        }
        g.add('p', rbox(0.017, 0.006, 0.084, 0.0016, 1), K.dark, [0, -0.0252, 0]);
      }),
    );
    for (const [z, y, dir] of [
      [-0.066, 0.0186, -1],
      [0.0665, 0.017, 1],
    ] as const) {
      const cap = this.P((g) => {
        g.add('p', front(circle(dir < 0 ? 0.0192 : 0.0172, 26), 0.0032, 0.0008), K.rubber, [0, -y, dir * 0.0016]);
        g.add('p', xcyl(0.0024, 0.01, 10), K.steel);
        g.add('p', rbox(0.006, 0.004, 0.004, 0.001, 1), K.rubber, [0, -2 * y + 0.001, dir * 0.0026]);
      });
      cap.position.set(0, y, z);
      this.part(f, scope, cap, { r: [dir * 1.95, 0, 0] }, { r: [0, 0, 0] }, 0.86, 1.0, true);
    }
    this.part(f, f.root, scope, { p: [0, 0.068, -0.04] }, { p: [0, 0.02, -0.04], s: [0.4, 0.2, 0.4] }, 0.5, 0.95);

    f.animate = (m) => {
      tip!.position.z += 0.012 * m.kick;
    };
    return f;
  }
}

// ---------------------------------------------------------------------------
// The gun far off

const steadyGeos = new Map<string, { body: THREE.BufferGeometry | null; decal: THREE.BufferGeometry | null }>();
const tm = new THREE.Matrix4();

/**
 * The gun of side `side` settled on weapon `id` ('none': barrel drawn in),
 * every piece merged into one mesh in the gun's own space (and one for its
 * marks), at detail `level`. Past arm's length its two dozen moving parts are
 * a few pixels, and one draw does. Shared by every pilot of the side.
 */
export function steadyGun(side: 0 | 1, id: string, level: number): { body: THREE.BufferGeometry | null; decal: THREE.BufferGeometry | null } {
  const key = `${side} ${id} ${level}`;
  const have = steadyGeos.get(key);
  if (have) return have;
  const gun = new ArmGun(side, level, false);
  gun.update(0, id);
  gun.root.updateMatrixWorld(true);
  const M = gun['shop'].M;
  const bodies: THREE.BufferGeometry[] = [];
  const decals: THREE.BufferGeometry[] = [];
  gun.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (let p: THREE.Object3D | null = o; p && p !== gun.root; p = p.parent) if (!p.visible) return;
    const list = o.material === M.body ? bodies : o.material === M.decal ? decals : null;
    if (!list) return;
    list.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(tm.copy(o.matrixWorld)));
  });
  const merge = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null => {
    const m = geos.length ? mergeGeometries(geos, false) : null;
    for (const g of geos) g.dispose();
    m?.computeBoundingSphere();
    return m;
  };
  const out = { body: merge(bodies), decal: merge(decals) };
  gun.dispose();
  steadyGeos.set(key, out);
  return out;
}
