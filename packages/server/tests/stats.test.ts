import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CollisionWorld, Msg, PROTOCOL_VERSION, emptyTally, type MapData, type MatchRecord } from '@dropline/shared';
import gym from '../../../data/maps/gym.json';
import { Room, type Conn } from '../src/rooms/room';
import { statsRoutes } from '../src/stats/http';
import { renderPage } from '../src/stats/page';
import { StatsStore } from '../src/stats/store';
import { summarize, type Summary } from '../src/stats/summary';

const map = gym as MapData;
let world: CollisionWorld;

beforeAll(async () => {
  world = await CollisionWorld.create(map);
});

const conn = (): Conn => ({ send: () => {}, close: () => {}, buffered: 0 });

/** Step the room until its match is over (bots score on their own), or give up after `seconds`. */
function playOut(room: Room, seconds = 900): void {
  for (let i = 0; i < seconds * 60 && !room.match.over; i++) room.step();
}

describe('the room records online matches', () => {
  it('keeps what each player did, who left early, and nothing of bot-only matches', () => {
    const records: MatchRecord[] = [];
    const room = new Room(world, map, { seed: 7, modes: ['skirmish'], record: (r) => records.push(r) });
    room.match.scoreLimit = 6;
    playOut(room);
    expect(room.match.over).toBe(true);
    expect(records).toHaveLength(0);

    // The next match: one player stays to the end, another leaves after a moment.
    for (let i = 0; i < 61 * 10 && room.match.over; i++) room.step();
    expect(room.match.over).toBe(false);
    room.match.scoreLimit = 6;
    const a = room.connect(conn());
    room.receive(a, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: 'Stayer', pid: 'aaaaaaaa1111' }));
    const b = room.connect(conn());
    room.receive(b, JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, name: 'Quitter', pid: 'not an id!' }));
    for (let i = 0; i < 120; i++) room.step();
    room.receive(b, new Uint8Array([Msg.Leave]).buffer);
    playOut(room);

    expect(records).toHaveLength(1);
    const r = records[0];
    expect(r).toMatchObject({ kind: 'match', mode: 'online', game: 'skirmish', map: 'gym', humans: 2 });
    expect(r.score[r.winner]).toBeGreaterThanOrEqual(6);
    const stayer = r.players.find((p) => p.name === 'Stayer')!;
    const quitter = r.players.find((p) => p.name === 'Quitter')!;
    expect(stayer).toMatchObject({ pid: 'aaaaaaaa1111', stayed: true, left: r.seconds });
    expect(quitter).toMatchObject({ pid: '', stayed: false, left: 2 });
    // Standing still among bots, the player was shot: the numbers come from the match itself.
    const t = stayer.tally;
    expect(t.deaths).toBeGreaterThan(0);
    expect(t.botDeaths).toBe(t.deaths);
    expect(Object.values(t.killedBy).reduce((a, b) => a + b, 0)).toBe(t.deaths);
  });
});

describe('the stats page', () => {
  let dir: string;
  let server: Server;
  let base: string;
  let store: StatsStore;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dropline-stats-'));
    store = new StatsStore(dir, () => {});
    const routes = statsRoutes(store, { key: 'secret', log: () => {} });
    server = createServer((req, res) => {
      if (!routes(req, res)) {
        res.statusCode = 404;
        res.end();
      }
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.close();
    // Let the last records land before their folder goes.
    await store.all();
    await rm(dir, { recursive: true, force: true });
  });

  const post = (path: string, body: unknown): Promise<Response> =>
    fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: typeof body === 'string' ? body : JSON.stringify(body) });

  it('takes feedback, visits and practice matches, and refuses junk', async () => {
    expect((await post('/api/feedback', { text: 'More maps <b>please</b>', topic: 'idea', fun: 4, name: 'Kite', pid: 'abcdefgh1234' })).status).toBe(204);
    expect((await post('/api/feedback', { text: '' })).status).toBe(400);
    expect((await post('/api/feedback', 'not json')).status).toBe(400);
    expect((await post('/api/feedback', { text: 'x'.repeat(20000) })).status).toBe(400);
    expect((await post('/api/session', { pid: 'abcdefgh1234', sid: 'sess00000001', seq: 1, fps: 40, playSeconds: 100, browser: 'Firefox 140', drops: { full: 1 } })).status).toBe(204);
    expect((await post('/api/session', { pid: 'abcdefgh1234', sid: 'sess00000001', seq: 2, fps: 50, playSeconds: 300, browser: 'Firefox 140', drops: { full: 1 } })).status).toBe(204);
    const tally = { ...emptyTally(), kills: 9, botKills: 9, deaths: 3, botDeaths: 3, weapons: { carbine: { shots: 100, hits: 40, kills: 9, heads: 2 } } };
    expect((await post('/api/match', { map: 'gym', game: 'zone', seconds: 300, score: [50, 20], winner: 0, players: [{ pid: 'abcdefgh1234', name: 'Kite', team: 0, left: 300, stayed: true, tally }] })).status).toBe(204);
    expect((await fetch(`${base}/api/feedback`)).status).toBe(405);
    const lines = (await readFile(join(dir, 'feedback.jsonl'), 'utf8')).trim().split('\n');
    expect(lines).toHaveLength(1);
  });

  it('opens only with the key, and adds the numbers up', async () => {
    expect((await fetch(`${base}/stats`)).status).toBe(403);
    expect((await fetch(`${base}/stats?key=wrong`)).status).toBe(403);
    const page = await (await fetch(`${base}/stats?key=secret`)).text();
    expect(page).toContain('More maps &#60;b&#62;please&#60;/b&#62;');
    expect(page).not.toContain('<b>please</b>');

    const s = (await (await fetch(`${base}/stats.json?key=secret`)).json()) as Summary;
    // The visit was reported twice: only the latest report counts.
    expect(s.visits.count).toBe(1);
    expect(s.tech.fps).toBe(50);
    expect(s.tech.drops).toEqual({ full: 1 });
    expect(s.players.total).toBe(1);
    expect(s.offline).toMatchObject({ matches: 1, zone: 1, finished: 1, won: 1 });
    expect(s.weapons[0]).toMatchObject({ id: 'carbine', kills: 9, shots: 100, hits: 40 });
    expect(s.fun).toEqual({ average: 4, count: 1 });
  });

  it('limits how much one address may send in an hour', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 14; i++) codes.push((await post('/api/feedback', { text: `note ${i}` })).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(0);
  });

  it('draws a page even with nothing recorded', () => {
    const html = renderPage(summarize({ matches: [], sessions: [], feedback: [] }), '/stats.json');
    expect(html).toContain('No feedback yet.');
  });
});
