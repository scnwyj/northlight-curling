// Synthesised sound with WebAudio — no audio files, no libraries.
// Layered granite impacts (tick / clack / crash by collision impulse, each
// randomly detuned so pile-ups never sound stamped out), a sliding rumble
// and brush hiss that follow the stone, an aurora hum while surging, event
// chimes (hog line, steal, blank, takeout, puzzle stars, championship),
// and a quiet aurora-pad + wind ambience under title and match. Everything
// runs through one compressor-guarded master gain with a persisted volume
// (M mutes, +/- steps), and the context is only created after the player's
// first interaction (browser autoplay rules).

const VOLUME_KEY = 'northlight-curling.volume';
const MUTED_KEY = 'northlight-curling.muted';

export function clampVolume(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.7;
  return Math.min(1, Math.max(0, n));
}

/** Impact layer for a collision impulse power 0..1. */
export function impactTier(power) {
  if (power < 0.16) return 'tick';
  if (power < 0.55) return 'clack';
  return 'crash';
}

function loadPref(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function savePref(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: prefs just will not persist.
  }
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let slideGain = null;
  let slideFilter = null;
  let sweepGain = null;
  let sweepFilter = null;
  let surgeGain = null;
  let surgeOsc = null;
  let padGain = null;
  let windGain = null;
  let ambienceMode = 'title';
  let muted = loadPref(MUTED_KEY) === '1';
  let volume = clampVolume(loadPref(VOLUME_KEY) ?? 0.7);
  let lastClack = 0;
  let noiseCache = null;

  function noiseBuffer() {
    if (noiseCache) return noiseCache;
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
    noiseCache = buffer;
    return buffer;
  }

  function applyMaster() {
    if (master) master.gain.setTargetAtTime(muted ? 0 : volume * 0.72, ctx.currentTime, 0.03);
  }

  function loopNoise(rate, filterType, freq, q) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    src.loop = true;
    src.playbackRate.value = rate;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    if (q) filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(master);
    src.start();
    return { filter, gain };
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
    master.gain.value = muted ? 0 : volume * 0.72;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 8;
    master.connect(comp).connect(ctx.destination);

    // Sliding rumble: looped noise through a low-pass, gain follows speed.
    const slide = loopNoise(1, 'lowpass', 420);
    slideFilter = slide.filter;
    slideGain = slide.gain;
    // Sweeping hiss: band-passed noise, gain follows brush work.
    const sweep = loopNoise(1.7, 'bandpass', 2600, 0.7);
    sweepFilter = sweep.filter;
    sweepGain = sweep.gain;
    // Wind bed: very low noise, breathing via a slow LFO on its gain.
    const wind = loopNoise(0.5, 'lowpass', 320);
    windGain = wind.gain;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.008;
    lfo.connect(lfoGain).connect(windGain.gain);
    lfo.start();
    // Aurora pad: two detuned low sines a fifth apart, barely there.
    padGain = ctx.createGain();
    padGain.gain.value = 0;
    padGain.connect(master);
    for (const [freq, detune] of [[110, -4], [164.8, 5], [220, 2]]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = freq === 110 ? 0.5 : 0.28;
      osc.connect(g).connect(padGain);
      osc.start();
    }
    // Surge hum: a soft saw through a low-pass, rises while surging.
    surgeOsc = ctx.createOscillator();
    surgeOsc.type = 'sawtooth';
    surgeOsc.frequency.value = 196;
    const surgeFilter = ctx.createBiquadFilter();
    surgeFilter.type = 'lowpass';
    surgeFilter.frequency.value = 900;
    surgeGain = ctx.createGain();
    surgeGain.gain.value = 0;
    surgeOsc.connect(surgeFilter).connect(surgeGain).connect(master);
    surgeOsc.start();
    applyAmbience();
    return true;
  }

  function applyAmbience() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const pad = ambienceMode === 'title' ? 0.035 : ambienceMode === 'match' ? 0.016 : 0;
    const wind = ambienceMode === 'title' ? 0.02 : ambienceMode === 'match' ? 0.012 : 0;
    padGain.gain.setTargetAtTime(pad, t, 0.6);
    windGain.gain.setTargetAtTime(wind, t, 0.6);
  }

  function tone(freq, start, duration, gainValue, type, glideTo) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(gainValue, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function noiseBurst(start, duration, gainValue, filterType, freq, q) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    src.playbackRate.value = 0.9 + Math.random() * 0.25;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    if (q) filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter).connect(gain).connect(master);
    src.start(start, Math.random() * 1.5);
    src.stop(start + duration + 0.05);
  }

  const detune = () => 0.92 + Math.random() * 0.16; // never the same hit twice

  return {
    /** Call on any user gesture. */
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = Boolean(value);
      savePref(MUTED_KEY, muted ? '1' : '0');
      applyMaster();
    },
    get muted() {
      return muted;
    },
    get volume() {
      return volume;
    },
    /** Step volume by delta (e.g. +/-0.1); returns the new 0..1 level. */
    stepVolume(delta) {
      volume = clampVolume(Math.round((volume + delta) * 10) / 10);
      if (volume > 0 && muted) this.setMuted(false);
      savePref(VOLUME_KEY, String(volume));
      applyMaster();
      return volume;
    },
    /** 'title' pad-forward, 'match' tucked under play, 'off' silent bed. */
    setAmbience(mode) {
      ambienceMode = mode;
      applyAmbience();
    },
    /**
     * speed 0..1 of the fastest moving stone; sweeping 0..1 brush effort;
     * surging lifts the aurora hum and brightens the brush.
     */
    updateSlide(speed01, sweeping01, surging = false) {
      if (!ctx) return;
      const t = ctx.currentTime;
      slideGain.gain.setTargetAtTime(Math.min(0.34, speed01 * 0.4), t, 0.08);
      slideFilter.frequency.setTargetAtTime(300 + speed01 * 760, t, 0.1);
      sweepGain.gain.setTargetAtTime(sweeping01 * (surging ? 0.2 : 0.15), t, 0.05);
      sweepFilter.frequency.setTargetAtTime(surging ? 3400 : 2600, t, 0.1);
      surgeGain.gain.setTargetAtTime(surging ? 0.045 : 0, t, surging ? 0.12 : 0.25);
      surgeOsc.frequency.setTargetAtTime(surging ? 392 : 196, t, 0.35);
    },
    /**
     * Granite on granite, layered by impulse: a light tick, the classic
     * clack, or a takeout crash with ice shards and a body thump under it.
     */
    clack(power) {
      if (!ctx) return;
      const now = performance.now();
      if (now - lastClack < 40) return; // a pile-up is one hit, not five
      lastClack = now;
      const t = ctx.currentTime;
      const tier = impactTier(power);
      const d = detune();
      if (tier === 'tick') {
        noiseBurst(t, 0.05, 0.05 + power * 0.2, 'bandpass', 3200 * d, 2.2);
        tone(880 * d, t, 0.05, 0.03, 'triangle');
        return;
      }
      const gainValue = 0.1 + power * 0.42;
      noiseBurst(t, 0.1, gainValue, 'bandpass', (1750 + power * 1650) * d, 1.1);
      tone((185 + power * 95) * d, t, 0.13, gainValue * 0.55, 'triangle');
      tone((1240 + power * 700) * d, t, 0.06, gainValue * 0.22, 'sine'); // granite ring
      if (tier === 'crash') {
        this.thump(power);
        // Ice shards skittering off the hit, staggered and bright.
        for (let i = 0; i < 4; i++) {
          noiseBurst(
            t + 0.02 + i * 0.035 + Math.random() * 0.02,
            0.07,
            gainValue * (0.3 - i * 0.05),
            'highpass',
            5200 * detune(),
          );
        }
        noiseBurst(t, 0.22, gainValue * 0.35, 'lowpass', 700); // sheet shudder
      }
    },
    /** Heavy impact body: a low granite thump that drops in pitch. */
    thump(power) {
      if (!ctx) return;
      const t = ctx.currentTime;
      tone(118 + power * 44, t, 0.26, 0.13 + power * 0.3, 'sine', 46);
    },
    /** Stone leaves the hand; heavier weight, deeper whoosh. */
    release(weight = 50) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const d = detune();
      noiseBurst(t, 0.18, 0.04 + weight / 1600, 'bandpass', 900 * d, 0.8);
      tone(300 * d, t, 0.16, 0.045, 'sine', 460 * d);
    },
    /** Delivered stone crosses the far hog line: a soft two-note confirm. */
    hog() {
      if (!ctx) return;
      const t = ctx.currentTime;
      tone(587, t, 0.12, 0.04, 'sine');
      tone(880, t + 0.07, 0.16, 0.045, 'sine');
    },
    /** Aurora Surge ignites: rising shimmer over the hum. */
    surge() {
      if (!ctx) return;
      const t = ctx.currentTime;
      [659, 880, 1175, 1568].forEach((freq, i) =>
        tone(freq, t + i * 0.06, 0.34, 0.055, 'sine'),
      );
      noiseBurst(t, 0.4, 0.05, 'highpass', 6000);
    },
    /** A rival stone left play: crack plus a short rising sting. */
    takeout(removed = 1) {
      if (!ctx) return;
      const t = ctx.currentTime;
      this.clack(0.85);
      const notes = removed > 1 ? [784, 988, 1319] : [784, 1175];
      notes.forEach((freq, i) => tone(freq, t + 0.05 + i * 0.07, 0.22, 0.06, 'triangle'));
    },
    /**
     * End scored: rising figure scaled by points; a steal (scoring without
     * the hammer) gets a sly minor lift, a blank end one low note.
     */
    score(points, forPlayer, kind = 'score') {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (points === 0 || kind === 'blank') {
        tone(262, t, 0.42, 0.07, 'triangle');
        tone(196, t + 0.1, 0.5, 0.05, 'sine');
        return;
      }
      const base =
        kind === 'steal'
          ? forPlayer
            ? [466, 587, 740, 932]
            : [349, 440, 554, 698]
          : forPlayer
            ? [523, 659, 784, 1047]
            : [392, 466, 587, 698];
      for (let i = 0; i < Math.min(2 + points, 4); i++) {
        tone(base[i], t + i * 0.13, 0.44, 0.09, 'triangle');
        tone(base[i] * 2, t + i * 0.13, 0.2, 0.025, 'sine');
      }
    },
    /** Puzzle verdict: one chime per star, a low buzz-less thud on a miss. */
    puzzle(stars) {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (stars <= 0) {
        tone(220, t, 0.3, 0.06, 'triangle', 174);
        return;
      }
      [784, 988, 1319].slice(0, stars).forEach((freq, i) =>
        tone(freq, t + i * 0.14, 0.5, 0.09, 'sine'),
      );
      if (stars === 3) tone(1568, t + 0.44, 0.7, 0.08, 'sine');
    },
    /** Match over; champion adds a full aurora arpeggio over the fanfare. */
    fanfare(won, champion = false) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const notes = won ? [523, 659, 784, 1047, 784, 1047] : [440, 415, 392, 330];
      notes.forEach((freq, i) => tone(freq, t + i * 0.17, 0.55, 0.1, 'triangle'));
      if (champion) {
        [1047, 1319, 1568, 2093].forEach((freq, i) =>
          tone(freq, t + 0.7 + i * 0.15, 0.8, 0.07, 'sine'),
        );
        noiseBurst(t + 0.7, 0.8, 0.04, 'highpass', 7000);
      }
    },
    click(kind = 'button') {
      if (!ctx) return;
      const t = ctx.currentTime;
      if (kind === 'mode') {
        tone(523, t, 0.09, 0.05, 'sine');
        tone(784, t + 0.06, 0.12, 0.05, 'sine');
      } else if (kind === 'skin') {
        noiseBurst(t, 0.08, 0.06, 'bandpass', 2400 * detune(), 1.4);
        tone(988, t, 0.08, 0.04, 'sine');
      } else {
        tone(660 * detune(), t, 0.07, 0.05, 'sine');
      }
    },
  };
}
