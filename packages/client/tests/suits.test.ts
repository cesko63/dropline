import { describe, expect, it } from 'vitest';
import { vanguardCorps } from '../src/render/pilot/vanguard/corps';
import { DETAIL, withDetail } from '../src/render/pilot/vanguard/forge';
import type { SuitBuild } from '../src/render/pilot/vanguard/parts';
import { SLOTS, skinLevel } from '../src/render/pilot/vanguard/skinned';
import { suitMaterial } from '../src/render/pilot/vanguard/surface';
import { vanguardZero } from '../src/render/pilot/vanguard/zero';

/**
 * The pilot suits at their three detail levels: each level is clearly lighter
 * than the one before, the far one fits a crowd, and building all six (two
 * suits, three levels) stays short enough to do while a match loads.
 */
describe('Vanguard suits', () => {
  for (const [name, build] of [['Corps', vanguardCorps], ['Z.E.R.O', vanguardZero]] as const) {
    it(`${name}: each level lighter than the last`, () => {
      const t0 = performance.now();
      const tris = DETAIL.map((d) => withDetail(d, build).triangles);
      const ms = performance.now() - t0;
      console.log(`${name}: ${tris.map((t) => Math.round(t / 100) / 10 + 'k').join(' / ')} triangles, three levels built in ${ms.toFixed(0)} ms`);
      expect(tris[1]).toBeLessThan(tris[0] * 0.5);
      expect(tris[2]).toBeLessThan(tris[1] * 0.3);
      expect(tris[0]).toBeLessThan(110_000);
      expect(tris[2]).toBeLessThan(11_000);
      expect(ms).toBeLessThan(3000);
    });
  }

  it('every level has the same bones, launcher arm, nozzle and coolant cell', () => {
    for (const build of [vanguardCorps, vanguardZero]) {
      const [near, mid, far] = DETAIL.map((d) => withDetail(d, build));
      const bones = Object.keys(near.bones).sort();
      expect(Object.keys(mid.bones).sort()).toEqual(bones);
      expect(Object.keys(far.bones).sort()).toEqual(bones);
      for (const l of [near, mid, far]) {
        expect(Object.keys(l.mount.parts).sort()).toEqual(['boom', 'ram', 'rod']);
        expect(l.nozzle.body).toBeTruthy();
        expect(l.cell.body).toBeTruthy();
        expect(l.pivots).toHaveLength(2);
      }
    }
  });

  it('each level merges into one skinned mesh per material, every vertex on one part', () => {
    for (const build of [vanguardCorps, vanguardZero]) {
      for (const d of DETAIL) {
        const b = withDetail(d, build);
        const s = skinLevel(b);
        const verts = s.body.getAttribute('position').count;
        expect(s.body.index!.count / 3).toBe(triangles(b, 'body'));
        expect(verts).toBeLessThan(s.body.index!.count / 2);
        expect(s.glow ? s.glow.index!.count / 3 : 0).toBe(triangles(b, 'glow'));
        expect(Boolean(s.decal)).toBe(d.decals);
        const index = s.body.getAttribute('skinIndex');
        const weight = s.body.getAttribute('skinWeight');
        for (let v = 0; v < verts; v += 97) {
          expect(index.getX(v)).toBeLessThan(SLOTS.length);
          expect(weight.getX(v)).toBe(1);
        }
      }
    }
  });

  it("the suit's own shader change survives another set after it", () => {
    const m = suitMaterial({ grime: 0.3 });
    const seen: string[] = [];
    m.onBeforeCompile = () => seen.push('theirs');
    m.customProgramCacheKey = () => 'map';
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <skinning_vertex>',
      fragmentShader: '#include <common>\n#include <normal_fragment_maps>',
    };
    m.onBeforeCompile(shader as never, null as never);
    expect(seen).toEqual(['theirs']);
    expect(shader.vertexShader).toContain('vBodyPos = transformed;');
    expect(m.customProgramCacheKey()).toBe('dropline-suit 1 1 | map');
  });
});

/** Triangles a build spends on one material, across its bones, launcher arm and both nozzles. */
function triangles(b: SuitBuild, kind: 'body' | 'glow' | 'decal'): number {
  const n = (g?: { getAttribute(name: string): { count: number } }): number => (g ? g.getAttribute('position').count / 3 : 0);
  let sum = 2 * n(b.nozzle[kind]) + n(b.cell[kind]);
  for (const m of Object.values(b.bones)) sum += n(m?.[kind]);
  for (const m of Object.values(b.mount.parts)) sum += n(m?.[kind]);
  return sum;
}
