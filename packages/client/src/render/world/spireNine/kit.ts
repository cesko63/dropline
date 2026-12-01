import * as THREE from 'three';
import { Mesher, breadthOf, lin, rng, type Mat, type V3 } from './build';
import { LEVELS, MIRROR_LEVEL, blockOf, type Block } from './blocks';
import type { Lamp, VoxSink } from './light';
import { L } from './textures';
import { mat } from './build';

/** Everything a place is dressed with, collected and turned into a few meshes. */

/** Cards and small glowing shapes, each with attributes of its own. */
export class Quads {
  /** Levels of detail the next quads are part of, as bits (`build.ts`). */
  levels = 15;
  private lv: number[] = [];
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  ex: Record<string, { n: number; d: number[] }> = {};
  idx: number[] = [];
  /** `facing` false when the material asks for no normals or picture coordinates. */
  constructor(attrs: Record<string, number>, private readonly facing = true) {
    for (const k in attrs) this.ex[k] = { n: attrs[k], d: [] };
  }
  get count(): number {
    return this.pos.length / 3;
  }
  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, ex: Record<string, number[]>): void {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    for (const k in this.ex) this.ex[k].d.push(...ex[k]);
  }
  quad(ps: THREE.Vector3[], n: THREE.Vector3, uv: [number, number, number, number], ex: Record<string, number[]>): void {
    const b = this.count;
    const [u0, v0, u1, v1] = uv;
    this.vert(ps[0], n, u0, v0, ex);
    this.vert(ps[1], n, u1, v0, ex);
    this.vert(ps[2], n, u1, v1, ex);
    this.vert(ps[3], n, u0, v1, ex);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    this.lv.push(this.levels, this.levels);
  }
  /**
   * Sorted into the blocks of the map, every level of detail as a geometry.
   * `thin` says for each level to keep only every n-th shape, grown to cover the
   * rest; `broad` is the least breadth (metres) that shows in a reflection.
   */
  blocks(thin: number[] = [1, 1, 1, 1], broad = 0): { block: Block; levels: (THREE.BufferGeometry | null)[] }[] {
    // Shapes are the runs of triangles that start at the same vertex.
    const by = new Map<string, { block: Block; runs: [from: number, to: number][] }>();
    for (let i = 0; i < this.idx.length; ) {
      const base = this.idx[i];
      let to = i + 3;
      while (to < this.idx.length && this.idx[to] === base) to += 3;
      const block = blockOf(this.pos[base * 3], this.pos[base * 3 + 1], this.pos[base * 3 + 2]);
      let b = by.get(block.id);
      if (!b) by.set(block.id, (b = { block, runs: [] }));
      b.runs.push([i, to]);
      i = to;
    }
    return [...by.values()].map(({ block, runs }) => {
      const levels: (THREE.BufferGeometry | null)[] = [];
      let last: [number, number][] = [];
      for (let n = 0; n < LEVELS; n++) {
        const list = runs.filter((r, i) => i % thin[n] === 0 && (this.lv[r[0] / 3] ?? 15) & (1 << n) && (n < MIRROR_LEVEL || broad === 0 || this.breadth(r) >= broad));
        // A level that comes out like the one before is the one before.
        const same = n > 0 && thin[n] === thin[n - 1] && list.length === last.length && list.every((r, i) => r === last[i]);
        levels.push(same ? levels[n - 1] : this.pick(list, Math.sqrt(thin[n])));
        last = list;
      }
      return { block, levels };
    });
  }
  private breadth([from, to]: [number, number]): number {
    const ps: number[] = [];
    for (let t = from; t < to; t++) ps.push(...this.pos.slice(this.idx[t] * 3, this.idx[t] * 3 + 3));
    return breadthOf(ps);
  }
  private pick(runs: [number, number][], grow: number): THREE.BufferGeometry | null {
    if (runs.length === 0) return null;
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    const ex: Record<string, number[]> = {};
    for (const k in this.ex) ex[k] = [];
    for (const [from, to] of runs) {
      const vs = [...new Set(this.idx.slice(from, to))];
      const mid = [0, 1, 2].map((a) => vs.reduce((s, v) => s + this.pos[v * 3 + a], 0) / vs.length);
      const base = pos.length / 3;
      for (const v of vs) {
        for (let a = 0; a < 3; a++) {
          pos.push(mid[a] + (this.pos[v * 3 + a] - mid[a]) * grow);
          nor.push(Math.round(this.nor[v * 3 + a] * 127));
        }
        nor.push(0);
        uv.push(this.uv[v * 2], this.uv[v * 2 + 1]);
        for (const k in ex) for (let a = 0; a < this.ex[k].n; a++) ex[k].push(this.ex[k].d[v * this.ex[k].n + a]);
      }
      for (let t = from; t < to; t++) idx.push(base + vs.indexOf(this.idx[t]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (this.facing) {
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nor), 4, true));
      g.setAttribute('uv', halves(uv, 2));
    }
    for (const k in ex) g.setAttribute(k, halves(ex[k], this.ex[k].n));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    return g;
  }
  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const k in this.ex) g.setAttribute(k, new THREE.Float32BufferAttribute(this.ex[k].d, this.ex[k].n));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}

