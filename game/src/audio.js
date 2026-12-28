// audio.js — every sound is synthesised with WebAudio: granite rumble on
// pebbled ice, the clack of a takeout, broom swishes, a soft arena swell.
// No audio files, no network. Starts lazily on the first user gesture.
import { G } from './state.js';

let ctx = null;
let master = null;
let slideGain = null;
let slideFilter = null;
let sweepGain = null;

function noiseBuffer(seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28; // pinkish, for ice rumble
    data[i] = last * 2.4;
  }
  return buf;
}

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = G.muted ? 0 : 0.8;
  master.connect(ctx.destination);

  // Looping stone-on-ice rumble, gain driven by stone speed.
  const slideSrc = ctx.createBufferSource();
  slideSrc.buffer = noiseBuffer(2.5);
  slideSrc.loop = true;
  slideFilter = ctx.createBiquadFilter();
  slideFilter.type = 'lowpass';
  slideFilter.frequency.value = 420;
  slideGain = ctx.createGain();
  slideGain.gain.value = 0;
  slideSrc.connect(slideFilter).connect(slideGain).connect(master);
  slideSrc.start();

  // Looping broom swish, band-passed higher.
  const sweepSrc = ctx.createBufferSource();
  sweepSrc.buffer = noiseBuffer(1.7);
  sweepSrc.loop = true;
  sweepSrc.playbackRate.value = 1.6;
  const sweepFilter = ctx.createBiquadFilter();
  sweepFilter.type = 'bandpass';
  sweepFilter.frequency.value = 2400;
  sweepFilter.Q.value = 0.7;
  sweepGain = ctx.createGain();
  sweepGain.gain.value = 0;
  sweepSrc.connect(sweepFilter).connect(sweepGain).connect(master);
  sweepSrc.start();
}

export function setMuted(m) {
  G.muted = m;
  if (master) master.gain.linearRampToValueAtTime(m ? 0 : 0.8, ctx.currentTime + 0.08);
}

// Called every frame with the fastest stone speed and sweeping state.
export function updateLoops(speed, sweeping) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const slide = Math.min(0.34, speed * 0.075);
  slideGain.gain.setTargetAtTime(slide, t, 0.09);
  slideFilter.frequency.setTargetAtTime(300 + speed * 130, t, 0.1);
  sweepGain.gain.setTargetAtTime(sweeping && speed > 0.2 ? 0.11 : 0, t, 0.06);
}

function blip(freq, dur, type, vol, slideTo) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

export function clack(strength) {
  if (!ctx) return;
  // Granite on granite: short filtered noise burst + woody knock.
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.12);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1500 + strength * 900;
  f.Q.value = 1.4;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.12 + strength * 0.5, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  blip(210 + strength * 120, 0.09, 'sine', 0.1 + strength * 0.22, 120);
}

export function uiClick() { blip(660, 0.07, 'triangle', 0.12, 520); }
export function releaseWhoosh() { blip(320, 0.28, 'sine', 0.08, 140); }

export function cheer(big) {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(2.2);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 950;
  f.Q.value = 0.45;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(big ? 0.22 : 0.1, t + 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  if (big) { blip(523, 0.5, 'triangle', 0.07); setTimeout(() => blip(659, 0.5, 'triangle', 0.07), 140); setTimeout(() => blip(784, 0.8, 'triangle', 0.08), 300); }
}
