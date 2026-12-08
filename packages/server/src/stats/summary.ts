import { FRAME_LIST, emptyTally, type FeedbackRecord, type PilotTally, type SessionReport } from '@dropline/shared';
import type { AllRecords } from './store';

/**
 * The numbers on the stats page, added up from every saved record. Plain data,
 * so the page and the tests read the same thing.
 */

export interface WeaponRow {
  id: string;
  shots: number;
  hits: number;
  kills: number;
  heads: number;
  /** Players killed by it. */
  deaths: number;
}

export interface FrameRow {
  id: string;
  calls: number;
  minutes: number;
  kills: number;
  lost: number;
}

export interface PilotRow {
  pid: string;
  name: string;
  matches: number;
  minutes: number;
  kills: number;
  deaths: number;
  lastSeen: string;
}

export interface DayRow {
  day: string;
  players: number;
  visits: number;
  online: number;
  offline: number;
  feedback: number;
}

export interface Summary {
  players: { total: number; week: number; returning: number; newThisWeek: number };
  visits: { count: number; minutes: number; playMinutes: number; played: number };
  days: DayRow[];
  /** `zone`: matches played as Hold the zone. */
  online: { matches: number; zone: number; minutes: number; humans: number; corpsWins: number; margin: number; stints: number; quit: number; stintMinutes: number; reconnects: number };
  offline: { matches: number; zone: number; finished: number; won: number; minutes: number };
  fight: { kills: number; deaths: number; botKills: number; botDeaths: number; falls: number; heads: number; bestStreak: number };
  weapons: WeaponRow[];
  frames: FrameRow[];
  menus: { hangar: number; settings: number; feedback: number; corps: number; frames: Record<string, number> };
  tech: {
    fps: number;
    fpsBands: [number, number, number];
    slowPct: number;
    loadSeconds: number;
    ping: number;
    pingMax: number;
    graphics: Record<string, number>;
    browsers: Record<string, number>;
    os: Record<string, number>;
    gpus: Record<string, number>;
    drops: Record<string, number>;
    errors: { at: string; text: string }[];
  };
  pilots: PilotRow[];
  feedback: FeedbackRecord[];
  fun: { average: number; count: number };
}

const DAY = 24 * 3600 * 1000;
const avg = (sum: number, n: number): number => (n ? sum / n : 0);
const bump = (o: Record<string, number>, k: string, by = 1): void => {
  if (k) o[k] = (o[k] ?? 0) + by;
};
const median = (v: number[]): number => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function addTally(into: PilotTally, t: PilotTally): void {
  for (const k of ['kills', 'botKills', 'deaths', 'botDeaths', 'falls', 'heads', 'damage', 'mechKills'] as const) into[k] += t[k];
  into.bestStreak = Math.max(into.bestStreak, t.bestStreak);
  for (const [id, w] of Object.entries(t.weapons)) {
    const to = (into.weapons[id] ??= { shots: 0, hits: 0, kills: 0, heads: 0 });
    to.shots += w.shots;
    to.hits += w.hits;
    to.kills += w.kills;
    to.heads += w.heads;
  }
  for (const [id, f] of Object.entries(t.frames)) {
    const to = (into.frames[id] ??= { calls: 0, seconds: 0, kills: 0, lost: 0 });
    to.calls += f.calls;
    to.seconds += f.seconds;
    to.kills += f.kills;
    to.lost += f.lost;
  }
  for (const [id, n] of Object.entries(t.killedBy)) into.killedBy[id] = (into.killedBy[id] ?? 0) + n;
}

/** Each visit sends its report again as it goes on: keep the latest of each. */
function latestSessions(all: SessionReport[]): SessionReport[] {
  const by = new Map<string, SessionReport>();
  for (const s of all) {
    const key = s.sid || `${s.pid}:${s.at}`;
    const had = by.get(key);
    if (!had || s.seq >= had.seq) by.set(key, s);
  }
  return [...by.values()];
}

