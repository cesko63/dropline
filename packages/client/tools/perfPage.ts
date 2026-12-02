// The page side of `pnpm perf:spire-nine` (spireNinePerf.ts): a bot match at its
// worst, timed frame by frame. Loaded into the game's own page in a dev build, where
// `window.dropline` is the game.
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three';

/** Seconds of match before timing starts: bots spread out, mechs come down. */
const SETTLE = 8;

interface Spread {
  mean: number;
  p50: number;
  p99: number;
  worst: number;
}

interface Result {
  setting: string;
  pixels: string;
  frames: number;
  /** A frame costs what the slower of the two takes, as they work side by side. */
  frame: Spread;
  /** The processor, up to handing the frame to the card. */
  cpu: Spread;
  /** The card, by its own timer. */
  gpu: Spread;
  calls: { mean: number; max: number };
  tris: { mean: number; max: number };
  /** Pilots alive and mechs standing, on average. */
  pilots: number;
  /** Pilots drawn with the far gun (pilot/farGun.ts), on average. */
  farGuns: number;
  mechs: number;
  blasts: number;
  /** Shaders made during the timed part, and what they were for: each one is a hitch the start screen should have taken. */
  compiled: string[];
  /** Frames over 20 ms: seconds into the timed part, processor and card milliseconds. */
  slow: [number, number, number][];
  /** For each slow frame, the calls into the game's parts in it that took the processor over 4 ms. */
  why: string[];
  /** With `parts`: the card's milliseconds a frame for each pass, most first. */
  parts?: [string, number][];
  /** With `parts`: card stalls over 8 ms, at seconds into the timed part, and what was being drawn. */
  spikes: string[];
}

/** The pipeline's materials by the name it keeps them under, for naming a full-screen pass. */
function passNames(D: any): Map<unknown, string> {
  const names = new Map<unknown, string>();
  const look = (o: any, path: string, depth: number): void => {
    if (!o || typeof o !== 'object' || depth > 2) return;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (v?.isMaterial) names.has(v) || names.set(v, `${path}${k}`);
      else if (v && typeof v === 'object' && !v.isObject3D && !v.isTexture && !ArrayBuffer.isView(v) && !(v instanceof WebGL2RenderingContext)) look(v, `${path}${k}.`, depth + 1);
    }
  };
  look(D.pipeline, '', 0);
  return names;
}

/**
 * Times every drawing call of the renderer on the card under its own name, the
 * shadow maps apart from the picture that asks for them. The card's timer cannot
 * nest, so an inner call pauses the outer one's.
 */
