// Generates data/maps/spire-nine.json. Run: pnpm map:spire-nine
//
// SPIRE NINE: the street level of the city's ninth tower, left half-built on
// the night of the Zero Protocol. The Corps holds the south end (z > 0), Z.E.R.O
// the north (z < 0). The layout is mirrored across z = 0, so both teams play
// the same ground; only the dressing differs (human concrete, blue conduits /
// machine black, crimson lights).
//
// Three lanes run north-south:
//   west    the Rail: an elevated line (deck 8 m) over a street mechs can use,
//           broken in two places, with the station in the middle
//   centre  the Avenue: the mech street, with the fallen crane jib across it
//   east    the Spire: the tower's open floors (0, 4.5, 9 m), pilots only,
//           scaffolding on its east face and a construction yard behind
// Cross streets at |z| 31..41 join the lanes; the spawn yards sit behind
// the Line, a 15 m blast wall at |z| 57 with screened openings.
//
// Rules this layout keeps (tests in packages/shared/tests/maps.test.ts):
//   - pilot doors are 2 m wide (a mech is 2.8 m), so buildings are pilot ground
//   - floors are 4 m apart in houses, 4.5 m in the tower
//   - no ramp steeper than 34 degrees (walkable is 45)
//   - on the ground, no view longer than the bots can see (75 m)
//   - from anywhere, no view into the other team's spawn yard

import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const boxes = [];
const backdrop = [];
const ids = new Set();
const r3 = (v) => Math.round(v * 1000) / 1000;
const DEG = 180 / Math.PI;

function put(list, id, pos, size, mat, rot) {
  if (ids.has(id)) throw new Error(`duplicate box id ${id}`);
  ids.add(id);
  const b = { id, pos: pos.map(r3), size: size.map(r3), mat };
  if (rot && rot.some((a) => Math.abs(a) > 1e-9)) b.rot = rot.map(r3);
  list.push(b);
}

/** Axis-aligned box from two corners (any order). */
function aabb(list, id, x0, y0, z0, x1, y1, z1, mat) {
  put(list, id, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)], mat);
}
const solid = (id, x0, y0, z0, x1, y1, z1, mat) => aabb(boxes, id, x0, y0, z0, x1, y1, z1, mat);
const scenery = (id, x0, y0, z0, x1, y1, z1, mat) => aabb(backdrop, id, x0, y0, z0, x1, y1, z1, mat);

/**
 * A box laid from point a to point b: `w` wide (sideways, level) and `t`
 * thick. With `surface`, a..b is the top face (ramps); otherwise the centre line.
 */
function beam(list, id, a, b, w, t, mat, surface = false) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const u = d.map((v) => v / len);
  const c = Math.asin(u[1]);
  const yaw = Math.atan2(-u[2], u[0]);
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  if (surface) {
    const n = [-Math.sin(c) * Math.cos(yaw), Math.cos(c), Math.sin(c) * Math.sin(yaw)];
    for (let i = 0; i < 3; i++) mid[i] -= (n[i] * t) / 2;
  }
  put(list, id, mid, [len, t, w], mat, [0, yaw * DEG, c * DEG]);
}

/** A walkable ramp whose top face runs from a to b, overlapping 0.3 m at both ends. */
function ramp(id, a, b, w, mat) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const slope = Math.asin(Math.abs(d[1]) / len) * DEG;
  if (slope > 34) throw new Error(`ramp ${id} is ${slope.toFixed(1)} degrees`);
  const e = d.map((v) => (v / len) * 0.3);
  beam(boxes, id, [a[0] - e[0], a[1] - e[1], a[2] - e[2]], [b[0] + e[0], b[1] + e[1], b[2] + e[2]], w, 0.4, mat, true);
}

/**
 * A wall with holes. `axis` is the direction it runs ('x' or 'z'); it spans
 * s0..s1 along it, sits between f0..f1 across it, and rises y0..y1. Openings
 * are { a, b, lo, hi }: from a to b along the wall, from lo to hi in height.
 */
function wall(id, axis, f0, f1, s0, s1, y0, y1, openings, mat) {
  [s0, s1] = [Math.min(s0, s1), Math.max(s0, s1)];
  const ops = openings.map((o) => ({ a: Math.min(o.a, o.b), b: Math.max(o.a, o.b), lo: o.lo, hi: o.hi }));
  const cuts = [...new Set([s0, s1, ...ops.flatMap((o) => [o.a, o.b]).filter((v) => v > s0 && v < s1)])].sort((p, q) => p - q);
  let k = 0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const c0 = cuts[i], c1 = cuts[i + 1];
    let spans = [[y0, y1]];
    for (const o of ops) {
      if (o.a > c0 + 1e-6 || o.b < c1 - 1e-6) continue;
      spans = spans.flatMap(([lo, hi]) => {
        const out = [];
        if (o.lo > lo) out.push([lo, Math.min(hi, o.lo)]);
        if (o.hi < hi) out.push([Math.max(lo, o.hi), hi]);
        return out.filter(([p, q]) => q - p > 0.05);
      });
    }
    for (const [lo, hi] of spans) {
      if (axis === 'x') solid(`${id}-${k++}`, c0, lo, f0, c1, hi, f1, mat);
      else solid(`${id}-${k++}`, f0, lo, c0, f1, hi, c1, mat);
    }
  }
}

/** A floor slab (top at yTop) with rectangular holes { x0, x1, z0, z1 }. */
function slab(id, x0, x1, z0, z1, yTop, th, holes, mat) {
  [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)];
  [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)];
  const hs = holes.map((h) => ({ x0: Math.min(h.x0, h.x1), x1: Math.max(h.x0, h.x1), z0: Math.min(h.z0, h.z1), z1: Math.max(h.z0, h.z1) }));
  const cuts = [...new Set([x0, x1, ...hs.flatMap((h) => [h.x0, h.x1]).filter((v) => v > x0 && v < x1)])].sort((p, q) => p - q);
  let k = 0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const c0 = cuts[i], c1 = cuts[i + 1];
    let spans = [[z0, z1]];
    for (const h of hs) {
      if (h.x0 > c0 + 1e-6 || h.x1 < c1 - 1e-6) continue;
      spans = spans.flatMap(([lo, hi]) => {
        const out = [];
        if (h.z0 > lo) out.push([lo, Math.min(hi, h.z0)]);
        if (h.z1 < hi) out.push([Math.max(lo, h.z1), hi]);
        return out.filter(([p, q]) => q - p > 0.05);
      });
    }
    for (const [lo, hi] of spans) solid(`${id}-${k++}`, c0, yTop - th, lo, c1, yTop, hi, mat);
  }
}

// Opening shapes, centred at `at` along the wall.
const door = (at, base = 0) => ({ a: at - 1, b: at + 1, lo: base, hi: base + 2.6 });
const win = (at, base = 0) => ({ a: at - 1.2, b: at + 1.2, lo: base + 1.0, hi: base + 2.6 });

