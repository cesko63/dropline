// Spire Nine's shapes without a browser: for the tools and tests.
import type { MapData } from '@dropline/shared';
import json from '../../../data/maps/spire-nine.json';
import type { SignTable } from '../src/render/world/spireNine/kit';
import type { Print } from '../src/render/world/spireNine/print';

const original = json as unknown as MapData;

/** Where the sign painter's strokes go to be told apart, when somebody asks for that. */
let strokes: Print | null = null;

/** The document the sign painter asks for: nothing is painted, words are as wide as they are long. */
function stub(): void {
  const g = globalThis as { document?: unknown };
  if (g.document) return;
  const say = (k: string, v: unknown[]): void => void strokes?.add(`${k}(${v.map((x) => (typeof x === 'object' ? '' : String(x))).join()});`);
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) =>
        k === 'measureText'
          ? (s: string) => ({ width: s.length * 40 })
          : k === 'createLinearGradient' || k === 'createRadialGradient'
            ? (...a: unknown[]) => (say(String(k), a), { addColorStop: (...s: unknown[]) => say('stop', s) })
            : (...a: unknown[]) => say(String(k), a),
      set: (_t, k, v) => (say(String(k), [v]), true),
    },
  );
  g.document = { createElement: () => ({ getContext: () => ctx }) };
}

/** The map as built, with its signs as they were baked (so they are as wide as in the game). */
export async function buildSpireNine(signs?: SignTable | null) {
  stub();
  const { Kit } = await import('../src/render/world/spireNine/kit');
  const { dress } = await import('../src/render/world/spireNine/places/dress');
  if (signs === undefined) signs = (await import('../src/render/world/spireNine/baked.json')).default.signs as unknown as SignTable;
  const kit = new Kit(signs);
  dress(kit, original);
  return { kit, map: original };
}

/** What the light, the surfaces and the signs are made from, for telling whether a bake is out of date. */
export async function prints(signs: SignTable, map: MapData = original): Promise<{ light: string; surfaces: string; signs: string }> {
  stub();
  const { Kit } = await import('../src/render/world/spireNine/kit');
  const { dress } = await import('../src/render/world/spireNine/places/dress');
  const { Print } = await import('../src/render/world/spireNine/print');
  const { Voxels } = await import('../src/render/world/spireNine/bake/voxels');
  const { FRAG, PLAN } = await import('../src/render/world/spireNine/bake/trace');
  const { GEN } = await import('../src/render/world/spireNine/bake/paint');
  const { G } = await import('../src/render/world/spireNine/glsl');

  const vox = new Voxels();
  const lit = new Kit(signs, vox);
  dress(lit, map);
  vox.sunlight();
  const light = new Print().add(vox.alb).add(vox.emi);
  light.add(JSON.stringify([lit.lamps, PLAN, G.uSun.value.toArray(), G.uSunCol.value.toArray()])).add(FRAG);

  const painted = (strokes = new Print());
  const bare = new Kit(null);
  dress(bare, map);
  strokes = null;
  painted.add(JSON.stringify(Object.keys(bare.atlas.table)));
  return { light: String(light), surfaces: String(new Print().add(GEN)), signs: String(painted) };
}
