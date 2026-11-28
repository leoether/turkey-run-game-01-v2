// The simulation: Penny the turkey runs right at a fixed pace while the world scrolls past
// her. This module owns every rule: jumping and ducking, the four hazard kinds, corn pickups,
// Farmer Bramble's chase AI (cruise, lunge, stumble, search), lives, score, close calls and
// the two ways a run ends. It never touches the DOM; the renderer only reads state.

import {
  COMBO, DASH, FARMER, FEATHER, HAZARDS, LETTERS, LIVES, PHOTO_FINISH, PICKUPS, POOL, RUN_LENGTH, RUSH, SCORE,
  SCOOTER, STAGE, TURKEY, ZONES,
} from './config.js';

export const HAZ_BALE = 'bale';
export const HAZ_FENCE = 'fence';
export const HAZ_OVEN = 'oven';
export const HAZ_KNIFE = 'knife';
export const HAZ_MUD = 'mud';

export const EV_NONE = 0;
export const EV_JUMP = 1;
export const EV_DOUBLE = 2;
export const EV_CORN = 4;
export const EV_GOLDEN = 8;
export const EV_HURT = 16;
export const EV_CLOSE = 32;
export const EV_ZONE = 64;
export const EV_ESCAPED = 128;
export const EV_CAUGHT = 256;
export const EV_STUMBLE = 512;
export const EV_DUCK = 1024;
export const EV_FEATHER = 2048;
export const EV_RUSH = 4096;
export const EV_SCOOTER = 8192;
export const EV_SPUTTER = 16384;
export const EV_LETTER = 32768;
export const EV_FULLGOBBLE = 65536;
export const EV_DASH = 131072;

const GROUND_TOP = STAGE.groundY;

function hazardSize(kind) {
  switch (kind) {
    case HAZ_BALE: return { w: HAZARDS.baleWidth, h: 64 };
    case HAZ_FENCE: return { w: HAZARDS.fenceWidth, h: 84 };
    case HAZ_OVEN: return { w: HAZARDS.ovenWidth, h: 104 };
    case HAZ_KNIFE: return { w: 30, h: 118 };
    default: return { w: HAZARDS.mudWidth, h: 16 };
  }
}

/**
 * The Gobble Grade stamped on the end screens: a letter earned from the whole run, the
 * raw score plus a merit bonus for every cob gathered and every hazard grazed.
 */
export function gobbleGrade(state) {
  const merit = state.score + state.corn * 15 + state.closeCalls * 30;
  if (merit >= 2900) return 'S';
  if (merit >= 2200) return 'A';
  if (merit >= 1500) return 'B';
  return 'C';
}

/** Which zone a distance falls in, as an index into ZONES. */
export function zoneIndexAt(metres) {
  let idx = 0;
  for (let i = 0; i < ZONES.length; i += 1) if (metres >= ZONES[i].from) idx = i;
  return idx;
}

/** The hazard menu grows as Penny crosses zones: mud and bales first, ovens in the Hollow,
 * fences and falling carving knives on Kitchen Row, everything in the Thicket. */
function hazardMenu(zoneIdx, rng) {
  const roll = rng.next();
  if (zoneIdx === 0) return roll < 0.55 ? HAZ_BALE : HAZ_MUD;
  if (zoneIdx === 1) {
    if (roll < 0.34) return HAZ_BALE;
    if (roll < 0.62) return HAZ_OVEN;
    return HAZ_MUD;
  }
  if (zoneIdx === 2) {
    if (roll < 0.3) return HAZ_FENCE;
    if (roll < 0.55) return HAZ_OVEN;
    if (roll < 0.82) return HAZ_KNIFE;
    return HAZ_BALE;
  }
  if (roll < 0.24) return HAZ_FENCE;
  if (roll < 0.46) return HAZ_KNIFE;
  if (roll < 0.68) return HAZ_OVEN;
  if (roll < 0.86) return HAZ_BALE;
  return HAZ_MUD;
}

