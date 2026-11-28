# Gobble Run: The Great Coop Breakout

[![make.fun · turkey-run-game-01](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/leoether/turkey-run-game-01-v2/rank.svg)](https://make.fun/bounty/turkey-run-game-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/leoether/turkey-run-game-01-v2/reward.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)

An entry for the make.fun competition [turkey-run-game-01: Make the best turkey escape game](https://make.fun/bounty/turkey-run-game-01).

Penny the turkey has one hour before she becomes Thanksgiving dinner. Sprint 1,000 metres
from the Sunrise Coop Yard, through Pumpkin Hollow and down Harvest Kitchen Row, to the
Freedom Gate at the Wild Thicket. Farmer Bramble is right behind her with a net: he cruises,
lunges, stumbles over his own boots and stops to search the thickets. Jump and double jump
the hay bales, fences and roaring Roast-O-Matic ovens, duck under the falling carving
knives, splash through mud that slows you down, grab corn (golden corn pays five times
more) and graze past hazards for close-call bonuses.

Three systems deepen the run. Golden Feathers wait at fixed marks along the route:
snatch one and Penny glides for four seconds, floating high over trouble and completely
untouchable. Corn picked up in quick succession builds a combo multiplier up to x4 that
a single hit wipes out. And twice on the route a Corn Rush sign marks a dense arc of
corn: cross the whole stretch without a scratch for a bonus. Every run ends with a
score breakdown and a stamped Gobble Grade, from C up to the rare S.

The run keeps changing as it goes. A rain squall soaks the middle stretch, puddles
splashing under Penny's feet. Six glowing wooden tiles spelling GOBBLE hide along the
route; the HUD fills the word in tile by tile, and the last letter pays a FULL GOBBLE
bonus. And at 500 metres the warning goes up: Bramble has got wheels. For ten seconds
he rides a little scooter, exhaust puffing and blue scarf streaming, the gap locked
close while no knives fall, until the engine sputters out and the chase is boots again.

## Play

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. The game is plain static files under
`game/`, plays fully offline and loads nothing from the network.

## Controls

| Input | Action |
| --- | --- |
| Space, ArrowUp or W | Jump, press again in mid-air for a double jump |
| ArrowDown or S | Duck under falling carving knives |
| P or Esc | Pause and resume |
| M, or the speaker button | Mute and unmute |
| Enter or mouse click | Confirm, start and restart |
| Touch tap / swipe down | Jump / duck |

## Systems

- **Four zones**: Sunrise Coop Yard, Pumpkin Hollow, Harvest Kitchen Row and the Wild
  Thicket Gate, each with its own palette, parallax backdrop and hazard menu, crossfading
  at the boundaries; the last zone runs golden-hour into the gate.
- **Farmer Bramble's chase AI**: cruise, lunge, stumble and search, with a gap that
  tightens as the run goes on, plus close-call bonuses for grazing past hazards.
- **Golden Feather glide**: feathers at 165, 455, 690 and 895 m grant four seconds of
  floaty, untouchable glide with higher jumps.
- **Corn combo**: cobs chained inside 2.5 seconds climb a multiplier to x4; one hit
  resets it to x1.
- **Corn Rush**: dense ten-cob arcs at 315 to 385 m and 755 to 825 m pay a bonus when
  crossed without a scratch.
- **Rain squall**: rain soaks 250 to 500 m, with puddles that splash as Penny passes.
- **Scooter chase**: at 500 m Bramble mounts a scooter for ten seconds of locked-gap
  chase (no knives fall while he rides), then sputters out.
- **GOBBLE letters**: six glowing tiles at 80, 300, 470, 610, 800 and 940 m spell the
  word in the HUD; the last tile pays the FULL GOBBLE bonus of +300.
- **Photo finish**: the last 40 m run at 0.85 speed under a PHOTO FINISH ribbon, then
  the gate, confetti and fireworks at full speed.
- **Gobble Grade and best score**: every run ends with a full score breakdown and a
  stamped grade from C to S; the session's best score, distance and grade are kept in
  memory, shown on the title and end screens, and a run that sets a new one earns a
  NEW BEST stamp.

## Layout

- `main.ts` - the hand-in program (Node 22, standard library only): copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` - the kit's dossier library, unchanged.
- `game/index.html` - the page; `game/src/` holds the game, one job per file:
  `config.js` tuning and zones, `random.js` the seeded run generator, `world.js` the
  simulation and Farmer Bramble's chase AI, `render.js` all of the drawn art and screens,
  `audio.js` the WebAudio music and effects, `particles.js` dust, feathers and confetti,
  `input.js` keyboard, mouse and touch, `shots.js` the deterministic screenshot scenes,
  `main.js` the loop that ties it together.
- `screenshots/` - four real renders of the game at 1280x720: the living title, the
  scooter chase in Pumpkin Hollow, the pardoned ending and the caught ending.
  `shots.json` names the scene and seed behind each one.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT, see `LICENSE`.
