import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MapData } from '@dropline/shared';
import json from '../../../data/maps/spire-nine.json';
import table from '../src/render/world/spireNine/baked.json';
import type { SignTable } from '../src/render/world/spireNine/kit';
import { packLight, PACKED, PROBES, rgb9e5, unpackLight, type LightVolumes } from '../src/render/world/spireNine/light';
import { LAYERS } from '../src/render/world/spireNine/textures';
import { parts } from '../src/render/world/spireNine/unpack';
import { buildSpireNine, prints } from '../tools/headless';

const DIR = fileURLToPath(new URL('../../../assets/baked/spire-nine/', import.meta.url));
const bytes = (name: string): Uint8Array<ArrayBuffer> => readFileSync(DIR + name);
const signs = table.signs as unknown as SignTable;

describe('what is baked ahead for Spire Nine', () => {
  it('is of the map as it is now (if not: pnpm bake:spire-nine)', async () => {
    expect(await prints(signs)).toEqual(table.prints);
  }, 60_000);

  it('tells another map from this one', async () => {
    const map = json as unknown as MapData;
    const boxes = map.boxes.map((b) => (b.id === 's-bus' ? { ...b, pos: [b.pos[0] + 2, b.pos[1], b.pos[2]] as typeof b.pos } : b));
    const other = await prints(signs, { ...map, boxes });
    expect(other.light).not.toBe(table.prints.light);
    expect(other.surfaces).toBe(table.prints.surfaces);
  }, 60_000);

  it('has every sign of the map', async () => {
    const { kit } = await buildSpireNine();
    expect(kit.atlas.missing).toBe(0);
    expect(kit.atlas.canvas).toBeFalsy();
    const bare = { ...signs };
    delete bare.hazard;
    expect((await buildSpireNine(bare)).kit.atlas.missing).toBeGreaterThan(0);
  }, 60_000);

  it('has the pictures of every surface', async () => {
    const files = await parts(new Blob([bytes('surfaces.bin')]));
    expect(files).toHaveLength(LAYERS.length * 2);
    for (const f of files) expect(new TextDecoder('latin1').decode(await f.slice(0, 12).arrayBuffer())).toMatch(/^RIFF[^]{4}WEBP$/);
    expect(files.reduce((s, f) => s + f.size, 4 + 4 * files.length)).toBe(bytes('surfaces.bin').length);
    expect(table.plain).toHaveLength(LAYERS.length);
    for (const p of table.plain) expect(p).toHaveLength(6);
    await expect(parts(new Blob([new Uint8Array(64).fill(250)]))).rejects.toThrow();
  });

  it('adds at most 14 MB to the download', () => {
    const all = readdirSync(DIR);
    expect(all.sort()).toEqual(['light.bin', 'signs.webp', 'surfaces.bin']);
    expect(all.reduce((s, f) => s + bytes(f).length, 0)).toBeLessThan(14e6);
  });
});

describe('the baked light', () => {
  let v: LightVolumes;
  beforeAll(() => {
    v = unpackLight(inflateRawSync(bytes('light.bin')));
  });

  it('lights the streets, and nothing inside walls', () => {
    let open = 0, lit = 0, inside = 0;
    for (let i = 0; i < PROBES; i++) {
      // The third tier of each slice holds what is open.
      const z = Math.floor(i / (140 * 36)), a = v.dir[(140 * 36 * (2 + 3 * z) + (i % (140 * 36))) * 4 + 3];
      if (a) {
        open++;
        if (v.light[i] > 0) lit++;
      } else if (v.light[i]) inside++;
    }
    expect(inside).toBe(0);
    expect(open / PROBES).toBeGreaterThan(0.6);
    expect(lit / open).toBeGreaterThan(0.99);
  });

  it('comes out of the file as it went in', () => {
    const planes = Array.from({ length: 4 }, () => new Float32Array(PROBES * 4));
    for (let i = 0; i < PROBES; i++) {
      const wave = Math.sin(i * 0.013), open = i % 7 !== 0;
      planes[3].set([open ? 1 : 0, 0.5 + 0.5 * wave, 0, 0], i * 4);
      if (open) for (let c = 0; c < 3; c++) planes[c].set([1, 0.4 * wave, -0.2, 0.1].map((x) => x * 2 ** (wave * 3 + c)), i * 4);
    }
    const packed = packLight(planes[0], planes[1], planes[2], planes[3]);
    expect(packed.length).toBe(PACKED);
    const out = unpackLight(packed);
    for (let i = 0; i < PROBES; i += 101) {
      const z = Math.floor(i / (140 * 36)), at = i % (140 * 36), open = i % 7 !== 0;
      expect(out.dir[(140 * 36 * (2 + 3 * z) + at) * 4 + 3]).toBe(open ? 255 : 0);
      if (!open) {
        expect(out.light[i]).toBe(0);
        continue;
      }
      const s = 2 ** ((out.light[i] >>> 27) - 24);
      // Steps of 1/32 of a doubling, and of the shared exponent's nine bits.
      for (let c = 0; c < 3; c++) expect(Math.abs((((out.light[i] >>> (9 * c)) & 511) * s) / planes[c][i * 4] - 1)).toBeLessThan(0.03);
      expect(out.dir[(140 * 36 * (2 + 3 * z) + at) * 4 + 2] / 255).toBeCloseTo(planes[3][i * 4 + 1], 1);
      const x = out.dir[(140 * 36 * 3 * z + at) * 4] / 127.5 - 1;
      expect(x).toBeCloseTo(planes[0][i * 4 + 1] / planes[0][i * 4], 1);
    }
  });

  it('refuses a file that is cut short', () => {
    expect(() => unpackLight(new Uint8Array(PACKED - 1))).toThrow(/baked light/);
  });

  it('keeps three numbers in 32 bits within half a percent of the largest', () => {
    for (const [r, g, b] of [[0, 0, 0], [1, 1, 1], [0.001, 0.5, 0.2], [511.9, 3, 90], [0.0007, 0.0002, 0.0001]]) {
      const n = rgb9e5(r, g, b), s = 2 ** ((n >>> 27) - 24);
      [r, g, b].forEach((x, i) => expect(Math.abs(((n >>> (9 * i)) & 511) * s - x)).toBeLessThanOrEqual(Math.max(r, g, b) * 0.005));
    }
  });
});
