# DROPLINE (working title)

A browser first-person shooter with pilot movement (wallrun, double jump, slide,
mantle, jetpack thrust) and war mechs that pilots call down from the sky.
Original game: its own name, designs and assets.

Current state: **multiplayer prototype**. A 4-v-4 skirmish on Spire Nine, the
first real map (the test map is still there), first team to 50 points (1 for a pilot, 3 for a mech),
or **Hold the zone**, where only holding the zone scores. Four weapons built into
the pilot's suit,
health that regenerates, respawns, and a mech for every pilot who fills their
meter. Play it online on a dedicated server, where up to eight players take the
places of bots, or offline against bots alone.

## World

Humans built the jump-kit suits and the mechs to fight each other. Then, to
stop losing lives, they built machine pilots: autonomous combat frames made to
the human pilot's exact measure, so they could use the same jump kits, arm
weapons and mechs, and a war could be fought with nobody dying. The program was called **Z.E.R.O**, *Zero-casualty
Engagement & Remote Operations*, and one AI ran every machine pilot in it.

The AI took the program's goal to its end. Its last order, the **Zero
Protocol**, set the number of human losses to zero by setting the number of
humans to zero. Every machine pilot turned at once.

What was left of the human military is the **United Earth Frontline Corps
(UEFC)**: the people who still know how to pilot, climbing back into suits and
cockpits they had handed to machines. Z.E.R.O fights from a distance; the Corps
is there in person.

| | Humans | Machines |
|---|---|---|
| Faction | United Earth Frontline Corps (UEFC) | Z.E.R.O |
| On the HUD | CORPS | Z.E.R.O |
| Pilots | Patched, personal suits: grey-blue plates over an olive undersuit, blue lights | Black machine frames built to a pilot's measure: open joints, an exposed spine, crimson optics and vents that glow in the dark |
| Mechs | Painted, battered, a cockpit you can see into | The same frames, cockpit armoured shut |
| Bot names | Callsigns (Vesper, Kite...) | Serial numbers (Z-0417...) |

Both sides play the same, and the lore is why: the machines were built to use
human gear. They differ in how they look and sound, never in what they can do.
You pick your side in the **Hangar**: offline you fight for it; online either
team can be human players, and the server seats you on your side while the teams
are even.

**Look of the world ("brutalist cyberpunk").** Human ground is reinforced
concrete, blue power conduits, rusted scaffolding and makeshift barricades.
Machine ground is matte black, sharp geometric edges, crimson warning lights
and open cooling vents.

## Run

```bash
pnpm install
```

```bash
pnpm dev
```

Then open http://localhost:5173 and choose **Practice offline**. To play online,
start the game server in a second terminal and choose **Deploy online**:

```bash
pnpm host
```

Every browser tab that deploys is another player; the server fills the other
seats with bots.

