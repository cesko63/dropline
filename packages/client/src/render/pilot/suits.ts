import * as THREE from 'three';
import type { BoneName } from './rig';
import { vanguardCorps } from './vanguard/corps';
import { DETAIL, withDetail, type V3 } from './vanguard/forge';
import type { SuitBuild } from './vanguard/parts';
import { skinLevel, type SkinnedLevel } from './vanguard/skinned';
import { suitMaterial } from './vanguard/surface';
import { vanguardZero } from './vanguard/zero';

export { POD_MUZZLE, TUBE_BACK, TUBE_X } from './vanguard/launcher';
export type { SuitBuild, V3 };

/**
 * The two pilot suits, "Vanguard" (render/pilot/vanguard): the Corps hardsuit
 * and the Z.E.R.O frame, on the shared skeleton. Both keep to the same outline,
 * so neither is smaller or harder to see than the hitbox it stands for.
 *
 * Each suit is built three times from the same code, finer or coarser
 * (vanguard/forge.ts `DETAIL`): close up, in the middle distance, far off. A
 * pilot shows the one its distance from the camera asks for.
 */

/** Metres from the camera at which each detail level takes over. */
export const LOD_AT = [0, 8, 24] as const;
/** The level wounds are cut on, gibs are made of, and the player's own shadow is cast by. */
export const MID = 1;

/** A soft glow round a suit light, so it reads at range. `on` is a bone, or each jet nozzle. */
export interface Halo {
  on: BoneName | 'nozzle';
  at: V3;
  size: number;
}

export interface Suit {
  /**
   * One build per detail level, close up first. Only the middle one keeps its
   * parts bone by bone (for stains and gibs), and the close-up one its launcher
   * (for the first-person view); the rest is drawn as `skinned`.
   */
  levels: SuitBuild[];
  /** Each level as skinned meshes, as it is drawn. */
  skinned: SkinnedLevel[];
  halos: Halo[];
  /** How much the lights breathe (Z.E.R.O optics); 0 holds them steady. */
  pulse: number;
}

const HALOS: Halo[][] = [
  [
    { on: 'head', at: [0.1365, 0.1455, -0.07], size: 0.16 },
    { on: 'chest', at: [0, 0.2, -0.175], size: 0.15 },
    { on: 'chest', at: [0, 0.092, 0.245], size: 0.15 },
    { on: 'nozzle', at: [0, -0.05, 0], size: 0.13 },
  ],
  [
    { on: 'head', at: [0, 0.102, -0.13], size: 0.3 },
    { on: 'chest', at: [0, 0.16, -0.152], size: 0.22 },
    { on: 'nozzle', at: [0, -0.034, 0], size: 0.12 },
  ],
];

const suits: Suit[] = [];
const skins: THREE.MeshStandardMaterial[] = [];

/** The suit a team wears: 0 the Corps, 1 Z.E.R.O. Built on first use and shared by every pilot of the team. */
export function suit(team: number): Suit {
  const t = team === 1 ? 1 : 0;
  return (suits[t] ??= (() => {
    const built = DETAIL.map((d) => withDetail(d, t === 1 ? vanguardZero : vanguardCorps));
    const skinned = built.map(skinLevel);
    // The close-up level also keeps its launcher and lift arm, for the first-person view (viewmodel.ts).
    const levels = built.map((b, i) =>
      i === MID ? b : i === 0 ? { ...b, bones: { pod: b.bones.pod }, nozzle: {}, cell: {} } : { ...b, bones: {}, mount: { ...b.mount, parts: {} }, nozzle: {}, cell: {} },
    );
    return { levels, skinned, halos: HALOS[t], pulse: t === 1 ? 0.22 : 0 };
  })());
}

/** The suit's one material (shared by every pilot of the team): each vertex carries its own surface. */
export function suitSkin(team: number): THREE.MeshStandardMaterial {
  const t = team === 1 ? 1 : 0;
  return (skins[t] ??= newSuitSkin(t));
}

/** A material of its own for the suit's parts, for a view drawn apart from the world (the first-person launcher). */
export function newSuitSkin(team: number): THREE.MeshStandardMaterial {
  const b = suit(team).levels[0];
  const m = suitMaterial({ grime: b.grime, emissive: b.emissive, emissiveIntensity: b.emissiveIntensity });
  // Thin shells (visor rims, cuffs) are seen from inside too.
  m.side = THREE.DoubleSide;
  return m;
}
