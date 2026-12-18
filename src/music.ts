import { isMuted } from './sfx';

/**
 * Háttérzene (felvett, szabadon használható számok, lásd README).
 * Lobbiban nyugodt, meccs közben pörgős (két szám felváltva), az utolsó percben gyorsabb, szünetben halk.
 */
export type Mood = 'off' | 'lobby' | 'match' | 'finale' | 'pause';

const BASE = 0.45;
/** Hangerő-kiegyenlítés: a számok eltérő hangosságúak (mért LUFS alapján). */
const TRACKS = { lobby: { src: './music/lobby.ogg', gain: 0.91 }, match1: { src: './music/match1.ogg', gain: 0.72 }, match2: { src: './music/match2.ogg', gain: 0.56 } };
type Track = keyof typeof TRACKS;
const LS = 'kari.music';

let on = localStorage.getItem(LS) !== '0';
let mood: Mood = 'off';
let current: Track | null = null;
let nextMatch: Track = 'match1';
const els = new Map<Track, HTMLAudioElement>();

function el(t: Track) {
  let a = els.get(t);
  if (!a) {
    a = new Audio(TRACKS[t].src);
    a.preload = 'auto';
    a.loop = t === 'lobby';
    a.volume = 0;
    // A meccszenék felváltva szólnak
    a.addEventListener('ended', () => { if (current === t) switchTo(t === 'match1' ? 'match2' : 'match1'); });
    els.set(t, a);
  }
  return a;
}

function switchTo(t: Track | null) {
  if (t === current) return;
  current = t;
  if (t) {
    const a = el(t);
    a.currentTime = 0;
    a.volume = 0;
  }
}

export const isMusicOn = () => on;
export function toggleMusic() { on = !on; localStorage.setItem(LS, on ? '1' : '0'); return on; }

export function setMood(m: Mood) {
  if (m === mood) return;
  const was = mood;
  mood = m;
  if (m === 'lobby') switchTo('lobby');
  else if ((m === 'match' || m === 'finale') && was !== 'match' && was !== 'finale' && was !== 'pause') {
    switchTo(nextMatch);
    nextMatch = nextMatch === 'match1' ? 'match2' : 'match1';   // következő meccsen a másik szám kezd
  } else if (m === 'off') switchTo(null);
}

// Áttűnés és lejátszás-vezérlés (lassan közelít a célhangerőhöz)
setInterval(() => {
  for (const [t, a] of els) {
    const target = t === current && on && !isMuted() ? BASE * TRACKS[t].gain * (mood === 'pause' ? 0.3 : 1) : 0;
    a.volume = Math.max(0, Math.min(1, a.volume + Math.sign(target - a.volume) * Math.min(Math.abs(target - a.volume), 0.03)));
    a.playbackRate = mood === 'finale' && t === current ? 1.1 : 1;   // hangmagasság nem változik, csak a tempó
    if (target > 0 && a.paused) a.play().catch(() => { /* még nem volt kattintás/billentyű */ });
    if (target === 0 && a.volume === 0 && !a.paused) a.pause();
  }
  if (current) el(current);
}, 50);
