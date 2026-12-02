import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { WEAPONS, lenH, type Actor, type PlayerState, type Vec3 } from '@dropline/shared';
import { ArmGun, GUN_FINISH } from './armGun';
import { PilotAnimator } from './pilot/animate';
import type { CorpseParts } from './pilot/ragdoll';
import { BONES, buildSkeleton, type BoneName, type Skeleton } from './pilot/rig';
import { farGunGeometry, farGunMaterial } from './pilot/farGun';
import { LOD_AT, MID, POD_MUZZLE, suit, suitSkin } from './pilot/suits';
import { decalMaterial } from './pilot/vanguard/decals';
import { BOOM, PIVOT, POD_X, RAISED, RAM_AT, RAM_BASE, STOWED, type MountPart } from './pilot/vanguard/launcher';
import { SLOTS } from './pilot/vanguard/skinned';
import { glowMaterial } from './pilot/vanguard/surface';
import { Wounds } from './pilot/wounds';

/** Per-team look. Allies also carry a chevron overhead, so teams never rest on colour alone. */
export const TEAM_LOOK = [
  { plate: '#2f86c6', visor: '#58d6ff', tracer: '#8fe6ff' },
  { plate: '#d2452c', visor: '#ff2a3c', tracer: '#ffb38a' },
];

const MUZZLE = new THREE.MeshBasicMaterial({
  color: '#ffd9a0',
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
/** A jet: a coloured cone round a white-hot core, hanging from the nozzle's mouth. */
const FLAME_GEO = new THREE.ConeGeometry(0.05, 0.45, 12, 1, true).translate(0, -0.225, 0);
const CORE_GEO = new THREE.ConeGeometry(0.025, 0.22, 10, 1, true).translate(0, -0.11, 0);
const flameLooks: [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial][] = [];

/** A team's jet flame and its core, shared by every pilot of the team. */
function flameLook(team: number, color: string): [THREE.MeshBasicMaterial, THREE.MeshBasicMaterial] {
  return (flameLooks[team] ??= (() => {
    const outer = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    outer.color.multiplyScalar(2.2);
    const core = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    core.color.multiplyScalar(3);
    return [outer, core];
  })());
}

/** The suits' lights are made to bloom on their own; the match's look brightens lights again, so they burn at this share. */
const GLOW_IN_MATCH = 0.5;
/** How strongly the light halos show at each detail level, close up first. */
const HALO_AT = [0.2, 0.65, 1];
/** How far a jet nozzle turns on its ball joint. */
const MAX_GIMBAL = (105 * Math.PI) / 180;
const MOUNT_PARTS: MountPart[] = ['boom', 'ram', 'rod'];
/** The suit's skinned meshes are bound with their parts in their own bones' space. */
const BIND = new THREE.Matrix4();
/** Room enough round a standing pilot for anything the suit can reach (the raised launcher, a held-out arm), feet at 0. */
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 1.05, 0), 1.45);
/**
 * Where the barrel's collar sits on the right forearm (which hangs down its own
 * -Y): at the front of the housing, on the barrel line along its top (-Z). The
 * gun is the first-person model (render/armGun) without its smallest parts,
 * turned to run down the forearm and scaled up a little to read at range.
 */
const GUN_AT = new THREE.Vector3(0, -0.265, -0.075);
const GUN_SCALE = 1.2;

let noticeTexture: THREE.CanvasTexture | null = null;
let haloTexture: THREE.CanvasTexture | null = null;

/** The "!" shown over a bot that has just spotted someone. Drawn once, shared by all. */
function noticeMark(): THREE.CanvasTexture {
  if (noticeTexture) return noticeTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffd23f';
  g.strokeStyle = '#120a05';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(22, 6);
  g.lineTo(42, 6);
  g.lineTo(37, 40);
  g.lineTo(27, 40);
  g.closePath();
  g.stroke();
  g.fill();
  g.beginPath();
  g.arc(32, 52, 6, 0, Math.PI * 2);
  g.stroke();
  g.fill();
  noticeTexture = new THREE.CanvasTexture(c);
  noticeTexture.colorSpace = THREE.SRGBColorSpace;
  return noticeTexture;
}

/** A soft round glow, shared by every suit light's halo. */
function haloMap(): THREE.CanvasTexture {
  if (haloTexture) return haloTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  haloTexture = new THREE.CanvasTexture(c);
  haloTexture.colorSpace = THREE.SRGBColorSpace;
  return haloTexture;
}

