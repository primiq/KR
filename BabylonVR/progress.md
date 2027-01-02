# Castaway (Babylon) - progress and hand-off notes

A living summary of where the game is, how it is built and what was decided, so that anyone (another model, another
person) can pick the work up without reading the whole conversation history. **Keep it up to date**: every batch of work
adds to "Recent work" and updates any section it changes. Newest first. No long dashes anywhere (see Rules).

Last updated: 2027-01-31 (fog the colour of the sky)

## The project in one paragraph

Petr's Castaway is a multiplayer island survival game (desktop, touch and VR headsets such as Quest), originally three.js
(`primiq/castaway`, read-only reference), ported to Babylon.js in this repo under `BabylonVR/src/castaway/`. It is the main
page (`BabylonVR/index.html`), built with Vite, deployed to Cloudflare (`wrangler.jsonc`, `npm run build:cf`). Players gather,
craft, build houses, rafts, boats and a submarine, explore an island with caves, levels and secret rooms, and now sail out
through rings of open sea to an Arctic. Multiplayer is peer to peer (PeerJS), the host's world is the truth.

There are two worlds, picked on the main menu: the **island** and the small round **planet** (`PLANET.on`, `?planet`). Both run
the same game; each has its own save.

## Rules (from the owner; never break them)

- Never touch the `primiq/castaway` repo. Work only in `primiq/KR`, directly on `master`, push to `origin master`. No PRs.
- **No long dashes ever** (em dash, en dash): not in code, comments, commit messages, game text, What's new, or replies.
- Every player-facing change adds an entry at the TOP of `UPDATES` in `src/castaway/ui/whatsnew.ts` in the same commit
  (its date drives the "new" dot on the menu). Dates so far run ahead of the calendar (latest 2027-01-31): keep going up.
- Commits end with the Co-Authored-By and Claude-Session lines; no model names or IDs in commits.
- Performance changes must be measured (an earlier perf change was rolled back).
- Keep this file (`progress.md`) current.

## How it is built (architecture map)

- `main.ts`: page boot, engine, quality, the render loop (`scene.onBeforeRenderObservable`), loading screen, warm-up,
  menus, saving, multiplayer wiring, many world systems that are Babylon-native (ocean, sky, seabed, arctic view, glow).
- `game/game.ts`: the game rules and per-frame logic (input to actions, building, structures, boats, subs, fishing,
  instruments, survival, wreck sequence, nature updates). Very large; most features hook in here.
- `render/mirror.ts` (ThreeMirror): three.js scene graphs (animals, plants, boats, most world props) are mirrored into
  Babylon as thin instances bucketed by (geometry, material). Supports `userData.babylonTag`, `liveEmissive`, `liveColor`,
  per-object `userData.fade` (colour fade) and per-instance colour/alpha.
- `render/bake.ts`: structures (furniture, stations) are built in three.js, then baked to merged Babylon meshes; parts
  marked `userData.keep` stay separate nodes (flames, compass card, flag cloth).
- `render/materials.ts`: PBR custom materials (rock, planks, masonry). `local` variants work in object space for things
  that move (deck planks, stone on a raft).
- `world/island.ts`: the height field `heightAt` used by everything (walking, boats, placement). It folds in the open
  sea's islets and reefs (`world/seafeatures.ts`) and the far sea's ice and Arctic (`world/arctic.ts`). `deepFloorAt` gives
  the bare floor without those.
- Net: `net/sync.ts` (events, short keys like "sp", "fl", "dp"), `net/world.ts` (snapshot capture/apply, also the save).
- VR: `vr/vr.ts` (controllers, hands, instruments, drum sticks), `vr/panel.ts` (the menu board, also used flat on PC).
- Levels live far away at fixed coordinates and are only drawn while you are in them: airstrip (3000, 0), hide isle
  (-3000, 0), tile trial (-6000, 0), cat room (6000, 0), volcano (0, -14000), desert (z 15000+).

- `render/ridge.ts` (what hills hide) and `render/shadowTurns.ts` (far shadow rings take turns): both worlds.
- `world/planet.ts` + `render/planetBend.ts`: planet mode. The game still runs on a FLAT map that repeats every `PLANET_P` (840 m)
  on x and z; every vertex shader is patched to move things to their nearest copy and bend them round a ball under your head,
  from the feet out. The curve you SEE is gentler than the true one near the ground (`curve(y)`: radius 334 m, closing to the real
  134 m between 30 and 120 m up): read it with `planetCurve()`, never `PLANET_R`. `flatAim` turns a line of sight into the flat map's. New code that measures a distance outdoors must go the short way round (`wrap`, `near`);
  things you can touch stay `SEAM` (5 m) off the line x or z = 420. A custom shader must keep `gl_Position` in a form the patch
  knows, or call `pbBend(` itself (ocean.ts); full-sky meshes are marked with `planetFlat`. Caves, rooms and levels are not bent.

## The world out at sea (radial rings, the same in every direction)

| Distance from the island's middle | What |
|---|---|
| 360 to 780 m | Reef storm. Without a compass aboard: giant wave and wreck (wakes you on the beach). With one: full storm 430 to 650 m, eases by 780 m, no wave |
| 820 m to 2.1 km | Islets (sand, real palms to fell, boulders, some ore, coconuts, chest) and shipwrecks on reefs (`seafeatures.ts`, built by `opensea.ts`) |
| from 2.1 km | Drift ice floes (`arctic.ts`) |
| from 3.3 km | Icebergs (pinnacles and tabular), solid incl. underwater bulges; second storm 3.6 to 5.3 km |
| about 7.6 km | The Arctic: a ring of ice land, wandering coast; cliffs, plateau, crevices, melt pools (drinkable), penguin colonies every ~600 m |
| 10.7 km | Edge: a current turns boats and subs back (`keepInSea`) |

Everything out there is deterministic from cell hashes (same for all players, nothing sent). Meshes are streamed near
the player and dropped behind. Chests out there use the deep sea chest system (looted state synced and saved).

## Feature list (what exists, roughly)

Two worlds: the island, and a small planet you can walk right round (planet mode).
Survival, gathering, crafting (Essentials first: hand-craftable recipes), building (walls, floors, windows, doors, pools,
railings), stations (workbench, campfire, furnace with fuel buttons, bed, box), armour slots, fishing, farming, cooking, animals,
night creatures (Stalker, the ghost twins, who can be invited to the villagers' camp and live there), weather (rain, storms, rainbow), day/night with stars and moon, caves, many levels
and a campaign, cars, balloons, helicopter, raft (buildable deck), sailing boat, 4-seat submarine with lights and depth
screen, deep sea abyss with glowing creatures (GlowLayer) and chests, open sea, Arctic with penguins, compass, paintable
pictures and flags, guitar (strings in VR), drum (velocity and rim/centre), flute, butterflies, gulls, whales, dolphins.

## Recent work (newest first)

- **Fog the colour of the sky (2027-01-31).** The owner found the distance too grey. The fog was one flat colour, made 20% darker and
  25% greyer than the horizon. `render/airFog.ts` (imported first in main.ts) swaps Babylon's fog in the PBR and standard shaders:
  each pixel's fog is the sky's colour in that direction (towards or away from the sun, deeper blue higher up), and blue haze comes
  before pale. No new uniforms: `setAir` packs the sunward colour and the sun's direction into `fogStart`/`fogEnd`, which the fog
  mode used (EXP2) ignores, so never set `scene.fogColor` alone, and never use another fog mode. Storm, dust, water and caves stay
  one flat colour (`clear` 0). Planet fog near the ground 0.0031 to 0.0024. Low forest frame in software drawing: 161 to 165 ms
  (noise about 5). Looked at on Low, Medium and High, by day, sunset, dusk, night and storm.
- **Tools ready in the hand (2027-01-30).** Taking out a hatchet froze the picture. Three causes. On a screen `ViewModel.warm` put
  items on a shelf for a frame, but a fast computer went through many per frame and only the last was ever drawn: now
  `ThreeMirror.make(group)` puts each on the graphics card directly. In a headset nothing was warmed and the tool was built and
  thrown away on every swap: `CastawayVR.warm` makes them all (`tool`, `guitarModel`, `vrCarried`), kept and only shown or hidden.
  And your own body (and a friend's) was joined anew on every swap, 1.2 MB: what is held is now `userData.loose`, drawn apart from
  the rig. Measured in software drawing, worst frame on taking out the first hatchet: headset 302 to 28 ms (every later swap too: 293
  to 27), Low on a screen 187 to 13; new shaders 6 and 2 to 0. The smoke test "tools in hand" guards it.
- **One Play button, in VR too (2027-01-30).** No "Play in VR" or "Enter VR" any more. Every Play and Resume goes through `start()`
  in main.ts: in a headset it asks the browser for VR first (browsers only allow that on a press, never on page load) and begins
  the game once the session runs. Refused: the ready page says so and also offers "Play on this screen". Leaving VR in a headset
  opens the main menu, and Resume goes back in. On a computer VR is a switch in Settings (pref `castaway.pcvr`, row
  `#s-pcvr-row`), shown only where the browser supports VR: a page cannot tell whether a plugged-in headset is being worn.
  Tested with Meta's `iwer` emulator (not a dependency of the repo); the smoke test "headset" covers a refusal.
- **The Stalker, and ward lanterns (2027-01-29).** `game/stalker.ts`: nobody can hit it any more (no `hit`, no event `sh`). A new
  state `far`: it first stands 28 to 36 m off in the open, seen over the ground between (`standFar`), and comes to a tree later.
  `safe` (set in game.ts) keeps it away from a roof and from any `ward_lantern` within 40 m (`Structures.warded`, `WARD_R`). The
  ward's glass and light go from amber to blue while it is out (`Structures.wards`, `wardK`), and a villager close by says so
  (`Villagers.warn`). On the planet it makes no sound (the owner does not want made-up noises). Found on the way: the glass of
  every lantern was switched off when placed and never on again.
- **Something to dive for (2027-01-28).** `world/reef.ts` (planet only, `game.reef`): twelve finds on the sea floor (pearl,
  nautilus; the same places for everybody, back after two days) and up to twelve light markers. The world's save `reef`, event
  `rf`. The submarine holds four (`Sub.cargo`, saved in its row as `c`, event `su` op `cargo`), shown in jars in the cabin and on
  the driver's screen, which on the planet is also a small map (`Subs.blips`). Whoever climbs out first takes them along.
- **Village projects (2027-01-27).** `world/projects.ts` (planet only, `game.projects`): well, orchard, night light, one at a time
  once four houses stand. The host's villagers choose the place (`Villagers.sites`, `siteFor`: level, clear of pieces, doors, fields,
  the way to the water and colliders). Kept and sent as a few numbers each (x, z, yaw, how much of each thing): the world's save
  `village`, events `pw` (places, host) and `pg` (somebody brought things). Three steps per build, shown by what has been brought.
  The well is pushed into `resources.springs.springs` when done; the tower's fire is `setBeacon(3)` with a `shaft` (a tall glow
  card, the fire glow's own material) because the planet's curve hides the tower itself from about 60 m. The orchard's crowns are
  the bushes' leaf cards (`orchardLeaf` in druidView.ts), with a speck at the start so the shader is ready. Mangos are each
  player's own, once in 20 game hours (the character's save, `mango`).
- **The planet's calendar (2027-01-26).** `world/calendar.ts`: `Calendar` counts midnights (`game.calendar.day`, the world's save
  `day`, event `dy` from the host every so often) and `spellOf` gives flower days (5), rain days (4), lantern nights (4). It leans on
  `weather.mood` (clear and wet lengths, chance of storm, `hold` for clear lantern evenings; the island keeps the defaults),
  `farm.pace`, one more per harvest, and the swaps' wait. `Festoon` (same file, built with the shelter) is four poles with strings
  from the first house on: flowers and paper lanterns are all there and only scaled up and down, and 16 lanterns rise on lantern
  nights. They glow by themselves, no lights. `villagers.season`, `merry` (they stay up until 22:48).
