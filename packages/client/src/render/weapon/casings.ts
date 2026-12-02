import * as THREE from 'three';
import { DETAIL, SuitForge, cyl, withDetail } from '../pilot/vanguard/forge';
import { suitMaterial } from '../pilot/vanguard/surface';
import { ParticleLayer, emitTemplate } from '../fx/particles';
import { fireAtlas, smokeAtlas } from '../fx/textures';
import { GUN_PAL, HALF_PI, zlathe, type GunPal, type P2, type V3 } from './parts';

/**
 * What a shot throws off: spent cases with real weight (they tumble, bounce
 * and come to rest, hot at the mouth for a moment), the muzzle flash shaped by
 * each barrel's muzzle device, and the first-person arm's own smoke, steam and
 * sparks.
 */

// ---------------------------------------------------------------------------
// Cases

export type CaseKind = 'shell' | 'rifle' | 'magnum';
export const CASE_KINDS: readonly CaseKind[] = ['shell', 'rifle', 'magnum'];

/** Case sizes: the arm's weapon is heavy, its rounds a size up from a rifle's. */
export const CASES: Record<CaseKind, { r: number; len: number }> = {
  shell: { r: 0.0098, len: 0.042 },
  rifle: { r: 0.0052, len: 0.03 },
  magnum: { r: 0.0072, len: 0.05 },
};

/** A loaded round's overall length, head to tip. */
export function roundLength(kind: CaseKind): number {
  return CASES[kind].len * (kind === 'shell' ? 1 : 1.46);
}

/** A case along Z, mouth to -Z, centred: a printed shell (hull and brass head) or a bottlenecked case; `live` with its bullet or crimp. */
export function caseGeometry(kind: CaseKind, K: GunPal, live = false): THREE.BufferGeometry {
  const { r, len } = CASES[kind];
  const f = new SuitForge<'p'>(0);
  const at: V3 = [0, 0, len / 2];
  if (kind === 'shell') {
    const head = len * 0.26;
    f.add(
      'p',
      zlathe(
        [
          [0.0001, 0],
          [r * 1.07, 0],
          [r * 1.07, 0.0016],
          [r * 1.0, 0.002],
          [r * 1.0, head],
          [r * 0.97, head + 0.0006],
          [0.0001, head + 0.0006],
        ],
        20,
      ),
      K.head,
      at,
    );
    // The hull, its mouth folded shut in a star crimp (or open, once fired).
    const hull: P2[] = [
      [0.0001, head],
      [r * 0.97, head],
      [r * 0.97, len - 0.004],
      [r * 0.9, len - 0.0012],
    ];
    if (live) hull.push([r * 0.4, len], [0.0001, len - 0.0006]);
    else hull.push([r * 0.84, len], [r * 0.82, len - 0.002], [r * 0.6, len - 0.004]);
    f.add('p', zlathe(hull, 20), K.hull, at);
    f.add('p', cyl(r * 0.32, 0.0008, 10).rotateX(HALF_PI), K.brass, [0, 0, len / 2 + 0.0003]);
  } else {
    const neck = kind === 'rifle' ? 0.62 : 0.58;
    f.add(
      'p',
      zlathe(
        [
          [0.0001, 0],
          [r * 1.02, 0],
          [r * 1.02, 0.0012],
          [r * 0.8, 0.0018],
          [r * 0.8, 0.0028],
          [r, 0.0036],
          [r * 0.96, len * 0.72],
          [r * neck, len * 0.84],
          [r * neck, len],
          [r * neck * 0.82, len],
          [r * neck * 0.82, len * 0.86],
          [0.0001, len * 0.86],
        ],
        18,
      ),
      K.rifle,
      at,
    );
    f.add('p', cyl(r * 0.36, 0.0008, 10).rotateX(HALF_PI), K.brass, [0, 0, len / 2 + 0.0003]);
    if (live) {
      // The bullet: a jacketed spitzer seated in the neck.
      const b = r * neck;
      f.add(
        'p',
        zlathe(
          [
            [b, 0],
            [b, len * 0.3],
            [b * 0.74, len * 0.47],
            [b * 0.3, len * 0.58],
            [0.0001, len * 0.6],
          ],
          16,
        ),
        K.copper,
        [0, 0, -len / 2 + len * 0.14],
      );
    }
  }
  return f.build().p!.body!;
}