/** Dressing of each half: the Corps' south and Z.E.R.O's north. Geometry never depends on it. */
// The material decides what a box sounds like underfoot and under fire: metal for
// steel, girder, machine and wreck, hard for the rest. Z.E.R.O's buildings are cast concrete.
const THEME = {
  1: { tag: 's', facade: 'concrete', cover: 'barrier', cast: 'barrier', trim: 'conduit', heavy: 'concrete-dark', metal: 'steel', wreck: 'wreck', end: 'concrete', depot: 'concrete-dark', panel: 'steel', skyline: 'skyline' },
  [-1]: { tag: 'n', facade: 'concrete-dark', cover: 'machine', cast: 'cast', trim: 'crimson', heavy: 'machine', metal: 'machine', wreck: 'machine', end: 'cast', depot: 'cast', panel: 'vents', skyline: 'skyline-dark' },
};

/** Light strip laid flat on a face: runs along `axis` at height y, sticking out 0.06 m from the face at `f`, toward `dir`. */
function strip(id, axis, f, dir, s0, s1, y, mat, h = 0.18) {
  const f1 = f + dir * 0.06;
  if (axis === 'x') scenery(id, s0, y - h / 2, f, s1, y + h / 2, f1, mat);
  else scenery(id, f, y - h / 2, s0, f1, y + h / 2, s1, mat);
}

// ---------------------------------------------------------------- ground and edges

// Ground tiles, all with their top at y = 0 (the bot grid reads the ground floor there).
solid('ground-rail', -60, -1, -80, -38, 0, 80, 'asphalt');
solid('ground-west', -38, -1, -80, -16, 0, 80, 'pavement');
solid('ground-avenue', -12, -1, -80, 12, 0, 80, 'asphalt');
solid('ground-walk-w', -16, -1, -80, -12, 0, 80, 'pavement');
solid('ground-walk-e', 12, -1, -80, 16, 0, 80, 'pavement');
solid('ground-site', 16, -1, -80, 60, 0, 80, 'slab');

// Invisible walls keep everyone inside, far above anything reachable.
solid('clip-w', -61, 0, -81, -60, 100, 81, 'clip');
solid('clip-e', 60, 0, -81, 61, 100, 81, 'clip');
solid('clip-s', -61, 0, 80, 61, 100, 81, 'clip');
solid('clip-n', -61, 0, -81, 61, 100, -80, 'clip');

// The neighbours: solid facades along both long edges, too tall to climb.
for (const s of [1, -1]) {
  const T = THEME[s];
  // West: the old housing blocks behind the rail line.
  solid(`${T.tag}-edge-w1`, -66, 0, s * 2, -60, 22, s * 30, T.facade);
  solid(`${T.tag}-edge-w2`, -66, 0, s * 30, -60, 26, s * 58, T.facade);
  solid(`${T.tag}-edge-w3`, -66, 0, s * 58, -60, 20, s * 80, T.facade);
  // East: hoarding and offices behind the construction site.
  solid(`${T.tag}-edge-e1`, 60, 0, s * 2, 66, 20, s * 31, T.facade);
  solid(`${T.tag}-edge-e2`, 60, 0, s * 31, 66, 24, s * 80, T.facade);
  // The end wall behind the spawn yard.
  solid(`${T.tag}-end`, -66, 0, s * 80, 66, 12, s * 84, T.end);
  for (const [k, x0, x1] of [[1, -60, -20], [2, 20, 60]]) strip(`${T.tag}-end-trim${k}`, 'x', s * 80, -s, x0, x1, 6, T.trim, 0.3);
  strip(`${T.tag}-edge-w-trim`, 'z', -60, 1, s * 4, s * 78, 3.4, T.trim);
  strip(`${T.tag}-edge-e-trim`, 'z', 60, -1, s * 4, s * 78, 3.4, T.trim);
  // Windows punched into the neighbours, as dark recesses (scenery: flat on the wall).
  for (let z = 6; z < 76; z += 8) {
    for (const y of [6, 11, 16]) {
      scenery(`${T.tag}-wwin-${z}-${y}`, -60, y, s * z, -59.96, y + 2, s * (z + 3), 'skyline-dark');
      scenery(`${T.tag}-ewin-${z}-${y}`, 59.96, y, s * z, 60, y + 2, s * (z + 3), 'skyline-dark');
    }
  }
}
// The seam where the two halves meet at z = 0 on the edges.
solid('edge-w0', -66, 0, -2, -60, 22, 2, 'concrete');
solid('edge-e0', 60, 0, -2, 66, 20, 2, 'concrete');

// ---------------------------------------------------------------- the Rail (west lane)

// Station deck in the middle, across the whole lane and joined to the Transit
// Hall roof (both at 8 m). Under it, the concourse: pilot ground that also
// stops the street being one long view.
solid('station-deck', -60, 6.8, -14, -36, 8, 14, 'slab');
// Canopy over the platform: shade, and no mech lands on the station.
solid('station-canopy', -56, 12.5, -9, -40, 12.9, 9, 'steel');
for (const [x, z] of [[-54, -7], [-54, 7], [-42, -7], [-42, 7]]) solid(`station-col-${x}-${z}`, x - 0.4, 8, z - 0.4, x + 0.4, 12.5, z + 0.4, 'girder');
// The signal box splits the platform: no view runs the length of the deck.
solid('station-box', -54, 8, -3, -44, 11.5, 3, 'concrete-dark');
strip('station-box-trim', 'z', -44, 1, -3, 3, 10.6, 'paint', 0.12);
// Concourse walls (its east wall is the Transit Hall's).
for (const s of [1, -1]) {
  const t = THEME[s].tag;
  wall(`concourse-${t}`, 'x', s * 13.5, s * 14, -60, -36, 0, 6.8, [door(-57), door(-51), door(-42)], 'concrete');
  // Ticket barriers inside.
  solid(`concourse-gates-${t}`, -58, 0, s * 3.5, -52, 1.1, s * 4.1, 'steel');
  solid(`concourse-kiosk-${t}`, -46, 0, s * 4, -42, 2.8, s * 8, s > 0 ? 'concrete-dark' : 'steel');
}
// Departure boards down the middle of the concourse, with ways between them.
for (const [k, x0, x1] of [[1, -60, -55.5], [2, -52.5, -49.6], [3, -44, -40]]) solid(`concourse-board${k}`, x0, 0, -0.4, x1, 2.8, 0.4, 'concrete-dark');
for (const z of [-10, 0, 10]) solid(`station-pier-${z}`, -49.6, 0, z - 2, -48.4, 6.8, z + 2, 'concrete');

