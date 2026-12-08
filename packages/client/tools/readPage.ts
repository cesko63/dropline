// The page side of `pnpm read:spire-nine` (spireNineRead.ts): one enemy, a pilot or a
// mech, or one thing an enemy makes (a landing zone, a laser, a tracer, a shield, a
// cloak, bullet holes), stood at a fixed spot and seen from a fixed eye, drawn with it
// and without it. What it covers in the picture without it is its background; how far
// the two differ, in brightness and in colour, also as people with each colour-vision
// deficiency see it, is how well it stands out. Loaded into the game's own page in a
// dev build, where `window.dropline` is the game.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BOTS, COMBAT, frameOf, type Vec3 } from '@dropline/shared';
import * as THREE from 'three';
import { TEAM_LOOK } from '../src/render/avatar';

/** What is measured: an enemy itself, or something an enemy makes. */
export type Subject = 'pilot' | 'mech' | 'drop ring' | 'laser' | 'locked laser' | 'tracer' | 'shield' | 'cloak' | 'moving cloak' | 'bullet holes' | 'craters';

export interface Shot {
  /** Where the eye stands (its feet are found below this point). */
  from: [number, number, number];
  /** A point it looks toward, across the ground: the enemy stands on this line, or as near it as it can be seen whole. */
  to: [number, number];
  /** Metres from the eye to the enemy, across the ground. */
  dist: number;
  subject: Subject;
  /** The enemy's side: 0 the Corps, 1 Z.E.R.O. */
  team: number;
  /** The way the enemy faces, from facing the eye (0) round to its back (180), degrees. */
  turn: number;
  /** Return a picture of the enemy and its surroundings too. */
  picture?: boolean;
  /** The picture is the whole view, not only around the enemy. */
  full?: boolean;
}

/**
 * How one way of seeing tells the enemy from what it covers, pixel by pixel: each
 * pixel of the enemy against the same pixel with the enemy gone, so a pilot of light
 * and dark plates stands out even where it averages out to its background.
 */
export interface Seen {
  /** Brightness contrast as WCAG counts it, (lighter + 0.05) / (darker + 0.05), 1 to 21: the geometric mean over the pixels. */
  ratio: number;
  /** Colour difference in OKLab, times 100 (about 2 is just noticeable): the mean over the pixels. */
  dE: number;
}

export interface Reading {
  /** Why there is no reading: no clear view of the enemy near the line, or no floor under the eye. */
  skip?: string;
  /** Picture pixels the enemy covers. */
  pixels?: number;
  /** Normal colour vision, then protanopia, deuteranopia and tritanopia. */
  seen?: Record<Vision, Seen>;
  /** A JPEG of the enemy and around it, as a data URL. */
  picture?: string;
}

export type Vision = 'normal' | 'protan' | 'deutan' | 'tritan';

/**
 * Colour-vision deficiencies at full strength in linear RGB (Machado, Oliveira and
 * Fernandes 2009).
 */
const VISION: Record<Vision, number[]> = {
  normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

/** Layer what is measured is put on alone, to draw where it is. */
const MASK = 7;
const WHITE = new THREE.MeshBasicMaterial({ color: 0xffffff });
const BLACK = new THREE.MeshBasicMaterial({ color: 0x000000 });
/** The share of the enemy that has to show for a view to count as clear. */
const WHOLE = 0.9;
const AWAY = { x: 0, y: -500, z: 0 };
/** Degrees either side of the line to look for a clear view, nearest first. */
const ASIDE = [0, 4, -4, 8, -8, 12, -12, 16, -16, 20, -20, 25, -25];
/** The mech frames by index in FRAME_LIST. */
const HALBERD = 0, BASTION = 1, LYNX = 2;
/** A cloaked mech on the move, metres a second: a walk. */
const WALK = 4;
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

const luminance = (c: number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function oklab(c: number[]): number[] {
  const l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]);
  const m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]);
  const s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function seeAs(v: Vision, c: number[]): number[] {
  const k = VISION[v];
  return [0, 1, 2].map((i) => Math.max(0, k[i * 3] * c[0] + k[i * 3 + 1] * c[1] + k[i * 3 + 2] * c[2]));
}

/** How one pixel of the enemy differs from the same pixel without it. */
function compare(a: number[], b: number[]): Seen {
  const ya = luminance(a), yb = luminance(b);
  const la = oklab(a), lb = oklab(b);
  return { ratio: (Math.max(ya, yb) + 0.05) / (Math.min(ya, yb) + 0.05), dE: Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]) * 100 };
}

const D = (): any => (window as any).dropline;

