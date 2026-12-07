# Plan: the new Spire Nine look in the game

The look target is approved: the refined map, the concrete Z.E.R.O spawn and the
"ZERO-CASUALTY ENGAGEMENT & REMOTE OPERATIONS" sign (`concepts/map.html`, images
in `concepts/shots/map/`). This is how it gets from the preview into the game.
Parts 1 and 2 are built (numbers in the README, "The new look").

**In short.** The picture can move over nearly as it is. Three things cannot:
it is too heavy for most computers, it only lights the map (not pilots, mechs or
effects), and some of its new walls have no collision. The work is eight parts.
Each one leaves the game playable, and players keep today's look until part 8
(part 3 adds a few plain blocks to it).

## Where we stand, measured

Graphics card time per frame at 1600×900 on this PC (RTX 4070 Ti, GPU timers):

| | Game today | New look |
|---|---|---|
| Time per frame | 0.8 ms typical, 2.2 ms in the busiest 5% (first-person view in a bot match) | 3.0 to 6.3 ms over the nine views, **without** pilots, mechs or effects |
| At 2560×1440 | not measured | 5.2 to 8.4 ms (three views) |
| Triangles drawn | 66,000 to 73,000 | 1.35 to 1.7 million (the map, and again for the reflections) |
| Draw calls | 283 to 315 | 126 to 181, map only |
| Graphics memory | not measured | about 800 MB (worked out from texture sizes) |
| Load | a few seconds | 26 s on the first visit (cold server and shader cache), 3.5 s once cached |

Where the new look's time goes in a heavy view: drawing the map 2 to 3 ms, lit
fog 1.2 to 1.5 ms, reflections 0.5 to 0.9 ms, everything else in the post chain
under 0.5 ms. These numbers move by up to a third between runs, because the card
changes its clock speed; every check below compares like with like.

**What that means elsewhere (estimates, only this PC was measured):** a GTX 1660
class card is about 4 times slower than this one, laptop graphics about 15
times. As it stands, the new look would run at roughly 35 fps at 1080p on the
first and 10 fps on the second.

## What the result has to hold

| Setting | Meant for | Budget on this PC, whole game, 1920×1080 | What it draws |
|---|---|---|---|
| High | GTX 1660 class and up, 60 fps | 4.0 ms | Everything in the preview, lighter |
| Medium | GTX 1050 Ti class, 60 fps | 2.5 ms | No planar reflections, half the fog steps, 512 px surfaces, 2× edge smoothing |
| Low | Laptop graphics, 60 fps with auto resolution | 1.5 ms of card time | No reflections, plain distance fog, no contact shade, no edge smoothing beyond FXAA, simple surface shader |

Every setting keeps the same walls, the same baked light and the same signs, so
nobody sees an enemy earlier or later because of it.

Low's budget was 1.0 ms for the whole game. In part 6 the processor alone took 2.1 ms
(bots, physics, the match), which drawing less cannot change, so since then Low counts
the card's time only and the processor is watched apart.

Other limits: 400,000 triangles in the main view and 100,000 in the reflection;
at most 380 MB of graphics memory on High and 150 MB on Low (350 and 120 until the
heavier suits came in, part 6); at most 15 MB added
to the download; under 10 s from opening the page to a working start screen on a
first visit.

Per character, so that new suits and frames fit (added in part 6, after the heavier
suits came in; what they are now in brackets):

| | Triangles near / middle / far | Draws near / far | Shadow casters | Graphics memory |
|---|---|---|---|---|
| Pilot | 110k / 50k / 12k (Corps 103k / 46k / 10k, Z.E.R.O 91k / 35k / 9k) | 35 / 12 (33 / 10) | 25 (25) | 6 MB for all levels (Corps 5.5, Z.E.R.O 3.9) |
| Mech | 8k, one level (4.4k to 5.9k) | 30 (25 to 30) | 14 (12 to 14) | |

Near is under 8 m, far past 24 m. Markings shared by every suit come on top (5.6 MB).
A pilot is mostly its arm gun in draws: 24 moving parts, one merged copy when far.

## Decisions for you

1. **How slow a computer must still run it?** My recommendation is the table
   above: laptop graphics on Low. If only gaming PCs matter, Low can go and part
   6 gets about a third shorter.
2. **The Z.E.R.O overhangs.** The new building leans up to 2.9 m out over the
   avenue from 7 m up, which a pilot with the jet pack can reach. Today nothing
   is solid there, and the Corps side has no matching shape. My recommendation:
   make it solid in the north, with undersides too steep to stand on, and
   measure the sides over bot matches. If the balance moves, pull the overhangs
   in. The other choice is a matching shape on the Corps wall, which changes a
   look you approved.