const damp = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const aim = new THREE.Vector3();
const qA = new THREE.Quaternion();
const qB = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * A pilot: the faction's suit on the shared skeleton (render/pilot), animated
 * from movement state. Team 0 wears the Corps suit, team 1 is a Z.E.R.O frame;
 * both have the same proportions, so they match the same hitbox. The model
 * faces -Z like the camera.
 *
 * The suit carries its weapons: a housing on the right forearm that extends
 * one barrel at a time, and a launcher on the right shoulder, on a lift arm
 * that swings it up while it is the weapon in use.
 *
 * Every part of the suit is drawn at one of three detail levels by its distance
 * from the camera (pilot/suits.ts). The jet nozzles turn on ball joints, so the
 * flames push the way the pilot is going: down for a jump, back along a slide
 * or a wallrun.
 */
export class Avatar {
  readonly root = new THREE.Group();
  /** Aiming laser of a marksman; lives in world space, so the game adds it to the scene. */
  readonly laser: THREE.Mesh;
  private readonly body = new THREE.Group();
  private readonly bones: Skeleton;
  private readonly anim: PilotAnimator;
  private readonly wounds: Wounds;
  private readonly lights: THREE.MeshBasicMaterial;
  /** The lights' full brightness. */
  private readonly glowBoost: number;
  private readonly halo: THREE.SpriteMaterial;
  private readonly haloOpacity: number;
  /** Z.E.R.O lights breathe; Corps lights hold steady. */
  private readonly pulse: number;
  private readonly gun: ArmGun;
  private readonly gunMat: THREE.MeshStandardMaterial;
  /** The gun far off: one still mesh in place of its moving parts (pilot/farGun.ts). */
  private readonly farGun: THREE.Mesh;
  private readonly finish: number;
  private readonly muzzleFlash: THREE.Mesh;
  private readonly podMuzzle = new THREE.Object3D();
  private readonly vent = new THREE.Object3D();
  private readonly flames: THREE.Group[] = [];
  /** The gimballed jet nozzles, on the chest; each carries its flame. */
  private readonly nozzles: THREE.Object3D[] = [];
  private readonly flameSize: number;
  /** The launcher's lift arm, its ram and the ram's rod, on the chest. */
  private readonly mount = {} as Record<MountPart, THREE.Object3D>;
  /** What moves each part of the drawn suit (pilot/vanguard/skinned.ts SLOTS). */
  private readonly skeleton: THREE.Skeleton;
  /** The switch between the suit's three detail levels. */
  private readonly lod = new THREE.LOD();
  /** The detail level held regardless of distance (the player's own shadow), or -1. */
  private heldLevel = -1;
  private readonly mark: THREE.Sprite;
  private readonly laserMat: THREE.MeshBasicMaterial;
  private readonly owned: { dispose(): void }[] = [];
  private heading = 0;
  private shot = 0;
  private noticed = 0;
  private dead = -1;
  /** Torn apart: nothing is left to lie there. */
  private gibbed = false;
  /** The body went to a ragdoll, which draws it from here on. */
  private ragdolled = false;
  /** Each bone's world position as of the last update, and how fast it was moving. */
  private readonly boneAt = {} as Record<BoneName, THREE.Vector3>;
  private readonly boneVel = {} as Record<BoneName, THREE.Vector3>;
  private tracked = false;
  private weapon = '';
  private shoulder = false;
  private podUp = 0;
  private glowT = Math.random() * 10;
  private lightLevel = 1;

