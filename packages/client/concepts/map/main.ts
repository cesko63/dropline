import * as THREE from 'three';
import { eulerDegToQuat, type MapData } from '@dropline/shared';
import mapJson from '../../../../data/maps/spire-nine.json';
import f5 from '../../../../assets/fonts/barlow-condensed-latin-500-normal.woff2?url';
import f6 from '../../../../assets/fonts/barlow-condensed-latin-600-normal.woff2?url';
import f7 from '../../../../assets/fonts/barlow-condensed-latin-700-normal.woff2?url';
import { buildMapMeshes } from '../../src/render/mapMesh';
import { createEnvironment } from '../../src/render/scene';
import { GiBake } from './gi';
import { G, SUN_DIR } from './glsl';
import { Kit } from './kit';
import { Post } from './post';
import * as S from './shaders';
import { makeSurfaceTextures } from './textures';
import { VIEWS, type View } from './views';
import { dress } from './world/dress';

/**
 * CONCEPT ONLY — /concepts/map.html. A look target for Spire Nine: the same
 * layout (it reads data/maps/spire-nine.json and draws over those boxes), new
 * surfaces, light, dressing and air. Nothing here is imported by the game.
 */

const map = mapJson as unknown as MapData;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;
const params = new URLSearchParams(location.search);

const camera = new THREE.PerspectiveCamera(60, 1, 0.08, 3200);
const mirror = new THREE.PerspectiveCamera();
const scene = new THREE.Scene();
const post = new Post(renderer);

// ---------------------------------------------------------------- load

const setLoad = (t: number, s: string): void => {
  $('load-bar').style.transform = `scaleX(${t})`;
  $('load-text').textContent = s;
};
const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

interface World {
  kit: Kit;
  ground: THREE.Object3D;
  solids: THREE.Object3D[];
  thin: THREE.Object3D[];
}
let world: World;
let bake: GiBake;
const reflRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

async function load(): Promise<void> {
  setLoad(0.02, 'Fonts');
  await Promise.all(([[500, f5], [600, f6], [700, f7]] as const).map(async ([w, u]) => {
    const f = new FontFace('Barlow Condensed', `url(${u})`, { weight: String(w) });
    document.fonts.add(await f.load());
  }));
  setLoad(0.06, 'Painting surfaces');
  await breathe();
  const tex = makeSurfaceTextures(renderer);
  G.uTexA.value = tex.a;
  G.uTexB.value = tex.b;
  setLoad(0.14, 'Building the district');
  await breathe();
  const kit = new Kit();
  dress(kit, map);
  kit.vox.sunlight();
  setLoad(0.3, 'Sky');
  await breathe();

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  G.uAtlas.value = kit.atlas.texture(aniso);
  const surf = S.surfaceMaterial(false);
  const ground = kit.ground.finish(S.surfaceMaterial(true));
  const tris = kit.m.tris + kit.ground.tris;
  const solid = kit.m.finish(surf);
  const order = (o: THREE.Object3D, n: number): THREE.Object3D => {
    o.renderOrder = n;
    o.traverse((c) => (c.renderOrder = n));
    return o;
  };
  const win = kit.win.mesh(S.windowMaterial());
  const tow = kit.towers.mesh(S.towerMaterial());
  const leaf = kit.leaves.mesh(S.leafMaterial());
  const glow = kit.glow.mesh(S.glowMaterial());
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 32), S.skyMaterial());
  sky.frustumCulled = false;
  order(sky, 5);
  const thin = [
    order(kit.decals.mesh(S.signMaterial('decal')), 10),
    order(kit.puffs.mesh(S.smokeMaterial()), 11),
    order(kit.neons.mesh(S.signMaterial('neon')), 12),
    order(kit.glasses.mesh(S.glassMaterial()), 13),
    order(kit.holos.mesh(S.holoMaterial()), 14),
    order(kit.cones.mesh(S.coneMaterial()), 15),
  ];
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(kit.pts.p, 3));
  pg.setAttribute('aPt', new THREE.Float32BufferAttribute(kit.pts.a, 4));
  pg.setAttribute('aTint', new THREE.Float32BufferAttribute(kit.pts.t, 3));
  const pts = new THREE.Points(pg, S.pointMaterial());
  pts.frustumCulled = false;
  thin.push(order(pts, 16));
  scene.add(ground, solid, win, tow, leaf, glow, sky, ...thin);
  world = { kit, ground, solids: [solid, win, leaf], thin };
  post.steam = kit.steam;

  // The sky, kept as a cube for reflections.
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cc = new THREE.CubeCamera(1, 2000, cube);
  const only = new THREE.Scene();
  only.add(sky);
  cc.update(renderer, only);
  scene.add(sky);
  G.uEnv.value = cube.texture;

  shadows(world.solids.concat(ground));
  bake = new GiBake(renderer, kit.vox, kit.lamps);
  const gl = renderer.getContext();
  while (!bake.done) {
    bake.step(60);
    gl.finish();
    setLoad(0.35 + 0.63 * bake.progress, `Tracing light  ${Math.round(bake.progress * 100)}%`);
    await breathe();
  }
  setLoad(1, 'Ready');
  (window as unknown as Record<string, unknown>).mapConcept = { renderer, scene, camera, post, G, world, tris, go, kit, frame, aim: (f: [number, number, number], t: [number, number, number], fov = 62) => { state.fly = true; aim({ name: '', note: '', from: f, to: t, fov }); }, set: (k: string, v: unknown) => ((state as unknown as Record<string, unknown>)[k] = v) };
  document.body.classList.add('ready');
}

