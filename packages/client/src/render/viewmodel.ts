import * as THREE from 'three';
import { COMBAT, FRAME_LIST, WEAPONS, clamp, frameOf, lenH, type Actor, type Mech } from '@dropline/shared';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { spring, stepSpring } from '../util/spring';
import { Cockpit } from './mech/cockpit';
import { KICK_TIME, burn, jetFlame, tickJets } from './pilot/jet';
import { POD_MUZZLE, TUBE_BACK, TUBE_X, newSuitSkin, suit } from './pilot/suits';
import { decalMaterial } from './pilot/vanguard/decals';
import { SuitForge, rbox, tube, type BoneMeshes } from './pilot/vanguard/forge';
import { BOOM, PIVOT, POD_X } from './pilot/vanguard/launcher';
import { glowMaterial, haloMap } from './pilot/vanguard/surface';
import { FirstPersonArm } from './weapon/arm';
import { NearFx, type CaseKind } from './weapon/casings';

/** Where the suit's arm sits at the hip, raised to aim, and lowered while the shoulder pod is in use. */
const ARM_REST = new THREE.Vector3(0.2, -0.2, -0.56);
const ARM_AIM = new THREE.Vector3(0.1, -0.14, -0.52);
const ARM_STOWED = new THREE.Vector3(0.3, -0.43, -0.46);
/** The arm is drawn a little under life size, so it frames the view instead of filling it. */
const ARM_SCALE = 0.78;
/** The arm is turned a little toward the middle of the view, so its length shows. */
const ARM_YAW = 0.1;
/**
 * The arm's lens, high, at the view it was framed in (the default 112° across
 * 16:9, 79.7° high). Another field of view widens or narrows it the same way, so
 * a wide view shows more of the arm round it and a narrow one less, as the
 * world does.
 */
const ARM_FOV = 58;
const FRAMED_IN = 79.7;
const DEG = Math.PI / 180;
/** A case flies in the arm's own view this long at most, then carries on in the world (`onCaseOut`). */
const CASE_IN_VIEW = 0.8;
/** The mech's cannon arm, seen from the cockpit. */
const CANNON_REST = new THREE.Vector3(0.5, -0.37, -0.8);
/** The shoulder pod: swung up beside the head, pulled in to aim, and folded away behind the shoulder. */
const POD_UP = new THREE.Vector3(0.5, 0.27, -0.75);
const POD_AIM = new THREE.Vector3(0.41, 0.245, -0.78);
const POD_AWAY = new THREE.Vector3(0.66, 0.56, -0.3);

/** The mech shield's light, in the team's colour: Corps blue, Z.E.R.O crimson. */
const SHIELD_LIGHT = ['#58d6ff', '#ff2236'];
/** The shoulder pod is the suit's own launcher, drawn under life size like the arm. */
const POD_SCALE = 0.7;
/** Its lift arm, swung back and down toward the shoulder. */
const POD_BOOM = -0.7;
/**
 * The strut from the lift arm's pivot to the shoulder, which it always points
 * at: just under and to the right of the eye, out of view, so the launcher is
 * seen held by the pilot wherever it sways. Its length is in the launcher's space.
 */
const SHOULDER = new THREE.Vector3(0.34, -0.14, -0.02);
const POD_STRUT = 1.1;
const DOWN = new THREE.Vector3(0, -1, 0);
/** How hard the launcher's lights burn, as on the pilots in a match (avatar.ts). */
const GLOW_IN_MATCH = 0.5;

