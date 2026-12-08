import * as THREE from 'three';
import type { MapData, MapEnv } from '@dropline/shared';
import f5 from '../../../../../../assets/fonts/barlow-condensed-latin-500-normal.woff2?url';
import f6 from '../../../../../../assets/fonts/barlow-condensed-latin-600-normal.woff2?url';
import f7 from '../../../../../../assets/fonts/barlow-condensed-latin-700-normal.woff2?url';
import { lightFormat } from '../../pipeline';
import type { Memory, QualityPreset } from '../../quality';
import type { World } from '../world';
import { Air } from './air';
import { BAKED, load, unloaded } from './baked';
import { Batch } from './batch';
import { MIRROR_LEVEL } from './blocks';
import { G, LAMPS, SUN_DIR } from './glsl';
import { Kit } from './kit';
import { ORG, PD, type LightVolumes } from './light';
import { adopt } from './lit';
import { compile } from './material';
import { piecesOf, printPieces } from './pieces';
import { dress } from './places/dress';
import { Press } from './press';
import * as S from './shaders';
import { Seen } from './seen';
import { Sight } from './sight';
import sightTable from './sightTable.json';
import { Touch } from './touch';
import { LAYERS } from './textures';
import type { LayerPictures } from './unpack';

/**
 * Spire Nine drawn the new way: the same layout as ever (it reads the boxes of
 * data/maps/spire-nine.json and draws over them), with its own surfaces, baked
 * light, sky, wet ground and air.
 */

/** While the files come in, the card works on the shaders and the shapes are built. */
export async function loadSpireNine(renderer: THREE.WebGLRenderer, map: MapData, quality: QualityPreset): Promise<World> {
  const light = load('light');
  const place = new SpireNine(renderer, map, quality);
  await place.build(load('surfaces'), load('signs'));
  const l = await light;
  if (l) useLight(l);
  return place;
}

/** Put the bounced light up for every material. */
function useLight(v: LightVolumes): void {
  const volume = (d: Uint32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, tiers: number): THREE.Data3DTexture => {
    const t = new THREE.Data3DTexture(d, PD[0], PD[1] * tiers, PD[2]);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 4;
    t.needsUpdate = true;
    // The card has its own copy from then on.
    t.onUpdate = () => ((t.image as { data: unknown }).data = null);
    return t;
  };
  const light = volume(v.light, 1);
  light.format = THREE.RGBFormat;
  light.type = THREE.UnsignedInt5999Type;
  G.uGiL.value = light;
  G.uGiD.value = volume(v.dir, 3);
  G.uGiOrg.value.set(...ORG);
  G.uGiDim.value.set(...PD);
  G.uGiOn.value = 1;
}

/** Signs are painted in the game's own font, which has to be there by then. Without it they come out in the fallback. */
export async function fonts(): Promise<void> {
  await Promise.all(
    ([[500, f5], [600, f6], [700, f7]] as const).map(async ([w, u]) => {
      try {
        document.fonts.add(await new FontFace('Barlow Condensed', `url(${u})`, { weight: String(w) }).load());
      } catch {
        // The page's own stylesheet may still bring it.
      }
    }),
  );
}

/** Field of view the detail distances are set for. */
const TAN = Math.tan((31 * Math.PI) / 180);

/** Texels the sun's shadow is wide: about 4 cm each. */
const SHADOW = 4096;
/** How far its edge is blurred, as a share of its width. */
const SOFT = 2.3 / 8192;

/** How far the drawn surface may be from the solid one, in metres: what the fit check allows (tools/fit.ts). */
const TOUCH = 0.4;

/** Hand the lit lamps to the shaders. Returns how many. */
function put(lamps: readonly THREE.PointLight[], at: THREE.Vector4[], colour: THREE.Vector3[]): number {
  let n = 0;
  for (const l of lamps) {
    if (n === LAMPS) break;
    if (l.intensity < 0.02 || !l.visible) continue;
    at[n].set(l.position.x, l.position.y, l.position.z, l.distance);
    colour[n++].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity);
  }
  return n;
}

