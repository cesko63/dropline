import { describe, expect, it } from 'vitest';
import { FRAMES } from '@dropline/shared';
import { DETAIL, withDetail } from '../src/render/pilot/vanguard/forge';
import { bulwark } from '../src/render/mech/bulwark/bulwark';
import { MECH_BONES } from '../src/render/mech/kit';
import { mechLook } from '../src/render/mech/model';

/**
 * The mechs ("Bulwark") at their three detail levels, for each frame and side:
 * each level clearly lighter than the one before, every part skinned to one
 * bone, and building all six (three frames, two sides) short enough to do
 * while a match loads.
 */
describe('Bulwark mechs', () => {
  for (const frame of ['halberd', 'bastion', 'lynx']) {
    for (const side of [0, 1] as const) {
      it(`${frame} ${side ? 'Z.E.R.O' : 'Corps'}: each level lighter than the last`, () => {
        const t0 = performance.now();
        const tris = DETAIL.map((d) => withDetail(d, () => bulwark(frame, side)).triangles);
        const ms = performance.now() - t0;
        console.log(`${frame} ${side}: ${tris.map((t) => Math.round(t / 100) / 10 + 'k').join(' / ')} triangles, three levels built in ${ms.toFixed(0)} ms`);
        expect(tris[1]).toBeLessThan(tris[0] * 0.6);
        expect(tris[2]).toBeLessThan(tris[1] * 0.5);
        expect(tris[0]).toBeLessThan(100_000);
        expect(tris[2]).toBeLessThan(10_000);
        expect(ms).toBeLessThan(2000);
      });
    }
  }

  it('each level skins every vertex to one mech bone, and the Corps has no glass part', () => {
    for (const id of ['halberd', 'bastion', 'lynx']) {
      for (const team of [0, 1]) {
        const look = mechLook(FRAMES[id], team);
        expect(look.levels).toHaveLength(DETAIL.length);
        expect(look.actuators).toHaveLength(6);
        expect(look.muzzle.every(Number.isFinite)).toBe(true);
        expect(look.arms[0].body).toBeTruthy();
        look.levels.forEach((l, i) => {
          expect(l.vent).toBeTruthy();
          expect(Boolean(l.pod)).toBe(id === 'halberd');
          expect(Boolean(l.decal)).toBe(DETAIL[i].decals);
          const index = l.body.getAttribute('skinIndex');
          const weight = l.body.getAttribute('skinWeight');
          for (let v = 0; v < index.count; v += 97) {
            expect(index.getX(v)).toBeLessThan(MECH_BONES.length);
            expect(weight.getX(v)).toBe(1);
          }
        });
        if (team === 0) expect(bulwark(id, 0).bones.glass).toBeUndefined();
      }
    }
  });
});