const damp = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Something thrown clear of the weapon: a mech's spent casing. */
interface Debris {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

const tmp = new THREE.Vector3();

/**
 * What the player sees of their own body: on foot the suit's right arm with its
 * built-in weapon and the launcher pod on the shoulder, in a mech the cannon arm
 * and the cockpit. The arm and pod wear the player's team finish (`setTeam`).
 *
 * The arm is the suit's weapon housing with one barrel (render/weapon), which
 * its ammo printer reshapes for each weapon: switching draws the barrel in,
 * prints the next one and runs it out. There is no magazine: the printer
 * behind a side window makes the rounds, every shot cycles the barrel's action
 * and throws a hot case out to the right (it carries on into the world once it
 * leaves the view), the heat shows on the heat sinks under the cooling fins,
 * and on a reload the free hand pulls the spent coolant cell and throws it,
 * the fins open to vent the housing, and the hand seats a fresh cell (the
 * pilot seen from outside does the same: weapon/reload.ts).
 *
 * Drawn in its own scene after the world with the depth buffer cleared, so it
 * never pokes through walls and keeps its own field of view while the world
 * camera zooms.
 */
export class Viewmodel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(ARM_FOV, 1, 0.01, 10);
  /** Carries the arm on foot and the cannon in a mech. */
  private readonly rig = new THREE.Group();
  /** Holds the arm in use on the rig. */
  private readonly arm = new THREE.Group();
  /** Each side's arm (its housing, barrel, hand and what it throws), built when first worn. */
  private readonly arms: (FirstPersonArm | null)[] = [null, null];
  private fp: FirstPersonArm | null = null;
  /** Detail the arm is built at: 0 close up, 1 on a slow computer. */
  private armLevel = 0;
  /** The arm's smoke, steam and sparks. */
  private readonly near: NearFx;
  /**
   * A case the arm threw has left the view: where it is, how it moves and how
   * it lies, in this view's space (the eye at the origin looking down -Z), for
   * the world to carry on with.
   */
  onCaseOut: ((kind: CaseKind, side: 0 | 1, p: THREE.Vector3, v: THREE.Vector3, q: THREE.Quaternion, heat: number) => void) | null = null;
  private team = -1;
  private lightGain = 1;

  /** Holds the team's launcher (`launchers`), its two tube mouths and the lamps on their backs. */
  private readonly pod = new THREE.Group();
  /** Each side's launcher, the one its pilots carry (pilot/vanguard/launcher.ts), built when first worn. */
  private readonly launchers: (Launcher | null)[] = [null, null];
  private launcher: Launcher | null = null;
  private readonly podMuzzles: THREE.Object3D[] = [];
  /** A lamp on the back of each tube, lit in the suit's light while the tube holds a rocket. */
  private readonly tubeLamps: THREE.MeshBasicMaterial[] = [];
  private readonly tubeLit = [1, 1];
  private readonly lampColor = new THREE.Color();
  private tube = 0;
  /** 0 with the pod folded away, 1 with it up and the arm lowered. */
  private deploy = 0;

  /** Holds the cockpit's cannon arm on the rig, so it sways and recoils with the view. */
  private readonly cannon = new THREE.Group();
  /** The shield wall in front of the cockpit glass, and how brightly a hit lights it. */
  private readonly shield: THREE.Mesh;
  private readonly shieldMat: THREE.MeshBasicMaterial;
  private shieldFlash = 0;

  /** The muzzle the current weapon fires from. */
  private muzzle: THREE.Object3D;
  private kickBack = 0;
  private kickUp = 0;
  private mode: 'arm' | 'pod' | 'cannon' = 'arm';

  private readonly fill = new THREE.HemisphereLight('#bcd6ff', '#40342c', 1.6);
  private readonly key = new THREE.DirectionalLight('#ffd0a0', 2.4);
  private readonly flash: THREE.Mesh;
  private readonly flashLight = new THREE.PointLight('#ffc27a', 0, 3, 2);
  private readonly casings: Debris[] = [];
  private nextCasing = 0;
  private bob = 0;
  private idle = 0;
  private swayX = 0;
  private swayY = 0;
  private readonly back = spring();
  private readonly climb = spring();
  private flashT = 0;
  /** The mech's cockpit, one per frame and side, built when first sat in; the one in use or last used. */
  private readonly cockpits = new Map<string, Cockpit>();
  private cockpit: Cockpit | null = null;
  private aspect = 1;
  private readonly rattle = spring();
  /**
   * The jets' kick for a jump in the air, as the player sees it: a flame flaring
   * at each bottom corner of the view, heading down out of it, their light on the
   * arm, and the arm jolted down. 1 at the kick, down to 0 over KICK_TIME.
   */
  private kick = 0;
  private readonly kickJolt = spring();
  private readonly jets = new THREE.Group();
  private readonly jetLight = new THREE.PointLight('#e8f2ff', 0, 2.5, 2);
  private seated = 0;

