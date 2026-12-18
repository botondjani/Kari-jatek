import { audioOut, isMuted } from './sfx';

/**
 * Háttérzene, programból: egy saját, négyütemes dallam (Am–F–C–G) chiptune-hangszerekkel.
 * Lobbiban nyugodt arpeggio, meccs közben dob és dallam, a hajrában gyorsabb.
 */
export type Mood = 'off' | 'lobby' | 'match' | 'finale' | 'pause';

const ROOTS = [45, 41, 48, 43];                                    // A, F, C, G (basszus)
const CHORDS = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];
const _ = 0;
const LEAD = [
  76, _, 81, _, 79, 76, _, 74, 76, _, _, _, 72, _, 74, _,
  72, _, 69, _, 72, 74, _, 72, 69, _, _, _, _, _, 67, _,
  67, _, 72, _, 76, _, 74, 72, 74, _, 76, _, 79, _, _, _,
  79, _, 76, 74, _, _, 72, _, 71, _, 67, _, 69, _, _, _,
];
const BPM: Record<Mood, number> = { off: 0, lobby: 96, match: 138, finale: 158, pause: 96 };
const LS = 'kari.music';

let on = localStorage.getItem(LS) !== '0';
let mood: Mood = 'off';
let step = 0, next = 0, bus: GainNode | null = null;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export const isMusicOn = () => on;
export function toggleMusic() { on = !on; localStorage.setItem(LS, on ? '1' : '0'); return on; }

/** Hangulatváltás; új zene (lobbi ↔ meccs) az elejéről indul. */
export function setMood(m: Mood) {
  if (m === mood) return;
  const restart = (m === 'match' && mood !== 'finale' && mood !== 'pause') || (m === 'lobby' && mood !== 'pause');
  if (restart) { step = 0; next = 0; }
  mood = m;
  if (bus) bus.gain.setTargetAtTime(m === 'pause' ? 0.08 : 0.32, bus.context.currentTime, 0.15);
}

function note(type: OscillatorType, f: number, t: number, dur: number, vol: number, f1 = f) {
  const { ac } = audioOut()!;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus!);
  o.start(t); o.stop(t + dur + 0.02);
}

function hiss(t: number, dur: number, vol: number, freq: number, type: BiquadFilterType) {
  const { ac, noiseBuf } = audioOut()!;
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus!);
  src.start(t, Math.random()); src.stop(t + dur + 0.02);
}

function play(i: number, t: number, len: number) {
  const s = i % 64, bar = Math.floor(s / 16), b = s % 16, cycle = Math.floor(i / 64);
  const root = ROOTS[bar], chord = CHORDS[bar];
  if (mood === 'lobby' || mood === 'pause') {
    if (b % 8 === 0) note('triangle', hz(root), t, len * 7, 0.22);
    if (b % 2 === 0) note('square', hz(chord[[0, 1, 2, 1, 0, 2, 1, 2][(b / 2) % 8]] + 12), t, len * 1.6, 0.035);
    if (b % 4 === 2) hiss(t, 0.03, 0.03, 8000, 'highpass');
    return;
  }
  const fin = mood === 'finale';
  // Dob: lábdob negyedekre, pergő a 2. és 4. ütésre, cin nyolcadokra (hajrában tizenhatodokra)
  if (b % 4 === 0) note('sine', 150, t, 0.14, 0.5, 45);
  if (b % 8 === 4) { hiss(t, 0.13, 0.22, 1800, 'bandpass'); note('triangle', 220, t, 0.06, 0.1, 120); }
  if (fin || b % 2 === 0) hiss(t, 0.03, b % 4 === 2 ? 0.07 : 0.04, 7000, 'highpass');
  // Basszus nyolcadok: alaphang és oktáv
  if (b % 2 === 0) note('triangle', hz(root + (b % 4 === 2 ? 12 : 0)), t, len * 1.7, 0.3);
  // Dallam minden második körben (a hajrában mindig), közben arpeggio
  if (fin || cycle % 2 === 1) {
    const m = LEAD[s];
    if (m) {
      let n = 1; while (n < 4 && !LEAD[(s + n) % 64]) n++;
      note('square', hz(m), t, len * n * 0.9, 0.05);
    }
  } else if (b % 2 === 1) note('square', hz(chord[(b >> 1) % 3] + 12), t, len * 0.9, 0.03);
}

// Ütemező: mindig ~0,12 s-mal előre ütemez, így a képkockák akadása nem hallatszik
setInterval(() => {
  const a = audioOut();
  if (!a || mood === 'off' || !on || isMuted()) { next = 0; return; }
  if (!bus) {
    bus = a.ac.createGain();
    bus.gain.value = mood === 'pause' ? 0.08 : 0.32;
    bus.connect(a.master);
  }
  const now = a.ac.currentTime;
  if (next < now - 0.2) next = now + 0.05;   // indulás vagy háttérbe tett lap után
  while (next < now + 0.12) {
    const len = 60 / BPM[mood] / 4;
    play(step++, next, len);
    next += len;
  }
}, 25);