/** Numbers that need no more than half precision: colours, sizes, seeds. */
function halves(d: number[], n: number): THREE.BufferAttribute {
  return new THREE.Float16BufferAttribute(Uint16Array.from(d, THREE.DataUtils.toHalfFloat), n);
}

/** Every sign of the picture: where it is and how big, in pixels from the top left. */
export type SignTable = Record<string, [x: number, y: number, w: number, h: number]>;

/**
 * One big picture that every sign and decal is a window into. Painted on the
 * spot, or with a table of where everything is in the picture painted ahead.
 */
export class Atlas {
  static readonly W = 4096;
  static readonly H = 3584;
  readonly canvas: HTMLCanvasElement | null = null;
  private readonly g: CanvasRenderingContext2D | null = null;
  readonly tops: number[] = new Array(Atlas.W / 16).fill(0);
  private readonly known = new Map<string, [number, number, number, number]>();
  /** What was painted. */
  readonly table: SignTable = {};
  /** Signs asked for that the table does not have: it is out of date. */
  missing = 0;
  constructor(private readonly ahead: SignTable | null = null) {
    if (ahead) return;
    this.canvas = document.createElement('canvas');
    this.canvas.width = Atlas.W;
    this.canvas.height = Atlas.H;
    this.g = this.canvas.getContext('2d', { willReadFrequently: false })!;
  }
  /** Size of a sign in the table, when there is one. */
  size(key: string): { w: number; h: number } | null {
    const t = this.ahead?.[key];
    return t ? { w: t[2], h: t[3] } : null;
  }
  add(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): [number, number, number, number] {
    const k = this.known.get(key);
    if (k) return k;
    const at = this.ahead?.[key];
    if (!at && this.ahead) this.missing++;
    if (at || !this.g) {
      const r = at ? this.window(...at) : this.window(0, 0, 1, 1);
      this.known.set(key, r);
      return r;
    }
    const whole = [w, h] as const;
    w = Math.ceil(w);
    h = Math.ceil(h);
    // Lowest spot that fits, over 16 px columns.
    const nc = Math.ceil((w + 8) / 16);
    let best = -1, top = Infinity;
    for (let c = 0; c + nc <= this.tops.length; c++) {
      let t = 0;
      for (let q = c; q < c + nc && t < top; q++) t = Math.max(t, this.tops[q]);
      if (t < top) [best, top] = [c, t];
    }
    if (best < 0 || top + h + 4 > Atlas.H) throw new Error(`sign atlas is full at ${key}`);
    for (let q = best; q < best + nc; q++) this.tops[q] = top + h + 8;
    const sh = { x: best * 16 + 4, y: top + 4 };
    this.g.save();
    this.g.translate(sh.x, sh.y);
    this.g.beginPath();
    this.g.rect(0, 0, w, h);
    this.g.clip();
    draw(this.g, w, h);
    this.g.restore();
    this.table[key] = [sh.x, sh.y, ...whole];
    const r = this.window(...this.table[key]);
    this.known.set(key, r);
    return r;
  }
  private window(x: number, y: number, w: number, h: number): [number, number, number, number] {
    return [x / Atlas.W, 1 - (y + Math.ceil(h)) / Atlas.H, (x + Math.ceil(w)) / Atlas.W, 1 - y / Atlas.H];
  }
}

export interface SignOpts {
  font?: string;
  weight?: number;
  color?: string;
  bg?: string;
  border?: string;
  pad?: number;
  px?: number;
  vertical?: boolean;
  spacing?: string;
  glow?: boolean;
  arrow?: -1 | 0 | 1;
  sub?: string;
}

