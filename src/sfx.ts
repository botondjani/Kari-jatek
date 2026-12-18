/**
 * Hanghatások Web Audióval, programból előállítva (nincs hangfájl).
 * A pan (-1..1) a hang helye a képen: bal szélen bal hangszóró.
 */
let ac: AudioContext | null = null;
let master: GainNode;
let noiseBuf: AudioBuffer;
let muted = localStorage.getItem('kari.muted') === '1';

/** A böngésző csak felhasználói művelet (kattintás, billentyű) után enged hangot. */
export function initAudio() {
  const start = () => {
    if (!ac) {
      ac = new AudioContext();
      const comp = ac.createDynamicsCompressor();
      comp.connect(ac.destination);
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.6;
      master.connect(comp);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  };
  addEventListener('pointerdown', start);
  addEventListener('keydown', start);
}

export const isMuted = () => muted;
/** A zenének: a hangkimenet, ha már elindult (első kattintás vagy gombnyomás után). */
export const audioOut = () => (ac ? { ac, master, noiseBuf } : null);
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('kari.muted', muted ? '1' : '0');
  if (ac) master.gain.value = muted ? 0 : 0.6;
  return muted;
}

function out(pan: number, vol: number, t: number, dur: number, attack = 0.005) {
  const g = ac!.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const p = ac!.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  g.connect(p).connect(master);
  return g;
}

interface ToneOpts { type?: OscillatorType; f0: number; f1?: number; dur: number; vol?: number; pan?: number; delay?: number }
function tone({ type = 'square', f0, f1 = f0, dur, vol = 0.2, pan = 0, delay = 0 }: ToneOpts) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.connect(out(pan, vol, t, dur));
  o.start(t); o.stop(t + dur + 0.02);
}

interface NoiseOpts { dur: number; vol?: number; f0: number; f1?: number; filter?: BiquadFilterType; q?: number; pan?: number; delay?: number; attack?: number }
function noise({ dur, vol = 0.3, f0, f1 = f0, filter = 'lowpass', q = 1, pan = 0, delay = 0, attack }: NoiseOpts) {
  if (!ac || muted) return;
  const t = ac.currentTime + delay;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = filter; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  src.connect(f).connect(out(pan, vol, t, dur, attack));
  src.start(t, Math.random()); src.stop(t + dur + 0.02);
}