for (const s of [1, -1]) {
  const T = THEME[s];
  const t = T.tag;
  // Deck: a short piece by the station, an 8 m gap where it fell, then the long run to the Line.
  solid(`${t}-deck-a`, -54, 6.8, s * 14, -44, 8, s * 20, 'slab');
  solid(`${t}-deck-b`, -54, 6.8, s * 28, -44, 8, s * 56, 'slab');
  // A carriage fell into the gap and leans from the far deck down to the street.
  beam(boxes, `${t}-carriage`, [-49, 8.0, s * 30], [-49, 0, s * 18], 3.0, 3.4, T.wreck, true);
  // The end of the line: a signal box against the wall.
  solid(`${t}-deck-box`, -54, 8, s * 52, -44, 12.5, s * 56, T.heavy);
  // Parapets, open where the climb and the side stairs reach the deck.
  solid(`${t}-parapet-w1`, -54, 8, s * 28, -53.7, 9, s * 44, 'concrete');
  solid(`${t}-parapet-w2`, -54, 8, s * 50, -53.7, 9, s * 52, 'concrete');
  solid(`${t}-parapet-e1`, -44.3, 8, s * 28, -44, 9, s * 37, 'concrete');
  solid(`${t}-parapet-e2`, -44.3, 8, s * 40.3, -44, 9, s * 52, 'concrete');
  // Piers under the deck.
  for (const z of [17.5, 32, 42, 49]) solid(`${t}-pier-${z}`, -49.6, 0, s * (z - 2), -48.4, 6.8, s * (z + 2), 'concrete');
  // Stairs from the street up to the station end of the deck.
  ramp(`${t}-rail-stair`, [-58.3, 0, s * 31], [-58.3, 8, s * 17], 2.6, 'steel');
  solid(`${t}-rail-landing`, -59.6, 7.6, s * 14, -54, 8, s * 17.3, 'steel');
  // Side stairs from the yard end of the street up to the deck, toward the middle.
  ramp(`${t}-deck-stair`, [-42, 0, s * 54], [-42, 8, s * 40], 2.8, 'steel');
  solid(`${t}-deck-landing`, -44, 7.6, s * 37, -40.6, 8, s * 40.3, 'steel');
  // A container stack to climb onto the deck from the outer street.
  const cont = T.panel === 'vents' ? 'machine' : 'steel';
  solid(`${t}-cont-a`, -59.4, 0, s * 44, -56.8, 2.6, s * 50, cont);
  solid(`${t}-cont-b`, -59.4, 2.6, s * 46, -56.8, 5.2, s * 50, cont);
  strip(`${t}-deck-trim`, 'z', -44, 1, s * 28, s * 52, 7.4, T.trim);
}

// ---------------------------------------------------------------- west row (houses)

// Transit Hall: two floors, joined to the station deck by its roof.
{
  const x0 = -36, x1 = -18, z0 = -12, z1 = 12, t = 0.5;
  wall('hall-w', 'z', x0, x0 + t, z0, z1, 0, 8, [door(-7), door(7), win(-3, 4), win(3, 4)], 'concrete');
  wall('hall-e', 'z', x1 - t, x1, z0, z1, 0, 8, [door(0), win(-5), win(5), win(-8, 4), win(-3, 4), win(3, 4), win(8, 4)], 'concrete');
  for (const s of [1, -1]) {
    const T = THEME[s];
    wall(`hall-${T.tag}`, 'x', s * (z1 - t), s * z1, x0, x1, 0, 8, [door(-22), win(-31), win(-26, 4)], 'concrete');
    // Stairs to the upper floor, one per half, against the end walls.
    ramp(`hall-stair-${T.tag}`, [-33, 0, s * 9.8], [-26, 4, s * 9.8], 2.2, 'steel');
    strip(`hall-trim-${T.tag}`, 'z', x1, 1, s * 1.8, s * 11.5, 3.3, T.trim);
  }
  // Ticket counter and an information pillar in the middle of the hall.
  solid('hall-counter', -24, 0, -1, -19.5, 1.9, 1, 'concrete-dark');
  solid('hall-pillar', -32, 0, -1, -30, 3.6, 1, 'concrete');
  slab('hall-floor2', x0 + t, x1 - t, z0 + t, z1 - t, 4.0, 0.4, [
    { x0: -31, x1: -23, z0: -3, z1: 3 },
    { x0: -30, x1: -25.4, z0: 8.5, z1: 11.5 },
    { x0: -30, x1: -25.4, z0: -11.5, z1: -8.5 },
  ], 'slab');
  slab('hall-roof', x0, x1, z0, z1, 8.0, 0.4, [], 'slab');
  // A stair house on the roof.
  solid('hall-roofhouse', -30, 8, -2.5, -22, 11, 2.5, 'concrete-dark');
}

for (const s of [1, -1]) {
  const T = THEME[s];
  const t = T.tag;
  // Apartment block between the alley and the cross street: two floors.
  {
    const x0 = -36, x1 = -18, za = 14.4, zb = 31, w = 0.5;
    wall(`${t}-apt-w`, 'z', x0, x0 + w, s * za, s * zb, 0, 8, [door(s * 22), win(s * 18, 4), win(s * 27, 4)], T.facade);
    wall(`${t}-apt-e`, 'z', x1 - w, x1, s * za, s * zb, 0, 8, [door(s * 18), win(s * 26), win(s * 18, 4), win(s * 22.5, 4), win(s * 27, 4)], T.facade);
    wall(`${t}-apt-in`, 'x', s * za, s * (za + w), x0, x1, 0, 8, [door(-20)], T.facade);
    wall(`${t}-apt-out`, 'x', s * (zb - w), s * zb, x0, x1, 0, 8, [door(-23), win(-31, 4), win(-23, 4)], T.facade);
    ramp(`${t}-apt-stair`, [-34, 0, s * 29.2], [-27, 4, s * 29.2], 2.2, 'steel');
    slab(`${t}-apt-floor2`, x0 + w, x1 - w, s * (za + w), s * (zb - w), 4.0, 0.4, [{ x0: -31, x1: -26.4, z0: s * 27.9, z1: s * 30.5 }], 'slab');
    slab(`${t}-apt-roof`, x0, x1, s * za, s * zb, 8.0, 0.4, [], 'slab');
    // The water tank is round: three boxes keep to it.
    for (const [k, w, d] of [['', 1.45, 1.45], ['2', 2, 0.8], ['3', 0.8, 2]]) solid(`${t}-apt-tank${k}`, -24 - w, 8, s * (22 - d), -24 + w, 10.3, s * (22 + d), 'steel');
    strip(`${t}-apt-trim`, 'z', x1, 1, s * 15, s * 30.5, 3.3, T.trim);
  }
  // Checkpoint office against the Line: one floor, a roof you can climb onto.
  {
    const x0 = -36, x1 = -18, za = 41, zb = 56.5, w = 0.5;
    wall(`${t}-office-w`, 'z', x0, x0 + w, s * za, s * zb, 0, 4.5, [door(s * 46), win(s * 51)], T.facade);
    wall(`${t}-office-e`, 'z', x1 - w, x1, s * za, s * zb, 0, 4.5, [door(s * 44), win(s * 48.5), win(s * 53)], T.facade);
    wall(`${t}-office-in`, 'x', s * za, s * (za + w), x0, x1, 0, 4.5, [door(-31), door(-25)], T.facade);
    solid(`${t}-office-desk`, -30, 0, s * 47, -24, 1.1, s * 48.2, 'concrete');
    slab(`${t}-office-roof`, x0, x1, s * za, s * zb, 4.5, 0.4, [], 'slab');
    solid(`${t}-office-crate`, -18, 0, s * 50, -16.6, 1.4, s * 51.4, T.metal);
    strip(`${t}-office-trim`, 'x', s * za, -s, -35, -19, 3.6, T.trim);
  }
}