export class Kit {
  m = new Mesher();
  ground = new Mesher();
  lamps: Lamp[] = [];
  readonly atlas: Atlas;
  glow = new Quads({ aGlow: 4 }, false);
  win = new Quads({ aWin: 4, aTint: 3 });
  decals = new Quads({ aSign: 4 });
  neons = new Quads({ aSign: 4 });
  holos = new Quads({ aHolo: 4, aDim: 2 });
  glasses = new Quads({ aGlass: 4 });
  leaves = new Quads({ aLeaf: 4 });
  /** Draws every `thin`th leaf only: what grows where pilots fight must not hide one. */
  thin = 1;
  private leafNo = 0;
  cones = new Quads({ aCone: 4 });
  puffs = new Quads({ aPuff: 4 });
  towers = new Quads({ aTow: 4 });
  steam: THREE.Vector4[] = [];
  pts: { p: number[]; a: number[]; t: number[] } = { p: [], a: [], t: [] };
  r = rng(90210);
  private seed = 1;

  /** `signs` are those painted ahead; `vox` is what the light is traced through, when it is. */
  constructor(signs: SignTable | null = null, public vox: VoxSink = { box() {} }) {
    this.atlas = new Atlas(signs);
  }

  // ---- helpers on the current placement

  private W(p: V3): THREE.Vector3 {
    return this.m.world(p);
  }
  private D(d: V3): THREE.Vector3 {
    return new THREE.Vector3(...d).transformDirection(this.m.matrix);
  }
  private face(c: V3, yaw: number, w: number, h: number, pitch = 0): { ps: THREE.Vector3[]; n: THREE.Vector3 } {
    const n = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const t = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const b = new THREE.Vector3().crossVectors(n, t);
    const ps = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
      const p = new THREE.Vector3(...c).addScaledVector(t, (u * w) / 2).addScaledVector(b, (v * h) / 2);
      return p.applyMatrix4(this.m.matrix);
    });
    return { ps, n: n.transformDirection(this.m.matrix) };
  }

  // ---- light

  lamp(p: V3, hex: string, power: number, range: number, d?: V3, half = 60): void {
    const c = lin(hex);
    const w = this.W(p);
    power *= 2.4;
    const l: Lamp = { p: [w.x, w.y, w.z], c: [c[0] * power, c[1] * power, c[2] * power], range };
    if (d) {
      const q = this.D(d);
      l.d = [q.x, q.y, q.z];
      l.cone = Math.cos((half * Math.PI) / 180);
    }
    this.lamps.push(l);
  }
  /** A glowing box. `k` is how bright; flicker 0 is steady. */
  glowBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string, k: number, flicker = 0): void {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const c = lin(hex);
    const ex = { aGlow: [c[0] * k, c[1] * k, c[2] * k, flicker] };
    const P = (x: number, y: number, z: number): THREE.Vector3 => this.W([x, y, z]);
    const n = new THREE.Vector3(0, 1, 0);
    const f = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, e: THREE.Vector3): void => this.glow.quad([a, b, d, e], n, [0, 0, 1, 1], ex);
    f(P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1));
    f(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0));
    f(P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0));
    f(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1));
    f(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1));
    f(P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0));
  }
  /** A glowing ball, or an egg with ry. */
  glowBall(c: V3, rx: number, ry: number, hex: string, k: number, flicker = 0, seg = 8): void {
    this.glow.levels = 1;
    this.ball(c, rx, ry, hex, k, flicker, seg);
    this.glow.levels = 14;
    this.ball(c, rx, ry, hex, k, flicker, 5);
    this.glow.levels = 15;
  }
  private ball(c: V3, rx: number, ry: number, hex: string, k: number, flicker: number, seg: number): void {
    const col = lin(hex), n = new THREE.Vector3(0, 1, 0), rings = Math.max(3, Math.round(seg * 0.6));
    const ex = { aGlow: [col[0] * k, col[1] * k, col[2] * k, flicker] };
    const P = (i: number, j: number): THREE.Vector3 => {
      const a = (i / seg) * 6.28319, b = (j / rings) * Math.PI;
      return this.W([c[0] + Math.cos(a) * Math.sin(b) * rx, c[1] - Math.cos(b) * ry, c[2] + Math.sin(a) * Math.sin(b) * rx]);
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < rings; j++) this.glow.quad([P(i + 1, j), P(i, j), P(i, j + 1), P(i + 1, j + 1)], n, [0, 0, 1, 1], ex);
  }
  glowBar(p: V3, q: V3, r: number, hex: string, k: number, flicker = 0): void {
    const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const len = d.length();
    d.normalize();
    const up = Math.abs(d.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(up, d).normalize();
    const u = new THREE.Vector3().crossVectors(d, s);
    this.m.with(new THREE.Matrix4().makeBasis(s, u, d).setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), () => this.glowBox(-r, -r, -len / 2, r, r, len / 2, hex, k, flicker));
  }
  /** A row of lamps along a light strip, so it lights its surroundings. */
  stripLamps(p: V3, q: V3, hex: string, power: number, range: number, every = 4): void {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const n = Math.max(1, Math.round(len / every));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      this.lamp([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], hex, power, range);
    }
  }
  cone(a: V3, d: V3, len: number, r0: number, r1: number, hex: string, k: number): void {
    const c = lin(hex);
    const dir = new THREE.Vector3(...d).normalize();
    const up = Math.abs(dir.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(up, dir).normalize();
    const t = new THREE.Vector3().crossVectors(dir, s);
    const N = 20;
    const ring = (i: number, rr: number, l: number): THREE.Vector3 => {
      const an = (i / N) * Math.PI * 2;
      return this.m.world([a[0] + dir.x * l + (s.x * Math.cos(an) + t.x * Math.sin(an)) * rr, a[1] + dir.y * l + (s.y * Math.cos(an) + t.y * Math.sin(an)) * rr, a[2] + dir.z * l + (s.z * Math.cos(an) + t.z * Math.sin(an)) * rr]);
    };
    for (let i = 0; i < N; i++) {
      const b = this.cones.count;
      const ex = { aCone: [c[0], c[1], c[2], k] };
      const nrm = (j: number): THREE.Vector3 => {
        const an = (j / N) * Math.PI * 2;
        return new THREE.Vector3(s.x * Math.cos(an) + t.x * Math.sin(an), s.y * Math.cos(an) + t.y * Math.sin(an), s.z * Math.cos(an) + t.z * Math.sin(an)).transformDirection(this.m.matrix);
      };
      this.cones.vert(ring(i, r0, 0), nrm(i), i / N, 0, ex);
      this.cones.vert(ring(i + 1, r0, 0), nrm(i + 1), (i + 1) / N, 0, ex);
      this.cones.vert(ring(i + 1, r1, len), nrm(i + 1), (i + 1) / N, 1, ex);
      this.cones.vert(ring(i, r1, len), nrm(i), i / N, 1, ex);
      this.cones.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }

  // ---- surfaces

  window(c: V3, yaw: number, w: number, h: number, lit = 0.5, tint = '#c9a36a'): void {
    const f = this.face(c, yaw, w, h);
    this.win.quad(f.ps, f.n, [0, 0, 1, 1], { aWin: [w, h, (this.seed = (this.seed * 1.37 + 0.731) % 97), lit], aTint: lin(tint) });
  }
  glassQuad(p: V3[], hex = '#7fb8d0', opacity = 0.1): void {
    const ps = p.map((v) => this.W(v));
    const n = new THREE.Vector3().crossVectors(ps[1].clone().sub(ps[0]), ps[3].clone().sub(ps[0])).normalize();
    this.glasses.quad(ps, n, [0, 0, 1, 1], { aGlass: [...lin(hex), opacity] });
  }
  holo(c: V3, yaw: number, w: number, h: number, hex: string, k: number, kind: 0 | 1 | 2 | 3, pitch = 0): void {
    const f = this.face(c, yaw, w, h, pitch);
    const col = lin(hex);
    this.holos.quad(f.ps, f.n, [0, 0, 1, 1], { aHolo: [col[0] * k, col[1] * k, col[2] * k, kind + this.r() * 0.98], aDim: [w, h] });
  }
  decal(uv: [number, number, number, number], c: V3, yaw: number, w: number, h: number, tint = '#ffffff', pitch = 0, keep = 0): void {
    const f = this.face(c, yaw, w, h, pitch);
    this.decals.quad(f.ps, f.n, uv, { aSign: [...lin(tint), keep] });
  }
  /** A decal lying on the ground, turned by `rot`. */
  floorDecal(uv: [number, number, number, number], x: number, z: number, w: number, d: number, rot = 0, tint = '#ffffff', y = 0.012, keep = 0): void {
    const c = Math.cos(rot), s = Math.sin(rot);
    const ps = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => {
      const a = (u * w) / 2, b = (v * d) / 2;
      return this.W([x + a * c - b * s, y, z + a * s + b * c]);
    });
    this.decals.quad(ps, new THREE.Vector3(0, 1, 0), uv, { aSign: [...lin(tint), keep] });
  }
  neon(uv: [number, number, number, number], c: V3, yaw: number, w: number, h: number, k = 3, flicker = 0, tint = '#ffffff', pitch = 0): void {
    const f = this.face(c, yaw, w, h, pitch);
    const t = lin(tint);
    this.neons.quad(f.ps, f.n, uv, { aSign: [t[0] * k, t[1] * k, t[2] * k, flicker] });
  }
  /** Words, as an atlas picture. Returns where it is and its width for a height of 1. */
  text(words: string, o: SignOpts = {}): { uv: [number, number, number, number]; ratio: number } {
    const px = Math.min(o.px ?? 120, 116);
    const pad = (o.pad ?? 0.22) * px;
    const font = `${o.weight ?? 700} ${px}px ${o.font ?? '"Barlow Condensed"'}, "Arial Narrow", sans-serif`;
    const key = JSON.stringify([words, o]);
    const ahead = this.atlas.size(key);
    if (ahead) return { uv: this.atlas.add(key, ahead.w, ahead.h, () => {}), ratio: ahead.w / ahead.h };
    if (o.vertical) {
      const ch = [...words];
      const w = px * 0.75 + pad * 2, h = ch.length * px * 0.92 + pad * 2;
      const uv = this.atlas.add(key, w, h, (c, W, H) => {
        this.plate(c, W, H, o, px);
        c.font = font;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        ch.forEach((s, i) => this.ink(c, s, W / 2, pad + (i + 0.54) * px * 0.92, o, px));
      });
      return { uv, ratio: w / h };
    }
    const g = document.createElement('canvas').getContext('2d')!;
    g.font = font;
    (g as unknown as { letterSpacing: string }).letterSpacing = o.spacing ?? '0px';
    const tw = g.measureText(words).width;
    const aw = o.arrow ? px * 0.9 : 0;
    const w = tw + pad * 2 + aw, h = px * (o.sub ? 1.5 : 1.05) + pad;
    const uv = this.atlas.add(key, w, h, (c, W, H) => {
      this.plate(c, W, H, o, px);
      c.font = font;
      (c as unknown as { letterSpacing: string }).letterSpacing = o.spacing ?? '0px';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      const x = pad + (o.arrow === -1 ? aw : 0);
      const y = o.sub ? H * 0.38 : H / 2 + px * 0.04;
      this.ink(c, words, x, y, o, px);
      if (o.arrow) {
        const ax = o.arrow < 0 ? pad + px * 0.3 : W - pad - px * 0.3;
        c.strokeStyle = o.color ?? '#fff';
        c.lineWidth = px * 0.12;
        c.lineJoin = 'miter';
        c.beginPath();
        c.moveTo(ax - o.arrow * px * 0.22, y - px * 0.3);
        c.lineTo(ax + o.arrow * px * 0.12, y);
        c.lineTo(ax - o.arrow * px * 0.22, y + px * 0.3);
        c.stroke();
      }
      if (o.sub) {
        c.font = `500 ${px * 0.34}px "Barlow Condensed", sans-serif`;
        (c as unknown as { letterSpacing: string }).letterSpacing = `${px * 0.04}px`;
        c.fillStyle = o.color ?? '#fff';
        c.globalAlpha = 0.85;
        c.fillText(o.sub, x, H * 0.80);
        c.globalAlpha = 1;
      }
    });
    return { uv, ratio: w / h };
  }
  private plate(c: CanvasRenderingContext2D, W: number, H: number, o: SignOpts, px: number): void {
    if (o.bg) {
      c.fillStyle = o.bg;
      c.fillRect(0, 0, W, H);
    }
    if (o.border) {
      c.strokeStyle = o.border;
      c.lineWidth = px * 0.06;
      const b = px * 0.09;
      c.strokeRect(b, b, W - b * 2, H - b * 2);
    }
  }
  private ink(c: CanvasRenderingContext2D, s: string, x: number, y: number, o: SignOpts, px: number): void {
    if (o.glow) {
      c.shadowColor = o.color ?? '#fff';
      c.shadowBlur = px * 0.16;
      c.fillStyle = o.color ?? '#fff';
      c.fillText(s, x, y);
      c.shadowBlur = px * 0.06;
      c.fillStyle = '#fff';
      c.globalAlpha = 0.75;
      c.strokeStyle = '#fff';
      c.lineWidth = px * 0.02;
      c.fillText(s, x, y);
      c.globalAlpha = 1;
      c.shadowBlur = 0;
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = o.color ?? '#fff';
      c.globalAlpha = 0.55;
      c.fillText(s, x, y);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
      return;
    }
    c.fillStyle = o.color ?? '#fff';
    c.fillText(s, x, y);
  }

  // ---- growth, air

  /** A cloud of leaves round a point, squashed by sy. */
  leafCloud(c: V3, r: number, n: number, hexes: string[], size = 0.22, sy = 0.75, shell = 0.45): void {
    for (let i = 0; i < n; i++) {
      const z = this.r() * 2 - 1, a = this.r() * 6.283, q = Math.sqrt(1 - z * z);
      const rr = r * (shell + (1 - shell) * Math.cbrt(this.r()));
      this.leaf([c[0] + q * Math.cos(a) * rr, c[1] + z * rr * sy, c[2] + q * Math.sin(a) * rr], size * (0.6 + this.r() * 0.8), hexes);
    }
  }
  leaf(p: V3, s: number, hexes: string[], nUp?: V3): void {
    const c = lin(hexes[Math.floor(this.r() * hexes.length)]);
    const v = 0.75 + this.r() * 0.5;
    const a = this.r() * 6.283, tilt = (this.r() - 0.3) * 1.4;
    const t = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const b = new THREE.Vector3(-Math.sin(a) * Math.cos(tilt), Math.sin(tilt), Math.cos(a) * Math.cos(tilt));
    const n = new THREE.Vector3().crossVectors(t, b).normalize();
    if (nUp) n.set(...nUp);
    const ex = { aLeaf: [Math.sqrt(Math.min(1, c[0] * v)), Math.sqrt(Math.min(1, c[1] * v)), Math.sqrt(Math.min(1, c[2] * v)), this.r()] };
    if (this.leafNo++ % this.thin) return;
    const P = (u: number, w: number): THREE.Vector3 => this.W([p[0] + t.x * u * s + b.x * w * s, p[1] + b.y * w * s, p[2] + t.z * u * s + b.z * w * s]);
    const k = this.leaves.count;
    const nn = n.transformDirection(this.m.matrix);
    this.leaves.vert(P(0, -0.5), nn, 0.5, 0, ex);
    this.leaves.vert(P(0.34, 0), nn, 1, 0.5, ex);
    this.leaves.vert(P(0, 0.55), nn, 0.5, 1, ex);
    this.leaves.vert(P(-0.34, 0), nn, 0, 0.5, ex);
    this.leaves.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  /** Ivy spilling over a rectangle of wall: `fill` is how much of it. */
  ivy(x: number, y0: number, y1: number, z0: number, z1: number, axis: 'x' | 'z', dir: number, fill: number, hexes: string[], hang = false): void {
    const w = Math.abs(z1 - z0), h = y1 - y0;
    const n = Math.round(w * h * 70 * fill);
    const ph = this.r() * 50;
    for (let i = 0; i < n; i++) {
      const u = this.r(), v = this.r();
      const edge = 0.5 + 0.28 * Math.sin(u * w * 1.1 + ph) + 0.16 * Math.sin(u * w * 2.7 + ph * 2) + 0.1 * Math.sin(u * w * 6.1 + ph);
      const keep = hang ? 1 - v < edge : v < edge;
      if (!keep) continue;
      const a = Math.min(z0, z1) + u * w, y = y0 + v * h, o = x + dir * (0.03 + this.r() * 0.16);
      this.leaf(axis === 'x' ? [o, y, a] : [a, y, o], 0.13 + this.r() * 0.13, hexes, axis === 'x' ? [dir, 0.4, 0] : [0, 0.4, dir]);
    }
  }
  grass(x: number, z: number, r: number, n: number, hexes: string[], y = 0): void {
    for (let i = 0; i < n; i++) {
      const a = this.r() * 6.283, d = Math.sqrt(this.r()) * r;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, h = 0.06 + this.r() * 0.2, b = this.r() * 6.283, lean = (this.r() - 0.5) * 0.3;
      const c = lin(hexes[Math.floor(this.r() * hexes.length)]);
      const ex = { aLeaf: [Math.sqrt(c[0]) * 0.72, Math.sqrt(c[1]) * 0.72, Math.sqrt(c[2]) * 0.72, this.r()] };
      const w = 0.006 + this.r() * 0.007;
      const k = this.leaves.count;
      const nn = new THREE.Vector3(0, 1, 0);
      const cx = Math.cos(b) * w, cz = Math.sin(b) * w;
      this.leaves.vert(this.W([px - cx, y, pz - cz]), nn, 0, 0, ex);
      this.leaves.vert(this.W([px + cx, y, pz + cz]), nn, 1, 0, ex);
      this.leaves.vert(this.W([px + lean, y + h, pz + lean * 0.6]), nn, 0.5, 1, ex);
      this.leaves.idx.push(k, k + 1, k + 2);
    }
  }
  tree(x: number, y: number, z: number, h: number, r: number, hexes: string[], dense = 1): void {
    const bark = mat(L.bark, '#d8cfc4');
    const lean = (this.r() - 0.5) * 0.5, lz = (this.r() - 0.5) * 0.5;
    const top: V3 = [x + lean, y + h * 0.62, z + lz];
    this.m.tube([[x, y, z], [x + lean * 0.3, y + h * 0.22, z + lz * 0.2], [x + lean * 0.7, y + h * 0.45, z + lz * 0.8], top], 0.11 + h * 0.012, bark, 8);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + this.r(), rr = r * (0.45 + this.r() * 0.4), up = h * (0.55 + this.r() * 0.42);
      const tip: V3 = [x + lean + Math.cos(a) * rr, y + up, z + lz + Math.sin(a) * rr];
      const s0 = h * (0.34 + this.r() * 0.2);
      this.m.tube([[x + lean * 0.6, y + s0, z + lz * 0.6], [x + lean + Math.cos(a) * rr * 0.45, y + (s0 + up) * 0.5 + 0.15, z + lz + Math.sin(a) * rr * 0.45], tip], 0.045, bark, 5);
      this.leafCloud(tip, r * (0.42 + this.r() * 0.2), Math.round(170 * dense), hexes, 0.25, 0.7, 0.3);
    }
    this.leafCloud([x + lean, y + h * 0.92, z + lz], r * 0.55, Math.round(260 * dense), hexes, 0.25, 0.7, 0.3);
  }
  point(p: V3, size: number, speed: number, kind: 0 | 1, hex: string, k: number): void {
    const c = lin(hex);
    this.pts.p.push(...p);
    this.pts.a.push(size, speed, this.r(), kind);
    this.pts.t.push(c[0] * k, c[1] * k, c[2] * k);
  }
  puff(x: number, y: number, z: number, w: number, h: number, kind: 0 | 1 | 2 | 3): void {
    const b = this.puffs.count;
    const ex = { aPuff: [w, h, this.r(), kind] };
    const n = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(x, y, z);
    this.puffs.vert(p, n, 0, 0, ex);
    this.puffs.vert(p, n, 1, 0, ex);
    this.puffs.vert(p, n, 1, 1, ex);
    this.puffs.vert(p, n, 0, 1, ex);
    this.puffs.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** A far building block (box with drawn-on windows). */
  towerBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, lit: number, side: 1 | -1, seed = this.r()): void {
    const ex = { aTow: [y1, seed, lit, side] };
    const V = (x: number, y: number, z: number): THREE.Vector3 => this.W([x, y, z]);
    const N = (x: number, y: number, z: number): THREE.Vector3 => this.D([x, y, z]);
    const t = this.towers, u: [number, number, number, number] = [0, 0, 1, 1];
    t.quad([V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1)], N(1, 0, 0), u, ex);
    t.quad([V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0)], N(-1, 0, 0), u, ex);
    t.quad([V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0)], N(0, 1, 0), u, ex);
    t.quad([V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1)], N(0, 0, 1), u, ex);
    t.quad([V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0)], N(0, 0, -1), u, ex);
  }
}

export type { Mat };

