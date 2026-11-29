// Every sound SKYFALL makes is synthesised here with WebAudio — no audio
// files. Mining and placing are short filtered clicks, footsteps are softer
// ones, the last five seconds tick upward in pitch, the flip is a whoosh, and
// shards, deliveries, wins and losses are little arpeggios over one ambient pad.

export function createAudio() {
  let ctx = null;
  let master = null;
  let padGain = null;
  let started = false;
  let seed = 0x51f3a9;

  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.42;
    master.connect(ctx.destination);
    startPad();
    return ctx;
  }

  function startPad() {
    if (started || !ctx) return;
    started = true;
    padGain = ctx.createGain();
    padGain.gain.value = 0.0001;
    padGain.connect(master);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    filter.connect(padGain);
    const freqs = [55, 82.5, 110, 164.81];
    const types = ['sine', 'sine', 'triangle', 'sine'];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = types[i];
      osc.frequency.value = f;
      const gain = ctx.createGain();
      gain.gain.value = i === 3 ? 0.18 : 0.5;
      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      // A slow detune drift keeps the pad from sounding like a held chord.
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.045 + i * 0.017;
      const depth = ctx.createGain();
      depth.gain.value = 1.6;
      lfo.connect(depth);
      depth.connect(osc.detune);
      lfo.start();
    });
    padGain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 4);
  }

  function envelopeGain(volume, attack, dur) {
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    return gain;
  }

  function tone(freq, endFreq, dur, volume, type = 'sine', delay = 0, attack = 0.006) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
    return osc;
  }

  function noise(dur, volume, delay, filterType, freq, endFreq) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const frames = Math.max(1, Math.floor(c.sampleRate * dur));
    const buffer = c.createBuffer(1, frames, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = rand() * 2 - 1;
    const source = c.createBufferSource();
    source.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t0);
  }

  function noteAt(freq, dur, delay, volume, type = 'triangle') {
    tone(freq, freq, dur, volume, type, delay, 0.008);
  }

  return {
    unlock() { ensure(); },

    mine() {
      noise(0.11, 0.5, 0, 'bandpass', 1400, 320);
      tone(240, 90, 0.1, 0.2, 'triangle');
    },
    place() {
      tone(160, 210, 0.09, 0.28, 'triangle');
      noise(0.05, 0.18, 0, 'lowpass', 900, 240);
    },
    step() {
      noise(0.05, 0.09, 0, 'lowpass', 620, 260);
    },
    click() {
      tone(880, 1180, 0.06, 0.12, 'square');
    },
    warnTick(secondLeft) {
      const rising = 430 + (5 - Math.max(1, Math.min(5, secondLeft))) * 95;
      tone(rising, rising * 1.06, 0.16, 0.22, 'square');
    },
    flipWhoosh() {
      noise(0.9, 0.7, 0, 'lowpass', 5200, 120);
      tone(90, 320, 0.8, 0.22, 'sawtooth', 0.05);
      tone(220, 70, 1.0, 0.16, 'sine', 0.1);
    },
    flipImpact() {
      noise(0.25, 0.55, 0, 'lowpass', 1500, 110);
      tone(70, 45, 0.3, 0.35, 'sine');
    },
    shardChime() {
      noteAt(880, 0.28, 0, 0.2, 'sine');
      noteAt(1174.7, 0.3, 0.05, 0.16, 'sine');
      noteAt(1760, 0.4, 0.1, 0.12, 'triangle');
    },
    deliver() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => noteAt(f, 0.3, i * 0.07, 0.18, i === 3 ? 'sine' : 'triangle'));
      noise(0.18, 0.16, 0, 'highpass', 2400, 3200);
    },
    heartLost() {
      tone(180, 60, 0.5, 0.34, 'sawtooth');
      noise(0.3, 0.4, 0, 'lowpass', 700, 90);
    },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => noteAt(f, 0.7, i * 0.12, 0.2, 'triangle'));
      noteAt(261.63, 1.2, 0.5, 0.18, 'sine');
      noteAt(392, 1.2, 0.5, 0.14, 'sine');
    },
    lose() {
      const notes = [392, 329.63, 261.63, 196];
      notes.forEach((f, i) => noteAt(f, 0.5, i * 0.16, 0.2, 'sawtooth'));
      tone(98, 49, 1.1, 0.22, 'sine', 0.6);
    },
  };
}
