import { FRAME_LIST } from '../sim/mech';
import { emptyTally, type PilotTally } from '../sim/tally';
import { PROJECTILES, WEAPONS } from '../sim/weapons';
import type { GameMode } from '../sim/zone';

/**
 * What the game records for its stats page, and the checks the server runs on
 * anything a player's browser sends. Nothing here names a real person: a player
 * is a random id their browser made up, and the callsign they typed.
 */

/** One player's time in one online match (or the whole of an offline one). */
export interface PlayerStint {
  /** The random id the player's browser keeps; empty when it sent none. */
  pid: string;
  name: string;
  team: number;
  /** Match seconds when they joined and when they left (or the match ended). */
  joined: number;
  left: number;
  /** Still there when the match ended. */
  stayed: boolean;
  /** Times the line dropped and they came back. */
  reconnects: number;
  tally: PilotTally;
}

export interface MatchRecord {
  kind: 'match';
  mode: 'online' | 'offline';
  /** How it was played; missing on records from before Hold the zone (a skirmish). */
  game?: GameMode;
  /** When it ended, ISO time. */
  at: string;
  map: string;
  /** Match seconds played. */
  seconds: number;
  score: number[];
  /** Winning team, or -1 when nobody won (an offline match left early). */
  winner: number;
  /** Most players in it at once. */
  humans: number;
  players: PlayerStint[];
  /** The browser session an offline match came from. */
  sid?: string;
}

/** How a visit went, sent by the browser when the tab closes or hides. Sent again with a higher `seq` as the visit goes on. */
export interface SessionReport {
  kind: 'session';
  pid: string;
  sid: string;
  seq: number;
  at: string;
  /** Short build id and the game's protocol version. */
  build: string;
  browser: string;
  os: string;
  gpu: string;
  /** Screen width x height @ pixel ratio. */
  screen: string;
  graphics: string;
  /** Milliseconds from opening the page to the start screen being ready. */
  loadMs: number;
  /** Seconds the page was open, and of those, seconds spent in a match. */
  seconds: number;
  playSeconds: number;
  /** Frames per second while playing, the share of frames slower than 30 fps, and stalls over 100 ms. */
  fps: number;
  slowPct: number;
  hitches: number;
  /** Average and worst ping online, milliseconds; 0 when never online. */
  ping: number;
  pingMax: number;
  /** Times the player got into a server match, and practice matches started. */
  joins: number;
  practices: number;
  /** Times the hangar and the settings were opened, and the feedback form. */
  hangar: number;
  settings: number;
  feedback: number;
  /** The side and mech frame picked in the hangar. */
  side: number;
  frame: string;
  /** Why connections closed, by reason ('full', 'lost', 'unreachable'...). */
  drops: Record<string, number>;
  /** The first few errors, each a single short line. */
  errors: string[];
}

export const FEEDBACK_TOPICS = ['idea', 'problem', 'bug', 'praise', 'other'] as const;
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number];
export const FEEDBACK_LENGTH = 2000;

export interface FeedbackRecord {
  kind: 'feedback';
  at: string;
  pid: string;
  sid: string;
  name: string;
  topic: FeedbackTopic;
  /** How much fun the game is, 1 to 5; 0 when not given. */
  fun: number;
  text: string;
  /** Where the player was: online or offline, the map, the build, the browser. */
  context: string;
}

// ---------------------------------------------------------------- checks on what a browser sends

