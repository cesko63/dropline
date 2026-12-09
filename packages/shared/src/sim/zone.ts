import { nodeX, nodeZ, type NavGrid } from '../ai/nav';
import type { MapData, MapZone } from '../map/types';
import type { Vec3 } from '../math/vec3';
import { COMBAT, type MatchState } from './combat';
import { addScore } from './rules';

/**
 * Hold the zone: one zone is in play at a time. A team with pilots in it and
 * none of the other team's earns a point for every `pointTime` seconds it
 * holds it; with both teams in it, nobody scores. Every `moveTime` seconds the
 * zone moves on to the map's next one. Kills score nothing in this mode.
 */

/** The ways to play a match. */
export type GameMode = 'skirmish' | 'zone';
export const GAME_MODES: readonly GameMode[] = ['skirmish', 'zone'];

export const MODE_NAMES: Record<GameMode, string> = { skirmish: 'Team skirmish', zone: 'Hold the zone' };

/** Nobody is in the zone, or both teams are: the values `ZoneState.holder` takes besides a team. */
export const ZONE_EMPTY = -1;
export const ZONE_CONTESTED = 2;

export interface ZoneState {
  zones: MapZone[];
  /** Index into `zones` of the one in play. */
  index: number;
  /** Seconds until it moves on. */
  timeLeft: number;
  /** A team (0, 1) alone in it, `ZONE_EMPTY` or `ZONE_CONTESTED`. */
  holder: number;
  /** Seconds held by `holder` toward the next point. */
  held: number;
  /**
   * For bots: the grid nodes inside each zone, on foot and for a mech. A mech
   * that cannot get into a zone (one indoors) goes as near to it as it can.
   */
  nodes: Int32Array[];
  mechNodes: Int32Array[];
}

/** Whether a game mode can be played on this map. */
export const modeFits = (map: MapData, mode: GameMode): boolean => mode !== 'zone' || (map.zones?.length ?? 0) > 0;

/** True when a pilot standing at `pos` is inside `z`. */
export function inZone(z: MapZone, pos: Vec3): boolean {
  const dy = pos.y - z.pos[1];
  return dy >= -1 && dy <= z.height && Math.hypot(pos.x - z.pos[0], pos.z - z.pos[2]) <= z.radius;
}

function nodesIn(nav: NavGrid, z: MapZone, reach = 0): Int32Array {
  const wider = { ...z, radius: z.radius + reach, height: z.height + reach };
  return nav.open.filter((k) => inZone(wider, { x: nodeX(nav, k), y: nav.nodeY[k], z: nodeZ(nav, k) }));
}

/** The nodes of the zone, or failing that the nearest ring of them around it. */
function nodesNear(nav: NavGrid, z: MapZone): Int32Array {
  for (let reach = 0; reach <= 30; reach += 5) {
    const nodes = nodesIn(nav, z, reach);
    if (nodes.length > 0) return nodes;
  }
  return new Int32Array(0);
}

export function createZone(map: MapData, nav: NavGrid, navMech: NavGrid): ZoneState {
  const zones = map.zones ?? [];
  if (zones.length === 0) throw new Error(`map "${map.name}" has no zones to hold`);
  return {
    zones,
    index: 0,
    timeLeft: COMBAT.zone.moveTime,
    holder: ZONE_EMPTY,
    held: 0,
    nodes: zones.map((z) => nodesIn(nav, z)),
    mechNodes: zones.map((z) => nodesNear(navMech, z)),
  };
}

/** One tick of the zone: move it on when its time is up, see who holds it, score. */
export function stepZone(m: MatchState, z: ZoneState, dt: number): void {
  z.timeLeft -= dt;
  if (z.timeLeft <= 0) {
    z.index = (z.index + 1) % z.zones.length;
    z.timeLeft += COMBAT.zone.moveTime;
    z.held = 0;
    m.events.push({ type: 'zoneMoved', index: z.index });
  }
  const area = z.zones[z.index];
  // Bit 0 for a Corps pilot in it, bit 1 for a Z.E.R.O one. A pilot in a mech counts.
  let teams = 0;
  for (const a of m.actors) if (a.alive && inZone(area, a.p.pos)) teams |= 1 << a.team;
  const holder = teams === 0 ? ZONE_EMPTY : teams === 3 ? ZONE_CONTESTED : teams - 1;
  if (holder !== z.holder) {
    z.holder = holder;
    z.held = 0;
    m.events.push({ type: 'zoneHolder', holder });
  }
  if (holder !== 0 && holder !== 1) return;
  z.held += dt;
  if (z.held < COMBAT.zone.pointTime) return;
  z.held -= COMBAT.zone.pointTime;
  addScore(m, holder, 1);
}