3. **The old look.** My recommendation: delete it for Spire Nine once the new
   one passes part 8. The gym keeps it.

I will use the recommendations unless you say otherwise.

## The parts

### 1. The picture pipeline (large)

Today the game draws straight to the screen. The new look draws to a high-range
picture first, then adds contact shade, fog, bloom and grading.

- New `render/pipeline.ts`, from the preview's `post.ts`. Order: solid things,
  contact shade and fog, then glass and particles, then the first-person arm or
  the cockpit, then bloom and grading. The order matters: in the preview, fog
  goes on last, which would paint it over the arm and over smoke close by.
- Tone mapping moves out of every material into the last step. The sun is about
  four times stronger in the new light, so muzzle flashes, tracers, sparks, fire,
  lasers and suit lights are all re-tuned against it.
- The viewers (suits, mechs, effects, deaths) and the hangar stay on today's path.
- A new look switch, `?look=new`, until part 8.

*Done when:* the old map through the new pipeline matches today's picture on nine
fixed views, the arm, scope, cockpits and hit splatter sit right, and resizing or
auto resolution does not hitch.

### 2. The map's shapes (large)

- The building code moves to `render/world/spireNine/`, reading the boxes by id
  from `data/maps/spire-nine.json` as it does now. Other maps use `mapMesh.ts`.
- Cuts: far and high detail gets a light version per 20 m block; repeated props
  (lamps, crates, cars, railings, vents) become instances; blocks that cannot be
  seen from where you stand are skipped using a small table made offline; the
  reflection draws the light version only.
- The seeded generator stays private to the map, so scatter is the same for
  everyone and never touches the match's own randomness.

*Done when:* under 400,000 triangles in the worst of the nine views, with the
pictures still matching the approved ones.

*Done:* 310,000 in the worst view and 99,000 in its reflection; the pictures
differ from the approved ones by 2.3 to 4.7 of 255 on average. The table of what can be
seen saves only 1% to 2% (the map is open), so the levels of detail carry the cut.

### 3. Solid where it looks solid (medium)

- A fit check in the test suite: cast rays from everywhere a pilot or mech can
  stand or fly, and compare the first thing seen with the first thing hit.
  Anything more than 0.4 m apart fails, except leaves, cables and lights.
- `tools/maps/spire-nine.mjs` gets the missing boxes: Z.E.R.O's overhangs and
  storeys above 15 m, the yard's overhangs, and whatever else the check finds.
  Never by hand in the JSON.
- Leaves, smoke and hanging cloth must not hide a pilot at fighting height: that
  would be cover nothing can shoot through or bots can see past.
- Surface kinds for footsteps and impacts: `data/maps` box materials decide the
  sound, so new concrete in the north stops sounding like metal.
- Collision is the same for everyone, so these boxes reach the old look too: until
  part 8 it draws them as plain blocks. It is the one change players see early.
- Mech call-in spots, bot routes and the sight rules are re-tested.

*Done when:* the fit check, all map tests and the netcode tests pass, and 48 bot
matches show the sides within today's range (Corps 44 to 50%).

*Done:* one miss in three million rays (126,117 in one million at the start), all
tests pass, and Corps won 44% of 48 matches. Over 240 matches it is 43%, against
41% on the map before: the overhangs stay. Z.E.R.O's lead was there before and is
more than chance. Two exceptions to the fit rule: the closed sky over Z.E.R.O's roofs
and the tower, and the middle of the jib's lattice. A ray only counts as a miss
where somebody could be between the two surfaces.

### 4. Light, baked ahead (medium)

- The bounce light is traced on the player's card at load today. A new
  `pnpm bake:spire-nine` does it once and stores it; the game only loads it.
  Half-precision raw data is 29 MB, so it is packed to about 6 to 8 MB.
- The sun's shadow: 8192×4352 today, about 285 MB with a colour buffer nothing
  reads. Drop that buffer, use 4096 and 16 bits (about 18 MB), still drawn once.
- Surface textures (200 MB uncompressed) become GPU-compressed, a quarter of the
  memory, and the sign picture (89 MB) likewise. This also removes the slowest
  part of the first load, painting them.
- Fails safe: if a file is missing or the card cannot read it, the map uses plain
  sky light and the game still starts.
- A test fails when the map or its building code changed after the last bake.

*Done when:* load and memory are inside the limits and the nine views match.

