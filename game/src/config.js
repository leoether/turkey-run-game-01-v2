// Gobble Run tuning: every distance, speed, colour and zone boundary lives here so the world,
// the renderer and the screenshot autopilot all read the same numbers. The playfield is a fixed
// 1280x720 logical stage; the renderer letterboxes it onto whatever window it is given.

export const STAGE = { width: 1280, height: 720, groundY: 618, horizonY: 402 };

/** Fixed simulation step in seconds: 60 updates a second at any display rate. */
export const TICK = 1 / 60;

/** Metres from the coop door to the freedom gate at the edge of the Wild Thicket. */
export const RUN_LENGTH = 1000;

export const TURKEY = {
  x: 330,
  width: 86,
  height: 62,
  runSpeed: 305,
  jumpSpeed: 905,
  doubleJumpSpeed: 790,
  gravity: 2350,
  duckHeight: 40,
  invulnerableSeconds: 1.6,
};

export const FARMER = {
  startGap: 255,
  cruiseGap: 168,
  lungeGap: 118,
  catchGap: 34,
  chaseSpeed: 11.5,
  lungeSpeed: 30,
  stumbleSeconds: 1.15,
  width: 74,
  height: 132,
};

export const LIVES = 3;

export const SCORE = {
  perMetre: 2,
  corn: 25,
  goldenCorn: 120,
  closeCall: 40,
  zoneClear: 150,
  feather: 150,
  rushBonus: 200,
};

/**
 * The Golden Feather: a rare pickup waiting at fixed marks along the route, always in a
 * jump lane so a well timed leap (or a double jump) reaches it. Collecting one gives
 * GLIDE.seconds of glide: jumps launch higher, the fall turns floaty and slow, and no
 * hazard or net can touch Penny until it runs out.
 */
export const FEATHER = {
  marks: [165, 455, 690, 895],
  lanes: [-176, -208, -152, -198],
  glideSeconds: 4,
  gravityFactor: 0.34,
  maxFall: 240,
  jumpBoost: 1.16,
};

/**
 * The corn combo: every cob picked up inside the window keeps the chain alive and raises
 * the multiplier one step, up to x4. A hit breaks the chain back to x1.
 */
export const COMBO = { windowSeconds: 2.5, max: 4 };

/**
 * Corn Rush stretches: dense arcs of corn laid across these metres, ten cobs on a rising
 * and falling arc. Cross a whole stretch without taking a hit for the rush bonus.
 */
export const RUSH = {
  stretches: [
    { from: 315, to: 385 },
    { from: 755, to: 825 },
  ],
  cobsPerStretch: 10,
};

/**
 * Bramble's scooter: the one mid-run ambush. At SCOOTER.at metres the warning banner
 * goes up, warnSeconds later he is on the scooter for seconds of engine-powered chase
 * (the gap settles at SCOOTER.gap and holds, no lunges), and no carving knife falls
 * while he rides, that would just be mean. Then the engine sputters out and he is on
 * foot again, slower for a breath.
 */
export const SCOOTER = {
  at: 500,
  warnSeconds: 0.9,
  seconds: 10,
  sputterSeconds: 1.2,
  gap: 104,
};

/**
 * The rain squall that soaks the middle of the run, from RAIN.from to RAIN.to metres,
 * fading in and out over RAIN.fade metres at each edge: diagonal streaks, puddles on
 * the dirt that splash as Penny passes, and a darker sky while it lasts. Renderer only;
 * the simulation does not care about weather.
 */
export const RAIN = { from: 250, to: 500, fade: 40 };

/**
 * The GOBBLE letters: six glowing wooden tiles spelling the word, one at each of these
 * marks in a mix of ground and jump lanes. The HUD fills the word in tile by tile, and
 * collecting the last one pays the FULL GOBBLE bonus on the spot.
 */
export const LETTERS = {
  word: 'GOBBLE',
  marks: [80, 300, 470, 610, 800, 940],
  lanes: [-52, -140, -52, -215, -140, -52],
  bonus: 300,
};

/** The four zones of the escape, by the metre where each begins. Palettes live in render.js. */
export const ZONES = [
  { name: 'Sunrise Coop Yard', from: 0 },
  { name: 'Pumpkin Hollow', from: 250 },
  { name: 'Harvest Kitchen Row', from: 520 },
  { name: 'Wild Thicket Gate', from: 780 },
];

export const HAZARDS = {
  spawnEveryMin: 0.92,
  spawnEveryMax: 1.55,
  knifeFallSpeed: 430,
  ovenWidth: 96,
  baleWidth: 88,
  fenceWidth: 104,
  mudWidth: 150,
  mudSlowFactor: 0.45,
};

export const PICKUPS = {
  cornEveryMin: 1.5,
  cornEveryMax: 2.9,
  goldenChance: 0.14,
};

/** How many hazards and pickups can be alive at once; both pools are allocated once at boot. */
export const POOL = { hazards: 40, pickups: 28, particles: 260 };

/**
 * The Corn Dash: a short burst of speed on Shift or X, bought with corn dust. A dash
 * lasts DASH.seconds at DASH.speedFactor pace, then needs DASH.cooldownSeconds before
 * the next one. It only ever adds speed, never invulnerability, so it can carry Penny
 * over a gap or through a corn arc but never through a hazard.
 */
export const DASH = {
  seconds: 0.35,
  cooldownSeconds: 3,
  speedFactor: 1.6,
};

/**
 * The photo finish: inside the last PHOTO_FINISH.metres before the Freedom Gate the
 * simulation runs at PHOTO_FINISH.factor speed, a breath of slow motion while the
 * PHOTO FINISH ribbon is up, then the gate, the confetti and the fireworks land at
 * full speed. It only ever touches the final stretch, never the fairness of a zone.
 */
export const PHOTO_FINISH = { metres: 40, factor: 0.85 };

/** The mute speaker button drawn in the HUD's top right corner; input.js hit tests clicks
 * against the same box, so the picture and the click target can never drift apart. */
export const MUTE_BUTTON = { x: 1216, y: 10, w: 54, h: 54 };

export const FONT_STACK = 'Georgia, "Times New Roman", serif';
export const FONT_BODY = 'system-ui, -apple-system, "Segoe UI", sans-serif';
