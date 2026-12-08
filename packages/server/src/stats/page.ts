import { FRAMES, PROJECTILES, WEAPONS } from '@dropline/shared';
import type { Summary } from './summary';

/**
 * The stats page: the summary as plain tables, readable on a phone, with a
 * line under each table saying what to look for.
 */

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n0 = (v: number): string => Math.round(v).toLocaleString('en');
const n1 = (v: number): string => v.toFixed(1);
const pct = (part: number, whole: number): string => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
const ratio = (a: number, b: number): string => (b ? (a / b).toFixed(2) : a ? '∞' : '–');
const date = (iso: string): string => iso.slice(0, 16).replace('T', ' ');

const BODY: Record<string, string> = { crush: 'Mech landing on them', ram: 'Mech dash', stomp: 'Mech stomp' };
const weaponName = (id: string): string => WEAPONS[id]?.name ?? (PROJECTILES[id] ? `${PROJECTILES[id].name} (rocket)` : (BODY[id] ?? id));

function table(head: string[], rows: (string | number)[][], note = ''): string {
  if (!rows.length) return '<p class="empty">Nothing yet.</p>';
  const th = head.map((h) => `<th>${esc(h)}</th>`).join('');
  const tr = rows.map((r) => `<tr>${r.map((c) => `<td>${typeof c === 'number' ? n0(c) : c}</td>`).join('')}</tr>`).join('');
  return `<div class="scroll"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>${note ? `<p class="note">${note}</p>` : ''}`;
}

const tiles = (items: [string, string][]): string =>
  `<div class="tiles">${items.map(([label, value]) => `<div class="tile"><b>${value}</b><span>${esc(label)}</span></div>`).join('')}</div>`;

const counts = (o: Record<string, number>, top = 12): (string | number)[][] =>
  Object.entries(o)
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([k, v]) => [esc(k || '(unknown)'), v]);

const TOPIC: Record<string, string> = { idea: 'Idea', problem: 'Something felt wrong', bug: 'Bug', praise: 'Something I liked', other: 'Other' };