export const sfx = {
  jump: (pan: number) => tone({ type: 'square', f0: 300, f1: 560, dur: 0.09, vol: 0.06, pan }),
  spring: (pan: number) => tone({ type: 'sine', f0: 180, f1: 900, dur: 0.28, vol: 0.12, pan }),
  wallJump: (pan: number) => tone({ type: 'square', f0: 420, f1: 760, dur: 0.09, vol: 0.06, pan }),
  land: (pan: number) => noise({ dur: 0.08, vol: 0.12, f0: 600, f1: 200, pan }),
  push: (pan: number) => noise({ dur: 0.16, vol: 0.25, f0: 1800, f1: 500, filter: 'bandpass', q: 2, pan, attack: 0.03 }),
  pistol: (pan: number) => { noise({ dur: 0.09, vol: 0.35, f0: 4000, f1: 800, pan }); tone({ type: 'square', f0: 900, f1: 200, dur: 0.06, vol: 0.08, pan }); },
  shotgun: (pan: number) => { noise({ dur: 0.35, vol: 0.6, f0: 3000, f1: 150, pan }); tone({ type: 'sine', f0: 120, f1: 40, dur: 0.25, vol: 0.4, pan }); },
  throw: (pan: number) => noise({ dur: 0.18, vol: 0.18, f0: 900, f1: 2500, filter: 'bandpass', q: 3, pan, attack: 0.05 }),
  bounce: (pan: number) => tone({ type: 'triangle', f0: 700, f1: 500, dur: 0.05, vol: 0.12, pan }),
  explosion: (pan: number) => { noise({ dur: 0.9, vol: 0.9, f0: 2000, f1: 60, pan }); tone({ type: 'sine', f0: 90, f1: 30, dur: 0.7, vol: 0.6, pan }); },
  sword: (pan: number) => noise({ dur: 0.15, vol: 0.25, f0: 2500, f1: 6000, filter: 'highpass', pan, attack: 0.04 }),
  swordHit: (pan: number) => { tone({ type: 'triangle', f0: 1400, f1: 1300, dur: 0.3, vol: 0.15, pan }); tone({ type: 'triangle', f0: 2100, f1: 2000, dur: 0.25, vol: 0.08, pan }); },
  snowHit: (pan: number) => noise({ dur: 0.15, vol: 0.3, f0: 1500, f1: 400, pan }),
  hit: (pan: number) => tone({ type: 'square', f0: 220, f1: 110, dur: 0.08, vol: 0.12, pan }),
  wallHit: (pan: number) => noise({ dur: 0.04, vol: 0.12, f0: 5000, filter: 'highpass', pan }),
  death: (pan: number) => {
    noise({ dur: 0.4, vol: 0.4, f0: 1200, f1: 100, pan });
    tone({ type: 'sawtooth', f0: 400, f1: 60, dur: 0.4, vol: 0.12, pan });
    for (let i = 0; i < 4; i++) tone({ type: 'triangle', f0: 600 + Math.random() * 600, dur: 0.04, vol: 0.06, pan, delay: 0.1 + i * 0.07 });
  },
  pickup: (pan: number) => [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.08, vol: 0.08, pan, delay: i * 0.06 })),
  respawn: (pan: number) => tone({ type: 'sine', f0: 300, f1: 900, dur: 0.25, vol: 0.12, pan }),
  join: (i: number) => tone({ type: 'square', f0: [440, 554, 659, 880][i % 4], dur: 0.12, vol: 0.1 }),
  beep: (high = false) => tone({ type: 'square', f0: high ? 880 : 440, dur: high ? 0.35 : 0.15, vol: 0.12 }),
  tick: () => tone({ type: 'square', f0: 1200, dur: 0.04, vol: 0.06 }),
  // Lobbi és menü
  leave: () => [659, 440].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.1, vol: 0.08, delay: i * 0.08 })),
  toggle: (on: boolean) => tone({ type: 'triangle', f0: on ? 660 : 440, f1: on ? 990 : 330, dur: 0.1, vol: 0.12 }),
  blip: () => tone({ type: 'square', f0: 700, dur: 0.04, vol: 0.06 }),
  pause: (on: boolean) => [0, 1].forEach((i) => tone({ type: 'triangle', f0: (on ? [880, 440] : [440, 880])[i], dur: 0.09, vol: 0.12, delay: i * 0.08 })),
  // Játékmódok
  score: (pan: number) => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: i === 4 ? 0.5 : 0.1, vol: 0.14, pan, delay: i * 0.07 }));
    noise({ dur: 1.1, vol: 0.12, f0: 900, f1: 1500, filter: 'bandpass', q: 0.7, pan, attack: 0.25, delay: 0.1 });   // ujjongás-szerű zúgás
  },
  capture: (pan: number) => [392, 523, 659].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.08, vol: 0.07, pan, delay: i * 0.06 })),
  hillMove: (pan: number) => { noise({ dur: 0.5, vol: 0.2, f0: 400, f1: 3000, filter: 'bandpass', q: 2, pan, attack: 0.2 }); tone({ type: 'sine', f0: 300, f1: 900, dur: 0.5, vol: 0.1, pan }); },
  siren: () => [0, 1, 2].forEach((i) => tone({ type: 'sawtooth', f0: 420, f1: 840, dur: 0.35, vol: 0.06, delay: i * 0.4 })),
  sizzle: (pan: number) => { noise({ dur: 0.8, vol: 0.3, f0: 6000, f1: 2000, filter: 'highpass', pan, attack: 0.02 }); tone({ type: 'sine', f0: 200, f1: 60, dur: 0.5, vol: 0.2, pan }); },
  crateLand: (pan: number) => { noise({ dur: 0.18, vol: 0.35, f0: 500, f1: 80, pan }); tone({ type: 'triangle', f0: 180, f1: 120, dur: 0.08, vol: 0.15, pan }); },
  streak: (n: number, pan: number) => Array.from({ length: n }, (_, i) => tone({ type: 'square', f0: 660 * 2 ** (i / 4), dur: 0.07, vol: 0.08, pan, delay: i * 0.06 })),
  /** Kiesett (elfogyott az élete): szomorú trombita. */
  out: (pan: number) => [392, 370, 349, 330].forEach((f, i) => tone({ type: 'sawtooth', f0: f, f1: i === 3 ? 280 : f, dur: i === 3 ? 0.6 : 0.22, vol: 0.07, pan, delay: i * 0.25 })),
  fanfare: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone({ type: 'square', f0: f, dur: i === 5 ? 0.5 : 0.12, vol: 0.1, delay: i * 0.12 })),
};

/** Repülőgép-motor: folyamatos zúgás, a gép helyével együtt vándorol. */
export function engine() {
  if (!ac || muted) return null;
  const o = ac.createOscillator(), lfo = ac.createOscillator(), lfoGain = ac.createGain();
  const f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
  o.type = 'sawtooth'; o.frequency.value = 70;
  lfo.frequency.value = 18; lfoGain.gain.value = 6;
  lfo.connect(lfoGain).connect(o.frequency);
  f.type = 'lowpass'; f.frequency.value = 500;
  g.gain.value = 0;
  o.connect(f).connect(g).connect(p).connect(master);
  o.start(); lfo.start();
  return {
    update(pan: number, vol: number) {
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.gain.setTargetAtTime(vol * 0.12, ac!.currentTime, 0.05);
    },
    stop() { g.gain.setTargetAtTime(0, ac!.currentTime, 0.1); o.stop(ac!.currentTime + 0.5); lfo.stop(ac!.currentTime + 0.5); },
  };
}

/**
 * Magyar bemondó a böngésző beépített felolvasójával. Csak akkor szól, ha van magyar hang
 * (Windowson pl. „Microsoft Szabolcs”, ha a magyar nyelvi csomag fent van); különben csendben marad.
 */
let huVoice: SpeechSynthesisVoice | null = null;
let speechOn = localStorage.getItem('kari.voice') !== '0';
if ('speechSynthesis' in window) {
  const pick = () => { huVoice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('hu')) ?? null; };
  pick();
  speechSynthesis.addEventListener?.('voiceschanged', pick);
}
export const hasVoice = () => !!huVoice;
export const isVoiceOn = () => speechOn;
export function toggleVoice() { speechOn = !speechOn; localStorage.setItem('kari.voice', speechOn ? '1' : '0'); if (!speechOn) speechSynthesis.cancel(); return speechOn; }
export function say(text: string, interrupt = false) {
  if (!huVoice || muted || !speechOn || !ac) return;
  try {   // a felolvasó hibája soha nem állíthatja meg a játékot
    if (interrupt) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = huVoice.lang; u.rate = 1.1; u.pitch = 1.1;
    u.voice = huVoice;
    speechSynthesis.speak(u);
  } catch { /* nincs hang */ }
}