function timeParts(D: any, gl: WebGL2RenderingContext, timer: any, frame: () => number, objects: boolean): { take: () => Map<string, number[]>; spikes: string[]; undo: () => void } {
  const r = D.renderer, names = passNames(D), stack: string[] = [];
  const open: { q: WebGLQuery; label: string; detail: string; at: number }[] = [];
  const spikes: string[] = [];
  let live = false;
  const done = new Map<string, number[]>();
  const start = (label: string, detail = label): void => {
    const q = gl.createQuery()!;
    gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
    open.push({ q, label, detail, at: frame() });
    live = true;
  };
  const stop = (): void => {
    if (live) gl.endQuery(timer.TIME_ELAPSED_EXT);
    live = false;
  };
  const wrap = (label: string, fn: () => unknown): unknown => {
    stop();
    stack.push(label);
    start(label);
    try {
      return fn();
    } finally {
      stop();
      stack.pop();
      if (stack.length) start(stack[stack.length - 1]);
    }
  };
  const name = (o: any, cam: any): string => {
    if (o.isMesh) return `pass ${names.get(o.material) ?? o.material?.type}`;
    const where = r.getRenderTarget(), size = where ? `${where.width}x${where.height}` : 'screen';
    if (o === D.viewmodel?.scene) return 'first person';
    if (o === D.scene) return cam === D.rig.camera ? `world, layers ${cam.layers.mask}` : `world from another eye (${size})`;
    return `${o.type} ${o.name}`;
  };
  // Within a picture of the world, each thing drawn under what it belongs to.
  const tops = new Map<unknown, string>();
  for (const a of D.avatars) tops.set(a.root, 'pilots').set(a.laser, 'lasers');
  for (const a of D.mechAvatars) tops.set(a.root, 'mechs');
  if (D.place) tops.set(D.place.group, 'map');
  const kind = (o: any, m: any): string => {
    let top = o;
    while (top.parent && top.parent !== D.scene) top = top.parent;
    const who = tops.get(top) ?? (top.isScene ? `${o.parent?.name || o.parent?.type} / ${o.name || o.type} ${m.type}` : top.name || top.type);
    if (who !== 'map') return who;
    const shader = m.fragmentShader ?? '';
    return `map ${o === D.place.ground ? 'ground' : o.isPoints ? 'points' : o.type} ${shader.includes('uTexA') ? 'surface' : shader.includes('aGlow') || shader.includes('vG') ? 'glow' : m.name || m.type}`;
  };
  const before = THREE.Object3D.prototype.onBeforeRender;
  THREE.Object3D.prototype.onBeforeRender = function (_r: unknown, _s: unknown, _c: unknown, _g: unknown, m: any) {
    const top = stack[stack.length - 1];
    if (objects && m?.isMaterial && (top?.startsWith("world") || top === "first person")) {
      stop();
      const path = [];
      let owner: any = this;
      for (let o: any = this; o && path.length < 4; o = o.parent) path.push(o.name || o.type);
      while (owner.parent && owner.parent !== D.scene) owner = owner.parent;
      const pilot = D.avatars.findIndex((a: any) => a.root === owner), g = _g as any;
      const who = pilot >= 0 ? ` of pilot ${pilot}${pilot === D.meId ? ' (me)' : ''}, ${D.match.actors[pilot].alive ? 'alive' : 'down'}` : '';
      const level = this.parent?.parent?.isLOD ? `, level ${this.parent.parent.levels.findIndex((l: any) => l.object === this.parent)}` : '';
      start(`${top}: ${kind(this, m)}`, `${m.type}${m.name ? ` ${m.name}` : ''} in ${path.join(' < ')}${who}${level}, ${Math.round((g.index?.count ?? g.attributes.position.count) / 3)} triangles, layers ${this.layers.mask}`);
    }
  };
  const render = r.render, shadows = r.shadowMap.render;
  r.render = function (o: any, cam: any) {
    return wrap(name(o, cam), () => render.call(this, o, cam));
  };
  r.shadowMap.render = function (...a: unknown[]) {
    return wrap('shadow maps', () => shadows.apply(this, a));
  };
  return {
    take: () => {
      while (open.length && gl.getQueryParameter(open[0].q, gl.QUERY_RESULT_AVAILABLE)) {
        const { q, label, detail, at } = open.shift()!;
        if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
          const list = done.get(label) ?? [], ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
          if (ms > 8) spikes.push(`${round(at / 60)}: ${round(ms)} ms drawing ${detail}`);
          list.push(ms);
          done.set(label, list);
        }
        gl.deleteQuery(q);
      }
      return done;
    },
    spikes,
    undo: () => {
      r.render = render;
      r.shadowMap.render = shadows;
      THREE.Object3D.prototype.onBeforeRender = before;
    },
  };
}

/** Times the processor's calls into the game and its parts, listing those over `over` ms. */
function timeCalls(D: any, over: number): { list: string[]; undo: () => void } {
  const list: string[] = [], undo: (() => void)[] = [];
  const parts: [string, any][] = [['game', D], ...['fx', 'ragdolls', 'viewmodel', 'hud', 'pipeline', 'place', 'world', 'sfx', 'ambience'].map((k): [string, any] => [k, D[k]])];
  for (const [who, o] of parts) {
    if (!o || typeof o !== 'object') continue;
    for (let proto = Object.getPrototypeOf(o); proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto))
      for (const k of Object.getOwnPropertyNames(proto)) {
        if (k === 'constructor' || (o === D && k === 'frame') || Object.prototype.hasOwnProperty.call(o, k)) continue;
        const d = Object.getOwnPropertyDescriptor(proto, k);
        if (!d || typeof d.value !== 'function') continue;
        const fn = d.value;
        o[k] = function (...a: unknown[]) {
          const t = performance.now(), v = fn.apply(this, a), ms = performance.now() - t;
          if (ms > over) list.push(`${who}.${k} ${Math.round(ms)}`);
          return v;
        };
        undo.push(() => delete o[k]);
      }
  }
  return { list, undo: () => undo.forEach((u) => u()) };
}

