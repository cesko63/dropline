import lightUrl from '../../../../../../assets/baked/spire-nine/light.bin?url';
import signsUrl from '../../../../../../assets/baked/spire-nine/signs.webp?url';
import surfacesUrl from '../../../../../../assets/baked/spire-nine/surfaces.bin?url';
import table from './baked.json';
import type { SignTable } from './kit';
import { READ, type Files } from './unpack';

/**
 * What `pnpm bake:spire-nine` made ahead and the game only loads: the bounced
 * light, the surfaces' pictures and the signs' picture. Anything that cannot be
 * had is null, and the map does without: plain sky light, plain surfaces, signs
 * painted on the spot.
 */

export interface BakedTable {
  /** What each was made from, for the test that says when to bake again. */
  prints: { light: string; surfaces: string; signs: string };
  signs: SignTable;
  /** Mean colour and height, roughness and mask of each surface layer, 0 to 255. */
  plain: number[][];
}

export const BAKED = table as unknown as BakedTable;

const URLS: Record<keyof Files, string> = { light: lightUrl, surfaces: surfacesUrl, signs: signsUrl };

/** The parts that could not be had this visit: the menu says so. */
export const unloaded = new Set<keyof Files>();

/** `?bake=off` (or a part of it: `light`, `surfaces`, `signs`) leaves it out, for checking that the map does without. */
export async function load<K extends keyof Files>(part: K): Promise<Files[K] | null> {
  try {
    const off = new URLSearchParams(location.search).get('bake');
    if (off === 'off' || off === part) throw new Error('left out on purpose');
    const url = new URL(URLS[part], location.href).href;
    return (await beside(part, url)) ?? (await READ[part](url))[0];
  } catch (e) {
    console.warn(`Spire Nine's baked ${part} could not be loaded; the map does without.`, e);
    unloaded.add(part);
    return null;
  }
}

/** Read in a worker. Null where that does not work: then the game reads it itself. */
function beside<K extends keyof Files>(part: K, url: string): Promise<Files[K] | null> {
  return new Promise((done) => {
    try {
      const w = new Worker(new URL('./unpackWorker.ts', import.meta.url), { type: 'module' });
      const end = (got: Files[K] | null): void => {
        w.terminate();
        done(got);
      };
      w.onmessage = (e: MessageEvent<{ got?: Files[K] }>) => end(e.data.got ?? null);
      w.onerror = w.onmessageerror = () => end(null);
      w.postMessage([part, url]);
    } catch {
      done(null);
    }
  });
}