// ---------------------------------------------------------------- the Avenue

// The tower crane's jib fell across the avenue onto a truck cab: a ramp for
// pilots from the street to the tower's third floor, a wall for mechs except
// around its tip.
beam(boxes, 'jib', [-7, 0.8, 0], [24, 10.6, 0], 1.6, 1.6, 'girder');
solid('jib-counterweight', 9, 0, -2.5, 14, 2.2, 2.5, 'concrete-dark');
solid('jib-cab', -2.25, 0, -2.95, 3.75, 2.36, 2.95, 'wreck');

for (const s of [1, -1]) {
  const T = THEME[s];
  const t = T.tag;
  solid(`${t}-bus`, -12, 0, s * 18, -9, 3.2, s * 30, 'wreck');
  solid(`${t}-taxi`, -10, 0, s * 13, -7, 2.2, s * 16.15, 'wreck');
  solid(`${t}-taxi-hood`, -10, 0, s * 16.15, -7, 1.25, s * 17, 'wreck');
  solid(`${t}-newsstand`, -18, 0, s * 8, -12, 2.4, s * 11, T.metal);
  solid(`${t}-hook`, 4, 0, s * 6, 9, 1.95, s * 9, 'girder');
  solid(`${t}-hook-top`, 4.9, 1.95, s * 6.05, 8.1, 2.34, s * 8.95, 'girder');
  solid(`${t}-blastwall`, 2, 0, s * 25.5, 8, 3, s * 26.5, T.cover);
  // Cars: the body, and the cabin on it.
  solid(`${t}-car`, 0, 0, s * 30, 2, 0.95, s * 34.5, 'wreck');
  solid(`${t}-car-top`, 0.2, 0.95, s * 30.8, 1.8, 1.5, s * 32.95, 'wreck');
  solid(`${t}-car2`, 9, 0, s * 40, 11, 0.95, s * 44.5, 'wreck');
  solid(`${t}-car2-top`, 9.2, 0.95, s * 41.55, 10.8, 1.5, s * 43.7, 'wreck');
  for (const x of [-10.5, -4.5, 4.5, 10.5]) solid(`${t}-jersey${x}`, x - 1.5, 0, s * 48, x + 1.5, 1.1, s * 48.8, T.cover);
  solid(`${t}-planter`, 13.5, 0, s * 12, 15.5, 0.9, s * 16, 'concrete');
  // Cross street chicane: staggered walls, so no view runs its whole width.
  solid(`${t}-cross-a`, -16, 0, s * 31, -14, 3, s * 36, T.cover);
  solid(`${t}-cross-b`, -26, 0, s * 36, -24, 3, s * 41, T.cover);
  solid(`${t}-cross-c`, 14, 0, s * 36, 16, 3, s * 41, T.cover);
  solid(`${t}-cross-d`, 30, 0, s * 31, 32, 3, s * 36, T.cover);
  // Lane paint.
  for (let z = 4; z < 56; z += 8) scenery(`${t}-dash-${z}`, -0.15, 0, s * z, 0.15, 0.02, s * (z + 4), 'paint');
  scenery(`${t}-edge-l`, -11.8, 0, s * 2, -11.6, 0.02, s * 56, 'paint');
  scenery(`${t}-edge-r`, 11.6, 0, s * 2, 11.8, 0.02, s * 56, 'paint');
}

// ---------------------------------------------------------------- the Spire (east lane)

{
  const x0 = 22, x1 = 50, z0 = -20, z1 = 20;
  // Columns every 3 m: 2 m gaps let pilots through and keep mechs out.
  const cols = [];
  for (let z = -19.5; z <= 19.5; z += 3) cols.push([x0, z], [x1, z]);
  for (let x = 25.5; x <= 46.5; x += 3) cols.push([x, z0], [x, z1]);
  for (const [x, z] of cols) {
    solid(`col-${x}-${z}`, x - 0.5, 0, z - 0.5, x + 0.5, 13.9, z + 0.5, 'concrete');
    scenery(`col-up-${x}-${z}`, x - 0.5, 13.9, z - 0.5, x + 0.5, 96, z + 0.5, 'concrete');
  }
  // Floors: 4.5 m and 9 m. The third floor is open to the sky on its east side.
  const stair1 = (s) => ({ x0: 33, x1: 40, z0: s * 5.3, z1: s * 8.7 });
  const stair2 = (s) => ({ x0: 32, x1: 38.5, z0: s * 10.3, z1: s * 13.7 });
  slab('spire-l2', x0 - 0.5, x1 + 0.5, z0 - 0.5, z1 + 0.5, 4.5, 0.5, [stair1(1), stair1(-1)], 'slab');
  slab('spire-l3', x0 - 0.5, x1 + 0.5, z0 - 0.5, z1 + 0.5, 9.0, 0.5, [stair2(1), stair2(-1), { x0: 42, x1: 50.5, z0: -10, z1: 10 }], 'slab');
  // The core: lift shafts and stairs, solid concrete all the way up.
  solid('spire-core', 30, 0, -4, 41, 30, 4, 'concrete-dark');
  scenery('spire-core-up', 30, 30, -4, 41, 104, 4, 'concrete-dark');
  for (const s of [1, -1]) {
    const T = THEME[s];
    const t = T.tag;
    ramp(`${t}-spire-stair1`, [28, 0, s * 7], [40, 4.5, s * 7], 3, 'steel');
    ramp(`${t}-spire-stair2`, [44, 4.5, s * 12], [32, 9.0, s * 12], 3, 'steel');
    // Glass curtain wall on the second floor, facing the avenue: a wallrun from the jib.
    solid(`${t}-spire-glass`, 21.2, 4.5, s * 4, 21.5, 9.0, s * 19.5, 'glass');
    // Lobby: the reception wall and the half-built lift lobby break the long views.
    solid(`${t}-lobby-wall`, 22.5, 0, s * 14, 30.5, 3, s * 14.4, T.facade);
    solid(`${t}-lobby-wall2`, 40.5, 0, s * 15, 49.5, 3, s * 15.4, T.facade);
    solid(`${t}-lobby-desk`, 41, 0, s * 5, 45, 1.1, s * 6.2, 'concrete');
    // Second floor: stud walls nobody finished.
    solid(`${t}-l2-studs`, 22.5, 4.5, s * 16, 33, 8.5, s * 16.3, 'steel');
    solid(`${t}-l2-studs2`, 36, 4.5, s * 15, 49.5, 8.5, s * 15.3, 'steel');
    solid(`${t}-l2-crates`, 44, 4.5, s * 2, 46, 5.7, s * 4, T.cover);
    // Third floor: site cabins, staggered so there is a way between them.
    solid(`${t}-l3-cabin1`, 22.5, 9, s * 13, 31, 11.8, s * 15.5, T.metal);
    solid(`${t}-l3-cabin2`, 31, 9, s * 17, 38, 11.8, s * 19.5, T.metal);
    solid(`${t}-l3-cabin3`, 38, 9, s * 13, 49.5, 11.8, s * 15.5, T.metal);
    solid(`${t}-l3-pallet`, 26, 9, s * 4, 28.4, 10.2, s * 8, 'girder');
    // Scaffolding on the east face, with stairs down into the yard.
    ramp(`${t}-scaffold-stair`, [51.25, 0, s * 26], [51.25, 4.5, s * 18], 2.1, 'steel');
    strip(`${t}-spire-trim`, 'x', s * 20.5, s, 23, 49, 4.1, T.trim);
    // Site hoarding on the walk beside the tower.
    solid(`${t}-hoarding`, 17, 0, s * 8, 21, 2.5, s * 10, T.cover);
  }
  solid('scaffold-l2', 50.5, 4.3, -18, 52.5, 4.5, 18, 'slab');
  solid('scaffold-l3', 50.5, 8.8, -18, 52.5, 9.0, 18, 'slab');
  for (let z = -18; z <= 18; z += 6) solid(`scaffold-pole-${z}`, 52.3, 0, z - 0.1, 52.5, 10.2, z + 0.1, 'steel');
  // The crane's base, left standing in the yard: the yard ends at it.
  solid('crane-base', 52.5, 0, -2, 60, 3.2, 2, 'girder');
}