/** One static shadow map for the whole district. */
function shadows(list: THREE.Object3D[]): void {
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
  const w = 8192, h = Math.min(8192, Math.ceil((8192 * (cam.top - cam.bottom)) / (cam.right - cam.left) / 256) * 256);
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType });
  const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
  d.compareFunction = THREE.LessEqualCompare;
  d.minFilter = d.magFilter = THREE.LinearFilter;
  rt.depthTexture = d;
  const s = new THREE.Scene();
  const parents = list.map((o) => o.parent!);
  s.add(...list);
  s.overrideMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(s, cam);
  renderer.setRenderTarget(null);
  list.forEach((o, i) => parents[i].add(o));
  G.uShadow.value = d;
  G.uShadowPx.value.set(1 / w, 1 / h);
  G.uShadowMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
}

// ---------------------------------------------------------------- the map as it is today, and the layout

let today: THREE.Scene | null = null;
let todayEnv: ReturnType<typeof createEnvironment> | null = null;
let boxes: THREE.Object3D | null = null;
function needToday(): THREE.Scene {
  if (!today) {
    today = new THREE.Scene();
    today.add(buildMapMeshes(map, renderer));
    todayEnv = createEnvironment(today, map.env);
  }
  return today;
}
function needBoxes(): THREE.Object3D {
  if (!boxes) {
    const pos: number[] = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (const b of map.boxes) {
      if (b.mat === 'clip' || b.id.startsWith('ground')) continue;
      const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(b.size[0], b.size[1], b.size[2]));
      const r = eulerDegToQuat(b.rot);
      g.applyMatrix4(m.compose(new THREE.Vector3(...(b.pos as [number, number, number])), q.set(r.x, r.y, r.z, r.w), one));
      pos.push(...(g.getAttribute('position').array as Float32Array));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    boxes = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#7dffcf', transparent: true, opacity: 0.85, depthTest: true }));
    const s = new THREE.Scene();
    s.add(boxes);
    boxes = s;
  }
  return boxes;
}

// ---------------------------------------------------------------- camera

const state = { wipe: 1, layout: false, view: 0, fly: false, tour: false, paused: false, scale: 1 };
const pos = new THREE.Vector3();
let yaw = 0, pitch = 0;
const vel = new THREE.Vector3();
let drift = 0;

