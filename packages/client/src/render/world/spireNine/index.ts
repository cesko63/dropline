import * as THREE from 'three';
import type { MapData, MapEnv } from '@dropline/shared';
import f5 from '../../../../../../assets/fonts/barlow-condensed-latin-500-normal.woff2?url';
import f6 from '../../../../../../assets/fonts/barlow-condensed-latin-600-normal.woff2?url';
import f7 from '../../../../../../assets/fonts/barlow-condensed-latin-700-normal.woff2?url';
import type { QualityPreset } from '../../quality';
import type { World, WorldMaker } from '../world';
import { Air } from './air';
import { Batch } from './batch';
import { MIRROR_LEVEL } from './blocks';
import { GiBake } from './gi';
import { G, SUN_DIR } from './glsl';
import { Kit } from './kit';
import { piecesOf, printPieces } from './pieces';
import { dress } from './places/dress';
import * as S from './shaders';
import { Sight } from './sight';
import sightTable from './sightTable.json';
import { makeSurfaceTextures } from './textures';

/**
 * Spire Nine drawn the new way: the same layout as ever (it reads the boxes of
 * data/maps/spire-nine.json and draws over them), with its own surfaces, baked
 * light, sky, wet ground and air.
 */

/** Wait for what building needs, then hand out the builder. */
export async function loadSpireNine(map: MapData): Promise<WorldMaker> {
  // Signs are painted in the game's own font, which has to be there by then. Without it they come out in the fallback.
  await Promise.all(
    ([[500, f5], [600, f6], [700, f7]] as const).map(async ([w, u]) => {
      try {
        document.fonts.add(await new FontFace('Barlow Condensed', `url(${u})`, { weight: String(w) }).load());
      } catch {
        // The page's own stylesheet may still bring it.
      }
    }),
  );
  return (renderer) => new SpireNine(renderer, map);
}

/** Field of view the detail distances are set for. */
const TAN = Math.tan((31 * Math.PI) / 180);
/** Slices of the light traced per frame behind the start screen. */
const SLICES = 40;

const never = (): boolean => false;

export class SpireNine implements World {
  readonly group = new THREE.Group();
  readonly env: Partial<MapEnv> = { sunDir: [-70, 37, 34] };
  // The eye adapts to the picture with the fog in it; the approved pictures were exposed for the one without.
  readonly exposure = 1.04;
  /** Counted for the checks: triangles and draw calls of the last reflection, and of everything at each level. */
  readonly stats = { mirror: { tris: 0, calls: 0 }, solid: [0, 0, 0, 0], leaf: [0, 0, 0, 0], glow: [0, 0, 0, 0], bytes: 0, copied: { parts: 0, times: 0, saved: 0 } };
  /** For the checks: draw everything, whatever the sight table says. */
  everything = false;

