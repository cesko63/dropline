import { beforeAll, describe, expect, it } from 'vitest';
import {
  COMBAT,
  CollisionWorld,
  MAPS,
  TICK_DT,
  ZONE_CONTESTED,
  ZONE_EMPTY,
  createMatch,
  findPath,
  inZone,
  killActor,
  modeFits,
  nodeX,
  nodeZ,
  stepMatch,
  type Actor,
  type MapData,
  type MatchEvent,
  type MatchState,
} from '../src';

const gym = MAPS.gym;
let world: CollisionWorld;

beforeAll(async () => {
  world = await CollisionWorld.create(gym);
});

/** A zone match on the gym with one pilot a side, both standing still (no bots thinking). */
function zoneDuel(): { m: MatchState; corps: Actor; zero: Actor } {
  const m = createMatch(gym, world, { seed: 1, teamSize: 1, humans: 0, mode: 'zone' });
  const [corps, zero] = m.actors;
  corps.brain = zero.brain = null;
  return { m, corps, zero };
}

function put(m: MatchState, a: Actor, inside: boolean, side = 0): void {
  const z = m.zone!.zones[m.zone!.index];
  a.p.pos.x = z.pos[0] + (inside ? side : z.radius + 20);
  a.p.pos.y = z.pos[1] + 0.02;
  a.p.pos.z = z.pos[2];
  a.p.vel.x = a.p.vel.y = a.p.vel.z = 0;
}

function run(m: MatchState, seconds: number, events: MatchEvent[] = []): MatchEvent[] {
  for (let i = 0; i < Math.round(seconds / TICK_DT); i++) {
    stepMatch(m, world, [], TICK_DT);
    events.push(...m.events);
  }
  return events;
}

describe('Hold the zone: rules', () => {
  it('scores a point a second for a team alone in the zone, and none while both are in it', () => {
    const { m, corps, zero } = zoneDuel();
    expect(m.scoreLimit).toBe(COMBAT.zone.scoreLimit);
    put(m, corps, true, -2);
    put(m, zero, false);
    const events = run(m, 10.05);
    expect(m.zone!.holder).toBe(0);
    expect(m.score).toEqual([10, 0]);
    expect(events).toContainEqual({ type: 'zoneHolder', holder: 0 });

    put(m, zero, true, 2);
    run(m, 5, events);
    expect(m.zone!.holder).toBe(ZONE_CONTESTED);
    expect(m.score).toEqual([10, 0]);

    put(m, corps, false);
    run(m, 3.05, events);
    expect(m.zone!.holder).toBe(1);
    expect(m.score).toEqual([10, 3]);

    put(m, zero, false);
    run(m, 1, events);
    expect(m.zone!.holder).toBe(ZONE_EMPTY);
  });

  it('scores nothing for kills', () => {
    const { m, corps, zero } = zoneDuel();
    put(m, corps, false);
    put(m, zero, false);
    killActor(m, zero, corps, 'carbine', false);
    expect(corps.kills).toBe(1);
    expect(m.score).toEqual([0, 0]);
  });

  it('moves on to the next zone when its time is up, and round again after the last', () => {
    const { m, corps, zero } = zoneDuel();
    put(m, corps, false);
    put(m, zero, false);
    const zones = m.zone!.zones.length;
    const moves = run(m, COMBAT.zone.moveTime * zones + 0.05).filter((e) => e.type === 'zoneMoved');
    expect(moves.map((e) => (e as { index: number }).index)).toEqual([...Array(zones).keys()].map((i) => (i + 1) % zones));
    expect(m.zone!.index).toBe(0);
  });

  it('ends the match when a team reaches the limit', () => {
    const m = createMatch(gym, world, { seed: 1, teamSize: 1, humans: 0, mode: 'zone', scoreLimit: 3 });
    const [corps, zero] = m.actors;
    corps.brain = zero.brain = null;
    put(m, corps, true);
    put(m, zero, false);
    const events = run(m, 4);
    expect(m.over).toBe(true);
    expect(m.winner).toBe(0);
    expect(m.score[0]).toBe(3);
    expect(events.filter((e) => e.type === 'matchEnd')).toHaveLength(1);
  });

  it('counts only the zone in play, from 1 m under its floor to its height over it', () => {
    const z = { title: '', pos: [0, 4, 0], radius: 5, height: 4 };
    expect(inZone(z, { x: 4.9, y: 4, z: 0 })).toBe(true);
    expect(inZone(z, { x: 5.1, y: 4, z: 0 })).toBe(false);
    expect(inZone(z, { x: 0, y: 3.1, z: 0 })).toBe(true);
    expect(inZone(z, { x: 0, y: 2.9, z: 0 })).toBe(false);
    expect(inZone(z, { x: 0, y: 8, z: 0 })).toBe(true);
    expect(inZone(z, { x: 0, y: 8.1, z: 0 })).toBe(false);
  });
});

