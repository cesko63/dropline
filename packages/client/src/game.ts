import * as THREE from 'three';
import {
  BOTS,
  COMBAT,
  FRAME_LIST,
  MatchTally,
  MODE_NAMES,
  buildNav,
  findPath,
  nodeX,
  nodeZ,
  NET,
  PROJECTILES,
  TICK_DT,
  WEAPONS,
  createMatch,
  firstHumanId,
  ZONE_CONTESTED,
  ZONE_EMPTY,
  eyeOf,
  frameIndex,
  frameOf,
  lerp,
  stepMatch,
  v3,
  viewOrigin,
  weaponOf,
  type Actor,
  type CollisionWorld,
  type GameMode,
  type InputCmd,
  type MapData,
  type MatchEvent,
  type MatchInfo,
  type MatchRecord,
  type MatchState,
  type Mech,
  type MechAbility,
  type PlayerState,
  type Vec3,
} from '@dropline/shared';
import { Ambience } from './audio/ambience';
import { PilotFoley } from './audio/pilotFoley';
import { Sfx } from './audio/sfx';
import { ZoneView } from './render/zoneView';
import { SurfaceSounds, type Surface } from './audio/surfaces';
import { CameraRig } from './camera/cameraRig';
import { ACTIONS, codeLabel, type Action } from './input/bindings';
import { Input, PAD_START } from './input/input';
import type { Connection } from './net/connection';
import { Avatar, TEAM_LOOK } from './render/avatar';
import { suitSkin } from './render/pilot/suits';
import { Effects, type Muzzle, type Surfaces } from './render/effects';
import { Blobs } from './render/fx/blobs';
import { buildMapMeshes } from './render/mapMesh';
import { ALLY_ZONE, ENEMY_ZONE, MechAvatar } from './render/mechAvatar';
import { Ragdolls } from './render/pilot/ragdoll';
import { stainMaterials } from './render/pilot/wounds';
import { AutoResolution, QUALITY } from './render/quality';
import { undoToneCurve, type Look } from './render/look';
import { Pipeline } from './render/pipeline';
import { createEnvironment, type Environment } from './render/scene';
import { Viewmodel } from './render/viewmodel';
import type { World } from './render/world/world';
import type { LoadoutStore } from './settings/loadout';
import { verticalFov, type Settings, type SettingsStore } from './settings/settings';
import { Coach, DEATH_TIPS, deathTipKey } from './ui/coach';
import { Hud } from './ui/hud';

/** Longest frame the simulation will try to catch up on, seconds. */
const MAX_FRAME = 0.1;
/** Seconds a pilot keeps the arm raised after firing. */
const RAISE_HOLD = 1.6;
const OWN_TRACER = '#ffe2b0';
const IMPACT_SPARK = '#ffcf8a';
const CRIT_SPARK = '#ffd23f';
/** A scrap of surface for warming the stain shaders on (`compile`). */
const STAIN_PROBE = new THREE.PlaneGeometry(0.01, 0.01);
/** Ids for rockets drawn from prediction, well clear of the server's own. */
const LOCAL_ROCKETS = 1_000_000;
/** Points short of the score limit at which a side is close to winning: the HUD says so and the final-moments music starts. */
const NEAR_WIN = 10;
/** Seconds a practice match must have been played to be counted on the stats page. */
const MIN_RECORDED = 5;
/** Mechs farther off than this are not heard idling: their footfalls and guns carry, their reactors do not. */
const MECH_HEARD_WITHIN = 30;
/** Meters within which another pilot's jump in the air throws its blast into the world; past it, a few pixels. */
const JET_KICK_SEEN = 60;

/**
 * Where an event comes from. Offline everything is `sim`. Online the player's
 * own pilot is `predicted` (shown the moment the key goes down) and the rest
 * is the `server`'s word, a little later.
 */
type EventSource = 'sim' | 'predicted' | 'server';

/** What a kill is credited to in the feed: a weapon, a rocket, or the mech itself. */
function killLabel(weapon: string): string {
  if (weapon in WEAPONS) return WEAPONS[weapon].short;
  if (weapon in PROJECTILES) return PROJECTILES[weapon].name;
  if (weapon === 'crush') return 'MECH DROP';
  if (weapon === 'ram') return 'RAMMED';
  if (weapon === 'stomp') return 'STOMPED';
  return 'FELL';
}

/** A pilot's own guns leave a body; a mech's guns, rockets and a mech's weight tear it apart. */
function tearsApart(weapon: string): boolean {
  return weapon !== '' && WEAPONS[weapon]?.mount !== 'arm';
}

export interface GameOptions {
  seed: number;
  /** Debug view: bot states over their heads. */
  qa: boolean;
  /** Mech meter everyone starts with, 0..1 (`?meter=1` to try the mech at once). */
  startMeter: number;
  /** Open the connection details as soon as a server is joined (`?net=1`). */
  netDebug: boolean;
  settings: SettingsStore;
  /** The hangar's picks: the side, and the mech frame the next call brings down. */
  loadout: LoadoutStore;
  /** Throw from a frame three seconds into the match, once, to test the error card (`?fail=frame`). */
  failFrame?: boolean;
  /** Show frame time, draw calls and triangles in a corner (`?perf=1`). */
  perf?: boolean;
  /** Draw in high range with this look (`?look=new`, see render/look.ts); null draws straight to the screen. */
  look?: Look | null;
  /** Makes the map that draws itself, where there is one for the look. */
  place?: World | null;
  renderer: THREE.WebGLRenderer;
}

/** How far the aim slowdown reaches around an enemy's chest, meters, and how far away it still works. */
const ASSIST_RADIUS = 0.9;
const ASSIST_RANGE = 70;
/** The tightest field of view multiplier aiming reaches over the shoulder, before a scope takes the view in. */
const OUTSIDE_ZOOM = 0.72;

/** Carries a case from the arm's view into the world. */
const caseP = new THREE.Vector3();
const caseV = new THREE.Vector3();
const caseQ = new THREE.Quaternion();