for (const s of [1, -1]) {
  const T = THEME[s];
  const t = T.tag;
  // Tower plaza: piles of steel.
  solid(`${t}-girders1`, 26, 0, s * 24, 34, 1.2, s * 25.4, 'girder');
  solid(`${t}-girders2`, 40, 0, s * 26, 46, 2.4, s * 27.2, 'girder');
  // Site containers: a two-level climbing yard.
  const cont = T.panel === 'vents' ? 'machine' : 'steel';
  solid(`${t}-c1`, 20, 0, s * 44, 32, 2.6, s * 46.6, cont);
  solid(`${t}-c2`, 36, 0, s * 44, 48, 2.6, s * 46.6, cont);
  solid(`${t}-c3`, 24, 2.6, s * 44, 32, 5.2, s * 46.6, cont);
  solid(`${t}-c4`, 20, 0, s * 50, 32, 2.6, s * 52.6, cont);
  solid(`${t}-c5`, 36, 0, s * 50, 48, 2.6, s * 52.6, cont);
  solid(`${t}-c6`, 36, 2.6, s * 50, 44, 5.2, s * 52.6, cont);
  solid(`${t}-generator`, 16, 0, s * 53, 20, 3, s * 56.5, T.metal);
  solid(`${t}-pallets`, 40, 0, s * 47, 42, 2.4, s * 50, T.heavy);
  // Site hut in the yard.
  {
    const x0 = 51, x1 = 60, za = 41, zb = 52, w = 0.4;
    wall(`${t}-hut-w`, 'z', x0, x0 + w, s * za, s * zb, 0, 3.6, [door(s * 46.5)], T.metal);
    wall(`${t}-hut-in`, 'x', s * za, s * (za + w), x0, x1, 0, 3.6, [door(55.5)], T.metal);
    wall(`${t}-hut-out`, 'x', s * (zb - w), s * zb, x0, x1, 0, 3.6, [win(55.5)], T.metal);
    slab(`${t}-hut-roof`, x0, x1, s * za, s * zb, 3.6, 0.3, [], 'steel');
  }
}

// ---------------------------------------------------------------- the Line and the spawn yards

for (const s of [1, -1]) {
  const T = THEME[s];
  const t = T.tag;
  // The Line: a 15 m blast wall in front of each yard. Its openings are
  // mech-high; a screen stands behind each one, so nothing outside sees in.
  wall(`${t}-line`, 'x', s * 56.5, s * 57.5, -60, 60, 0, 15, [
    { a: -56, b: -40, lo: 0, hi: 6.5 },
    { a: -10, b: 10, lo: 0, hi: 6.5 },
    { a: 30, b: 40, lo: 0, hi: 6.5 },
    door(-25),
    door(51),
  ], T.end);
  for (const [k, x0, x1] of [[1, -40, -10], [2, 10, 30], [3, -60, -56], [4, 40, 60]]) strip(`${t}-line-trim${k}`, 'x', s * 56.5, -s, x0, x1, 9, T.trim, 0.35);
  for (const [k, x0, x1] of [[1, -56, -40], [2, -10, 10], [3, 30, 40]]) strip(`${t}-line-gate${k}`, 'x', s * 56.5, -s, x0, x1, 6.8, 'hazard', 0.5);
  // Screens behind the openings, and buttresses on the yard side.
  solid(`${t}-screen-rail`, -58, 0, s * 61.5, -38, 6.5, s * 63, T.end);
  solid(`${t}-screen-avenue`, -13, 0, s * 61.5, 13, 6.5, s * 63, T.end);
  solid(`${t}-screen-east`, 28, 0, s * 61.5, 42, 6.5, s * 63, T.end);
  solid(`${t}-screen-door1`, -28, 0, s * 59.5, -22, 3, s * 60.5, T.cast);
  solid(`${t}-screen-door2`, 48, 0, s * 59.5, 54, 3, s * 60.5, T.cast);
  solid(`${t}-buttress-w`, -20, 0, s * 57.5, -18, 8, s * 61.5, T.end);
  solid(`${t}-buttress-e`, 18, 0, s * 57.5, 20, 8, s * 61.5, T.end);
  // The depot: a spine down the middle of the yard.
  solid(`${t}-depot`, -3, 0, s * 63, 3, 4, s * 80, T.depot);
  strip(`${t}-depot-trim-w`, 'z', -3, -1, s * 64, s * 79, 3.2, T.trim);
  strip(`${t}-depot-trim-e`, 'z', 3, 1, s * 64, s * 79, 3.2, T.trim);
  // Low cover by the spawns.
  solid(`${t}-yard-b1`, -42, 0, s * 68, -36, 1.2, s * 69, T.cast);
  solid(`${t}-yard-b2`, 36, 0, s * 68, 42, 1.2, s * 69, T.cast);
  // Landing pad markings.
  scenery(`${t}-pad`, 22, 0, s * 70, 32, 0.02, s * 78, 'hazard');
  scenery(`${t}-pad-in`, 23, 0, s * 71, 31, 0.03, s * 77, 'slab');
}

// ---------------------------------------------------------------- solid where it looks solid

