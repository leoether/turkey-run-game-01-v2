// All sound is synthesized with WebAudio: no audio files, nothing to load. A cheerful plucked
// banjo-ish loop arpeggiates a folk progression while one-shot blips mark jumps, corn, close
// calls, stumbles and the two endings. Browsers require a user gesture before audio starts,
// so the context is created lazily on the first confirm press and everything is a no-op
// until then. M toggles mute.

const MELODY = [262, 330, 392, 330, 294, 370, 440, 370, 330, 392, 494, 392, 262, 330, 392, 523];
const BASS = [131, 98, 110, 131];

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let noteIndex = 0;
  let nextNoteAt = 0;
  let playing = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function tone(freq, at, dur, type, vol, slideTo) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(vol, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
    osc.connect(gain).connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  function noise(at, dur, vol, freq) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(master);
    src.start(at);
  }

  function blip(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    tone(freq, ctx.currentTime, dur, type, vol, slideTo);
  }

  return {
    unlock() {
      if (ensure() && !playing) {
        playing = true;
        nextNoteAt = ctx.currentTime + 0.06;
      }
    },
    update() {
      if (!ctx || !playing) return;
      const ahead = ctx.currentTime + 0.18;
      while (nextNoteAt < ahead) {
        if (!muted) {
          const step = noteIndex % MELODY.length;
          tone(MELODY[step], nextNoteAt, 0.16, 'triangle', 0.11);
          if (step % 4 === 0) tone(BASS[(step / 4) | 0], nextNoteAt, 0.34, 'sine', 0.16);
          if (step % 8 === 6) noise(nextNoteAt, 0.05, 0.03, 5200);
        }
        noteIndex += 1;
        nextNoteAt += 0.145;
      }
    },
    jump() { blip(420, 0.14, 'square', 0.08, 760); },
    doubleJump() { blip(560, 0.16, 'square', 0.09, 1040); },
    corn(comboLevel) {
      // The pickup blip climbs with the combo: each multiplier step is three semitones
      // higher, so a x4 chain literally sounds more excited than a lone cob.
      const level = Math.max(1, Math.min(4, comboLevel || 1));
      const base = 880 * Math.pow(2, ((level - 1) * 3) / 12);
      blip(base, 0.09, 'sine', 0.12, base * 1.5);
    },
    golden() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      tone(784, t, 0.1, 'sine', 0.12);
      tone(988, t + 0.07, 0.1, 'sine', 0.12);
      tone(1319, t + 0.14, 0.18, 'sine', 0.13);
    },
    closeCall() { blip(1180, 0.12, 'sawtooth', 0.06, 1560); },
    feather() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.06, 0.16, 'sine', 0.11));
    },
    rush() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [392, 494, 587, 784, 988].forEach((f, i) => tone(f, t + i * 0.055, 0.12, 'triangle', 0.12));
    },
    scooter() {
      // A little two-stroke engine coughing into life: four rising putts and a breath
      // of exhaust noise, then it is coming for her.
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [0, 0.09, 0.18, 0.27].forEach((o, i) => tone(140 + i * 26, t + o, 0.07, 'square', 0.07));
      noise(t + 0.3, 0.12, 0.05, 900);
    },
    sputter() {
      // The same engine dying: descending putts trailing off into a sad puff.
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [196, 165, 131, 98].forEach((f, i) => tone(f, t + i * 0.11, 0.1, 'square', 0.08));
      noise(t + 0.42, 0.16, 0.07, 600);
    },
    letter() { blip(1568, 0.14, 'sine', 0.12, 2093); },
    fullGobble() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.07, 0.16, 'triangle', 0.12));
    },
    hurt() {
      if (!ctx) return;
      noise(ctx.currentTime, 0.18, 0.2, 700);
      blip(220, 0.22, 'sawtooth', 0.12, 90);
    },
    stumble() { blip(180, 0.25, 'triangle', 0.14, 70); },
    zone() {
      // A short zone-change jingle: a rising folk figure with a harmony note under the
      // last two, so crossing a boundary sounds like arriving somewhere new.
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      tone(523, t, 0.12, 'triangle', 0.12);
      tone(659, t + 0.09, 0.12, 'triangle', 0.12);
      tone(392, t + 0.09, 0.2, 'sine', 0.07);
      tone(784, t + 0.18, 0.16, 'triangle', 0.13);
      tone(523, t + 0.18, 0.24, 'sine', 0.07);
      tone(1047, t + 0.27, 0.26, 'triangle', 0.12);
    },
    escaped() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, t + i * 0.11, 0.2, 'triangle', 0.13));
    },
    caught() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      [392, 370, 349, 311].forEach((f, i) => tone(f, t + i * 0.16, 0.22, 'sawtooth', 0.08));
    },
    toggleMute() {
      muted = !muted;
      if (master && ctx) master.gain.setValueAtTime(muted ? 0 : 0.5, ctx.currentTime);
      return muted;
    },
    isMuted() { return muted; },
  };
}