- **Three old beacons (2027-01-25).** `world/shrines.ts` (planet only, `game.shrines`): `shrineSpots` picks three places from the map,
  over 230 m from the first beach. Each is one merged stone mesh (`sarsen` shapes, the `druidRock` material), a touch point and 14
  moonflowers. Lit with a lantern for good: bits in the world's save (`shrines`), event `ob`, by anybody. Each player's own (the
  character's save, `rest`): which one they rest at (`home`, goes before the bed until a bed is used) and hours until each bowl has
  something again. The fires are `beacons` in `structures.ts`, the same code as the villagers' hearth (`makeFire`, `burn`), so they
  use the pool lights and ward off the Stalker through `hearthNear`. Barkbeard tells the way (`help.beacon`). No chime: the owner
  does not want made-up sounds.
- **Villagers remember you (2027-01-24).** `world/villagerFriends.ts` (`Friends`: counting and words only, unit tested): for each of
  the six a number 0 to 99 that only grows (friend 10, good friend 25, family 45) and a bit mask of memories (house, playing
  along, home before midnight, one per kind of present). It is each PLAYER'S own, in the character's save (`vil.f`), so nothing is
  sent; an older save starts from its swaps and gifts. `villagers.ts` says it: the day's hello, `rise`, `doFavour` (once a day from
  good friend up; `help` from game.ts knows ore, rain and dry plants), `brought` (presents within 4.5 m of their house), `jam`
  (your instruments during Pip's tune), `hail` (after 48 game hours or 2 real days away). Family gets half as much again in
  swaps, except diamonds. Never shown as a number and never punished.
- **A house for the twins (2027-01-23).** By day after the party (`Twins.ask`, 6:48 to 19:00) they walk up to whoever is near and
  ask; from then on `wish` is set, `left` runs to midnight, and `base` holds the squares of every house that stood already: the
  next finished one (`villagers.built`) is theirs. Then the state is `home` for good: the ghosts are gone and the two become
  numbers 4 and 5 of `villagers.folk` (`sisters`, `moveIn`, shapes by `asVillager` in `world/twinsModel.ts`), so jobs, fields,
  visits, beds, swaps and bubbles are the villagers' own code. Their house is `survey(..., mine).own`, never one of the four's;
  `houses` is all of them. Jobs for who 4 and 5 only run with `sisters`. Up to 5 fields, 3 at work at once. If their house is
  pulled down they sit by the fire at night and the next finished one is theirs. Bucket and basket are numbers 10 and 11 now, the
  twins' shared bubble is 6. `tw` carries wish and home; the save's `twins` is [hours, welcomed, 0/1 wish/2 home, has house, x, z,
  ...base].
- **The twins come to stay (2027-01-22).** `game/twins.ts` (rules), `world/twinsModel.ts` (two sculpted sisters with the villagers'
  `Clay`, a lit see-through material with a depth pass first: `userData.prepass` in the mirror). They no longer vanish when you
  come near: E three times (`talked`), then on the planet they are the villagers' guests (state `guest`, phases leave, come, stay,
  bye); on the island, with no camp, they say goodbye and fade. They walk off, fade, and come in at the camp's edge. The welcome
  (`party`, seconds) starts when a player is within 27 m of the ring: the villagers' places, lines and hops all follow from that one
  number (`villagers.company`, `partyPlan`, `cheers`), so every client shows the same. Fire at 15 s, two tunes from 20 s
  (`encore`), at most 220 s. By day they stroll (`stroll`), after dark they sit by the fire, they dance to any tune, a second
  evening party at 18:18, and after 24 game hours they go. The fire is `structures.setHearth`: flames in the ring of stones that
  borrow a light from the fire pool (no new light). The host runs it: `tw` carries mode, party, fire, hours and words; a guest's E
  is event `ti`. Saved as `twins` [hours, welcomed]. Speech has a fifth bubble. Costs 0.01 ms a frame; 16 thousand triangles each
  on Low, 50 on High; drawn once behind the loading screen (`preview`).
- **The villagers' fields (2027-01-21).** One field for each house they have (up to 4): 5 m by 3, two rows of beds and a path
  (`world/villagerFarm.ts`, plain and tested: `plotSpot` where, `nextTask` what next, `SOWN` what grows, `wayRound` the way round
  houses and fields, which every walk uses now). The beds are ordinary beds of `game/farm.ts`; a bed is theirs when it lies in
  one of `villagers.plots` (`owns`), and does not count towards the player's 300. Anybody may water, sow and harvest there, but
  not pull up; build on it and the beds go. The host hands out the work (`farming`: whoever has no other job, one to a field, two
  at a time, a shift of 9 things, then the harvest to the basket) and sends `vp` the fields, `vj` who does what, `vb` the basket; the
  beds themselves go as the farm's own events. With nobody within 190 m the host does one thing every 9 s (`tendAway`). Saved as
  `vfarm` {p, b}. Basket: `BASKET` of each, E takes one, some is eaten at 18:36. Beds keep 1.5 m from bushes now
  (`Vegetation.shrubs`), yours too. Measured with four houses: 0.03 ms a frame, a few ms once when a field is laid out.
  For pictures turn the real player: plants are only packed for where the player looks, not for a camera set by hand.
- **Farming (2027-01-20).** A hoe turns a metre of open ground into a bed of soil, on a grid of whole metres; potato, carrot, wheat,
  corn and pumpkin grow in it. There are no seed items on purpose: one of the crop goes in and several come out (`crop` in items.ts
  is the index into `CROPS`). The rules are plain and tested in `world/crops.ts` (time to ripen 660 to 1400 s watered, half speed
  dry, `WET_TIME` 600 s, a night slept counts, rain waters), the shapes in `world/cropModels.ts` (a bed of each crop at four
  stages, near and far copies, and the single things you carry), the beds in `game/farm.ts` (`Farm`: aim, check, till, plant,
  water, harvest, drawing, capture/restore), and the clicks and prompts in game.ts ("the farm"). Tilling finds wild crops: always
  potatoes when you have nothing at all, then often a kind you lack. The watering can keeps its water in the slot's `dur` and never
  breaks. Grass stays off beds through `setBed`/`inCut` in island.ts (`inSlab` is buildings alone) and `Vegetation.regrow`, which
  only works out the grass of that metre again. Events: `ft` till, `fc` clear, `fp` plant, `fh` harvest, `fo` water; every game
  grows the beds by itself. Saved as `farm` in the world. At most 300 beds. Measured (software renderer): tilling under 1 ms,
  refilling 291 beds 2 to 5 ms every few seconds, idle about 0.03 ms a frame. Meals: baked potato, roasted corn, dough to bread
  (campfire), garden salad. Each villager got one more swap, at the end of its list. First steps has a seventh goal.
- **Pip's flute (2027-01-19).** At `CONCERTS` (five times a game day: afternoon, and by the fire) Pip (`PIPER`) walks to the fire and
  plays one of the eleven tunes in `game/tunes.ts` (all out of copyright; written as note:beats, `notesOf` gives them timing,
  breath and accents). The sound is `Sfx.flutist()`: six real recorded notes in `public/sounds/flute` (CC BY 3.0, credited in the
  menu, README and `CREDITS.txt`; about 200 KB, fetched when you first come within 45 m), never made-up tones: the owner does
  not like those. The host picks the tune and sends `vt`; guests only play what they are told. Talking to Pip pauses it.
- **Speech bubbles (2027-01-18).** What a villager says stands over its head, not in the messages. Each has a queue (`Folk.lines`,
  `speak` / `hush` / `page`; E reads on), `Villagers.talking()` hands the lines and head positions to `ui/speech.ts`: a card each, in the world, on
  every platform (the owner wants to see them only when looking at the villagers: no page elements, nothing at the screen's
  edge). Sprites with `userData.solid` are alpha tested and write depth (`render/mirror.ts`): hidden behind trees and walls, and
  no longer smeared by the lens; the villagers' wish bubble is one too.
  `villagers.say` is only for a message with nobody there to say it (the empty bucket at night).
- **The villagers are silent (2027-01-17).** The owner did not like their made-up voices (they sounded like beeps, and nobody
  could tell where they came from): `Sfx.mumble` and `Sfx.wow` are gone. They speak in text only. Do not add generated voices.
- **Visits, beds, quiet sea and wind (2027-01-16).** `villagers.notice(deed)` (building, chopping, crafting, planting) is called from
  `game.ts`; every 2 to 4 minutes (twice as soon while you work) a free villager within 28 m walks up (`comeUp`: not through
  walls, floors or water), and says a line. Visits are local to each
  player and not sent. Beds: `survey().beds`, `berths()` shares them out (elder first, own house if equal, a cat bed holds one),
  `berthAt()` is the place in the bed; `Folk.bunk` / `abed` lay them down. Mosslings have eyelids (`rig.lids`). No bed: the floor
  as before. **Ambient sound:** the owner finds waves and wind tiring, keep them almost silent. The constant wind was the
  breeze in `main.ts` (`setWind`), now a tenth; surf about a seventh, storm wind about an eighth, sandstorm under half. Measured
  (rendered offline, RMS): breeze 0.019 to 0.002, surf at the water 0.0016. Rain, thunder and the waterfall are unchanged.
- **The villagers' jobs (2027-01-15).** No swaps, and no talk of them, until one of their houses has a bed (`survey().bed`).
  `world/villagerChores.ts` (no scene in it, tested) says who does what when (`JOBS`): Fern plants three flowers twice a day,
  Barkbeard a tree a day once there is a house, Pip (morning) and Tuft (afternoon) bring home two fish each. Limits: 9 trees and
  42 flowers within 57 m, 6 fish in the bucket. `findShore` looks for the way to the water a little each frame, and again
  when a house is added. What they plant are ordinary saplings and flowers, so they save, sync, grow and can be cut or picked;
  `Vegetation.VILLAGE_POOL` adds room for 9 more planted trees of each kind on the planet (after all others: saves go by number).
  Only the host plants and counts (`villagers.remote` for guests). The bucket is the world's: `vfish` in the save, event `vk`
  (a change of -1 from anybody, a catch only from the host). A job nobody was near enough to see counts as done when its time is
  up, if the village was seen this session. The bucket is number 4 in `target` / `hint` / `talkTo`.
- **No first-time stalls (2027-01-14).** Shaders were built when a thing first showed, during play. The largest cause: the hand
  torch's light (`handLight`) went by a list of meshes that was empty while loading, so it lit everything; every shader was
  built for 8 lights, then built again for 7 once the game ran. It now goes by a layer bit only the hands have (0x20000000; the
  hands are on 0x28000000). Which lights reach a mesh is part of its shader: never change a light's mesh list, or switch a light
  on, during play.
  - `render/parade.ts`: during the warm-up (`prewarm` in main.ts) one mesh of every kind (material + vertex data) is forced on
    and drawn, 40 a frame (4 on phones and headsets), then all once more when every shader has arrived, so the sea mirror's and
    shadows' own versions are there too. `game.warm()` makes, a slice a frame, every held item (`ViewModel.warm`), every tree
    shape's triangles and stump (`TreeCuts.warm`) and every dropped item's mesh. The sea mirror is kept on meanwhile. Anything new
    that is built on first use belongs in `game.warm()`. The wait is capped at 25 s (`?warmall`: no cap, for slow test machines).
  - `game/cuts.ts` copies the untouched part of a tree in blocks instead of vertex by vertex (felling 56 to about 25 ms High,
    19 to 9 Low). Two one-triangle meshes (`warmBark`, `warmWood`) are never disposed: they keep the shaders loaded.
  - Measured through the real Play flow (software rendering, worst script time of one frame, before to after). Low: looking round
    459 to 45 ms, switching items 346 to 63, tree 591 to 21; new shaders after Play 31 to 1. High: 986 to 50, 593 to 98,
    994 to 30; 45 to 2. `?go` skips the warm-up, so never measure this with it.
  - High costs less: ambient occlusion's blur at half size (about 440 to 410 ms at 480x300, same picture; `?blur1` for the old
    one), MSAA 4x instead of 8x in "max", and `render/pace.ts`: at most 2560x1440 pixels unless a resolution was chosen, and up to
    three steps fewer (to 67% of the width, 88% on Low) while frames stay over 19 ms; a step that does not help is taken back.
    Not in VR. `?nopace` switches it off. Unit test: `tests/unit/pace.test.ts`. Not yet tried on a real graphics card.
