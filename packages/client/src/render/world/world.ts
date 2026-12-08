import * as THREE from 'three';
import type { MapData, MapEnv } from '@dropline/shared';
import type { Look } from '../look';
import type { QualityPreset } from '../quality';

/**
 * A map that draws itself: its own shapes, materials, light, sky and air, instead
 * of `mapMesh.ts`' boxes and `scene.ts`' sky. Only Spire Nine, which is always drawn so.
 */
export interface World {
  /** Everything it adds to the scene. */
  readonly group: THREE.Object3D;
  /** Where its sun stands, for the shadow of what moves. */
  readonly env: Partial<MapEnv>;
  /** Brightens the finished picture, on top of the look's own exposure. */
  readonly exposure: number;
  setQuality(q: QualityPreset): void;
  /** What was made ahead but could not be downloaded (light, surfaces, signs): the map does without, plainer. */
  readonly missing: ReadonlySet<string>;
  /** Reduce motion: flickering signs hold steady and screens move slowly. */
  calm(on: boolean): void;
  /** Put one of the game's own materials (pilots, mechs, the arm, effects) in the world's light, before it is first drawn. `near` is the first-person scene. */
  adopt(m: THREE.Material, near: boolean): void;
  /** The surface drawn at or near a point of a solid one, and which way it faces; null where nothing is drawn. */
  touch(pos: THREE.Vector3Like, normal: THREE.Vector3Like): { pos: THREE.Vector3; normal: THREE.Vector3 } | null;
  /** Before `prepare`: what casts light and shadow and moves. The lamps of the scene, those of the first-person one, and the sun with the shadow of what moves (null: no shadows). */
  moving(camera: THREE.Camera, lamps: readonly THREE.PointLight[], near: readonly THREE.PointLight[], sun: THREE.DirectionalLight | null): void;
  /** Behind the start screen: draw once what is otherwise first drawn mid-match (the reflection), so its first time is not a stall. */
  warm?(camera: THREE.PerspectiveCamera, width: number, height: number): void;
  /** Before a frame: what to draw of it from here, and its reflection. */
  prepare(camera: THREE.PerspectiveCamera, width: number, height: number, dt: number, layered: boolean): void;
  /** The fog in front of the solid picture: added light and what gets through. Null to use the scene's own fog. */
  fog(camera: THREE.PerspectiveCamera, depth: THREE.Texture, width: number, height: number): THREE.Texture | null;
  /** The fog and contact shade that see-through things take too (null: no contact shade). */
  seeThrough(shade: THREE.Texture | null, amount: number): void;
}

/**
 * Pilots, mechs and what they carry take this power of a world's fog (of what gets
 * through it, with its glow in step): the map dims, not the enemy.
 */
export const MOVER_AIR = 0.3;

/** What takes `MOVER_AIR`: the game's own solid things (the map's have shaders of their own), but not marks on the map or the first-person arm. */
export function moves(m: THREE.Material, near: boolean): boolean {
  return !near && !m.transparent && !(m instanceof THREE.ShaderMaterial) && m.userData.mark !== true;
}

/** The world for a map in a look, loaded only when there is one. */
export async function loadWorld(renderer: THREE.WebGLRenderer, map: MapData, look: Look | null, quality: QualityPreset): Promise<World | null> {
  if (look?.id !== 'new' || map.name !== 'spire-nine') return null;
  const { loadSpireNine } = await import('./spireNine');
  return loadSpireNine(renderer, map, quality);
}