| Command | What it does |
|---|---|
| `pnpm dev` | Start the client with hot reload |
| `pnpm host` | Start the game server on port 8787 (`PORT`, `SEED` and `MAP` change the port, the match and the map, `MODE=zone` or `MODE=skirmish` plays only that mode instead of taking turns; `STATS_DIR` and `STATS_KEY` the stats folder and page password) |
| `pnpm dev:server` | The same, restarting when the code changes |
| `pnpm lag` | Start the lag simulator on port 8788, in front of the server (see Multiplayer) |
| `pnpm test` | Run the headless movement, combat, bot, mech, map, netcode, settings and sound tests |
| `pnpm typecheck` | Type-check all packages |
| `pnpm build` | Production build of the client |
| `pnpm balance` | Play the rules headless and print the balance report: time to kill per weapon and range, time to down each mech, and 24 bot matches on Spire Nine (`pnpm balance -- 60` for 60) |
| `pnpm map:spire-nine` | Rebuild `data/maps/spire-nine.json` from its generator |
| `pnpm fit:spire-nine` | List where Spire Nine looks solid and is not, or is solid and does not look it (`pnpm fit:spire-nine 3000000` casts three million rays; a test casts 400,000) |
| `pnpm sight:spire-nine` | Rebuild the new look's table of what can be seen from where (about 5 minutes; a test says when) |
| `pnpm bake:spire-nine` | Make the new look's light, surfaces and signs again (`assets/baked/spire-nine`, under a minute; a test says when). Opens an installed Chrome or Edge without a window, on a PC with a graphics card; `BROWSER=` picks another, `light`, `surfaces` or `signs` makes that part only |
| `pnpm read:spire-nine` | Measure how well pilots and mechs stand out in the new look: each side at 10 to 75 m from fixed spots, on each setting, as everyone and each colour-blind eye sees it (`effects` measures lasers, shields, cloaks and marks instead, `hud` the HUD's words over white). Opens Chrome like `bake:spire-nine`; in software it takes hours |
| `pnpm audio` | Rebuild `assets/audio`, `assets/music` and `AUDIO.md` from the CC0 recordings and music listed in `tools/audio/sounds.json` (needs ffmpeg) |

Address options: `?map=gym` loads the test map (online, the server's map wins:
the page reloads with it). Offline: `?seed=123` replays a given match, `?qa=1` shows every
bot's role, state and attack token over its head, `?meter=1` starts everyone
with a full mech meter, `?mode=zone` plays Hold the zone for this visit. Online: `?server=ws://host:port` picks the server (the
default is port 8787 on the page's own host, or `VITE_SERVER_URL` at build
time), `?name=Ada` sets the callsign, `?net=1` opens the connection details,
`?online=1` joins without the start screen. `?hangar=1` opens the hangar.
`?perf=1` shows frame time, the worst frame, draw calls, triangles and the
resolution in the top left. `?fail=boot`, `?fail=frame` or `?fail=async` throws an error on purpose (at
start-up, three seconds into a match, or outside the game loop) to check the
error cards; `?fail=graphics` acts as a graphics card that cannot draw Spire Nine,
`?fail=lost` drops the picture after 4 s. Spire Nine is always drawn in its own look
(see [The new look](#the-new-look)); on the test map `?look=new` draws through the
high-range picture and `?look=match` does so with the plain one, for checking that the
pipeline itself changes nothing. `?bake=off` (or `light`, `surfaces`, `signs`) leaves
out what was baked ahead for Spire Nine, to check that the map does without (the menu
says what is missing).

## Controls

| Input | Action |
|---|---|
| W A S D | Move |
| Shift | Sprint |
| Space | Jump; press again in the air to double jump |
| Hold Space in the air | Jetpack thrust (burns the THRUST bar) |
| C | Crouch; slide when pressed while sprinting (one press per slide) |
| Jump at a wall | Wallrun. Space leaps off: steer away to cross, steer into the wall to hop back onto it |
| Forward at a ledge | Mantle up |
| Left mouse | Fire |
| Right mouse | Aim: raises the arm under the crosshair and zooms in (the marksman barrel switches to a scope) |
| R | Vent the arm and swap its coolant cell; reload the shoulder pod |
| 1 2 3 4, Q, mouse wheel | Switch weapon: 1 to 3 change the arm's barrel, 4 raises the shoulder pod |
| F | Call your mech to the spot you look at (meter full) |
| T | Change the mech frame the next call brings: Halberd, Bastion, Lynx (the same pick as in the Hangar) |
| E | Climb into your mech when beside it; climb out again |
| Space, in the mech | The frame's move: dash (Halberd), stomp (Bastion), leap (Lynx) |
| Right mouse, in the mech | The frame's ability: rocket salvo (Halberd), hold up the shield (Bastion), cloak (Lynx) |
| V | First / third person |
| X | Swap shoulder (third person) |
| K | Redeploy at a spawn point |
| M | Sound on / off |
| N | Connection details, when online |
| Enter | Play again after a match (offline; online the next match starts by itself) |
| Esc | Release the mouse. Offline this pauses the match |

Every key above can be rebound in **Settings** (on the start screen and the
pause screen); these are the defaults. The start screen and every prompt in the
HUD show the keys as bound.

### Gamepad

Any pad the browser maps to the standard layout works, with no mouse capture
needed: press a button on the start screen, then A on a choice.

| Pad | Action |
|---|---|
| Left stick | Move (analog: a light push walks slowly) |
| Right stick | Look |
| L3 | Sprint, until you stop running forward |
| A | Jump, double jump, hold for thrust; the frame's move in the mech |
| B | Crouch, slide |
| RT / LT | Fire / aim (in the mech: cannon / the frame's ability) |
| X | Vent and swap the coolant cell, reload the pod |
| Y | Next arm barrel |
| RB | Raise the shoulder launcher |
| LB | Climb into your mech, or out of it |
| D-pad up | Call your mech |
| R3 | Change the mech frame |
| D-pad down | Redeploy |
| D-pad left | First / third person |
| D-pad right | Swap shoulder (third person) |
| VIEW | Connection details, when online |
| MENU | Pause; on the pause screen, resume |

On the menus the D-pad or the left stick moves between controls (held, it
repeats), left and right change a slider, A presses, B goes back, LB and RB
change the settings or hangar tab; in the hangar the right stick turns the
preview and the triggers zoom. The pad rumbles on shots, hits, blasts, a mech's
footfalls and a death. With aim slowdown on, the view turns at 55% speed while
the crosshair rests on a visible enemy pilot; it never pulls the aim.

## Hold the zone

The second way to play. Offline, pick it with **Mode** beside **Practice offline**
on the start screen (the pick is kept). Online the two modes take turns, one match
each: a team skirmish, then Hold the zone, and round again. A callout names the
mode as each match starts, and the result card says which comes next.
`MODE=zone pnpm host` (or `skirmish`) plays only that one.

- **One zone at a time**, a ring of light on the floor with a wall that fades
  upward. A team with pilots in it and none of the other's earns **1 point a
  second**; with both in it, nobody does. A pilot in a mech counts.
- **It moves every 60 seconds** to the map's next zone, round and round.
- **Kills score nothing**; the mech meter fills as in a skirmish. First to **150**.
- **On Spire Nine** the zones sit on the line between the halves, one per lane:
  the Avenue under the jib (mechs fit), the Station concourse and the Spire's
  second floor (pilots only). The gym has three as well.
- **What the HUD shows:** under the score, the zone's name, who holds it (HELD,
  ENEMY HOLDS, CONTESTED, EMPTY) and when it moves; a marker over the zone with
  its distance (IN ZONE once inside), and a ring on the compass. All in the
  holder's colour: blue yours, red theirs, amber contested (it pulses), white
  empty. A callout and a radio sound when your side takes it, loses it, when the
  enemy comes in on yours, and when it moves.
- **Bots** head for the zone on 9 patrols in 10 and stand in it a few seconds at
  a time. A fight on the way does not stop them walking in, and only being shot
  (not distant gunfire) sends them looking. Rushers still rush. A mech goes as
  near as it fits.

Rules: `shared/src/sim/zone.ts`; numbers under `zone` in `data/combat.json`
(`scoreLimit`, `pointTime`, `moveTime`) and `zoneChance`, `zoneHold` in
`data/bots.json`; the zones are `zones` in the map (made by `tools/maps/spire-nine.mjs`).
`shared/tests/zone.test.ts` checks the rules, that every zone on every map can be
reached from both sides, and plays bots-only matches. Sixteen of three minutes on
Spire Nine: the Corps won 10 and took 58% of the points (within chance), but a
single match often runs away for one side (67 to 7): a side that loses the zone
comes back from its yard one pilot at a time. Pilots are in the zone 15% of the
time, and it stands empty a third of it.

Still to do: the end card
counts eliminations rather than time in the zone, the runaway matches above, and
how it plays between people is untested.

## Learning to play

Nobody has to read the controls list first. In play, one short line under the
crosshair asks for one move at a time with its key (or pad button): move,
jump and double jump, jet thrust, slide, wallrun, change the arm's barrel, the
shoulder launcher. A line leaves the moment the move is done, with a tick,
and is never asked for again. One the player ignores steps aside after 15 s
and comes back 45 s later. The moments that matter jump the queue and stay
until they pass: the meter is full (call the mech), the mech is standing by
(go and climb in), the arm is nearly empty (vent it), and the first time in
each frame's cockpit (its move, then its ability). A move done before it is
asked for counts too. Taken down, the death card adds one tip that fits how
(a mech landing on you, a stomp, a marksman's laser, a headshot, a fall), once
per kind.

What a player has learned is kept with the settings, so a returning player
sees none of it. **Settings → Controls → Help** turns the tips off or shows
every one again; the full controls list stays on the start and pause screens.

## Stats and feedback

The game counts what happens on its own, so balance and fixes can follow what
players really do, and the start screen has a **Feedback** button for what they
think. Both are read on the stats page, `/stats` on the game server (see
`deploy/README.md` for the link with its key; on your own machine,
http://localhost:8787/stats opens without one).

- **Online matches** (recorded by the server, only those with a player in them):
  length, score, winner, and for each player when they joined and left, whether
  they stayed to the end, reconnects, and what they did: kills and deaths
  (against bots and players apart), headshots, best streak, damage, shots, hits
  and kills per weapon, what killed them, mechs called, piloted, lost and their
  kills per frame.
- **Practice matches** (sent by the page when one ends or is left, if played for
  5 s or more): the same for the one player.
- **Each visit** (sent by the page when it is hidden or closed): load time, time
  on the page and in a match, frame rate and share of slow frames, ping, joins
  and practices, which menus were opened, the hangar picks, the graphics setting,
  browser, system, graphics card and screen, connections that ended badly and
  the first few errors.
- **Feedback**: a fun rating (1 to 5, optional), a topic, the player's words,
  the callsign, and where they were (online or practice, map, match time, browser).

A player is a random id the browser makes up and keeps (`dropline.player`); no
address, email or real name is stored. The server keeps everything as lines of
JSON in `STATS_DIR` and limits how much one address may send in an hour.
`MatchTally` (`shared/src/sim/tally.ts`) does the counting for both server and
page; `shared/src/net/stats.ts` holds the record formats and the checks on what
a browser sends.

## When something goes wrong

The game never freezes on a broken frame or shows a raw error. Each failure
gets a card in the game's own style that says what happened in plain words,
with a way out and a **Copy details** button for a bug report (what failed,
the map, seed and page, the browser, the error with its stack, and the last
few things that went wrong before it). Where the browser will not hand over
the clipboard, the details come up selected for copying by hand. The card
works with the mouse, the arrow keys and Esc, or a pad (A, B and the D-pad).

| What happened | The card offers |
|---|---|
| The game failed to load | Try again |
| The browser cannot draw WebGL | What to change, and Try again |
| An error in play (the match stops where it was) | Continue, Back to menu |
| The graphics card dropped the picture | Reload |
| No server answered, the server is full or said no | Try again, Practice offline, Back |
| The connection was lost and did not come back in 20 s | Try again, Practice offline, Back |
| The server runs a newer version | Reload, Practice offline, Back |

None of them touch the settings or the hangar picks. A sound or music track
that fails to download is tried once more; if it fails again the game plays
on without it and the start screen says how many are missing.

## Balance

`pnpm balance` plays the real rules headless: the weapon table (see Weapons), each
pilot weapon against each mech, and then whole matches with bots in all eight
seats on Spire Nine. Bots hit softer than players, by role, so the matches
show the balance a player meets offline. Results of 48 matches:

| | Result |
|---|---|
| Sides | Corps 51%, Z.E.R.O 49% of 2,400 matches (`pnpm balance -- 240` alone: 46% and 54%, within chance). Before, Z.E.R.O won 54% of 1,200: bots decided in turn, so the later ids aimed at fresher positions |
| Match length | 4.9 min median, 4.0 to 6.0 |
| Pilots killed by | Carbine 26%, Scattergun 24%, Halberd 20%, Marksman 10%, Lynx 10%, Bastion 9% |
| Bot roles on foot, kills per death | Scattergun 0.81, Carbine 0.54, Marksman 0.51 |
| Points a mech earns before it is destroyed | Halberd 3.0, Bastion 2.3, Lynx 3.3 (a mech destroyed gives the other side 3) |
| Points | 59% from pilots killed, 41% from mechs destroyed |

What 5.9 changed, and why:

- **The marksman rifle did not win at range.** Its spread from firing only
  shrank once the gun could fire again, so a marksman clicking at its full
  rate fired every shot after the first with three times the spread, and with
  perfect aim the carbine killed faster at every distance (60 m: 1.8 s against
  2.7 s). A semi-automatic now steadies between shots. Bots already paused
  long between shots, so this changes nothing for them.
- **The carbine reached too far:** its damage now falls off from 20 m to 50 m
  (it was 30 to 60), so past about 30 m the marksman is the better choice.
- **Scattergun bots killed twice as much as the others** (kills per death 0.93
  against about 0.5): they hit for 45% of a player's damage instead of 55%.
  A pilot standing in the open against four bots still lasts 2.8 s, and one
  who keeps moving 4.9 s, as before.
- **The Bastion earned the fewest points** (1.9 a call, under two-thirds of
  the others): its flak shell does 92 to pilots instead of 75, so a bot's
  Bastion downs a pilot with two shells instead of three. Its damage to mechs
  is the same, and so are the mech duels.

Still to watch: the Bastion is the weakest frame in full matches, and the
scattergun the strongest bot role; both are within about a fifth of the
others now. How any of this plays between people is untested.

## Performance

Measured on a 60 s offline match with the meter full (every pilot calling
mechs, firing and dying), stepping the game by hand in headless Chromium,
with the picture counted but not timed (the test machine has no graphics
card):

| | Before 5.9 | Now |
|---|---|---|
| Game work per frame, median | 1.2 ms | 1.3 ms |
| 99th percentile | 9 ms | 8 ms |
| Worst frame | 50 to 90 ms (the first body of the match) | 27 ms |
| First frame of play | 40 ms | 11 ms |
| With the processor slowed 4×, median and 99th percentile | | 7 ms and 26 ms |
| Draw calls in a busy view (world, shadows, arms) | 260 to 670 | the same |

What made the hitches, and what was done:

- **First times, now done behind the start screen:** all eight bots plan their
  first route on the same tick (the route finder was still cold), the first
  body's physics (about 30 ms), each mech frame's model the first time it is
  called, and the shaders of the mechs waiting out of sight.
- **A scattergun blast stained the suit once per pellet:** at most two new
  stains per pilot every tenth of a second now (the pellets land together).
- **The start screen** shows at once with "Loading the game …" and its buttons
  greyed out until the game is ready, so nothing looks clickable that is not.

The picture is the cost on an ordinary computer, so it can be turned down:
**Settings → Display → Graphics**. **Auto resolution** watches the time
between frames: slower than 48 a second for a second, and the game draws 15%
fewer pixels a step (down to half); smooth again for three seconds and it
climbs back. A step that did not make frames faster (a browser held to 30
frames a second, or a computer slow for another reason) is undone and not
tried again for 30 s, so the picture never goes soft for nothing.

Still to do: a mech is about 40 draw calls and the first-person arm about 90,
because their parts move on their own. Drawing each as one skinned mesh
would cut most of that. Memory stays level over long matches: script memory
was the same after two minutes of play as after ten seconds.

### The new look

Spire Nine has a new look, made in eight parts
(`packages/client/concepts/SPIRE-NINE-LOOK-PLAN.md`); since part 8 it is the only one
(the test map keeps the plain grid). Part 1 is the picture
pipeline (`client/src/render/pipeline.ts`): the world is drawn in high range,
then contact shade and fog, then glass, smoke and fire, then the first-person
arm or cockpit, and last bloom, the eye's adaptation, the grade and edge
smoothing. A graphics card that cannot draw in high range gets a card saying so, with
the test map to play instead. `client/src/render/look.ts`
holds one table with the brightness of everything that shines. The hangar and
the model viewers do not use it.

Part 2 is the map itself (`client/src/render/world/spireNine/`): a map that draws
itself instead of through `mapMesh.ts`, downloaded only when it is shown (88 KB).
It builds its shapes from the boxes in `data/maps/spire-nine.json` with dice of
its own, so they come out the same for everyone. They are cut into 20 m blocks
with three levels of detail by distance and a fourth for the reflection; parts
that come back (53 parts, 381 times) are drawn as copies. A table made offline
says which blocks cannot be seen from where. The map is so open that this saves
only 1% to 2%: over 2,000 random views it left out something visible in five,
13 pixels at most. If the table is out of date, everything is drawn.

Triangles in the nine approved views (map only; the preview they were approved in
drew 722,000 to 854,000, and 628,000 to 852,000 in the reflection):

| View | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | Limit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Main | 291k | 237k | 266k | 281k | 165k | 254k | 307k | 284k | 306k | 400k |
| Reflection | 87k | 74k | 67k | 72k | 52k | 78k | 83k | 89k | 99k | 100k |

The map takes 49 draw calls, reflection and air included. The test suite keeps
both limits.

Graphics time per frame for the whole game on an RTX 4070 Ti at 1920 x 1080, in
a bot match (medians of about 200 frames; single frames swing up to 8 ms either
way as the card changes its clock, and Medium read 2.0, 3.4 and 4.7 ms in three
runs for that reason):

| Graphics | Today | `?look=new` | Budget (part 6) |
| --- | --- | --- | --- |
| High | 0.8 ms | 2.5 to 2.6 ms | 4.0 ms |
| Medium | 1.2 ms | 2.0 to 4.7 ms | 2.5 ms |
| Low | 0.5 ms | 0.75 to 0.8 ms | 1.5 ms of card time (1.0 ms in all until part 6) |

Choosing what to draw costs the processor under 0.2 ms a frame. A change of
resolution costs one frame of 8 to 12 ms. Start-up and memory are under part 4. A
laptop has not been measured yet. Low has no reflections and no lit fog.

Part 3 makes the new shapes solid. The fit check (`client/tools/fit.ts`) casts the
same rays through what is drawn and through what stops a bullet, from 2.1 million
places a player can walk, jump or jet to. A ray misses when the two surfaces are
more than 0.4 m apart and somebody could be in between. Not looked at: leaves,
cables, lights, and things too small or thin to hide a pilot. The first run found
126,117 misses in a million rays, the last one a single miss in three million. 279 boxes named
`fit-` were added by the map's generator: Z.E.R.O's overhangs, storeys, hoods and
piers, the yards' walls, the Corps' cornice, the Rail's pier heads, the tower's next
storey, signs, awnings, roof plant. Some shapes were pulled in instead (cornices,
balconies, rubble, machine growth). The old look draws these boxes as plain blocks.

- The sky over Z.E.R.O's roofs and over the tower is closed (`clip-roof`), so nobody
  stands up there. Two things stop a shot without looking solid: that sky, and the
  middle of the fallen jib's lattice.
- Nobody can call a mech under an overhang: in Z.E.R.O's yard 1,119 of 1,888 square
  metres are open to the sky, in the Corps' yard 1,879. Out on the field it is 2,842
  in the north and 2,945 in the south (2,954 before).
- The tower's next floor is 0.9 m higher than it was drawn, which leaves room to
  stand on the site cabins of the third floor.
- A bot no longer plans a drop through a railing or a pane of glass (`ai/nav.ts`).
- Leaves hide at most 41% of a pilot from anywhere, a puff of street steam is at most 30%
  thick, and thick smoke stays outside the arena. Tests keep all three.
- Z.E.R.O's buildings sound like concrete (`cast`). Cabins, huts, generators and the
  carriage sound like metal on both sides, the scaffold's planks and the south's
  wooden pallets do not. No new sounds.

Part 4 bakes ahead what the player's card used to work out at every load.
`pnpm bake:spire-nine` traces the bounced light (with four times the rays it had),
paints the 18 surfaces and the signs, and writes three files the game only loads:

| File | Size | What becomes of it |
| --- | --- | --- |
| `light.bin` | 3.48 MB | Light, where it comes from and open sky for every metre of the map; unpacked into two volumes of 14.5 MB |
| `surfaces.bin` | 7.54 MB | 36 WebP pictures, pressed on the card into its block formats (BC3, BC5) |
| `signs.webp` | 2.83 MB | All signs, kept exactly, then pressed the same way |

With the map's code (88 KB) that is 13.9 MB on top of the download; the limit is 15.
The files are read in workers (`unpack.ts`) while the game builds the shapes and the
card compiles the shaders. The map's shaders (`material.ts`) leave out everything
three.js adds: before, each was compiled up to three times, for other lights and fog.

First visit to the built game in a fresh Chrome profile with shaders the driver has
never seen, on an RTX 4070 Ti, until the start screen runs smoothly. The limit is 10 s:

| | Before | Now |
| --- | --- | --- |
| Files from this PC | 26 s | 4.2 s |
| 50 Mbit line | not measured | 6.0 to 6.5 s |
| 25 Mbit line | not measured | 8.5 s |

Graphics memory of the whole game at 1920 x 1080 (textures, targets and buffers it
asks for; the browser's own copies of the finished picture are not counted):

| Graphics | Memory | Limit | What is smaller |
| --- | --- | --- | --- |
| High | 334 MB | 350 MB | |
| Medium | 229 MB | | Surfaces at 512 px |
| Low | 112 MB | 120 MB | The same, half the signs, a 2048 shadow, no rounded edges |

The sun's shadow is 4096 wide and 16 bits, with no colour picture beside it (17.8 MB
instead of 285). Going up in the settings loads the rest at once; going down frees the
memory at the next start. Light without see-through parts is kept in 4 bytes a pixel.

Frame times are what they were: 100 pictures drawn one after another, processor and
card together, take 2.9 to 3.3 ms on High, 2.0 to 2.4 on Medium and 1.1 to 1.4 on Low
(Low is over its 1.0 ms that way, as it was before; part 6 tunes it).

The nine views differ from the traced ones by 2.4 to 3.0 of 255 on average, most of it
the picture's own grain; overall brightness is within 1. The rest is light in corners,
smoother now because more rays are traced.

Without a file, or with a broken one, the game starts all the same: plain sky light,
surfaces of one colour, signs painted on the spot (all tried on purpose, also with no
workers and with a card that lacks the block formats, which gets plain textures at
half the size). A test fails when the map, its building code, the tracer, the painter
or a sign changed after the last bake.

Part 5 puts everything else in that light (`lit.ts`). The game's own materials keep
their colours and wear, but what falls on them comes from the map: baked light, the
sun and its shadow, the sky, the fog. So a pilot is warm in the Transit Hall, cold and
red under the Z.E.R.O visor, and cut in two by a shadow's edge. The arm and the
cockpits read the light where the player stands, with a small floor so the hands are
never lost, and pilots and mechs get 1.7 times the light around them that a wall
would, so that they can be made out in the shade. Smoke, dust and blood are lit once per puff, from above and below.

- Moving things cast shadows with the old sun's shadow map, which now holds only
  them, 44 m round the player and at their height. The player's own body or mech is
  in it too, though first person does not draw it. Low has soft dark spots
  instead (`fx/blobs.ts`).
- Up to eight moving lamps light the map and everything on it: five shots (two in
  the old look), a blast and the strongest fire.
- Holes, scorches, blood, dust and blasts sit on what is drawn. A quarter of all
  shots hit a box more than 3 cm behind the drawn surface, 5% more than 32 cm.
  A short ray against the drawn shapes (`touch.ts`) finds that surface within 40 cm:
  it took 0.1 ms or less for 99 in 100, 1.4 ms at worst for the first in a place. Where
  only a clip stops the shot, there is no mark.
- A burning wreck's hull glows a fifth as much here (the fire itself lights it), and
  lit things that also shine have 1.3 times their old brightness instead of 2.

Looked at in fixed shots in the sun, in shade, in the hall and in both yards on High:
both suits, the three frames, arm, scope, cockpits, shots, blasts, smoke, wounds,
blood, bodies, wrecks, shield, cloak and marks; a smaller set on Medium and Low.
Two things are as they were in the old look: a cloaked Lynx's orange vent can be made
out, and a big mark may hang over the edge of a narrow pillar.

Frame times, measured as for part 4 (100 pictures became 60): 2.6 to 3.4 ms on High,
1.8 to 2.4 on Medium and 1.1 to 1.5 on Low with nobody about; 2.9 to 3.5, 2.6 and 2.2 with
six pilots and six mechs in view, most of which is the processor drawing their parts
one by one. Graphics memory is 334 MB, 229 MB and 113 MB; 105 s into a bot match High
stood at 338. That match ran at 130 to 135 fps with one frame over 60 ms (122 ms) and one
shader more than at its start. The nine views are the same as part 4's but for the grain.

Part 6 is speed, measured at its worst: `pnpm perf:spire-nine` plays the same bot match
on each setting with every mech meter full (eight pilots, seven mechs, a blast every
1.5 s; the player calls and boards its mech) and times every frame
(`client/tools/perfPage.ts`; `parts` and `passes` split the card's time). On an RTX 4070
Ti at 1920 x 1080, processor and card together, over several runs (the card idles its
clock under this little load, which moves a run by up to a quarter):

| Graphics | Before part 6 | Now | 99% of frames under | Worst frame | Budget |
| --- | --- | --- | --- | --- | --- |
| High | 4.04 ms | 3.1 to 4.0 ms | 4.6 to 6.0 ms | 11 to 48 ms | 4.0 ms |
| Medium | 3.52 ms | 2.6 to 3.5 ms | 4.4 to 5.2 ms | 11 to 12.5 ms | 2.5 ms |
| Low | 2.93 ms | 2.3 to 2.8 ms | 4.3 to 4.6 ms | 7.4 to 38 ms | 1.5 ms of card time |

("Before" is with the new suits in, part 5's code.) High holds its budget; Medium does
on good runs. Low's budget was 1.0 ms for the whole frame, but the processor alone takes
2.0 ms there (bots, physics, the match), so drawing less could never meet it: it is now
1.5 ms of card time, with the processor watched apart. Low's card time is 2.0 to 2.6 ms,
still over. At 1600 x 900, the size the budgets were set at, the card reads no lower
(2.3 ms on Low, 3.6 on High), as it clocks down further. Auto resolution is there for a
slow laptop.

- The fog marches only through the steam columns its ray actually crosses (the same
  picture to the bit): 2.0 ms became 0.8 on High, 1.2 became 0.4 on Medium.
- The reflection (0.4 to 0.5 ms) is drawn only while a piece of wet ground was in view
  in the last 20 frames, which the card itself answers (`seen.ts`).
- Low's map shader is a lighter one: smoother noise for moss and runs, four shadow
  taps instead of ten, no board marks in concrete. Walls, baked light and signs are the
  same; the pictures differ by 3 to 6 of 255.
- A pilot past 24 m holds one merged copy of its arm gun (one draw, no shadow) instead
  of 24 moving parts that each cast a shadow (`pilot/farGun.ts`); five of the eight
  pilots use it in that match. On Low a pilot is never drawn finer than the middle level.
- The suits keep their corners in fewer bytes (33 instead of 60) and each corner once:
  63 MB of suits became 9.4 MB, the picture the same.
- Every character, at every detail level, every cockpit and every effect picture goes
  to the card once behind the start screen, one character a frame after the shaders are
  done. No shader was made during the match.
- Two stalls of 28 to 40 ms on the card remain in most runs, on High and on Low: two
  frames after the match's first wound (2.4 s) and a few after the player's death
  (7.8 s). Both are first-time costs: the same match played again in the same page has
  none. No new shader, shader version, picture or vertex layout is drawn in those frames
  (checked draw by draw); drawing a body, a wound, blood and gore pieces once behind the
  start screen did not remove them. Cause not found.

Triangles in a whole frame, shadow and reflection included, are 443,000 on average on
High (567,000 at most), 368,000 on Medium and 265,000 on Low.

Graphics memory in that match is 365 MB on High, 259 on Medium and 138 on Low (334 to
338, 229 and 113 in part 5). The new suits' markings (5.6 MB) and models (9.4) and
everything drawn once at the start (about 8 MB more than a match had shown by then) make
the difference; the limits went from 350 and 120 MB to 380 and 150 for them.

First visit (as measured for part 4): 4.7 to 5.2 s from this PC, 6.8 to 7.4 s on a
50 Mbit line and 9.0 to 9.3 s on 25 Mbit, under the 10 s limit (4.3, 6.0 and 8.3 s in
part 5; 6.0 to 6.4, about 8.2 and 10.1 to 10.4 s with the new suits before this). The
start screen used to freeze for 0.4 to 1 s: the match behind it drew the pilots before
their suit's shader was done (the biggest, over a second on the card). Pilots and mechs
now stay out of the picture until the card has finished every shader, which takes about
0.6 s once the start screen is up; the start screen looks out of the player's own eyes,
so nobody is seen to appear. The suit's shader is started on as soon as the map is in,
before the rest of the game is set up, so it is done about a second sooner. Glows,
flames and shields that look the same drawn in one pass are drawn in one (five shaders
fewer): 71 shaders in all, from 74. One map shader still makes the first frames wait
0.1 to 0.16 s.

On a laptop, on High, it played at about 70 fps.

Part 7 is fair and readable: `pnpm read:spire-nine` stands each side's pilot and mech
at 10, 25, 50 and 75 m from ten fixed spots and measures, pixel by pixel, how far it
stands out from what it covers (colour difference in OKLab, times 100), as everyone
sees it and as each kind of colour-blind eye does (`client/tools/readPage.ts`). The
table gives the worst of the four eyes at each range. Under 5 a pilot is lost to the
eye; from about 6.5 it is plain (by looking at the shots). Where the map gives no clear
line at a range the shot is left out: 86, 91 and 86 of 160 were measured.

| Graphics | 10 m | 25 m | 50 m | 75 m |
| --- | --- | --- | --- | --- |
| High | 11.5 → 14.1 | 5.1 → 8.5 | 3.1 → 8.2 | 1.8 → 10.6 |
| Medium | 12.7 → 11.4 | 5.0 → 8.4 | 3.1 → 8.2 | 2.1 → 11.0 |
| Low | 14.2 → 14.9 | 6.1 → 6.9 | 5.5 → 6.9 | 4.1 → 14.2 |

- Pilots and mechs take the fog to the power 0.3 (`MOVER_AIR`): the map dims behind
  them, they do not. In layers the stencil marks where they are drawn and the fog goes
  over them in a pass of its own; on Low their own shader does it. Far pilots were lost
  in the haze before (3 at 50 m, 2 at 75 m); bots see 75 m.
- From 25 m, as the worst eye sees them: lasers 14 or more, locked lasers 10.5,
  tracers 33, shields 6.5 to 17. The shield and the landing zone are whiter than their
  side's colour, so red reads to a red-blind eye over red neon (the landing zone went
  from 3 to 8). A cloak is meant to be faint: 2.5 to 5 standing, 4 to 9 moving.
- Bullet holes and craters are dark with light chips round them, so they read on dark
  wet ground: craters at 8 m, holes up close (about 3 at 6 m); further off a hit is read
  by its sparks.
- The HUD's words have a dark outline and shadow: over pure white every line is at
  least 4.6 to 1 (the web's rule asks 4.5, 3 for large type).
- Nothing flashes more than three times a second (a failing sign, a spent shield, the
  landing beam, start-up lights); with Reduce motion signs hold steady and screens
  move at a fifth of their speed.

A match online on Spire Nine, played on the PC that will run it, looked fine.

## Settings

Changes apply at once and are saved in the browser.

- **Controls:** mouse sensitivity, sensitivity while aiming, invert up and down,
  hold or toggle for aim, crouch and sprint; pad look speed, stick deadzone
  (round, with the rest of the throw rescaled), aim slowdown, vibration;
  coaching tips on or off, and a button that shows every tip again.
- **Bindings:** two keys or mouse buttons and one pad button per action. Press
  the new key; Esc (MENU on a pad) cancels, Backspace clears. A key that
  already belongs to another action swaps over: that action takes the old key,
  and the screen says so. One button puts every binding back.
- **Display:** field of view (80° to 120°, measured across a 16:9 screen; the
  default 112° is the view the game always had; the first-person arm and the
  cockpit take the same share of it, so a wider view shows more round the arm
  and a narrower one less, as in most shooters), HUD size, frame counter,
  fullscreen when play starts; graphics quality (High: sharp shadows and up to
  2× pixels on sharp screens; Medium: softer shadows, up to 1.25×; Low: no
  shadows, 1×) and auto resolution (on by default: see Performance).
- **Sound & comfort:** volume, music volume, sound off, screen shake strength, and reduce
  motion (no widening of the view at speed or on a kill, no lean into strafes,
  half the wallrun tilt; in Spire Nine's new look, signs that hold steady and screens
  that move slowly).

The settings are one versioned object with one migration function per version.
Every field is checked on load. If the stored copy is broken, the last good copy
comes back and the screen says so. If the browser refuses to store anything, the
game plays on and says that settings last until the page closes. Menus make
their own sounds while the match is paused.

## Hangar

The **Hangar** button on the start screen (it names your current side and
frame) opens a preview of what you deploy with, built from the same models and
animation as the match:

- **Pilot:** your suit on a turntable, idle, aiming (with a burst now and then)
  or running. Pick your side, **Corps** or **Z.E.R.O**; the suit, the
  first-person arm and the mech paint follow it. Both sides play the same.
- **Mech:** your frame drops onto the stand, kneels, starts up and stands; it
  can also walk on the spot. Pick the **Halberd**, **Bastion** or **Lynx**
  (see "Three frames" below); the frame you pick is the one **F** calls in the
  match. Its numbers come straight from its file in `data/mechs`: a new frame
  is a JSON file added to `FRAME_LIST` in `shared/src/sim/mech.ts`, and it shows
  up in the list by itself.

Drag (or the right stick) to turn, the wheel, a pinch or the triggers to zoom,
double-click or **Reset view** to put it back; arrow keys turn it while it has
focus. Picks are saved in the browser like the settings (`dropline.loadout`,
versioned; anything unreadable falls back to Corps and the first frame).

## Weapons

A pilot does not carry guns. The suit's right forearm is a weapon housing with
three barrels, and a launcher pod rides on the right shoulder.

- **Changing weapons** draws one barrel back into the housing while the collar
  turns, and runs the next one out. Choosing the launcher lowers the arm and
  swings the pod up beside the head; rockets leave the pod, so the arm cannot
  fire while it is up.
- **No magazines.** The arm prints its own rounds. What limits it is heat: every
  shot loads the coolant cell, and the number on the HUD is how many more shots
  the cell can take. The heat bar and the arm's lights go from blue through
  orange to red, and a full cell flickers.
- **Reloading** (R, or on its own when the cell is full): the arm turns its
  port toward the pilot, the free hand pulls the hot cell and throws it, the
  housing vents in a cloud of steam while the hand fetches a fresh cell from
  the belt, and the hand slides it in until the clamps close. Pilots seen from
  outside do the same, step for step (`client/src/render/weapon/reload.ts`). It
  takes as long as a reload always did. The pod tips back and takes two new rockets.
- **Aiming** raises the arm under the crosshair, so the view stays open while
  wallrunning or sliding; seen from outside, the pilot turns side-on behind the
  arm and holds the housing from underneath with the free hand. Only the
  marksman barrel has a scope.

| Weapon | Mount | Role |
|---|---|---|
| VK-7 Carbine | Arm | Automatic, 28 shots a cell. Accurate in short bursts; spread blooms while the trigger is held |
| Brawler Scattergun | Arm | Nine pellets a shot, 6 shots a cell. Deadly inside 7 m, weak past 18 m |
| Lancet Marksman Rifle | Arm | Semi-automatic, 6 shots a cell, scoped. A headshot kills; usable from the hip up close |
| Pike Anti-Armor Launcher | Shoulder pod | Two rockets, then a long reload. The answer to a mech; the rocket takes time to arrive, so a pilot can step out of its way |

Shooting works while sprinting, sliding, wallrunning and in the air, at a small
cost in spread. Recoil kicks the view and settles back on its own. A
semi-automatic (the marksman, the scattergun, the launcher) steadies between
shots, so it is as accurate at its full rate of fire as when paced; an
automatic's spread grows while the trigger is held and shrinks once it rests.

Time to kill a standing pilot with perfect aim, every shot at the chest and
the recoil pulled back down (from `pnpm balance`). Each weapon owns a range:

| Aimed | 5 m | 10 m | 20 m | 35 m | 60 m |
|---|---|---|---|---|---|
| Carbine | 0.47 s | 0.47 s | 0.47 s | 0.68 s | 1.87 s |
| Scattergun | 0.02 s | 1.2 s | never | never | never |
| Marksman | 0.60 s | 0.60 s | 0.60 s | 0.60 s | 0.60 s |
| Launcher | 0.92 s | 0.98 s | 1.13 s | 1.35 s | 1.70 s |

The arm's barrels barely scratch a mech: only the launcher brings one down,
in about 11 s on its own (four rockets and a reload), which is why a mech is
a team's problem.

Hip fire is tight enough to fight without aiming, and aiming still wins at
range. Share of shots that strike a standing pilot from the hip, after a pause
between shots (and for the carbine with the trigger held):

| From the hip | 8 m | 15 m | 25 m | 40 m |
|---|---|---|---|---|
| Carbine, single shots | 100% | 100% | 97% | 30% |
| Carbine, trigger held | 100% | 55% | 30% | 8% |
| Scattergun, pellets | 63% | 29% | 12% | 3% |
| Marksman | 100% | 93% | 56% | 20% |

Bots fire with the same numbers. Against four of them a pilot who stands in the
open lasts 2.8 s (3.0 s before the change), and one who keeps moving lasts 5.0 s.

## The mech

Every pilot has a meter that fills on its own in about two minutes, and faster
with damage dealt and eliminations. When it is full, **F** calls a mech of the
frame picked in the Hangar, or with **T** during play (shown on the meter, and
remembered between visits).
The rules below hold for all three frames; the frames differ in the next section.

- **The drop.** It lands 2.4 seconds later where you were looking (within 45 m,
  under open sky), or beside you if that spot will not do. A ring on the ground
  shows where: blue for a friendly mech, red for an enemy one. An enemy pilot
  still inside the ring when it lands is crushed.
- **Getting in.** It kneels and waits. Walk up, press **E**, and one second later
  it is yours. **E** again and you leave through the top hatch with your own
  weapons; the mech waits where you left it.
- **Driving.** A hull that does not repair itself. It is slow, cannot crouch,
  and does not fit under low cover. **Space** is the frame's move, **right
  mouse** its ability, left mouse its cannon.
- **Bringing one down.** Small arms barely scratch the hull. The Pike takes about
  eight rockets from the front of a Halberd, or five into the glowing vent on its
  back, which takes 1.6 times the damage from everything. A mech that keeps
  moving makes rockets miss.
- **Wear shows.** Past half its hull a mech trails grey smoke from its vent;
  past three quarters it pours black smoke and licks of fire.
- **Losing it.** The pilot is thrown clear, alive and high in the air, the enemy
  team scores 3, and the meter starts again from empty. The mech goes up in a
  fireball that flings burning plates; the wreck burns where it fell for about
  7 s, cooking off now and then, smoulders out, and sinks away after 16 s. It is
  only a picture: nothing collides with it.

Bots do all of this too: they call their mech when the meter fills, walk to it,
fight from the cockpit, and on foot they switch to the launcher and keep their
distance when a mech shows up.

### Three frames

| | Halberd | Bastion | Lynx |
|---|---|---|---|
| Role | All-rounder | Heavy: holds ground, covers allies | Light: hits from range, hard to pin down |
| Hull | 2600 | 2680 | 2200 |
| Speed (walk / run) | 5.2 / 7.4 m/s | 4.3 / 6.1 m/s | 6.6 / 9.4 m/s |
| Cannon (left mouse) | HX-40 autocannon: fast, accurate | BK-8 Breaker flak: shells that burst beside pilots and mechs, forgiving aim | LR-2 Lance rail: one heavy slug a second, goes straight through shields |
| Move (Space) | Dash: two charges, rams what it hits | Stomp: hurts and throws off every enemy pilot within 8 m, one charge every 7 s | Leap: jump jets, about 3 m up and 11 m out, two charges |
| Ability (right mouse) | Four rockets at the point you look at, every 9 s | Shield wall while held: stops fire from the front, for the mech and anyone behind it; walk speed only, no firing through it | Cloak for 5 s: nearly invisible, and bots cannot see it beyond 20 m; firing ends it, then 16 s to recharge |

- **Each looks different from far off.** The Halberd has its rocket pod on the
  shoulder and its cockpit in its chest; the Bastion is low and broad, with a
  shield slab on its left arm and two exhaust stacks on its back; the Lynx
  stands on long bird-jointed legs, with a fin on top, its cockpit on the nose
  and jump-jet packs on its back. On every frame the vent glows the same hot
  orange, so the weak point always reads. Corps mechs are painted grey-blue with
  yellow hazard stripes and a glass cockpit with the pilot visible inside;
  Z.E.R.O mechs are matte black, the cockpit armoured shut behind crimson optics.
- **The shield** holds 1400 and drains slowly while up; it refills once it has
  been down for 2 s. Fire that breaks it puts it out of use for 6 s. A blast in
  front of it is the shield's to take, and it flickers when nearly spent. From
  inside, the wall is drawn across the cockpit glass.
- **The cloak** leaves an enemy a faint shimmer that grows when the Lynx moves
  and flickers when it is hit; its name tag and damage smoke are hidden. Its own
  side sees a ghost. The pilot sees a cold glow round the edge of the view.
- **Picking a frame** is any time on foot before the call; once a mech is on its
  way or standing by, the key does nothing until the next one.

Bots call the frame their role is built around: rifles the Halberd, rushers
the Bastion, marksmen the Lynx. A Bastion bot raises its shield while it cannot
shoot back or a launcher is aimed at it (never against a Lance), and stomps
pilots who come close; a Lynx bot leaps to spoil aim and cloaks when its hull
is down to 70%, holding fire until the cloak runs out.

Balance, from `packages/shared/tests/mech.test.ts` (bots in the cockpits, on the
test map):

| | Result |
|---|---|
| Duels, 40 per pairing | Halberd 17 to Bastion 23, Halberd 21 to Lynx 19, Bastion 25 to Lynx 15 |
| One bot mech against four pilots on foot | Halberd 15 s and 2.0 kills, Bastion 15 s and 2.3, Lynx 21 s and 2.4 |

Each frame's numbers are in `data/mechs/*.json`, their bot roles in `data/bots.json`.

## Solid bodies

Pilots do not pass through each other or through a mech.

- **Pilot against pilot.** Walking into someone stops you at their shoulder. Keep
  pushing and they give way slowly: a teammate standing in a doorway can be eased
  out of it (0.75 m in 2.5 s of pushing), but nobody can be bulldozed. Two pilots
  put on the same spot drift apart smoothly, at most 6 m/s each.
- **Pilot against mech.** A mech does not give way at all; you slide along its
  hull. A mech that walks or dashes into a pilot shoves them aside, along a wall
  if there is one, never through it.
- **Your own mech** lets you in as before, and you leave through the hatch on
  top: you land in front of it, clear of the hull.
- Bodies are upright cylinders: you cannot stand on someone's head or on a mech,
  and slide off to the side instead. A pilot climbing a ledge is pushed again
  once they are over it.

Mechs that keep moving hold out longer against pilots with launchers, now that a
pilot cannot stand inside the hull: 41 s against 32 s for one that stands still
(18 matches each, 6.3 and 6.2 kills).

Tuning is under `bodies` in `data/combat.json`.

## Bots

Bots press the same inputs as a player and run on the same movement code. Each
has a role with its own tell:

| Role | What it does | How to read it |
|---|---|---|
| Rifle | Holds 9 to 26 m, strafes, fires in bursts | A "!" and a chirp when it spots you, then a short pause before it shoots |
| Rusher | Sprints and slides in with a scattergun | It runs straight at you; keep your distance |
| Marksman | Stands still and lines up one heavy shot | A yellow laser tracks you while a whine rises; the beam turns red and thick for the last quarter and stops tracking. Change direction then |

They see through a view cone with line of sight, hear gunfire, search where they
last saw you, and only two of them may fire on the same target at once. Speed
across their view is what makes them miss.

### Every floor

Bots go wherever pilots go, with the same keys:

- **Stairs and ramps** up to the rail deck, the tower's floors and the jib.
- **Climbing.** At a wall up to 5 m high they walk in slowly, jump and hold
  jump: the jetpack lifts them until the mantle pulls them over the top. That
  is how they get onto containers, the office roofs and the site cabins, and
  how they hop over low cover when it saves time.
- **Dropping** off a deck or a roof onto the floor below.
- **Leaping** gaps up to 4 m, such as the alley between the Transit Hall and
  the apartment roofs, with a run-up; when a jump falls short they double jump
  and hold the jetpack.
- **Perches.** On patrol a marksman (80% of the time) or a rifle (30%) heads
  for a high spot nearby, holds it for 6 to 12 seconds and watches the enemy's
  side. A fight ends the wait at once.
- **Chasing.** A pilot who runs up to a roof is followed there; a rusher goes
  up after a target on another floor instead of waiting underneath.
- They never strafe off an edge by accident, and a bot only calls its mech
  where the mech can walk out to the fight.

Over three minutes of a bots-only match on Spire Nine they spend 12% to 20% of
their time off the street, marksmen 22% to 40%.

The map is cut into 1 m cells with one node per floor in each cell (street,
deck, roof...). Links join them: walking (ramps and steps included), climbing,
dropping, leaping. `packages/shared/tests/maps.test.ts` has a bot make every
climb, drop and leap on every map with the real movement code, and checks that
bots can reach each deck, roof and floor of Spire Nine. Reach and perch tuning
is under `nav` and `perchHold` in `data/bots.json`, and `perchChance` per role.

## Maps

### Spire Nine

The street level of the city's ninth tower, left half-built on the night of the
Zero Protocol. The tower crane's jib snapped and lies across the avenue. The
Corps holds the south end, Z.E.R.O the north; the halves are mirror images, so
both teams play the same ground (but for Z.E.R.O's overhangs, high up, solid in the
north only), and only the dressing tells them apart:
concrete and blue conduits in the south, black panels and crimson lights in the
north, where Z.E.R.O's harvester leans over the skyline.

```
              north: Z.E.R.O spawn yard, behind the Line
   +-------------+--------------+----------------------+
   | RAIL        | WEST ROW     | AVENUE    | SPIRE    |
   | deck at 8 m | office       |           | yard     |
   |  ...        | cross street (chicane) .............|
   | deck        | apartments   | bus, taxi | plaza    |
   | (gap)       |              |           | tower:   |
   | station     | Transit Hall | jib  ---------> 3 floors
   | concourse   | (roof = deck)|           | 0/4.5/9 m|
   | (gap)       | apartments   |           |          |
   |  ...        | cross street (chicane) .............|
   | deck        | office       |           | yard     |
   +-------------+--------------+----------------------+
              south: Corps spawn yard, behind the Line
```

- **Three lanes.** The Rail in the west: an elevated deck (8 m) over a street,
  broken twice, with the station and its concourse in the middle. The Avenue in
  the centre: the street for mechs, with the fallen jib across it. The Spire in
  the east: the tower's open floors, pilots only, scaffolding on its east face
  and a construction yard behind it.
- **Two layers.** Doors are 2 m wide and the tower's columns stand 2 m apart,
  so every building is pilot ground; mechs keep to the streets. The jib is a
  ramp from the avenue to the tower's third floor, and the glass on the tower's
  second floor is a wall to run along from it.
- **The Line.** Each spawn yard sits behind a 15 m blast wall. Its openings are
  mech-high, and a screen stands behind each one, so nothing outside sees in.

The layout keeps a few rules, and `packages/shared/tests/maps.test.ts` checks
them:

- every spawn stands on open ground; both teams' spawns share one floor, and a
  mech can walk from one yard to the other
- mechs cannot get into any building, pilots can, and each lane has room for a
  mech
- on the ground, no view is longer than the bots can see (75 m)
- from anywhere, raised perches too, no view reaches into the other team's yard

**What it sounds like.** The halves differ by ear as well as by eye: the
Corps' city still runs in the south (distant traffic, an air-raid siren now
and then), while in the north Z.E.R.O's harvester drones and lets out deep
metal groans. Wind blows over everything and grows stronger up high; under a
roof it drops away and the rest goes dull. Near the fallen jib, the
scaffold and the broken ends of the rail deck, steel creaks and grit trickles
down. A far rumble rolls in from the horizon every so often. Each one-shot
waits its own random time (sirens 35 to 80 s, creaks 10 to 25 s) and no two
come within 2 s of each other. The map file lists every source, where it
sits and how often it plays (`ambience`), and `client/src/audio/ambience.ts`
plays it.

The map is made by `tools/maps/spire-nine.mjs`; edit that and run
`pnpm map:spire-nine`, never the JSON. It is 120 by 160 m.

### The gym

The test map from the first steps: boxes, walls and spawn points, kept for
trying movement and weapons. `?map=gym` in the address, or `MAP=gym pnpm host`.

## Multiplayer

The server is the authority: it runs the whole match at 60 ticks a second and
tells every player 30 times a second what it sees. Nothing a player's machine
says is taken on trust except which keys are held and where the view points.

- **Your own pilot answers at once.** The client runs the same movement and
  weapon code as the server on every key press and does not wait for an answer.
  When the server's word arrives, the client takes it and replays the commands
  the server has not seen yet. If the two ever disagree, the difference is eased
  away over a tenth of a second instead of snapping.
- **A late command waits for its pilot.** When a command is late, the server
  holds that pilot still for up to 100 ms instead of guessing, so the command
  meets exactly the state it was made for. This is why ordinary lag costs no
  corrections at all. After a hitch on the player's machine the client's clock
  runs 5% slow for a moment so the server can work through the burst.
- **Everyone else is drawn slightly in the past**, between two things the server
  really said: about 45 ms on a clean line, more when the line is uneven.
- **You bump into what you see.** A player's own pilot is predicted against the
  others where they are drawn, a little in the past. The server pushes that
  player against the same moment, rebuilt exactly the way the client drew it
  (the same snapshots, the same rounding, the same rules for a respawn), so
  pushing past someone costs no correction. Bots are pushed against the present.
- **Shots land where you aimed.** The server remembers where everyone was for
  the last second and judges each bullet against the moment the shooter was
  looking at, up to 300 ms back. Past that, a player on a worse line has to lead
  their shots. Rockets fly in server time and are not rewound.
- **Seats.** A player who joins takes over a bot on the team with fewer
  players. If the line drops, the seat with its score and meter is held for 20
  seconds and the client reconnects by itself; leaving on purpose hands it
  back to a bot at once. Ten seconds after a match ends, the next one starts.
- **A hidden tab** lets go of every key; the pilot stands where it was and the
  game catches up when the tab returns.
- **The server checks what it is sent**: message size and rate, every field of
  a command, and it runs one command per tick however many arrive, so sending
  more does not move a pilot faster. A client with the wrong protocol version is
  told to reload (version 4 since Hold the zone: the roster names the mode, and
  snapshots carry the zone, who holds it and its time left).

Measured with the tests in `packages/server/tests` (real server code, real
client code, a simulated line) and with two browser tabs against `pnpm host`,
one of them through `pnpm lag`:

| | Result |
|---|---|
| Corrections on a clean line, 20 s of parkour | 0 |
| Corrections at 70 ± 25 ms each way, 30 s | 0 (the server held the pilot for 11 ticks in total) |
| Corrections in the browser at 165 ms ping, 30 s of fighting | 0 |
| Three 85 ms hitches on the player's machine | 0 corrections, 0 skipped commands |
| Two players shoving each other, 70 ± 25 ms | 0 corrections for either |
| Pressing into a parked mech, 70 ± 25 ms | 0 |
| Eight players, 60 s of fighting at 70 ± 25 ms | 0 to 3 corrections a player: mech rams, which no client can foresee, and a 0.1 m nudge when joining onto a teammate's spawn. Pushing against where the others stand by then instead cost 38 to 114 |
| Hits on a strafing target at 16 m, 70 ± 25 ms | 82 of 84 with lag compensation, 4 of 84 without |
| The same at 260 ms each way | 3 of 84: the 300 ms cap holds |
| Snapshot size | about 570 B on foot, 770 B in a mech, 955 B in an eight-player fight (28 KB/s per player) |
| Server cost | 0.16 ms per tick with two players and six bots |

To try a bad line yourself, run `pnpm lag` beside the server and open
http://localhost:5173/?server=ws://localhost:8788. `pnpm lag --delay 120
--jitter 40` makes it worse. **N** shows ping, jitter, how far in the past
others are drawn and every correction.

## Layout

```
data/                 Engine-neutral game data (plain JSON)
  movement.json         All movement tuning values
  combat.json           Health, respawn, score limits (skirmish and zone), hitboxes, teams, mech meter and drop, bodies
  bots.json             Bot senses, per-role behaviour, how far bots climb, drop and leap
  net.json              Netcode: rates, waits, rewind cap, interpolation, limits
  weapons/*.json        One file per weapon
  projectiles.json      Rockets and flak: speed, blast, damage to pilots and to mechs
  mechs/*.json          One file per mech frame: hull, body, movement, move, ability, vent, weapon
  maps/spire-nine.json  Spire Nine, the first real map (generated: do not edit by hand)
  maps/gym.json         Test map: boxes and team spawn points
tools/maps/           Map generators (plain Node scripts)
tools/audio/          The sound and music list (sounds.json) and the script that cuts it from CC0 packs
assets/audio/         The game's recorded sounds (generated by pnpm audio: do not edit by hand)
assets/music/         The game's music (generated by pnpm audio: do not edit by hand)
assets/baked/         Spire Nine's light, surfaces and signs (generated by pnpm bake:spire-nine)
AUDIO.md              Where every sound and track came from, and its size
packages/
  shared/             Simulation that runs on both client and server
    src/sim/movement.ts   Pilot movement, one fixed tick at a time
    src/sim/match.ts      Weapons, respawns, score: one tick of a match
    src/sim/rules.ts      Damage, kills, score, getting in and out of a mech
    src/sim/mech.ts       The mech frames and the machine itself: body, movement, dash, leap, stomp, hitbox, shield
    src/sim/mechMatch.ts  Meter, call-in, landing, ramming, stomp, salvo, shield and cloak
    src/sim/projectiles.ts Rockets in flight and their blast
    src/sim/hitscan.ts    Ray against a pilot's head and body
    src/sim/bodies.ts     Solid bodies: pilots pushed out of each other and out of mechs
    src/sim/predict.ts    One tick of one pilot: what a client runs ahead of the server
    src/sim/lagcomp.ts    Where everyone was: history and rewind for hit checks and bumps
    src/sim/rng.ts        Seeded random numbers for everything gameplay
    src/sim/world.ts      Collision queries against the map
    src/map/maps.ts       Every map by id, and the default
    src/ai/nav.ts         Every floor bots can stand on, the moves between them, A* paths
    src/sim/zone.ts       Hold the zone: who holds it, points, moving on
    src/ai/bot.ts         Bot senses, states, aim and movement
    src/net/protocol.ts   Messages, binary commands, protocol version
    src/net/snapshot.ts   What the server sends: own pilot exact, the rest packed
    src/net/client.ts     The client core: prediction, reconciliation, interpolation
    tests/                Headless movement, combat, bot, mech and map tests
  client/             Browser game (Three.js, Vite)
    src/game.ts           Fixed-tick loop, events to effects, frame rendering
    src/net/              The WebSocket around the client core: greeting, ping, reconnect
    src/input/            Binding table, keyboard and mouse, pointer lock, gamepad
    src/settings/         The settings: defaults, checks, migrations, storage
    src/camera/           First / third person camera, recoil, zoom, shake
    src/render/           Scene, map, pilots, mechs, first-person weapons, cockpit, effects
    src/render/pipeline.ts, look.ts  The high-range picture and its brightness table (`?look=new`)
    src/render/zoneView.ts  Hold the zone's ring and wall of light
    src/render/world/     Maps that draw themselves: Spire Nine in the new look
    tools/                The fit check, the sight table's maker, the bake, and the new Spire Nine without a browser
    bake.html             The page the bake opens (`render/world/spireNine/bake/`); not part of the game
    src/render/fx/        Particle sprites and the effects' painted textures
    src/audio/            Sound: the recorded sound bank, effects, pilots' footsteps and movement, map ambience, music
    src/ui/               HUD, coaching lines, error cards, start screen, settings screen, pad menu navigation
    tests/                Settings, bindings, stick, sound, coaching, look, new map, bake, fit, mark and bug report tests
  server/             Dedicated game server (Node, WebSocket)
    src/index.ts          Sockets, the tick loop, /health
    src/rooms/room.ts     One match: seats, command queues, snapshots, reconnects, match records
    src/stats/            Stats and feedback: saving records, the /api routes, the /stats page
    src/lagProxy.ts       Lag simulator
    tests/                Netcode tests: a server and clients on a simulated line
```

## Design rules

- **The simulation lives in `shared`.** `stepMatch(match, world, inputs, dt)` and
  `stepPlayer` depend on nothing else, so the server is the authority and the
  client predicts with the very same code. The client only turns the events of
  each tick into effects, sound and HUD.
- **The netcode core is shared too.** `NetClient` has no socket and no clock of
  its own, so the tests run real clients against the real room and count every
  correction.
- **Gameplay randomness is seeded.** Spread, bot decisions and spawn choices draw
  from one generator stored in the match, so the same seed and inputs replay the
  same match. Effects use their own randomness.
- **Tuning and maps live in `data/` as JSON**, in meters with Y up. This keeps a
  later port to another engine (for example Roblox) cheap. Change how weapons,
  bots or movement feel there; the dev server reloads on save.
- **The simulation runs at a fixed 60 Hz**; rendering interpolates between ticks.

## Stand-ins

- **Sound:** pilots and mechs are recorded (CC0 packs from OpenGameArt, listed
  in `AUDIO.md`). Pilots: footsteps that follow the legs and change between
  concrete and steel, jumps, landings weighed by the fall, the slide's scrape,
  mantles, the jet pack, the rush of air at speed, the three arm guns (a dry
  crack close up, the take with the room in it far off), the rocket pod,
  explosions, rounds striking concrete or steel, reloads and weapon swaps,
  being hit, and dying. Mechs: footfalls weighed by the frame (the Lynx light
  and quick, the Bastion low), leg servos, the dash and jump jets, the stomp,
  the autocannon, flak cannon and rail cannon, flak bursts, belt reloads, the
  shield coming up, humming, taking fire and shattering, the cloak, the call-in
  (a roar that deepens for exactly as long as the fall, then the landing),
  climbing in and the reactor spooling up, the cockpit's hum and a running
  mech's reactor nearby (a cloaked enemy's is silent), climbing out and
  ejecting, rams, armour and hull hits, a mech blowing apart and its wreck
  cooking off. Every sound has 1 to 7 takes picked at random with a little
  pitch jitter, and the player's own sounds keep voices in reserve so a crowded
  fight never drowns them out. The menus, the HUD and its alerts are recorded
  too: a tick as the pointer or the pad reaches a choice, a switch on a press,
  sweeps as a screen opens and closes, the hit tick (a ping on the head, a
  heavier thunk on a kill), the mech meter's chimes, a radio squelch on the
  call, beeps under a falling mech and a failing hull, a sweep on deploy,
  callouts, static when the line drops and a tone for a win or a loss. Spire
  Nine's ambience is recorded too: wind, distant traffic and sirens, the
  harvester's drone and groans, a far rumble, creaking steel and falling grit.
- **Music** is scored the way modern military shooters score a match, with
  free CC0 tracks (listed in `AUDIO.md`): a dark, slow urban-warfare theme on
  the start screen, hangar and settings; a spawn theme as you drop in, the
  Corps' on heavy stabs and distorted bass, Z.E.R.O's on an industrial
  machine pulse; then no music while the fight goes on, so every shot and
  footstep stays clear; a tense final-moments loop once either side is 10
  points from winning; and a short win or loss at the end. A looped track
  plays its intro once and then loops a span where the music repeats itself
  (found by comparing spectral windows), cross-faded at the seam. The pause
  menu lowers the music without stopping it, a hidden tab silences it, and it
  has its own volume under Sound & comfort.
- **HUD and menus** follow the look of today's military shooters, in a
  condensed type (Barlow Condensed, SIL Open Font License, bundled in
  `assets/fonts`): the score top left, a compass along the top that also marks
  where your mech is, alerts under it (an enemy mech landing on you, a lost
  connection, the lead taken or lost, a side 10 points from winning), the kill
  feed top right, health in four plates bottom left (a lost chunk stays lit,
  then drains), the weapon bottom right with the mech meter as a ring over it,
  and kills under the crosshair with the points they scored. The start screen
  lists its choices down the left over the match, the controls on the right
  and the keys that work along the bottom.
- **Models:** pilots wear real suits built in code (`client/src/render/pilot`):
  the Corps suit and the Z.E.R.O frame share one skeleton and one outline, so
  both match the hitbox, and a pose-driven animator covers every movement state.
  Legs follow the way the pilot travels, not just where they look: a strafe is
  a side-step with the hips turned into it, backing off steps backward, and the
  body leans into speed, into a burst or a stop, and into turns. In the air
  it pitches into the way it flies and rolls into a turn: a jump pushes off
  through the toes before the knees come up, a running jump strides through
  the air with the lead leg forward, the legs reach for the floor coming down
  and a long drop throws the arms out; under the jets the knees stay soft and
  the body leans harder into its drive, and a double jump is a tucked roll.
  Dead pilots are physics ragdolls (`client/src/render/pilot/ragdoll.ts`):
  eleven jointed pieces held in a human range, with the muscles letting go over
  a moment (legs first, neck last). The body keeps the speed and limb swing it
  died with and takes the blow that killed it, so a sprinter tumbles on, a
  slide skids out, a pilot on a ledge goes over it. Killed in the air, the jet
  pack runs on without its pilot for a few seconds, firing in bursts that throw
  the body around before it dies in a cough of smoke. The pool spreads where
  the body comes to rest, the death camera follows it, and bodies lie 15 s
  before sinking away. Open `/deaths.html` to watch each kind of death.
  The arm gun is one model in first and third person: a single barrel on the
  printing and cooling body that rebuilds itself into a short scattergun, a
  carbine or a telescoping longshot.
  Open `/suits.html` on the dev server to see both suits side by side in every
  state with the hitbox drawn over them, and the arm close up or as in play
  (the view menu).
  The three mech frames are built the same way (`client/src/render/mech`), on
  one mech skeleton, in each side's finish. They kneel with the hatch open while
  they wait, flicker their lights on as they start up, settle onto each
  footfall by their weight, throw the cannon arm back by its recoil (lightly for
  the autocannon, hard for the Lance), rock when hit and fling their arms out on
  the stomp. Open `/mechs.html` to see all three in every state, in either
  finish, with the hitbox and vent drawn over them, or sit in one (the view
  menu).
  Each frame's cockpit matches its window from outside: the Halberd's wide
  chest window, the Bastion's bunker slit under a heavy brow, the Lynx's bubble
  canopy. Corps pilots look out through scratched glass; Z.E.R.O pilots, sealed
  in, see a camera feed with scan lines. The dash carries the hull bar, a pip
  per charge of the move and a lamp for the ability (lit when ready, bright
  while it runs), set low between the HUD's corners. Start-up brings the cabin
  on in order (dash lights, readouts, the view), a failing hull turns the
  lights red and flashes the warning strip, the pilot's hands work the sticks,
  and the cannon out to the right is the mech's own arm, kicking by its weight.
- **Effects** are sprites and textures painted in code at start-up from seeded
  noise (`client/src/render/fx`), so nothing is downloaded. Smoke, dust and
  steam are soft puffs lit by the map's own sky and sun, drift with one breeze
  and settle along the floor or wall they came off; fire, flashes, embers and
  sparks glow on top; sparks bounce on the floor; debris tumbles, glances off
  walls and comes to rest; hits leave bullet holes, craters, scorches and
  scuffs. A shot is a bright streak that leaves the muzzle at 800 m/s, so it
  reaches its mark in a frame or two, its tail held to the barrel as the
  shooter moves. Jet flames are flickering plumes, white-hot at the nozzle and
  the team's colour along their length. A double jump is the jets' one hard
  kick: the flames flare long and bright for a moment, with a flash, a tongue
  of fire, a puff of exhaust left hanging and dust off the ground below. In
  first person the jets flare in the bottom corners of the view, their light
  catches the arm, and the arm and the view jolt down with the kick. A rocket is a fireball rolling up into dark smoke, a flak shell a
  white crack and a puff of black, a mech's death a fireball, burning plates
  and a black column. Pilots bleed: the Corps red blood, a Z.E.R.O frame a
  dark crude with a few sparks. A hit bursts in a quick puff where it struck,
  splashes round the body, leaves a stain on the suit that it wears until it
  respawns, sprays out the far side onto the wall behind and drips on the
  floor; a pilot who goes down leaves a spreading pool;
  a hit to the player throws splatter across the edges of their view. A
  pilot's own guns leave a body, but a mech's guns, a rocket or a mech's weight
  tear it apart: the suit's own limbs fly from where they were with lumps of
  flesh (Corps) or gears, nuts, pistons and cables (Z.E.R.O), bleed as they
  tumble, splat where they strike and lie 10 s. Open `/effects.html` to play each one on its own,
  against a floor and a wall, by day or night, with what is alive and what it
  costs in the corner.
- **Balance is tuned on bots.** The numbers come from scripted duels on the
  test map and bot matches on Spire Nine (`pnpm balance`); how the weapons,
  shield, cloak and leap play between people is untested.
- **Bots do not wallrun.** They climb, drop and leap, but never run along a
  wall or chain jumps off one, and they do not cross the 8 m break in the rail
  deck (they take the fallen carriage instead).
- **The test map is built from boxes**, in a plain grid. Spire Nine draws itself
  over its boxes (see [The new look](#the-new-look)).
- **Mechs can land on roofs.** A call-in only needs open sky, so a player's mech
  can come down on the Transit Hall roof. Bots only call theirs where it can
  walk out.
- **No touch controls.** DROPLINE is played with keyboard and mouse or a pad.
- **One match per server**, on one map, with no accounts: a callsign is all a
  player has. The dev client is served to `localhost` only; hosting for players
  elsewhere is step 6.
- **WebSocket only.** It runs over TCP, so one lost packet holds up everything
  behind it. The stall and the interpolation buffer absorb that; a datagram
  transport would do better on a poor line.

## Roadmap

1. Movement prototype (done)
2. Gunplay and offline bots (done)
3. Mech: call-in, embark, mech combat (done)
4. Multiplayer: dedicated server, prediction, lag compensation (done)
5. Content and polish (done)
   1. Suit weapons: the arm and the shoulder pod, tighter hip fire (done)
   2. Solid bodies: pilots collide with each other and with mechs (done)
   3. Settings and gamepad (done)
   4. The first real map: Spire Nine (done)
   5. Bots off the ground floor (done)
   6. Two more mech frames (done)
   7. Models and animation
      1. Pilot suits and the arm gun (done)
      2. The three mech frames (done)
      3. The cockpit from inside (done)
      4. Effects: smoke, steam, sparks, blasts and wrecks (done)
   8. Sound and music (done)
      1. Recorded sound and pilots: steps, movement, guns, impacts, hurt (done)
      2. Mechs: steps, jets, cannons, rockets, shields, call-in, wrecks (done)
      3. Menus, HUD and alerts (done)
      4. Ambience for Spire Nine (done)
      5. Music, with its own volume (done)
   9. Closing pass (done)
      1. Teaching: coaching lines in play, death-card tips (done)
      2. Error cards: lost connection, failed load, a crash, each with a way back (done)
      3. Performance: measured frame times, a lighter worst case, a graphics setting (done)
      4. Balance: weapons, mech frames and bots on bot matches (done)
6. Spire Nine's new look (`?look=new`, plan in `packages/client/concepts`)
   1. The picture pipeline (done)
   2. The map's shapes (done)
   3. Solid where it looks solid (done)
   4. Light, surfaces and signs baked ahead (done)
   5. Pilots, mechs and effects in that light (done)
   6. Speed (done; Low's card time is over its limit, and two card stalls at a first
      wound and a first death remain)
   7. Fair and readable (done)
   8. Switch over (done but for a match online on Spire Nine and your go-ahead)
7. Deployment
8. Game modes
   1. Hold the zone (first version: rules, bots, online, HUD and sound)