const never = (): boolean => false;
/** Frames the reflection is still drawn after the wet ground was last on screen: so it does not blink at the edge of view. */
const KEEP = 20;

export class SpireNine implements World {
  readonly group = new THREE.Group();
  readonly env: Partial<MapEnv> = { sunDir: [-70, 37, 34] };
  // The eye adapts to the picture with the fog in it; the approved pictures were exposed for the one without.
  readonly exposure = 1.04;
  /** Counted for the checks: triangles and draw calls of the last reflection, and of everything at each level. */
  readonly stats = { mirror: { tris: 0, calls: 0 }, solid: [0, 0, 0, 0], leaf: [0, 0, 0, 0], glow: [0, 0, 0, 0], bytes: 0, copied: { parts: 0, times: 0, saved: 0 } };
  /** For the checks: draw everything, whatever the sight table says. */
  everything = false;

  private ground!: THREE.Mesh;
  /** Whether the wet ground is on screen: only it shows the reflection. */
  private groundSeen!: Seen;
  /** The eye the last frame was drawn from. */
  private eye: THREE.Camera | null = null;
  private batches: Batch[] = [];
  private points!: THREE.Points;
  private air: Air | null = null;
  private touching!: Touch;
  private readonly refl: THREE.WebGLRenderTarget;
  private readonly mirror = new THREE.PerspectiveCamera();
  private memory: Memory;
  private mirrors: boolean;
  private fogSteps: number;
  /** Low: the surfaces' simpler shader (shaders.ts LITE). */
  private lite: boolean;
  private surfaceMats: THREE.ShaderMaterial[] = [];
  /** Blocks that cannot be seen from where the eye is. */
  sight!: Sight;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly map: MapData,
    quality: QualityPreset,
  ) {
    this.memory = quality.memory;
    this.mirrors = quality.samples >= 4;
    this.fogSteps = this.mirrors ? 30 : 15;
    this.lite = quality.samples === 0;
    this.refl = new THREE.WebGLRenderTarget(4, 4, { ...lightFormat(renderer), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  }

  async build(files: Promise<LayerPictures[] | null>, picture: Promise<ImageBitmap | null>): Promise<void> {
    const press = new Press(this.renderer);
    const mat = {
      solid: S.surfaceMaterial(false),
      ground: S.surfaceMaterial(true),
      leaf: S.leafMaterial(),
      glow: S.glowMaterial(),
      win: S.windowMaterial(),
      sky: S.skyMaterial(),
      point: S.pointMaterial(),
      tower: S.towerMaterial(),
      decal: S.signMaterial('decal'),
      neon: S.signMaterial('neon'),
      smoke: S.smokeMaterial(),
      glass: S.glassMaterial(),
      holo: S.holoMaterial(),
      cone: S.coneMaterial(),
    };
    this.surfaceMats = [mat.solid, mat.ground];
    this.setLite();
    compile(this.renderer, Object.values(mat));

    let kit = new Kit(BAKED.signs);
    dress(kit, this.map);
    // Only while signs are being changed: the test asks for a bake before that is done.
    const { missing } = kit.atlas;
    if (missing) console.warn(`${missing} signs are not in the baked picture (pnpm bake:spire-nine): painting them all`);
    const signs = await picture;
    if (!signs || missing) {
      await fonts();
      kit = new Kit();
      dress(kit, this.map);
    }
    this.air ??= new Air(this.renderer, kit.steam, this.fogSteps);

    const pieces = piecesOf(kit);
    const all = [...pieces.solid, ...pieces.leaf, ...pieces.glow];
    this.sight = new Sight(sightTable, printPieces(all));
    // With little memory there are no rounded edges and nothing for reflections, which that setting does not draw.
    if (this.memory === 'little') for (const p of all) p.levels = [p.levels[1], p.levels[1], p.levels[2], null];
    const solid = new Batch(pieces.solid, mat.solid);
    const leaf = new Batch(pieces.leaf, mat.leaf);
    const glow = new Batch(pieces.glow, mat.glow);
    this.batches = [solid, leaf, glow];
    this.stats.solid = solid.tris;
    this.stats.leaf = leaf.tris;
    this.stats.glow = glow.tris;
    this.stats.copied = pieces.copied;
    this.stats.bytes = this.batches.reduce((s, b) => s + b.bytes, 0);

    // The ground is in no block: it is always in view, and its wet surface is a shader of its own.
    this.ground = new THREE.Mesh(kit.ground.whole(), mat.ground);
    this.groundSeen = new Seen(this.renderer, this.ground, (c) => c === this.eye);
    const win = kit.win.mesh(mat.win);
    const order = <T extends THREE.Object3D>(o: T, n: number): T => {
      o.renderOrder = n;
      return o;
    };
    const sky = order(new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 32), mat.sky), 5);
    sky.frustumCulled = false;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(kit.pts.p, 3));
    pg.setAttribute('aPt', new THREE.Float32BufferAttribute(kit.pts.a, 4));
    pg.setAttribute('aTint', new THREE.Float32BufferAttribute(kit.pts.t, 3));
    this.points = order(new THREE.Points(pg, mat.point), 16);
    this.points.frustumCulled = false;
    this.group.add(
      this.ground,
      ...this.batches.map((b) => b.mesh),
      win,
      kit.towers.mesh(mat.tower),
      sky,
      order(kit.decals.mesh(mat.decal), 10),
      order(kit.puffs.mesh(mat.smoke), 11),
      order(kit.neons.mesh(mat.neon), 12),
      order(kit.glasses.mesh(mat.glass), 13),
      order(kit.holos.mesh(mat.holo), 14),
      order(kit.cones.mesh(mat.cone), 15),
      this.points,
    );
    this.group.traverse((o) => (o.matrixAutoUpdate = false));
    const floor = this.ground.geometry;
    floor.computeBoundingBox();
    this.touching = new Touch([
      ...solid.standing(0),
      { position: floor.getAttribute('position') as THREE.BufferAttribute, index: floor.index!, start: 0, count: floor.index!.count, matrix: new THREE.Matrix4(), box: floor.boundingBox! },
    ]);

    this.pictures(press, await files, kit.atlas.canvas ?? signs!);
    signs?.close();
    if (!G.uEnv.value) this.skyCube(sky);
    // Rounded edges cast the shadow of a plain box; leaves cast all of theirs.
    solid.all(1);
    leaf.all(0);
    this.shadow([this.ground, solid.mesh, win, leaf.mesh]);
  }

  /** More than it was built with: made again, sharper and rounder. (With less it stays as it is until the page is loaded again.) */
  private async grow(): Promise<void> {
    const [layers, signs] = await Promise.all([load('surfaces'), load('signs'), fonts()]);
    for (const b of this.batches) b.mesh.dispose();
    for (const o of this.group.children as THREE.Mesh[]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.group.clear();
    for (const u of [G.uTexA, G.uTexB, G.uTexC, G.uAtlas, G.uShadow]) {
      Press.drop(this.renderer, u.value);
      u.value = null;
    }
    await this.build(Promise.resolve(layers), Promise.resolve(signs));
  }

  /** The surfaces and signs, onto the card. Surfaces that cannot be had are plain: one colour each. */
  private pictures(press: Press, layers: LayerPictures[] | null, signs: TexImageSource): void {
    press.begin();
    try {
      if (layers) {
        const { a, b, c } = press.surfaces(layers, this.memory === 'full' ? 0 : 1);
        G.uTexA.value = a;
        G.uTexB.value = b;
        G.uTexC.value = c;
      }
      G.uAtlas.value = press.picture2d(signs, this.memory === 'little' ? 1 : 0);
    } catch (e) {
      console.warn("Spire Nine's pictures could not be pressed; the map does without.", e);
    }
    press.done();
    if (G.uTexA.value) return;
    const plain = (of: (p: number[]) => number[]): THREE.DataArrayTexture => {
      const t = new THREE.DataArrayTexture(new Uint8Array(BAKED.plain.flatMap(of)), 1, 1, LAYERS.length);
      t.needsUpdate = true;
      return t;
    };
    G.uTexA.value = plain((p) => p.slice(0, 4));
    G.uTexB.value = plain(() => [128, 128, 0, 255]);
    G.uTexC.value = plain((p) => [p[4], p[5], 0, 255]);
  }

  readonly missing: ReadonlySet<string> = unloaded;

  calm(on: boolean): void {
    G.uCalm.value = on ? 1 : 0;
  }

  setQuality(q: QualityPreset): void {
    this.mirrors = q.samples >= 4;
    this.fogSteps = q.samples >= 4 ? 30 : 15;
    if (this.air) this.air.steps = this.fogSteps;
    this.lite = q.samples === 0;
    this.setLite();
    const order: Memory[] = ['little', 'half', 'full'];
    if (order.indexOf(q.memory) > order.indexOf(this.memory)) {
      this.memory = q.memory;
      void this.grow();
    }
  }

  adopt(m: THREE.Material, near: boolean): void {
    adopt(m, near);
  }

  touch(pos: THREE.Vector3Like, normal: THREE.Vector3Like): { pos: THREE.Vector3; normal: THREE.Vector3 } | null {
    const n = new THREE.Vector3(normal.x, normal.y, normal.z);
    const from = new THREE.Vector3(pos.x, pos.y, pos.z).addScaledVector(n, TOUCH);
    const hit = this.touching.ray(from, n.clone().negate(), TOUCH * 2);
    return hit && { pos: from.addScaledVector(n, -hit.dist), normal: hit.normal };
  }

  moving(camera: THREE.Camera, lamps: readonly THREE.PointLight[], near: readonly THREE.PointLight[], sun: THREE.DirectionalLight | null): void {
    G.uEyeMat.value.copy(camera.matrixWorld);
    G.uLampN.value = put(lamps, G.uLampP.value, G.uLampC.value);
    G.uNearN.value = put(near, G.uNearP.value, G.uNearC.value);
    // The first-person scene is seen from its own middle: to where that is in the world.
    for (let i = 0; i < G.uNearN.value; i++) {
      const p = G.uNearP.value[i], reach = p.w;
      p.setW(1).applyMatrix4(camera.matrixWorld).setW(reach);
    }
    const picture = this.renderer.shadowMap.enabled && sun ? sun.shadow.map : null;
    G.uMove.value = picture?.depthTexture ?? null;
    G.uMoveOn.value = G.uMove.value ? 1 : 0;
    if (!sun || !picture) return;
    G.uMoveMat.value = sun.shadow.matrix;
    G.uMovePx.value.set(1 / picture.width, 1 / picture.height);
  }

  prepare(camera: THREE.PerspectiveCamera, width: number, height: number, dt: number, layered: boolean): void {
    G.uTime.value += dt;
    const zoom = TAN / Math.tan((camera.fov * Math.PI) / 360);
    (this.points.material as THREE.ShaderMaterial).uniforms.uPx.value = height * 0.9 * zoom;
    G.uAirMode.value = 0;
    this.eye = camera;
    this.groundSeen.update();
    if (this.mirrors && layered && G.uWet.value > 0 && this.groundSeen.since < KEEP) this.reflect(camera, width, height);
    else {
      G.uReflOn.value = 0;
      this.stats.mirror.tris = this.stats.mirror.calls = 0;
    }
    const e = camera.matrixWorld.elements;
    const hidden = this.everything ? never : this.sight.hider(e[12], e[13], e[14]);
    for (const b of this.batches) b.pick(camera, zoom, hidden);
    // Solid things get their air from the pipeline when it draws in layers.
    if (!layered) G.uAirMode.value = 2;
  }

  fog(camera: THREE.PerspectiveCamera, depth: THREE.Texture, width: number, height: number): THREE.Texture {
    const t = this.air!.draw(camera, depth, width, height);
    G.uAirFog.value = t;
    G.uAirPx.value.set(1 / width, 1 / height);
    return t;
  }

  seeThrough(shade: THREE.Texture | null, amount: number): void {
    G.uAirAo.value = shade;
    G.uAirShade.value = shade ? amount : 0;
    G.uAirMode.value = 1;
  }

  warm(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    if (!this.mirrors) return;
    camera.updateMatrixWorld();
    this.reflect(camera, width, height);
    G.uReflOn.value = 0;
  }

  /** Gives the surfaces the shader the setting asks for. */
  private setLite(): void {
    for (const m of this.surfaceMats) {
      if ('LITE' in m.defines === this.lite) continue;
      if (this.lite) m.defines.LITE = '';
      else delete m.defines.LITE;
      m.needsUpdate = true;
    }
  }

  /** The world as the wet ground shows it: seen from as far below the ground as the eye is above. */
  private reflect(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    const { renderer: r, mirror, refl } = this;
    if (refl.width !== width >> 1 || refl.height !== height >> 1) refl.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1));
    const e = camera.matrixWorld.elements;
    const p = new THREE.Vector3(e[12], -e[13], e[14]);
    const f = new THREE.Vector3(-e[8], e[9], -e[10]);
    mirror.copy(camera, false);
    mirror.position.copy(p);
    mirror.up.set(-e[4], e[5], -e[6]);
    mirror.lookAt(p.clone().add(f));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
    mirror.layers.enableAll();
    G.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
    this.ground.visible = this.points.visible = false;
    G.uClip.value = 0.015;
    G.uReflOn.value = 0;
    G.uRefl.value = null;
    for (const b of this.batches) b.pick(mirror, 1, never, MIRROR_LEVEL);
    const { triangles, calls } = r.info.render;
    r.setRenderTarget(refl);
    r.clear();
    r.render(this.group, mirror);
    this.stats.mirror.tris = r.info.render.triangles - triangles;
    this.stats.mirror.calls = r.info.render.calls - calls;
    G.uRefl.value = refl.texture;
    G.uReflOn.value = 1;
    G.uClip.value = -1000;
    this.ground.visible = this.points.visible = true;
  }

  /** The sky, kept as a cube for reflections. */
  private skyCube(sky: THREE.Object3D): void {
    const cube = new THREE.WebGLCubeRenderTarget(256, { ...lightFormat(this.renderer), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cam = new THREE.CubeCamera(1, 2000, cube);
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = true;
    cam.update(this.renderer, sky as unknown as THREE.Scene);
    this.renderer.autoClear = auto;
    G.uEnv.value = cube.texture;
  }

  /** One fixed shadow of the whole district, drawn once. */
  private shadow(list: THREE.Object3D[]): void {
    const cam = new THREE.OrthographicCamera();
    cam.position.copy(SUN_DIR).multiplyScalar(220);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const inv = cam.matrixWorld.clone().invert();
    const b = new THREE.Box3();
    for (const x of [-67, 62]) for (const y of [0, 30]) for (const z of [-84, 84]) b.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(inv));
    for (const x of [20, 52]) for (const z of [-21, 21]) b.expandByPoint(new THREE.Vector3(x, 46, z).applyMatrix4(inv));
    cam.left = b.min.x;
    cam.right = b.max.x;
    cam.bottom = b.min.y;
    cam.top = b.max.y;
    cam.near = -b.max.z - 60;
    cam.far = -b.min.z + 5;
    cam.updateProjectionMatrix();
    const w = this.memory === 'little' ? SHADOW / 2 : SHADOW, h = Math.ceil((w * (cam.top - cam.bottom)) / (cam.right - cam.left) / 128) * 128;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, format: THREE.RedFormat });
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedShortType);
    d.compareFunction = THREE.LessEqualCompare;
    d.minFilter = d.magFilter = THREE.LinearFilter;
    rt.depthTexture = d;
    const s = new THREE.Scene();
    s.matrixWorldAutoUpdate = false;
    s.add(...list);
    s.overrideMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    const r = this.renderer;
    r.setRenderTarget(rt);
    r.clear();
    r.render(s, cam);
    r.setRenderTarget(null);
    // Nothing reads the colour it had to be drawn with: only the depth stays.
    rt.depthTexture = null;
    rt.dispose();
    // `add` took them out of the group.
    this.group.add(...list);
    G.uShadow.value = d;
    G.uShadowPx.value.set(1 / w, 1 / h);
    G.uShadowR.value = SOFT * w;
    G.uShadowMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }
}