  constructor() {
    // --- The suit's right arm (render/weapon/arm.ts), worn when the team is known (`setTeam`).
    // Its origin is the wrist; the forearm runs back and down out of view toward the elbow.
    this.near = new NearFx(this.scene);
    this.arm.visible = false;
    this.rig.add(this.arm);
    this.muzzle = this.arm;

    // --- The launcher on the right shoulder, the suit's own (`setTeam`). The
    // player sees it from behind: a lamp on the back of each tube shows it is loaded.
    const lampGeo = new THREE.CircleGeometry(0.017, 16);
    for (const x of [-TUBE_X, TUBE_X]) {
      const muzzle = new THREE.Object3D();
      muzzle.position.set(x, POD_MUZZLE[1], POD_MUZZLE[2]);
      const lamp = new THREE.MeshBasicMaterial({ toneMapped: false });
      const back = new THREE.Mesh(lampGeo, lamp);
      back.position.set(x, 0, TUBE_BACK + 0.0005);
      this.pod.add(muzzle, back);
      this.podMuzzles.push(muzzle);
      this.tubeLamps.push(lamp);
    }
    this.pod.scale.setScalar(POD_SCALE);
    this.pod.visible = false;
    this.scene.add(this.pod);

    // --- The mech's cannon arm comes with the cockpit (render/mech/cockpit.ts).
    this.cannon.visible = false;
    this.rig.add(this.cannon);

    // The shield, seen through the glass: a wall of light across the view.
    this.shieldMat = new THREE.MeshBasicMaterial({ color: '#58d6ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, userData: { pane: true } });
    this.shield = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2, 1, 1), this.shieldMat);
    this.shield.position.set(0, 0.05, -1.4);
    // Its edge, so the pilot sees where cover ends.
    this.shield.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(3.3, 2.1)), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35 })));
    this.shield.visible = false;
    this.scene.add(this.shield);

    this.flash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.035, 0),
      new THREE.MeshBasicMaterial({ color: '#ffe0a8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.flash.visible = false;
    this.scene.add(this.flash, this.flashLight);
    this.jetLight.position.set(0, -0.9, -0.35);
    this.jets.visible = false;
    this.scene.add(this.jets, this.jetLight);

    const brass = new THREE.MeshStandardMaterial({ color: '#c9a04a', roughness: 0.35, metalness: 0.8 });
    const casingGeo = new THREE.BoxGeometry(0.006, 0.006, 0.016);
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(casingGeo, brass);
      mesh.visible = false;
      this.scene.add(mesh);
      this.casings.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 });
    }
    this.scene.add(this.rig);
    // Matches the world's light rig: cool sky fill, warm sun from the same side.
    this.key.position.set(-1, 2, 1);
    this.scene.add(this.fill, this.key);
    this.setTeam(0);
  }

  /** Light the arm and the cockpit for a picture of another range (the look's number). */
  setLightGain(gain: number): void {
    this.fill.intensity *= gain;
    this.key.intensity *= gain;
    this.lightGain *= gain;
    this.near.setLight(this.lightGain);
  }

  /**
   * Soft reflections for the arm's metal and ceramic, the way the suits get
   * them from the world: a small room's light, made once on the card.
   */
  useEnvironment(renderer: THREE.WebGLRenderer): void {
    if (this.scene.environment) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    room.dispose();
    pmrem.dispose();
  }

  /** Wear the team's suit: the Corps hardsuit's arm and glove, or the Z.E.R.O frame's steel hand. */
  setTeam(team: number): void {
    const t = team === 1 ? 1 : 0;
    if (t === this.team) return;
    this.team = t;
    if (this.launcher) this.pod.remove(this.launcher.root);
    this.launcher = this.launchers[t] ??= launcherModel(t);
    this.pod.add(this.launcher.root);
    this.lampColor.set(suit(t).levels[0].glow).multiplyScalar(suit(t).levels[0].glowBoost * GLOW_IN_MATCH);
    this.shieldMat.color.set(SHIELD_LIGHT[t]);
    this.useArm();
    this.jets.clear();
    for (const side of [-1, 1]) {
      const flame = jetFlame(t, suit(t).levels[0].flame, haloMap());
      flame.position.set(side * 0.36, -0.24, -0.38);
      // Down, a little out and back: from the corner, out of the view.
      flame.rotation.set(0.35, 0, side * 0.35);
      flame.scale.setScalar(0.5);
      this.jets.add(flame);
    }
  }

  /** The jets kicked for a jump in the air. */
  jetKick(): void {
    this.kick = 1;
    this.kickJolt.v -= 0.8;
  }

  /**
   * Build the arm at another detail: 0 close up, 1 on a slow computer
   * (quality.armDetail). Arms already built are made again when next worn.
   */
  setDetail(level: number): void {
    const l = level > 0 ? 1 : 0;
    if (l === this.armLevel) return;
    this.armLevel = l;
    if (this.fp) {
      this.arm.remove(this.fp.root);
      this.scene.remove(...this.fp.loose);
      this.fp = null;
    }
    for (let i = 0; i < 2; i++) {
      this.arms[i]?.dispose();
      this.arms[i] = null;
    }
    if (this.team >= 0) this.useArm();
  }

  /** Put on the team's arm, building it the first time. */
  private useArm(): void {
    const t = this.team === 1 ? 1 : 0;
    let next = this.arms[t];
    if (!next) this.arms[t] = next = this.buildArm(t);
    if (next === this.fp) return;
    if (this.fp) {
      this.arm.remove(this.fp.root);
      this.scene.remove(...this.fp.loose);
    }
    this.fp = next;
    this.arm.add(next.root);
    this.scene.add(...next.loose);
  }

  private buildArm(side: 0 | 1): FirstPersonArm {
    const fp = new FirstPersonArm(this.near, side, this.armLevel);
    fp.setScale(ARM_SCALE);
    // A case flies in this view until it leaves the frame or its time here is
    // up, then the world carries it on (it lands, rolls and lies there).
    const v = new THREE.Vector3();
    fp.casings.leaves = (p, age) => {
      if (age > CASE_IN_VIEW) return true;
      v.copy(p).project(this.camera);
      return v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
    };
    fp.casings.escaped = (kind, p, vel, q, heat) => this.onCaseOut?.(kind, side, p, vel, q, heat);
    return fp;
  }

  resize(aspect: number): void {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.cockpit?.resize(this.camera.fov, aspect);
  }

  /**
   * Follow the player's field of view (the world camera's, high, in degrees, before
   * aiming or speed change it): the arm and the cockpit take the same share of it.
   */
  setFov(worldFov: number): void {
    const k = Math.tan((worldFov / 2) * DEG) / Math.tan((FRAMED_IN / 2) * DEG);
    const fov = (2 * Math.atan(Math.tan((ARM_FOV / 2) * DEG) * k)) / DEG;
    if (Math.abs(fov - this.camera.fov) < 0.01) return;
    this.camera.fov = fov;
    this.resize(this.aspect);
  }

  /** Every cockpit in the scene, for having the card make its shaders before play. Returns what takes them out again. */
  showCockpits(): () => void {
    const shown: Cockpit[] = [];
    for (const frame of FRAME_LIST)
      for (const team of [0, 1]) {
        const key = `${frame.id}:${team}`;
        let c = this.cockpits.get(key);
        if (!c) this.cockpits.set(key, (c = new Cockpit(frame, team)));
        if (c === this.cockpit) continue;
        this.scene.add(c.root);
        this.cannon.add(c.cannon);
        shown.push(c);
      }
    // The arm's parts that are out only now and then: the flash, the spent cell, the cases.
    const arm = this.fp?.showAll();
    const armWas = this.arm.visible;
    this.arm.visible = true;
    return () => {
      for (const c of shown) {
        this.scene.remove(c.root);
        this.cannon.remove(c.cannon);
      }
      arm?.();
      this.arm.visible = armWas;
    };
  }

  /** Sit in this mech's cockpit: its frame's, in its side's finish. */
  private useCockpit(mech: Mech): void {
    const frame = frameOf(mech);
    const key = `${frame.id}:${mech.team}`;
    let next = this.cockpits.get(key);
    if (!next) {
      next = new Cockpit(frame, mech.team);
      this.cockpits.set(key, next);
    }
    if (next === this.cockpit) return;
    if (this.cockpit) {
      this.scene.remove(this.cockpit.root);
      this.cannon.remove(this.cockpit.cannon);
    }
    this.cockpit = next;
    this.scene.add(next.root);
    this.cannon.add(next.cannon);
    next.resize(this.camera.fov, this.aspect);
  }

  /** Shake the cockpit: a footfall, a hit on the hull. */
  thud(amount: number): void {
    this.rattle.v -= amount;
  }

  /** Fire stopped by the player's own shield lights it up. */
  shieldHit(): void {
    this.shieldFlash = 1;
  }

  /** Kick and flash for one shot; a mech's cannon also throws a casing, a hot arm lets off steam. */
  fire(): void {
    this.back.v += this.kickBack * 60;
    this.climb.v += this.kickUp * 60;
    if (this.mode === 'pod') {
      this.flashT = 1;
      // The two tubes take turns.
      this.muzzle = this.podMuzzles[this.tube];
      this.tube = 1 - this.tube;
      return;
    }
    if (this.mode === 'arm') {
      // The barrel's own flash, smoke and case (render/weapon/arm.ts).
      this.fp?.fire();
      return;
    }
    this.flashT = 1;
    const cockpit = this.cockpit;
    if (!cockpit) return;
    cockpit.fire();
    if (!cockpit.kick.casing) return;
    const c = this.casings[this.nextCasing++ % this.casings.length];
    cockpit.port.getWorldPosition(c.mesh.position);
    c.vel.set(0.9 + Math.random() * 0.5, 0.9 + Math.random() * 0.5, 0.15 - Math.random() * 0.3);
    c.spin.set(Math.random() * 30, Math.random() * 30, Math.random() * 30);
    c.life = 0.55;
    c.mesh.visible = true;
  }

  /**
   * Where the muzzle appears in the world as seen through `worldCamera`, so
   * tracers and rockets leave the barrel or the pod even though they are drawn
   * with another lens.
   */
  muzzleWorld(worldCamera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
    this.muzzle.getWorldPosition(out);
    const depth = out.length();
    out.project(this.camera).unproject(worldCamera);
    const eye = worldCamera.position;
    out.sub(eye).normalize().multiplyScalar(depth).add(eye);
    return out;
  }

  /** `mech` is the machine the pilot sits in, or null on foot. */
  update(dt: number, a: Actor, mouseDx: number, mouseDy: number, mech: Mech | null): void {
    const s = a.p;

    // The cockpit rises around the pilot as they sit down, and lights up as it starts.
    if (mech) this.useCockpit(mech);
    this.seated = damp(this.seated, mech ? 1 : 0, 10, dt);
    stepSpring(this.rattle, 150, 13, dt);
    if (this.cockpit) {
      this.cockpit.root.visible = this.seated > 0.02;
      this.cockpit.update(dt, mech, this.seated, this.rattle.x, this.swayX, this.swayY);
    }

    const id = a.loadout[a.weapon];
    const def = WEAPONS[id];
    const shoulder = !mech && def.mount === 'shoulder';
    const mode = mech ? 'cannon' : shoulder ? 'pod' : 'arm';
    if (mode !== this.mode) {
      this.mode = mode;
      this.back.x = this.back.v = this.climb.x = this.climb.v = 0;
      if (mode === 'pod') this.muzzle = this.podMuzzles[this.tube];
    }
    this.arm.visible = !mech;
    this.cannon.visible = mech !== null;
    // The shield shimmers while it is up, brighter for a moment where it is hit, and fades as it wears down.
    const A = mech ? frameOf(mech).ability : null;
    this.shieldFlash = Math.max(0, this.shieldFlash - dt * 5);
    this.shield.visible = mech !== null && mech.shieldUp && A?.kind === 'shield';
    if (this.shield.visible && A?.kind === 'shield') {
      const left = mech!.shield / A.health;
      this.shieldMat.opacity = 0.1 + 0.12 * left + 0.03 * Math.sin(performance.now() * 0.009) + 0.3 * this.shieldFlash;
    }
    if (mode === 'cannon' && this.cockpit) {
      this.muzzle = this.cockpit.muzzle;
      this.kickBack = this.cockpit.kick.back;
      this.kickUp = this.cockpit.kick.up;
    } else if (mode === 'pod') {
      this.kickBack = 0.11;
      this.kickUp = 0.2;
    } else if (this.fp) {
      this.muzzle = this.fp.muzzle;
      this.kickBack = this.fp.kickBack;
      this.kickUp = this.fp.kickUp;
    }

    const speed = lenH(s.vel);
    const calm = 1 - 0.85 * a.ads;
    const moving = (s.grounded && !s.sliding ? Math.min(1, speed / (mech ? 4 : 8)) : 0) * calm;
    // A mech's slow, heavy step, in time with its stride.
    this.bob = mech ? (mech.stride / frameOf(mech).move.strideLength) * Math.PI : this.bob + speed * dt * 1.35;
    this.idle += dt;

    // The weapon trails behind fast mouse turns and settles back.
    this.swayX = damp(this.swayX, clamp(-mouseDx * 0.0018, -0.07, 0.07) * calm, 10, dt);
    this.swayY = damp(this.swayY, clamp(mouseDy * 0.0018, -0.07, 0.07) * calm, 10, dt);

    // Recoil on springs: snaps back and up, then returns.
    stepSpring(this.back, 420, 30, dt);
    stepSpring(this.climb, 380, 26, dt);

    const k = smooth(a.ads);
    // How far through the reload, 0..1; -1 when not reloading.
    const reloading = a.reload > 0 ? clamp(1 - a.reload / def.reloadTime, 0, 1) : -1;
    // How far through the change of weapons, 1 at its start falling to 0.
    const changing = a.equip > 0 ? clamp(a.equip / def.equipTime, 0, 1) : 0;

    // The pod swings up over the shoulder while the arm lowers, and the other way round.
    this.deploy = damp(this.deploy, shoulder ? 1 : 0, 3.6 / Math.max(0.2, def.equipTime), dt);
    const up = smooth(clamp(this.deploy, 0, 1));

    let x: number;
    let y: number;
    let z: number;
    if (mech) {
      x = CANNON_REST.x;
      y = CANNON_REST.y;
      z = CANNON_REST.z;
    } else {
      // Raised to aim only while the arm is the weapon in use.
      const raise = k * (1 - up);
      x = ARM_REST.x + (ARM_AIM.x - ARM_REST.x) * raise;
      y = ARM_REST.y + (ARM_AIM.y - ARM_REST.y) * raise;
      z = ARM_REST.z + (ARM_AIM.z - ARM_REST.z) * raise;
      x += (ARM_STOWED.x - ARM_REST.x) * up;
      y += (ARM_STOWED.y - ARM_REST.y) * up;
      z += (ARM_STOWED.z - ARM_REST.z) * up;
    }
    x += Math.sin(this.bob) * 0.012 * moving + this.swayX;
    y += -Math.abs(Math.cos(this.bob)) * 0.014 * moving + this.swayY + Math.sin(this.idle * 1.7) * 0.0025 * calm;
    if (mode !== 'pod') z += this.back.x;
    if (mech) y += clamp(this.rattle.x, -0.05, 0.03) - 0.35 * (1 - this.seated);
    let roll = mech ? 0 : -0.1 * k * (1 - up);
    const turn = this.swayX * 2 + (mech ? 0 : ARM_YAW * (1 - 0.5 * k));
    let tip = -this.swayY * 2 + (mode !== 'pod' ? this.climb.x : 0) - 0.3 * (mech ? 0 : up);

    if (!s.grounded && !s.wallrun.active) y += clamp(-s.vel.y * 0.004, -0.04, 0.05) * calm;
    this.kick = mech ? 0 : Math.max(0, this.kick - dt / KICK_TIME);
    stepSpring(this.kickJolt, 220, 16, dt);
    y += clamp(this.kickJolt.x, -0.06, 0.02);
    this.burnJets();
    if (s.wallrun.active) roll += s.wallrun.side * 0.3 * calm;
    if (s.sliding) {
      roll += 0.4 * calm;
      y -= 0.03 * calm;
      x -= 0.05 * calm;
    }
    if (s.mantle.active) {
      y -= 0.22;
      tip -= 0.5;
    }
    if (reloading >= 0 && mech) {
      // A mech's arm only lowers while its loader cycles.
      const dip = Math.sin(Math.PI * reloading);
      y -= 0.2 * dip;
      roll += 0.12 * dip;
      tip -= 0.25 * dip;
    } else if (reloading >= 0 && mode === 'arm') {
      // The arm turns its cell port toward the player and holds there until the fresh cell is in.
      const show = smooth(clamp(reloading / 0.1, 0, 1)) * smooth(clamp((1 - reloading) / 0.1, 0, 1));
      y += 0.035 * show;
      x -= 0.045 * show;
      roll += 0.5 * show;
      tip += 0.16 * show;
    }
    // Changing barrels: a short dip while the printer reshapes it. A mech's cannon rises into view instead.
    if (changing > 0) {
      if (mech) {
        y -= 0.32 * changing * changing;
        tip -= 0.9 * changing;
      } else {
        y -= 0.03 * Math.sin(Math.PI * changing);
      }
    }

    const p = this.rig.position;
    p.set(damp(p.x, x, 22, dt), damp(p.y, y, 22, dt), z);
    const r = this.rig.rotation;
    r.set(damp(r.x, tip, 18, dt), damp(r.y, turn, 14, dt), damp(r.z, roll, 10, dt));

    if (!mech) this.updateArm(dt, a, mode === 'arm', reloading, changing > 0);
    this.updatePod(dt, a, shoulder, up, k, reloading, calm);

    this.flashT = Math.max(0, this.flashT - dt * 18);
    this.flash.visible = this.flashT > 0;
    this.flashLight.intensity = this.flashT * 1.6;
    // The arm's barrel draws its own flash; the light it throws on the hand and housing is this one.
    const armLight = mode === 'arm' && this.fp ? this.fp.flash.light : 0;
    if (armLight > 0) {
      this.muzzle.getWorldPosition(this.flashLight.position);
      this.flashLight.intensity = Math.max(this.flashLight.intensity, armLight * 1.6);
    }
    if (this.flashT > 0) {
      this.muzzle.getWorldPosition(this.flash.position);
      this.flashLight.position.copy(this.flash.position);
      this.flash.scale.set(0.7 + Math.random() * 0.7, 0.7 + Math.random() * 0.7, 1.4 + Math.random());
      if (mode === 'pod') this.flash.scale.multiplyScalar(1.8);
      this.flash.rotation.z = Math.random() * 6.28;
      (this.flash.material as THREE.MeshBasicMaterial).opacity = this.flashT;
    }

    for (const c of this.casings) this.fall(c, dt);
    this.near.update(dt, this.camera);
  }

  /** The jets' kick in the corners of the view, fading with its light. */
  private burnJets(): void {
    const k = this.kick * this.kick;
    this.jets.visible = k > 0.002;
    this.jetLight.intensity = 1.2 * k;
    if (!this.jets.visible) return;
    tickJets();
    for (const flame of this.jets.children) burn(flame, 0.6 + 1.8 * k, 1.1 + 0.4 * k, 0.5 + 2 * k);
  }

  /** The arm: its barrel in the weapon's form, the printer, the heat it shows, the fins and the coolant cell. */
  private updateArm(dt: number, a: Actor, active: boolean, reloading: number, changing: boolean): void {
    const fp = this.fp;
    if (!fp) return;
    const slot = a.weapon;
    const def = WEAPONS[a.loadout[slot]];
    fp.update(dt, {
      // The barrel draws in while the shoulder pod is the weapon.
      id: active ? def.id : 'none',
      ammo: a.ammo[slot],
      mag: def.magSize,
      reloading: active ? reloading : -1,
      // Every shot fills the cell, so the rounds left are how much it can still take.
      filled: active ? 1 - a.ammo[slot] / def.magSize : 0,
      changing,
    });
    // A barrel locking in knocks the arm: a short shove back and a dip.
    if (fp.gun.justLocked) {
      this.back.v += 0.7;
      this.climb.v -= 0.6;
    }
  }

  /** The shoulder pod: up beside the head when it is the weapon, folded away otherwise. */
  private updatePod(dt: number, a: Actor, active: boolean, up: number, aim: number, reloading: number, calm: number): void {
    const pod = this.pod;
    pod.visible = up > 0.02;
    if (!pod.visible) return;
    const p = pod.position;
    p.copy(POD_AWAY).lerp(tmp.copy(POD_UP).lerp(POD_AIM, aim), up);
    p.x += this.swayX * 0.6;
    p.y += this.swayY * 0.6 + Math.sin(this.idle * 1.7 + 1) * 0.002 * calm;
    let tip = 1.0 * (1 - up) - this.swayY;
    let roll = -0.5 * (1 - up);
    if (active) {
      p.z += this.back.x;
      tip += this.climb.x * 0.6;
    }
    let loaded = active ? a.ammo[a.weapon] : 2;
    if (active && reloading >= 0) {
      // It tips back to take two new rockets from the suit, one tube at a time.
      const lift = smooth(clamp(reloading / 0.15, 0, 1)) * smooth(clamp((1 - reloading) / 0.12, 0, 1));
      tip += 0.42 * lift;
      p.y += 0.03 * lift;
      roll += 0.12 * lift;
      loaded = (reloading > 0.45 ? 1 : 0) + (reloading > 0.8 ? 1 : 0);
    }
    // Turned a little toward the middle of the view, so its side and its lights show.
    pod.rotation.set(tip, this.swayX * 1.4 + 0.16, roll);
    if (this.launcher) {
      // The strut turns at the arm's pivot to keep on the shoulder.
      const strut = this.launcher.strut;
      pod.updateMatrixWorld();
      strut.parent!.worldToLocal(tmp.copy(SHOULDER));
      strut.quaternion.setFromUnitVectors(DOWN, tmp.normalize());
    }
    // A lit tube holds a rocket. The next to fire is the one `fire` will use.
    for (let i = 0; i < 2; i++) {
      const full = loaded >= 2 || (loaded === 1 && i === this.tube);
      this.tubeLit[i] = damp(this.tubeLit[i], full ? 1 : 0.03, 14, dt);
      this.tubeLamps[i].color.copy(this.lampColor).multiplyScalar(this.tubeLit[i]);
    }
  }

  private fall(c: Debris, dt: number): void {
    if (c.life <= 0) return;
    c.life -= dt;
    c.vel.y -= 7 * dt;
    c.mesh.position.addScaledVector(c.vel, dt);
    c.mesh.rotation.x += c.spin.x * dt;
    c.mesh.rotation.y += c.spin.y * dt;
    c.mesh.rotation.z += c.spin.z * dt;
    if (c.life <= 0) c.mesh.visible = false;
  }
}

