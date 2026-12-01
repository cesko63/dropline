import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { VIEWS } from '../concepts/map/views';
import { Batch } from '../src/render/world/spireNine/batch';
import { blockOf, LEVEL_AT, LEVEL_SLACK, MIRROR_LEVEL } from '../src/render/world/spireNine/blocks';
import { mat, Mesher, type Copies } from '../src/render/world/spireNine/build';
import type { Kit } from '../src/render/world/spireNine/kit';
import { compile } from '../src/render/world/spireNine/material';
import { piecesOf, printPieces } from '../src/render/world/spireNine/pieces';
import { skyMaterial, surfaceMaterial } from '../src/render/world/spireNine/shaders';
import { cellOf, FLOORS, NX, NZ, printOf, Sight } from '../src/render/world/spireNine/sight';
import table from '../src/render/world/spireNine/sightTable.json';
import { L } from '../src/render/world/spireNine/textures';
import { buildSpireNine } from '../tools/headless';

const paint = mat(L.concrete, '#808080');
/** A part big enough to be worth copying: three rounded boxes. */
const part = (m: Mesher, p = paint): void => {
  for (let i = 0; i < 3; i++) m.box(i, 0, 0, i + 0.8, 1, 1, p);
};

describe('blocks', () => {
  it('cuts the arena in 20 m squares with the roofs apart, and the rest in big ones', () => {
    expect(blockOf(-69, 0, -89)).toEqual({ id: '0.0', near: true });
    expect(blockOf(-51, 9.9, -89).id).toBe('0.0');
    expect(blockOf(-49, 10, -69).id).toBe('1.1r');
    expect(blockOf(0, 60, -200)).toMatchObject({ near: false });
    expect(blockOf(0, 0, 400).id).not.toBe(blockOf(0, 0, -400).id);
  });
});

describe('shapes', () => {
  it('drops the rounded edges of a box with distance, then small boxes altogether', () => {
    const m = new Mesher();
    m.box(0, 0, 0, 2, 2, 2, paint);
    m.box(0, 3, 0, 0.05, 3.05, 0.05, paint);
    const [{ solid }] = m.finish().blocks.values();
    const tris = [0, 1, 2, 3].map((n) => (solid.level(n)?.index!.count ?? 0) / 3);
    expect(tris).toEqual([88, 12, 12, 12]);
  });

  it('draws a part that comes back as copies, standing exactly where it was drawn', () => {
    const m = new Mesher();
    const plain: THREE.Vector3[] = [];
    for (let i = 0; i < 4; i++) m.at(i * 10 - 15, 0.5, 3, () => {
      part(m);
      plain.push(m.world([0.4, 1, 0.5]));
    }, i * 0.7, 0.1);
    const { blocks, copies } = m.finish();
    expect(blocks.size).toBe(0);
    expect(copies).toHaveLength(1);
    expect(copies[0].at).toHaveLength(4);
    const c = copies[0] as Copies;
    // The same spot of the part, moved by each copy's own matrix.
    const local = plain[0].clone().applyMatrix4(c.first.clone().invert());
    c.at.forEach((a, i) => expect(local.clone().applyMatrix4(a.matrix).distanceTo(plain[i])).toBeLessThan(1e-6));
  });

  it('does not copy what differs in paint or is mirrored', () => {
    const m = new Mesher();
    for (let i = 0; i < 3; i++) m.at(i * 10, 0, 0, () => part(m, mat(L.concrete, ['#800000', '#008000', '#000080'][i])));
    for (let i = 0; i < 3; i++) m.at(i * 10, 0, 20, () => part(m), 0, 0, 0, -1, 1, 1);
    expect(m.finish().copies).toHaveLength(0);
  });
});