const round = (v: number): number => Math.round(v * 100) / 100;

function spread(v: number[]): Spread {
  const s = [...v].sort((a, b) => a - b), at = (q: number): number => s[Math.min(s.length - 1, Math.floor(q * s.length))];
  return { mean: round(v.reduce((a, b) => a + b, 0) / v.length), p50: round(at(0.5)), p99: round(at(0.99)), worst: round(s[s.length - 1]) };
}

/** What the materials of a new shader belong to, while they are still there to be asked. */
function owners(D: any, known: Set<string>): string[] {
  const out = new Set<string>();
  const look = (root: any): void =>
    root.traverse((o: any) => {
      for (const m of [o.material ?? []].flat()) {
        const p = D.renderer.properties.get(m).currentProgram;
        if (!p || known.has(p.cacheKey)) continue;
        const path = [];
        for (let q = o; q && path.length < 4; q = q.parent) path.push(q.name || q.type);
        out.add(`${m.type} ${JSON.stringify(m.defines ?? {})} in ${path.join(' < ')}`);
      }
    });
  look(D.scene);
  look(D.viewmodel.scene);
  return [...out];
}

/**
 * `seconds` of match at 60 steps a second, whatever the frame takes, so every run
 * plays the same match. The player walks and fights its way through it, turning to
 * the nearest enemy; from the middle on it calls its mech and climbs in. Every 1.5 s
 * a blast goes off in front of it.
 */
