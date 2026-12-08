import { beforeAll, describe, expect, it } from 'vitest';
import gym from '../../../data/maps/gym.json';
import { CollisionWorld, MatchTally, TICK_DT, cleanFeedback, cleanOfflineMatch, cleanSession, cleanTally, createMatch, type MapData, type MatchEvent } from '../src';

const map = gym as MapData;
let world: CollisionWorld;

beforeAll(async () => {
  world = await CollisionWorld.create(map);
});

describe('match numbers', () => {
  it('counts shots, hits, kills, streaks and deaths per pilot from the events', () => {
    const m = createMatch(map, world, { seed: 1 });
    const me = m.actors[0];
    const bot = m.actors[4];
    expect(me.brain).toBeNull();
    expect(bot.brain).not.toBeNull();
    const t = new MatchTally(m.actors.length);
    const at = { x: 0, y: 0, z: 0 };
    const trace = (victim: number) => ({ end: at, normal: null, victim, mech: -1, head: false, shield: false });
    const events: MatchEvent[] = [
      { type: 'shot', actor: 0, weapon: 'scattergun', origin: at, traces: [trace(4), trace(4), trace(-1)] },
      { type: 'damage', victim: 4, attacker: 0, amount: 60, head: false, killed: false, pos: at },
      { type: 'kill', victim: 4, attacker: 0, weapon: 'scattergun', head: true },
      { type: 'kill', victim: 5, attacker: 0, weapon: 'carbine', head: false },
      { type: 'kill', victim: 0, attacker: 4, weapon: 'carbine', head: false },
      { type: 'kill', victim: 0, attacker: -1, weapon: 'fall', head: false },
      { type: 'mechCall', actor: 0, frame: 2, pos: at, duration: 2 },
      { type: 'launch', id: 1, actor: 0, kind: 'pike', pos: at, dir: at },
    ];
    t.step(m, events, TICK_DT);
    const mine = t.pilots[0];
    expect(mine.weapons.scattergun).toEqual({ shots: 3, hits: 2, kills: 1, heads: 1 });
    expect(mine.weapons.pike.shots).toBe(1);
    expect(mine).toMatchObject({ kills: 2, botKills: 2, heads: 1, deaths: 2, botDeaths: 1, falls: 1, bestStreak: 2, damage: 60 });
    expect(mine.killedBy).toEqual({ carbine: 1, fall: 1 });
    expect(mine.frames.lynx.calls).toBe(1);
    expect(t.pilots[4].kills).toBe(1);

    // Taking a pilot's numbers starts the seat over.
    expect(t.take(0).kills).toBe(2);
    expect(t.pilots[0].kills).toBe(0);
  });

  it('counts seconds piloted per frame', () => {
    const m = createMatch(map, world, { seed: 2 });
    const t = new MatchTally(m.actors.length);
    m.actors[0].inMech = true;
    m.mechs[0].frame = 1;
    for (let i = 0; i < 60; i++) t.step(m, [], TICK_DT);
    expect(t.pilots[0].frames.bastion.seconds).toBeCloseTo(1, 5);
  });
});

describe('what a browser sends is checked', () => {
  const at = '2026-12-01T10:00:00.000Z';

  it('keeps feedback words, drops empty ones and unknown topics', () => {
    expect(cleanFeedback({ text: '   ' }, at)).toBeNull();
    expect(cleanFeedback('nonsense', at)).toBeNull();
    const f = cleanFeedback({ text: ' More maps\u0000 please ', topic: 'hack', fun: 9, pid: 'NOT-AN-ID', name: 'x'.repeat(99) }, at)!;
    expect(f).toMatchObject({ text: 'More maps please', topic: 'other', fun: 5, pid: '', at });
    expect(f.name.length).toBe(24);
    expect(cleanFeedback({ text: 'x'.repeat(5000) }, at)!.text.length).toBe(2000);
  });

  it('keeps only known weapons and frames, as bounded numbers', () => {
    const t = cleanTally({ kills: 'lots', deaths: -4, weapons: { carbine: { kills: 3, shots: 1e12 }, '<script>': { kills: 1 } }, frames: { lynx: { calls: 2 }, tank: { calls: 9 } } });
    expect(t.kills).toBe(0);
    expect(t.deaths).toBe(0);
    expect(Object.keys(t.weapons)).toEqual(['carbine']);
    expect(t.weapons.carbine).toEqual({ shots: 1e6, hits: 0, kills: 3, heads: 0 });
    expect(Object.keys(t.frames)).toEqual(['lynx']);
  });

  it('turns a practice match and a visit into plain records whatever they held', () => {
    const m = cleanOfflineMatch({ map: 'gym', seconds: 200, score: [50, 12, 99], winner: 0, players: [{ pid: 'abcdef123456', team: 0, stayed: true, tally: {} }] }, at);
    expect(m).toMatchObject({ kind: 'match', mode: 'offline', seconds: 200, score: [50, 12], winner: 0, humans: 1 });
    expect(m.players[0]).toMatchObject({ pid: 'abcdef123456', stayed: true });
    expect(cleanOfflineMatch(null, at).players).toHaveLength(1);

    const s = cleanSession({ pid: 'abcdef123456', fps: 'fast', drops: { full: 2, other: 5 }, errors: Array(9).fill('boom'), frame: 'halberd' }, at);
    expect(s).toMatchObject({ kind: 'session', pid: 'abcdef123456', fps: 0, drops: { full: 2 }, frame: 'halberd' });
    expect(s.errors).toHaveLength(5);
  });
});
