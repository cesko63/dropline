import * as THREE from 'three';
import { eulerDegToQuat, type MapData } from '@dropline/shared';
import mapJson from '../../../../data/maps/spire-nine.json';
import { LOOKS } from '../../src/render/look';
import { buildMapMeshes } from '../../src/render/mapMesh';
import { Pipeline } from '../../src/render/pipeline';
import { QUALITY } from '../../src/render/quality';
import { createEnvironment, createRenderer } from '../../src/render/scene';
import { loadSpireNine, type SpireNine } from '../../src/render/world/spireNine';
import { VIEWS, type View } from './views';

/**
 * CONCEPT ONLY — /concepts/map.html. The nine approved shots of Spire Nine's new
 * look, drawn by the game's own map and picture pipeline, against the map as it
 * is today.
 */

const map = mapJson as unknown as MapData;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const renderer = createRenderer(canvas);
renderer.info.autoReset = false;
const params = new URLSearchParams(location.search);

const camera = new THREE.PerspectiveCamera(60, 1, 0.08, 3200);
const scene = new THREE.Scene();
const post = new Pipeline(renderer, LOOKS.new);

// ---------------------------------------------------------------- load

const setLoad = (t: number, s: string): void => {
  $('load-bar').style.transform = `scaleX(${t})`;
  $('load-text').textContent = s;
};
const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

let world: SpireNine;

async function load(): Promise<void> {
  setLoad(0.05, 'Building the district');
  await breathe();
  world = (await loadSpireNine(map))(renderer) as SpireNine;
  scene.add(world.group);
  post.setWorld(world);
  post.setQuality(QUALITY.high);
  while (world.progress < 1) {
    world.work();
    renderer.getContext().finish();
    setLoad(0.35 + 0.63 * world.progress, `Tracing light  ${Math.round(world.progress * 100)}%`);
    await breathe();
  }
  setLoad(1, 'Ready');
  (window as unknown as Record<string, unknown>).mapConcept = { renderer, scene, camera, post, world, go, frame, aim: (f: [number, number, number], t: [number, number, number], fov = 62) => { state.fly = true; aim({ name: '', note: '', from: f, to: t, fov }); }, set: (k: string, v: unknown) => ((state as unknown as Record<string, unknown>)[k] = v) };
  document.body.classList.add('ready');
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
  post.resize();
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', size);

let last = performance.now();
let fps = 60;
export function frame(dt: number): void {
  move(dt);
  camera.updateProjectionMatrix();
  renderer.info.reset();
  const cut = Math.round((1 - state.wipe) * innerWidth);
  renderer.setScissorTest(false);
  if (state.wipe > 0) {
    post.render(scene, camera, null, dt);
    if (state.layout) {
      renderer.clearDepth();
      renderer.render(needBoxes() as THREE.Scene, camera);
    }
  }
  if (cut > 0) {
    const s = needToday();
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, cut, innerHeight);
    renderer.clear();
    todayEnv!.follow(camera.position.x, camera.position.y, camera.position.z);
    renderer.render(s, camera);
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
