import { isMuted, muffledUntil } from './sfx';

/**
 * Háttérzene (felvett, szabadon használható számok, lásd README).
 * Lobbiban nyugodt, meccs közben pörgős (két szám felváltva), szünetben halk.
 * A meccs feszültségével (intensity 0..1) fokozódik: gyorsul, hangosodik, erősödik a basszus, kitisztul a hang;
 * a végjátékban (FINALE_K fölött) átvált egy magasztos, basszusos számra.
 */
export type Mood = 'off' | 'lobby' | 'match' | 'pause' | 'replay';

const BASE = 0.45;
/** Ekkora feszültségtől szól a végjáték-zene (az utolsó perc, szoros állás, kevés élet). */
const FINALE_K = 0.75;
/** A végjáték-zenére váltás áttűnése (ms): a régi szám elhalkul és tompul, az új kitisztulva erősödik. */
const XFADE = 3000;
/** Hangerő-kiegyenlítés: a számok eltérő hangosságúak (mért LUFS alapján). */
const TRACKS = {
  lobby: { src: './music/lobby.ogg', gain: 0.91 }, match1: { src: './music/match1.ogg', gain: 0.72 },
  match2: { src: './music/match2.ogg', gain: 0.56 }, finale: { src: './music/finale.ogg', gain: 0.4 },
};
type Track = keyof typeof TRACKS;
const LS = 'kari.music';

let on = localStorage.getItem(LS) !== '0';
let mood: Mood = 'off';
let current: Track | null = null;
let nextMatch: Track = 'match1';
/** A meccs feszültsége: a kívánt és a simított érték. */
let wanted = 0, k = 0;
/** Mikor váltott a végjáték-zenére (az áttűnéshez). */
let finaleAt = -1e9;
const els = new Map<Track, HTMLAudioElement>();

// Hangszín (basszus, tompítás) Web Audióval; csak felhasználói művelet után indulhat, addig a zene simán szól
let ac: AudioContext | null = null;
const fx = new Map<Track, { shelf: BiquadFilterNode; lp: BiquadFilterNode }>();
function wire(t: Track, a: HTMLAudioElement) {
  if (!ac || fx.has(t)) return;
  const src = ac.createMediaElementSource(a), shelf = ac.createBiquadFilter(), lp = ac.createBiquadFilter();
  shelf.type = 'lowshelf'; shelf.frequency.value = 110;
  lp.type = 'lowpass'; lp.frequency.value = 20000;
  src.connect(shelf).connect(lp).connect(ac.destination);
  fx.set(t, { shelf, lp });
}
const startAudio = () => {
  if (!ac) {
    try { ac = new AudioContext(); } catch { return; }
    for (const [t, a] of els) wire(t, a);
  }
  if (ac.state === 'suspended') ac.resume();
};
addEventListener('pointerdown', startAudio);
addEventListener('keydown', startAudio);

function el(t: Track) {
  let a = els.get(t);
  if (!a) {
    a = new Audio(TRACKS[t].src);
    a.preload = 'auto';
    a.loop = t === 'lobby' || t === 'finale';
    a.volume = 0;
    // A meccszenék felváltva szólnak
    a.addEventListener('ended', () => { if (current === t) switchTo(t === 'match1' ? 'match2' : 'match1'); });
    els.set(t, a);
    wire(t, a);
  }
  return a;
}

function switchTo(t: Track | null) {
  if (t === current) return;
  if (t === 'finale' && current) finaleAt = performance.now();
  current = t;
  if (t) {
    const a = el(t);
    a.currentTime = 0;
    a.volume = 0;
  }
}

export const isMusicOn = () => on;
export function toggleMusic() { on = !on; localStorage.setItem(LS, on ? '1' : '0'); return on; }

/** intensity: a meccs feszültsége (0..1), csak meccs közben számít. */
export function setMood(m: Mood, intensity = 0) {
  wanted = m === 'match' || m === 'pause' ? intensity : 0;
  if (m === 'match' && wanted >= FINALE_K) switchTo('finale');
  if (m === mood) return;
  const was = mood;
  mood = m;
  if (m === 'lobby') switchTo('lobby');
  else if (m === 'match' && was !== 'match' && was !== 'pause') {
    k = 0;
    switchTo(nextMatch);
    nextMatch = nextMatch === 'match1' ? 'match2' : 'match1';   // következő meccsen a másik szám kezd
  } else if (m === 'replay') switchTo('finale');
  else if (m === 'off') switchTo(null);
}

// Áttűnés és lejátszás-vezérlés (lassan közelít a célhangerőhöz és -hangszínhez)
setInterval(() => {
  k += (wanted - k) * 0.06;
  const now = performance.now(), u = Math.min(1, (now - finaleAt) / XFADE), xf = u < 1;
  for (const [t, a] of els) {
    const match = t === 'match1' || t === 'match2', fin = t === 'finale';
    const lift = match ? 0.85 + 0.35 * k : fin ? 1 + 0.25 * Math.max(0, (k - FINALE_K) / (1 - FINALE_K)) : 1;
    const target = t === current && on && !isMuted() ? Math.min(1, BASE * TRACKS[t].gain * lift * (mood === 'pause' ? 0.3 : mood === 'replay' ? 0.6 : 1)) : 0;
    a.volume = Math.max(0, Math.min(1, a.volume + Math.sign(target - a.volume) * Math.min(Math.abs(target - a.volume), xf ? 0.005 : 0.03)));
    // Gyorsulás (a hangmagasság nem változik, csak a tempó)
    a.playbackRate = match ? 1 + 0.1 * k : fin ? 1 + 0.06 * Math.max(0, (k - FINALE_K) / (1 - FINALE_K)) : 1;
    const f = fx.get(t);
    if (f) {
      f.shelf.gain.value = match ? 1 + 6 * k : fin ? 6 + 3 * k : 0;           // basszus (dB)
      f.lp.frequency.value = now < muffledUntil ? 600                                // lassított felvétel
        : xf && fin ? 600 * (20000 / 600) ** u                                  // áttűnés: az új szám kitisztul,
        : xf && match ? (7000 + 13000 * k) * (500 / 20000) ** u                 // a régi elmerül
        : match ? 7000 + 13000 * k : 20000;                                    // nyugodtabb részeken kicsit tompább
    }
    if (target > 0 && a.paused) a.play().catch(() => { /* még nem volt kattintás/billentyű */ });
    if (target === 0 && a.volume === 0 && !a.paused) a.pause();
  }
  if (current) el(current);
}, 50);