describe.each(Object.keys(MAPS))('Hold the zone on map %s', (id) => {
  const map: MapData = MAPS[id];
  let w: CollisionWorld;
  beforeAll(async () => {
    w = await CollisionWorld.create(map);
  });

  it('has zones bots can stand in and walk to from both teams\' spawns', () => {
    expect(modeFits(map, 'zone')).toBe(true);
    const m = createMatch(map, w, { seed: 1, humans: 0, mode: 'zone' });
    const z = m.zone!;
    expect(z.zones.length).toBeGreaterThanOrEqual(3);
    const path: number[] = [];
    z.zones.forEach((zone, i) => {
      // Room for a team to spread out in it.
      expect(z.nodes[i].length, zone.title).toBeGreaterThan(30);
      const k = z.nodes[i][0];
      for (const team of [0, 1]) {
        const s = map.spawns.find((sp) => (sp.team ?? 0) === team)!;
        expect(findPath(m.nav, s.pos[0], s.pos[1], s.pos[2], nodeX(m.nav, k), m.nav.nodeY[k], nodeZ(m.nav, k), path), `${zone.title} from team ${team}`).toBe(true);
      }
    });
    // The first zone takes mechs too.
    expect(z.mechNodes[0].length).toBeGreaterThan(0);
  });
});

describe('Hold the zone on Spire Nine', () => {
  const map = MAPS['spire-nine'];
  let w: CollisionWorld;
  beforeAll(async () => {
    w = await CollisionWorld.create(map);
  });

  it('puts every zone on the line between the halves, as near to one team as to the other', () => {
    for (const z of map.zones!) expect(z.pos[2], z.title).toBe(0);
  });

  it('sends bots into every zone, and both teams score from it', () => {
    const totals = [0, 0];
    let inside = 0, samples = 0, empty = 0;
    for (const seed of [21, 22, 23, 24]) {
      const m = createMatch(map, w, { seed, humans: 0, mode: 'zone', scoreLimit: 9999 });
      const visited = new Set<number>();
      for (let i = 0; i < 3600 * 3; i++) {
        stepMatch(m, w, [], TICK_DT);
        if (i % 60) continue;
        const z = m.zone!;
        if (z.holder === ZONE_EMPTY) empty++;
        for (const a of m.actors) {
          samples++;
          if (!a.alive || !inZone(z.zones[z.index], a.p.pos)) continue;
          inside++;
          visited.add(z.index);
        }
      }
      expect(visited.size, `seed ${seed}`).toBe(m.zone!.zones.length);
      totals[0] += m.score[0];
      totals[1] += m.score[1];
    }
    const minutes = (4 * 3 * 60) / 60;
    console.log(`[zone] Spire Nine, 4 x 3 min of bots: score ${totals.join(':')}, pilots in the zone ${((inside / samples) * 100).toFixed(0)}% of the time, zone empty ${((empty / (minutes * 60)) * 100).toFixed(0)}%`);
    // Someone holds the zone for a good part of the match, and over the seeds both sides do.
    // A single match often runs away for one side, so four of them are far from even
    // (16 matches: 58% of the points to the Corps, 10 wins to 6, within chance).
    expect(totals[0] + totals[1]).toBeGreaterThan(minutes * 60 * 0.3);
    expect(Math.min(...totals)).toBeGreaterThan((totals[0] + totals[1]) * 0.15);
    expect(inside / samples).toBeGreaterThan(0.1);
  }, 120_000);
});
