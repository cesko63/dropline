/**
 * One swap of the arm weapon's coolant cell, as both views play it: the arm in
 * first person (./arm.ts) and the pilot seen from outside (../avatar.ts). Times
 * are shares of the reload, 0..1.
 *
 * The gun arm turns its port toward the pilot. The free hand takes hold of the
 * spent cell, pulls it as the clamps let go and throws it clear, hot and
 * steaming; the housing vents while the hand fetches a fresh cell from the
 * belt; the hand slides the fresh cell into the port, the clamps close on it,
 * and the hand goes back to the gun.
 */
export const RELOAD = {
  /** The hand closes on the spent cell. */
  grab: 0.1,
  /** The clamps let go: the hand pulls the cell out, and the housing starts to vent. */
  out: 0.14,
  /** The spent cell leaves the hand. */
  toss: 0.26,
  /** The hand has a fresh cell from the belt. */
  belt: 0.44,
  /** The fresh cell at the back of the port: it slides in from here. */
  port: 0.6,
  /** Seated: the clamps close. */
  seated: 0.85,
  /** The hand lets go and goes back to the gun. */
  release: 0.88,
} as const;

/** How far through `a`..`b` the reload is, 0..1, eased in and out. */
export function between(r: number, a: number, b: number): number {
  const t = r <= a ? 0 : r >= b ? 1 : (r - a) / (b - a);
  return t * t * (3 - 2 * t);
}

/** Where the cell is at `r`: in its port, in the free hand, or in neither (thrown, or the fresh one not yet fetched). */
export function cellPlace(r: number): 'port' | 'hand' | 'loose' {
  if (r < RELOAD.out || r >= RELOAD.release) return 'port';
  if (r < RELOAD.toss || r >= RELOAD.belt) return 'hand';
  return 'loose';
}