export function createWorld(rng) {
  const hazards = [];
  for (let i = 0; i < POOL.hazards; i += 1) {
    hazards.push({ active: false, kind: HAZ_BALE, x: 0, y: 0, w: 0, h: 0, vy: 0, passed: false, wobble: 0 });
  }
  const pickups = [];
  for (let i = 0; i < POOL.pickups; i += 1) {
    pickups.push({ active: false, golden: false, feather: false, letter: false, letterIndex: -1, x: 0, y: 0, bob: 0 });
  }

  // The Corn Rush arcs, laid out once: ten cobs per stretch on a smooth rise and fall,
  // each with the world distance where it waits and the height of the arc at that point.
  const rushCobs = [];
  for (const stretch of RUSH.stretches) {
    for (let i = 0; i < RUSH.cobsPerStretch; i += 1) {
      const t = RUSH.cobsPerStretch === 1 ? 0 : i / (RUSH.cobsPerStretch - 1);
      const d = stretch.from + 6 + t * (stretch.to - stretch.from - 12);
      rushCobs.push({ d, y: GROUND_TOP - 64 - Math.sin(Math.PI * t) * 148, spawned: false });
    }
  }

  const state = {
    metres: 0,
    score: 0,
    corn: 0,
    lives: LIVES,
    zoneIdx: 0,
    speed: TURKEY.runSpeed,
    over: false,
    escaped: false,
    time: 0,
    // Seconds since the run ended. step() keeps advancing it (and time) after the run is
    // over so the end screens can animate: the net dropping on a caught Penny, fireworks
    // looping over the gate for an escaped one.
    overTime: 0,
    turkey: {
      y: GROUND_TOP - TURKEY.height, vy: 0, jumps: 0, ducking: false,
      invulnerable: 0, inMud: false, runPhase: 0,
    },
    farmer: { gap: FARMER.startGap, mode: 'chase', modeTime: 0, lungeCooldown: 2.2 },
    banner: '',
    bannerTime: 0,
    bannerDur: 2.2,
    squawkTime: 0,
    squawkText: 'SQUAWK!',
    closeCalls: 0,
    grazed: new Set(),
    // Golden Feather glide: seconds left, counted down in step. While it lasts Penny is
    // untouchable and her falls turn floaty.
    glide: 0,
    // Corn combo: the live multiplier, the chain of pickups behind it, the time left to
    // keep the chain alive, the best multiplier this run, and a pop timer the HUD animates.
    combo: 1,
    comboChain: 0,
    comboTimer: 0,
    comboBest: 1,
    comboPop: 9,
    // Score bookkeeping for the end screen breakdown.
    cornScore: 0,
    rushScore: 0,
    rushClears: 0,
    // Corn Rush progress: which stretch comes next, whether Penny is inside one, and
    // whether she has crossed it so far without a scratch.
    rushIdx: 0,
    rushActive: false,
    rushClean: true,
    // The GOBBLE letters: one flag per letter of the word, and the FULL GOBBLE bonus
    // banked when the last one lands (0 until then, so the end screen can tell the
    // difference between a spelled word and a paid one).
    letters: LETTERS.word.split('').map(() => false),
    gobbleScore: 0,
    // Bramble's scooter ambush: 'off', 'warn' (banner up, still on foot), 'ride'
    // (engine on, gap locked at scooter range) or 'sputter' (engine dead, falling
    // back), with the seconds left in the current phase.
    scooter: 'off',
    scooterTime: 0,
    // The Corn Dash: seconds left in the burst, and the cooldown until the next one.
    // A dash only adds speed, never invulnerability, so it is a tool for gaps and
    // corn arcs, not a way through a hazard.
    dash: 0,
    dashCooldown: 0,
    // The photo finish: true while Penny runs the last PHOTO_FINISH.metres, when the
    // step slows to PHOTO_FINISH.factor and the renderer flies the ribbon.
    photoFinish: false,
  };

  let hazardTimer = 1.1;
  let cornTimer = 1.8;
  let featherIdx = 0;
  let letterIdx = 0;
  let rushCursor = 0;

  function reset() {
    state.metres = 0;
    state.score = 0;
    state.corn = 0;
    state.lives = LIVES;
    state.zoneIdx = 0;
    state.speed = TURKEY.runSpeed;
    state.over = false;
    state.escaped = false;
    state.time = 0;
    state.overTime = 0;
    state.turkey.y = GROUND_TOP - TURKEY.height;
    state.turkey.vy = 0;
    state.turkey.jumps = 0;
    state.turkey.ducking = false;
    state.turkey.invulnerable = 0;
    state.turkey.inMud = false;
    state.turkey.runPhase = 0;
    state.farmer.gap = FARMER.startGap;
    state.farmer.mode = 'chase';
    state.farmer.modeTime = 0;
    state.farmer.lungeCooldown = 2.2;
    state.banner = 'The coop door is open. RUN, Penny!';
    state.bannerTime = 2.6;
    state.bannerDur = 2.6;
    state.squawkTime = 0;
    state.closeCalls = 0;
    state.grazed = new Set();
    state.glide = 0;
    state.combo = 1;
    state.comboChain = 0;
    state.comboTimer = 0;
    state.comboBest = 1;
    state.comboPop = 9;
    state.cornScore = 0;
    state.rushScore = 0;
    state.rushClears = 0;
    state.rushIdx = 0;
    state.rushActive = false;
    state.rushClean = true;
    state.letters = LETTERS.word.split('').map(() => false);
    state.gobbleScore = 0;
    state.scooter = 'off';
    state.scooterTime = 0;
    state.dash = 0;
    state.dashCooldown = 0;
    state.photoFinish = false;
    for (const h of hazards) h.active = false;
    for (const p of pickups) p.active = false;
    for (const cob of rushCobs) cob.spawned = false;
    hazardTimer = 1.15;
    cornTimer = 1.6;
    featherIdx = 0;
    letterIdx = 0;
    rushCursor = 0;
  }

  function spawnHazard() {
    const slot = hazards.find((h) => !h.active);
    if (!slot) return;
    let kind = hazardMenu(state.zoneIdx, rng);
    // Fair play while Bramble rides: no new carving knives fall during the scooter
    // warning or the ride itself, the menu swaps them for a hay bale instead.
    if ((state.scooter === 'warn' || state.scooter === 'ride') && kind === HAZ_KNIFE) kind = HAZ_BALE;
    const size = hazardSize(kind);
    slot.kind = kind;
    slot.w = size.w;
    slot.h = size.h;
    slot.x = STAGE.width + 60;
    slot.passed = false;
    slot.wobble = rng.range(0, Math.PI * 2);
    if (kind === HAZ_KNIFE) {
      slot.y = -size.h - 10;
      slot.vy = HAZARDS.knifeFallSpeed * rng.range(0.9, 1.2);
    } else if (kind === HAZ_MUD) {
      slot.y = GROUND_TOP + 34;
      slot.vy = 0;
    } else {
      slot.y = GROUND_TOP - size.h + 56;
      slot.vy = 0;
    }
    slot.active = true;
  }

  /** Place a pickup of a given kind at an exact screen position. Returns false when the
   * pool is full, so callers can simply skip that spawn. Letter tiles also carry the
   * index of the letter they hold, so the HUD can fill the word in order. */
  function spawnPickupAt(x, y, kind, letterIndex = -1) {
    const slot = pickups.find((p) => !p.active);
    if (!slot) return false;
    slot.golden = kind === 'golden';
    slot.feather = kind === 'feather';
    slot.letter = kind === 'letter';
    slot.letterIndex = letterIndex;
    slot.x = x;
    slot.y = y;
    slot.bob = rng.range(0, Math.PI * 2);
    slot.active = true;
    return true;
  }

  function spawnCorn() {
    const lane = rng.next();
    const y = lane < 0.45 ? GROUND_TOP - 46 : lane < 0.8 ? GROUND_TOP - 132 : GROUND_TOP - 208;
    spawnPickupAt(STAGE.width + 50, y, rng.chance(PICKUPS.goldenChance) ? 'golden' : 'corn');
  }

  /** Distance based spawns, checked once per step: the next Golden Feather mark and the
   * next Corn Rush cob each appear at the right edge exactly when their world distance
   * scrolls into view, so they always sit where the route says they should. */
  function spawnByDistance() {
    const ahead = (STAGE.width - TURKEY.x) / 10;
    while (featherIdx < FEATHER.marks.length && state.metres >= FEATHER.marks[featherIdx] - ahead) {
      const mark = FEATHER.marks[featherIdx];
      spawnPickupAt(TURKEY.x + (mark - state.metres) * 10, GROUND_TOP + FEATHER.lanes[featherIdx], 'feather');
      featherIdx += 1;
    }
    while (letterIdx < LETTERS.marks.length && state.metres >= LETTERS.marks[letterIdx] - ahead) {
      const mark = LETTERS.marks[letterIdx];
      spawnPickupAt(TURKEY.x + (mark - state.metres) * 10, GROUND_TOP + LETTERS.lanes[letterIdx], 'letter', letterIdx);
      letterIdx += 1;
    }
    while (rushCursor < rushCobs.length && state.metres >= rushCobs[rushCursor].d - ahead) {
      const cob = rushCobs[rushCursor];
      if (spawnPickupAt(TURKEY.x + (cob.d - state.metres) * 10, cob.y, 'corn')) cob.spawned = true;
      rushCursor += 1;
    }
  }

  function turkeyBox() {
    const t = state.turkey;
    const h = t.ducking && t.jumps === 0 ? TURKEY.duckHeight : TURKEY.height;
    return { x: TURKEY.x + 8, y: t.y + (TURKEY.height - h), w: TURKEY.width - 16, h };
  }

  function hurt(events) {
    const t = state.turkey;
    // Gliding on a Golden Feather, Penny cannot be touched at all.
    if (t.invulnerable > 0 || state.over || state.glide > 0) return events;
    state.lives -= 1;
    // A hit breaks the corn combo and spoils a clean Corn Rush crossing.
    state.comboChain = 0;
    state.combo = 1;
    state.comboTimer = 0;
    if (state.rushActive) state.rushClean = false;
    t.invulnerable = TURKEY.invulnerableSeconds;
    state.farmer.gap = Math.min(FARMER.startGap, state.farmer.gap + 90);
    if (state.lives <= 0) {
      state.over = true;
      state.escaped = false;
      return events | EV_HURT | EV_CAUGHT;
    }
    return events | EV_HURT;
  }

  function updateFarmer(dt, events) {
    const f = state.farmer;
    const t = state.turkey;
    f.modeTime += dt;
    f.lungeCooldown -= dt;
    const targetSpeed = t.inMud ? TURKEY.runSpeed * HAZARDS.mudSlowFactor : state.speed;
    if (state.scooter === 'ride') {
      // On the scooter Bramble simply bears down: the gap settles at scooter range and
      // holds there. No lunges, no stumbles, just engine and menace, until it dies.
      f.gap += (SCOOTER.gap - f.gap) * Math.min(1, dt * 0.9);
    } else if (state.scooter === 'sputter') {
      // The engine is dead and so is the chase, for a breath: he falls back like a
      // long stumble while Penny takes the gift and runs.
      f.gap += 150 * dt;
    } else if (f.mode === 'chase') {
      const settle = FARMER.cruiseGap + Math.sin(state.time * 0.7) * 14;
      f.gap += (settle - f.gap) * Math.min(1, dt * 0.55);
      // Mid-dash Penny pulls away: the gap opens while the burst lasts.
      if (state.dash > 0) f.gap += 60 * dt;
      f.gap -= (targetSpeed - TURKEY.runSpeed) * dt * 0.04;
      if (f.lungeCooldown <= 0 && state.metres > 60 && !t.ducking) {
        f.mode = 'lunge';
        f.modeTime = 0;
        f.lungeCooldown = rng.range(3.4, 5.6);
      }
    } else if (f.mode === 'lunge') {
      f.gap -= FARMER.lungeSpeed * dt * 3.1;
      if (f.gap <= FARMER.lungeGap || f.modeTime > 0.85) {
        f.mode = 'stumble';
        f.modeTime = 0;
        events |= EV_STUMBLE;
      }
    } else if (f.mode === 'stumble') {
      f.gap += 150 * dt;
      if (f.modeTime > FARMER.stumbleSeconds) {
        f.mode = 'search';
        f.modeTime = 0;
      }
    } else {
      // Search: Bramble scans the thickets, gap roughly steady, then spots Penny again.
      f.gap += 12 * dt;
      if (f.modeTime > 1.05) {
        f.mode = 'chase';
        f.modeTime = 0;
      }
    }
    if (state.turkey.invulnerable <= 0 && state.glide <= 0 && f.gap <= FARMER.catchGap) {
      state.lives = 0;
      state.over = true;
      state.escaped = false;
      events |= EV_CAUGHT;
    }
    return events;
  }

  /**
   * Advance one fixed step. `move` is { jump: boolean, duck: boolean, dash: boolean }
   * of held or pressed controls for this step. Returns the event bitmask for sound and announcements.
   */
  function step(dt, move) {
    if (state.over) {
      // The run is decided, but the end screen is alive: keep the clocks running so the
      // renderer can drop the net, loop the fireworks and drift the clouds behind the panel.
      state.overTime += dt;
      state.time += dt;
      if (state.bannerTime > 0) state.bannerTime -= dt;
      return EV_NONE;
    }
    let events = EV_NONE;
    // The photo finish: inside the last stretch before the gate the whole step runs
    // a touch slower, one held breath before the confetti. Nothing before those
    // metres is ever scaled, so every zone stays exactly as fair as it was.
    state.photoFinish = state.metres >= RUN_LENGTH - PHOTO_FINISH.metres;
    if (state.photoFinish) dt *= PHOTO_FINISH.factor;
    state.time += dt;
    const t = state.turkey;

    if (state.bannerTime > 0) state.bannerTime -= dt;
    if (state.squawkTime > 0) state.squawkTime -= dt;
    if (t.invulnerable > 0) t.invulnerable -= dt;
    if (state.glide > 0) state.glide -= dt;
    if (state.dash > 0) state.dash -= dt;
    if (state.dashCooldown > 0) state.dashCooldown -= dt;
    // A fresh dash press, only when the burst is not already running and the
    // cooldown has cleared: the burst itself is short, the wait between bursts long.
    if (move.dash && state.dash <= 0 && state.dashCooldown <= 0) {
      state.dash = DASH.seconds;
      state.dashCooldown = DASH.cooldownSeconds;
      events |= EV_DASH;
    }
    state.comboPop += dt;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.comboTimer = 0;
        state.comboChain = 0;
        state.combo = 1;
      }
    }

    // Bramble's scooter ambush, one per run: the warning banner at SCOOTER.at, then
    // the ride, then the engine sputters out and the chase goes back to boots.
    if (state.scooter === 'off') {
      if (state.metres >= SCOOTER.at) {
        state.scooter = 'warn';
        state.scooterTime = SCOOTER.warnSeconds;
        state.banner = 'BRAMBLE GOT WHEELS!';
        state.bannerTime = SCOOTER.warnSeconds + 0.6;
        state.bannerDur = SCOOTER.warnSeconds + 0.6;
        events |= EV_SCOOTER;
      }
    } else {
      state.scooterTime -= dt;
      if (state.scooter === 'warn' && state.scooterTime <= 0) {
        state.scooter = 'ride';
        state.scooterTime = SCOOTER.seconds;
      } else if (state.scooter === 'ride' && state.scooterTime <= 0) {
        state.scooter = 'sputter';
        state.scooterTime = SCOOTER.sputterSeconds;
        state.squawkTime = 1.3;
        state.squawkText = 'SPUTTERED OUT!';
        events |= EV_SPUTTER;
      } else if (state.scooter === 'sputter' && state.scooterTime <= 0) {
        state.scooter = 'off';
        state.farmer.mode = 'chase';
        state.farmer.modeTime = 0;
        state.farmer.lungeCooldown = 2.6;
      }
    }

    const wasDucking = t.ducking;
    t.ducking = !!move.duck && t.jumps === 0;
    if (t.ducking && !wasDucking) events |= EV_DUCK;

    const gliding = state.glide > 0;
    const boost = gliding ? FEATHER.jumpBoost : 1;
    if (move.jump) {
      if (t.jumps === 0) {
        t.vy = -TURKEY.jumpSpeed * boost;
        t.jumps = 1;
        t.ducking = false;
        events |= EV_JUMP;
      } else if (t.jumps === 1) {
        t.vy = -TURKEY.doubleJumpSpeed * boost;
        t.jumps = 2;
        events |= EV_DOUBLE;
      }
    }
    // Gliding turns the fall floaty: gravity fades on the way down and the descent is
    // capped, so Penny sails over trouble instead of dropping into it.
    const gravityNow = gliding && t.vy > 0 ? TURKEY.gravity * FEATHER.gravityFactor : TURKEY.gravity;
    t.vy += gravityNow * dt;
    if (gliding && t.vy > FEATHER.maxFall) t.vy = FEATHER.maxFall;
    t.y += t.vy * dt;
    const floorY = GROUND_TOP - TURKEY.height;
    if (t.y >= floorY) {
      t.y = floorY;
      t.vy = 0;
      t.jumps = 0;
    }

    const dashing = state.dash > 0;
    const speedNow = (t.inMud ? state.speed * HAZARDS.mudSlowFactor : state.speed) * (dashing ? DASH.speedFactor : 1);
    const dx = speedNow * dt;
    state.metres += dx / 10;
    state.score += SCORE.perMetre * (dx / 10);
    t.runPhase += dt * (t.jumps === 0 ? 11 : 2.5);

    const ramp = 1 + Math.min(0.55, state.metres / RUN_LENGTH * 0.55);
    state.speed = TURKEY.runSpeed * ramp;

    const newZone = zoneIndexAt(state.metres);
    if (newZone !== state.zoneIdx) {
      state.zoneIdx = newZone;
      state.score += SCORE.zoneClear;
      state.banner = ZONES[newZone].name + '!';
      state.bannerTime = 2.2;
      state.bannerDur = 2.2;
      events |= EV_ZONE;
    }

    hazardTimer -= dt * ramp;
    if (hazardTimer <= 0) {
      spawnHazard();
      hazardTimer = rng.range(HAZARDS.spawnEveryMin, HAZARDS.spawnEveryMax) / ramp;
    }
    cornTimer -= dt;
    if (cornTimer <= 0) {
      spawnCorn();
      cornTimer = rng.range(PICKUPS.cornEveryMin, PICKUPS.cornEveryMax);
    }
    spawnByDistance();

    // Corn Rush bookkeeping: entering a stretch starts the clean crossing watch, and
    // leaving it untouched pays the bonus with a banner and a callout.
    if (state.rushIdx < RUSH.stretches.length) {
      const stretch = RUSH.stretches[state.rushIdx];
      if (!state.rushActive && state.metres >= stretch.from) {
        state.rushActive = true;
        state.rushClean = true;
        state.banner = 'CORN RUSH!';
        state.bannerTime = 1.4;
        state.bannerDur = 1.4;
      } else if (state.rushActive && state.metres >= stretch.to) {
        state.rushActive = false;
        state.rushIdx += 1;
        if (state.rushClean) {
          state.score += SCORE.rushBonus;
          state.rushScore += SCORE.rushBonus;
          state.rushClears += 1;
          state.banner = `CORN RUSH CLEAR! +${SCORE.rushBonus}`;
          state.bannerTime = 1.8;
          state.bannerDur = 1.8;
          events |= EV_RUSH;
        }
      }
    }

    t.inMud = false;
    const box = turkeyBox();
    for (const h of hazards) {
      if (!h.active) continue;
      h.x -= dx;
      if (h.kind === HAZ_KNIFE) {
        h.y += h.vy * dt;
        if (h.y > GROUND_TOP + 20) h.active = false;
      }
      if (h.x + h.w < -80) {
        h.active = false;
        continue;
      }
      const overlapX = box.x < h.x + h.w - 6 && box.x + box.w > h.x + 6;
      if (!overlapX) {
        if (!h.passed && h.x + h.w < box.x) {
          h.passed = true;
          // Clearing a hazard by a whisker (airborne just above it, or ducking under a
          // knife's arc) earns the close-call bonus once per hazard.
          const grazed = (h.kind !== HAZ_MUD && h.kind !== HAZ_KNIFE && box.y + box.h > h.y - 42)
            || (h.kind === HAZ_KNIFE && t.ducking);
          if (grazed && !state.grazed.has(h)) {
            state.grazed.add(h);
            state.closeCalls += 1;
            state.score += SCORE.closeCall;
            // Penny squawks with joy for a moment; the renderer draws her bubble.
            state.squawkTime = 1.15;
            state.squawkText = state.closeCalls % 3 === 0 ? 'TOO SLOW, BRAMBLE!' : 'SQUAWK!';
            events |= EV_CLOSE;
          }
        }
        continue;
      }
      if (h.kind === HAZ_MUD) {
        if (t.jumps === 0 && box.y + box.h > h.y) t.inMud = true;
        continue;
      }
      if (h.kind === HAZ_KNIFE) {
        if (box.y < h.y + h.h && box.y + box.h > h.y && !t.ducking) events = hurt(events);
        continue;
      }
      const overlapY = box.y + box.h > h.y + 8 && box.y < h.y + h.h;
      if (overlapY) events = hurt(events);
    }

    for (const p of pickups) {
      if (!p.active) continue;
      p.x -= dx;
      p.bob += dt * 4;
      if (p.x < -40) {
        p.active = false;
        continue;
      }
      const cx = p.x + 14;
      const cy = p.y + Math.sin(p.bob) * 5 + 14;
      const reach = p.feather || p.letter ? 15 : 8;
      if (cx > box.x - reach && cx < box.x + box.w + reach && cy > box.y - reach && cy < box.y + box.h + reach + 2) {
        p.active = false;
        if (p.letter) {
          // A GOBBLE tile: the word fills in, and the last letter pays the bonus with
          // a banner, so a screenshot of the moment explains itself.
          state.letters[p.letterIndex] = true;
          events |= EV_LETTER;
          if (state.gobbleScore === 0 && state.letters.every(Boolean)) {
            state.gobbleScore = LETTERS.bonus;
            state.score += LETTERS.bonus;
            state.banner = `FULL GOBBLE! +${LETTERS.bonus}`;
            state.bannerTime = 2.0;
            state.bannerDur = 2.0;
            events |= EV_FULLGOBBLE;
          }
          continue;
        }
        if (p.feather) {
          // The Golden Feather: points now, and four seconds of untouchable glide.
          state.score += SCORE.feather;
          state.glide = FEATHER.glideSeconds;
          events |= EV_FEATHER;
          continue;
        }
        state.corn += 1;
        // Every cob feeds the combo chain; the multiplier applies to this cob and the
        // HUD pop restarts, and the chain has a fresh window to stay alive.
        state.comboChain += 1;
        state.combo = Math.min(COMBO.max, Math.max(1, state.comboChain));
        state.comboBest = Math.max(state.comboBest, state.combo);
        state.comboTimer = COMBO.windowSeconds;
        state.comboPop = 0;
        const points = (p.golden ? SCORE.goldenCorn : SCORE.corn) * state.combo;
        state.score += points;
        state.cornScore += points;
        events |= p.golden ? EV_GOLDEN : EV_CORN;
      }
    }

    events = updateFarmer(dt, events);

    if (state.metres >= RUN_LENGTH && !state.over) {
      state.over = true;
      state.escaped = true;
      state.score += 500;
      events |= EV_ESCAPED;
    }
    state.score = Math.floor(state.score);
    return events;
  }

  reset();
  return { state, hazards, pickups, reset, step };
}