const str = (v: unknown, max: number): string =>
  (typeof v === 'string' ? v : '')
    // No control characters except line breaks; nothing longer than allowed.
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .slice(0, max);
const num = (v: unknown, min: number, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** A browser's random id: 8 to 32 lowercase letters and digits, else empty. */
export const cleanId = (v: unknown): string => (typeof v === 'string' && /^[a-z0-9]{8,32}$/.test(v) ? v : '');

/** Only the keys this game knows, each through `clean`. */
function keyed<T>(v: unknown, keys: readonly string[], clean: (x: Record<string, unknown>) => T): Record<string, T> {
  const o = obj(v);
  const out: Record<string, T> = {};
  for (const k of keys) if (k in o) out[k] = clean(obj(o[k]));
  return out;
}

const KILLERS = [...Object.keys(WEAPONS), ...Object.keys(PROJECTILES), 'crush', 'ram', 'stomp'];
const FRAME_IDS = FRAME_LIST.map((f) => f.id);
const BIG = 1e6;

export function cleanTally(v: unknown): PilotTally {
  const o = obj(v);
  const t = emptyTally();
  for (const k of ['kills', 'botKills', 'deaths', 'botDeaths', 'falls', 'heads', 'bestStreak', 'damage', 'mechKills'] as const) t[k] = num(o[k], 0, BIG);
  t.weapons = keyed(o.weapons, KILLERS, (w) => ({ shots: num(w.shots, 0, BIG), hits: num(w.hits, 0, BIG), kills: num(w.kills, 0, BIG), heads: num(w.heads, 0, BIG) }));
  t.frames = keyed(o.frames, FRAME_IDS, (f) => ({ calls: num(f.calls, 0, BIG), seconds: num(f.seconds, 0, BIG), kills: num(f.kills, 0, BIG), lost: num(f.lost, 0, BIG) }));
  const killedBy = obj(o.killedBy);
  for (const k of KILLERS) if (k in killedBy) t.killedBy[k] = num(killedBy[k], 0, BIG);
  return t;
}

/** An offline match as the browser reported it: one player, against bots. */
export function cleanOfflineMatch(v: unknown, at: string): MatchRecord {
  const o = obj(v);
  const p = obj(Array.isArray(o.players) ? o.players[0] : null);
  const score = Array.isArray(o.score) ? o.score : [];
  return {
    kind: 'match',
    mode: 'offline',
    game: o.game === 'zone' ? 'zone' : 'skirmish',
    at,
    map: str(o.map, 32),
    seconds: num(o.seconds, 0, 24 * 3600),
    score: [num(score[0], 0, 999), num(score[1], 0, 999)],
    winner: num(o.winner, -1, 1),
    humans: 1,
    sid: cleanId(o.sid),
    players: [
      {
        pid: cleanId(p.pid),
        name: str(p.name, 24),
        team: num(p.team, 0, 1),
        joined: 0,
        left: num(p.left, 0, 24 * 3600),
        stayed: p.stayed === true,
        reconnects: 0,
        tally: cleanTally(p.tally),
      },
    ],
  };
}

export function cleanSession(v: unknown, at: string): SessionReport {
  const o = obj(v);
  const drops = obj(o.drops);
  const cleanDrops: Record<string, number> = {};
  for (const k of ['unreachable', 'lost', 'version', 'full', 'bad']) if (k in drops) cleanDrops[k] = num(drops[k], 0, 9999);
  return {
    kind: 'session',
    pid: cleanId(o.pid),
    sid: cleanId(o.sid),
    seq: num(o.seq, 0, 1e5),
    at,
    build: str(o.build, 40),
    browser: str(o.browser, 40),
    os: str(o.os, 40),
    gpu: str(o.gpu, 120),
    screen: str(o.screen, 40),
    graphics: str(o.graphics, 16),
    loadMs: num(o.loadMs, 0, 600000),
    seconds: num(o.seconds, 0, 7 * 24 * 3600),
    playSeconds: num(o.playSeconds, 0, 7 * 24 * 3600),
    fps: num(o.fps, 0, 1000),
    slowPct: num(o.slowPct, 0, 100),
    hitches: num(o.hitches, 0, 1e6),
    ping: num(o.ping, 0, 10000),
    pingMax: num(o.pingMax, 0, 10000),
    joins: num(o.joins, 0, 9999),
    practices: num(o.practices, 0, 9999),
    hangar: num(o.hangar, 0, 9999),
    settings: num(o.settings, 0, 9999),
    feedback: num(o.feedback, 0, 9999),
    side: num(o.side, 0, 1),
    frame: FRAME_IDS.includes(o.frame as string) ? (o.frame as string) : '',
    drops: cleanDrops,
    errors: (Array.isArray(o.errors) ? o.errors : []).slice(0, 5).map((e) => str(e, 200)),
  };
}

/** Null when there is nothing to keep (no words written). */
export function cleanFeedback(v: unknown, at: string): FeedbackRecord | null {
  const o = obj(v);
  const text = str(o.text, FEEDBACK_LENGTH).trim();
  if (!text) return null;
  return {
    kind: 'feedback',
    at,
    pid: cleanId(o.pid),
    sid: cleanId(o.sid),
    name: str(o.name, 24),
    topic: FEEDBACK_TOPICS.includes(o.topic as FeedbackTopic) ? (o.topic as FeedbackTopic) : 'other',
    fun: num(o.fun, 0, 5) | 0,
    text,
    context: str(o.context, 300),
  };
}