- **The lens focuses on what you point at (2027-01-13).** `render/lens.ts` read its picture from `pp.inputTexture`, which is
  empty when the prepass hands its own picture straight to the lens (`_forcedOutputTexture`): the meter then never ran, the
  focus stayed at infinity and the exposure did nothing. Now it reads the lent picture first, and nothing blurs until the
  meter has read once. The focus is the distance most looks round the middle agree on (it was an average, between a small
  thing and its background), follows about three times faster than the light, and has some slack so the whole subject is
  sharp. Checked by reading the meter against known distances: Low with every edge smoothing, Medium with contact shadows,
  High with and without them. See-through things still take the blur of what is behind them.
- **The villagers' village (2027-01-12).** `survey()` now returns `homes` (finished houses, nearest first, at most 4): bed and
  light are asked for in the first only, then a new house until there is one each. Villager `i` lives in house `i % homes.length`.
  `GIFTS` (five, one villager gives them when you talk) and `SWAPS` (one a game day with each, in turn; talk to hear it, talk
  again within 30 s to swap) in `world/villagers.ts`, through `Villagers.bag`. What a player got is that player's own: `pack()` /
  `unpack()` in the character's save as `vil` (`net/world.ts`); saves without it start at none. Not sent to other players.
  Any finished house within 45 m of the shelter counts, a player's own too.
- **The little villagers (2027-01-11, planet only).** Made from the owner's two pictures. `world/villagerModel.ts`: `Clay` sculpts
  soft bodies (blobs melted together, meshed with surface nets) and stands thousands of small solid tufts on them (`fur`), all
  vertex colours on `bodyMaterial()`, no pictures and no special shader. `buildMossling(look, lod)` (three looks), `buildBarkbeard(lod)`.
  Low: about 22k triangles a Mossling, 31k Barkbeard. High and Medium: 98k and 143k. Drawn within 85 m, made one a frame.
  `world/villagers.ts`: the clearing (`findClearing`, same for everybody), the shelter (`buildShelter`), routines by the clock,
  and `survey()`, which reads what stands within 45 m of the shelter and says what is needed next: floor, walls, door, roof, bed,
  light. **Nothing is saved or sent for them**: the pieces are saved and shared already. A house is a room of foundations with
  every side closed, a doorway and a roof; then they live in it, and go back to the shelter if it is opened up again.
  `building.keepOut` keeps foundations off the shelter. Tests: `tests/unit/villagers.test.ts`.
  Cost in software drawing, all four filling the view: Low 198 to 232 ms, headset 251 to 330 (noisy), High 1411 to 1622; nothing
  when they are out of view. Each player's villagers follow the shared clock, but stop and turn for that player only, so two players
  can see them a few steps apart. Not tried on a real phone or Quest.
- **The realism round (2027-01-10).** Five pieces made side by side and merged. Tuned after the merge: warmer sand, `ip.contrast`
  1.08, moonlight 1.2, thinner high wisps, rougher wet sand (the sun and moon lay on it in white blotches), a smaller noon glint on
  the sea on Low, and the reef visible from further off.
  - **Trees, bark, bushes.** `plants.ts`: `addBole` (uneven trunk, ribbed foot), `addLimb` (limbs, roots); a jungle crown is pads on
    limbs, a bush is lumps with shoots, and every level is built from the same ones. Bark is marked by its texture coordinates
    (`BARK_UV`, `BARK_SCALE` in foliage.ts), not by colour. `barkTexture` in leaves.ts: r and g slope, b height, a blotches;
    `FOLIAGE_LEAN` (Low, phones, headsets) reads it once. `folGlow` is the light through leaves. In a plugin, `normalW` can be
    changed in CUSTOM_FRAGMENT_UPDATE_ALPHA, not in UPDATE_ALBEDO.
  - **Chopping.** `game/cuts.ts` (`TreeCuts`) slices the tree's own mesh, so any trunk shape works. Notch depth comes from
    left/total and its side from the hitter's position: no network or save change (the height is local only). Up to 6 notched trees
    are live within 42 m. Stumps are instanced per tree geometry. `render/grain.ts` gives wood, stone, cord and cut timber in
    object space with no textures. The idle hand is `REST` in `game/hands.ts`: keep `roll` negative, or the thumb goes outside.
  - **Sky, clouds, night.** `world/skyLight.ts` holds the clear sky's colour twice (GLSL `skyColour`, TS `skyAt`): change both
    together. `world/clouds.ts` (`CloudMaker`) ray-marches clouds into a round picture of the sky (2048 High, 1024 Low and
    headset), a strip a frame, three pictures in turn; `skyDeco.ts` reads it shifted by walk and wind, so clouds stay over the
    land. `Atmosphere.light` includes the long dusk; `day` goes by the sun alone and gameplay uses it. The `moon` light is never
    enabled: the `sun` light turns round at night and does its work, with shadows. ShaderMaterial keeps a reference to vectors
    you set: never reuse one Vector2 for two uniforms.
  - **Ground.** `scripts/build-ground.py` paints three tiles (`ground_detail`, `ground_relief`, `ground_litter`). `render/litter.ts`
    maps where leaves lie; ground shader and grass share its numbers (`litterAt`). `bedrockGLSL` (materials.ts) is the one rock
    colour for ground, ledges and boulders. `Vegetation.floor()` places ledges, stones and leaves: scenery, not nodes, no
    collision. Boulders and ore now dissolve between levels. Trap: a texture read with a bias that changes per pixel is slow
    (`sharp` in terrain.ts and `textureLod` instead).
  - **Sea.** `island/ocean.ts`: per-pixel depth from `drawnBed`. `SOAK` must match the `below` line in terrain.ts and the albedo
    line in seabed.ts. `own` (1 to 5 m of stray): the surface draws the bottom below it itself, so no shelf edge is outlined.
    `hem` / `lip`: the waterline and its foam. The 4.5 cm shore swell is drawn only, `surfaceAt` does not know it.
  - **Measured (software renderer):** walking flicker on Low, planet 0.33 to 0.13, island 0.08 to 0.03, no pops; tree switches as
    before. Forest frame once the sky has settled: headset 406 to 410 ms, Low 352 to 365, High about 1515 to 1708 (9 to 16% dearer). For the
    first second or so and after a time jump the cloud picture adds 50 ms on Low and more on High. Not tried on a real phone or headset.
  - **Still not right:** only two jungle tree shapes, berries are plain balls up close, big rock humps are smooth in outline, cloud
    shadows on the planet do not match the clouds, High wisps fan out a little.

- **Trees and bushes dissolve between levels (2027-01-09).** `render/lodFade.ts` (LodFadePlugin on palm, jungle, bush and their
  pictures): near a hand-over a copy is in both levels, and each pixel shows one or the other by the real distance, every frame (last
  22% of the distance, `LOD_FADE`). The distances travel as a thin-instance attribute `lodBand`, filled in by LodField; without it a
  mesh is drawn as before (felled trees, oasis, islets). Full shapes reach further (`NEAR` in vegetation.ts). Measured on Low, one bush
  walked up to: the switch was 3.2 times the usual change of a step, now none stands out. Cost with the soft grass below: Low meadow, three
  runs each, 323 to 485 ms before and 331 to 408 after, no difference to be seen (software renderer); High forest 596k to 657k triangles, shadows 261k to 310k. Rocks still swap at once.
- **Grass vanishing and flickering on phones (2027-01-09).** The grass was set by `heightAt`, but the drawn ground is flat triangles
  between points up to 4.4 m apart on Low: a third of the tufts sat over 10 cm (up to 30) under it. Far tufts are drawn taller, so
  they showed from afar and sank from sight as you came near. Now `drawnGround(x, z, out)` in `render/ridge.ts` gives the height and
  slope of the ground as drawn: grass, ferns, wild flowers and the trunk shadows use it. **Anything small that stands on the ground
  should.** Each ring holds its tufts from where it starts to fade in (`r0 * 0.8`). Low no longer culls grass behind hills.
  Flicker (pixels blinking per 1000 a frame, 4 mm steps by the sand, Low, mean of 7 wind positions): planet 0.78 to 0.33, island 0.38
  to 0.08. Most of it from `softBlades` (`render/grassLod.ts`, Low only): the blade's edge is blended over one pixel instead of cut
  out, with depth written and no sorting (`alphaIndex` 4, after the sky). Also no stray tufts on bare sand, short tufts narrower
  instead of squashed, calmer blade colours. MSAA 4x (Graphics) brings the planet to 0.21. Not tried on a real phone.

- **Faster under the trees, undergrowth, sunbeams (2027-01-08).** The owner asked not to draw what is out of sight, and to spend
  the time won on looks. Measured per render pass (software renderer, 960x540, planet forest, before/after, ms a frame): High
  3005/1524, Medium 1272/1025, Low 389/327; High meadow 1789/1524, beach 1007/891; headset forest 379/358; island forest on High 3746/2033 (the old one measured with another job running).
  (1) Shadows were half of every High frame in the forest: leafy crowns overhead fill the near rings many cards deep. Now High has
  3 rings of 1536 (was 4 of 2048), Medium 2 of 1536; `render/shadowTurns.ts`: every ring but the nearest is drawn every second
  frame, keeping its picture and matrices (drawn at once after a bigger move or turn; `?allshadows` turns it off); jungle trees
  cast from their far shape (`LodField.shade`, a mesh on no layer except while the shadow map is drawn).
  (2) `render/ridge.ts`: what the land hides. An elevation line in 128 directions round the camera, worked out every 2.5 m;
  `behindLand(x, z, r, top)` leaves out ground tiles, plants, grass, sea floor pieces and (planet) any small mesh. It errs on the
  side of drawing; `tests/unit/ridge.test.ts` checks that nothing hidden can be seen, island and planet. `?noridge` turns it off.
  (3) `ThreeMirror.buried`: outdoors above the water, nothing deeper than 12 m is mirrored (caverns, deep sea life). The sea floor's
  pieces are gathered only the way you look; small ones only near you from above. Each LOD level has its own bounding box.
  (4) Ferns (`buildFern`) and big leaves (`buildBigLeaf`, `bigLeafTexture`) round the big trees, 13/9/4 a tree on High/Medium/Low,
  with their own dice: not nodes, so saves and multiplayer numbering are untouched. Not harvestable.
  (5) Sunbeams in `render/lens.ts` (only with an aperture set, so High by default): a quarter-size pass over the last frame's
  depth, `lens.light.beams`, strongest with a low sun.
  Careful when measuring: a pile of unplaced trees stands at the planet's centre (sea floor); pick forest spots with ground above 5 m.