export class Game {
  readonly input: Input;
  readonly rig = new CameraRig();
  readonly sfx = new Sfx();
  match!: MatchState;
  /** Automated checks set this and call `frame` themselves, to step the game at will. */
  manual = false;
  /** The player took control or let go of it (paused, opened the menu). */
  onPlayingChange: (playing: boolean) => void = () => {};
  /** Once a frame while the player is not in control: the start screen reads the pad here. */
  onMenuFrame: (dt: number) => void = () => {};
  /** The player switched between keyboard and pad, or rebound something: printed keys must follow. */
  onKeysChange: () => void = () => {};
  /** A frame threw: the loop has stopped until `recover` is called. */
  onCrash: (err: unknown) => void = () => {};
  /** The graphics card dropped the picture; it does not come back without a reload. */
  onContextLost: () => void = () => {};
  /** A practice match that was played ended or was left: what the player did in it, for the stats page. */
  onRecord: (r: MatchRecord) => void = () => {};
  /** The practice match's numbers; null online, or once handed on. */
  private tally: MatchTally | null = null;
  private crashed = false;
  private failFrame: boolean;
  private readonly autoRes = new AutoResolution();
  /** What the `?perf=1` readout adds up over half a second; null when it is off. */
  private perf: { time: number; frames: number; work: number; worst: number } | null;
  private readonly settings: SettingsStore;
  private readonly loadout: LoadoutStore;
  /** Screen shake is scaled by this (the comfort setting). */
  private shakeScale = 1;
  private readonly renderer: THREE.WebGLRenderer;
  /** The high-range picture, when a look asks for it; null draws straight to the screen. */
  private readonly pipeline: Pipeline | null;
  /** The map drawing itself, or null when it is drawn as its boxes. */
  private readonly place: World | null;
  private blobs: Blobs | null = null;
  private readonly scene = new THREE.Scene();
  private readonly env: Environment;
  private readonly fx: Effects;
  private readonly ragdolls: Ragdolls;
  private readonly viewmodel = new Viewmodel();
  private readonly hud = new Hud();
  private readonly coach: Coach;
  /** Meters the player has covered on foot this life, for the first lesson. */
  private moved = 0;
  private avatars: Avatar[] = [];
  private foley: PilotFoley[] = [];
  private readonly ambience: Ambience;
  private readonly surfaces: SurfaceSounds;
  private mechAvatars: MechAvatar[] = [];
  private prev: Vec3[] = [];
  private drawn: Vec3[] = [];
  private mechPrev: Vec3[] = [];
  private mechDrawn: Vec3[] = [];
  /** Mechs that are never drawn, kept so their shaders stay made (`compile`). */
  private readonly spares: MechAvatar[] = [];
  /**
   * Whether the card has finished the shaders `compile` started. Until then the
   * characters are left out of the frame: drawn before their shader was done, the
   * frame waited for it (the suits' take about a second), and the start screen froze.
   */
  private shadersDone = false;
  private raise: number[] = [];
  /** The way the last blow to each pilot came, for the body it tears apart. */
  private hitDir: THREE.Vector3[] = [];
  /** Where the last blow to each pilot landed, and its damage: the push the ragdoll takes. */
  private hitAt: THREE.Vector3[] = [];
  private hitPower: number[] = [];
  private readonly cmds: InputCmd[] = [];
  /** The line to the server while playing online, else null. */
  private conn: Connection | null = null;
  /** Actor id of the player's own pilot. */
  private meId = 0;
  /** The side the player fights for offline (picked in the hangar): 0 the Corps, 1 Z.E.R.O. */
  side = 0;
  /** How offline matches are played (picked on the start screen). */
  mode: GameMode = 'skirmish';
  /** Rockets fired from prediction that the server has not announced yet, oldest first. */
  private readonly ownRockets: number[] = [];
  /** Server rocket id to the id it is drawn under, for those that were predicted. */
  private readonly rocketAlias = new Map<number, number>();
  private nextRocket = LOCAL_ROCKETS;
  /** When the match ended (milliseconds), for the countdown to the next one online. */
  private endedAt = 0;
  /** The player has taken control in this match; until then the start screen's menu theme plays. */
  private deployed = false;
  /** How far this match's music has got: nothing yet, the spawn theme, final moments, the end. */
  private musicStage: 'none' | 'spawn' | 'final' | 'end' = 'none';
  /** The side last ahead on score (-1 before anyone was), and the sides already told they are close to winning. */
  private leader = -1;
  private nearWin = [false, false];
  /** Hold the zone: who held the zone at the last change, for the callouts. */
  private zoneHolder = ZONE_EMPTY;
  private readonly zoneView = new ZoneView();
  /** Whether the line to the server was up last frame, for its sound. */
  private linkUp = true;
  private accumulator = 0;
  private lastTime = 0;
  private pendingEvents = 0;
  private seed: number;
  private readonly startMeter: number;
  private netDebug: boolean;
  /** Seconds since dashing mechs last threw thruster wash. */
  private smokeT = 0;
  /** Where a wreck's fires sit, filled each frame. */
  private readonly burn = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly tmp = new THREE.Vector3();
  /**
   * The player's own barrel as it shows in the world, through this frame's view
   * (the arm is drawn with a lens of its own), for streaks that leave it.
   */
  private readonly ownMuzzle: Muzzle = {
    muzzleWorld: (out) => {
      this.rig.camera.updateMatrixWorld();
      return this.viewmodel.muzzleWorld(this.rig.camera, out);
    },
  };
  private readonly woundAt = new THREE.Vector3();
  /** Where the death camera looks from: the player's own body as it falls. */
  private readonly deathCam = v3();
  private readonly eye = v3();
  private readonly aim = v3();
  private readonly at = v3();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly world: CollisionWorld,
    private readonly map: MapData,
    options: GameOptions,
  ) {
    const look = options.look ?? null;
    this.renderer = options.renderer;
    this.pipeline = look && new Pipeline(this.renderer, look);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLost();
    });
    this.failFrame = options.failFrame ?? false;
    this.perf = options.perf ? { time: 0, frames: 0, work: 0, worst: 0 } : null;
    // Draw calls are counted over the whole frame (the world, its shadows and the arms), not per render.
    this.renderer.info.autoReset = false;
    this.place = options.place ?? null;
    this.env = createEnvironment(this.scene, map.env && { ...map.env, ...look?.env, ...this.place?.env }, look?.sky);
    // The fog's colour is the one to see at the end: here it still goes through the tone curve.
    if (look) undoToneCurve(this.scene.fog!.color, look.graded ? look.exposure * 0.55 : look.exposure);
    const place = this.place;
    const surfaces: Surfaces = place ? { castRay: (o, d, max) => world.castRay(o, d, max), drawn: (p, n) => place.touch(p, n) } : world;
    if (place) {
      this.pipeline!.setWorld(place);
      this.env.sky.visible = false;
      this.scene.add(place.group);
      // It has air of its own, and its own shadow: the sun's other one is left to what moves.
      this.scene.fog = null;
      this.env.moving(44);
      this.blobs = new Blobs(surfaces, 32);
      this.scene.add(this.blobs.mesh);
    } else this.scene.add(buildMapMeshes(map, this.renderer));
    this.fx = new Effects(this.scene, this.env, surfaces, place ? 5 : 2);
    this.scene.add(this.zoneView.root);
    this.viewmodel.useEnvironment(this.renderer);
    // A case the arm threw has left the player's view: it carries on in the world,
    // from the eye's space into the world's, with the player's own speed.
    this.viewmodel.onCaseOut = (kind, side, p, v, q, heat) => {
      const cam = this.rig.camera;
      cam.updateMatrixWorld();
      cam.getWorldQuaternion(caseQ);
      const vel = this.me.p.vel;
      caseP.copy(p).applyMatrix4(cam.matrixWorld);
      caseV.copy(v).applyQuaternion(caseQ);
      caseV.x += vel.x;
      caseV.y += vel.y;
      caseV.z += vel.z;
      this.fx.casing(kind, side, caseP, caseV, caseQ.multiply(q), heat);
    };
    // The suits' shader is the biggest (over a second on the card): started on now,
    // it is done by the time the rest of the game is set up, not a second after.
    if (this.pipeline) {
      for (const team of [0, 1]) {
        const probe = new Avatar(team, false);
        // The suit alone (its gun's own materials would be made twice): the rest is started on with everything else (`compile`).
        const skin = suitSkin(team);
        const early = new THREE.Group();
        probe.root.traverse((o) => {
          if ((o as THREE.Mesh).material === skin) early.add(o.clone(false));
        });
        this.pipeline.warmEarly(early, this.scene, this.rig.camera);
        probe.dispose();
      }
    }
    if (look) {
      this.fx.setGains(look.gains.fire, look.gains.smoke);
      this.viewmodel.setLightGain(look.gains.arm);
    }
    this.ragdolls = new Ragdolls(this.scene, map.boxes, {
      settled: (at, team) => this.fx.bleedOut(at, team),
      jet: (at, dir, burst) => {
        this.fx.runawayJet(at, dir, burst);
        if (burst && Math.random() < 0.5) this.sfx.jetIgnite(at);
      },
      jetOut: (at) => this.fx.jetOut(at),
    });
    this.surfaces = new SurfaceSounds(map, world);
    this.ambience = new Ambience(this.sfx, world, map.ambience ?? []);
    this.hud.debug = options.qa;
    this.seed = options.seed;
    this.startMeter = options.startMeter;
    this.netDebug = options.netDebug;

    this.settings = options.settings;
    this.loadout = options.loadout;
    this.coach = new Coach(this.settings.value.learned);
    this.coach.onLearn = (id) => {
      if (this.coach.current?.id === id) {
        this.hud.setCoach('', true);
        this.sfx.coachDone();
      }
      this.settings.set({ learned: [...this.settings.value.learned, id] });
    };
    this.input = new Input(canvas, this.settings.value);
    this.input.onPlayingChange = (playing) => {
      this.hud.showOverlay(!playing);
      if (!playing) this.input.resetToggles();
      this.onPlayingChange(playing);
    };
    this.input.onDeviceChange = (device) => {
      document.body.classList.toggle('pad', device === 'pad');
      this.keysChanged();
    };
    this.input.onLockError = () => this.hud.showLockError();
    this.hud.keyOf = (a, fallback) => this.keyOf(a, fallback);
    document.addEventListener('visibilitychange', () => this.sfx.setPaused(this.paused, document.hidden));
    this.settings.listen((s) => this.apply(s));

    this.newMatch();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** The local player. */
  get me(): Actor {
    return this.match.actors[this.meId];
  }

  /** True while the match being played is the server's. */
  get online(): boolean {
    return this.conn !== null;
  }

  /**
   * Hand control to the player and start the sound. On a pad it starts at once;
   * with a mouse it has to come from a click or a key press, which the browser
   * needs to capture the mouse (and to go fullscreen, if that is set).
   */
  resume(): void {
    this.sfx.unlock();
    if (this.input.device === 'pad') {
      this.input.setPadPlaying(true);
      return;
    }
    if (this.settings.value.fullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
    void this.input.lock();
  }

  /** Let go of the controls: the start screen comes up (offline the match waits). */
  pause(): void {
    this.input.setPadPlaying(false);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /**
   * The button or key for an action on the device in use: the pad's while one is
   * used, else the keyboard's. An action with no pad button shows its key, unless
   * `fallback` is false.
   */
  keyOf(a: Action, fallback = true): string {
    const fixed = ACTIONS[a].fixed;
    const s = this.settings.value;
    const keys = fixed ? ACTIONS[a].keys : s.keys[a];
    const pad = fixed ? ACTIONS[a].pad : s.pad[a];
    const code = this.input.device === 'pad' ? (pad[0] ?? (fallback ? keys[0] : undefined)) : keys[0];
    return code ? codeLabel(code) : '';
  }

  private keysChanged(): void {
    this.hud.refreshKeys();
    // A coaching line for the keyboard reads differently on a pad.
    const lesson = this.coach.current;
    if (lesson) this.hud.setCoach(lesson.text[this.input.device === 'pad' ? 1 : 0]);
    this.onKeysChange();
  }

  /** Settings changed (or were just loaded): everything they reach follows at once. */
  private apply(s: Settings): void {
    this.input.setSettings(s);
    this.rig.baseFov = verticalFov(s.fov);
    this.viewmodel.setFov(this.rig.baseFov);
    this.rig.calm = s.reduceMotion;
    this.place?.calm(s.reduceMotion);
    this.shakeScale = s.shake;
    this.sfx.setVolume(s.volume, s.muted);
    this.sfx.music.setVolume(s.musicVolume);
    this.hud.setMuted(s.muted);
    this.hud.setDisplay(s.showFps, s.hudScale);
    this.applyQuality(s);
    this.coach.enabled = s.tips;
    // "Show every tip again" empties the list.
    if (s.learned.length === 0) this.coach.forget();
    this.keysChanged();
  }

  /** The graphics setting: shadows and how sharp the picture may get. */
  private applyQuality(s: Settings): void {
    const q = QUALITY[s.graphics];
    const sun = this.env.sun;
    const shadows = q.shadowSize > 0;
    if (shadows !== this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = shadows;
      // Every lit material has to be built again with or without shadows.
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
      });
    }
    if (shadows && sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    this.pipeline?.setQuality(q);
    for (const avatar of [...this.avatars, ...this.mechAvatars]) avatar.nearest(q.nearestSuit);
    this.viewmodel.setDetail(q.armDetail);
    this.fx.setCasingRest(q.casingRest);
    if (!s.autoResolution) this.autoRes.reset();
    this.resize();
  }

  /** Shake the view by the comfort setting, and the pad by the same amount. */
  private shake(amount: number): void {
    if (amount <= 0) return;
    this.rig.shake(amount * this.shakeScale);
    this.input.rumble(amount, amount * 0.6, 120 + 260 * amount);
  }

  get state(): PlayerState {
    return this.me.p;
  }

  /**
   * Offline the match stands still while the start screen is up. Online nothing
   * pauses it: the menu is only on this player's screen and their pilot stays
   * in the world.
   */
  get paused(): boolean {
    return !this.conn && !this.input.playing && !this.input.override;
  }

  /** Start a fresh offline match; each one gets the next seed, so no two play out the same. */
  newMatch(): void {
    this.recordPractice();
    this.conn = null;
    const opts = { seed: this.seed++, startMeter: this.startMeter, humanTeam: this.side, mode: this.mode };
    const m = createMatch(this.map, this.world, opts);
    this.tally = new MatchTally(m.actors.length);
    this.show(m, firstHumanId(opts));
  }

  /**
   * Hand on the practice match's numbers once: when it ends, when the player
   * leaves it, or when the page closes. A match never played (only shown
   * behind the start screen) is not counted.
   */
  recordPractice(): void {
    const t = this.tally;
    const m = this.match;
    if (!t || this.conn || m.time < MIN_RECORDED) return;
    this.tally = null;
    const me = this.me;
    this.onRecord({
      kind: 'match',
      mode: 'offline',
      game: m.zone ? 'zone' : 'skirmish',
      at: new Date().toISOString(),
      map: this.map.name,
      seconds: Math.round(m.time),
      score: [...m.score],
      winner: m.over ? m.winner : -1,
      humans: 1,
      players: [{ pid: '', name: me.name, team: me.team, joined: 0, left: Math.round(m.time), stayed: m.over, reconnects: 0, tally: t.take(me.id) }],
    });
  }

  /**
   * Play the server's match: `conn` has been welcomed and holds this client's
   * copy of it. Called again when the next match starts or after a reconnect.
   */
  goOnline(conn: Connection): void {
    this.recordPractice();
    this.tally = null;
    this.conn = conn;
    this.show(conn.net.match, conn.net.me);
    this.hud.setEndHint('');
    // Online the modes take turns: say which one this match is.
    const mode = conn.info?.mode ?? 'skirmish';
    this.hud.showCallout(MODE_NAMES[mode].toUpperCase(), mode === 'zone' ? 'Only the zone scores' : 'Kills score', 'good');
    if (this.netDebug) this.hud.showNetDebug();
    this.netDebug = false;
  }

  /** Someone joined or left: say so in the feed. */
  rosterChanged(before: MatchInfo, now: MatchInfo): void {
    now.seats.forEach((seat, i) => {
      const was = before.seats[i];
      if (!was || i === this.meId) return;
      const ally = seat.team === this.me.team;
      if (was.bot && !seat.bot) this.hud.addNote(seat.name, 'JOINED', ally);
      else if (!was.bot && seat.bot) this.hud.addNote(was.name, 'LEFT', ally);
    });
  }

  /** Put a match on screen: models for everyone in it, a clean HUD, the view on the player's pilot. */
  private show(match: MatchState, meId: number): void {
    for (const avatar of this.avatars) {
      this.scene.remove(avatar.root, avatar.laser);
      avatar.dispose();
    }
    for (const avatar of this.mechAvatars) {
      this.scene.remove(avatar.root);
      avatar.dispose();
    }
    this.match = match;
    this.meId = meId;
    this.cmds.length = 0;
    this.ownRockets.length = 0;
    this.rocketAlias.clear();
    this.hud.setEndHint('{confirm} · PLAY AGAIN');
    this.hud.setOnline(this.conn !== null);
    const me = this.me;
    this.viewmodel.setTeam(me.team);
    this.avatars = this.match.actors.map((a) => new Avatar(a.team, a.team === me.team && a !== me, a.id));
    for (const [i, avatar] of this.avatars.entries()) {
      avatar.nearest(QUALITY[this.settings.value.graphics].nearestSuit);
      this.scene.add(avatar.root, avatar.laser);
      // Spent cases: the player's own always (in third person), other pilots' only close by (quality.casingRange).
      avatar.onEject = (kind, side, p, v, q, heat) => {
        if (i !== this.meId && p.distanceTo(this.rig.camera.position) > QUALITY[this.settings.value.graphics].casingRange) return;
        this.fx.casing(kind, side, p, v, q, heat);
      };
      avatar.onJetKick = (at, dir) => {
        if (i === this.meId) this.viewmodel.jetKick();
        else if (at.distanceTo(this.rig.camera.position) > JET_KICK_SEEN) return;
        this.fx.jetKick(at, dir);
      };
    }
    this.foley = this.match.actors.map((a) => new PilotFoley(this.sfx, this.surfaces, a.id));
    this.mechAvatars = this.match.mechs.map((k) => new MechAvatar(k.team, k.team === me.team, frameOf(k)));
    for (const avatar of this.mechAvatars) {
      avatar.nearest(QUALITY[this.settings.value.graphics].nearestSuit);
      this.scene.add(avatar.root);
    }
    this.prev = this.match.actors.map((a) => ({ ...a.p.pos }));
    this.drawn = this.match.actors.map((a) => ({ ...a.p.pos }));
    this.mechPrev = this.match.mechs.map((k) => ({ ...k.pos }));
    this.mechDrawn = this.match.mechs.map((k) => ({ ...k.pos }));
    this.raise = this.match.actors.map(() => 0);
    this.hitDir = this.match.actors.map(() => new THREE.Vector3(0, 1, 0));
    this.hitAt = this.match.actors.map(() => new THREE.Vector3());
    this.hitPower = this.match.actors.map(() => 0);
    this.fx.clear();
    this.ragdolls.clear();
    this.hud.reset(this.match, me);
    this.deployed = this.input.playing;
    this.musicStage = 'none';
    this.leader = -1;
    this.nearWin = [false, false];
    this.zoneHolder = ZONE_EMPTY;
    this.input.yaw = me.p.yaw;
    this.input.pitch = 0;
    this.input.weapon = -1;
    this.input.resetToggles();
    this.accumulator = 0;
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cap = QUALITY[this.settings.value.graphics].maxPixelRatio;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap) * this.autoRes.scale);
    this.renderer.setSize(w, h, false);
    this.rig.resize(w / h);
    this.viewmodel.resize(w / h);
    this.pipeline?.resize();
  }

  start(): void {
    this.lastTime = performance.now();
    const loop = (now: number): void => {
      // A frame that throws stops the loop instead of failing every frame after it.
      if (!this.manual && !this.crashed) {
        // The frame's time can start before `start` ran when start-up held the page: never step back.
        const real = Math.max(0, (now - this.lastTime) / 1000);
        try {
          const t = performance.now();
          this.frame(Math.min(MAX_FRAME, real));
          this.measure(real, performance.now() - t);
        } catch (err) {
          this.crashed = true;
          this.pause();
          this.onCrash(err);
        }
      }
      this.lastTime = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** One-press actions that are not part of the simulation's input. */
  private handleKeys(): void {
    const input = this.input;
    const me = this.me;
    if (input.consume('toggleView')) this.rig.thirdPerson = !this.rig.thirdPerson;
    if (input.consume('swapShoulder')) this.rig.shoulder = -this.rig.shoulder;
    if (input.consume('mute')) this.settings.set({ muted: !this.settings.value.muted });
    if (input.consume('netDebug')) this.hud.toggleNet();
    if (input.consume('nextFrame')) this.nextFrame();
    // Online the server starts the next match by itself.
    if (this.match.over && !this.conn && input.consume('confirm')) this.newMatch();
    const keys = [input.consume('weapon1'), input.consume('weapon2'), input.consume('weapon3'), input.consume('weapon4')];
    const step = (input.consume('nextWeapon') ? 1 : 0) + input.takeWheel();
    // The mech has one weapon; the pilot's choice waits for them outside.
    if (me.inMech) return;
    const slots = me.loadout.length;
    const wanted = input.weapon >= 0 ? input.weapon : me.weapon;
    keys.forEach((pressed, slot) => {
      if (pressed && slot < slots) input.weapon = slot;
    });
    if (step !== 0) input.weapon = (((wanted + Math.sign(step)) % slots) + slots) % slots;
  }

  /**
   * Pick the next mech frame for the next call, the same pick the hangar makes.
   * Any time on foot; once a mech is on its way or standing by, the choice waits
   * for the next one.
   */
  private nextFrame(): void {
    const k = this.match.mechs[this.meId];
    if (this.me.inMech || k.state === 'dropping' || k.state === 'idle') {
      this.sfx.denied();
      return;
    }
    const at = FRAME_LIST.findIndex((f) => f.id === this.loadout.value.mech);
    const F = FRAME_LIST[(at + 1) % FRAME_LIST.length];
    this.loadout.set({ mech: F.id });
    this.sfx.frameSelect(FRAME_LIST.indexOf(F));
    // The class only ("HEAVY"): the whole line would not fit a small screen.
    this.hud.showBanner(`${F.short} · `, F.blurb.split(':')[0].toUpperCase(), 'good');
  }

  /**
   * Music the way a modern shooter scores a match: the menu theme on the start
   * screen, the side's spawn theme as the player drops in, then nothing while
   * the fight goes on so every shot and step stays clear, a final-moments loop
   * once a team nears the score limit, and the win or the loss at the end
   * (started by the match's end). A menu over a match lowers it.
   */
  private updateMusic(): void {
    const music = this.sfx.music;
    const m = this.match;
    if (this.input.playing) this.deployed = true;
    music.setDucked(this.deployed && !this.input.playing);
    if (!this.deployed) {
      music.play('menu');
      return;
    }
    if (this.musicStage === 'none') {
      this.musicStage = 'spawn';
      music.play(this.me.team === 0 ? 'intro-corps' : 'intro-zero');
    }
    if (this.musicStage === 'spawn' && !m.over && Math.max(...m.score) >= m.scoreLimit - NEAR_WIN) {
      this.musicStage = 'final';
      music.play('final');
    }
  }

  /** Advance the simulation in fixed ticks, then draw one interpolated frame. */
  /**
   * After each real frame: the automatic resolution follows the time since the
   * last one (`dt`, not capped like the simulation's), and the `?perf=1`
   * readout adds up `work`, the milliseconds the frame took.
   */
  private measure(dt: number, work: number): void {
    // A gap of a second or more is the tab coming back from the background, not a slow frame.
    if (this.settings.value.autoResolution && !document.hidden && dt < 1 && this.autoRes.update(dt)) this.resize();
    const p = this.perf;
    if (!p) return;
    p.time += dt;
    p.frames++;
    p.work += work;
    p.worst = Math.max(p.worst, dt);
    if (p.time < 0.5) return;
    const r = this.renderer.info.render;
    this.hud.setPerf(
      [
        `frame  ${((p.time / p.frames) * 1000).toFixed(1)} ms  worst ${(p.worst * 1000).toFixed(0)}`,
        `work   ${(p.work / p.frames).toFixed(1)} ms`,
        `draws  ${r.calls}  tris ${(r.triangles / 1000).toFixed(0)}k`,
        `pixels ${this.renderer.getPixelRatio().toFixed(2)}x  ${this.settings.value.graphics}`,
      ].join('\n'),
    );
    p.time = p.frames = p.work = p.worst = 0;
  }

  /**
   * One-time work done behind the start screen, so the first time play meets
   * it does not hitch: the bots' route finder (all of them plan their first
   * route on the first tick) and the physics of a body (the first one costs
   * about 30 ms).
   */
  warmUp(): void {
    const nav = buildNav(this.map, this.world);
    const path: number[] = [];
    const n = nav.open.length;
    for (let i = 0; i < 40 && n > 1; i++) {
      const a = nav.open[(i * 7919) % n];
      const b = nav.open[(i * 104729 + n / 2) % n | 0];
      findPath(nav, nodeX(nav, a), nav.nodeY[a], nodeZ(nav, a), nodeX(nav, b), nav.nodeY[b], nodeZ(nav, b), path);
    }
    this.hud.warmUp();
    void this.afterShaders();
  }

  /** The rest of `warmUp`, which draws: after the card has finished the shaders `compile` started. */
  private async afterShaders(): Promise<void> {
    const programs = (): { isReady?: () => boolean }[] => (this.renderer.info.programs ?? []) as { isReady?: () => boolean }[];
    for (let i = 0; i < 1000 && !programs().every((p) => p.isReady?.() ?? true); i++) await new Promise((ok) => setTimeout(ok, 16));
    this.shadersDone = true;
    // One body, dropped under the floor where no camera sees it, falls for half a second.
    // Drawn before its suit's shader was done, the next frame waited 0.7 s for it.
    const dummy = new Avatar(0, false);
    dummy.root.position.set(0, -10, 0);
    this.ragdolls.spawn(-1, dummy.corpse(0, { x: 0, y: 0, z: 0 }), null, true);
    for (let i = 0; i < 30; i++) this.ragdolls.update(1 / 60);
    this.ragdolls.clear();
    dummy.dispose();
    await this.drawOnce();
  }

  /**
   * Has the card start on the shaders of everything drawn, the mechs waiting out of
   * sight included (so every mech frame's model in both finishes is made here). Before
   * the first frame: it works on several at a time, where a frame asks for one after another.
   */
  compile(): void {
    const done = this.stage();
    this.warm();
    // Cloaked, their materials blend: shaders of their own.
    for (const a of this.spares) a.showAll(0.5);
    this.warm();
    for (const a of this.spares) a.showAll(1);
    done();
  }

  /**
   * A model goes to the card at its first draw: a close-up suit is a stall of tens of
   * milliseconds the first time anyone comes near. So once the card has finished the
   * shaders `compile` started (waited for between frames, while the start screen runs),
   * every character is drawn once, at every detail level, wherever it stands, and every
   * picture is sent: one character a frame, as the card still finishes each shader at its
   * first draw. All in one go was a page that did not answer for a second and a half.
   */
  private async drawOnce(): Promise<void> {
    const next = (): Promise<void> => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
    const roots = [...this.avatars, ...this.mechAvatars, ...this.spares].map((a) => a.root);
    for (let i = 0; i <= roots.length; i++) {
      await next();
      const done = this.stage();
      // The first frame draws what is out already (the cockpits, the stains, the reflection) and sends the pictures.
      const unfold = this.unfold(i === 0 ? [] : [roots[i - 1]]);
      this.warm(true);
      if (i === 0) this.upload([this.scene, this.viewmodel.scene]);
      unfold();
      done();
    }
  }

  /**
   * Puts out what `compile` and `drawOnce` work on besides the match: one of each mech
   * frame in each finish with every part out (shield, flames, landing ring), every
   * cockpit, the mechs not yet called, and a scrap of each stain (a pilot's first wound
   * brings stains of each fluid). The spares are kept: a shader whose last material goes
   * is thrown away. Returns the way back.
   */
  private stage(): () => void {
    if (!this.spares.length) for (const F of FRAME_LIST) for (const team of [0, 1]) this.spares.push(new MechAvatar(team, team === this.side, F));
    for (const a of this.spares) {
      a.showAll();
      this.scene.add(a.root);
    }
    const hidden = this.mechAvatars.filter((a) => !a.root.visible);
    for (const a of hidden) a.root.visible = true;
    const back = this.viewmodel.showCockpits();
    const stains = new THREE.Group();
    for (const m of stainMaterials()) stains.add(new THREE.Mesh(STAIN_PROBE, m));
    this.scene.add(stains);
    return () => {
      back();
      for (const a of hidden) a.root.visible = false;
      for (const a of this.spares) this.scene.remove(a.root);
      this.scene.remove(stains);
    };
  }

  /** Has the card make every shader the scenes need as they stand; `draw` also draws them once. */
  private warm(draw = false): void {
    if (this.pipeline) this.pipeline.warm(this.scene, this.rig.camera, this.viewmodel.scene, this.viewmodel.camera, draw);
    else {
      this.renderer.compile(this.scene, this.rig.camera);
      if (draw) this.renderer.render(this.scene, this.rig.camera);
    }
  }

  /**
   * Sends every texture a material in `roots` holds to the card. A texture goes there at
   * its first draw, and effects that have nothing to show are not drawn: the first
   * blast's smoke and fire pictures (with their smaller copies) were a 40 ms stall.
   */
  private upload(roots: THREE.Object3D[]): void {
    const done = new Set<THREE.Texture>();
    const send = (v: unknown): void => {
      if (!(v instanceof THREE.Texture) || done.has(v) || v.isRenderTargetTexture) return;
      done.add(v);
      if (v.image || (v as THREE.DataTexture).source?.data) this.renderer.initTexture(v);
    };
    const look = (m: THREE.Material): void => {
      for (const v of Object.values(m)) send(v);
      const u = (m as THREE.ShaderMaterial).uniforms;
      if (u) for (const { value } of Object.values(u)) send(value);
    };
    for (const root of roots)
      root.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m) for (const x of Array.isArray(m) ? m : [m]) look(x);
      });
  }

  /** Shows all of each of `roots`, every detail level and out of view too; returns the way back. */
  private unfold(roots: THREE.Object3D[]): () => void {
    const undo: (() => void)[] = [];
    for (const root of roots)
      root.traverse((o) => {
        const { visible, frustumCulled } = o;
        if (o.userData.neverDrawn) {
          o.visible = false;
          undo.push(() => (o.visible = visible));
          return;
        }
        o.visible = true;
        o.frustumCulled = false;
        undo.push(() => ((o.visible = visible), (o.frustumCulled = frustumCulled)));
        if (o instanceof THREE.LOD) {
          const auto = o.autoUpdate;
          o.autoUpdate = false;
          undo.push(() => (o.autoUpdate = auto));
        }
      });
    return () => undo.reverse().forEach((u) => u());
  }

  /** Run the loop again after a crash. */
  recover(): void {
    this.crashed = false;
  }

  frame(dt: number): void {
    if (this.failFrame && this.match.time > 3) {
      this.failFrame = false;
      throw new Error('a frame failed on purpose (?fail=frame)');
    }
    this.input.update(dt);
    // MENU on the pad pauses; the start screen's own navigation resumes.
    if (this.input.playing && this.input.pad.pressed[PAD_START]) this.pause();
    else if (!this.input.playing) this.onMenuFrame(dt);
    this.handleKeys();
    const m = this.match;
    const me = this.me;
    const paused = this.paused;
    this.sfx.setPaused(paused, document.hidden);

    // Fully aimed through a scope, third person goes in to the scope; otherwise
    // shots leave over the shoulder the camera looks past (see `viewOrigin`).
    this.rig.scopeIn = weaponOf(me).scope && me.ads > 0.9 && me.alive && !me.inMech;
    this.input.shoulder = this.rig.aimShoulder;
    this.input.frame = frameIndex(this.loadout.value.mech);
    let cmd = this.input.sample(false);
    const conn = this.conn;
    if (conn) {
      cmd = this.frameOnline(conn, dt, cmd);
    } else if (!paused) {
      this.accumulator += dt;
      while (this.accumulator >= TICK_DT) {
        for (const a of m.actors) {
          const p = this.prev[a.id];
          p.x = a.p.pos.x;
          p.y = a.p.pos.y;
          p.z = a.p.pos.z;
        }
        for (const k of m.mechs) {
          const p = this.mechPrev[k.id];
          p.x = k.pos.x;
          p.y = k.pos.y;
          p.z = k.pos.z;
        }
        cmd = this.input.sample();
        this.cmds[me.id] = cmd;
        stepMatch(m, this.world, this.cmds, TICK_DT);
        this.tally?.step(m, m.events, TICK_DT);
        this.pendingEvents |= me.p.events;
        this.accumulator -= TICK_DT;
        for (const e of m.events) this.onEvent(e, 'sim');
        if (m.over) this.recordPractice();
      }
    }
    this.updateMusic();

    const alpha = this.accumulator / TICK_DT;
    if (conn) {
      // Everyone else already stands where they are to be drawn (between two
      // snapshots); only the player's own pilot moves in ticks.
      for (const a of m.actors) {
        if (a === me) conn.net.ownDrawn(alpha, this.drawn[a.id]);
        else Object.assign(this.drawn[a.id], a.p.pos);
      }
      for (const k of m.mechs) Object.assign(this.mechDrawn[k.id], k.id === me.id && me.inMech ? this.drawn[me.id] : k.pos);
    } else {
      for (const a of m.actors) {
        const from = this.prev[a.id];
        const to = a.p.pos;
        const p = this.drawn[a.id];
        p.x = lerp(from.x, to.x, alpha);
        p.y = lerp(from.y, to.y, alpha);
        p.z = lerp(from.z, to.z, alpha);
      }
      for (const k of m.mechs) {
        const from = this.mechPrev[k.id];
        const p = this.mechDrawn[k.id];
        p.x = lerp(from.x, k.pos.x, alpha);
        p.y = lerp(from.y, k.pos.y, alpha);
        p.z = lerp(from.z, k.pos.z, alpha);
      }
    }

    // The view follows the mouse every frame rather than waiting for the next tick.
    const s = me.p;
    const p = this.drawn[me.id];
    s.yaw = this.input.yaw;
    s.pitch = this.input.pitch;
    const def = weaponOf(me);
    // Over the shoulder a scope zooms only as far as plain iron sights until the view goes in to it.
    const adsZoom = this.rig.thirdPerson && !this.rig.scopeIn ? Math.max(def.adsZoom, OUTSIDE_ZOOM) : def.adsZoom;
    const zoom = 1 + (adsZoom - 1) * me.ads;
    this.input.sensScale = zoom;
    this.input.assist = this.input.device === 'pad' && this.settings.value.aimSlowdown && me.alive ? this.aimAssist(me) : 0;
    const rig = this.rig;
    rig.punchPitch = me.alive ? me.punchPitch : 0;
    rig.punchYaw = me.alive ? me.punchYaw : 0;
    rig.zoom = zoom;
    rig.aim = me.alive ? me.ads : 0;
    rig.forceThird = !me.alive;
    rig.mech = me.inMech ? frameOf(m.mechs[me.id]) : null;
    this.ragdolls.update(paused ? 0 : dt);
    // Dead, the camera follows the body wherever it goes.
    const body = me.alive ? null : this.ragdolls.hipsOf(me.id, this.tmp);
    const view = body ? Object.assign(this.deathCam, { x: body.x, y: body.y - 0.9, z: body.z }) : p;
    rig.update(dt, s, view, cmd.moveX, this.pendingEvents, this.world);
    this.pendingEvents = 0;
    const cam = rig.camera;
    this.sfx.setListener(cam.position.x, cam.position.y, cam.position.z, s.yaw);
    this.ambience.update(paused ? 0 : dt, cam.position);

    for (const a of m.actors) {
      const avatar = this.avatars[a.id];
      const b = a.brain;
      const shouldered = a.ads > 0.2 || m.time - a.lastShotTime < RAISE_HOLD || (b !== null && (b.state === 'engage' || b.state === 'notice'));
      this.raise[a.id] += ((shouldered ? 1 : 0) - this.raise[a.id]) * (1 - Math.exp(-14 * dt));
      // A pilot in a mech is out of sight inside it.
      avatar.update(dt, a, this.drawn[a.id], (a !== me || rig.showsSelf) && !a.inMech, this.raise[a.id], a === me && !a.inMech && this.place !== null);
      if (a.alive && !a.inMech) this.foley[a.id].update(a.p, a === me ? null : this.drawn[a.id], avatar.footfall);
      // A marksman's laser runs from its muzzle along its view to whatever it meets.
      if (b && b.charge > 0 && a.alive && !a.inMech) avatar.setLaser(b.charge, b.charge >= BOTS.chargeLock, this.aimPoint(a));
      else avatar.setLaser(0, false, null);
    }

    this.zoneView.update(m, me.team, m.time);

    this.smokeT += dt;
    const puff = this.smokeT > 0.11;
    if (puff) this.smokeT = 0;
    for (const k of m.mechs) {
      let avatar = this.mechAvatars[k.id];
      // A new call may bring a different frame: build its model.
      if (k.state !== 'none' && avatar.frame !== frameOf(k)) {
        this.scene.remove(avatar.root);
        avatar.dispose();
        avatar = this.mechAvatars[k.id] = new MechAvatar(k.team, k.team === me.team, frameOf(k));
        avatar.nearest(QUALITY[this.settings.value.graphics].nearestSuit);
        if (this.place) avatar.embers = 0.2;
        this.scene.add(avatar.root);
      }
      const mine = k.id === me.id && me.inMech;
      // The player's own mech turns with the mouse, like their view.
      avatar.update(dt, k, this.mechDrawn[k.id], mine ? s.yaw : k.yaw, mine ? s.pitch : k.pitch, !mine || rig.showsSelf, mine && this.place !== null);
      this.mechHum(k, mine);
      if (paused) continue;
      // What is left of a destroyed one burns out, cooking off now and then.
      if (k.state === 'none') {
        const heat = avatar.wreckHeat;
        if (heat <= 0) continue;
        const pop = this.fx.wreckBurn(this.burn, avatar.burnPoints(this.burn), heat, dt);
        if (pop) this.sfx.cookOff(pop);
        continue;
      }
      if (k.state === 'dropping') continue;
      // Smoke from a failing hull; a cloaked mech leaves none for the enemy to follow.
      if (k.cloak <= 0 || k.team === me.team) this.fx.hullSmoke(avatar.ventWorld(this.tmp), 1 - k.health / frameOf(k).health, dt);
      // Thruster wash under a dash.
      if (puff && k.dashTime > 0 && (!mine || rig.outside)) {
        const at = this.at;
        at.x = k.pos.x;
        at.y = k.pos.y + 0.4;
        at.z = k.pos.z;
        this.fx.thrust(at, 0.7);
      }
    }
    if (this.blobs) {
      this.blobs.begin();
      if (!this.renderer.shadowMap.enabled) {
        for (const a of m.actors) if (a.alive && !a.inMech) this.blobs.put(this.drawn[a.id], 1.8);
        for (const k of m.mechs) if (k.state !== 'none' && k.state !== 'dropping' && k.cloak <= 0) this.blobs.put(this.mechDrawn[k.id], 7.5);
      }
    }
    this.sfx.endFrame();
    const own = m.mechs[me.id];
    if (me.inMech && own.health < frameOf(own).health * 0.25 && !paused) this.sfx.hullAlarm();
    this.hud.setFrame(this.loadout.value.mech);

    const mouse = this.input.takeMouseDelta();
    this.viewmodel.update(dt, me, mouse.dx, mouse.dy, me.inMech ? m.mechs[me.id] : null);
    this.fx.update(paused ? 0 : dt, cam);
    this.env.follow(p.x, p.y, p.z);
    // Fully aimed, a scoped weapon swaps its model for the scope view.
    const scoped = def.scope && me.ads > 0.9 && me.alive && !rig.outside;
    this.hud.update(dt, m, me, rig.outside, scoped, cam, s.yaw);
    this.updateCoach(dt, m, me);
    if (conn) {
      this.hud.updateNet(dt, conn.net.stats, conn.status, conn.secondsLeft);
      const up = conn.status === 'online';
      if (up !== this.linkUp) {
        this.linkUp = up;
        this.sfx.link(up);
      }
      if (m.over) {
        const next = MODE_NAMES[conn.info?.next ?? 'skirmish'].toUpperCase();
        this.hud.setEndHint(`NEXT: ${next} IN ${Math.max(0, Math.ceil(NET.restartSeconds - (performance.now() - this.endedAt) / 1000))}`);
      }
    }
    if (this.hud.inDropZone && !paused) this.sfx.zoneWarn();
    this.scoreNews(m, me);

    this.renderer.info.reset();
    this.draw(cam, !rig.outside && !scoped, dt);
  }

  /** The world to the screen, with the first-person arm or cockpit over it. */
  private draw(cam: THREE.PerspectiveCamera, arm: boolean, dt: number): void {
    const hidden = this.shadersDone ? [] : [...this.avatars, ...this.mechAvatars].map((a) => a.root).filter((r) => r.visible);
    for (const r of hidden) r.visible = false;
    this.drawScene(cam, arm, dt);
    for (const r of hidden) r.visible = true;
  }

  private drawScene(cam: THREE.PerspectiveCamera, arm: boolean, dt: number): void {
    if (this.pipeline) {
      this.pipeline.render(this.scene, cam, arm ? this.viewmodel : null, dt);
      return;
    }
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    if (arm) {
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodel.scene, this.viewmodel.camera);
    }
  }

  /** A tip for the death card that fits how the player died, once per player. */
  private deathTip(weapon: string, head: boolean): string {
    const key = deathTipKey(weapon, head);
    const id = `death-${key}`;
    if (!key || !this.settings.value.tips || this.coach.has(id)) return '';
    this.coach.learn(id);
    return DEATH_TIPS[key];
  }

  /** The coaching line: what to teach now, and its sound when it comes up. */
  private updateCoach(dt: number, m: MatchState, me: Actor): void {
    const active = me.alive && !m.over && (this.input.playing || this.input.override !== null);
    if (active && me.p.grounded && !me.inMech) this.moved += Math.hypot(me.p.vel.x, me.p.vel.z) * dt;
    const before = this.coach.current;
    this.coach.update(dt, { m, me, mech: m.mechs[me.id], moved: this.moved, prompting: this.hud.prompting }, active);
    const now = this.coach.current;
    if (now === before) return;
    if (now) {
      this.hud.setCoach(now.text[this.input.device === 'pad' ? 1 : 0]);
      this.sfx.coachIn();
    } else if (before && !this.coach.has(before.id)) {
      this.hud.setCoach('');
    }
  }

  /**
   * The online half of a frame: send this frame's commands and act on them at
   * once, then let the client core move everyone else and hand out what the
   * server says happened.
   */
  private frameOnline(conn: Connection, dt: number, cmd: InputCmd): InputCmd {
    const net = conn.net;
    if (!net.ready) return cmd;
    const me = this.me;
    // A respawn: the view turns to where the pilot was put down.
    if (net.takeViewReset()) {
      this.input.yaw = me.p.yaw;
      this.input.pitch = 0;
    }
    // While the line is down nothing is predicted: there is nobody to confirm it.
    if (conn.status === 'online') {
      this.accumulator += dt * net.timeScale;
      while (this.accumulator >= TICK_DT) {
        cmd = this.input.sample();
        const shown = net.command(cmd);
        this.pendingEvents |= me.p.events;
        this.accumulator -= TICK_DT;
        for (const e of shown) this.onEvent(e, 'predicted');
      }
    }
    for (const e of net.advance(performance.now(), dt)) this.onEvent(e, 'server');
    return cmd;
  }

  /**
   * Hold the zone: say so when the player's side takes the zone, when the
   * enemy takes it, and when the enemy comes in on a zone the side held.
   * The zone emptying is not news.
   */
  private zoneNews(m: MatchState, me: Actor, holder: number): void {
    const was = this.zoneHolder;
    this.zoneHolder = holder;
    if (m.over || !m.zone) return;
    const title = m.zone.zones[m.zone.index].title;
    if (holder === me.team) {
      this.hud.showCallout('ZONE TAKEN', `${COMBAT.teams[me.team].name} hold ${title}`, 'good');
      this.sfx.zone('taken');
    } else if (holder === 1 - me.team) {
      this.hud.showCallout(was === me.team ? 'ZONE LOST' : 'ENEMY IN THE ZONE', `${COMBAT.teams[holder].name} hold ${title}`, 'bad');
      this.sfx.zone('lost');
    } else if (holder === ZONE_CONTESTED && was === me.team) {
      this.hud.showCallout('ZONE CONTESTED', `Enemy at ${title}`, 'bad');
      this.sfx.zone('contested');
    }
  }

  /**
   * Callouts for the score: a side takes the lead from the other, or comes
   * within 10 points of winning. Each is said once.
   */
  private scoreNews(m: MatchState, me: Actor): void {
    if (m.over) return;
    const ally = me.team;
    const lead = m.score[ally] > m.score[1 - ally] ? ally : m.score[ally] < m.score[1 - ally] ? 1 - ally : -1;
    if (lead >= 0 && lead !== this.leader) {
      // The first score of the match is not news; taking it back is.
      if (this.leader >= 0) {
        if (lead === ally) this.hud.showCallout('LEAD TAKEN', `${COMBAT.teams[ally].name} ahead`, 'good');
        else this.hud.showCallout('LEAD LOST', `${COMBAT.teams[1 - ally].name} ahead`, 'bad');
        this.sfx.callout();
      }
      this.leader = lead;
    }
    for (const team of [ally, 1 - ally]) {
      if (this.nearWin[team] || m.score[team] < m.scoreLimit - NEAR_WIN) continue;
      this.nearWin[team] = true;
      const left = m.scoreLimit - m.score[team];
      if (team === ally) this.hud.showCallout(`${left} TO WIN`, 'Victory is close', 'good');
      else this.hud.showCallout(`ENEMY ${left} TO WIN`, `${COMBAT.teams[team].name} closing in`, 'bad');
      this.sfx.callout();
    }
  }

  /**
   * 0..1: how close the crosshair is to an enemy pilot's chest, with a clear
   * line to them, for the pad's aim slowdown. It only slows the turn; it never
   * pulls the view.
   */
  private aimAssist(me: Actor): number {
    const s = me.p;
    const cp = Math.cos(s.pitch);
    const fx = -Math.sin(s.yaw) * cp;
    const fy = Math.sin(s.pitch);
    const fz = -Math.cos(s.yaw) * cp;
    const eye = this.eye;
    eye.x = s.pos.x;
    eye.y = s.pos.y + eyeOf(this.match, me);
    eye.z = s.pos.z;
    viewOrigin(eye, s.yaw, this.input.shoulder, me.inMech, this.world, eye);
    let best = 0;
    for (const a of this.match.actors) {
      if (a.team === me.team || !a.alive || a.inMech) continue;
      const p = this.drawn[a.id];
      const dx = p.x - eye.x;
      const dy = p.y + 1.1 - eye.y;
      const dz = p.z - eye.z;
      const along = dx * fx + dy * fy + dz * fz;
      if (along <= 1 || along > ASSIST_RANGE) continue;
      const off = Math.hypot(dx - fx * along, dy - fy * along, dz - fz * along);
      const k = 1 - off / ASSIST_RADIUS;
      if (k <= best) continue;
      const dist = Math.hypot(dx, dy, dz);
      const dir = this.aim;
      dir.x = dx / dist;
      dir.y = dy / dist;
      dir.z = dz / dist;
      const wall = this.world.castRay(eye, dir, dist);
      if (wall && wall.dist < dist - 0.5) continue;
      best = k;
    }
    return best;
  }

  /** Where a pilot's line of sight ends: the first surface, or far away. */
  private aimPoint(a: Actor): Vec3 {
    const s = a.p;
    const cp = Math.cos(s.pitch);
    const dir = this.aim;
    dir.x = -Math.sin(s.yaw) * cp;
    dir.y = Math.sin(s.pitch);
    dir.z = -Math.cos(s.yaw) * cp;
    const eye = this.eye;
    eye.x = s.pos.x;
    eye.y = s.pos.y + eyeOf(this.match, a);
    eye.z = s.pos.z;
    const hit = this.world.castRay(eye, dir, 150);
    const d = hit ? hit.dist : 150;
    dir.x = eye.x + dir.x * d;
    dir.y = eye.y + dir.y * d;
    dir.z = eye.z + dir.z * d;
    return dir;
  }

  /** The actor is somewhere else all at once (a spawn, a seat in a mech): no gliding there. */
  private snap(a: Actor): void {
    Object.assign(this.prev[a.id], a.p.pos);
    Object.assign(this.drawn[a.id], a.p.pos);
  }

  private onSpawn(a: Actor): void {
    this.snap(a);
    if (a !== this.me) return;
    // Online the view was already turned when the server's word arrived (`frameOnline`).
    if (!this.conn) {
      this.input.yaw = a.p.yaw;
      this.input.pitch = 0;
    }
    this.hud.hideDeath();
    this.moved = 0;
    this.coach.respawned();
    this.input.resetToggles();
    this.sfx.spawn();
  }

  /**
   * Blood (or a machine's crude) where a pilot was hit. A shot strikes at its
   * point and flies on away from the shooter; a blast, whose point is the
   * burst, strikes the chest and throws it away from the burst. The way it came
   * is kept, for a body torn apart by the same blow.
   */
  private wound(victim: number, attacker: number, pos: Vec3, amount: number, head: boolean): void {
    const body = this.drawn[victim];
    const at = this.woundAt;
    const dir = this.hitDir[victim];
    const onBody = Math.hypot(pos.x - body.x, pos.z - body.z) < 0.8 && pos.y > body.y - 0.3 && pos.y < body.y + 2.1;
    if (onBody) {
      const from = this.match.actors[attacker].p.pos;
      at.set(pos.x, pos.y, pos.z);
      dir.set(pos.x - from.x, pos.y - from.y - 1.5, pos.z - from.z);
    } else {
      at.set(body.x, body.y + 1.15, body.z);
      dir.set(at.x - pos.x, at.y - pos.y, at.z - pos.z);
    }
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    dir.normalize();
    this.hitAt[victim].copy(at);
    this.hitPower[victim] = amount;
    this.fx.wound(at, dir, this.match.actors[victim].team, amount, head);
    this.avatars[victim].wound(at, dir, amount);
  }

  /**
   * A pilot killed by something that leaves them in one piece goes limp as a
   * ragdoll, pushed by the blow that killed them; killed in the air, their jet
   * pack runs on without them.
   */
  private dropBody(victim: Actor, chest: Vec3): void {
    const body = this.avatars[victim.id];
    this.fx.downed(chest, body.fallDir(this.tmp), victim.team, false);
    const s = victim.p;
    const power = Math.min(45, 12 + this.hitPower[victim.id] * 0.5);
    const blow = this.hitPower[victim.id] > 0 ? { at: this.hitAt[victim.id], dir: this.hitDir[victim.id], power } : null;
    this.hitPower[victim.id] = 0;
    this.ragdolls.spawn(victim.id, body.corpse(victim.team, s.vel), blow, !s.grounded && !s.mantle.active);
  }

  /** 1 beside the player's view, falling to 0 at `range` meters. */
  private near(pos: Vec3, range: number): number {
    const cam = this.rig.camera.position;
    return Math.max(0, 1 - Math.hypot(pos.x - cam.x, pos.y - cam.y, pos.z - cam.z) / range);
  }

  /**
   * A running mech's reactor, heard from the seat or from close by (a cloaked
   * enemy's is not heard at all), and the hum of a raised shield.
   */
  private mechHum(k: Mech, mine: boolean): void {
    if (k.state !== 'piloted' && k.state !== 'boot') return;
    const at = mine ? null : k.pos;
    const hidden = k.cloak > 0 && k.team !== this.me.team;
    const hum = mine ? 'cockpit-hum' : 'mech-hum';
    if (!hidden && this.sfx.hears(at, MECH_HEARD_WITHIN)) this.sfx.hold(`${hum}-${k.id}`, hum, at, mine ? 0.25 : 0.6);
    if (k.shieldUp) this.sfx.hold(`shield-${k.id}`, 'shield-hum', at, mine ? 0.3 : 0.8);
  }

  /** Sparks off a raised shield, in its team's light; the wall itself flares there. */
  private shieldSpark(mech: number, pos: Vec3, count: number): void {
    const k = this.match.mechs[mech];
    this.fx.burst(pos, null, count, TEAM_LOOK[k.team].visor, 6);
    this.mechAvatars[mech].shieldHit();
    if (mech === this.meId && this.me.inMech) this.viewmodel.shieldHit();
  }

  /** A mech used its frame's move or ability. The player's own is shown from prediction, not again from the server. */
  private onMechAbility(id: number, what: MechAbility, source: EventSource): void {
    const m = this.match;
    const me = this.me;
    const k = m.mechs[id];
    const avatar = this.mechAvatars[id];
    const mine = id === me.id && me.inMech;
    if (mine && source === 'server') return;
    const outside = !mine || this.rig.outside;
    const at = mine ? null : k.pos;
    // Enemies hear a cloaked mech's shield and moves, never the cloak itself going on.
    switch (what) {
      case 'dash':
        this.sfx.mechDash(at);
        if (outside) this.fx.thrust(k.pos, 1.6);
        if (mine) {
          this.rig.kick(6);
          this.viewmodel.thud(0.8);
          this.input.rumble(0.5, 0.4, 200);
        }
        break;
      case 'leap':
        this.sfx.leap(at);
        if (outside) this.fx.thrust(k.pos, 2.5);
        if (mine) {
          this.rig.kick(4);
          this.viewmodel.thud(0.6);
          this.input.rumble(0.4, 0.5, 220);
        }
        break;
      case 'stomp': {
        const S = frameOf(k).mobility;
        const radius = S.kind === 'stomp' ? S.radius : 8;
        avatar.stomp();
        this.sfx.stomp(at);
        // The shockwave runs out along the ground as far as it reaches.
        this.fx.stomp(k.pos, radius, k.team === me.team ? ALLY_ZONE : ENEMY_ZONE);
        if (mine) {
          this.rig.thud(3);
          this.viewmodel.thud(1.4);
          this.input.rumble(0.9, 0.5, 260);
        } else {
          this.shake(this.near(k.pos, 22) * 0.6);
        }
        break;
      }
      case 'shieldUp':
      case 'shieldDown':
        this.sfx.shield(at, what === 'shieldUp');
        if (mine) this.input.rumble(0.1, 0.25, 90);
        break;
      case 'shieldBreak':
        this.sfx.shieldBreak(at);
        this.fx.burst({ x: k.pos.x, y: k.pos.y + 2.5, z: k.pos.z }, null, 30, TEAM_LOOK[k.team].visor, 9);
        if (mine) {
          this.hud.showBanner('SHIELD ', 'BROKEN', 'warn');
          this.input.rumble(0.6, 0.6, 240);
        }
        break;
      case 'cloakOn':
      case 'cloakOff':
        // Going under is only heard by its own side; coming out is heard by everyone near.
        if (what === 'cloakOn' && !mine && k.team !== me.team) break;
        this.sfx.cloak(at, what === 'cloakOn');
        if (mine) this.input.rumble(0.15, 0.3, 120);
        break;
    }
  }

  /** Turn what happened in the simulation into effects, sound and HUD feedback. */
  private onEvent(e: MatchEvent, source: EventSource): void {
    const m = this.match;
    const me = this.me;
    switch (e.type) {
      case 'shot': {
        const a = m.actors[e.actor];
        const mine = a === me;
        a.lastShotTime = m.time;
        // The shot itself was shown when the trigger was pulled. Whether it struck
        // anyone is the server's word, and bleeds through the 'damage' event.
        if (mine && source === 'server') break;
        const firstPerson = mine && !this.rig.outside;
        const body = a.inMech ? this.mechAvatars[a.id] : this.avatars[a.id];
        const from: Muzzle = firstPerson ? this.ownMuzzle : body;
        const muzzle = from.muzzleWorld(this.tmp);
        const color = mine ? OWN_TRACER : TEAM_LOOK[a.team].tracer;
        // A cannon round is drawn thicker than a rifle's, a rail slug thicker still.
        const width = (firstPerson ? 0.03 : 0.04) * (a.inMech ? 2.2 : 1) * (e.weapon === 'lance' ? 2 : 1);
        let struck: Vec3 | null = null;
        let surface: Surface = 'metal';
        for (const t of e.traces) {
          this.fx.tracer(muzzle, t.end, color, width, from);
          if (t.normal) {
            this.fx.impact(t.end, t.normal, a.inMech);
            struck = t.end;
            surface = this.surfaces.struck(t.end, t.normal);
          } else if (t.shield) {
            this.shieldSpark(t.mech, t.end, 6);
          } else if (t.mech >= 0) {
            struck = t.end;
            surface = 'metal';
          }
        }
        this.fx.flash(muzzle, (mine ? 2.5 : 4) * (a.inMech ? 2 : 1));
        // A cannon leaves a puff at its muzzle, kept out of the pilot's own window.
        if (a.inMech && !firstPerson) this.fx.muzzleSmoke(muzzle, e.weapon !== 'autocannon');
        body.fireFlash();
        if (mine) {
          // The first-person arm only kicks (and throws its cases) while it is the one on screen.
          if (firstPerson) this.viewmodel.fire();
          if (source !== 'server') this.input.rumble(a.inMech ? 0.35 : 0, a.inMech ? 0.3 : (WEAPONS[e.weapon]?.pellets ?? 1) > 1 ? 0.45 : 0.18, a.inMech ? 70 : 45);
        }
        this.sfx.fire(e.weapon, mine ? null : a.p.pos);
        if (struck) this.sfx.impact(struck, surface);
        break;
      }
      case 'damage': {
        this.avatars[e.victim].flinch();
        this.wound(e.victim, e.attacker, e.pos, e.amount, e.head);
        if (e.attacker === me.id) {
          this.hud.hitmarker(e.head, e.killed);
          this.hud.damageNumber(e.victim, e.pos, e.amount, e.head);
          this.sfx.hit(e.head);
        }
        if (e.victim === me.id) {
          const from = m.actors[e.attacker].p.pos;
          this.hud.damageFrom(from.x, from.z, e.amount);
          // Knock the view away from the side the shot came from.
          const dx = from.x - me.p.pos.x;
          const dz = from.z - me.p.pos.z;
          const side = Math.sign(dx * Math.cos(me.p.yaw) - dz * Math.sin(me.p.yaw)) || 1;
          this.rig.jolt(side, Math.min(1, 0.25 + e.amount / 50));
          this.input.rumble(Math.min(1, 0.25 + e.amount / 60), 0.5, 140);
          this.hud.bloodSplat(e.amount, me.team);
          this.sfx.hurt(e.amount);
        }
        break;
      }
      case 'kill': {
        const victim = m.actors[e.victim];
        const killer = e.attacker >= 0 ? m.actors[e.attacker] : null;
        const how = killer ? `${killLabel(e.weapon)}${e.head ? ' · HEAD' : ''}` : 'FELL';
        this.hud.addKill(killer, victim, how, me);
        const chest = this.eye;
        chest.x = victim.p.pos.x;
        chest.y = victim.p.pos.y + 1.1;
        chest.z = victim.p.pos.z;
        const body = this.avatars[victim.id];
        if (tearsApart(e.weapon)) this.fx.gib(body.gib(), victim.team, this.hitDir[victim.id]);
        else this.dropBody(victim, chest);
        if (killer === me) {
          // In Hold the zone a kill scores nothing.
          this.hud.showBanner('ELIMINATED ', victim.name, '', m.zone ? 0 : 1);
          this.rig.kick(3);
          this.sfx.kill();
        }
        if (victim === me) {
          this.hud.showDeath(killer ? `${killer.name} · ${killLabel(e.weapon)}` : 'THE FALL', this.deathTip(e.weapon, e.head));
          this.input.resetToggles();
          this.input.rumble(0.9, 0.7, 380);
          this.sfx.death();
        } else {
          this.sfx.deathCry(chest);
        }
        break;
      }
      case 'spawn':
        this.onSpawn(m.actors[e.actor]);
        break;
      case 'reload': {
        // A pilot's weapons make their own rounds; what runs out is the coolant
        // cell (or the pod's two rockets). The mech's cannon still loads a belt.
        const a = m.actors[e.actor];
        const mount = weaponOf(a).mount;
        if (a === me) {
          if (mount === 'arm') this.sfx.ventOut();
          else if (mount === 'shoulder') this.sfx.podLoad(weaponOf(a).reloadTime);
          else this.sfx.reloadOut();
        }
        // Seen from outside, the arm lets off a puff of steam.
        if (mount === 'arm' && (a !== me || this.rig.outside) && a.alive && !a.inMech) {
          const at = this.avatars[a.id].ventWorld(this.tmp);
          this.fx.steam(at, 4);
        }
        break;
      }
      case 'reloaded':
        if (e.actor !== me.id) break;
        if (weaponOf(me).mount === 'arm') this.sfx.cellIn();
        else if (weaponOf(me).mount === 'shoulder') this.sfx.podReady();
        else this.sfx.reloadIn();
        break;
      case 'dry':
        if (e.actor === me.id) this.sfx.dry(weaponOf(me).mount === 'arm');
        break;
      case 'equip':
        if (e.actor === me.id) {
          const w = weaponOf(me);
          this.sfx.equip(w.mount ?? 'cannon', w.id, w.equipTime);
        }
        break;
      case 'notice': {
        const a = m.actors[e.actor];
        if (a.team === me.team) break;
        this.avatars[a.id].notice();
        if (e.target === me.id) this.sfx.notice(a.p.pos);
        break;
      }
      case 'charge': {
        const a = m.actors[e.actor];
        if (a.team !== me.team) this.sfx.charge(a.p.pos, e.duration, e.target === me.id);
        break;
      }

      case 'meterReady':
        if (e.actor !== me.id) break;
        this.hud.showBanner('MECH READY · ', `PRESS ${this.keyOf('call')}`, 'good');
        this.sfx.meterReady();
        break;
      case 'mechCall': {
        const a = m.actors[e.actor];
        // The machine falls straight down onto this spot: nothing to glide from.
        Object.assign(this.mechPrev[a.id], e.pos);
        Object.assign(this.mechDrawn[a.id], e.pos);
        this.sfx.dropWhistle(e.pos, e.duration, a.team !== me.team);
        if (a === me) {
          this.sfx.mechCall();
          this.hud.showBanner(`${FRAME_LIST[e.frame].short} `, 'INBOUND', 'good');
        }
        break;
      }
      case 'callDenied':
        if (e.actor !== me.id) break;
        this.sfx.denied();
        if (e.reason === 'meter') this.hud.showBanner('MECH NOT READY · ', `${Math.floor(me.meter * 100)}%`, 'warn');
        else this.hud.showBanner('NO ROOM TO LAND ', 'HERE', 'warn');
        break;
      case 'mechLand': {
        const k = m.mechs[e.mech];
        const zone = k.team === me.team ? ALLY_ZONE : ENEMY_ZONE;
        this.mechAvatars[k.id].land(40);
        this.fx.mechLand(e.pos, COMBAT.mech.drop.crushRadius * 1.7, zone);
        this.sfx.mechLand(e.pos);
        this.shake(this.near(e.pos, 45) * 0.95);
        break;
      }
      case 'embark': {
        const a = m.actors[e.actor];
        this.snap(a);
        if (a !== me) break;
        this.rig.carry();
        this.input.resetToggles();
        this.input.rumble(0.4, 0.3, 160);
        this.sfx.embark();
        break;
      }
      case 'mechOnline':
        if (e.actor !== me.id) break;
        this.sfx.mechOnline();
        this.hud.showBanner(`${frameOf(m.mechs[me.id]).short} `, 'ONLINE', 'good');
        break;
      case 'disembark': {
        const a = m.actors[e.actor];
        this.snap(a);
        if (a !== me) break;
        this.rig.carry();
        this.input.resetToggles();
        this.sfx.disembark(e.eject);
        if (e.eject) {
          this.hud.showBanner('MECH LOST · ', 'EJECTED', 'warn');
          this.shake(0.8);
        }
        break;
      }
      case 'mechStep': {
        const k = m.mechs[e.mech];
        const avatar = this.mechAvatars[k.id];
        const mine = k.id === me.id && me.inMech;
        // The player's own footfalls come from prediction, in step with what they see.
        if (mine && source === 'server') break;
        if (e.heavy) avatar.land(k.landSpeed);
        else avatar.step();
        this.sfx.mechStep(mine ? null : k.pos, e.heavy, frameOf(k).id);
        // Dust at the feet, except under the player's own cockpit where it would only fog the view.
        if (!mine || this.rig.outside) this.fx.footfall(k.pos, e.heavy);
        if (mine) {
          this.rig.thud(e.heavy ? 2.6 : 0.8);
          this.viewmodel.thud(e.heavy ? 1.3 : 0.45);
          this.input.rumble(e.heavy ? 0.7 : 0.25, 0.1, e.heavy ? 220 : 90);
        } else {
          // A mech walking nearby is felt before it is seen.
          this.shake(this.near(k.pos, 20) * (e.heavy ? 0.5 : 0.2));
        }
        break;
      }
      case 'mechAbility':
        this.onMechAbility(e.mech, e.what, source);
        break;
      case 'shieldHit': {
        const k = m.mechs[e.mech];
        this.shieldSpark(k.id, e.pos, Math.min(20, 4 + e.amount / 20));
        if (e.attacker === me.id) {
          this.hud.hitmarker(false, false, true);
          this.sfx.shieldHit(e.pos, e.broken);
        } else if (k.id === me.id && me.inMech) {
          this.sfx.shieldHit(null, e.broken);
          this.viewmodel.thud(Math.min(0.6, e.amount / 400));
          this.input.rumble(0.15, 0.2, 80);
        } else {
          this.sfx.shieldHit(e.pos, e.broken);
        }
        break;
      }
      case 'ram': {
        const where = e.victim >= 0 ? m.actors[e.victim].p.pos : m.mechs[e.other].pos;
        const at = this.at;
        at.x = where.x;
        at.y = where.y + (e.victim >= 0 ? 1 : 3);
        at.z = where.z;
        this.sfx.ram(at);
        this.fx.burst(at, null, 20, IMPACT_SPARK, 10);
        if (e.mech === me.id || e.other === me.id) {
          this.shake(0.45);
          this.viewmodel.thud(1.2);
        }
        break;
      }
      case 'mechDamage': {
        const k = m.mechs[e.mech];
        this.mechAvatars[k.id].flash(e.crit);
        this.fx.burst(e.pos, null, e.crit ? 12 : 4, e.crit ? CRIT_SPARK : IMPACT_SPARK, e.crit ? 8 : 5);
        if (e.attacker === me.id) {
          this.hud.hitmarker(e.crit, e.destroyed, true);
          this.hud.damageNumber(k.id, e.pos, e.amount, e.crit, true);
          this.hud.revealMech(k.id);
          this.sfx.armorHit(e.crit);
        }
        // The player's own hull, felt from the seat. (When this hit destroyed it they are already out.)
        if (k.id === me.id && (me.inMech || e.destroyed)) {
          const from = m.actors[e.attacker].p.pos;
          this.hud.damageFrom(from.x, from.z, e.amount / 8);
          const dx = from.x - me.p.pos.x;
          const dz = from.z - me.p.pos.z;
          const side = Math.sign(dx * Math.cos(me.p.yaw) - dz * Math.sin(me.p.yaw)) || 1;
          this.rig.jolt(side, Math.min(1, 0.12 + e.amount / 400));
          this.viewmodel.thud(Math.min(1.5, e.amount / 160));
          this.input.rumble(Math.min(1, 0.2 + e.amount / 300), 0.3, 150);
          this.sfx.hullHit(e.amount);
        }
        break;
      }
      case 'mechDestroyed': {
        const owner = m.actors[e.mech];
        const killer = e.attacker >= 0 ? m.actors[e.attacker] : null;
        this.mechAvatars[e.mech].destroy();
        this.fx.mechDeath(e.pos, m.mechs[e.mech].team);
        this.sfx.mechDestroyed(e.pos);
        this.shake(this.near(e.pos, 55));
        if (killer) this.hud.addKill(killer, owner, killLabel(e.weapon), me, ` · ${frameOf(m.mechs[e.mech]).short}`);
        if (killer === me) {
          this.hud.showBanner('MECH DESTROYED ', owner.name, '', m.zone ? 0 : COMBAT.mech.destroyScore);
          this.rig.kick(6);
          this.sfx.kill();
        }
        break;
      }
      case 'launch': {
        const a = m.actors[e.actor];
        const def = PROJECTILES[e.kind];
        const mine = a === me;
        const salvo = a.inMech && !def.mechFuse;
        let id = e.id;
        if (mine && source === 'predicted') {
          // Drawn at once under an id of its own, until the server announces the real one.
          id = this.nextRocket++;
          this.ownRockets.push(id);
        } else if (mine && source === 'server' && this.ownRockets.length) {
          // The rocket already in the air is this one: remember it for when it bursts.
          this.rocketAlias.set(e.id, this.ownRockets.shift()!);
          break;
        }
        // It leaves the pod it was fired from: the mech's, or the one on the
        // pilot's shoulder (the player's own is drawn by the viewmodel).
        let from: THREE.Vector3 | null = null;
        if (salvo) {
          if (!mine || this.rig.outside) from = this.mechAvatars[a.id].podWorld(this.tmp);
        } else if (mine && !this.rig.outside) {
          from = this.viewmodel.muzzleWorld(this.rig.camera, this.tmp);
        } else {
          from = (a.inMech ? this.mechAvatars[a.id] : this.avatars[a.id]).muzzleWorld(this.tmp);
        }
        this.fx.rocket(id, e.pos, e.dir, def.speed, def.life + 0.2, from, def.mechFuse !== undefined);
        if (salvo) {
          this.mechAvatars[a.id].podFlash();
          this.sfx.launch(mine ? null : e.pos);
          if (mine) {
            this.viewmodel.thud(0.35);
            this.input.rumble(0.45, 0.35, 160);
          }
        }
        break;
      }
      case 'explode': {
        const def = PROJECTILES[e.kind];
        this.fx.endRocket(this.rocketAlias.get(e.id) ?? e.id);
        this.rocketAlias.delete(e.id);
        this.fx.explosion(e.pos, e.normal, def.radius, def.mechFuse !== undefined);
        // A flak burst is a crack, not a rocket's boom.
        if (def.mechFuse) this.sfx.flakBurst(e.pos);
        else this.sfx.explosion(e.pos);
        this.shake(this.near(e.pos, 24) * (def.mechFuse ? 0.25 : 0.6));
        break;
      }

      case 'zoneMoved':
        this.hud.showCallout('ZONE MOVED', `Now at ${m.zone!.zones[e.index].title}`, 'good');
        this.sfx.zone('moved');
        break;

      case 'zoneHolder':
        this.zoneNews(m, me, e.holder);
        break;

      case 'matchEnd':
        this.endedAt = performance.now();
        this.hud.showEnd(e.winner === me.team, m, me);
        this.sfx.matchEnd(e.winner === me.team);
        this.musicStage = 'end';
        this.sfx.music.play(e.winner === me.team ? 'victory' : 'defeat');
        break;
    }
  }
}
