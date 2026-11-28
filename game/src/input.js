// Keyboard and mouse input. Held keys are read every step; presses are queued as one-shot
// actions so a tapped jump is never lost between frames. Controls: Space, ArrowUp or W jumps
// (press again mid-air for the double jump), ArrowDown or S ducks, Shift or X dashes,
// P or Esc pauses, M mutes, Enter or a click confirms and restarts. Touch taps jump and a
// The speaker button the renderer draws in the top right corner is a real click target:
// a press inside its box queues only the mute action, never a jump or a confirm.

import { MUTE_BUTTON, STAGE } from './config.js';

export const ACT_CONFIRM = 1;
export const ACT_JUMP = 2;
export const ACT_PAUSE = 4;
export const ACT_MUTE = 8;
export const ACT_DASH = 16;

export function createInput(canvas) {
  const held = { duck: false };
  let queued = 0;
  let touchStartY = null;

  function queueFor(code) {
    switch (code) {
      case 'Space':
      case 'ArrowUp':
      case 'KeyW':
        return ACT_JUMP | ACT_CONFIRM;
      case 'Enter':
        return ACT_CONFIRM;
      case 'KeyP':
      case 'Escape':
        return ACT_PAUSE;
      case 'ShiftLeft':
      case 'ShiftRight':
      case 'KeyX':
        return ACT_DASH;
      case 'KeyM':
        return ACT_MUTE;
      default:
        return 0;
    }
  }

  window.addEventListener('keydown', (event) => {
    if (event.code === 'ArrowDown' || event.code === 'KeyS') held.duck = true;
    const bits = queueFor(event.code);
    if (bits) {
      queued |= bits;
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'ArrowDown' || event.code === 'KeyS') held.duck = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    touchStartY = event.clientY;
    // Map the click into the stage's logical coordinates and hit test the speaker button
    // before treating the press as a jump: muting must never also start or flap a run.
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const lx = (event.clientX - rect.left) * (STAGE.width / rect.width);
      const ly = (event.clientY - rect.top) * (STAGE.height / rect.height);
      if (lx >= MUTE_BUTTON.x && lx <= MUTE_BUTTON.x + MUTE_BUTTON.w
        && ly >= MUTE_BUTTON.y && ly <= MUTE_BUTTON.y + MUTE_BUTTON.h) {
        queued |= ACT_MUTE;
        event.preventDefault();
        return;
      }
    }
    queued |= ACT_CONFIRM | ACT_JUMP;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (touchStartY !== null && event.clientY - touchStartY > 42) {
      held.duck = true;
      setTimeout(() => { held.duck = false; }, 260);
    }
    touchStartY = null;
  });

  return {
    /** Read and clear the queued one-shot actions. */
    takeActions() {
      const out = queued;
      queued = 0;
      return out;
    },
    duckHeld() {
      return held.duck;
    },
  };
}