interface Case {
  kind: CaseKind;
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  age: number;
  life: number;
  heat: number;
  rest: boolean;
  smokeT: number;
  /** Height of the ground under it, or null to let it fall out of sight. */
  floor: number | null;
}

const tq = new THREE.Quaternion();
const tv = new THREE.Vector3();
const tm = new THREE.Matrix4();
const ts = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

/** What `Casings` lets out of a puff: gun smoke from a hot case mouth. */
export type PuffFn = (p: THREE.Vector3, vx: number, vy: number, vz: number, size0: number, size1: number, life: number, alpha: number) => void;

/**
 * The cases one side's guns have thrown, drawn instanced: one draw per kind
 * of case, and only while any of that kind is out. Live cases are kept packed
 * at the front of each kind's instances, so the draw covers no more than are out.
 */
export class Casings {
  readonly root = new THREE.Group();
  private readonly meshes = {} as Record<CaseKind, THREE.InstancedMesh>;
  private readonly heats = {} as Record<CaseKind, THREE.InstancedBufferAttribute>;
  private readonly live = {} as Record<CaseKind, Case[]>;
  /** Seconds a case lies once it has come to rest. */
  rest = 4;
  /** The scale the cases are drawn at (the first-person arm is drawn at 0.78). */
  scale = 1;
  /** Checked every frame while a case flies: true takes it out (`escaped` gets it first). */
  leaves: ((p: THREE.Vector3, age: number) => boolean) | null = null;
  escaped: ((kind: CaseKind, p: THREE.Vector3, v: THREE.Vector3, q: THREE.Quaternion, heat: number) => void) | null = null;
  /** Smoke from a hot mouth, or null for none. */
  puff: PuffFn | null = null;

  constructor(
    side: 0 | 1,
    /** The most of each kind out at once: past it, the oldest goes. */
    private readonly pool: number,
    /** Detail level of the case's shape. */
    level: number,
    shadows: boolean,
    /**
     * The most metallic a case may look: 1 where the scene has reflections to
     * show (the arm's view), less in the world, which has none, so brass keeps its colour.
     */
    metalCap = 1,
  ) {
    const K = GUN_PAL[side];
    for (const kind of CASE_KINDS) {
      const geo = withDetail(DETAIL[level], () => caseGeometry(kind, K));
      const heat = new THREE.InstancedBufferAttribute(new Float32Array(pool), 1);
      heat.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('heat', heat);
      // A plastic shotgun hull barely shows its heat; brass shows it at the mouth.
      const mesh = new THREE.InstancedMesh(geo, casingMaterial(CASES[kind].len, kind === 'shell' ? 0.3 : 1, metalCap), pool);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = shadows;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes[kind] = mesh;
      this.heats[kind] = heat;
      this.live[kind] = [];
      this.root.add(mesh);
    }
  }

  /** Throw a case from `p` along `v`, lying along the bore `q`; `floor` is the ground's height under it (null: none). */
  spawn(kind: CaseKind, p: THREE.Vector3, v: THREE.Vector3, q: THREE.Quaternion, floor: number | null, heat = 1): void {
    const list = this.live[kind];
    if (list.length >= this.pool) list.shift();
    // Tumbling end over end, the way a case leaves a port, with a little roll about its own axis.
    const w = tv.copy(X).applyQuaternion(q).multiplyScalar(18 + Math.random() * 14).clone();
    w.addScaledVector(ts.copy(Z).applyQuaternion(q), (Math.random() - 0.5) * 30);
    w.y += (Math.random() - 0.5) * 8;
    list.push({ kind, p: p.clone(), v: v.clone(), q: q.clone(), w, age: 0, life: 9, heat, rest: false, smokeT: 0, floor });
  }

  /** Cases out, of every kind. */
  get count(): number {
    let n = 0;
    for (const kind of CASE_KINDS) n += this.live[kind].length;
    return n;
  }

