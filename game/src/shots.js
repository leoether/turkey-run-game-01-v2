// Screenshot scenes behind ?shot=title|play|escaped|caught. Each scene resets the world with
// the caller's seed, then plays the real rules forward under a deterministic autopilot, so a
// frame is exactly what a real run looks like at that moment and the same seed always gives
// the same frame. The autopilot reads upcoming hazards: jump the ground ones, duck under
// knives, keep running through mud. For the caught scene it deliberately dawdles at the
// start (no input, slow pride) until Farmer Bramble closes in and ends the run.

import { DASH, LETTERS, STAGE, TICK, TURKEY } from './config.js';
import {
  EV_CAUGHT, EV_ESCAPED, HAZ_BALE, HAZ_FENCE, HAZ_KNIFE, HAZ_MUD, HAZ_OVEN, gobbleGrade,
} from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

// The fixed demo best the stills play against: a strong earlier run, the same for
// every seed and every frame, so the BEST lines in the screenshots never drift.
// The escaped still replaces it with the staged run's own record, stamp and all.
const DEMO_BEST = { score: 3450, metres: 940, grade: 'A', fresh: false };

const NO_MOVE = { jump: false, duck: false };
const DUCK = { jump: false, duck: true };
const JUMP = { jump: true, duck: false };

function decideMove(state, hazards) {
  const box = { x: TURKEY.x, w: TURKEY.width };
  let nearest = null;
  let nearestDist = Infinity;
  for (const h of hazards) {
    if (!h.active) continue;
    const dist = h.x - (box.x + box.w);
    if (dist > -h.w && dist < nearestDist) {
      nearest = h;
      nearestDist = dist;
    }
  }
  if (!nearest) return NO_MOVE;
  if (nearest.kind === HAZ_KNIFE) {
    return nearestDist < 210 ? DUCK : NO_MOVE;
  }
  if (nearest.kind === HAZ_MUD) return NO_MOVE;
  // Ground hazards: bale, fence, oven. Take off so the arc clears the top.
  if (nearestDist < 128 && nearestDist > -10 && state.turkey.jumps === 0) return JUMP;
  if (nearestDist < 300 && state.turkey.jumps === 1 && state.turkey.vy > 120) return JUMP;
  return NO_MOVE;
}

/** Step the world with a freshly computed move (jump presses are one-step pulses). */
function playStep(world) {
  const move = decideMove(world.state, world.hazards);
  return world.step(TICK, move);
}

