import * as THREE from 'three';
import type { Piece } from './batch';
import type { Kit } from './kit';
import { printOf } from './sight';

/** The map's shapes as pieces to draw, in all their levels of detail: solids, leaves and glowing things. */
export function piecesOf(kit: Kit): { solid: Piece[]; leaf: Piece[]; glow: Piece[]; copied: { parts: number; times: number; saved: number } } {
  const origin = new THREE.Matrix4();
  const { blocks, copies } = kit.m.finish();
  const solid: Piece[] = [...blocks.values()].map(({ block, solid: s }) => ({ block, levels: s.levels(undefined, block.near), at: [{ matrix: origin, block }] }));
  const copied = { parts: copies.length, times: 0, saved: 0 };
  for (const c of copies) {
    const levels = c.solid.levels(c.first.clone().invert());
    solid.push({ block: c.at[0].block, levels, at: c.at });
    copied.times += c.at.length;
    copied.saved += ((levels[0]?.index!.count ?? 0) / 3) * (c.at.length - 1);
  }
  const cards = (list: { block: Piece['block']; levels: Piece['levels'] }[]): Piece[] => list.map((b) => ({ ...b, at: [{ matrix: origin, block: b.block }] }));
  // Far leaves are fewer and bigger; a reflection leaves out glowing things smaller than a hand or two.
  return { solid, leaf: cards(kit.leaves.blocks([1, 2, 4, 10])), glow: cards(kit.glow.blocks(undefined, 0.3)), copied };
}

/** The print of what stands in every block that the sight table knows. */
export function printPieces(pieces: Piece[]): string {
  const tris = new Map<string, number>();
  for (const p of pieces) {
    const n = (p.levels[0]?.index!.count ?? 0) / 3;
    for (const a of p.at) if (a.block.near) tris.set(a.block.id, (tris.get(a.block.id) ?? 0) + n);
  }
  return printOf(tris);
}