- **Planet: see further, camera lens, building (2027-01-07).** The owner wanted it as realistic as possible, "camera simulation",
  houses that follow the curve, to see further ahead (hard to find the way), and said the clouds moving along gave vertigo.
  (1) Gentler curve near the ground (`curve` in planetBend.ts): the sea's horizon is 37 m off at eye height (was 23), tall trees
  show to about 180 m. The compass strip points the short way round and gives the distance home (bed, else the first beach).
  (2) `render/lens.ts`: one pass before the default pipeline: aperture (thin lens, autofocus on the middle, hands always sharp),
  exposure (a one pixel meter blended over time, no readback), highlight roll-off, sun flare hidden by what is in front, grain.
  `Quality.lens` ("off", "light", "f8", "f4", "f1.8"), `#g-lens` and the VR panel list; High f4, Medium and Low off, never in a
  headset. Its depth comes from the prepass. Babylon splits shader source on `;` even in comments: none in shader comments.
  (3) Clouds stay over the land as you walk (`walk` in skyDeco.ts; island too). Cloud shadows on the planet: worked out per
  vertex, off the sun's light only (`bendProgram`). Haze grows with the distance, less as you climb. Softer cirrus.
  (4) The bend starts at the feet, not blended over 1.5 to 6 m, so floors and walls do not warp as you walk. `game.dir` goes through
  `flatAim`: what you aim at is what you hit (within 0.01 degrees inside 9 m). All pieces placed by aiming, checked.
  (5) Grass: tall dry drifts and short turf (height in the instance matrix, colour from its shape in grassLod.ts).
  Sky box turned a little: looking exactly along its corner left a white wedge.
  Measured (software renderer, both builds side by side, ms, before / after): Low beach 308 / 340, under a tree 229 / 271,
  forest 228 / 247, diving 310 / 336; headset 333 / 417, 250 / 270, 220 / 234, 308 / 358 (still under the island's cost).
  High forest 814 / 1153, all of it the lens (off: no dearer than before). Medium: the "light" lens added 20 to 40 %, so it is off there.

- **Planet mode (2027-01-06).** The owner asked for a small planet to walk right round in under five minutes, lush with grass, trees
  and palms, with water that follows its shape, our water shader and everything the game has. Island / Planet switch on the main
  menu; saved apart (`castaway.bjs.planet`); room codes of a planet start with P and take a friend to the right world. Walking
  round is 840 m, 3 min 25 s (radius 134 m). One sea with an islet, three lakes, a creek, a high hill, rock, 16 cave ways in,
  huts, wrecks, slide, stone circle, 11 springs. Not there: the open sea, the storms at sea, the Arctic. How it works: the
  architecture map above. Friends and animals are always at their copy nearest to you (`near`), so hits and name tags work across the
  join. Building is refused within 5 m of it. The map screen shows the whole planet and repeats across its edges. Tests:
  `tests/unit/planet.test.ts` and the "planet" smoke check.
  Measured (software renderer, ms per frame, planet / island, each world's own spots): Low beach 287 / 412, forest 209 / 337,
  diving 283 / 349, looking up under a tree 226 / 184; headset 332 / 458, 214 / 362, 321 / 317, 250 / 192.

- **Hands hold things properly.** The thumb was folded inside the rock (and most round things). Every `Grip` in `game/hands.ts` was
  refitted against the realistic hand's skin (measured distance to the item: touching, not sinking in); `Grip.ty` turns the thumb about
  its length so it bends round a thing. VR: a Quest grip leans back 45 degrees from the pointing ray, so `VRHand` now puts the thumb's
  side along `VR_HANDLE` and carries things in the screen's own grips (`hold`); only long tools, the torch and the flute are still
  drawn by `vr.ts` `setHeld`, their handle through the fist (`VR_TOOL_AT`). `net/avatars.ts` uses the same angle and place, so others
  see the same hold. Your own arms in VR: the realistic model's
  forearm reaches back to the body's elbow (`Avatars.fpElbows` to `VRHand.sync`), the body's own forearms are hidden; the Bora body's
  arm joints are pinned to the puppet's when reaching for controllers (`pose(reach)`; before, its arms ran on past the hands).
  Checked in an emulated Quest 3, not on a real one.
- **VR: vitals and quick slots out of the way.** `VRPanel.HUD_AT` (`vr/panel.ts`): the panel's right edge reached the middle of the
  view; it is now 14 degrees left of it and lower. Its left edge is at 39 degrees; much further and the right eye loses it.
- **Multiplayer: joined, but nobody saw anybody.**
  - Cause: right after joining, the guest's game stands still while it builds the host's island (and again when VR starts).
    The host dropped anyone silent for 6 s. The guest took the closed connection for "the host left", skipped rejoining and
    opened a second, empty room under the same code. Reproduced with two emulated Quest 3 (iwer) over PeerJS.
  - `net/session.ts`: 25 s of silence allowed (90 s until a joiner has sent their first position), and a game that itself
    stood still does not count that time against the others. Really leaving is still at once ('bye', or the link closing).
  - Only a 'bye' means the host left (`HOST_LEFT`). A closed link means try the same room again (4 times, 10 s each), and a
    guest about to take over tries to join first if the code is still in use (`lostHost` in `main.ts`).
  - `net/transport.ts`: a host whose line to the matchmaking server drops (headset asleep) takes its code up again.
  - New smoke check "two players see each other" (`?net=local`), with a 9 s standstill. Not tried on two real headsets.
- **A living sea floor, and the surface seen from below.**
  - `world/seabed.ts` is rewritten: 13 kinds (rock, boulder, kelp, tall kelp, grass, weed, branching coral, knobs, fan, brain,
    urchin, star, shell), all thin instances, drawn out to 40 m while you are under water. SeaPlugin gives them their looks
    (stone with crusts, turf and sand; pores; winding ridges; light through leaves) and the sand's web of sunlight.
  - Two traps: Babylon shares compiled shaders between materials whose defines are alike, whatever their plugins add, so each
    look sets its own define (SEALOOK, SEAAMP); and it checks for a colour per copy only once, maybe before the mesh has
    copies, so the plugin asks for INSTANCESCOLOR itself (the corals had always been drawn without their colours).
  - Plants are cut from one sheet, `seaPlantTexture` in `render/leaves.ts` (`SEA_UV` says where each one is).
  - `island/ocean.ts`: from below, the sky comes in through a round window overhead and the rest mirrors the blue water
    (uniform `uwFog` = the water's colour and thickness), fading with distance like everything else down there.
  - `world/atmosphere.ts`, `world/terrain.ts`: brighter, clearer water; reds fade less while your eyes are under
    (`seaEyes` in `render/materials.ts`), so the sand is no longer neon cyan.
  - `deepBowl` in `main.ts`: blue under the reef's edge when you look out from the beach (it used to show a brown plane from
    a far place through the clear water, with a hard edge).
  - The sea's shader works out only what is seen: from below it skips the glitter, foam and storm of the upper side; and on
    Low the things on the bottom are drawn to 30 m under water (the water hides them by there).
  - Measured against the build before the hands and trees (software rendering, whole frame, ms, old to new). Headset diving,
    four directions, runs taken in turn: 266, 349, 311, 215 to 295, 400, 349, 218 (about 10% slower). Phone, before those
    two savings: dive 188 to 199, beach 270 to 285, forest 228 to 237. Not tried on real devices.
- **Hands with real skin, jungle trees with real boughs.**
  - Skin: `scripts/build-hands.py` lays the arm out for painting (the left arm copies the right's layout) and, with
    `--rest FILE.npz`, writes its rest shape; `scripts/build-hand-skin.py FILE.npz` paints two pictures from it
    (`assets/hands/hand_relief*.webp`, `hand_tone*.webp`; `_s` are the half size ones for Low). Everything is worked out on
    the 3D shape from the joints, so there are no seams. Run `node scripts/pack-models.mjs src/castaway/assets/hands/hands.glb`
    after rebuilding the model. `render/skin.ts` (SkinPlugin, set by `userData.skin` on the three material) tints the pictures
    with the player's own colour and adds the red light that comes out of skin just past the shadow's edge.
  - The forearm is stretched evenly to the rig's length (`net/bora.ts` makeArm): all of the stretch used to be at the wrist.
  - The old jointed hand no longer shows while the model loads: the loading screen waits for it (`fpArmsPending`).
  - Trees (`world/plants.ts` buildJungleTree): each mass of the crown is 9 to 13 small sprays on twigs of its own, no opaque
    cores; leaves in `render/leaves.ts` crownTexture are drawn at their true size (they were about 25 cm long).
  - `render/foliage.ts`: no shine on a leaf seen from its far side (it burnt leaves near the sun to white, most on headsets).
  - Measured against the build before (software rendering, whole frame): phone the same; headset 4 to 5% slower on the beach
    and under a tree, the same in the forest. Draw calls +1, triangles +3 to 5% in the jungle.
  - The smoke test's `ONLY` is one plain piece of a check's name, not a pattern: "a|b" matches nothing and still exits 0.

- **More photographic: water, plants, light and colour.**
  - Water (`src/island/ocean.ts`): clear by path length, the bottom's own colour done in the terrain shader (`below`), three
    ripple sheets and a smeared mirror on Medium and High (`#define FINE`), one read each on Low. Colour is blended so that
    reflections and glints keep full strength over clear water. A headset tone-maps before blending, so the sea tells
    `render/headsetTone.ts` what light is behind it (`hsBehind`); without that, clear water turns to milk there.
  - Caustics: `causticTexture` (`src/island/tileNoise.ts`) traces light through waves once at the start. R is the web; G is two
    webs already combined, so Low reads it once (two filtered reads cost 20 ms a frame in software rendering).
  - Leaves (`render/leaves.ts`): drawn sprigs, crowns, a palm frond and a strip of grass, with mip levels of our own that keep
    thin leaves from vanishing with distance. 512 px on Low, 1024 above. `buildPalm(seed, detail)` bends frond strips;
    `userData.top` is the perch and the height used for felling. `leaf()` in `world/plants.ts` turns a hex into a natural green.
  - Grass: `buildTurf` is strips of the grass picture. The swapped-in clumps had never received shadows (old bug, fixed).
  - Colour: saturation curve 32 to 6, contrast 1.15 to 1.12, bloom only on real highlights, brighter shade.
  - Cost, old against new: draws about the same everywhere; triangles facing inland from the beach High 1.53M to 1.65M, Medium 878k to
    928k, Low, phone and headset unchanged; jungle slightly fewer. Full frames in software rendering on the phone profile:
    sea 2 to 4% slower, jungle 9 to 14%, beach about 10% or more. Startup unchanged. Not yet tried on a real phone or Quest.

- **Looks and speed pass on every platform** (five parallel passes, merged and measured together). Draw calls and
  triangles looking inland from the beach, before and after: High 1037 / 3.3M to 293 / 1.53M, Medium 1279 / 1.76M to
  190 / 878k, Low 377 / 663k to 120 / 325k, phone 409 / 680k to 120 / 334k, headset 374 / 663k to 116 / 325k. Measure
  again with `tests/smoke/audit.cjs` (software rendering: trust the counts, not the milliseconds).
  - Draws: `render/rig.ts` joins rigid parts into one draw per material (`userData.rig`); the mirror skins on the GPU;
    `userData.seen` is how far away a thing is still drawn; `render/frameCost.ts` skips hidden meshes early.
  - Plants: `LodField` in `render/inst.ts`, one mesh per detail level per plant shape, culled to the view. New canopies,
    grass and flowers. Fallen or chopped trees still work through the same slots.
  - Ground: `world/terrain.ts` is ONE mesh with stitched levels of detail per tile (there is no `terrain.tiles` any more).
    Textures are `assets/ground/ground_detail.jpg` and `ground_relief.jpg` (packed). `terrain.coarse(n)` gives a rough copy
    that shares its buffers.
  - Sea and sky: `island/seaMirror.ts` picks what the reflection draws: far shapes for trees, the coarse ground, nothing
    small. `island/tileNoise.ts` holds the shared noise and dusk colours.
  - Loading: `scripts/babylon-deep-imports.mjs` (build plugin) imports Babylon piece by piece. A Babylon feature that works
    by side effect must be named in `render/babylonParts.ts`; `?babylonparts` lists missing ones. PeerJS and the VR parts
    (`vr/xrParts.ts`) load on demand; `render/unpackModel.ts` unpacks the models.
  - Menu: `vr/guiFast.ts` patches two private Babylon GUI methods: check it when upgrading Babylon.
  - Not tried on a real phone or Quest, nor in a real multiplayer room. Known leftovers: grass on Low hills is thin, storm
    water stays turquoise, the water slide is about 98k triangles, multiview is off.
  - Cloudflare: a red mark on a commit can come from the separate preview build (`wrangler preview` from the repo root),
    not from the live site's build.
- **Menu: the world is a still picture behind it** (`render/menuBackdrop.ts`, replaces the 20 fps throttle in the render
  loop). On the first frame the flat-screen board is open, the scene is rendered once with the board's layer masked out
  and the canvas is copied into a DynamicTexture (in `onAfterRenderObservable`, before the browser composites). From then
  on `MenuBackdrop.frame()` stands in for `scene.render()`: it notifies `onBeforeRenderObservable` (the game update lives
  there), `onBeforeCameraRenderObservable` (the GUI redraws itself when dirty), draws the backdrop layer and the board's
  layer straight to the default framebuffer, and notifies `onAfterRenderObservable` (multiplayer sync, the diag render
  watchdog). Babylon animations and render targets pause meanwhile. Measured in the emulator: 384 draws and 19 ms a frame
  closed, 3 draws and 3.4 ms open (phone profile 127 draws, 10.7 ms vs 3 draws, 4.1 ms). Tried first: camera layer mask
  plus `postProcessesEnabled = false`; with the pre-pass renderer the frame only reaches the screen through the
  post-process chain, so nothing was shown. Remaining cost: a GUI redraw (hover, scroll) re-lays out the visible controls
  (about 250 on the Craft tab); hand-culling the craft rows was tried and gained nothing (the ScrollViewer already skips
  rows out of view), so it was reverted.
- **Hands turned over**: `armData(..., flipPalm)`. The new arms reach along Blender's -Y (Bora's the other way), so the
  palm normal from the cross product pointed out of the back of the hand and each hand was rolled 180 degrees (thumbs on
  the far side). `game/fpArms.ts` passes `flipPalm = true`.
- **Hands fix and calmer running**: stretching the new arm model's palm and fingers to the rig's measurements made long
  spindly fingers (its first segments are about 0.6 of the rig's) and put the thumb's base at the rig's thumb joint, so
  the thumb disappeared. `ArmData.keep` (set by `game/fpArms.ts`): every hand bone sits at its own rest place under its
  parent and only takes the rig joint's rotation; the forearm bones are widened (1.3 at the elbow, 1.12 mid) since the
  rig's forearm is longer than the model's. Bora's arm code path is unchanged when `keep` is off. Run/walk motion: the
  hands' `bob` rate is `1.1 + speed * 0.55` (was `1.2 + speed * 1.1`), sprint pump `bob * 1.6` with about half the
  amplitude, walk amplitudes about two thirds; the camera's head bob (`world/player.ts`) runs at `speed * 1.5` (was 2.2)
  with 0.025 m (was 0.035).
- **Realistic first-person arms** (`game/fpArms.ts`, `assets/hands/hands.glb`): the artist's rigged arms
  (`assets-src/fps-hands.blend`) exported by `scripts/build-hands.py` (needs `pip install bpy`, run with `python -I`):
  bones renamed to Bora's names, palm bones folded into the hand, the wrist twist bone moved to mid-forearm, upper arms
  dropped, subdivision level 1 baked, one material. The game reuses Bora's arm code, now general: `armData(mesh, side,
  unit)` and `makeArm(A, material, parent)` in `net/bora.ts` (Bora's `makeBoraArm` is a thin wrapper). The model is scaled
  so its knuckle line matches the rig's (0.064 m); fingers and palm are stretched to the rig's joints each frame, so every
  grip in `GRIPS` fits unchanged. `HandRig.syncArm` makes the arm once loaded and hides the jointed hand, forearm and
  sleeve (they stay as the puppet). Used for every body, Bora included (his own first-person arm is no longer used;
  `setViewLook` removed), and for the VR hands (no forearm). Skin tone: `SKIN_REAL`, recoloured by `setViewSkin`.
  Not meshopt-compressed (see the note in build-bora.mjs about streaked attributes through the mirror).
- **Flamingos rewritten** (`game/nature.ts`, class `Flamingos`): new model (egg body with the folded wings and black
  primaries modelled in, three neck segments `NA/NB/NC` making an S, a separate head with a bent black-tipped bill, legs
  bending at the ankle; the spread wing parts are scaled to 0 while folded). Poses set body pitch, three neck angles and an
  absolute head pitch (head stays level whatever the neck does): feed = body tipped, head upside down in the water,
  sweeping; rest = one leg tucked, neck coiled, head on the back; alert = neck straight up, head turning. Behaviour is per
  flock (`FlFlock`): a shared goal that drifts a few metres every 9 to 21 s, birds keep their own offset and 0.8 m apart;
  a threat within 15 m (24 m if fast) makes the flock wary (walks off, honks), within 7.5 m (13 m fast) it takes off one by
  one: a 1.1 s run on the water, flight with neck out and legs trailing, legs swing down to land, a 0.7 s run-out, then
  wary for a bit. `draw()` reuses module matrices (no per-frame allocation). Checked by scratch `fl2.cjs` (side views)
  and `flsim.cjs` (calm 60 s spread 5 m; wary at 15 m, all flying at 8.2 m, landed and feeding again within 30 s).
- **Menu performance**: the flat-screen menu is the VR board on a fullscreen GUI overlay (`VRPanel.flatUI`, solid,
  over most of the screen) while the whole world kept rendering every frame behind it. Measured (scratch `menu2.cjs`):
  no texture uploads while still, but with the mouse moving the overlay redrew and re-uploaded about every other frame.
  Now the render loop (main.ts) draws the world at ~20 fps while the board is open on a flat screen, and at once on any
  pointer, wheel or key event; Babylon's `_deltaTime` is set to the real gap before each throttled draw so animations
  and the wind keep their speed (game logic already clamps dt to 50 ms). Verified with a stubbed render: 61/s closed,
  20/s open, 61/s with the mouse moving. The overlay's `renderScale` caps its texture at ~2000 px across.

- **Lying felled trees, shadow fade**: (1) A felled tree no longer fades 6 s after landing. `Faller` (resources.ts)
  keeps `node`, `wood` (half the standing tree's `total`), `jolt` and `gone`; it lies until chopped up or until its
  node respawns (`respawnNode` clears it), at most `MAX_LOGS` (40), oldest first. New `Target` `{ type: "log" }` from
  `logHit` (six spheres along the lying trunk) in `findTarget` and in `touching` (headsets). game.ts: prompt "Fallen
  tree / palm ... chop it up for wood (N left)", a hit gives wood at the tool's wood rate via `chopLog`, which breaks
  it up (chips, sawdust, leaves) at 0. Players, skinned animals and stalkers compare distances with logs as with
  nodes. Sync: event `{ k: "lg", i: node index, l: wood }` (`onLog`, `applyLog`). Saves: a depleted node's row gains
  `[wood, direction]` (`logState`), and `restoreNode` lays it straight down (`fell(..., lying)`); old saves just have
  none. A felled palm drops coconuts only for the client that felled it (`local`). (2) Cascaded shadows stopped dead
  at `shadowMaxZ`; a low sun threw far crowns onto open slopes as blobs with no trunk (player screenshot from a raft).
  `render/shadowFade.ts`, imported first in main.ts, patches Babylon's `lightFragment` include so a CSM shadow eases
  to nothing over the last 40% of the range (warns and does nothing if the anchor text changes on a Babylon update).

- **Bushes and leaf light**: bushes rendered near black. Isolated in a test page (scratch `bdiag.cjs`, a bush's pixels
  with each factor switched off): `twoSidedLighting` flipped the outward crown normals of back-facing leaf cards into
  the bush (18,34,17 to 124,146,73 when off); SSAO on PC High darkens them further (left as is). `bushMat.twoSidedLighting
  = false` (vegetation.ts). `buildBush` (plants.ts): brighter greens in three tints per bush (yellow, blue, plain green;
  one extra `rnd()` draw, so shapes changed), a lighter core, card normals leant 0.42 to the sky. Sheen removed from
  `foliageMaterial`: on grass against a low sun it turned meadows frosty white (A/B in scratch `sun.cjs`), and it cost
  about 6 ms per frame on PC High in the emulator. New: light through leaves in FoliagePlugin
  (`CUSTOM_FRAGMENT_BEFORE_FOG`, albedo x sun colour x pow(dot(view, sun), 4) x an edge-on term, not on bark), fed by
  `Wind.sunDir` / `Wind.sunCol` from `Atmosphere` (0.6 x sun intensity, zero at night and underground); no
  measurable cost.

- **TAA switched off**: the player saw grass and trees flicker lighter/darker/red while moving, and the game was slow.
  Reproduced headless (scratch `flick.cjs`: frames stepped by hand while moving): with TAA the mean brightness jumped
  about 2 levels frame to frame with colour-tinted differences on grass and trees and a darker, softer image; without it
  the change was smooth. TAA also forced the prepass (an extra geometry pass) on phones. `TAA_ON = false` in main.ts
  (pipeline never created, prepass off on phones again), presets back to max / fxaa / fxaa, a saved "taa" choice falls
  back to the preset, the option is gone from the menu and VR panel. `VELOCITY_FIX` and `ScreenStillPlugin` stay (they
  only act when a prepass with velocity is on, which SSAO2 does not request). Leaf sheen measured: no clear cost.

- **TAA, WebGL draw savings, materials pass**: (1) `TAARenderingPipeline` ("taa") is the new default `aa` on every flat
  screen preset (`quality.ts`, `"taa"` added to `Antialias`, the `#g-aa` select and the VR panel list); headsets have no
  post pipeline, so none there. `reprojectHistory` + `clampHistory` need correct prepass velocity, so every vertex plugin
  that moves `worldPos` (seabed, grassLod, impostor, foliage, forest wind) appends `VELOCITY_FIX` from
  `render/velocity.ts` (the velocity is computed before `CUSTOM_VERTEX_UPDATE_WORLDPOS`). The first-person hands and held
  items (`metadata.viewModel`, CPU skinned in world space) get `ScreenStillPlugin` (zero screen velocity); excluding them
  from the prepass smeared worse. `factor` 0.2 on touch, 0.15 on PC (0.05 washed out thin grass). Enabling the pipeline
  appends it to the camera, so `setAA` re-attaches castawayPipeline and ssao after it to keep TAA first. Fallback to FXAA
  if unsupported. (2) Snapshot rendering is WebGPU only and the game is WebGL (Quest XR needs it), so instead thin
  instance hosts at identity get `freezeWorldMatrix` + bounding-sphere culling (main.ts, every 120 frames); measured gain
  is small (activeEval 2.36 to 2.25 ms on an emulated phone). Material `freeze()` was rejected: it skips plugin and
  light uniform binds (day/night, wind). (3) `surfaceWet` (render/materials.ts) is set by `Weather.apply` from `wet`.
  Terrain: per-surface roughness via a global `terrRough` written in the albedo block (dry sand 0.96, washed strip 0.3,
  grass 0.82, jungle 0.88, rock 0.7), rain darkens by porosity and drops roughness, puddles (0.08) only on flat non-grass
  ground. Rocks darken and gloss with `rockWet` (not the raft-local variant). Foliage: `sheen` 0.45 pale green, and
  FoliagePlugin sets roughness 0.62 for leaves and 0.93 for bark (vertex colour test). Checked on PC High and an emulated
  iPhone, dry and with `weather.wet = 1`.

- **Mobile stutter and floating islet palms**: profiled a walk in an emulated iPhone (scratch scripts: per-call timers on
  game systems, GPU upload counters, a log of runtime shader compiles). Causes found: (1) `Atmosphere.capture` re-filtered
  the sky cube with `HDRFiltering` at its default 4096 samples and built its shader afresh every run (Babylon disposes it
  after each prefilter); captures were forced by every 0.15 change in overcast + gloom, so every ~6 s as a storm built.
  Now a second copy of the filter effect is kept (`keepFilter`) so the cache always hits, quality is 64 (phones and
  headsets, `beSlowSky`) or 256 (PC), and slow-sky devices re-capture every 1.5 h or on a 0.35 weather change.
  (2) `VRPanel.update` set the wrist vitals bar widths every frame on every device, so the 2048x1280 wrist GUI was
  redrawn and uploaded every frame on phones; now the wrist only updates while enabled, in whole percents. (3) Islet
  palm impostors reached 1000 m but `OpenSea` builds islet ground only within 650 m from the main island; islet kinds
  are now hidden unless `OpenSea.shows(x, z)`, recull on islet build/drop (`onChange`). Seen but left: idle particle
  systems call zero-length buffer updates each frame (negligible); a GlowLayer compiles 5 shaders the first time it is
  made (one-off).
- **Mobile grass popping fixed**: in lite mode (phones, headsets, PC Low) the rings are small (10/22/36 m). Ring 0 in Thin
  mode shrank 3 of 4 tufts away between 6 and 10 m, then ring 1 restored the density, so tufts shrank and regrew all
  the time while walking; the 22 m cards were also too close. Now lite uses real clumps (`nearN*4` light tufts) in every
  ring beyond 0, and with `GrassLodPlugin.clumps` on, Thin-mode tufts carry to r1 and dither-fade like keepers instead of
  shrinking, with distance growth cut from 1.6 to 0.5. Mobile grass triangles 39k to 69k (462k total).
- **Grass popping fixed**: the near ring (3-tuft clumps) handed over at 16 m to baked cards of 12 tufts, which read as
  separate turf patches; each one crossing the line swapped at once. Now the middle ring (level 1) is real grass too:
  clumps of `nearN * 4` light tufts spread over its cell (`t.cell * 0.5`), same material; cards only in the far ring.
  `nearN` 2 on PC (1 lite). GrassLodPlugin cross-fades every hand-over over the last 20% before the line: a fragment
  dither (interleaved gradient noise on gl_FragCoord), the outgoing keeper drawn where dither < (r1 - d) / band, the
  incoming ring where dither >= the same value (varying `vGrassFade`, negative for fade-in). Grass on PC High about
  485 k triangles (150 k with single tufts), Medium 188 k; phones unchanged.

- **Impostors on every device**: `setImpostors(on, from, to, tile, lite)`; main.ts: PC Medium/High full (190/140 to
  720 m, 128/96 px), everything else lite (from `treeCull` to 450 m, 64 px trees, kinds' own sizes scaled by tile/128,
  near grass stays single tufts and the cards hold 4 tufts, 256 x 128 card picture); baked one shape per frame, 6 s
  after loading. `ImpGroup` (render/inst.ts): one picture mesh per tree shape for all its tiles (blocks of a shared
  instance buffer, copied in or zeroed as tiles switch, recopied on a tile's flush), so a whole-island view is 13 draw
  calls, not 82 to 150. Measured on a phone (Low): from the hill +16 draws, about +2 k triangles; in the meadow 27 k
  fewer triangles. Atlases about 27 MB in lite. `reach` on a kind keeps its own `to` past the shared one (islets).

- **Impostors, round 2 (PC)**: the near grass ring (level 0) gets a 3-tuft clump as its `Inst.imp` (real geometry, same
  material and LOD plugin), so its density matches the cards (cells double per ring: 4x fewer instances, 12-tuft
  cards = 3 tufts here); clumps are 12 tufts now. `bakeImpostor` takes a texture (leaf cards: alpha cut and sRGB
  colour in the bake shader). impKinds per kind: `tile`, `from`, `to`, `gain`, `cut` (plugin uniform `impTune`), and
  `quads` kept so tiles made later (the islets, built within 1 km) get pictures straight away. Bushes and berry bushes
  (96 px, 90 to 450 m, gain 0.55, cut 0.28) and islet palms (out to 1000 m) have impostors.

- **Grass cards (PC, with the impostors)**: `Vegetation.makeGrassCards` merges 14 tufts into a clump (colours toned
  0.72/0.86/0.8 so the cards sit with the tufts), `bakeCard` (render/impostor.ts) bakes one side view (512 x 256, kept
  linear: `gammaSpace = false`), and every middle and far ring (levels 1 and 2, mesh and keepers) gets two crossed cards
  as its `Inst.imp`, with a foliage material (wind via the packed sway) and its own GrassLodPlugin; `tall` 0.2 so the
  distance growth goes into width, not height (full height hid the hilltop stones). `setGrassDetail` swaps tufts for
  cards while `grassCards`. Measured on a slope: grass 76 k triangles with cards against 150 k with tufts.

- **Impostor fixes**: a pale, near-white rim round the far trees: the atlases hold straight (not premultiplied) colour and
  the shader divided by alpha; now the 4 views are blended weighted by their own alpha. Trunks: the bake darkens bark
  (red over green) by 0.72, standing in for the FoliagePlugin's bark pattern. Sampling bias -0.8 keeps the gaps in far
  palm crowns; colour trim `IMP_GAIN` 0.88.

- **Tree impostors (PC Medium/High only)**: `render/impostor.ts` bakes each palm and jungle tree shape (the full-detail
  geometries) into an 8 x 8 hemi-octahedral pair of atlases (albedo with cut-out alpha, object-space normals; 128 px
  per view on High, 96 on Medium) in one render: 64 copies of the tree written straight into clip space by a small
  ShaderMaterial. The drawing is a PBR material with `ImpostorPlugin`: `CUSTOM_VERTEX_UPDATE_WORLDPOS` turns the quad
  to face the camera from the instance matrix and picks the 4 nearest views; `CUSTOM_FRAGMENT_UPDATE_ALPHA` sets
  `surfaceAlbedo`, cut-out and `normalW`, so sun, moon, sky, fog and tone mapping are the real trees'. `Inst.imp` is a
  third level sharing the tile's instance buffer (felled and shaken trees follow). `Vegetation.setImpostors(on, from,
  to, tile)`: light 3D copy out to 190 m (High) / 140 m (Medium), pictures to 720 m. main.ts switches it on 3 s after
  loading when not a headset, not touch and tier high/medium; pref `castaway.impostors`, Settings > Graphics > Far trees
  (hidden elsewhere). Measured from the hill: 1.74 M triangles with the whole island's trees vs 1.80 M before (trees to
  260 m) and 2.25 M with 3D trees forced to 720 m. GPU memory: about 56 MB of atlases on High, 31 MB on Medium.

- **Soak test and Bora armour**: `tests/smoke/soak.cjs` (`npm run soak`, needs a preview server) found no leak over
  4 and 6 laps (heap about 385 MB on low; only the islets' per-variant instanced meshes appear once). Bora's armour:
  the pieces hang on the puppet's joints, and `makeBora` hid every puppet mesh each frame; avatars.ts `setArmor` marks
  them `userData.armor` and bora.ts `keep` spares them (they ride on the puppet, so they are cut for the classic
  proportions).

- **Touch pass** (plan 23): `#flute-keys` (8 buttons built in game.ts, `fluteKey` held note; body class `fluting`,
  z-index above `#zone-left`, which covers the left 45% of the screen and swallows taps under it); body class
  `strumming` shows `#build-tools` (the ⟳ chord button) while the guitar is held; a `max-height: 460px` block in
  style.css puts menu, bag and map in a top row (the map button used to sit on the jump button in landscape).

- **Rough edges** (plan 27): penguins.ts huddles spread by area (`0.12 + sqrt(ring) * HUD_R`, HUD_R 1.05 m);
  arcticView `stepTiles` builds the nearest missing land tile before any melt pool (it used to build every pool within
  600 m first, so you could land on undrawn ground). Testing note: high quality in the Arctic runs at about one frame in
  several seconds in the headless browser; test there on low.

- **Sea chart on the map** (plan 26): `MapView.chart` draws below the island texture when zoomed out (`zoom < 1`, down
  to `MAP_ZMIN` = the whole sea): the islets band, drift ice and berg rings, the Arctic coast (`landShore`) to the wall
  (`wallR`), islets and wrecks (`featuresNear`), the Ice Gate once you have been within 1.5 km (pref
  `castaway.gateSeen`), and the bergs themselves (`iceNear`) when the view is under 7 km. The grid and scale bar step
  100 m / 500 m / 1, 2, 5 km. The menu board's map (vr/panel.ts) has a Whole sea button and opens on a 3.2 km chart
  when you are off the island. Text pass (plan 24): "Plant Fibre".

- **Look and feel pass**: terrain.ts grass and jungle albedo brightened (the ground under the blades reads as lawn);
  `Vegetation.setGrassLight(day)` dims the grass materials' albedo at night (blades glowed against the ground).
  atmosphere.ts: the sky dome's own sun never goes below `SKY_MIN` (0.2) and `luminance` (a linear scale in this
  build's sky) rises from 0.12 to 0.8 as it gets low, then fades with `1 - nightK`: the SkyMaterial went near black
  from about 10 degrees of sun. Turbidity rises at low sun. ocean.ts: fine ripples and the sharp specular core fade
  with distance (`fineK`, `coreK`), a broader sheen replaces them far off. A daytime breeze: main.ts feeds
  `sfx.setWind` max(sandstorm, a slow gusting 0.005..0.095 scaled by daylight) outside. `ui/goals.ts`: the First
  steps card (6 goals checked once a second against the bag, structures and boats; pref `castaway.goals`).
- **Plan status**: items 22 (first minutes: the goals card) and 25 (daytime ambience) are covered by this pass.

- **Berg ramps and explorers' camps**: every tabular berg gets `ramp` (arctic.ts `addRamp`: bearing from its id, 5.5 m
  wide, slope 0.3 from the top down to 1.2 m under the sea; `iceHeight` = max(body, ramp), reach grown to cover it;
  drawn in arcticView `iceMesh` as a double-sided wedge). `campOf(berg)` (about half the ramped bergs) puts a camp on
  the top across from the ramp; grotto.ts builds it near you (tent, flag, dead fire, sled with crates) with a
  `DeepChest` of id 1e9 + berg id (the deep's full haul). `window.grottos.campsAround` for tests.

- **Sea current and ice grottos**: `seaCurrent(x, z)` in arctic.ts (1 near the island, 1.6 among the islets, up to 3
  from about 2.5 km out, back to 1 before the Arctic coast) multiplies boat and raft travel in `Boats.drive` and in the
  remote prediction; a message the first time it catches you. Grottos: `grottoOf(berg)` (non-floe bergs over 9 m tall,
  about half of them) puts a mouth where the berg's foot is 3 m under the sea; `world/grotto.ts` (`IceGrottos`) draws
  mouths within 380 m (dark hole in the slope, glowing rim, a shimmer column to the surface), and a swimmer within
  2.6 m goes in (fade). The grotto is one room at x = -16 km, y = 30 (dome of berg ice, icicles, crystals, a pool to
  come up in and dive out of, the ocean mesh hidden while inside); its chest is a `DeepChest` with the berg's id
  (saved, synced and refilled like the deep sea's). `window.grottos.around(x, z, r)` lists them (tests).

- **Ice Gate and the Christmas village**: `world/arctic.ts` adds the wall ring (`wallR(a)` = coast + 650 m, `GATE_A` due
  north, `GATE`, `wallClamp` used in player.ts so nobody walks through it, `signsNear` for the signs within 0.5 rad of
  north). `world/northgate.ts` draws the wall (one ribbon either side of you, rebuilt as you go), the gate (deep blue
  pillars, carved arch, pale banded doors, glowing snowflake) and the signs ("ICE GATE" + arrow, both faces readable),
  with the icebergs' material (`arctic.bergMaterial`). Walking within 3.4 m of the gate's front: `xmasGo(true)` in
  main.ts (fade, `caves.hideWorld(true)`, `xmas.enter`). `world/xmas.ts`: the village at x = 16 km, y = 60, Babylon
  meshes merged per material (root `keepUnderground`), `player.cave = xmas` (flat floor; `resolve` pushes out of
  house walls as oriented boxes and trees/posts as circles; open doorways). 14 walk-in houses (outer ring R 73, inner
  ring R 36), Santa's house at the end of the main path (z -76) with hearth, armchair, milk and cookies, sacks, a tree;
  great tree in the square (spinning star), trees with bulbs and presents, lanterns, candy canes, snowmen, 5 warm
  point lights at night (`includedOnlyMeshes`). The exit gate (local z 117) takes you back in front of the Arctic gate.
  Snow falls there (Snowfall mesh kept). Elves and Santa: later.
- **Arctic shore walkable**: `plateau` in arctic.ts now ramps from `SHORE_Y` (-0.6) to the snowfield over `BEACH` (32 m)
  instead of a 6 m ice cliff; the shelf offshore starts at -0.6. world.fixture.json refreshed (8 Arctic points);
  LAYOUT not bumped (no island nodes changed).

- **Raft engine** (`raft_engine`, workbench): model in `game/engine.ts` (stand, tech box, tubes and wires, an upside-down
  office bottle with 7 butterflies whose wings are kept nodes that flap, `flapWings`). `s.lit` = running; E toggles it
  (`game.openStructure`), synced with a `k: "en"` event and saved like any structure's lit. `Boats.engines` (set in
  game.ts) sums the facings (-sin yaw, -cos yaw) of running engines on a deck; `Boats.drive` adds that push (`b.ex/ez`,
  `ENGINE_V` 4.2 m/s, eased) on top of the oar's `v`. With nobody at the oar, a player aboard becomes its `pilot`: holds
  `helm` without standing at the oar and sends `mv` (with ex/ez), until the engine is off and the raft has glided to a
  stop. Taking the oar (`helm` event with `oar: 1`) takes over; two pilots: the lower id keeps it.

- **Iceberg material**: `world/arcticView.ts` gives bergs their own material (`bergMat`, the ice plugin with the `ICEBERG`
  define): white tops, pale blue walls varying per facet, deep blue veins and strata, turquoise waterline notch, deep
  blue to navy below, stronger blue edge glow. Floes and the land keep the old ice look.

- **No random creak while sailing**: `world/boat.ts` played `sfx.creak()` on 30% of the 2 to 5 s hull-sound ticks; players
  heard it as hitting something. Removed; the splashes stay.

- **Raft holes in the sea fixed**: the ocean shader's deck boxes (kept free of waves) were one bounding box per raft, so an
  L-shaped raft cut a hole in the open water beside it (seabed visible). `Raft.cover` now splits the tiles into a few
  rectangles (`Raft.rects`), `Boats.raftHoles(near)` sends up to `HOLES` = 8 of them, nearest rafts first; the shader
  (`island/ocean.ts`) takes 8 boxes. Unit test `tests/unit/raft.test.ts`.

- **Production plan item 29**: browser smoke tests in `tests/smoke/smoke.mjs` (`npm run smoke`, `ONLY=<name>` runs one,
  `BASE=<url>` tests another server), run in the GitHub workflow after the build. Note: `?go` always starts a fresh
  island; the save test comes back with Continue.

- **Production plan items 31 and 32**: `docs/RELEASE.md` (checklist, rollback, last known good commit) and `CREDITS.md`
  (libraries with licences, assets with their terms; three marked for the owner to confirm), Settings > Credits.

- **Usage reporting: level event**: main.ts checks every 2 s which level the player is in (warp, lava, desert, tiles,
  hide, cats, campaign, town, locations, airstrip, skydive, sky) and sends `level` when it changes.

- **Production plan items 20 and 8**: the customise rows are grouped (Body, Head, Clothes; `GROUPS` in
  `ui/customise.ts`), the Beard row shows only for Bora, a short-landscape layout in style.css. Item 8 (main bundle)
  measured and deferred: 3.0 MB gzip before Play, mostly the `@babylonjs/core` barrel (see the plan for why it waits).

- **Production plan item 21**: player settings in `core/settings.ts` (prefs `castaway.vol.*`, `castaway.look`,
  `castaway.invertY`, `castaway.fov`, `castaway.calm`), read live: master volume in `game/audio.ts` applyGain, voices
  in `game/narrator.ts` (gain node and speech volume), music in `world/skyroom.ts` fadeSong, look speed and invert Y
  in `world/player.ts`, Reduce camera motion gates the view bob and shake, FOV via `onSetting` in main.ts. Controls in
  index.html Settings (Sound, new Controls section). Left-handed VR not done (no mode exists; needs a headset).

- **Production plan items 28 and 30**: Vitest unit tests (18) and a GitHub Actions workflow (typecheck, tests, build).

- **Production plan item 16 (Bora part)**: `makeBora().pose()` keeps one world quaternion per bone across frames and
  `makeBoraArm` precomputes its inverse frames (`frameInv`): no allocation per frame. Walk and first-person checks
  unchanged.

- **Mario replaced by Bob the plumber** (owner's choice; a licensing problem for a public release). `world/druids.ts`
  `BobRig`: the player model's jointed body (`buildPlayer`) in work clothes, beard, teal cap, wrench, animated
  procedurally (same `update` signature as before). The summoning drone is synthesised (`game/audio.ts summonDrone`,
  wired as `druids.drone`); his greeting and thanks use the browser's speech. The 2D secret level's sprite palette is
  his (teal cap, yellow shirt, denim, no moustache). `assets/mario/` (model, summon clip, "it's me" clip) deleted.
  Internal names (`mario`, `marioPos`, `MARIO`) were left as they are; every player-visible "Mario" now says Bob.

- **Production plan items 11 and 12**: `public/manifest.webmanifest` (fullscreen, landscape, icons 192/512 PNG made
  from `icon.svg`, plus maskable), linked from `index.html`. `public/_headers`: nosniff, same-origin referrer,
  Permissions-Policy (xr and microphone self only), and a Content-Security-Policy in REPORT-ONLY mode (it logs in the
  console what it would block). Enforce it once real sessions (multiplayer, VR) log nothing.

- **Production plan items 9 and 10**: the song re-encoded at 112 kbps without its embedded cover art (625 to 359 KB).
  Bora with meshopt compression was tried and dropped: even the filter mode packs normals and UVs as integers, and the
  mirror's CPU skinning reads the raw arrays (streaked skin). The loader keeps `setMeshoptDecoder` for when the mirror
  reads normalised attributes (or after GPU skinning, plan item 13).

- **Production plan item 7, playground out of the public build** (owner's choice): `vite.config.ts` builds only
  `index.html`; plugin `castaway-no-playground` deletes `dist/assets/sponza`, `dist/models/woman.glb` and
  `dist/playground.html` after the build. `npm run fetch-assets` no longer downloads Sponza (`fetch-assets:playground`
  does). The menu's playground link is gone. The playground still works in development (`npm run dev`). dist: 84 MB to
  30 MB.

- **Production plan items 5 and 6, versions**: `PlayerInfo.bv` carries each player's version (sent in `hi`, the host's
  own set at hosting); `net/sync.ts` compares build numbers (`buildNo`, the `v1.N` part) with the host and each joiner
  and tells the one behind to reload. `main.ts` fetches `index.html` every 10 minutes and, if the live build number is
  higher, says once that a new version is out (menu version line and HUD); it never reloads by itself.

- **Production plan items 4 and 4b, errors and usage reporting**: `ui/diag.ts` shows its panel only with `?diag`;
  otherwise 3 errors in 10 s bring up a bar (Reload, Copy details, close). Usage: `net/telemetry.ts` (track /
  startTelemetry; events start, play, mp, err, end; random per-browser id `castaway.anon`; nothing from localhost;
  Settings > Privacy toggle `castaway.telemetry`). The site now has a Worker (`worker/index.ts`, `main` in both
  `wrangler.jsonc`): `POST /api/e` writes one log line per event; everything else is the static assets. Read them in
  the Cloudflare dashboard: Workers & Pages > kr > Observability (Workers Logs, `observability.enabled`). No Analytics
  Engine (it needs enabling in the dashboard first, else deploys fail). Tested with `wrangler dev` locally.

- **Production plan item 3, HTML injection audit**: every `innerHTML` with a variable checked. Player names and chat
  reach the page only through `textContent` (hud.message, chat log) or `esc` (room panel); the rest are game constants
  (item names and icons, numbers). Also hardened: chat text capped at 120 characters, hit damage from the network
  clamped to 0..60 (the hardest real hit is about 46).

- **Production plan item 2, network hardening**: `net/guard.ts` (eventOk: an object with a short kind, all numbers
  finite and sane, text, lists and nesting capped; stateOk for packed player states incl. VR poses; RateLimit 80/s,
  burst 240 per player on the host). `net/session.ts` drops bad states and events before any handler sees them and
  never relays them. The per-event handlers in `net/sync.ts` still do their own field checks. Tested with direct cases
  (18/18); two full game pages in one headless browser cannot keep a room alive (about 1 fps each misses the 8 s
  keep-alive), so the two-player test needs a faster machine.

- **Production plan item 1, saves**: `net/save.ts` keeps the previous save as `castaway.bjs.world.bak` and loads it if the
  main one is damaged; on a full storage it drops the backup, then the paintings' pictures, then tells the player once
  (`setOnSaveProblem`, HUD and the Settings note). Settings > Your island: last-saved time, Export save (all
  `castaway.*`, `outfit`, `name` keys as one JSON file) and Import save (replaces, reloads).

- **Production plan**: `PRODUCTION_PLAN.md` (audit and a phased plan: saves, network hardening, loading size, GPU
  skinning for Bora, polish, tests and CI, release routine, questions for the owner). Nothing implemented yet: work it
  in order and tick items off there.

- **Bora's grip**: his first-person/VR hand now takes the hand rig's measurements each frame (palm length and width,
  each finger and thumb segment starting at the rig joint and stretched to the rig's segment length, `put(..., k)` in
  `makeBoraArm`), so every grip in `GRIPS` (tuned for the rig's hand) closes his fingers and thumb round the item.
  `render/mirror.ts` CPU skinning now also turns the normals with the bones (bent parts were lit as at rest: dark).
  Checked with 12 items side by side with the classic hand.

- **Bora steps 4 and 5**: his own first-person arms and VR hands (see "In progress: Bora"); skin tone fixed.

- **Bora step 3**: Bora wears the full wardrobe (clothes cut from his skin, hat/shades/scarf on bones, packs moved on).

- **Bora step 2**: Bora is a selectable body (Customise > Body) with hair/skin/beard/shorts colours, synced like any
  outfit. See "In progress: Bora".

- **Bora step 1**: the model pipeline (`scripts/build-bora.mjs`, dev deps `@gltf-transform/*`), source in `assets-src/`,
  output `public/models/bora.glb`. Not used by the game yet. See "In progress: Bora".

- **Sky, oar, wake**: the cloud shader (`world/skyDeco.ts`) varies the cover across the sky with two slow big-scale
  noises (banks and clear spells), adds billows, darker thick middles, and a high cirrus layer; `SkyDeco.update` swings
  the overall cover with two slow sines of its own time (fair to cloudy spells, local, not synced). The raft oar's blade
  end is now 2.35 m below the pivot (about 0.8 m under the waterline). `Boats.wake(add)` drops rings into the sea's ripple
  simulation (the 32 m square that follows the player) at the leading corners, sides, stern and oar blade of every boat
  under way; called from main each frame.

- **Crafting list swipe, FXAA back on phones**: the old drag-to-scroll on the crafting ScrollViewer only worked between
  rows (GUI buttons are pointer blockers). `vr/panel.ts` now listens to page pointer events while the flat board is up:
  a drag starting over the pane scrolls it 1:1 with the finger (bar value by the list's hidden height); past 12 px the
  rows stop taking hits until the lift, so a swipe never crafts. Mobile preset `aa` back to "fxaa" (the owner's phone
  runs fine with it; the freeze was the warm-up's look round). `board` is exposed on `window` for tests.

- **Beeps and the Settings page**: the island birds' day song (`game/nature.ts`, `sfx.chirp`: 2 to 3 short sine beeps
  from birds perched unseen in trees) is removed, and so is the chirp when they take off (the flutter stays). The town
  level's own chirps are untouched. Settings: `.gfx-grid` uses `repeat(auto-fit, minmax(min(100%, 240px), 1fr))`, so it
  drops to one column when two do not fit (a fixed two columns overflowed phones between 420 and ~550 CSS px).

- **Phone freeze found**: the owner's phone froze on the first frame in normal mode but played with `?safe&diag`. Safe
  mode skips the warm-up's 360 degree look round and menu opening and turns edge smoothing off, so on touch devices
  (and the mobile tier) the warm-up now goes straight to waiting for smooth frames, and the mobile preset's `aa` is "off"
  (was FXAA). Which of the two it was is not known; both were new on phones. `?safe` and `?diag` stay for future reports.

- **Diagnostics for phones** (`ui/diag.ts`): `?diag` in the address shows a panel (version, loading stage, page and 3D
  frame counts, canvas size, GPU name, graphics lost count, memory, meshes, last errors); it also appears by itself on an
  uncaught error or a lost context. `?safe` skips the warm-up's spin and menu opening and turns edge smoothing off.
  Used to chase the owner's phone freezing on a black screen (Edge and the built-in browser), still unexplained.

- **Phones froze / went black after Play** (owner report, not reproducible headless): most likely GPU memory, after the
  islet vegetation added ~200 meshes and ~600k vertices at load (every islet is its own cull tile with its own geometry
  copies, near and far). Islet trees and rocks are still nodes from the start (same numbers and order), but their refs
  point at a stand-in until you come within 1 km; `Vegetation.buildIslets` then makes that islet's meshes (one per
  ~30 updates, nearest first) and they stay. One shape each (palm, boulder, ore). At load on mobile quality: 1.51M
  vertices / 1405 meshes (was 2.10M / 1752). Still to confirm on the owner's phone.

- **Deploy fix**: the Cloudflare worker is named `kr`, but both `wrangler.jsonc` files (repo root and `BabylonVR/`) said
  `babylon-vr-playground`, so builds deployed to another worker and the live game never changed. Both now say `kr`.
- **Arctic supplies**: frozen logs (pick up: 4 wood) and a new item `frozen_meat` (poor raw; campfire turns it into
  cooked meat). Streamed by `Resources.arcticLoot` in 48 m cells within 150 m of you on the Arctic land (ids
  `ax<i>_<j>_<k>`, the same on every client, not saved: `net/world.ts` skips them); one taken comes back after 30 min.
  Pickups can now have a look of their own (`spawn(..., look)`, `Pickup.key`): the log is a "frozen_log" look of wood.

- **Islet resources, raft deck, sea storm, wave crests**: the islets' palms, boulders and ore are now real vegetation
  nodes (`planIslets` in `world/vegetation.ts`, from each islet's seed, appended after the oasis so older node numbers
  never shift; bigger islets (r > 17) get 5 to 9 palms, 2 to 3 boulders, often ore). `opensea.ts` only builds the ground
  and the chest now. Coconuts under islet palms are scattered last in `resources.ts` (coconut pickup cap 420, others 140).
  Raft decks: `Boats.raftHoles()` fills 4 oriented boxes (from just under the deck to 4.5 m above) that the ocean shader
  discards (`boxA/boxB` uniforms in `src/island/ocean.ts`), so waves are not drawn over the deck. Sea storm: new
  `Weather.gloom` / `Atmosphere.gloom` (eased from the boat storm, fast) darkens clouds, light, haze, fog and the sea body;
  lightning every 1.5 to 5 s once gloom > 0.3. Wave crest glitch: the ocean shader decided "seen from under water" per
  pixel (camera lower than the pixel), so crests taller than the eye were drawn flipped and see-through; it now uses a
  `camUnder` uniform (surface height at the camera), lakes keep the old test. The planar reflection also fades out on
  water above the horizon.

- **Menu readability, start smoothness, version**: Babylon simple buttons did not pass fontSize/fontWeight to their label
  (all button labels drew at the 18 px default); `vr/panel.ts` now patches Button.prototype to pass them on (affects VR
  too). Flat board cap raised from 1000 to 1400 CSS px. `prewarm` now spins the camera 360 degrees round the spawn, then
  opens the board for 0.9 s, then waits for smooth frames. The version is injected into index.html at build time
  (vite plugin `castaway-version`). Still to confirm on the owner's PC: whether any start stutter remains.
- **Swim anywhere**: the old swimmer limit (never further out than you already are, past 340 m, unless within 30 m of
  a boat) blocked swimming from a wreck back to a raft further out. `world/player.ts` now limits swimmers only at the
  sea's edge (`OUTER`), like boats.
- **Mouse look fix**: auto-fullscreen on Play broke mouse look in Edge (the fullscreen switch dropped the pointer lock
  requested at the same moment). Fullscreen is now an opt-in setting, "Fullscreen while playing" (pref
  `castaway.fullscreen`, Settings page); when on, the pointer lock is requested only after fullscreen has settled.
  Default protection against Ctrl+W is the "Leave site?" question. Verified headless: Play click locks the mouse, mouse
  movement turns the view.
- **Rafts, reefs, freezes** (2026-11-12): raft rowing +50% (5.1 / 6.9 m/s). Wrecks get a reef mesh; the bare deep floor
  is streamed in 400 m squares everywhere out at sea; the Arctic meshes cover the whole underwater shelf. WebGL context
  loss: save, explain on the loading screen, reload when restored; stalled loading (25 s) shows recovery advice. The
  owner's PC freezes after alt-tab/screenshots are most likely GPU driver resets wedging the browser's GPU process.
- **Ctrl+W and smooth start**: PC play goes fullscreen with keyboard lock (Chromium) so Ctrl+W reaches the game; a
  "Leave site?" guard otherwise (`leaving` flag for intentional reloads). `prewarm` runs the world behind the loading
  screen until frames are smooth, only then offers Play. If GPU resets keep happening, consider making auto-fullscreen optional.
- **Raft fixes**: deck structures keep their exact deck spot in sync events and saves; the compass check also counts any
  compass standing on your deck. Deck structures use object-space materials (no sliding textures).
- **Sea in every direction**: the old 620 m boat limit removed; the north corridor became radial rings (table above);
  storm narration removed except the no-compass warning; reef storm lengthened; compass distance measures to the main island.
- **Music**: flute (VR: at the lips, right trigger breath, X/Y/left trigger fingers = 8 notes, left grip octave; PC: hold
  click, keys 1-8), guitar resynthesised (pick position, velocity layers, body + room reverb), drum dynamics and rim.
- **Crafting menu**: Essentials (no workbench) listed first (`CRAFT_LIST`, `craftGroup` in `game/recipes.ts`).
- **Flag**: craftable, paintable like pictures (VR paints on the cloth), waves with the wind, works on decks, synced/saved.
- **Arctic, icebergs, penguins, snowfall**, ice material plugin (snow vs glassy ice, fresnel glow, sparkles).
- **Compass, open sea islets and wrecks, gulls, whales at sea, weather at sea.**
- **Anti-aliasing option** (off, FXAA, MSAA 4x, max), deep sea glow and fades, sub view half in/out of water, sub placement.
- Earlier (summarised): raft and submarine, deep sea, big performance pass (reflection and shadow culling), flat-screen
  menu board, furnace fuel, gear slots, butterflies and flowers, desert digging, sandstorm, many VR fixes.

## In progress: Bora, a second playable character

The owner supplied `assets-src/Bora.glb` (an old castaway: white hair and beard, tattoos, shorts; Blender Rigify export).
Decisions (owner): keep both bodies (a "Body" choice in customisation: Classic or Bora); Bora gets the same customisation
(hair colour, beard, skin, shirts, trousers, shoes, hats, shades, bags) but clothes must fit well; in VR the controllers
are hidden and Bora's hands follow the controllers (fingers react to buttons, items held in them).

Plan and state:
1. DONE: `scripts/build-bora.mjs` makes `public/models/bora.glb` (63 deform bones re-parented to each other, face bones
   folded into the head, palms into the hands, all weights re-mapped; hair/beard welded without UVs and simplified;
   15.9k vertices, 1.8 MB). Posing tested in three.js (arm, leg, head bend cleanly). Note: three.js strips dots from node
   names (`DEF-upper_arm.L` loads as `DEF-upper_armL`). The model is about 9 units tall, A-pose, faces +z, materials
   are unlit in the export (replace with lit ones in game).
2. DONE: `net/bora.ts` (loadBora / makeBora). The classic rig stays as an invisible puppet; Bora's bones copy its
   joints each frame (limbs first swung from his A-pose to hang straight, then the puppet joint's rig-space rotation);
   hips follow the puppet's hips; the puppet's wrists are moved onto his hands so held items sit in his grip. First
   person shrinks his head bone (and arm bones on a flat screen). Skin tone: his texture recoloured per tone (512 px,
   shared). The GLB must use separate (not interleaved) vertex buffers: the mirror's CPU skinning reads plain arrays.
   Tested: customise preview, walking with a hatchet next to a classic player.
3. PARTLY: Body and Beard slots added (outfit is 9 numbers; 7-number outfits from older clients get Classic/full beard).
   Hair colour, skin, trouser colour (his shorts), beard style work; Head "Buzz cut" hides his hair. Clothes DONE: `garments()`
   in `net/bora.ts` cuts shirts (T, sleeveless, camp), trousers, boots and sandals from his body mesh (triangles chosen
   by bone weights and height, pushed out along normals, his skin weights) as SkinnedMeshes bound to his skeleton; the
   shorts mesh shows only with shorts. Hat, shades and scarf are small meshes on his head/neck bones (`onBone`); the
   puppet's rucksack/satchel is moved onto his chest bone, squeezed to his size; the name plate sits on his chest.
   Still to do: armour on Bora, skin tint a bit red, a few ragged edges at sleeve holes. Clothes for Bora are made from his own body mesh (vertices of the shirt/trouser/boot regions by bone
   weight, pushed out along the normal, coloured, same skin weights), hats/shades/bags rigid on head/spine bones.
4. DONE (screen): `makeBoraArm` in `net/bora.ts` cuts his forearm and hand (18 bones) from the body; `HandRig.syncBora`
   in `game/hands.ts` poses it from the first-person rig's elbow, wrist, finger and thumb groups (each bone's "hand
   frame", y along the bone and z out of the palm, lined up with the rig joint's; the palm sign was found by testing).
   `setViewLook` (main applyOutfit) tells the hands which body you play. Mirror: textured materials can glow
   (emissiveMap). Skin recolouring now by brightness from the swatch's sRGB value (three's Color is linear: was red).
5. DONE, NOT TESTED ON A HEADSET: `VRHand.sync()` (called in vr.ts after the hand holder's matrices) poses Bora's hand
   on the controller rig, so the existing finger curl (grip/trigger) and held items carry over; its forearm folds into
   the wrist. Your own body in VR (`fpSelf`) tucks its hands away (`firstPerson(head, arms, hands)`). Other players: the
   puppet's VR arms reach the controllers and Bora follows; his fingers close when the puppet's hand is a fist.

## Next: more for the little villagers (planned with the owner)
- Done: four villagers, the shelter, a house each, gifts, daily swaps, jobs (trees, flowers, fishing) (see Recent work).
- Next ideas: more kinds of creature, furniture wishes per house, a lit fire in their ring at night. No real AI chat
  (cost, delay, safety): routines and short lines.

## Known issues and open ideas

- Freezes on the owner's PC after alt-tab or screenshots (see above): handled now, root cause is outside the game.
  Auto-fullscreen is off by default now (opt-in setting).
- Not yet verified on a real device: the new sounds (guitar, drum, flute), the flute's VR lip distance (0.33 m), the
  second storm in play, Ctrl+W keyboard lock in Edge.

## Testing notes (for whoever continues)

- Build: `cd BabylonVR && npx tsc --noEmit -p . && npx vite build`; preview `npx vite preview --port 4173`.
- Unit tests: `npm test` (Vitest, `tests/unit/`). `world.test.ts` checks heights and the sea layout against
  `world.fixture.json`: if it fails, the world itself changed (bump `LAYOUT` in `net/save.ts` on purpose, then
  `GEN=1 npx vitest run tests/unit/world.test.ts`). GitHub Actions (`.github/workflows/castaway.yml`) runs typecheck,
  tests and build on every push.
- Headless Playwright harness used during this work (session scratchpad, not in the repo): load
  `index.html?quality=low&go` (`go` skips the menu), run JS steps against the page globals `game`, `player`, `scene`,
  `engine`, `clock`, `heightAt`, take canvas screenshots. Headless runs at 1 to 2 fps, so frame-time judgements need a real
  machine. `window.__castawayStart = 'play'` (init script) exercises the real Play flow including the warm-up.
- Useful debug hooks: `game.openSea.find('wreck'|'islet', x, z)`, `game.boats.add(...)`, `game.structures.place(...)`,
  `game.subs.add(...)`, `clock.hour = 12`.