/** Fight for the side that is not `team`, in a fresh match standing still behind the start screen. */
export function begin(team: number): void {
  const g = D();
  g.manual = true;
  g.side = 1 - team;
  g.newMatch();
  g.viewmodel.scene.visible = false;
}

function place(g: any, id: number, at: Vec3): void {
  for (const list of [g.prev, g.drawn]) Object.assign(list[id], at);
  const p = g.match.actors[id].p;
  Object.assign(p.pos, at);
  p.vel.x = p.vel.y = p.vel.z = 0;
}

/** The floor under (x, y, z), or null inside something or with none within 30 m. */
function floorUnder(world: any, x: number, y: number, z: number): Vec3 | null {
  const hit = world.castRay({ x, y, z }, { x: 0, y: -1, z: 0 }, 30);
  if (!hit || hit.dist < 0.05) return null;
  return { x, y: y - hit.dist, z };
}

/** Whether every one of these points can be seen from `eye`. */
function clear(world: any, eye: THREE.Vector3, points: Vec3[]): boolean {
  return points.every((p) => {
    const d = new THREE.Vector3(p.x - eye.x, p.y - eye.y, p.z - eye.z);
    const len = d.length();
    const hit = world.castRay(eye, d.normalize(), len);
    return !hit || hit.dist > len - 0.3;
  });
}

function readScreen(gl: WebGL2RenderingContext, w: number, h: number): Uint8Array {
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return px;
}

/**
 * Where `roots` are in the picture, white on black: in front of everything, or with
 * what is solid in the way (`hidden`), where see-through things do not count.
 */
function mask(g: any, roots: THREE.Object3D[], cam: THREE.Camera, w: number, h: number, hidden: boolean): Uint8Array {
  const r: THREE.WebGLRenderer = g.renderer;
  const scene: THREE.Scene = g.scene;
  const target = new THREE.WebGLRenderTarget(w, h);
  const was = { layers: cam.layers.mask, bg: scene.background, fog: scene.fog, color: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha(), clear: r.autoClear, shadows: r.shadowMap.autoUpdate };
  for (const root of roots) root.traverse((o) => o.layers.enable(MASK));
  scene.background = null;
  scene.fog = null;
  r.shadowMap.autoUpdate = false;
  r.setRenderTarget(target);
  r.setClearColor(0x000000, 1);
  r.clear();
  r.autoClear = false;
  if (hidden) {
    cam.layers.set(0);
    scene.overrideMaterial = BLACK;
    r.render(scene, cam);
  }
  cam.layers.set(MASK);
  scene.overrideMaterial = WHITE;
  r.render(scene, cam);
  const px = new Uint8Array(w * h * 4);
  r.readRenderTargetPixels(target, 0, 0, w, h, px);
  r.setRenderTarget(null);
  r.setClearColor(was.color, was.alpha);
  r.autoClear = was.clear;
  r.shadowMap.autoUpdate = was.shadows;
  scene.overrideMaterial = null;
  scene.background = was.bg;
  scene.fog = was.fog;
  cam.layers.mask = was.layers;
  for (const root of roots) root.traverse((o) => o.layers.disable(MASK));
  target.dispose();
  return px;
}

const count = (px: Uint8Array): number => {
  let n = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i] >= 128) n++;
  return n;
};

/**
 * The share of `part` that shows from `eye` when the enemy (`body`) stands at `at`:
 * map dressing that does not collide hides it as well.
 */
function shows(g: any, body: THREE.Object3D, part: THREE.Object3D, at: Vec3, eye: THREE.Vector3, height: number): number {
  const cam = (g.rig.camera as THREE.PerspectiveCamera).clone();
  cam.position.copy(eye);
  cam.lookAt(at.x, at.y + height * 0.6, at.z);
  cam.updateMatrixWorld();
  body.position.set(at.x, at.y, at.z);
  body.updateMatrixWorld(true);
  const all = count(mask(g, [part], cam, 960, 540, false));
  return all ? count(mask(g, [part], cam, 960, 540, true)) / all : 0;
}