// The new look hangs storeys, hoods and cabins on the boxes above. Whatever of
// it is big enough to hide behind is solid too: these boxes (`fit-`) are never
// drawn by the new look, which has the real shapes, and stand in for them in the
// old one. `pnpm fit:spire-nine` lists what is missing; a test keeps the list empty.
// Undersides are stepped or steep, and nothing here makes a new place to stand
// that the shapes do not show.
let fits = 0;
const fit = (name, x0, y0, z0, x1, y1, z1, mat = 'cast') => solid(`fit-${name}-${fits++}`, x0, y0, z0, x1, y1, z1, mat);
/** A hood too steep to stand on, along x or z: from its outer lower edge up to the wall. */
const eave = (name, axis, s0, s1, out, low, into, high) => {
  const m = (s0 + s1) / 2;
  const a = axis === 'x' ? [m, low, out] : [out, low, m], b = axis === 'x' ? [m, high, into] : [into, high, m];
  beam(boxes, `fit-${name}-${fits++}`, a, b, Math.abs(s1 - s0), 0.3, 'cast', true);
};
{
  const F = -56.5, B = -57.5, E = -80;
  /** On the Line's avenue face: out from the wall. */
  const front = (name, x0, x1, y0, y1, d) => fit(name, x0, y0, F, x1, y1, F + d);
  const back = (name, x0, x1, y0, y1, d) => fit(name, x0, y0, B, x1, y1, B - d);

  // Z.E.R.O's Line, avenue face.
  front('cells', -39.6, -11.7, 7.7, 8.5, 0.9);
  front('cells', -39.6, -11.7, 8.5, 15, 1.4);
  front('gate3', 29.8, 40.2, 7.6, 15, 0.75);
  front('east', 40.4, 60, 7.7, 8.3, 0.8);
  front('east', 40.4, 60, 8.3, 15, 1.5);
  eave('east-hood', 'x', 41.2, 59.2, F + 2.1, 12.5, F + 1.3, 13.4);
  for (let i = 0; i < 13; i++) {
    const x = 11.7 + ((i + 0.5) / 13) * 17.8;
    for (const [y0, y1, d] of [[5.2, 7.2, 0.6], [7.2, 8.8, 1.1], [8.8, 15.6, 1.6]]) front('blade', x - 0.23, x + 0.23, y0, y1, d);
  }
  // The visor over the main gate.
  for (const x of [-11.3, 11.3]) front('cheek', x - 0.35, x + 0.35, 6.7, 7.4, 0.5);
  for (const x of [-11.3, 11.3]) front('cheek', x - 0.35, x + 0.35, 7.4, 8.2, 1.1);
  front('visor', -11.65, 11.65, 7.4, 8.2, 0.95);
  front('visor', -11.65, 11.65, 8.2, 8.85, 1.7);
  front('visor', -11.65, 11.65, 8.85, 9.25, 2.35);
  front('visor', -11.65, 11.65, 9.25, 15, 2.7);
  fit('visor', -11.65, 15, F - 1.15, 11.65, 16.5, F + 2.7);
  // Hoods over the small doors, both faces.
  for (const x of [-25, 51]) {
    front('door', x - 1.6, x + 1.6, 3, 3.45, 0.55);
    back('door', x - 1.6, x + 1.6, 3, 3.45, 0.55);
  }
  // Its yard face.
  back('belly', -60, 60, 7.7, 8.2, 0.85);
  back('belly', -60, 60, 8.2, 15, 1.5);
  for (const [a, b] of [[42, 59], [12, 28], [-38, -12], [-58, -42]]) eave('belly-hood', 'x', a - 0.2, b + 0.2, B - 2.1, 12.4, B - 1.4, 13.2);

  // What stands on the Line: two storeys of cells in the west ...
  fit('west', -40, 15, -66.4, -11.2, 21, F + 2.17);
  fit('west-cells', -39.7, 15.2, -66.65, -11.6, 20.8, -66);
  // Beams under the blocks, where they reach back over the yard.
  for (const [x0, x1, n] of [[-40, -11.2, 7], [13.5, 60, 11]]) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + (i * (x1 - x0)) / n;
      fit('beam', Math.max(-60, x - 0.25), 14.1, -66, Math.min(60, x + 0.25), 15, B);
    }
    for (const z of [-65.7, (-66 + B) / 2, B - 0.3]) fit('beam', x0, 14.3, z - 0.25, x1, 15, z + 0.25);
  }
  fit('west-up', -37.2, 20.3, -64, -7.3, 27.5, F + 3.17);
  // ... the monolith, the second shaft with its stair, the watch box ...
  fit('monolith-back', 13.8, 16, -66.1, 21.6, 32, -65.5);
  fit('monolith', 13.4, 15.12, -65.5, 22, 32.3, F + 1.7);
  fit('shaft', 23.2, 15, -66.3, 27.4, 29.7, F + 0.2);
  fit('sill', 17.9, 22.25, F + 1.7, 21.6, 22.85, F + 2.25);
  for (let i = 0; i < 4; i++) {
    const y0 = 15.9 + i * 3.1, y1 = y0 + 3.1, q = i % 2 ? -1 : 1;
    beam(boxes, `fit-stair-${fits++}`, [25.3 - q * 1.5, y0 + 0.75, F + 0.7], [25.3 + q * 1.5, y1 + 0.45, F + 0.7], 1, 1.1, 'cast');
    fit('stair', 25.3 + q * 1.2, y1, F + 0.2, 25.3 + q * 2.1, y1 + 1.15, F + 1.2);
  }
  fit('slot', 22, 15, -65.4, 23.2, 30, -58.1);
  fit('watch', 10.4, 20.9, -62, 13.6, 21.4, F + 0.6);
  fit('watch', 10.4, 21.4, -62, 13.6, 22, F + 1.35);
  fit('watch', 10.4, 22, -62, 13.6, 26.9, F + 2.2);
  // ... and the long block in the east.
  fit('east-block', 27.45, 15, -66.2, 60, 19.7, F + 1.6);
  fit('east-block', 27, 19.7, -66.6, 60, 20.6, F + 2.4);
  fit('east-up', 34.6, 20.6, -66, 60, 25.3, -56.7);
  eave('east-back', 'x', 28.8, 59.2, -66.82, 18.6, -66, 19.4);
  // Piers opening upward off the two buttresses.
  for (const x of [-19, 19]) for (let i = 0; i < 4; i++) fit('pier', x - 1.25 - i * 0.55, 8 + i * 1.6, -61.4, x + 1.25 + i * 0.55, 9.6 + i * 1.6, -57.7);

  // The yard: its end wall, storey over storey ...
  const end = (name, x0, x1, y0, y1, d) => fit(name, x0, y0, E, x1, y1, E + d);
  end('end-w', -60, -16.5, 7.9, 8.5, 0.8);
  end('end-w', -60, -16.5, 8.5, 15, 1.25);
  end('end-w', -60, -15.5, 15, 22.3, 2.3);
  end('end-e', 16.5, 60, 7.9, 8.5, 0.8);
  end('end-e', 16.5, 60, 8.5, 11, 1.25);
  end('end-e', 16.5, 60, 11, 20.4, 0.5);
  end('end-mid', -15.4, 16.4, 8.6, 20.4, 0.85);
  for (const x of [-15.2, 16.2]) end('end-mid', x - 0.5, x + 0.5, 7.6, 20.4, 1.4);
  for (let i = 0; i < 4; i++) end('letter', -11.6 + i * 6.3, -6.6 + i * 6.3, 11.2, 17.4, 1.2);
  // ... and its two sides.
  const side = (name, q, y0, y1, d) => fit(name, q * 60, y0, -80, q * (60 - d), y1, -57.5);
  side('side-w', -1, 7.9, 8.4, 0.7);
  side('side-w', -1, 8.4, 14.8, 1.05);
  side('side-w', -1, 14.8, 22.1, 2.05);
  side('side-e', 1, 7.9, 8.4, 0.7);
  side('side-e', 1, 8.4, 24.4, 1.3);
  side('side-e', 1, 24.4, 25.36, 2.4);
  for (let i = 0; i < 12; i++) {
    const z = -79.75 + ((i + 0.5) / 12) * 22;
    fit('fin', 58.7, 14.1, z - 0.25, 58.2, 15.2, z + 0.25);
    fit('fin', 58.7, 15.2, z - 0.25, 57.7, 24.2, z + 0.25);
  }
  eave('side-hood', 'z', -79, -58.5, 57.9, 12.4, 58.7, 13.2);

  // Nobody gets up onto Z.E.R.O's roofs: the sky over them is closed.
  const roof = (name, x0, y0, z0, x1, z1) => solid(`clip-${name}`, x0, y0, z0, x1, 100, z1, 'clip');
  roof('roof-w', -40.2, 21, -67, -7, -53);
  roof('roof-m', 10.4, 26.9, -67, 27.4, -53);
  roof('roof-e', 27, 20.6, -67, 60, -53.8);
  roof('roof-side-w', -60, 22.1, -80, -57.5, -57.5);
  roof('roof-side-e', 57.6, 25.36, -80, 60, -57.5);
  roof('roof-end', -60, 20.4, -80, 60, -77.4);

  roof('roof-tower', 21.3, 18.96, -20.7, 50.6, 20.7);

  // The Corps' Line: cornice, corbels and the cabins on top.
  fit('cornice', -60, 14.7, 57.5, 60, 15.1, 58.3, 'concrete');
  for (const x of [-58, -38, -34, -30, -20, -15, -11.5, 11.5, 15, 20, 25, 28, 42, 46, 55, 58.5]) {
    fit('corbel', x - 0.5, 13, 56.5, x + 0.5, 14.6, 55.75, 'concrete');
    fit('corbel', x - 0.5, 13, 57.5, x + 0.5, 14.6, 58.25, 'concrete');
  }
  for (let x = -57; x < 58; x += 9.5) fit('cabin', x - 1.3, 15.1, 57.35, x + 1.3, 17.3, 58.6, 'steel');

  // The Rail: flared heads of the piers, the beams and ribs under the decks, benches on the platform.
  for (const z of [17.5, 32, 42, 49]) for (const s of [1, -1]) for (const [y0, y1, w] of [[5.25, 5.65, 1.2], [5.65, 6.05, 1.75], [6.05, 6.8, 2.4]]) fit('pier-head', -49 - w, y0, s * (z - 2.3), -49 + w, y1, s * (z + 2.3), 'concrete');
  for (const z of [-10, 0, 10]) for (const [y0, y1, w] of [[5.6, 6.25, 1], [6.25, 6.8, 1.45]]) fit('pier-head', -49 - w, y0, z - 2.4, -49 + w, y1, z + 2.4, 'concrete');
  for (const s of [1, -1]) {
    fit('deck-under', -53.6, 6.42, s * 14, -44.4, 6.8, s * 20, 'concrete');
    fit('deck-under', -53.6, 6.42, s * 28, -44.4, 6.8, s * 56, 'concrete');
    for (const x of [-57.2, -39.4]) fit('bench', x - 0.28, 8, s * 4, x + 0.28, 8.5, s * 6, 'concrete');
  }
  // The Transit Hall: the canopy over its doors, the glass round the void upstairs, the board over it, the dish on the roof.
  fit('canopy', -18, 3.14, -3.1, -16.05, 3.32, 3.1, 'steel');
  for (const z of [-3, 3]) fit('void', -31, 4, z - 0.05, -23, 5.05, z + 0.05, 'glass');
  for (const x of [-31, -23]) fit('void', x - 0.05, 4, -3, x + 0.05, 5.05, 3, 'glass');
  fit('void-board', -27.1, 5.6, -2.4, -26.9, 6.9, 2.4, 'steel');
  beam(boxes, 'fit-dish', [-24.3, 11.55, -1.02], [-23.75, 12.8, -0.22], 1.5, 0.2, 'steel');
  // Signs hung off the fronts, and the awnings over the shops.
  for (const [x, z, y0, y1, w] of [[-60, 10, 9.2, 15.2, 1.1], [-60, 25, 10, 14.4, 1.2], [-60, 35, 9.4, 14.2, 1.2], [-60, 49, 11, 16.2, 1.2], [60, 20.5, 8.5, 13.7, -1.1], [60, 45.5, 8.8, 15.8, -1.1], [-60, -12, 9.2, 15.2, 1.1], [-18, 15.6, 4.1, 7.6, 0.8], [-18, 30.4, 4, 6.9, 0.85], [-18, -30.4, 4, 6.9, 0.85]]) fit('sign', x, y0, z - 0.1, x + w, y1, z + 0.1, 'steel');
  for (const [z, w] of [[26, 3.4], [18, 2.8]]) beam(boxes, `fit-awning-${fits++}`, [-17.15, 2.25, z], [-18, 3.25, z], w, 0.12, 'concrete', true);

  // Both depots carry their plant on the roof.
  for (const s of [1, -1]) for (const z of [66, 70, 74, 78]) fit('plant', -1.3, 4, s * z - 0.95, 1.28, 4.86, s * z + 0.95, s > 0 ? 'steel' : 'cast');

  // The tower goes on over the third floor: a slab, and the next storey shut behind glass and sheeting.
  fit('tower', 21.3, 13.82, -20.7, 50.6, 14.4, 20.7, 'slab');
  fit('tower', 21.3, 14.4, -20.65, 50.55, 18.96, 20.65, 'glass');
  fit('tower-screen', 20.7, 15, -3.6, 21.3, 24, 3.6, 'steel');
}