export async function run(seconds: number, opts: { parts?: boolean | 'passes' } = {}): Promise<Result> {
  const D = (window as any).dropline;
  document.getElementById('overlay')?.classList.add('hidden');
  D.manual = true;
  const gl: WebGL2RenderingContext = D.renderer.getContext();
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!timer) throw new Error("this browser does not let a page time the graphics card (EXT_disjoint_timer_query_webgl2)");
  const parts = opts.parts ? timeParts(D, gl, timer, () => n, opts.parts === true) : null;
  // Wrapping every call costs the processor a little: only when asked.
  const slowCalls = opts.parts === true ? timeCalls(D, 4) : { list: [] as string[], undo: (): void => undefined };
  const why: string[] = [];
  const known = new Set<string>(D.renderer.info.programs.map((p: any) => p.cacheKey));
  const compiled: string[] = [];
  const cmd: any = { moveX: 0, moveZ: 1, yaw: 0, pitch: -0.05, jump: false, crouch: false, sprint: true, fire: false, ads: false, reload: false, weapon: -1, use: false, call: false, redeploy: false };
  D.input.override = cmd;
  const dt = 1 / 60;
  const cpu: number[] = [], gpu: number[] = [];
  const pending: { q: WebGLQuery; i: number }[] = [];
  const read = (): void => {
    while (pending.length && gl.getQueryParameter(pending[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q, i } = pending.shift()!;
      // A disjoint period (the card changed its clock) spoils that reading.
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) gpu[i] = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q);
    }
  };
  let calls = 0, maxCalls = 0, tris = 0, maxTris = 0, pilots = 0, mechs = 0, blasts = 0, n = 0, farGuns = 0;
  const steps = Math.round((SETTLE + seconds) / dt);
  for (let i = 0; i < steps; i++) {
    const t = i * dt, p = D.me;
    // Steer: to the nearest enemy that is alive, strafing a little; jump now and then.
    let best: any = null, bd = 1e9;
    for (const f of D.match.actors) {
      if (!f.alive || f.team === p.team) continue;
      const d = Math.hypot(f.p.pos.x - p.p.pos.x, f.p.pos.z - p.p.pos.z);
      if (d < bd) (bd = d), (best = f);
    }
    if (best) cmd.yaw = Math.atan2(-(best.p.pos.x - p.p.pos.x), -(best.p.pos.z - p.p.pos.z));
    cmd.moveZ = bd > 14 ? 1 : 0;
    cmd.moveX = Math.sin(t * 0.9);
    cmd.fire = bd < 40 && i % 90 < 60;
    cmd.jump = i % 150 === 0;
    cmd.call = t > SETTLE + seconds / 2 && i % 60 === 0;
    cmd.use = t > SETTLE + seconds / 2 + 4 && i % 120 === 0 && !p.inMech;
    if (i % 90 === 45 && t > 2) {
      // A blast on the ground 10 to 18 m ahead.
      const r = 10 + (i % 7), x = p.p.pos.x - Math.sin(cmd.yaw) * r, z = p.p.pos.z - Math.cos(cmd.yaw) * r;
      const hit = D.world.castRay({ x, y: p.p.pos.y + 8, z }, { x: 0, y: -1, z: 0 }, 30);
      if (hit) {
        D.fx.explosion({ x, y: p.p.pos.y + 8 - hit.dist, z }, { x: 0, y: 1, z: 0 }, 4);
        if (t >= SETTLE) blasts++;
      }
    }
    const timed = t >= SETTLE;
    const q = timed && !parts ? gl.createQuery() : null;
    if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
    const mem0 = { ...D.renderer.info.memory }, a = performance.now();
    D.renderer.info.reset();
    D.frame(dt);
    const b = performance.now();
    if (timed && b - a > 20) why.push(`${round(t - SETTLE)}: ${slowCalls.list.join(", ")}; new textures ${D.renderer.info.memory.textures - mem0.textures}, geometries ${D.renderer.info.memory.geometries - mem0.geometries}, me ${D.me.inMech ? "in mech" : D.me.alive ? "on foot" : "down"}`);
    slowCalls.list.length = 0;
    if (!timed) parts?.take().clear();
    if (q) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      pending.push({ q, i: n });
    }
    read();
    if (D.renderer.info.programs.length > known.size) {
      const now = D.renderer.info.programs.map((x: any) => x.cacheKey);
      if (timed) compiled.push(...owners(D, known));
      for (const k of now) known.add(k);
    }
    if (!timed) {
      // Before timing: also have each frame shown, as the game does.
      if (i % 4 === 0) await new Promise((ok) => setTimeout(ok, 0));
      continue;
    }
    cpu[n++] = b - a;
    const r = D.renderer.info.render;
    calls += r.calls;
    tris += r.triangles;
    maxCalls = Math.max(maxCalls, r.calls);
    maxTris = Math.max(maxTris, r.triangles);
    pilots += D.match.actors.filter((x: any) => x.alive).length;
    farGuns += D.avatars.filter((a: any) => a.farGun?.visible).length;
    mechs += D.match.mechs.filter((k: any) => k.state !== 'none').length;
    // Let the page show a frame now and then, as it would, and keep the card's queue short.
    if (i % 3 === 0) await new Promise((ok) => setTimeout(ok, 0));
  }
  D.input.override = null;
  for (let k = 0; k < 200 && pending.length; k++) {
    await new Promise((ok) => setTimeout(ok, 5));
    read();
  }
  slowCalls.undo();
  let split: [string, number][] | undefined;
  if (parts) {
    await new Promise((ok) => setTimeout(ok, 300));
    const done = parts.take();
    parts.undo();
    split = [...done].map(([k, v]): [string, number] => [k, round(v.reduce((x, y) => x + y, 0) / n)]).sort((x, y) => y[1] - x[1]);
    // Without a frame timer of its own, a frame's card time is the sum of its parts.
    const total = split.reduce((x, y) => x + y[1], 0);
    for (let k = 0; k < n; k++) gpu[k] = total;
  }
  const both: number[] = [], timedGpu: number[] = [];
  for (let k = 0; k < n; k++) {
    if (gpu[k] === undefined) continue;
    timedGpu.push(gpu[k]);
    both.push(Math.max(cpu[k], gpu[k]));
  }
  return {
    setting: D.settings.value.graphics,
    pixels: `${D.renderer.domElement.width}x${D.renderer.domElement.height}`,
    frames: n,
    frame: spread(both),
    cpu: spread(cpu),
    gpu: spread(timedGpu),
    calls: { mean: Math.round(calls / n), max: maxCalls },
    tris: { mean: Math.round(tris / n), max: maxTris },
    pilots: round(pilots / n),
    farGuns: round(farGuns / n),
    mechs: round(mechs / n),
    blasts,
    compiled,
    why,
    parts: split,
    spikes: parts?.spikes ?? [],
    slow: both.flatMap((f, k) => (f > 20 ? [[round(k / 60), round(cpu[k]), round(gpu[k])] as [number, number, number]] : [])),
  };
}