  update(dt: number): void {
    for (const kind of CASE_KINDS) {
      const list = this.live[kind];
      const mesh = this.meshes[kind];
      const heats = this.heats[kind];
      const rad = CASES[kind].r * this.scale;
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i];
        c.age += dt;
        c.heat = Math.max(0, c.heat - dt * 1.7);
        if (c.rest) c.life -= dt;
        else this.fly(c, dt, rad);
        if (!c.rest && this.leaves?.(c.p, c.age)) {
          this.escaped?.(kind, c.p, c.v, c.q, c.heat);
          list.splice(i, 1);
          continue;
        }
        if (c.life <= 0 || (c.floor === null && c.age > 3) || c.age > 20) list.splice(i, 1);
      }
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const s = this.scale * Math.min(1, c.life / 0.4);
        mesh.setMatrixAt(i, tm.compose(c.p, c.q, ts.setScalar(s)));
        heats.setX(i, c.heat);
      }
      mesh.count = list.length;
      if (list.length) {
        mesh.instanceMatrix.needsUpdate = true;
        heats.needsUpdate = true;
      }
    }
  }

  private fly(c: Case, dt: number, rad: number): void {
    c.v.y -= 9.8 * dt;
    c.v.multiplyScalar(Math.exp(-0.4 * dt));
    c.p.addScaledVector(c.v, dt);
    const ang = c.w.length() * dt;
    if (ang > 1e-6) {
      tq.setFromAxisAngle(tv.copy(c.w).normalize(), ang);
      c.q.premultiply(tq);
    }
    // A wisp of smoke trails from the mouth while it is hot.
    c.smokeT += dt;
    if (this.puff && c.heat > 0.35 && c.smokeT > 0.035) {
      c.smokeT = 0;
      tv.set(0, 0, -CASES[c.kind].len * 0.5 * this.scale).applyQuaternion(c.q).add(c.p);
      this.puff(tv, 0, 0.05, 0, 0.003 * this.scale, 0.03 * this.scale, 0.4, 0.14);
    }
    if (c.floor === null || c.p.y >= c.floor + rad) return;
    c.p.y = c.floor + rad;
    if (c.v.y < -0.35) {
      // A bounce: it rings off the floor, loses most of its speed and turns over.
      c.v.y = -c.v.y * 0.3;
      c.v.x *= 0.55;
      c.v.z *= 0.55;
      c.w.multiplyScalar(0.55).add(tv.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14));
      return;
    }
    // At rest it lies on its side.
    c.rest = true;
    c.life = this.rest;
    const axis = tv.copy(Z).applyQuaternion(c.q);
    axis.y = 0;
    if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
    axis.normalize();
    c.q.setFromUnitVectors(Z, axis);
    tq.setFromAxisAngle(axis, Math.random() * Math.PI * 2);
    c.q.premultiply(tq);
  }

  clear(): void {
    for (const kind of CASE_KINDS) {
      this.live[kind].length = 0;
      this.meshes[kind].count = 0;
    }
  }

  /** Put one case of each kind out, for the card to make their shader before play. Returns the way back. */
  showAll(): () => void {
    for (const kind of CASE_KINDS) if (this.meshes[kind].count === 0) this.meshes[kind].count = 1;
    return () => {
      for (const kind of CASE_KINDS) this.meshes[kind].count = this.live[kind].length;
    };
  }
}