*Done:* 13.9 MB added to the download (13.85 MB of files, 88 KB of code; limit 15).
First visit 4.2 s from this PC, 6.0 to 6.5 s at 50 Mbit and 8.5 s at 25 Mbit (26 s
before; limit 10). 334 MB of graphics memory on High and 112 MB on Low (limits 350
and 120; Medium 229), for the whole game at 1920 × 1080, not counting the browser's
own copies of the finished picture. The nine views differ by 2.4 to 3.0 of 255, mostly
grain. All on the RTX 4070 Ti; no laptop yet. Two things beyond the list: every shader
of the map is compiled once instead of up to three times, and the pictures of light
are kept in 4 bytes a pixel instead of 8, without which High was 398 MB.

### 5. Pilots, mechs and effects in that light (large)

This is what makes it look like one game, and it is the part the preview never
showed.

- The game's standard materials read the same baked light, sun and sky as the
  walls. A pilot walking into the Transit Hall goes warm, and under the Z.E.R.O
  visor cold with red.
- Moving things cast shadows with a second, small shadow map that follows the
  player (1024 to 2048), on top of the fixed one. On Low they keep a soft blob.
- The arm, scope, cockpits, ragdolls, gore, wounds, wrecks, shield and cloak each
  get checked by eye. Smoke and dust take their light from the bake.
- Muzzle flashes and fires still light the walls: a few moving lights the surface
  shader reads (eight at most).
- Bullet holes, scorches and blood must sit on the new surfaces, not float or
  sink; part 3's fit check is what makes that possible.

*Done when:* a set of fixed shots (each suit, frame and effect, in sun, shade,
indoors and both yards) has been looked at and looks right, and no effect is
invisible or blown out.

*Done:* looked at on High in five places (sun, shade, hall, both yards), with a
smaller set on Medium and Low; nothing invisible or blown out. Wrecks had to be
toned down (they glowed like clay) and Low's dark spots made darker. Marks move onto
the drawn surface by up to 40 cm: before, a quarter of them would have been buried.
Seven moving lamps of the eight allowed. Frame times with nobody about are part 4's
(High 2.6 to 3.4 ms); with six pilots and six mechs in view High 2.9 to 3.5, Medium
2.6 and Low 2.2, over budget on Medium and Low, which is part 6's. Memory 334, 229 and
113 MB. All on the RTX 4070 Ti.

### 6. Speed (medium)

- The three settings from the table, plus auto resolution as today.
- Worst case measured in a full match: eight pilots, mechs, blasts and smoke,
  with the 99th percentile and the worst frame, not only the average.
- Fog at a quarter of the pixels; reflections only when wet ground is in view.
- All shaders compiled behind the start screen. First-visit compile time is the
  biggest unknown: if it is over 5 s, the start screen comes up before it is done.

*Done when:* the budgets hold on this PC, and the game has run on at least one
weaker computer. **I only have this one: somebody has to run the last check.**

