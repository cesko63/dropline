// Spire Nine's shapes without a browser: for the tools and tests.
import type { MapData } from '@dropline/shared';
import json from '../../../data/maps/spire-nine.json';

/** The document the sign painter asks for: nothing is painted, words are as wide as they are long. */
function stub(): void {
  const g = globalThis as { document?: unknown };
  if (g.document) return;
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) =>
        k === 'measureText'
          ? (s: string) => ({ width: s.length * 52 })
          : k === 'createLinearGradient' || k === 'createRadialGradient'
            ? () => ({ addColorStop() {} })
            : () => undefined,
      set: () => true,
    },
  );
  g.document = { createElement: () => ({ getContext: () => ctx }) };
}

export async function buildSpireNine() {
  stub();
  const { Kit } = await import('../src/render/world/spireNine/kit');
  const { dress } = await import('../src/render/world/spireNine/places/dress');
  const map = json as unknown as MapData;
  const kit = new Kit();
  dress(kit, map);
  return { kit, map };
}