/** The suit material, and the heat a case carries out of the chamber glowing at its mouth. */
function casingMaterial(len: number, glow: number, metalCap: number): THREE.MeshStandardMaterial {
  const m = suitMaterial({ grime: 0, chips: 0 });
  // Runs after the suit's own change (surface.ts keeps both).
  m.onBeforeCompile = (s) => {
    s.uniforms.uLen = { value: len };
    s.uniforms.uGlow = { value: glow };
    s.uniforms.uMetalCap = { value: metalCap };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float heat;\nvarying float vHeat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = heat;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHeat;\nuniform float uLen;\nuniform float uGlow;\nuniform float uMetalCap;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
metalnessFactor = min(metalnessFactor, uMetalCap);
{
  // Only the mouth, where the powder burned, runs hot: a dull red that cools in half a second.
  float w = smoothstep(0.62, 1.0, 0.5 - vObjPos.z / uLen);
  float h = vHeat * vHeat * w * uGlow;
  vec3 hc = mix(vec3(0.38, 0.05, 0.01), vec3(0.9, 0.3, 0.06), smoothstep(0.5, 1.0, h));
  totalEmissiveRadiance += hc * 1.1 * h;
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  // Polished brass turning in front of the eye must not flare: glints are held below the bloom's threshold.
  float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  if (peak > 0.5) outgoingLight *= (0.5 + 0.28 * (1.0 - exp(-(peak - 0.5) / 0.28))) / peak;
}
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'dropline-casing';
  return m;
}

// ---------------------------------------------------------------------------
// Muzzle flash

/** How a muzzle device shapes the blast: straight out, and jets out of its ports. */
export interface FlashStyle {
  /** Length of the forward flame and width of the star, metres. */
  len: number;
  width: number;
  /** Side jets, in the muzzle's space: where they leave and which way. */
  jets: { at: V3; dir: V3; len: number; width: number }[];
  /** How bright a light it throws on what is round it. */
  light: number;
}

let starTex: THREE.CanvasTexture | null = null;
let tongueTex: THREE.CanvasTexture | null = null;

/** The flash seen head-on: a hot core with uneven spikes. */
function star(): THREE.CanvasTexture {
  if (starTex) return starTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,240,1)');
  grd.addColorStop(0.12, 'rgba(255,220,150,0.95)');
  grd.addColorStop(0.35, 'rgba(255,140,40,0.35)');
  grd.addColorStop(1, 'rgba(255,90,10,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  g.translate(64, 64);
  for (let i = 0; i < 9; i++) {
    g.rotate((Math.PI * 2) / 9 + (i % 3) * 0.12);
    const l = 35 + ((i * 37) % 25);
    const sg = g.createLinearGradient(0, 0, l, 0);
    sg.addColorStop(0, 'rgba(255,230,170,0.9)');
    sg.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = sg;
    g.beginPath();
    g.moveTo(0, -3.5);
    g.lineTo(l, 0);
    g.lineTo(0, 3.5);
    g.closePath();
    g.fill();
  }
  starTex = new THREE.CanvasTexture(c);
  starTex.colorSpace = THREE.SRGBColorSpace;
  return starTex;
}

/** The flash from the side: a tongue of flame from its root (left) to its tip (right). */
function tongue(): THREE.CanvasTexture {
  if (tongueTex) return tongueTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++) {
      const u = x / 127;
      const v = (y / 63 - 0.5) * 2;
      // Wide near the root, a pinch, a bulb of burning gas, then a thin tip.
      const w = 0.28 + 0.55 * Math.sin(Math.min(1, u * 1.25) * Math.PI) * (1 - u * 0.5) + 0.12 * Math.sin(u * 23 + 1.3) * (1 - u);
      const d = Math.abs(v) / Math.max(0.05, w);
      let b = Math.max(0, 1 - d * d) * (1 - u) ** 0.8;
      b *= 0.75 + 0.25 * Math.sin(u * 40 + v * 7);
      const core = Math.max(0, 1 - d * 3) * Math.max(0, 1 - u * 2.2);
      const i = (y * 128 + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = Math.min(255, 120 + 135 * (core + b * 0.5));
      img.data[i + 2] = Math.min(255, 30 + 200 * core);
      img.data[i + 3] = Math.min(255, 255 * (b + core));
    }
  g.putImageData(img, 0, 0);
  tongueTex = new THREE.CanvasTexture(c);
  tongueTex.colorSpace = THREE.SRGBColorSpace;
  return tongueTex;
}

function flashMat(tex: THREE.Texture, k: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color(k, k * 0.92, k * 0.85),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

const PLANE = new THREE.PlaneGeometry(1, 1);
const TONGUE = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0).rotateY(HALF_PI);
const FWD = new THREE.Vector3(0, 0, -1);

/** Two crossed quads, rooted at the origin and running 1 m along -Z. */
function crossed(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const a = new THREE.Mesh(TONGUE, mat);
  const b = new THREE.Mesh(TONGUE, mat);
  b.rotation.z = HALF_PI;
  g.add(a, b);
  return g;
}

/**
 * The flash at the muzzle: a star seen head-on, a tongue of flame forward and
 * the jets the muzzle device's ports throw. Three frames and gone. It lights
 * nothing itself (a light coming and going would rebuild every shader); the
 * owner lights the scene from `light`.
 */
export class MuzzleFlash {
  readonly root = new THREE.Group();
  /** 0..1 now: how much light the flash throws. */
  light = 0;
  private readonly starMesh: THREE.Mesh;
  private readonly main: THREE.Group;
  private readonly jets: THREE.Group[] = [];
  private readonly mats: THREE.MeshBasicMaterial[];
  private t = 0;
  private bright = 1;

  constructor(jets = 6) {
    const ms = flashMat(star(), 4);
    const mt = flashMat(tongue(), 3.2);
    this.mats = [ms, mt];
    this.starMesh = new THREE.Mesh(PLANE, ms);
    this.main = crossed(mt);
    this.root.add(this.starMesh, this.main);
    for (let i = 0; i < jets; i++) {
      const j = crossed(mt);
      this.jets.push(j);
      this.root.add(j);
    }
    this.root.visible = false;
  }

  fire(style: FlashStyle): void {
    this.t = 1;
    this.bright = style.light;
    const k = 0.8 + Math.random() * 0.45;
    this.starMesh.scale.setScalar(style.width * k);
    this.starMesh.rotation.z = Math.random() * Math.PI * 2;
    this.starMesh.position.z = -0.004;
    this.main.scale.set(style.width * 0.5 * k, style.width * 0.5 * k, style.len * k);
    this.main.rotation.z = Math.random() * Math.PI;
    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i];
      const s = style.jets[i];
      j.visible = !!s;
      if (!s) continue;
      const kk = 0.75 + Math.random() * 0.5;
      j.position.set(...s.at);
      j.quaternion.setFromUnitVectors(FWD, tv.set(...s.dir).normalize());
      j.scale.set(s.width * kk, s.width * kk, s.len * kk);
    }
    this.root.visible = true;
  }

  update(dt: number): void {
    if (this.t <= 0) return;
    // Three frames at 60 fps: full, half, gone.
    this.t = Math.max(0, this.t - dt * 22);
    const a = this.t * this.t;
    this.mats[0].opacity = a;
    this.mats[1].opacity = a;
    this.light = a * this.bright;
    this.root.visible = this.t > 0;
  }

  /** Shown (at no strength) for the card to make its shader before play. Returns the way back. */
  showAll(): () => void {
    const was = this.root.visible;
    this.root.visible = true;
    return () => (this.root.visible = was);
  }

  dispose(): void {
    for (const m of this.mats) m.dispose();
  }
}