/**
 * The launcher the suit carries (pilot/vanguard/launcher.ts), close up, with
 * the lift arm it hangs from, in the launcher's own space.
 * Its materials are its own: the pilots' are lit for the world, this is drawn over it.
 */
interface Launcher {
  root: THREE.Group;
  /** Runs down its own -Y from the lift arm's pivot. */
  strut: THREE.Object3D;
}

function launcherModel(team: 0 | 1): Launcher {
  const near = suit(team).levels[0];
  const skin = newSuitSkin(team);
  const lights = glowMaterial(near.glowBoost * GLOW_IN_MATCH);
  const marks = decalMaterial().clone();
  const group = new THREE.Group();
  const add = (parts: BoneMeshes | undefined, to: THREE.Object3D): void => {
    for (const [geo, mat] of [[parts?.body, skin], [parts?.glow, lights], [parts?.decal, marks]] as const) {
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = mat === marks ? 1 : 0;
      to.add(mesh);
    }
  };
  add(near.bones.pod, group);
  // The arm turns about its pivot, on the launcher's inner side, and holds the trunnion at its far end.
  const boom = new THREE.Group();
  boom.rotation.x = POD_BOOM;
  boom.position.set(PIVOT[0] - POD_X, 0, 0).sub(tmp.set(0, BOOM, 0).applyEuler(boom.rotation));
  add(near.mount.parts.boom, boom);
  // From the pivot to the shoulder: a steel strut clamped to the arm, the feed line along it.
  const k = near.mount.look;
  const parts = new SuitForge<'strut'>(0.02);
  const L = -POD_STRUT;
  parts
    .add('strut', tube([[0, 0, 0], [0, L, 0]], 0.02, 12), k.steel)
    .add('strut', rbox(0.044, 0.06, 0.052, 0.012, 3), k.mount, [0, -0.045, 0])
    .add('strut', tube([[-0.012, -0.01, -0.03], [-0.02, L * 0.4, -0.026], [-0.016, L, -0.024]], 0.0065, 8), k.hose);
  const strut = new THREE.Object3D();
  add(parts.build().strut, strut);
  boom.add(strut);
  group.add(boom);
  return { root: group, strut };
}
