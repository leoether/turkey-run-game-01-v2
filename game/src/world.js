// The simulation: Penny the turkey runs right at a fixed pace while the world scrolls past
// her. This module owns every rule: jumping and ducking, the four hazard kinds, corn pickups,
// Farmer Bramble's chase AI (cruise, lunge, stumble, search), lives, score, close calls and
// the two ways a run ends. It never touches the DOM; the renderer only reads state.

import {
  FARMER, HAZARDS, LIVES, PICKUPS, POOL, RUN_LENGTH, SCORE, STAGE, TURKEY, ZONES,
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
    pickups.push({ active: false, golden: false, x: 0, y: 0, bob: 0 });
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
  };

  let hazardTimer = 1.1;
  let cornTimer = 1.8;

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
    for (const h of hazards) h.active = false;
    for (const p of pickups) p.active = false;
    hazardTimer = 1.15;
    cornTimer = 1.6;
  }

  function spawnHazard() {
    const slot = hazards.find((h) => !h.active);
    if (!slot) return;
    const kind = hazardMenu(state.zoneIdx, rng);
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

  function spawnCorn() {
    const slot = pickups.find((p) => !p.active);
    if (!slot) return;
    slot.golden = rng.chance(PICKUPS.goldenChance);
    slot.x = STAGE.width + 50;
    const lane = rng.next();
    slot.y = lane < 0.45 ? GROUND_TOP - 46 : lane < 0.8 ? GROUND_TOP - 132 : GROUND_TOP - 208;
    slot.bob = rng.range(0, Math.PI * 2);
    slot.active = true;
  }

  function turkeyBox() {
    const t = state.turkey;
    const h = t.ducking && t.jumps === 0 ? TURKEY.duckHeight : TURKEY.height;
    return { x: TURKEY.x + 8, y: t.y + (TURKEY.height - h), w: TURKEY.width - 16, h };
  }

  function hurt(events) {
    const t = state.turkey;
    if (t.invulnerable > 0 || state.over) return events;
    state.lives -= 1;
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
    if (f.mode === 'chase') {
      const settle = FARMER.cruiseGap + Math.sin(state.time * 0.7) * 14;
      f.gap += (settle - f.gap) * Math.min(1, dt * 0.55);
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
    if (state.turkey.invulnerable <= 0 && f.gap <= FARMER.catchGap) {
      state.lives = 0;
      state.over = true;
      state.escaped = false;
      events |= EV_CAUGHT;
    }
    return events;
  }

  /**
   * Advance one fixed step. `move` is { jump: boolean, duck: boolean } of held or pressed
   * controls for this step. Returns the event bitmask for sound and announcements.
   */
  function step(dt, move) {
    if (state.over) return EV_NONE;
    let events = EV_NONE;
    state.time += dt;
    const t = state.turkey;

    if (state.bannerTime > 0) state.bannerTime -= dt;
    if (state.squawkTime > 0) state.squawkTime -= dt;
    if (t.invulnerable > 0) t.invulnerable -= dt;

    const wasDucking = t.ducking;
    t.ducking = !!move.duck && t.jumps === 0;
    if (t.ducking && !wasDucking) events |= EV_DUCK;

    if (move.jump) {
      if (t.jumps === 0) {
        t.vy = -TURKEY.jumpSpeed;
        t.jumps = 1;
        t.ducking = false;
        events |= EV_JUMP;
      } else if (t.jumps === 1) {
        t.vy = -TURKEY.doubleJumpSpeed;
        t.jumps = 2;
        events |= EV_DOUBLE;
      }
    }
    t.vy += TURKEY.gravity * dt;
    t.y += t.vy * dt;
    const floorY = GROUND_TOP - TURKEY.height;
    if (t.y >= floorY) {
      t.y = floorY;
      t.vy = 0;
      t.jumps = 0;
    }

    const speedNow = t.inMud ? state.speed * HAZARDS.mudSlowFactor : state.speed;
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
      if (cx > box.x - 8 && cx < box.x + box.w + 8 && cy > box.y - 8 && cy < box.y + box.h + 10) {
        p.active = false;
        state.corn += 1;
        if (p.golden) {
          state.score += SCORE.goldenCorn;
          events |= EV_GOLDEN;
        } else {
          state.score += SCORE.corn;
          events |= EV_CORN;
        }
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