// ---------------------------------------------------------------------------
// The first-person arm's smoke, steam and sparks, in the game's particle layer.

export class NearFx {
  readonly smoke: ParticleLayer;
  readonly sparks: ParticleLayer;
  private readonly e = emitTemplate();

  constructor(scene: THREE.Scene, smoke = 220, sparks = 90) {
    this.smoke = new ParticleLayer({ capacity: smoke, map: smokeAtlas(), additive: false, sorted: true, nearFade: [0.02, 0.12] });
    this.sparks = new ParticleLayer({ capacity: sparks, map: fireAtlas(), additive: true, sorted: false, nearFade: [0, 0.01] });
    this.setLight(1);
    scene.add(this.smoke.mesh, this.sparks.mesh);
  }

  setLight(gain: number): void {
    this.smoke.setLight(new THREE.Color(1.05, 1.07, 1.12).multiplyScalar(gain), new THREE.Color(0.38, 0.42, 0.47).multiplyScalar(gain));
  }

  /** A puff: grey gun smoke (`shade` < 1) or white steam. */
  puff(p: THREE.Vector3, vx: number, vy: number, vz: number, size0: number, size1: number, life: number, alpha: number, shade = 0.75): void {
    const e = Object.assign(this.e, emitTemplate());
    e.x = p.x;
    e.y = p.y;
    e.z = p.z;
    e.vx = vx;
    e.vy = vy;
    e.vz = vz;
    e.life = life;
    e.size0 = size0;
    e.size1 = size1;
    e.r0 = e.g0 = e.b0 = shade;
    e.r1 = e.g1 = e.b1 = shade * 1.05;
    e.alpha = alpha;
    e.fadeIn = 0.06;
    e.drag = 2.2;
    e.gravity = -0.12;
    e.spin = (Math.random() - 0.5) * 2;
    this.smoke.emit(e);
  }

  /** A spark or ember, drawn as a streak. */
  spark(p: THREE.Vector3, v: THREE.Vector3, life: number, size: number): void {
    const e = Object.assign(this.e, emitTemplate());
    e.x = p.x;
    e.y = p.y;
    e.z = p.z;
    e.vx = v.x;
    e.vy = v.y;
    e.vz = v.z;
    e.life = life;
    e.size0 = size;
    e.size1 = size * 0.4;
    e.r0 = 3;
    e.g0 = 1.6;
    e.b0 = 0.6;
    e.r1 = 1.4;
    e.g1 = 0.3;
    e.b1 = 0.05;
    e.alpha = 1;
    e.fadeIn = 0;
    e.drag = 1.2;
    e.gravity = 4;
    e.tile = 3;
    e.stretch = 0.02;
    this.sparks.emit(e);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.smoke.update(dt, camera, 0.05, 0);
    this.sparks.update(dt, camera, 0, 0);
  }
}
