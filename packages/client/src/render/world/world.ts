import type * as THREE from 'three';
import type { MapData, MapEnv } from '@dropline/shared';
import type { Look } from '../look';
import type { QualityPreset } from '../quality';

/**
 * A map that draws itself: its own shapes, materials, light, sky and air, instead
 * of `mapMesh.ts`' boxes and `scene.ts`' sky. Only Spire Nine in the new look so far.
 */
export interface World {
  /** Everything it adds to the scene. */
  readonly group: THREE.Object3D;
  /** Light for what the world does not light itself yet: pilots, mechs, effects. */
  readonly env: Partial<MapEnv>;
  /** Brightens the finished picture, on top of the look's own exposure. */
  readonly exposure: number;
  /** Work left to do behind the start screen, 0 to 1. Each `work` call does a little. */
  readonly progress: number;
  work(): void;
  setQuality(q: QualityPreset): void;
  /** Before a frame: what to draw of it from here, and its reflection. */
  prepare(camera: THREE.PerspectiveCamera, width: number, height: number, dt: number, layered: boolean): void;
  /** The fog in front of the solid picture: added light and what gets through. Null to use the scene's own fog. */
  fog(camera: THREE.PerspectiveCamera, depth: THREE.Texture, width: number, height: number): THREE.Texture | null;
  /** The fog and contact shade that see-through things take too (null: no contact shade). */
  seeThrough(shade: THREE.Texture | null, amount: number): void;
}

export type WorldMaker = (renderer: THREE.WebGLRenderer) => World;

/** The world for a map in a look, loaded only when there is one. */
export async function loadWorld(map: MapData, look: Look | null): Promise<WorldMaker | null> {
  if (look?.id !== 'new' || map.name !== 'spire-nine') return null;
  const { loadSpireNine } = await import('./spireNine');
  return loadSpireNine(map);
}
