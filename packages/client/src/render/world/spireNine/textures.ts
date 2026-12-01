/**
 * Every surface of the map comes from these layers of three texture arrays:
 * A = colour + height, B = slope xy, C = roughness, mask. The mask is the share of
 * the surface that takes the paint tint. `bake/paint.ts` paints them ahead.
 */
export const L = {
  panel: 0, concrete: 1, asphalt: 2, paver: 3, plaster: 4, paint: 5, rust: 6, corrugated: 7,
  machine: 8, wood: 9, tile: 10, tread: 11, dirt: 12, roof: 13, fabric: 14, brick: 15, bark: 16, clad: 17,
} as const;
export type Layer = (typeof L)[keyof typeof L];

/** Metres one repeat covers, and metalness where the mask is off / on. */
export const LAYERS: [cell: number, metalBare: number, metalMasked: number][] = [
  [4, 0, 0], [5, 0, 0], [5, 0, 0], [2.4, 0, 0], [5, 0, 0], [3, 0.75, 0.05], [2.5, 0.55, 0.7], [2.4, 0.6, 0.1],
  [4, 0.4, 0.55], [2, 0, 0], [1.6, 0, 0], [1, 0.8, 0.5], [3, 0, 0], [4, 0, 0], [1.2, 0, 0], [1.6, 0, 0], [1, 0, 0], [4, 0.5, 0.35],
];
