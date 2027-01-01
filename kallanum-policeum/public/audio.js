// All sound is synthesised, so there are no audio files to license or download.
let ctx, master, noiseBuf, musicTimer, step = 0, nextAt = 0;
let mode = 'music', muted = false, voice = false;
try { muted = localStorage.getItem('kp.muted') === '1'; } catch {}

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    apply();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}

function env(at, dur, vol) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(master);
  return g;
}
function tone(f, at = 0, dur = 0.2, vol = 0.2, type = 'triangle', slide = 0) {
  const s = ctx.currentTime + at, o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, s);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, s + dur);
  o.connect(env(s, dur, vol));
  o.start(s); o.stop(s + dur + 0.02);
}
function noise(at = 0, dur = 0.1, vol = 0.2, freq = 2000, q = 1) {
  const s = ctx.currentTime + at, n = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  n.buffer = noiseBuf; n.loop = true;
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  n.connect(f); f.connect(env(s, dur, vol));
  n.start(s, Math.random() * 0.5); n.stop(s + dur + 0.02);
}
function chime(f, at, dur, vol, pan) {
  if (vol < 0.003) return;
  const s = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = f; g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
  o.connect(g);
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
  o.start(s); o.stop(s + dur);
}
const drum = (at, hi, vol) => { tone(hi ? 330 : 150, at, hi ? 0.09 : 0.22, vol, 'sine', hi ? 220 : 70); noise(at, 0.04, vol * 0.7, hi ? 3200 : 900); };

const FX = {
  tap: () => tone(620, 0, 0.06, 0.08),
  slip: () => { noise(0, 0.14, 0.25, 4200, 0.7); noise(0.1, 0.1, 0.18, 5600, 0.7); },
  whistle: () => { for (let i = 0; i < 14; i++) tone(i % 2 ? 2350 : 2500, i * 0.045, 0.06, 0.1, 'square'); },
  vote: () => { tone(440, 0, 0.1, 0.15); tone(660, 0.08, 0.14, 0.15); },
  drumroll: (sec = 4) => {
    let at = 0, gap = 0.17;
    for (let i = 0; at < sec - 0.3; i++) { drum(at, i % 4 !== 0, 0.1 + 0.2 * (at / sec)); at += gap; gap = Math.max(0.06, gap * 0.965); }
  },
  caught: () => { drum(0, false, 0.5); noise(0.02, 0.5, 0.2, 5000, 2); [392, 494, 587, 784].forEach((f, i) => tone(f, 0.15 + i * 0.12, 0.35, 0.18, 'sawtooth')); },
  escaped: () => { [466, 440, 415].forEach((f, i) => tone(f, i * 0.24, 0.24, 0.13, 'sawtooth')); tone(392, 0.72, 0.8, 0.14, 'sawtooth', 330); },
  win: () => { [523, 587, 659, 784, 880, 1047].forEach((f, i) => tone(f, i * 0.13, 0.4, 0.17)); [0, .26, .52, .65, .78].forEach((a, i) => drum(a, i % 2, 0.3)); },
  lamp: () => { [523, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.7, 0.1, 'sine')); },
  heart: (v) => { tone(62, 0, 0.14, 0.25 + 0.35 * v, 'sine', 42); tone(54, 0.17, 0.16, 0.2 + 0.25 * v, 'sine', 38); },
  anklet: ({ vol, pan }) => { for (let i = 0; i < 3; i++) chime(2900 + Math.random() * 1900, i * 0.035, 0.09, 0.14 * vol, pan); },
  scream: () => { tone(900, 0, 0.9, 0.16, 'sawtooth', 320); tone(1330, 0.02, 0.8, 0.1, 'sawtooth', 410); noise(0, 0.8, 0.22, 1800, 0.8); },
  sting: () => { tone(233, 0, 0.7, 0.14, 'sawtooth'); tone(247, 0, 0.7, 0.14, 'sawtooth'); drum(0, false, 0.5); },
  stun: () => { noise(0, 0.15, 0.3, 5200, 3); tone(1500, 0, 0.6, 0.12, 'triangle', 240); },
  gate: () => { tone(70, 0, 1.3, 0.3, 'sawtooth', 110); noise(0, 1.1, 0.14, 420, 3); [392, 523, 659].forEach((f, i) => tone(f, 1 + i * 0.15, 0.6, 0.14)); },
  tick: () => tone(1100, 0, 0.04, 0.07, 'square'),
};
export function play(name, arg) {
  if (!ctx || muted || mode === 'off' || ctx.state !== 'running') return;
  FX[name]?.(arg);
}

// Background music: a wandering five-note melody over a soft drum pattern.
const SCALE = [262, 294, 330, 392, 440, 523, 587];
const BEAT = [2, 0, 1, 0, 1, 1, 0, 1, 2, 0, 1, 1, 0, 1, 0, 0];
let note = 3;
function schedule() {
  while (nextAt < ctx.currentTime + 0.5) {
    if (spooky) { // low wind and a stray flute note
      const at = Math.max(0, nextAt - ctx.currentTime);
      if (step % 2 === 0) { noise(at, 2.6, 0.035, 260 + Math.random() * 260, 2); tone(55, at, 2.8, 0.06, 'sine'); }
      if (Math.random() < 0.22) tone([311, 330, 392, 415][Math.floor(Math.random() * 4)], at, 1.8, 0.028, 'sine');
      nextAt += 1.1; step++;
      continue;
    }
    const at = Math.max(0, nextAt - ctx.currentTime), b = BEAT[step % 16];
    if (b) drum(at, b === 1, b === 2 ? 0.07 : 0.035);
    if (step % 2 === 0 && Math.random() < 0.6) {
      note = Math.min(6, Math.max(0, note + Math.floor(Math.random() * 5) - 2));
      tone(SCALE[note], at, 0.5, 0.035);
    }
    if (step % 16 === 0) tone(131, at, 2.2, 0.03, 'sine');
    nextAt += 0.16; step++;
  }
}
function apply() {
  if (!ctx) return;
  master.gain.value = muted || mode === 'off' ? 0 : voice ? 0.35 : 0.9;
  clearInterval(musicTimer);
  if (!muted && mode === 'music' && !document.hidden) { nextAt = ctx.currentTime + 0.1; musicTimer = setInterval(schedule, 200); }
}
export function setMode(m) { if (m !== mode) { mode = m; apply(); } }
// Game sounds go quieter while people are talking.
export function setVoice(on) { if (on !== voice) { voice = on; apply(); } }
export function meter(stream) {
  unlock();
  if (!ctx) return null;
  const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  return {
    level() { an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; return Math.sqrt(s / buf.length); },
    close() { src.disconnect(); },
  };
}
let spooky = false;
export function setSpooky(on) { if (on !== spooky) { spooky = on; step = 0; apply(); } }
export const isMuted = () => muted;
export function setMuted(m) { muted = m; try { localStorage.setItem('kp.muted', m ? '1' : '0'); } catch {} apply(); }
document.addEventListener('visibilitychange', apply);
