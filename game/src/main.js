// Boot and the one game loop for Gobble Run. Input is polled every frame, the world advances
// in fixed 1/60 s steps, particles and sound react to the world's event bitmask, and the
// renderer paints the result. Screens: title, play, paused, over (caught or escaped).
//
// ?seed=N fixes a run's layout. ?shot=title|play|escaped|caught (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { LIVES, TICK, TURKEY } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EV_CAUGHT, EV_CLOSE, EV_CORN, EV_DASH, EV_DOUBLE, EV_ESCAPED, EV_FEATHER, EV_FULLGOBBLE,
  EV_GOLDEN, EV_HURT, EV_JUMP, EV_LETTER, EV_RUSH, EV_SCOOTER, EV_SPUTTER, EV_STUMBLE, EV_ZONE,
  gobbleGrade,
} from './world.js';
import { ACT_CONFIRM, ACT_DASH, ACT_JUMP, ACT_MUTE, ACT_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createParticles } from './particles.js';
import {
  createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE,
} from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const particles = createParticles();
const audio = createAudio();

// The session best, kept in memory only: the best score, the distance it covered and
// the Gobble Grade it earned, plus a fresh flag that is true only for the run that just
// set it, so its end screen can wear the NEW BEST stamp. Nothing is stored anywhere;
// closing the page forgets it, exactly like an arcade cabinet being switched off.
function emptyBest() {
  return { score: 0, metres: 0, grade: '', fresh: false };
}

function runShot(name) {
  const scene = stageShot(name, world);
  // A little life in the still: dust at Penny's feet and, for the escape, gate confetti.
  particles.dust(330, 668, 120);
  if (name === 'escaped') particles.confetti(430, 470);
  particles.update(0.05);
  let painted = 0;
  function paint() {
    renderer.draw(world, particles, scene.screen, scene.best, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = emptyBest();
  let accumulator = 0;
  let last = performance.now();
  let jumpQueued = false;
  let dashQueued = false;
  let dustTimer = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    // The stamp belongs to the run that earned it; the next run starts unstamped.
    best = { ...best, fresh: false };
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce(`Playing. ${LIVES} lives. Run 1000 metres to the Freedom Gate.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best.score) {
      best = {
        score: world.state.score,
        metres: Math.floor(world.state.metres),
        grade: gobbleGrade(world.state),
        fresh: true,
      };
    }
    if (world.state.escaped) {
      audio.escaped();
      particles.confetti(430, 470);
      announce(`Escaped! Score ${world.state.score}.`);
    } else {
      audio.caught();
      announce(`Caught at ${Math.floor(world.state.metres)} metres. Score ${world.state.score}.`);
    }
  }

  function react(events, before) {
    const t = world.state.turkey;
    if (events & EV_JUMP) audio.jump();
    if (events & EV_DOUBLE) audio.doubleJump();
    if (events & EV_DASH) {
      audio.jump();
      particles.dust(TURKEY.x + 10, 672, world.state.speed * 2);
      announce('Corn Dash! A burst of speed.');
    }
    if (events & EV_CORN) {
      audio.corn(world.state.combo);
      particles.sparkle(360, t.y + 30, false);
    }
    if (events & EV_GOLDEN) {
      audio.golden();
      particles.sparkle(360, t.y + 30, true);
    }
    if (events & EV_FEATHER) {
      audio.feather();
      particles.sparkle(360, t.y + 30, true);
      announce('Golden feather! Penny glides, untouchable, for 4 seconds.');
    }
    if (events & EV_RUSH) {
      audio.rush();
      announce('Corn Rush cleared clean! Bonus points.');
    }
    if (events & EV_SCOOTER) {
      audio.scooter();
      announce('Farmer Bramble got wheels! He is closing in, and no knives fall while he rides.');
    }
    if (events & EV_SPUTTER) {
      audio.sputter();
      particles.dust(TURKEY.x - world.state.farmer.gap - 30, 664, 140);
      announce('His scooter sputtered out. Penny breathes again.');
    }
    if (events & EV_LETTER) {
      audio.letter();
      particles.sparkle(360, t.y + 30, true);
      const found = world.state.letters.filter(Boolean).length;
      announce(`Gobble letter! ${found} of 6 spelling GOBBLE.`);
    }
    if (events & EV_FULLGOBBLE) {
      audio.fullGobble();
      announce('FULL GOBBLE! The whole word spelled, bonus 300.');
    }
    if (events & EV_CLOSE) {
      audio.closeCall();
      announce('Close call! Bonus points.');
    }
    if (events & EV_STUMBLE) audio.stumble();
    if (events & EV_ZONE) audio.zone();
    if (events & EV_HURT) {
      audio.hurt();
      particles.feathers(360, t.y + 30);
      if (!world.state.over) {
        announce(world.state.lives === 1 ? 'Hit! 1 life left.' : `Hit! ${world.state.lives} lives left.`);
      }
    }
    if ((events & EV_CAUGHT) || (events & EV_ESCAPED)) endGame();
    void before;
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACT_MUTE) audio.toggleMute();
    if (actions & ACT_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
      return;
    }
    if (actions & (ACT_PAUSE | ACT_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
      return;
    }
    if (actions & ACT_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (actions & ACT_JUMP && screen === SCREEN_PLAY) jumpQueued = true;
    if (actions & ACT_DASH && screen === SCREEN_PLAY) dashQueued = true;
  }

  function stepOnce() {
    const move = { jump: jumpQueued, duck: input.duckHeld(), dash: dashQueued };
    jumpQueued = false;
    dashQueued = false;
    const before = world.state.lives;
    const wasPhotoFinish = world.state.photoFinish;
    const events = world.step(TICK, move);
    react(events, before);
    if (!wasPhotoFinish && world.state.photoFinish && !world.state.over) {
      announce('Photo finish! The Freedom Gate is right there.');
    }
    if (world.state.glide > 0) particles.trail(TURKEY.x + 8, world.state.turkey.y + 42);
    if (world.state.dash > 0) particles.dust(TURKEY.x + 6, 672, world.state.speed * 2.2);
    particles.update(TICK);
    dustTimer -= TICK;
    if (screen === SCREEN_PLAY && world.state.turkey.jumps === 0 && dustTimer <= 0) {
      particles.dust(336, 672, world.state.speed);
      dustTimer = 0.09;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    audio.update();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= TICK && screen === SCREEN_PLAY) {
        stepOnce();
        accumulator -= TICK;
      }
    } else if (screen === SCREEN_TITLE) {
      // The yard idles behind the title panel: Penny stretches, Bramble watches.
      // The opening banner counts down here too, so it politely leaves the title
      // screen instead of hovering behind the HUD until the first run starts.
      const slice = Math.min(accumulator, TICK);
      world.state.time += slice;
      if (world.state.bannerTime > 0) world.state.bannerTime -= slice;
      accumulator = 0;
      particles.update(TICK);
    } else {
      if (screen === SCREEN_OVER) {
        // Keep the end screen alive: stepping a finished world only advances its
        // clocks, which is what drops the net and loops the fireworks.
        while (accumulator >= TICK) {
          world.step(TICK, { jump: false, duck: false });
          accumulator -= TICK;
        }
      }
      accumulator = 0;
      particles.update(TICK);
    }
    renderer.draw(world, particles, screen, best, audio.isMuted());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Gobble Run. Press Space or click to break out.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
