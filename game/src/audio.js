// Procedural sound: every noise is synthesized with WebAudio, so the game
// ships no audio files and loads nothing. The context wakes on the first
// click or keypress, as browsers require.

let ctx = null;
let master = null;
let muted = false;
let ambientNodes = null;

export function wakeAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startAmbient();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone({ freq, end, type = 'sine', dur = 0.18, gain = 0.16, delay = 0 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (end) osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), t0 + dur);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst({ dur = 0.25, gain = 0.12, low = 400, high = 2400, delay = 0 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(high, t0);
  filter.frequency.exponentialRampToValueAtTime(low, t0 + dur);
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, t0);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  source.connect(filter).connect(env).connect(master);
  source.start(t0);
}

// A barely-there dusk pad: two detuned sines breathing under everything.
function startAmbient() {
  if (!ctx || ambientNodes) return;
  const gain = ctx.createGain();
  gain.gain.value = 0.028;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.012;
  lfo.connect(lfoGain).connect(gain.gain);
  const oscA = ctx.createOscillator();
  oscA.type = 'sine';
  oscA.frequency.value = 196;
  const oscB = ctx.createOscillator();
  oscB.type = 'sine';
  oscB.frequency.value = 294.5;
  oscA.connect(gain);
  oscB.connect(gain);
  gain.connect(master);
  oscA.start();
  oscB.start();
  lfo.start();
  ambientNodes = { gain, oscA, oscB, lfo };
}

export const sfx = {
  step() {
    noiseBurst({ dur: 0.05, gain: 0.018, low: 300, high: 900 });
  },
  bump() {
    tone({ freq: 140, end: 90, type: 'triangle', dur: 0.09, gain: 0.05 });
  },
  shard() {
    tone({ freq: 1175, dur: 0.14, gain: 0.11 });
    tone({ freq: 1760, dur: 0.2, gain: 0.09, delay: 0.06 });
  },
  key() {
    tone({ freq: 880, type: 'triangle', dur: 0.12, gain: 0.12 });
    tone({ freq: 1318, type: 'triangle', dur: 0.16, gain: 0.11, delay: 0.08 });
    tone({ freq: 1760, type: 'triangle', dur: 0.24, gain: 0.1, delay: 0.16 });
  },
  gate() {
    noiseBurst({ dur: 0.5, gain: 0.14, low: 180, high: 1600 });
    tone({ freq: 220, end: 110, type: 'sawtooth', dur: 0.4, gain: 0.045 });
  },
  locked() {
    tone({ freq: 196, type: 'square', dur: 0.1, gain: 0.045 });
    tone({ freq: 185, type: 'square', dur: 0.14, gain: 0.045, delay: 0.11 });
  },
  flare() {
    noiseBurst({ dur: 0.45, gain: 0.1, low: 900, high: 4200 });
    tone({ freq: 1568, end: 2093, dur: 0.4, gain: 0.06 });
  },
  caught() {
    tone({ freq: 320, end: 70, type: 'sawtooth', dur: 0.42, gain: 0.14 });
    noiseBurst({ dur: 0.3, gain: 0.12, low: 200, high: 1200 });
  },
  win() {
    [523, 659, 784, 1046, 1318].forEach((freq, i) => {
      tone({ freq, type: 'triangle', dur: 0.34, gain: 0.12, delay: i * 0.11 });
    });
  },
  click() {
    tone({ freq: 740, dur: 0.06, gain: 0.05 });
  },
};