export function renderPage(s: Summary, jsonLink: string): string {
  const o = s.online;
  const f = s.fight;
  const t = s.tech;
  const visits = s.visits.count;
  const feedback = s.feedback
    .map(
      (r) => `<article class="fb">
  <header><b>${esc(r.name || 'Anonymous')}</b> · ${esc(TOPIC[r.topic] ?? r.topic)}${r.fun ? ` · fun ${'★'.repeat(r.fun)}${'☆'.repeat(5 - r.fun)}` : ''}<span>${date(r.at)}</span></header>
  <p>${esc(r.text).replace(/\n/g, '<br>')}</p>
  <small>${esc(r.context)}</small>
</article>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dropline · stats</title>
<style>
  body { margin: 0; padding: 24px clamp(12px, 4vw, 48px) 64px; background: #0b0e12; color: #e8ece9; font: 15px/1.45 system-ui, sans-serif; }
  h1 { margin: 0 0 4px; letter-spacing: .12em; }
  h2 { margin: 40px 0 10px; font-size: 18px; letter-spacing: .08em; text-transform: uppercase; color: #ff7a2f; }
  nav { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 12px 0 0; }
  a { color: #58d6ff; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .tile { padding: 10px 12px; background: #151a20; border-left: 3px solid #ff7a2f; }
  .tile b { display: block; font-size: 24px; }
  .tile span { color: #9aa3a0; font-size: 13px; }
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; min-width: 100%; }
  th, td { padding: 6px 10px; text-align: left; border-bottom: 1px solid #222a32; white-space: nowrap; }
  th { color: #9aa3a0; font-weight: 600; font-size: 13px; }
  .note, .empty, .lead { color: #9aa3a0; font-size: 13px; max-width: 760px; }
  .fb { margin: 0 0 10px; padding: 10px 14px; background: #151a20; border-left: 3px solid #58d6ff; max-width: 860px; }
  .fb header span { float: right; color: #9aa3a0; font-size: 13px; }
  .fb p { margin: 6px 0; white-space: normal; }
  .fb small { color: #9aa3a0; }
  .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px 32px; }
  h3 { margin: 16px 0 6px; font-size: 14px; color: #9aa3a0; }
</style></head><body>
<h1>DROPLINE · STATS</h1>
<p class="lead">Recorded by the game on its own. Players are counted by a random id their browser keeps, so one person on two browsers counts twice. Times are UTC.</p>
<nav><a href="#players">Players</a><a href="#matches">Matches</a><a href="#weapons">Weapons</a><a href="#mechs">Mechs</a><a href="#tech">Computers</a><a href="#regulars">Regulars</a><a href="${esc(jsonLink)}">All numbers as JSON</a></nav>

<h2 id="feedback">Feedback</h2>
${s.fun.count ? `<p>Average fun rating: <b>${n1(s.fun.average)} / 5</b> from ${s.fun.count} ratings.</p>` : ''}
${feedback || '<p class="empty">No feedback yet.</p>'}

<h2 id="players">Players</h2>
${tiles([
  ['players ever', n0(s.players.total)],
  ['played this week', n0(s.players.week)],
  ['new this week', n0(s.players.newThisWeek)],
  ['came back on another day', `${n0(s.players.returning)} (${pct(s.players.returning, s.players.total)})`],
  ['visits', n0(visits)],
  ['visits that played', pct(s.visits.played, visits)],
  ['minutes per visit', n1(s.visits.minutes)],
  ['of those, minutes playing', n1(s.visits.playMinutes)],
])}
<p class="note">"Came back on another day" is the number to grow: it says people liked it enough to return. "Visits that played" low means people open the page and leave before a match: look at load time and the start screen.</p>
<h3>The last 14 days</h3>
${table(
  ['Day', 'Players', 'Visits', 'Online matches', 'Practice matches', 'Feedback'],
  s.days.map((d) => [d.day, d.players, d.visits, d.online, d.offline, d.feedback]),
)}

<h2 id="matches">Matches</h2>
<div class="cols"><div>
<h3>Online (with at least one player)</h3>
${tiles([
  ['matches', n0(o.matches)],
  ['played as Hold the zone', pct(o.zone, o.matches)],
  ['minutes per match', n1(o.minutes)],
  ['players per match (most at once)', n1(o.humans)],
  ['Corps wins', pct(o.corpsWins, o.matches)],
  ['points between the teams', n1(o.margin)],
  ['left before the end', pct(o.quit, o.stints)],
  ['minutes a player stays', n1(o.stintMinutes)],
  ['reconnects', n0(o.reconnects)],
])}
<p class="note">Corps wins far from 50% means one side has it easier. A big gap in points means one-sided matches. Many players leaving before the end means matches drag or feel lost early.</p>
</div><div>
<h3>Practice against bots</h3>
${tiles([
  ['matches', n0(s.offline.matches)],
  ['played as Hold the zone', pct(s.offline.zone, s.offline.matches)],
  ['played to the end', pct(s.offline.finished, s.offline.matches)],
  ['won (of those finished)', pct(s.offline.won, s.offline.finished)],
  ['minutes per match', n1(s.offline.minutes)],
])}
<p class="note">Won almost always: the bots are too easy. Almost never: too hard, or the game is not teaching well.</p>
</div></div>
<h3>The fight (players only, online and practice)</h3>
${tiles([
  ['kills', n0(f.kills)],
  ['deaths', n0(f.deaths)],
  ['kills per death', ratio(f.kills, f.deaths)],
  ['against bots: kills per death', ratio(f.botKills, f.botDeaths)],
  ['against players: kills per death', ratio(f.kills - f.botKills, f.deaths - f.botDeaths - f.falls)],
  ['headshot kills', pct(f.heads, f.kills)],
  ['falls and own goals', n0(f.falls)],
  ['best streak', n0(f.bestStreak)],
])}

<h2 id="weapons">Weapons</h2>
${table(
  ['Weapon', 'Kills', 'Share of kills', 'Accuracy', 'Headshot kills', 'Players it killed'],
  s.weapons.map((w) => [esc(weaponName(w.id)), w.kills, pct(w.kills, f.kills), w.shots ? pct(w.hits, w.shots) : '–', pct(w.heads, w.kills), w.deaths]),
  'Players’ own kills, and what killed players (bots’ weapons included in the last column). A weapon nobody kills with is weak or not found; one with most of the kills may be too strong. Accuracy counts every pellet of the scattergun.',
)}

<h2 id="mechs">Mechs</h2>
${table(
  ['Frame', 'Called', 'Minutes piloted', 'Kills from inside', 'Destroyed', 'Kills per call'],
  s.frames.map((r) => [esc(FRAMES[r.id]?.name ?? r.id), r.calls, n1(r.minutes), r.kills, r.lost, ratio(r.kills, r.calls)]),
  'Players’ mechs only. A frame nobody calls is not chosen; one with many more kills per call than the others may be too strong.',
)}

<h2 id="tech">Computers and connection</h2>
${tiles([
  ['average fps while playing', n0(t.fps)],
  ['visits under 30 fps', pct(t.fpsBands[0], t.fpsBands[0] + t.fpsBands[1] + t.fpsBands[2])],
  ['frames slower than 30 fps', `${n1(t.slowPct)}%`],
  ['seconds to load (typical)', n1(t.loadSeconds)],
  ['average ping (ms)', n0(t.ping)],
  ['worst ping (ms)', n0(t.pingMax)],
])}
<div class="cols">
<div><h3>Graphics setting</h3>${table(['Setting', 'Visits'], counts(t.graphics))}</div>
<div><h3>Browser</h3>${table(['Browser', 'Visits'], counts(t.browsers))}</div>
<div><h3>System</h3>${table(['System', 'Visits'], counts(t.os))}</div>
<div><h3>Connections that ended badly</h3>${table(['Why', 'Times'], counts(t.drops))}</div>
</div>
<h3>Graphics cards</h3>
${table(['Card', 'Visits'], counts(t.gpus, 15))}
<h3>Hangar and menus</h3>
${tiles([
  ['visits that opened the hangar', pct(s.menus.hangar, visits)],
  ['opened the settings', pct(s.menus.settings, visits)],
  ['opened the feedback form', pct(s.menus.feedback, visits)],
  ['picked the Corps side', pct(s.menus.corps, visits)],
])}
${table(['Frame picked in the hangar', 'Visits'], counts(Object.fromEntries(Object.entries(s.menus.frames).map(([k, v]) => [FRAMES[k]?.name ?? k, v]))))}
<h3>Latest errors</h3>
${table(['When', 'What'], t.errors.map((e) => [date(e.at), esc(e.text)]), 'Errors players hit. Paste these to Claude to have them fixed.')}

<h2 id="regulars">Regulars</h2>
${table(
  ['Callsign (latest)', 'Matches', 'Minutes', 'Kills', 'Deaths', 'Last played'],
  s.pilots.map((p) => [esc(p.name), p.matches, n0(p.minutes), p.kills, p.deaths, date(p.lastSeen)]),
  'The 25 players who played longest, online and practice.',
)}
</body></html>`;
}
