import { beforeAll, describe, expect, it } from 'vitest';
import type { MapData } from '@dropline/shared';
import { METAL } from '../src/audio/surfaces';
import { check, collect, hiddenByLeaves, type Seen } from '../tools/fit';
import { buildSpireNine } from '../tools/headless';

let seen: Seen, map: MapData;
beforeAll(async () => {
  ({ seen, map } = await collect(false));
}, 60_000);

// `pnpm fit:spire-nine` says which shape of which place a miss belongs to.
describe('Spire Nine is solid where it looks solid', () => {
  it('stops a shot where the eye stops, from everywhere a player can be', () => {
    const { misses, cells } = check(seen, map, 400_000);
    expect(cells).toBeGreaterThan(1_000_000);
    expect(misses.map((m) => `${m.kind}: ${m.what} at ${m.at.map((v) => v.toFixed(1)).join(' ')}, ${m.apart.toFixed(2)} m apart`)).toEqual([]);
  }, 120_000);

  it('finds a wall nobody can see, and a shape that is not there', () => {
    const wall = { ...map.boxes[0], id: 'stray', pos: [0, 2, 20], size: [8, 4, 0.5], mat: 'steel' } as MapData['boxes'][number];
    const unseen = check(seen, { ...map, boxes: [...map.boxes, wall] }, 40_000).misses;
    expect(unseen.some((m) => m.kind === 'solid, not drawn' && m.what === 'stray')).toBe(true);
    const gone = check(seen, { ...map, boxes: map.boxes.filter((b) => b.id !== 's-bus') }, 40_000).misses;
    expect(gone.some((m) => m.kind === 'drawn, not solid')).toBe(true);
  }, 60_000);
});

describe('nothing a bullet goes through hides a pilot', () => {
  it('keeps leaves thin where pilots stand', async () => {
    const { kit } = await buildSpireNine();
    const worst = hiddenByLeaves(kit.leaves, map);
    expect(worst.share, `at ${worst.at.join(' ')}`).toBeLessThan(0.5);
  }, 60_000);

  it('keeps thick smoke outside the arena', async () => {
    const { kit } = await buildSpireNine();
    const { pos, ex } = kit.puffs;
    let steam = 0;
    for (let i = 0; i < pos.length / 3; i++) {
      if (Math.abs(pos[i * 3]) > 60 || Math.abs(pos[i * 3 + 2]) > 80) continue;
      // 1 and 3 are steam, which the shader keeps at most 30% thick.
      expect([1, 3]).toContain(ex.aPuff.d[i * 4 + 3]);
      steam++;
    }
    expect(steam).toBeGreaterThan(0);
  }, 60_000);
});

describe('surfaces', () => {
  const metal = (id: string): boolean => METAL.has(map.boxes.find((b) => b.id === id)!.mat);
  it("sounds like concrete on Z.E.R.O's buildings", () => {
    const cast = map.boxes.filter((b) => /^n-(end|line-\d+|screen-.*|buttress-.*|depot|yard-b\d)$/.test(b.id));
    expect(cast.length).toBeGreaterThan(18);
    for (const b of cast) expect(METAL.has(b.mat), b.id).toBe(false);
  });
  it('sounds like metal on what is metal, on both sides', () => {
    for (const t of ['s', 'n']) for (const id of ['carriage', 'generator', 'newsstand', 'l3-cabin1', 'c1', 'bus', 'hut-w-0']) expect(metal(`${t}-${id}`), `${t}-${id}`).toBe(true);
  });
  it('gives every box a surface the old look can draw', async () => {
    const { STYLES } = await import('../src/render/mapMesh');
    for (const b of map.boxes) if (b.mat !== 'clip') expect(Object.keys(STYLES), b.id).toContain(b.mat);
  });
});