  private readonly ground: THREE.Mesh;
  private readonly batches: Batch[];
  private readonly points: THREE.Points;
  private readonly bake: GiBake;
  private readonly air: Air;
  private readonly refl = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly mirror = new THREE.PerspectiveCamera();
  private mirrors = true;
  /** Blocks that cannot be seen from where the eye is. */
  readonly sight: Sight;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    map: MapData,
  ) {
    const tex = makeSurfaceTextures(renderer);
    G.uTexA.value = tex.a;
    G.uTexB.value = tex.b;
    const kit = new Kit();
    dress(kit, map);
    kit.vox.sunlight();
    G.uAtlas.value = kit.atlas.texture(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

    const pieces = piecesOf(kit);
    this.sight = new Sight(sightTable, printPieces([...pieces.solid, ...pieces.leaf, ...pieces.glow]));
    const solid = new Batch(pieces.solid, S.surfaceMaterial(false));
    const leaf = new Batch(pieces.leaf, S.leafMaterial());
    const glow = new Batch(pieces.glow, S.glowMaterial());
    this.batches = [solid, leaf, glow];
    this.stats.solid = solid.tris;
    this.stats.leaf = leaf.tris;
    this.stats.glow = glow.tris;
    this.stats.copied = pieces.copied;
    this.stats.bytes = this.batches.reduce((s, b) => s + b.bytes, 0);

    // The ground is in no block: it is always in view, and its wet surface is a shader of its own.
    this.ground = new THREE.Mesh(kit.ground.whole(), S.surfaceMaterial(true));
    const win = kit.win.mesh(S.windowMaterial());
    const order = <T extends THREE.Object3D>(o: T, n: number): T => {
      o.renderOrder = n;
      return o;
    };
    const sky = order(new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 32), S.skyMaterial()), 5);
    sky.frustumCulled = false;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(kit.pts.p, 3));
    pg.setAttribute('aPt', new THREE.Float32BufferAttribute(kit.pts.a, 4));
    pg.setAttribute('aTint', new THREE.Float32BufferAttribute(kit.pts.t, 3));
    this.points = order(new THREE.Points(pg, S.pointMaterial()), 16);
    this.points.frustumCulled = false;
    this.group.add(
      this.ground,
      ...this.batches.map((b) => b.mesh),
      win,
      kit.towers.mesh(S.towerMaterial()),
      sky,
      order(kit.decals.mesh(S.signMaterial('decal')), 10),
      order(kit.puffs.mesh(S.smokeMaterial()), 11),
      order(kit.neons.mesh(S.signMaterial('neon')), 12),
      order(kit.glasses.mesh(S.glassMaterial()), 13),
      order(kit.holos.mesh(S.holoMaterial()), 14),
      order(kit.cones.mesh(S.coneMaterial()), 15),
      this.points,
    );
    this.group.traverse((o) => (o.matrixAutoUpdate = false));

    this.skyCube(sky);
    // Rounded edges cast the shadow of a plain box; leaves cast all of theirs.
    solid.all(1);
    leaf.all(0);
    this.shadow([this.ground, solid.mesh, win, leaf.mesh]);
    this.bake = new GiBake(renderer, kit.vox, kit.lamps);
    this.air = new Air(renderer, kit.steam);
  }

  get progress(): number {
    return this.bake.done ? 1 : this.bake.progress;
  }
  work(): void {
    this.bake.step(SLICES);
  }
  /** For the checks: finish the light now. */
  finish(): void {
    while (!this.bake.done) {
      this.bake.step(120);
      this.renderer.getContext().finish();
    }
  }

  setQuality(q: QualityPreset): void {
    this.mirrors = q.samples >= 4;
    this.air.steps = q.samples >= 4 ? 30 : 15;
  }

  prepare(camera: THREE.PerspectiveCamera, width: number, height: number, dt: number, layered: boolean): void {
    G.uTime.value += dt;
    const zoom = TAN / Math.tan((camera.fov * Math.PI) / 360);
    (this.points.material as THREE.ShaderMaterial).uniforms.uPx.value = height * 0.9 * zoom;
    G.uAirMode.value = 0;
    if (this.mirrors && layered) this.reflect(camera, width, height);
    else G.uReflOn.value = 0;
    const e = camera.matrixWorld.elements;
    const hidden = this.everything ? never : this.sight.hider(e[12], e[13], e[14]);
    for (const b of this.batches) b.pick(camera, zoom, hidden);
    // Solid things get their air from the pipeline when it draws in layers.
    if (!layered) G.uAirMode.value = 2;
  }

  fog(camera: THREE.PerspectiveCamera, depth: THREE.Texture, width: number, height: number): THREE.Texture {
    const t = this.air.draw(camera, depth, width, height);
    G.uAirFog.value = t;
    G.uAirPx.value.set(1 / width, 1 / height);
    return t;
  }

  seeThrough(shade: THREE.Texture | null, amount: number): void {
    G.uAirAo.value = shade;
    G.uAirShade.value = shade ? amount : 0;
    G.uAirMode.value = 1;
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
    const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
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
    const size = Math.min(8192, this.renderer.capabilities.maxTextureSize);
    const w = size, h = Math.min(size, Math.ceil((size * (cam.top - cam.bottom)) / (cam.right - cam.left) / 256) * 256);
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, format: THREE.RedFormat });
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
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
    // `add` took them out of the group.
    this.group.add(...list);
    G.uShadow.value = d;
    G.uShadowPx.value.set(1 / w, 1 / h);
    G.uShadowMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }
}