export function summarize(all: AllRecords, now = Date.now()): Summary {
  const sessions = latestSessions(all.sessions);
  const online = all.matches.filter((m) => m.mode === 'online');
  const offline = all.matches.filter((m) => m.mode === 'offline');

  // ---- who plays, and when
  const daysOf = new Map<string, Set<string>>();
  const firstSeen = new Map<string, number>();
  const lastSeen = new Map<string, number>();
  const seen = (pid: string, at: string): void => {
    if (!pid) return;
    const t = Date.parse(at);
    if (!daysOf.has(pid)) daysOf.set(pid, new Set());
    daysOf.get(pid)!.add(at.slice(0, 10));
    firstSeen.set(pid, Math.min(firstSeen.get(pid) ?? t, t));
    lastSeen.set(pid, Math.max(lastSeen.get(pid) ?? t, t));
  };
  for (const s of sessions) seen(s.pid, s.at);
  for (const m of all.matches) for (const p of m.players) seen(p.pid, m.at);
  for (const f of all.feedback) seen(f.pid, f.at);

  const days: DayRow[] = [];
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now - i * DAY).toISOString().slice(0, 10);
    const on = (at: string): boolean => at.slice(0, 10) === day;
    days.push({
      day,
      players: [...daysOf.values()].filter((d) => d.has(day)).length,
      visits: sessions.filter((s) => on(s.at)).length,
      online: online.filter((m) => on(m.at)).length,
      offline: offline.filter((m) => on(m.at)).length,
      feedback: all.feedback.filter((f) => on(f.at)).length,
    });
  }

  // ---- matches
  const stints = online.flatMap((m) => m.players);
  const finishedOffline = offline.filter((m) => m.winner >= 0);

  // ---- the fight, players only (bots are not recorded)
  const total = emptyTally();
  for (const m of all.matches) for (const p of m.players) addTally(total, p.tally);
  const weaponIds = new Set([...Object.keys(total.weapons), ...Object.keys(total.killedBy)]);
  const weapons = [...weaponIds]
    .map((id) => ({ id, ...(total.weapons[id] ?? { shots: 0, hits: 0, kills: 0, heads: 0 }), deaths: total.killedBy[id] ?? 0 }))
    .sort((a, b) => b.kills - a.kills || b.deaths - a.deaths);
  const frames = FRAME_LIST.map((f) => {
    const t = total.frames[f.id] ?? { calls: 0, seconds: 0, kills: 0, lost: 0 };
    return { id: f.id, calls: t.calls, minutes: t.seconds / 60, kills: t.kills, lost: t.lost };
  });

  // ---- regular players
  const pilots = new Map<string, PilotRow>();
  for (const m of all.matches) {
    for (const p of m.players) {
      const key = p.pid || `name:${p.name}`;
      const row = pilots.get(key) ?? { pid: p.pid, name: p.name, matches: 0, minutes: 0, kills: 0, deaths: 0, lastSeen: m.at };
      row.matches++;
      row.minutes += (p.left - p.joined) / 60;
      row.kills += p.tally.kills;
      row.deaths += p.tally.deaths;
      if (m.at >= row.lastSeen) {
        row.lastSeen = m.at;
        row.name = p.name;
      }
      pilots.set(key, row);
    }
  }

  // ---- machines and menus
  const tech = {
    fps: 0,
    fpsBands: [0, 0, 0] as [number, number, number],
    slowPct: 0,
    loadSeconds: median(sessions.filter((s) => s.loadMs > 0).map((s) => s.loadMs)) / 1000,
    ping: 0,
    pingMax: 0,
    graphics: {} as Record<string, number>,
    browsers: {} as Record<string, number>,
    os: {} as Record<string, number>,
    gpus: {} as Record<string, number>,
    drops: {} as Record<string, number>,
    errors: [] as { at: string; text: string }[],
  };
  const played = sessions.filter((s) => s.fps > 0);
  tech.fps = avg(played.reduce((n, s) => n + s.fps, 0), played.length);
  tech.slowPct = avg(played.reduce((n, s) => n + s.slowPct, 0), played.length);
  for (const s of played) tech.fpsBands[s.fps < 30 ? 0 : s.fps < 55 ? 1 : 2]++;
  const pinged = sessions.filter((s) => s.ping > 0);
  tech.ping = avg(pinged.reduce((n, s) => n + s.ping, 0), pinged.length);
  tech.pingMax = pinged.reduce((n, s) => Math.max(n, s.pingMax), 0);
  const menus = { hangar: 0, settings: 0, feedback: 0, corps: 0, frames: {} as Record<string, number> };
  for (const s of sessions) {
    bump(tech.graphics, s.graphics);
    bump(tech.browsers, s.browser);
    bump(tech.os, s.os);
    bump(tech.gpus, s.gpu);
    for (const [k, n] of Object.entries(s.drops)) bump(tech.drops, k, n);
    for (const e of s.errors) tech.errors.push({ at: s.at, text: e });
    if (s.hangar) menus.hangar++;
    if (s.settings) menus.settings++;
    if (s.feedback) menus.feedback++;
    if (s.side === 0) menus.corps++;
    bump(menus.frames, s.frame);
  }
  tech.errors = tech.errors.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);

  const rated = all.feedback.filter((f) => f.fun > 0);
  const week = now - 7 * DAY;
  return {
    players: {
      total: daysOf.size,
      week: [...lastSeen.values()].filter((t) => t >= week).length,
      returning: [...daysOf.values()].filter((d) => d.size >= 2).length,
      newThisWeek: [...firstSeen.values()].filter((t) => t >= week).length,
    },
    visits: {
      count: sessions.length,
      minutes: avg(sessions.reduce((n, s) => n + s.seconds, 0), sessions.length) / 60,
      playMinutes: avg(sessions.reduce((n, s) => n + s.playSeconds, 0), sessions.length) / 60,
      played: sessions.filter((s) => s.playSeconds >= 30).length,
    },
    days,
    online: {
      matches: online.length,
      zone: online.filter((m) => m.game === 'zone').length,
      minutes: avg(online.reduce((n, m) => n + m.seconds, 0), online.length) / 60,
      humans: avg(online.reduce((n, m) => n + m.humans, 0), online.length),
      corpsWins: online.filter((m) => m.winner === 0).length,
      margin: avg(online.reduce((n, m) => n + Math.abs(m.score[0] - m.score[1]), 0), online.length),
      stints: stints.length,
      quit: stints.filter((p) => !p.stayed).length,
      stintMinutes: avg(stints.reduce((n, p) => n + (p.left - p.joined), 0), stints.length) / 60,
      reconnects: stints.reduce((n, p) => n + p.reconnects, 0),
    },
    offline: {
      matches: offline.length,
      zone: offline.filter((m) => m.game === 'zone').length,
      finished: finishedOffline.length,
      won: finishedOffline.filter((m) => m.winner === m.players[0]?.team).length,
      minutes: avg(offline.reduce((n, m) => n + m.seconds, 0), offline.length) / 60,
    },
    fight: {
      kills: total.kills,
      deaths: total.deaths,
      botKills: total.botKills,
      botDeaths: total.botDeaths,
      falls: total.falls,
      heads: total.heads,
      bestStreak: total.bestStreak,
    },
    weapons,
    frames,
    menus,
    tech,
    pilots: [...pilots.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 25),
    feedback: [...all.feedback].sort((a, b) => b.at.localeCompare(a.at)),
    fun: { average: avg(rated.reduce((n, f) => n + f.fun, 0), rated.length), count: rated.length },
  };
}