// ---------------------------------------------------------------- spawns

const spawnSpots = [[-50, 72], [-30, 74], [-18, 70], [-9, 75], [9, 75], [18, 70], [36, 74], [52, 72]];
const spawns = [];
for (const [x, z] of spawnSpots) spawns.push({ pos: [x, 0.1, z], yawDeg: 0, team: 0 });
for (const [x, z] of spawnSpots) spawns.push({ pos: [x, 0.1, -z], yawDeg: 180, team: 1 });

// ---------------------------------------------------------------- zones (Hold the zone)

// All three sit on the line between the halves, so neither side is nearer, and
// come into play in this order, one per lane: the street under the jib (mechs
// too), the station concourse and the tower's second floor (pilots only).
const zones = [
  { title: 'Avenue', pos: [0, 0, 0], radius: 8, height: 6 },
  { title: 'Station', pos: [-48, 0, 0], radius: 6, height: 5 },
  { title: 'Spire', pos: [45.5, 4.5, 0], radius: 4.5, height: 4 },
];

// ---------------------------------------------------------------- skyline (scenery only)

// Spire Nine above the playable floors: slabs up to 85 m (some bays left open),
// glass on the lower half, then bare columns, the core and the crane.
// The first floor up and its glass are solid (`fit-tower`), so the rest starts above them.
for (let y = 18.9, k = 1; y <= 85; y += 4.5, k++) {
  const open = k % 3 === 2 ? 8 : 0;
  scenery(`spire-floor-${k}`, 21.5, y - 0.5, -20.5, 50.5 - open, y, 20.5, 'slab');
}
for (const s of [1, -1]) {
  scenery(`spire-glass-up-${s}`, 21.3, 18.96, s * 4, 21.5, 58, s * 19.5, 'glass');
  scenery(`spire-glass-side-${s}`, 22, 18.96, s * 20.5, 42, 49, s * 20.7, 'glass');
}
scenery('spire-beam-top', 21.5, 95, -20.5, 50.5, 96, -19.5, 'girder');
scenery('spire-beam-top2', 21.5, 95, 19.5, 50.5, 96, 20.5, 'girder');
// The crane on top of the core: mast, counter-jib and the stump where the jib snapped.
scenery('crane-mast', 34.5, 104, -1.5, 37.5, 130, 1.5, 'girder');
scenery('crane-counterjib', 37.5, 126, -1, 62, 128, 1, 'girder');
scenery('crane-weight', 56, 121, -2, 62, 126, 2, 'concrete-dark');
beam(backdrop, 'crane-stump', [34.5, 127, 0], [20, 122, 0], 1.6, 1.6, 'girder');
scenery('crane-light', 35.5, 130, -0.5, 36.5, 131, 0.5, 'crimson');

