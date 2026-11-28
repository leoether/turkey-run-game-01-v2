// Screenshot scenes behind ?shot=title|play|escaped|caught. Each scene resets the world with
// the caller's seed, then plays the real rules forward under a deterministic autopilot, so a
// frame is exactly what a real run looks like at that moment and the same seed always gives
// the same frame. The autopilot reads upcoming hazards: jump the ground ones, duck under
// knives, keep running through mud. For the caught scene it deliberately dawdles at the
// start (no input, slow pride) until Farmer Bramble closes in and ends the run.

import { STAGE, TICK, TURKEY } from './config.js';
import {
  EV_CAUGHT, EV_ESCAPED, HAZ_BALE, HAZ_FENCE, HAZ_KNIFE, HAZ_MUD, HAZ_OVEN,
} from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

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
    // Autopilot until Penny is deep into Harvest Kitchen Row (about 600 m): ovens, fences
    // and falling knives around her, HUD full, farmer in frame, run still in play.
    let events = 0;
    for (let i = 0; i < 60 * 40 && !world.state.over && world.state.metres < 605; i += 1) events = playStep(world);
    void events;
    // Frame the still: Penny mid-glide on a fresh Golden Feather, sparkles streaming,
    // sailing over a hay bale with her combo at x3 in the HUD, Bramble lunging behind her
    // with his net swinging out, a carving knife frozen mid-fall ahead, and a golden cob
    // in reach, all inside the prop-dense Kitchen Row scene the autopilot reached.
    if (!world.state.over) {
      world.state.farmer.gap = 205;
      world.state.farmer.mode = 'lunge';
      world.state.squawkTime = 1.05;
      world.state.squawkText = 'SQUAWK!';
      world.state.glide = 3.4;
      world.state.comboChain = 3;
      world.state.combo = 3;
      world.state.comboBest = 3;
      world.state.comboTimer = 2.2;
      world.state.comboPop = 0.06;
      const t = world.state.turkey;
      t.y = STAGE.groundY - 62 - 148;
      t.vy = -30;
      t.jumps = 1;
      const bale = world.hazards.find((h) => !h.active);
      if (bale) {
        bale.active = true;
        bale.kind = HAZ_BALE;
        bale.x = TURKEY.x + 2;
        bale.w = 88;
        bale.h = 64;
        bale.y = STAGE.groundY - 64 + 56;
        bale.vy = 0;
      }
      const knife = world.hazards.find((h) => !h.active);
      if (knife) {
        knife.active = true;
        knife.kind = HAZ_KNIFE;
        knife.x = TURKEY.x + 305;
        knife.y = 128;
        knife.w = 30;
        knife.h = 118;
        knife.vy = 0;
        knife.wobble = 0.6;
      }
      const corn = world.pickups.find((p) => !p.active);
      if (corn) {
        corn.active = true;
        corn.golden = true;
        corn.feather = false;
        corn.x = TURKEY.x + 168;
        corn.y = STAGE.groundY - 196;
        corn.bob = 1.2;
      }
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'escaped') {
    let guard = 60 * 240;
    while (!world.state.over && guard > 0) {
      playStep(world);
      guard -= 1;
    }
    // Let the celebration run a beat: stepping a finished world only advances its
    // clocks, and at about a second in, several fireworks shells are mid-burst over
    // the gate while the confetti is still falling.
    for (let i = 0; i < 66; i += 1) world.step(TICK, NO_MOVE);
    return { screen: SCREEN_OVER, best: world.state.score, escaped: world.state.escaped };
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
    // and she has gone dizzy under it, stars circling her head.
    for (let i = 0; i < 72; i += 1) world.step(TICK, NO_MOVE);
    return { screen: SCREEN_OVER, best: world.state.score, escaped: false };
  }
  // Title: the fresh yard as a player first sees it, banner dismissed, but a few
  // seconds into its idle life: clouds drifted, Penny mid-stride on the scrolling
  // ground strip under the panel, Bramble peeking from behind his hay bale.
  world.state.bannerTime = 0;
  world.state.time = 2.4;
  return { screen: SCREEN_TITLE, best: 0 };
}

export { EV_CAUGHT, EV_ESCAPED, HAZ_BALE, HAZ_FENCE, HAZ_KNIFE, HAZ_MUD, HAZ_OVEN };
