// Keyboard and mouse input. Held keys are read every step; presses are queued as one-shot
// actions so a tapped jump is never lost between frames. Controls: Space, ArrowUp or W jumps
// (press again mid-air for the double jump), ArrowDown or S ducks, P or Esc pauses, M mutes,
// Enter or a click confirms and restarts. Touch taps jump and a swipe down ducks, for free.

export const ACT_CONFIRM = 1;
export const ACT_JUMP = 2;
export const ACT_PAUSE = 4;
export const ACT_MUTE = 8;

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