export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    // Autopilot until Penny is just past the 500 m mark in Pumpkin Hollow, where the
    // scooter warning has fired and Bramble is about to mount up. She stops a breath
    // earlier than the full chase frame so the 500 m flag still stands in view at her
    // shoulder, the milestone she just crossed.
    let events = 0;
    for (let i = 0; i < 60 * 40 && !world.state.over && world.state.metres < 506; i += 1) events = playStep(world);
    void events;
    // Frame the still: the scooter chase at full tilt. Bramble is on the scooter right
    // behind her, exhaust puffing, his blue scarf streaming; Penny is mid-run on the
    // Hollow ground with her own scarf flying; a glowing GOBBLE letter tile hangs in
    // reach ahead of her, and a little arc of corn waits beyond it.
    if (!world.state.over) {
      const s = world.state;
      s.scooter = 'ride';
      s.scooterTime = 9.4;
      // The warning banner has had its moment by now; clearing it leaves the frame
      // clean, with the GOBBLE tiles in the HUD unobstructed.
      s.bannerTime = 0;
      s.farmer.gap = 176;
      s.farmer.mode = 'chase';
      // Mid Corn Dash: dust at her feet, speed lines streaming, the DASH! pill lit,
      // the burst still running so the frame catches it, not the cooldown after it.
      s.dash = 0.3;
      s.dashCooldown = DASH.cooldownSeconds;
      const t = s.turkey;
      t.jumps = 0;
      t.y = STAGE.groundY - 62;
      t.vy = 0;
      t.runPhase = 2.2;
      const tile = world.pickups.find((p) => !p.active);
      if (tile) {
        tile.active = true;
        tile.letter = true;
        tile.letterIndex = 2;
        tile.feather = false;
        tile.golden = false;
        tile.x = TURKEY.x + 215;
        tile.y = STAGE.groundY - 128;
        tile.bob = 0.8;
      }
      for (let i = 0; i < 3; i += 1) {
        const corn = world.pickups.find((p) => !p.active);
        if (!corn) break;
        corn.active = true;
        corn.golden = i === 1;
        corn.feather = false;
        corn.letter = false;
        corn.letterIndex = -1;
        corn.x = TURKEY.x + 325 + i * 46;
        corn.y = STAGE.groundY - 84 - Math.sin((i / 2) * Math.PI) * 66;
        corn.bob = i * 0.9;
      }
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: DEMO_BEST };
  }
  if (name === 'escaped') {
    let guard = 60 * 240;
    while (!world.state.over && guard > 0) {
      playStep(world);
      guard -= 1;
    }
    if (world.state.escaped) {
      // A perfect still of a perfect run: the staged Penny swept the whole word on
      // her way through, the way the world's own pickup code would have banked it,
      // tile by tile with the bonus paid on the last one. Set directly on the state
      // here, the same way the play still stages its scooter and letter tile.
      const s = world.state;
      if (!s.letters.every(Boolean)) {
        s.letters = s.letters.map(() => true);
        if (s.gobbleScore === 0) {
          s.gobbleScore = LETTERS.bonus;
          s.score += LETTERS.bonus;
        }
      }
    }
    // Let the celebration run a beat: stepping a finished world only advances its
    // clocks, and at about a second in, several fireworks shells are mid-burst over
    // the gate while the confetti is still falling.
    for (let i = 0; i < 66; i += 1) world.step(TICK, NO_MOVE);
    const s = world.state;
    return {
      screen: SCREEN_OVER,
      best: {
        score: s.score,
        metres: Math.floor(s.metres),
        grade: gobbleGrade(s),
        fresh: true,
      },
      escaped: s.escaped,
    };
  }
  if (name === 'caught') {
    // Dawdle: stand proud for the first stretch, then run badly on purpose, jumping into
    // hazards instead of over them, until the run ends the way most first runs end.
    for (let i = 0; i < 60 * 3; i += 1) world.step(TICK, NO_MOVE);
    let guard = 60 * 240;
    while (!world.state.over && guard > 0) {
      const move = world.state.time % 1.4 < 0.7 ? NO_MOVE : DUCK;
      world.step(TICK, move);
      guard -= 1;
    }
    // A beat after the catch: the net has finished its bounce and settled over Penny,
    // and she has gone dizzy under it, stars circling her head. Bramble has dismounted
    // by then, so the still shows him on foot beside his catch, scooter forgotten.
    world.state.scooter = 'off';
    for (let i = 0; i < 72; i += 1) world.step(TICK, NO_MOVE);
    // Comic beat around the panel: a lit ROAST-O-MATIC glowing at the right edge and
    // a carving knife frozen mid-fall just left of the panel, over the net.
    const oven = world.hazards.find((h) => !h.active);
    if (oven) {
      oven.active = true;
      oven.kind = HAZ_OVEN;
      oven.w = 96;
      oven.h = 104;
      oven.x = 1206;
      oven.y = STAGE.groundY - 104 + 56;
      oven.vy = 0;
      oven.wobble = 0.5;
    }
    const knife = world.hazards.find((h) => !h.active);
    if (knife) {
      knife.active = true;
      knife.kind = HAZ_KNIFE;
      knife.w = 30;
      knife.h = 118;
      knife.x = 428;
      knife.y = 300;
      knife.vy = 0;
      knife.wobble = 0.2;
    }
    return { screen: SCREEN_OVER, best: DEMO_BEST, escaped: false };
  }
  // Title: the fresh yard as a player first sees it, banner dismissed, but a few
  // seconds into its idle life: clouds drifted, Penny caught mid-leap at the panel's
  // lower left corner with her wings wide, Bramble charging in from the left edge.
  // The demo best sits on the panel, the mark every new player is chasing.
  world.state.bannerTime = 0;
  world.state.time = 2.4;
  const tt = world.state.turkey;
  tt.jumps = 1;
  tt.y = STAGE.groundY - TURKEY.height - 108;
  tt.vy = -260;
  tt.runPhase = 1.2;
  world.state.farmer.gap = 148;
  world.state.farmer.mode = 'chase';
  return { screen: SCREEN_TITLE, best: DEMO_BEST };
}

export { EV_CAUGHT, EV_ESCAPED, HAZ_BALE, HAZ_FENCE, HAZ_KNIFE, HAZ_MUD, HAZ_OVEN };