  /** `_variant` told Corps pilots' shoulder patches apart; the Vanguard suits carry their markings printed. */
  constructor(team: number, ally: boolean, _variant = 0) {
    const look = TEAM_LOOK[team];
    const kit = suit(team);
    const near = kit.levels[0];
    const machine = team === 1;
    this.bones = buildSkeleton(this.body);
    for (const b of BONES) {
      this.boneAt[b] = new THREE.Vector3();
      this.boneVel[b] = new THREE.Vector3();
    }
    this.anim = new PilotAnimator(this.bones, this.body);
    const skin = suitSkin(team);
    this.glowBoost = near.glowBoost * GLOW_IN_MATCH;
    this.lights = glowMaterial(this.glowBoost);
    this.haloOpacity = machine ? 0.85 : 0.5;
    this.halo = new THREE.SpriteMaterial({
      map: haloMap(),
      color: near.glow,
      transparent: true,
      opacity: this.haloOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.pulse = kit.pulse;
    const finish = GUN_FINISH[machine ? 1 : 0];
    this.gunMat = new THREE.MeshStandardMaterial({ color: finish.gun, roughness: 0.5, metalness: 0.55, flatShading: true });
    // The suit's own geometry and material are shared by every pilot of the team.
    this.owned.push(this.lights, this.halo, this.gunMat);

    // Stains are cut on a hidden shell of each part (the middle detail level),
    // and hang on the bone itself, so they show at every level.
    const shells: THREE.Mesh[] = [];
    const carriers = new Map<THREE.Mesh, THREE.Object3D>();
    for (const b of BONES) {
      const geo = kit.levels[MID].bones[b]?.body;
      if (!geo) continue;
      const shell = new THREE.Mesh(geo, skin);
      shell.visible = false;
      // Never drawn: the warm-up before play leaves it out too (game.ts unfold).
      shell.userData.neverDrawn = true;
      this.bones[b].add(shell);
      carriers.set(shell, this.bones[b]);
      shells.push(shell);
    }
    this.wounds = new Wounds(shells, machine ? 1 : 0, carriers);

    // The launcher's lift arm turns on the chest; the launcher hangs from its end.
    for (const name of MOUNT_PARTS) {
      this.mount[name] = new THREE.Object3D();
      this.bones.chest.add(this.mount[name]);
    }
    this.mount.boom.position.set(...PIVOT);
    this.mount.ram.position.set(...RAM_BASE);

    // The jet nozzles, each with its flame.
    const [outer, core] = flameLook(machine ? 1 : 0, near.flame);
    this.flameSize = near.flameSize;
    for (const at of near.pivots) {
      const nozzle = new THREE.Object3D();
      nozzle.position.set(...at);
      const flame = new THREE.Group();
      flame.add(new THREE.Mesh(FLAME_GEO, outer), new THREE.Mesh(CORE_GEO, core));
      flame.position.set(...near.flameAt);
      flame.scale.setScalar(this.flameSize);
      flame.visible = false;
      nozzle.add(flame);
      this.flames.push(flame);
      this.nozzles.push(nozzle);
      this.bones.chest.add(nozzle);
    }

    // The suit itself: at each detail level a skinned mesh for the body, one for
    // the lights and one for the markings, all moved by the same bones.
    const slots = SLOTS.map((s) =>
      s === 'nozzle0' || s === 'nozzle1' ? this.nozzles[s === 'nozzle0' ? 0 : 1] : s === 'boom' || s === 'ram' || s === 'rod' ? this.mount[s] : this.bones[s],
    );
    this.skeleton = new THREE.Skeleton(slots as THREE.Bone[], slots.map(() => new THREE.Matrix4()));
    this.owned.push(this.skeleton);
    kit.skinned.forEach((l, i) => {
      const level = new THREE.Group();
      for (const [geo, mat] of [[l.body, skin], [l.glow, this.lights], [l.decal, decalMaterial()]] as const) {
        if (!geo) continue;
        const mesh = new THREE.SkinnedMesh(geo, mat);
        mesh.bind(this.skeleton, BIND);
        mesh.boundingSphere = BOUNDS.clone();
        mesh.castShadow = mat === skin;
        mesh.renderOrder = geo === l.decal ? 1 : 0;
        level.add(mesh);
      }
      this.lod.addLevel(level, LOD_AT[i], 0.1);
    });
    this.body.add(this.lod);

    for (const h of kit.halos) {
      for (const on of h.on === 'nozzle' ? this.nozzles : [this.bones[h.on]]) {
        const sprite = new THREE.Sprite(this.halo);
        sprite.position.set(...h.at);
        sprite.scale.setScalar(h.size);
        on.add(sprite);
      }
    }

    // The weapon is part of the right forearm, so raising the arm points it.
    const gunPlate = new THREE.MeshStandardMaterial({ color: finish.plate, roughness: 0.6, metalness: 0.4, flatShading: true });
    const gunDark = new THREE.MeshStandardMaterial({ color: finish.dark, roughness: 0.6, metalness: 0.5, flatShading: true });
    const gunSteel = new THREE.MeshStandardMaterial({ color: finish.steel, roughness: 0.32, metalness: 0.85, flatShading: true });
    this.owned.push(gunPlate, gunDark, gunSteel);
    this.gun = new ArmGun({ gun: this.gunMat, plate: gunPlate, dark: gunDark, steel: gunSteel }, true);
    this.gun.root.position.copy(GUN_AT);
    this.gun.root.rotation.x = -Math.PI / 2;
    this.gun.root.scale.setScalar(GUN_SCALE);
    this.finish = machine ? 1 : 0;
    this.farGun = new THREE.Mesh(farGunGeometry(this.finish, 'carbine') ?? new THREE.BufferGeometry(), farGunMaterial(this.finish));
    this.farGun.position.copy(GUN_AT);
    this.farGun.rotation.x = -Math.PI / 2;
    this.farGun.scale.setScalar(GUN_SCALE);
    this.farGun.visible = false;
    this.bones.foreArmR.add(this.farGun);
    this.vent.position.set(-0.1, -0.14, -0.02);
    this.bones.foreArmR.add(this.gun.root, this.vent);
    this.podMuzzle.position.set(...POD_MUZZLE);
    this.bones.pod.add(this.podMuzzle);
    this.bones.pod.rotation.x = 1.15;
    this.muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), MUZZLE.clone());
    this.muzzleFlash.visible = false;
    this.owned.push(this.muzzleFlash.geometry, this.muzzleFlash.material as THREE.Material);

    this.root.add(this.body);
    // The flash moves between the barrel and the pod, so it hangs on neither.
    this.root.add(this.muzzleFlash);

    if (ally) {
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 4), new THREE.MeshBasicMaterial({ color: look.visor }));
      chevron.rotation.x = Math.PI;
      chevron.position.y = 2.2;
      this.root.add(chevron);
      this.owned.push(chevron.geometry, chevron.material as THREE.Material);
    }
    this.mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: noticeMark(), depthTest: false, transparent: true }));
    this.mark.position.y = 2.45;
    this.mark.visible = false;
    this.root.add(this.mark);
    this.owned.push(this.mark.material);

    this.laserMat = new THREE.MeshBasicMaterial({
      color: '#ffd23f',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laser = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.laserMat);
    this.laser.visible = false;
    this.laser.frustumCulled = false;
    this.owned.push(this.laser.geometry, this.laserMat);
  }

  /**
   * The closest detail level the suit is drawn at. Above 0 the levels before it are
   * never drawn, so the card never holds them; the middle level then starts at once.
   */
  nearest(level: number): void {
    const levels = this.lod.levels;
    for (let i = 1; i < levels.length; i++) levels[i].distance = i <= level ? 0 : LOD_AT[i];
    levels.forEach((l, i) => (l.object.userData.neverDrawn = i < level));
  }

  /** Hold the suit at detail level `level` whatever the distance, or (-1) let distance decide again. */
  private holdLevel(level: number): void {
    if (level === this.heldLevel) return;
    this.heldLevel = level;
    this.lod.autoUpdate = level < 0;
    if (level >= 0) this.lod.levels.forEach((l, i) => (l.object.visible = i === level));
  }

  /** A foot came down this frame. */
  get footfall(): boolean {
    return this.anim.footfall;
  }

  /** A flinch when hit. */
  flinch(): void {
    this.anim.hit();
  }

  /** Blood (or crude) on the suit where a round struck at `at`, flying along `dir`. */
  wound(at: Vec3, dir: Vec3, damage: number): void {
    this.root.updateMatrixWorld(true);
    this.wounds.add(at, dir, damage);
  }

  fireFlash(): void {
    this.shot = 1;
    this.anim.shot();
    if (!this.shoulder) this.gun.fire();
  }

  /**
   * The pilot is torn apart: the body is gone at once. Returns the skeleton as
   * it stood this moment, so its parts can fly from where they were.
   */
  gib(): Skeleton {
    this.gibbed = true;
    this.root.visible = false;
    this.root.updateMatrixWorld(true);
    return this.bones;
  }

  /**
   * The pilot dies as a ragdoll: a copy of the body as it stands this moment
   * (wounds and all), with where every bone was and how fast it moved, for
   * the ragdoll to carry on from. This pilot's own model is hidden until it
   * respawns. `vel` stands in for the bones' speed before they have any.
   */
  corpse(team: number, vel: Vec3): CorpseParts {
    this.ragdolled = true;
    this.root.visible = false;
    this.root.updateMatrixWorld(true);
    const lights = this.lights.clone();
    const halo = this.halo.clone();
    const owned: { dispose(): void }[] = [lights, halo];
    const originals: THREE.Object3D[] = [];
    this.body.traverse((o) => originals.push(o));
    const body = this.body.clone(true);
    const copyOf = new Map<THREE.Object3D, THREE.Object3D>();
    let i = 0;
    body.traverse((o) => {
      copyOf.set(originals[i++], o);
      // The body lies where anyone may walk up to it: its detail follows the distance.
      if (o instanceof THREE.LOD) o.autoUpdate = true;
      if (o instanceof THREE.Sprite && o.material === this.halo) o.material = halo;
      if (!(o instanceof THREE.Mesh)) return;
      if (o.material === this.lights) o.material = lights;
      // Wounds are cleaned off this pilot at respawn; the body keeps its own.
      if (o.geometry instanceof DecalGeometry) {
        o.geometry = new THREE.BufferGeometry().copy(o.geometry);
        owned.push(o.geometry);
      }
    });
    // The copy's suit is moved by the copy's own bones, wherever the ragdoll throws them.
    const skeleton = new THREE.Skeleton(
      this.skeleton.bones.map((b) => copyOf.get(b) as THREE.Bone),
      this.skeleton.bones.map(() => new THREE.Matrix4()),
    );
    owned.push(skeleton);
    body.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      o.bind(skeleton, BIND);
      o.frustumCulled = false;
    });
    const bones = {} as Skeleton;
    const pose = {} as Record<BoneName, THREE.Matrix4>;
    const speed = {} as Record<BoneName, THREE.Vector3>;
    for (const b of BONES) {
      bones[b] = copyOf.get(this.bones[b])!;
      pose[b] = this.bones[b].matrixWorld.clone();
      speed[b] = this.tracked ? this.boneVel[b].clone() : new THREE.Vector3(vel.x, vel.y, vel.z);
    }
    return {
      body,
      bones,
      pose,
      vel: speed,
      flames: this.flames.map((f) => copyOf.get(f)!),
      lights,
      lightGain: this.glowBoost,
      halo,
      haloOpacity: this.haloOpacity,
      flicker: this.pulse > 0,
      team,
      owned,
    };
  }

  /** Which way the body falls when it goes down: its back, flat on the ground. */
  fallDir(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  /** Pop the "!" over the head. */
  notice(): void {
    this.noticed = 0.9;
  }

  /** World position of the muzzle in use (the arm's barrel or the shoulder pod), as of the last update. */
  muzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    return (this.shoulder ? this.podMuzzle : this.gun.muzzle).getWorldPosition(out);
  }

  /** Where the arm's housing lets off steam. */
  ventWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.vent.getWorldPosition(out);
  }

  /**
   * Show the marksman's aiming laser from the muzzle to `end`. `charge` runs 0..1
   * over the wind-up; once `locked` the beam turns red and thicker and stops tracking.
   */
  setLaser(charge: number, locked: boolean, end: Vec3 | null): void {
    const on = charge > 0 && end !== null && this.dead < 0;
    this.laser.visible = on;
    if (!on) return;
    this.muzzleWorld(tmp);
    const len = Math.hypot(end.x - tmp.x, end.y - tmp.y, end.z - tmp.z);
    const width = locked ? 0.07 : 0.025;
    this.laser.position.set((tmp.x + end.x) / 2, (tmp.y + end.y) / 2, (tmp.z + end.z) / 2);
    this.laser.lookAt(end.x, end.y, end.z);
    this.laser.scale.set(width, width, len);
    this.laserMat.color.set(locked ? '#ff3b2f' : '#ffd23f');
    this.laserMat.opacity = locked ? 0.95 : 0.35 + charge * 0.4;
  }

  /**
   * `raise` (0..1) lifts the arm to point its weapon; `show` hides the model in
   * first person while everything else keeps animating (`shadow`: all but its shadow).
   */
  update(dt: number, a: Actor, pos: Vec3, show: boolean, raise: number, shadow = false): void {
    this.root.userData.unseen = shadow && !show && a.alive;
    // Only the player's own shadow: never so close-up a build that it costs, never so coarse that it shows.
    this.holdLevel(shadow && !show ? MID : -1);
    const s = a.p;
    if (a.loadout[a.weapon] !== this.weapon) {
      this.weapon = a.loadout[a.weapon];
      this.shoulder = WEAPONS[this.weapon]?.mount === 'shoulder';
    }
    // The pod swings up or folds away in a moment, not in a frame.
    this.podUp = damp(this.podUp, this.shoulder && a.alive ? 1 : 0, 9, dt);

    this.root.position.set(pos.x, pos.y, pos.z);
    const speed = lenH(s.vel);
    let turnRate = 0;
    if (!a.alive) {
      if (this.dead < 0) this.dead = 0;
      this.dead += dt;
      this.mark.visible = false;
      this.laser.visible = false;
      this.muzzleFlash.visible = false;
      // Lie there, then clear away.
      this.root.visible = this.dead < 2.4 && !this.gibbed && !this.ragdolled;
    } else {
      if (this.dead >= 0) {
        this.dead = -1;
        this.gibbed = false;
        this.ragdolled = false;
        this.tracked = false;
        this.wounds.clear();
        this.heading = s.yaw;
      }
      this.root.visible = show || shadow;
      // Face where the pilot looks, except when momentum decides (wallrun, slide).
      let facing = s.yaw;
      if ((s.wallrun.active || s.sliding) && speed > 1 && raise < 0.5) facing = Math.atan2(-s.vel.x, -s.vel.z);
      const turn = Math.atan2(Math.sin(facing - this.heading), Math.cos(facing - this.heading));
      const step = turn * (1 - Math.exp(-18 * dt));
      this.heading += step;
      turnRate = dt > 0 ? step / dt : 0;
      this.root.rotation.y = this.heading;
    }

    this.anim.update(dt, {
      s,
      alive: a.alive,
      speed,
      fwd: -(s.vel.x * Math.sin(this.heading) + s.vel.z * Math.cos(this.heading)),
      side: s.vel.x * Math.cos(this.heading) - s.vel.z * Math.sin(this.heading),
      turnRate,
      lookYaw: Math.atan2(Math.sin(s.yaw - this.heading), Math.cos(s.yaw - this.heading)),
      aimPitch: s.pitch + a.punchPitch,
      raise,
      shoulder: this.shoulder,
      podUp: this.podUp,
      venting: a.reload > 0 && !this.shoulder,
    });
    // The pod tips back to take new rockets.
    const reloadTip = a.reload > 0 && this.shoulder ? 0.45 : 0;
    this.bones.pod.rotation.x = damp(this.bones.pod.rotation.x, this.anim.podPitch + reloadTip * this.podUp, 16, dt);
    this.poseMount();

    // Suit lights: Z.E.R.O optics breathe; every light dies with its pilot.
    this.glowT += dt;
    this.lightLevel = damp(this.lightLevel, a.alive ? 1 : 0, a.alive ? 6 : 2.5, dt);
    const level = this.lightLevel * (1 - this.pulse + this.pulse * (0.5 + 0.5 * Math.sin(this.glowT * 2.2)));
    this.lights.color.setScalar(this.glowBoost * (0.08 + 0.92 * level));
    // Halos carry the lights at range; close up the lights carry themselves, and a halo would only fog the face.
    this.halo.opacity = this.haloOpacity * level * HALO_AT[this.lod.getCurrentLevel()];
    // The barrel reshapes itself for each weapon, and draws in while the pod is up.
    this.gun.update(dt, this.shoulder ? 'none' : this.weapon);
    // Far off (the suit's last detail level), its two dozen moving parts give way to
    // one still copy, without a shadow: a single draw instead of four dozen.
    const steady = this.heldLevel < 0 && this.lod.getCurrentLevel() === LOD_AT.length - 1 ? this.gun.steady : null;
    const far = steady === null ? null : farGunGeometry(this.finish, steady);
    if (far) this.farGun.geometry = far;
    this.farGun.visible = far !== null;
    this.gun.root.visible = far === null;

    // The jets fire to jump, and drive a slide or a wallrun along with a longer, tighter flame.
    const boost = a.alive && !s.thrusting && (s.sliding || s.wallrun.active) && speed > 2;
    const jets = a.alive && (s.thrusting || boost);
    if (jets) this.aimNozzles(dt, s, boost);
    for (const flame of this.flames) {
      flame.visible = jets;
      if (!jets) continue;
      const k = this.flameSize * (boost ? 0.85 : 1);
      flame.scale.set(k, k * (boost ? 1.45 : 1) * (0.85 + Math.random() * 0.35), k);
    }

    if (a.alive) {
      this.shot = Math.max(0, this.shot - dt * 16);
      this.muzzleFlash.visible = this.shot > 0;
      if (this.shot > 0) {
        this.root.updateMatrixWorld(true);
        this.root.worldToLocal(this.muzzleWorld(this.muzzleFlash.position));
        this.muzzleFlash.scale.setScalar((0.6 + this.shot * 0.9) * (this.shoulder ? 1.5 : 1));
        this.muzzleFlash.rotation.y = Math.random() * 6.28;
        (this.muzzleFlash.material as THREE.MeshBasicMaterial).opacity = this.shot;
      }

      this.noticed = Math.max(0, this.noticed - dt);
      this.mark.visible = this.noticed > 0;
      if (this.noticed > 0) {
        // Pop in big, settle, then shrink away.
        const age = 0.9 - this.noticed;
        const pop = age < 0.12 ? 0.5 + (age / 0.12) * 0.9 : 1.4 - Math.min(0.4, (age - 0.12) * 4);
        this.mark.scale.setScalar(0.55 * pop * Math.min(1, this.noticed * 6));
      }
      if (dt > 0) this.track(dt);
    }
  }

  /**
   * Swings the nozzles so the jets push the way the pilot is going: straight
   * down for a jump; back along the ground in a slide; back, down and a little
   * away from the wall on a wallrun, so the thrust holds the pilot to it. Each
   * bell turns at most MAX_GIMBAL on its ball joint and eases there.
   */
  private aimNozzles(dt: number, s: PlayerState, boost: boolean): void {
    if (boost) {
      const h = Math.hypot(s.vel.x, s.vel.z) || 1;
      const bx = -s.vel.x / h;
      const bz = -s.vel.z / h;
      // Away from the wall: the opposite of the side it is on, across the way the pilot runs.
      const k = s.sliding ? 0 : -0.3 * s.wallrun.side;
      aim.set(bx + k * bz, s.sliding ? -0.12 : -0.55, bz - k * bx).normalize();
      // From the world into the chest's own space.
      aim.applyQuaternion(this.bones.chest.getWorldQuaternion(qB).invert());
    } else {
      aim.copy(DOWN);
    }
    qA.setFromUnitVectors(DOWN, aim);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(qA.w)));
    if (angle > MAX_GIMBAL) qA.copy(qB.identity().slerp(qA, MAX_GIMBAL / angle));
    const ease = 1 - Math.exp(-10 * dt);
    for (const n of this.nozzles) n.quaternion.slerp(qA, ease);
  }

  /** Turns the lift arm, hangs the launcher on its trunnion, and runs the ram between bracket and arm. */
  private poseMount(): void {
    const a = STOWED + (RAISED - STOWED) * this.podUp;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    this.mount.boom.rotation.x = a;
    this.bones.pod.position.set(POD_X, PIVOT[1] + BOOM * c, PIVOT[2] + BOOM * sn);
    tmp.set(...RAM_BASE);
    tmp2.set(PIVOT[0] + RAM_AT[0], PIVOT[1] + RAM_AT[1] * c - RAM_AT[2] * sn, PIVOT[2] + RAM_AT[1] * sn + RAM_AT[2] * c);
    this.mount.rod.position.copy(tmp2);
    const dir = tmp2.sub(tmp).normalize();
    this.mount.ram.quaternion.setFromUnitVectors(UP, dir);
    this.mount.rod.quaternion.setFromUnitVectors(UP, dir.negate());
  }

  /** Note where every bone is, and how fast it got there, for a ragdoll to carry on from. */
  private track(dt: number): void {
    this.root.updateMatrixWorld(true);
    for (const b of BONES) {
      tmp.setFromMatrixPosition(this.bones[b].matrixWorld);
      if (this.tracked) this.boneVel[b].subVectors(tmp, this.boneAt[b]).divideScalar(dt).clampLength(0, 30);
      this.boneAt[b].copy(tmp);
    }
    this.tracked = true;
  }

  dispose(): void {
    // The suit's geometry is shared by every pilot of the team; only this pilot's own things go.
    for (const o of this.owned) o.dispose();
    this.wounds.clear();
    this.gun.dispose();
  }
}