function aim(v: View): void {
  pos.set(...v.from);
  const d = new THREE.Vector3(...v.to).sub(pos).normalize();
  yaw = Math.atan2(-d.x, -d.z);
  pitch = Math.asin(d.y);
  camera.fov = v.fov;
  drift = 0;
}
function go(i: number): void {
  state.view = (i + VIEWS.length) % VIEWS.length;
  state.fly = false;
  aim(VIEWS[state.view]);
  paintUi();
}

const keys = new Set<string>();
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys.add(e.code);
  if (/^Digit[1-9]$/.test(e.code) && Number(e.code[5]) <= VIEWS.length) go(Number(e.code[5]) - 1);
  if (e.code === 'ArrowRight') go(state.view + 1);
  if (e.code === 'ArrowLeft') go(state.view - 1);
  if (e.code === 'KeyB') setWipe(state.wipe > 0.5 ? 0 : 1);
  if (e.code === 'KeyL') $('layout').click();
  if (e.code === 'KeyH') document.body.classList.toggle('bare');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let drag = false;
canvas.addEventListener('pointerdown', (e) => {
  drag = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointerup', () => (drag = false));
canvas.addEventListener('pointercancel', () => (drag = false));
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  state.fly = true;
  state.tour = false;
  yaw += e.movementX * 0.0028;
  pitch = Math.max(-1.5, Math.min(1.5, pitch + e.movementY * 0.0028));
  paintUi();
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  camera.fov = Math.max(24, Math.min(100, camera.fov + e.deltaY * 0.02));
}, { passive: false });

function move(dt: number): void {
  const f = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const want = new THREE.Vector3();
  const on = (c: string): number => (keys.has(c) ? 1 : 0);
  want.addScaledVector(f, on('KeyW') - on('KeyS')).addScaledVector(r, on('KeyD') - on('KeyA'));
  want.y += on('KeyE') - on('KeyQ');
  if (want.lengthSq() > 0) {
    state.fly = true;
    state.tour = false;
    want.normalize().multiplyScalar(keys.has('ShiftLeft') ? 30 : 9);
  }
  vel.lerp(want, 1 - Math.exp(-dt * 8));
  pos.addScaledVector(vel, dt);
  drift += dt;
  const v = VIEWS[state.view];
  let y2 = yaw, p2 = pitch;
  camera.position.copy(pos);
  // A held shot breathes a little.
  if (!state.fly) {
    const k = v.sway ?? 1;
    y2 += Math.sin(drift * 0.23) * 0.012 * k;
    p2 += Math.sin(drift * 0.31 + 1) * 0.006 * k;
    camera.position.addScaledVector(r, Math.sin(drift * 0.19) * 0.35 * k);
    camera.position.y += Math.sin(drift * 0.27) * 0.06 * k;
    if (state.tour && drift > 9) go(state.view + 1);
  }
  camera.rotation.set(p2, y2, 0, 'YXZ');
  camera.updateMatrixWorld();
}

// ---------------------------------------------------------------- frame

function size(): void {
  const w = innerWidth, h = innerHeight;
  const pr = Math.min(devicePixelRatio, 2) * state.scale;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  const W = Math.floor(w * pr), H = Math.floor(h * pr);
  post.setSize(W, H);
  reflRT.setSize(W >> 1, H >> 1);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  for (const t of world?.thin ?? []) if (t instanceof THREE.Points) (t.material as THREE.ShaderMaterial).uniforms.uPx.value = H * 0.9;
}
addEventListener('resize', size);

function reflect(): void {
  // The world seen from below the wet ground.
  const e = camera.matrixWorld.elements;
  const p = new THREE.Vector3(camera.position.x, -camera.position.y, camera.position.z);
  const f = new THREE.Vector3(-e[8], e[9], -e[10]);
  mirror.copy(camera, false);
  mirror.position.copy(p);
  mirror.up.set(-e[4], e[5], -e[6]);
  mirror.lookAt(p.clone().add(f));
  mirror.updateMatrixWorld();
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();
  G.uReflMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
  world.ground.visible = false;
  for (const t of world.thin) if (t instanceof THREE.Points) t.visible = false;
  G.uClip.value = 0.015;
  G.uReflOn.value = 0;
  G.uRefl.value = null;
  renderer.setRenderTarget(reflRT);
  renderer.render(scene, mirror);
  G.uRefl.value = reflRT.texture;
  G.uReflOn.value = 1;
  G.uClip.value = -1000;
  world.ground.visible = true;
  for (const t of world.thin) t.visible = true;
}

