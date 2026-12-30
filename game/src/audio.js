// Synthesised sound with WebAudio — no audio files. A low rumble follows the
// sliding stone, sweeping adds a brushed hiss, stone contact is a granite
// clack, and scoring gets a soft chime. Everything runs through one gentle
// master gain so nothing can blare, and the context is only created after the
// player's first interaction (browser autoplay rules).

export function createAudio() {
  let ctx = null;
  let master = null;
  let slideGain = null;
  let slideFilter = null;
  let sweepGain = null;
  let muted = false;
  let lastClack = 0;

  function noiseBuffer() {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      // Slightly brown noise: softer than white, closer to ice rumble.
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);

    const noise = noiseBuffer();
    // Sliding rumble: looped noise through a low-pass, gain follows speed.
    const slideSrc = ctx.createBufferSource();
    slideSrc.buffer = noise;
    slideSrc.loop = true;
    slideFilter = ctx.createBiquadFilter();
    slideFilter.type = 'lowpass';
    slideFilter.frequency.value = 420;
    slideGain = ctx.createGain();
    slideGain.gain.value = 0;
    slideSrc.connect(slideFilter).connect(slideGain).connect(master);
    slideSrc.start();
    // Sweeping hiss: band-passed noise, gain follows brush work.
    const sweepSrc = ctx.createBufferSource();
    sweepSrc.buffer = noise;
    sweepSrc.loop = true;
    sweepSrc.playbackRate.value = 1.7;
    const sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = 'bandpass';
    sweepFilter.frequency.value = 2600;
    sweepFilter.Q.value = 0.7;
    sweepGain = ctx.createGain();
    sweepGain.gain.value = 0;
    sweepSrc.connect(sweepFilter).connect(sweepGain).connect(master);
    sweepSrc.start();
    return true;
  }

  function tone(freq, start, duration, gainValue, type) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(gainValue, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  return {
    /** Call on any user gesture. */
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    get muted() {
      return muted;
    },
    /** speed 0..1 of the fastest moving stone; sweeping 0..1 brush effort. */
    updateSlide(speed01, sweeping01) {
      if (!ctx) return;
      const t = ctx.currentTime;
      slideGain.gain.setTargetAtTime(Math.min(0.34, speed01 * 0.4), t, 0.08);
      slideFilter.frequency.setTargetAtTime(300 + speed01 * 700, t, 0.1);
      sweepGain.gain.setTargetAtTime(sweeping01 * 0.16, t, 0.05);
    },
    /** Granite on granite. power 0..1. */
    clack(power) {
      if (!ctx) return;
      const now = performance.now();
      if (now - lastClack < 45) return; // a pile-up is one clack, not five
      lastClack = now;
      const t = ctx.currentTime;
      const gainValue = 0.08 + power * 0.4;
      // Short filtered noise burst plus a low stone-body thock.
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer();
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800 + power * 1600;
      filter.Q.value = 1.1;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainValue, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      src.connect(filter).connect(gain).connect(master);
      src.start(t, Math.random());
      src.stop(t + 0.12);
      tone(190 + power * 90, t, 0.12, gainValue * 0.55, 'triangle');
    },
    /** Heavy impact body under a hard clack: a low granite thump. */
    thump(power) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120 + power * 40, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.22);
      gain.gain.setValueAtTime(0.12 + power * 0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + 0.3);
    },
    release() {
      if (!ctx) return;
      const t = ctx.currentTime;
      tone(320, t, 0.16, 0.05, 'sine');
      tone(480, t + 0.05, 0.14, 0.035, 'sine');
    },
    /** End scored: a small rising figure; blank end gets one low note. */
    score(points, forPlayer) {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (points === 0) {
        tone(262, t, 0.4, 0.07, 'triangle');
        return;
      }
      const base = forPlayer ? [523, 659, 784, 1047] : [392, 466, 587, 698];
      for (let i = 0; i < Math.min(2 + points, 4); i++) {
        tone(base[i], t + i * 0.13, 0.42, 0.09, 'triangle');
      }
    },
    fanfare(won) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const notes = won ? [523, 659, 784, 1047, 784, 1047] : [440, 415, 392, 330];
      notes.forEach((freq, i) => tone(freq, t + i * 0.17, 0.55, 0.1, 'triangle'));
    },
    click() {
      if (!ctx) return;
      tone(660, ctx.currentTime, 0.07, 0.05, 'sine');
    },
  };
}
