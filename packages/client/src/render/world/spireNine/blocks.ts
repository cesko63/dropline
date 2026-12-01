/**
 * The map cut into blocks: each is drawn in the level of detail its distance
 * asks for, or left out when nothing of it can be seen (`sight.ts`).
 */

/** Levels of detail: 0 full, 1 no rounded edges, 2 no small things, 3 for reflections. */
export const LEVELS = 4;
export const MIRROR_LEVEL = 3;

/** Metres from the eye to the block at which level 1 and level 2 begin, at the preview's 62° view. */
export const LEVEL_AT = [24, 58];
/** A level changes back only this much nearer, so an eye on the line does not make it flicker. */
export const LEVEL_SLACK = 1.5;

const SIZE = 20;
/** Corner of the block grid: 7 by 9 blocks over the arena and its walls. */
const X0 = -70, Z0 = -90, NX = 7, NZ = 9;
/** Roofs and upper floors are blocks of their own: they are seen from further than what stands at their feet. */
const ROOF = 10;
/** Beyond the grid blocks are this big. */
const FAR = 90;

export interface Block {
  id: string;
  /** Part of the arena, so in the sight table; the rest is always drawn. */
  near: boolean;
}

/** The block a thing with its middle here belongs to. */
export function blockOf(x: number, y: number, z: number): Block {
  const i = Math.floor((x - X0) / SIZE), k = Math.floor((z - Z0) / SIZE);
  if (i >= 0 && k >= 0 && i < NX && k < NZ) return { id: `${i}.${k}${y >= ROOF ? 'r' : ''}`, near: true };
  return { id: `f${Math.floor(x / FAR)}.${Math.floor(z / FAR)}`, near: false };
}