/** The enemy and around it, three times its size, as a JPEG (the picture is read bottom up). */
function picture(px: Uint8Array, w: number, h: number, box: number[], full = false): string {
  const [x0, y0, x1, y1] = box;
  const size = full ? Math.max(w, h) : Math.max(96, (x1 - x0) * 3, (y1 - y0) * 2);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const left = Math.max(0, Math.round(cx - size / 2)), bottom = Math.max(0, Math.round(cy - size / 2));
  const cw = Math.min(w - left, Math.round(size)), ch = Math.min(h - bottom, Math.round(size));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(cw, ch);
  for (let y = 0; y < ch; y++) {
    const from = ((bottom + y) * w + left) * 4;
    img.data.set(px.subarray(from, from + cw * 4), (ch - 1 - y) * cw * 4);
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** The picture with `roots` and without them, compared where they are. */
function measure(g: any, roots: THREE.Object3D[], s: Shot): Reading {
  const gl: WebGL2RenderingContext = g.renderer.getContext();
  const cam = g.rig.camera;
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  g.draw(cam, false, 0);
  const lit = readScreen(gl, w, h);
  const where = mask(g, roots, cam, w, h, true);
  const shown = roots.map((r) => r.visible);
  for (const r of roots) r.visible = false;
  g.draw(cam, false, 0);
  const bare = readScreen(gl, w, h);
  roots.forEach((r, i) => (r.visible = shown[i]));

  const visions = Object.keys(VISION) as Vision[];
  const sum = visions.map(() => ({ ratio: 0, dE: 0 }));
  const box = [w, h, 0, 0];
  let n = 0;
  for (let i = 0, p = 0; i < where.length; i += 4, p++) {
    if (where[i] < 128) continue;
    n++;
    const a = [LINEAR[lit[i]], LINEAR[lit[i + 1]], LINEAR[lit[i + 2]]];
    const b = [LINEAR[bare[i]], LINEAR[bare[i + 1]], LINEAR[bare[i + 2]]];
    visions.forEach((v, j) => {
      const d = compare(seeAs(v, a), seeAs(v, b));
      sum[j].ratio += Math.log(d.ratio);
      sum[j].dE += d.dE;
    });
    const x = p % w, y = (p / w) | 0;
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  if (n === 0) return { skip: 'not in the picture' };
  const seen = {} as Record<Vision, Seen>;
  visions.forEach((v, j) => (seen[v] = { ratio: Math.round(Math.exp(sum[j].ratio / n) * 100) / 100, dE: Math.round((sum[j].dE / n) * 10) / 10 }));
  return { pixels: n, seen, picture: s.picture ? picture(lit, w, h, s.full ? [w / 2, h / 2, w / 2, h / 2] : box, s.full) : undefined };
}

/** The mech frame a subject is about, or -1 for a pilot or none. */
function frameFor(subject: Subject): number {
  if (subject === 'shield') return BASTION;
  if (subject === 'cloak' || subject === 'moving cloak') return LYNX;
  if (subject === 'mech' || subject === 'drop ring') return HALBERD;
  return -1;
}

export function shoot(s: Shot): Reading {
  const g = D();
  const { world, match, fx } = g;
  const me = g.me;
  const enemy = match.actors.find((a: any) => a.team === s.team);
  const others = match.actors.filter((a: any) => a !== me && a !== enemy);
  const k = match.mechs[enemy.id];
  const frame = frameFor(s.subject);
  const marks = s.subject === 'bullet holes' || s.subject === 'craters';
  const mech = frame >= 0;
  if (mech) k.frame = frame;

  const feet = floorUnder(world, s.from[0], s.from[1], s.from[2]);
  if (!feet) return { skip: 'no floor under the eye' };
  // What has to be in clear view: the floor for what lies on it, else the enemy.
  const low = marks || s.subject === 'drop ring';
  const height = low ? 0.3 : mech ? frameOf(k).body.eye + 1 : 1.8;
  const ahead = Math.atan2(s.to[0] - s.from[0], s.to[1] - s.from[2]);
  const spot = (turn: number): Vec3 | null => {
    const a = ahead + (turn * Math.PI) / 180;
    return floorUnder(world, feet.x + Math.sin(a) * s.dist, Math.max(feet.y, 0) + 3, feet.z + Math.cos(a) * s.dist);
  };

  // Everyone else out of the way, every mech but the enemy's put away, no effects left over.
  for (const a of others) place(g, a.id, AWAY);
  for (const m of match.mechs) if (m !== k) m.state = 'none';
  fx.clear();
  me.alive = true;
  me.inMech = false;
  me.p.crouched = false;
  me.p.grounded = true;
  place(g, me.id, feet);
  const put = (at: Vec3, facing: number): void => {
    enemy.brain.charge = 0;
    if (mech) {
      enemy.inMech = true;
      place(g, enemy.id, AWAY);
      for (const p of [k.pos, g.mechPrev[k.id], g.mechDrawn[k.id]]) Object.assign(p, at);
      const dropping = s.subject === 'drop ring';
      k.state = dropping ? 'dropping' : 'piloted';
      k.stateTime = dropping ? COMBAT.mech.drop.time * 0.5 : 10;
      k.health = frameOf(k).health;
      k.vel.x = k.vel.y = k.vel.z = 0;
      if (s.subject === 'moving cloak') {
        // Across the view.
        k.vel.x = Math.cos(facing) * WALK;
        k.vel.z = -Math.sin(facing) * WALK;
      }
      k.cloak = s.subject.endsWith('cloak') ? 10 : 0;
      const ability = frameOf(k).ability;
      k.shieldUp = s.subject === 'shield';
      k.shield = k.shieldUp && ability.kind === 'shield' ? ability.health : 0;
      k.yaw = facing;
      k.pitch = 0;
      g.mechAvatars[k.id].legYaw = facing;
    } else if (marks) {
      place(g, enemy.id, AWAY);
      k.state = 'none';
    } else {
      enemy.alive = true;
      enemy.inMech = false;
      k.state = 'none';
      place(g, enemy.id, at);
      // A marksman looks across the view, so the laser does too.
      const laser = s.subject.endsWith('laser');
      enemy.p.yaw = facing + (laser ? 1.2 : 0);
      enemy.p.pitch = 0;
      enemy.p.grounded = true;
      g.avatars[enemy.id].heading = enemy.p.yaw;
      if (laser) enemy.brain.charge = s.subject === 'locked laser' ? BOTS.chargeLock : BOTS.chargeLock * 0.5;
    }
  };
  const body = (): THREE.Object3D => (mech ? g.mechAvatars[k.id].root : g.avatars[enemy.id].root);
  const zone = (): THREE.Object3D => g.mechAvatars[k.id].zone;

  // On the line to `to`, or as close beside it as the enemy shows (nearly) whole.
  put(spot(0) ?? feet, 0);
  g.frame(0);
  const eye = (g.rig.camera as THREE.PerspectiveCamera).position.clone();
  let at: Vec3 | null = null;
  for (const turn of ASIDE) {
    const p = spot(turn);
    if (!p || !clear(world, eye, [0.15, 0.5, 0.85].map((f) => ({ x: p.x, y: p.y + height * f, z: p.z })))) continue;
    if (marks || shows(g, body(), s.subject === 'drop ring' ? zone() : body(), p, eye, height) >= WHOLE) {
      at = p;
      break;
    }
  }
  if (!at) return { skip: 'no clear view' };
  const aim = new THREE.Vector3(at.x, at.y + height * 0.6, at.z);
  put(at, Math.atan2(-(eye.x - at.x), -(eye.z - at.z)) + (s.turn * Math.PI) / 180);
  g.input.yaw = Math.atan2(-(aim.x - eye.x), -(aim.z - eye.z));
  g.input.pitch = Math.atan2(aim.y - eye.y, Math.hypot(aim.x - eye.x, aim.z - eye.z));

  // Settle: the camera on its spot, the eye adapted to what it sees (a cloak faded, a
  // shield raised), then the pictures with the clock stopped.
  if (g.pipeline) g.pipeline.firstEye = true;
  g.frame(1);
  g.frame(0);
  if (s.subject === 'tracer') {
    // A round from the enemy's chest to just beside the eye, a few metres out of the muzzle.
    const from = new THREE.Vector3(at.x, at.y + 1.4, at.z);
    fx.tracer(from, { x: eye.x + 1.5, y: eye.y - 0.3, z: eye.z }, TEAM_LOOK[s.team].tracer);
    fx.update(0.03, g.rig.camera);
  }
  if (marks) {
    // A burst's worth on the floor, a little apart.
    const kind = s.subject === 'craters' ? 'crater' : 'bullet';
    for (let i = 0; i < (kind === 'crater' ? 2 : 6); i++) fx.mark(kind, { x: at.x + Math.sin(i * 2.4) * 0.5 * (i % 3), y: at.y, z: at.z + Math.cos(i * 2.4) * 0.5 * (i % 3) }, { x: 0, y: 1, z: 0 }, kind === 'crater' ? 1.2 : 0.3);
  }
  const roots: Record<Subject, () => THREE.Object3D[]> = {
    pilot: () => [body()],
    mech: () => [body()],
    'drop ring': () => [zone()],
    laser: () => [g.avatars[enemy.id].laser],
    'locked laser': () => [g.avatars[enemy.id].laser],
    tracer: () => [fx.tracerMesh],
    shield: () => [g.mechAvatars[k.id].shieldWall],
    cloak: () => [body()],
    'moving cloak': () => [body()],
    'bullet holes': () => [fx.marks.bullet.mesh],
    craters: () => [fx.marks.crater.mesh],
  };
  return measure(g, roots[s.subject](), s);
}