describe('Spire Nine', () => {
  let kit: Kit;
  let pieces: ReturnType<typeof piecesOf>;
  let random = 0;
  beforeAll(async () => {
    const roll = Math.random;
    // Object names (UUIDs) are three.js' own business.
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      if (!new Error().stack!.includes('generateUUID')) random++;
      return roll();
    });
    ({ kit } = await buildSpireNine());
    spy.mockRestore();
    pieces = piecesOf(kit);
  }, 60_000);

  it('never rolls the shared dice', () => {
    expect(random).toBe(0);
  });

  it('comes out the same every time', async () => {
    const again = piecesOf((await buildSpireNine()).kit);
    const sum = (p: typeof pieces): number[] =>
      [...p.solid, ...p.leaf, ...p.glow].map((q) => {
        let h = q.at.length;
        for (const g of q.levels) for (const v of new Int32Array((g?.getAttribute('position').array as Float32Array | undefined)?.slice().buffer ?? new ArrayBuffer(0))) h = (Math.imul(h, 31) + v) | 0;
        return h;
      });
    expect(sum(again)).toEqual(sum(pieces));
  }, 60_000);

  it('loses nothing between building and drawing', () => {
    const drawn = pieces.solid.reduce((s, p) => s + ((p.levels[0]?.index!.count ?? 0) / 3) * p.at.length, 0);
    expect(drawn).toBe(kit.m.tris);
    expect(pieces.copied.times).toBeGreaterThan(pieces.copied.parts * 2);
  });

  it('has a sight table made from these very shapes', () => {
    expect(printPieces([...pieces.solid, ...pieces.leaf, ...pieces.glow]), 'run pnpm sight:spire-nine').toBe(table.print);
    expect(table.cells).toHaveLength(NX * NZ * (FLOORS.length - 1));
    expect(JSON.stringify(table).length).toBeLessThan(64 * 1024);
  });

  it('draws under 400,000 triangles in every approved view, and 100,000 in its reflection', () => {
    const material = new THREE.MeshBasicMaterial();
    const batches = [pieces.solid, pieces.leaf, pieces.glow].map((p) => new Batch(p, material));
    // What is drawn whole: signs, glass, window panes, far towers, smoke, the sky. The ground is not in the reflection.
    const rest = [kit.win, kit.towers, kit.decals, kit.puffs, kit.neons, kit.glasses, kit.holos, kit.cones].reduce((s, q) => s + q.idx.length / 3, 0) + 48 * 30 * 2;
    const sight = new Sight(table, table.print);
    const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.08, 3200);
    const all: number[] = [], mirrored: number[] = [];
    for (const v of VIEWS) {
      camera.fov = v.fov;
      camera.position.set(...v.from);
      camera.lookAt(...v.to);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const zoom = Math.tan((31 * Math.PI) / 180) / Math.tan((v.fov * Math.PI) / 360);
      for (const b of batches) b.pick(camera, zoom, sight.hider(...v.from));
      all.push(batches.reduce((s, b) => s + b.drawn, rest + kit.ground.tris));
      // The same view from below the ground.
      camera.position.y *= -1;
      camera.lookAt(v.to[0], -v.to[1], v.to[2]);
      camera.updateMatrixWorld();
      for (const b of batches) b.pick(camera, 1, () => false, MIRROR_LEVEL);
      mirrored.push(batches.reduce((s, b) => s + b.drawn, rest));
    }
    expect(Math.max(...all)).toBeLessThan(400_000);
    expect(Math.max(...mirrored)).toBeLessThan(100_000);
  });

  it('changes level at its distances, and back only a little nearer', () => {
    const piece = pieces.solid.find((p) => p.at.length === 1 && p.block.near && p.levels.every((g) => g))!;
    const b = new Batch([piece], new THREE.MeshBasicMaterial());
    const box = new THREE.Box3();
    for (const g of piece.levels) box.union(new THREE.Box3().setFromBufferAttribute(g!.getAttribute('position') as THREE.BufferAttribute));
    const tris = piece.levels.map((g) => g!.index!.count / 3);
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 1000);
    const from = (d: number): number => {
      const c = box.getCenter(new THREE.Vector3());
      camera.position.set(c.x, c.y, box.max.z + d);
      camera.lookAt(c);
      camera.updateMatrixWorld();
      b.pick(camera, 1, () => false);
      return b.drawn;
    };
    expect(from(5)).toBe(tris[0]);
    expect(from(LEVEL_AT[0] + 0.1)).toBe(tris[1]);
    expect(from(LEVEL_AT[0] - LEVEL_SLACK + 0.1)).toBe(tris[1]);
    expect(from(LEVEL_AT[0] - LEVEL_SLACK - 0.1)).toBe(tris[0]);
    expect(from(LEVEL_AT[1] + 0.1)).toBe(tris[2]);
    expect(from(5)).toBe(tris[0]);
  });
});

describe('the sight table', () => {
  const print = printOf([['a', 1], ['b', 2], ['c', 3]]);
  const cells = new Array(NX * NZ * 4).fill('');
  cells[cellOf(5, 1, 5)] = '5';
  const t = { print, blocks: ['a', 'b', 'c'], cells };

  it('hides what it knows cannot be seen, and nothing else', () => {
    const hide = new Sight(t, print).hider(5, 1, 5);
    expect(['a', 'b', 'c', 'elsewhere'].map((id) => hide({ id, near: true }))).toEqual([false, true, false, false]);
  });
  it('draws everything from places it does not know', () => {
    const s = new Sight(t, print);
    for (const [x, y, z] of [[15, 1, 5], [5, 5, 5], [5, 30, 5], [5, -1, 5], [900, 1, 5]]) expect(s.unseen(x, y, z)).toBeNull();
  });
  it('draws everything when it was made for other shapes', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = new Sight(t, printOf([['a', 1], ['b', 2], ['c', 4]]));
    expect(s.fresh).toBe(false);
    expect(s.unseen(5, 1, 5)).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe('shaders compiled ahead', () => {
  it('ask for what batches need before the first is compiled', () => {
    const calls: string[] = [];
    const renderer = { extensions: { has: (n: string) => calls.push(n) }, compile: () => calls.push('compile') };
    compile(renderer as unknown as Parameters<typeof compile>[0], [surfaceMaterial(false)]);
    expect(calls).toEqual(['WEBGL_multi_draw', 'compile']);
  });

  it('are the same whatever lights and fog they are drawn in', () => {
    for (const m of [surfaceMaterial(false), surfaceMaterial(true), skyMaterial()]) {
      expect((m as unknown as { isRawShaderMaterial?: boolean }).isRawShaderMaterial).toBe(true);
      expect(m.vertexShader.startsWith('#extension GL_ANGLE_multi_draw : enable')).toBe(true);
    }
  });
});