let last = performance.now();
let fps = 60;
export function frame(dt: number): void {
  G.uTime.value += dt;
  move(dt);
  camera.updateProjectionMatrix();
  renderer.info.reset();
  const cut = Math.round((1 - state.wipe) * innerWidth);
  renderer.setScissorTest(false);
  if (state.wipe > 0) {
    renderer.autoClear = true;
    reflect();
    renderer.setRenderTarget(post.hdr);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setScissor(cut, 0, innerWidth - cut, innerHeight);
    post.render(camera, null);
    if (state.layout) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(needBoxes() as THREE.Scene, camera);
      renderer.autoClear = true;
    }
  }
  if (cut > 0) {
    const s = needToday();
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, cut, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    todayEnv!.follow(camera.position.x, camera.position.y, camera.position.z);
    renderer.render(s, camera);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
  }
  renderer.setScissorTest(false);
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (state.paused) return;
  fps += (1 / Math.max(dt, 0.001) - fps) * 0.05;
  frame(dt);
}

// ---------------------------------------------------------------- page

function setWipe(v: number): void {
  state.wipe = Math.max(0, Math.min(1, v));
  const x = (1 - state.wipe) * 100;
  $('wipe').style.left = `${x}%`;
  document.body.classList.toggle('wiping', state.wipe > 0 && state.wipe < 1);
  document.body.classList.toggle('before', state.wipe === 0);
  paintUi();
}
function paintUi(): void {
  const v = VIEWS[state.view];
  $('shot-name').textContent = state.fly ? 'Free camera' : v.name;
  $('shot-note').textContent = state.fly ? 'WASD to move, Q and E for height, Shift to go faster.' : v.note;
  document.querySelectorAll<HTMLButtonElement>('#shots button').forEach((b, i) => b.setAttribute('aria-pressed', String(!state.fly && i === state.view)));
  $('tour').setAttribute('aria-pressed', String(state.tour));
  $('layout').setAttribute('aria-pressed', String(state.layout));
  for (const [id, w] of [['m-before', 0], ['m-split', 0.5], ['m-after', 1]] as const) $(id).setAttribute('aria-pressed', String(w === 0.5 ? state.wipe > 0 && state.wipe < 1 : state.wipe === w));
}

function ui(): void {
  const list = $('shots');
  VIEWS.forEach((v, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<i>${i + 1}</i>${v.name}`;
    b.onclick = () => {
      state.tour = false;
      go(i);
    };
    list.append(b);
  });
  $('m-before').onclick = () => setWipe(0);
  $('m-split').onclick = () => setWipe(0.5);
  $('m-after').onclick = () => setWipe(1);
  $('layout').onclick = () => {
    state.layout = !state.layout;
    paintUi();
  };
  $('tour').onclick = () => {
    state.tour = !state.tour;
    drift = 0;
    paintUi();
  };
  const h = $('wipe');
  h.addEventListener('pointerdown', (e) => h.setPointerCapture(e.pointerId));
  h.addEventListener('pointermove', (e) => {
    if (h.hasPointerCapture(e.pointerId)) setWipe(Math.max(0.02, Math.min(0.98, 1 - e.clientX / innerWidth)));
  });
  setInterval(() => ($('fps').textContent = `${Math.round(fps)} fps`), 500);
}

ui();
size();
load()
  .then(() => {
    size();
    go(Number(params.get('view') ?? 1) - 1);
    setWipe(Number(params.get('wipe') ?? 1));
    last = performance.now();
    requestAnimationFrame(loop);
  })
  .catch((e: Error) => {
    console.error(e);
    setLoad(1, `Could not build the preview: ${e.message}`);
  });