*Done, in part:* `pnpm perf:spire-nine` plays the worst case (eight pilots, seven
mechs, a blast every 1.5 s, the player's own mech) and reports the mean, the 99th
percentile and the worst frame. On the RTX 4070 Ti, whole game, over several runs:
High 3.1 to 4.0 ms (budget 4.0), Medium 2.6 to 3.5 (2.5), Low 2.3 to 2.8 of which the
card 2.0 to 2.6 (1.5 of card time); 99% of frames under 4.6 to 6.0, 4.4 to 5.2 and 4.3
to 4.6 ms. Before, with the new suits: 4.04, 3.52 and 2.93. Low stays over: its
processor alone takes 2.0 ms, so its budget is now card time, and that is still over.
Fog marches only through the steam it crosses (2.0 to 0.8 ms on High),
reflections only with wet ground in view, Low has a lighter map shader with the same
walls, light and signs, far pilots one gun draw, Low pilots no finer than the middle
level, suits a sixth of their memory. Everything is drawn once behind the start
screen; no shader is made in the match. Two card stalls of 28 to 40 ms remain in most
runs, on every setting: just after the first wound and the player's first death. They
are first-time costs (a second match in the same page has none), but no new shader,
shader version, picture or vertex layout is drawn then; cause not found. Memory 365,
259 and 138 MB in the match, under the new limits of 380 and 150. First visit 9.0 to
9.3 s on a 25 Mbit line (4.7 to 5.2 from this PC, 6.8 to 7.4 at 50 Mbit): the match
behind the start screen leaves pilots and mechs out until every shader is done, and
the suit's shader is started on as soon as the map is in. Not run on a weaker computer yet.

### 7. Fair and readable (medium)

A richer picture hides people better. This part makes sure it does not.

- Both sides' pilots and mechs stand out from every background at 10, 25, 50 and
  75 m, checked as a measured contrast in fixed shots, under colour-blind
  simulation, and on all three settings.
- The drop ring, lasers, tracers, shield, cloak shimmer and hit marks read
  against neon and wet ground. Where something loses, the map dims, not the enemy.
- HUD text keeps its contrast over bright signs and sky.
- Signs and screens: no strobing, and "Reduce motion" calms flicker and scroll.
- Fog never hides a pilot at a range where bots can see them.

*Done when:* the contrast table is filled and passes, and you have played a match.

*Done, in part:* `pnpm read:spire-nine` measures each side's pilot and mech at 10 to
75 m from ten spots, per pixel, as everyone and each colour-blind eye sees it, on each
setting. Worst eye, before → after (under 5 is lost; from about 6.5 plain):

| Graphics | 10 m | 25 m | 50 m | 75 m |
| --- | --- | --- | --- | --- |
| High | 11.5 → 14.1 | 5.1 → 8.5 | 3.1 → 8.2 | 1.8 → 10.6 |
| Medium | 12.7 → 11.4 | 5.0 → 8.4 | 3.1 → 8.2 | 2.1 → 11.0 |
| Low | 14.2 → 14.9 | 6.1 → 6.9 | 5.5 → 6.9 | 4.1 → 14.2 |

Pilots and mechs take less of the fog than the map behind them (the fog to the power
0.3), which fixed the far ones. Lasers, tracers and shields read; the shield and the
landing zone are whiter than their side's colour for red-blind eyes (zone 3 → 8);
a cloak stays faint as meant (2.5 to 9). Bullet holes and craters have light chips
round a dark hole: craters read at 8 m, holes only up close; further off, the sparks.
HUD lines are 4.6:1 or more over white. Nothing flashes over three times a second, and
Reduce motion holds signs and slows screens. Left: a match played.

### 8. Switch over (small)

- The new look becomes the default; today's look for Spire Nine goes.
- Error cards tested on purpose: failed bake file, lost graphics card, a card
  without the needed features.
- README (map, look, performance, stand-ins, roadmap), and the concept page goes
  or stays as a dev page.
- Full check: tests, type check, build, balance run, online with two tabs through
  the lag simulator.

*Done when:* all of that passes and you say it ships.

*Done, in part:* Spire Nine is always drawn in the new look; the old one is gone from
`mapMesh.ts`, which now draws only the test map's grid. Error cards, each tried on
purpose in a browser: a card that cannot draw in high range (`?fail=graphics`) gets
"This graphics card cannot draw Spire Nine" with the test map to play instead; a lost
picture (`?fail=lost`, on both maps) gets the reload card; light, surfaces or signs that
did not download (`?bake=`) leave the map plainer and the menu says which. Type check,
build, 24 bot matches and every test pass but one: the check that the bake is of the
map as it is now gives other prints on this cloud machine than on the PC that baked,
already at the commit that baked, so it is the machine, not the map; it is to be run
on that PC. Online with two tabs through the lag simulator joined and played on the test
map; on Spire Nine the cloud machine draws in software too slowly to greet the server
in time, so that run is left for a real PC. The concept page stays as a dev page (it is
not in the build).

## Order and size

```
1 pipeline ──> 5 light on characters ──> 6 speed ──> 7 readable ──> 8 switch
2 shapes ────> 3 solid ─┘                  ^
     └───────> 4 baked light ──────────────┘
```

Parts 1 and 2 do not depend on each other, and part 1 goes first because it
carries the most risk. Parts 2 and 5 are the longest. Each part is one branch and
one commit set, with before and after pictures of the nine views.

## What can go wrong

| Risk | Sign of it | What we do |
|---|---|---|
| First visit compiles shaders for many seconds | 26 s seen on a cold start | Baked files remove the texture and light shaders; split the surface shader into smaller ones; measure in part 1, not in part 6 |
| Cards run out of texture slots (16 in WebGL) | The surface shader already uses 9, and standard materials add their own | Pack the four bounce-light volumes into two |
| Everything the game glows or flashes looks wrong in the new range | Part 1's first pictures | Re-tune in one table of brightness values, not material by material |
| Low still looks poor without fog and reflections | Part 6 pictures | Put more into the bake and the textures: they cost nothing per frame |
| Overhangs shift the balance between sides | Bot matches in part 3 | Pull them in (decision 2) |
| The look drifts while being made cheaper | The nine views | Every part compares against the approved images |

## Left out on purpose

Weather and time of day, destructible pieces, new sound, the gym's look, touch
and phones (the game has no touch controls), and any change to the layout or the
rules beyond the missing collision.