// The city around: towers fading into the haze.
{
  let seed = 9;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const tower = (id, x, z, w, d, h, mat) => scenery(id, x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, mat);
  let k = 0;
  // West and east blocks.
  for (const side of [-1, 1]) {
    for (let z = -150; z <= 150; z += 26) {
      const x = side * (90 + rnd() * 70);
      const h = 40 + rnd() * 90;
      tower(`city-${k++}`, x, z + rnd() * 10, 18 + rnd() * 14, 18 + rnd() * 14, h, z > 0 ? 'skyline' : 'skyline-dark');
    }
  }
  // South: the Corps' city, lit.
  for (let x = -160; x <= 160; x += 24) tower(`city-${k++}`, x + rnd() * 8, 120 + rnd() * 60, 20 + rnd() * 10, 20 + rnd() * 10, 50 + rnd() * 110, 'skyline');
  // North: Z.E.R.O's harvester has stripped this side of the city to stumps.
  for (let x = -160; x <= 160; x += 30) tower(`city-${k++}`, x + rnd() * 8, -130 - rnd() * 50, 20 + rnd() * 10, 20 + rnd() * 10, 15 + rnd() * 45, 'skyline-dark');
}
// The harvester: a black wedge leaning over the north skyline, vents glowing.
beam(backdrop, 'harvester-spine', [-40, 20, -170], [40, 110, -150], 34, 26, 'machine');
beam(backdrop, 'harvester-arm1', [-70, 0, -140], [-30, 90, -160], 10, 10, 'machine');
beam(backdrop, 'harvester-arm2', [70, 0, -140], [30, 95, -165], 10, 10, 'machine');
beam(backdrop, 'harvester-arm3', [0, 0, -120], [10, 70, -150], 8, 8, 'machine');
scenery('harvester-vents', -24, 40, -152, 24, 64, -150, 'skyline-machine');
scenery('harvester-vents2', -60, 10, -128, -20, 22, -126, 'skyline-machine');
scenery('harvester-vents3', 20, 6, -112, 52, 16, -110, 'skyline-machine');
// A tower it is eating: black spikes driven into it.
scenery('eaten-tower', -100, 0, -120, -76, 70, -100, 'skyline-dark');
beam(backdrop, 'spike1', [-60, 0, -95], [-88, 60, -110], 4, 4, 'machine');
beam(backdrop, 'spike2', [-120, 10, -90], [-90, 50, -108], 4, 4, 'machine');
// The Corps' line in the south: floodlit blast walls on the horizon.
scenery('corps-wall', -140, 0, 96, 140, 14, 100, 'concrete');
scenery('corps-wall-light', -140, 12, 95.9, 140, 12.4, 96, 'conduit');

// ---------------------------------------------------------------- ambience

// What the map sounds like on its own. The halves differ as the skyline does:
// the Corps' city still runs in the south (traffic, air-raid sirens), the
// harvester drones and groans in the north. Wind blows over all of it, and the
// half-built tower and the fallen jib creak and shed grit near by.
const both = (points) => points.flatMap(([x, y, z]) => [[x, y, z], [x, y, -z]]);
const ambience = [
  { sound: 'amb-wind', gain: 0.2, exposed: true },
  { sound: 'amb-city', gain: 1.7, reach: 20, at: [[-90, 25, 135], [0, 25, 140], [90, 25, 135]] },
  { sound: 'amb-harvester', gain: 0.3, reach: 20, at: [[-30, 45, -152], [30, 45, -152], [-40, 15, -128], [36, 10, -112]] },
  { sound: 'amb-siren', gain: 0.5, reach: 40, every: [35, 80], at: [[-130, 40, 150], [40, 50, 175], [150, 40, 110]] },
  { sound: 'amb-groan', gain: 1, reach: 30, every: [18, 40], pitch: [0.4, 0.55], at: [[-20, 60, -150], [20, 60, -150], [-70, 30, -105]] },
  { sound: 'amb-rumble', gain: 0.8, reach: 40, every: [25, 60], pitch: [0.75, 1], at: [[-180, 20, -60], [180, 20, 40], [-150, 20, 170], [120, 20, -175]] },
  // The jib on its truck, the scaffold and the broken ends of the rail deck.
  { sound: 'amb-creak', gain: 0.5, range: 40, every: [10, 25], pitch: [0.6, 0.85], at: [[0, 3, 0], [12, 6, 0], [22, 10, 0], ...both([[52, 6, 12], [-49, 7.5, 20]])] },
  // Grit off the tower's open floors and the deck's broken ends.
  { sound: 'amb-debris', gain: 0.4, range: 30, every: [8, 20], at: both([[22, 9, 10], [50, 9, 5], [-49, 7.5, 20], [-49, 7.5, 28]]) },
];

const map = {
  name: 'spire-nine',
  title: 'Spire Nine',
  units: 'meters, Y up. pos = box center, size = full extents, rot = euler XYZ degrees. Generated by tools/maps/spire-nine.mjs: edit that, not this file.',
  env: {
    skyTop: '#0a0f1e',
    skyMid: '#2a3552',
    skyHorizon: '#c26a46',
    fog: '#5a5662',
    fogDensity: 0.0038,
    sunColor: '#ffcaa0',
    sunIntensity: 2.5,
    sunDir: [-70, 42, 30],
    hemiSky: '#9db3d8',
    hemiGround: '#363436',
    hemiIntensity: 3.1,
  },
  spawns,
  zones,
  boxes,
  backdrop,
  ambience,
};

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../../data/maps/spire-nine.json');
writeFileSync(out, JSON.stringify(map, null, 1) + '\n');
console.log(`spire-nine: ${boxes.length} solid boxes, ${backdrop.length} scenery boxes, ${spawns.length} spawns -> ${out}`);
