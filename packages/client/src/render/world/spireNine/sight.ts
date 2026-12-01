import type { Block } from './blocks';

/**
 * Which blocks of the map can be seen from where: a small table made offline
 * (`pnpm sight:spire-nine`) by looking around from many places in every cell.
 * Anywhere it knows nothing about, everything is drawn.
 */

/** Cells of the table: this wide and long, over the arena and its walls. */
export const CELL = 10;
export const X0 = -70, Z0 = -90, NX = 14, NZ = 18;
/** Floors of the cells, metres; the last is the top of the uppermost. */
export const FLOORS = [0, 4, 9, 15, 24];

export interface SightTable {
  /** What the map looked like when it was made (`printOf`). */
  print: string;
  /** The blocks it knows, in the order of their bits. */
  blocks: string[];
  /** For each cell, floor by floor: the blocks to be seen from it as hex digits, '' when all of them. */
  cells: string[];
}

/** The cell a place is in, or -1. */
export function cellOf(x: number, y: number, z: number): number {
  const i = Math.floor((x - X0) / CELL), k = Math.floor((z - Z0) / CELL);
  if (i < 0 || k < 0 || i >= NX || k >= NZ || y < FLOORS[0] || y >= FLOORS[FLOORS.length - 1]) return -1;
  let f = 0;
  while (y >= FLOORS[f + 1]) f++;
  return (f * NZ + k) * NX + i;
}

/** A short print of the shapes in every block, to tell when the table is out of date. */
export function printOf(blocks: Iterable<[id: string, tris: number]>): string {
  let a = 7, b = 11;
  for (const [id, tris] of [...blocks].sort((p, q) => (p[0] < q[0] ? -1 : 1))) {
    for (const ch of `${id}:${Math.round(tris)};`) {
      a = (Math.imul(a, 31) + ch.charCodeAt(0)) | 0;
      b = Math.imul(b ^ ch.charCodeAt(0), 0x85ebca6b);
      b ^= b >>> 13;
    }
  }
  return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
}

export class Sight {
  private readonly cells: (Set<string> | null)[] = [];
  /** False when the table was made for other shapes than these: then everything is drawn. */
  readonly fresh: boolean;

  /** `print` is that of the map as built. */
  constructor(table: SightTable, print: string) {
    this.fresh = table.print === print;
    // Only what it knows is ever hidden: the others are always drawn.
    if (this.fresh) this.cells = table.cells.map((hex) => (hex === '' ? null : new Set(table.blocks.filter((_, i) => !(parseInt(hex[i >> 2], 16) & (1 << (i & 3)))))));
    else console.warn('The sight table is out of date (pnpm sight:spire-nine): drawing everything');
  }

  /** What cannot be seen from here, or null when it does not know. */
  unseen(x: number, y: number, z: number): ReadonlySet<string> | null {
    return this.cells[cellOf(x, y, z)] ?? null;
  }
  /** Same, as what `Batch.pick` asks. */
  hider(x: number, y: number, z: number): (b: Block) => boolean {
    const s = this.unseen(x, y, z);
    return s ? (b) => s.has(b.id) : () => false;
  }
}
