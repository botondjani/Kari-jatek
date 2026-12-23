import { isMuted, muffledUntil } from './sfx';

/**
 * Háttérzene (felvett, szabadon használható számok, lásd README).
 * Lobbiban nyugodt, meccs közben pörgős (két szám felváltva), szünetben halk.
 * A meccs feszültségével (intensity 0..1) fokozódik: gyorsul, hangosodik, erősödik a basszus, kitisztul a hang;
 * a végjátékban (FINALE_K fölött) átvált egy fenyegető, basszusos számra. Ezt felvezetés készíti elő: a meccszene elmerül,
 * közben egyre erősödő morajlás jön, és a csúcsán, nagy dobbanásra indul az új szám.
 * A kupaátadáson a dobogók megjelenésétől induló szól (dobpergéskor halkan), a győztes landolásától a győzelmi zene.
 */
/** hush: hirtelen elhallgat (Székfoglaló), utána ugyanott folytatódik. */
export type Mood = 'off' | 'lobby' | 'match' | 'hush' | 'pause' | 'replay' | 'ceremony' | 'victory';

const BASE = 0.45;
/** Ekkora feszültségtől szól a végjáték-zene (nagyjából az utolsó másfél perc, emelkedő láva, szoros állás, kevés élet). */
const FINALE_K = 0.6;
/** A végjáték-zene felvezetésének hossza (ms), és utána mennyi idő alatt cseng le a régi szám. */
const BUILD = 5000, XFADE = 1200;
/** Hangerő-kiegyenlítés: a számok eltérő hangosságúak (mért LUFS alapján). */
const TRACKS = {
  lobby: { src: './music/lobby.ogg', gain: 0.91 }, match1: { src: './music/match1.ogg', gain: 0.72 },
  match2: { src: './music/match2.ogg', gain: 0.56 }, finale: { src: './music/finale.ogg', gain: 0.4 },
  ceremony: { src: './music/ceremony.ogg', gain: 1.5 }, victory: { src: './music/victory.ogg', gain: 0.8 },
};
type Track = keyof typeof TRACKS;
const LS = 'kari.music';

let on = localStorage.getItem(LS) !== '0';
let mood: Mood = 'off';
let current: Track | null = null;
let nextMatch: Track = 'match1';
/** A meccs feszültsége: a kívánt és a simított érték. */
let wanted = 0, k = 0;
/** Mikor kezdődött a végjáték-zene felvezetése (null: nincs folyamatban), és mikor váltott át rá. */
let buildAt: number | null = null, finaleAt = -1e9;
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
/** A felvezetés hangja: felfelé söprő zúgás és mély morajlás, a csúcsán dobbanás. */
let riser: { stop(): void } | null = null;
function rise() {
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime, end = t + BUILD / 1000, vol = ac.createGain(), stops: AudioScheduledSourceNode[] = [];
  vol.connect(ac.destination);
  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = ac.createBufferSource(), band = ac.createBiquadFilter(), ng = ac.createGain();
  n.buffer = noise; n.loop = true; band.type = 'bandpass'; band.Q.value = 1.4;
  band.frequency.setValueAtTime(180, t); band.frequency.exponentialRampToValueAtTime(3500, end);
  ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.14, end); ng.gain.setTargetAtTime(0, end, 0.08);
  n.connect(band).connect(ng).connect(vol); n.start(t); n.stop(end + 0.6); stops.push(n);
  for (const f of [55, 55.7]) {
    const o = ac.createOscillator(), low = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, end);
    low.type = 'lowpass'; low.frequency.setValueAtTime(90, t); low.frequency.exponentialRampToValueAtTime(500, end);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, end); g.gain.setTargetAtTime(0, end, 0.05);
    o.connect(low).connect(g).connect(vol); o.start(t); o.stop(end + 0.4); stops.push(o);
  }
  const b = ac.createOscillator(), bg = ac.createGain();
  b.frequency.setValueAtTime(110, end); b.frequency.exponentialRampToValueAtTime(34, end + 0.5);
  bg.gain.setValueAtTime(0, t); bg.gain.setValueAtTime(0.5, end); bg.gain.exponentialRampToValueAtTime(0.001, end + 1.4);
  b.connect(bg).connect(vol); b.start(end); b.stop(end + 1.5); stops.push(b);
  const now = ac;
  riser = { stop() { vol.gain.setTargetAtTime(0, now.currentTime, 0.1); for (const s of stops) s.stop(now.currentTime + 0.5); } };
}
/** A felvezetés elmarad (vége a meccsnek, szünet): a hangja is elhallgat. */
function cancelBuild() { buildAt = null; riser?.stop(); riser = null; }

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
    a.loop = t !== 'match1' && t !== 'match2';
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
  if (buildAt !== null && (m !== 'match' || !on || isMuted())) cancelBuild();
  if (m === 'match' && mood === 'match' && wanted >= FINALE_K && current !== 'finale' && buildAt === null) {
    buildAt = performance.now();
    if (on && !isMuted()) rise();
  }
  if (m === mood) return;
  const was = mood;
  mood = m;
  if (m === 'lobby') switchTo('lobby');
  else if (m === 'match' && was !== 'match' && was !== 'pause' && was !== 'hush') {
    k = 0;
    switchTo(nextMatch);
    nextMatch = nextMatch === 'match1' ? 'match2' : 'match1';   // következő meccsen a másik szám kezd
  } else if (m === 'replay') switchTo('finale');
  else if (m === 'ceremony' || m === 'victory') switchTo(m);
  else if (m === 'off') switchTo(null);
}

// Áttűnés és lejátszás-vezérlés (lassan közelít a célhangerőhöz és -hangszínhez)
setInterval(() => {
  k += (wanted - k) * 0.06;
  const now = performance.now();
  if (buildAt !== null && now - buildAt >= BUILD) { buildAt = null; riser = null; finaleAt = now; switchTo('finale'); }
  // Felvezetés közben 0..1; a váltás után rövid ideig még a régi szám lecsengése
  const u = buildAt === null ? 0 : (now - buildAt) / BUILD, xf = now - finaleAt < XFADE;
  for (const [t, a] of els) {
    const match = t === 'match1' || t === 'match2', fin = t === 'finale';
    const lift = match ? 0.85 + 0.35 * k : fin ? 1 + 0.25 * Math.max(0, (k - FINALE_K) / (1 - FINALE_K)) : 1;
    const target = t === current && on && !isMuted() && mood !== 'hush' ? Math.min(1, BASE * TRACKS[t].gain * lift * (1 - 0.6 * u * u) * (mood === 'pause' ? 0.3 : mood === 'replay' ? 0.6 : 1)) : 0;
    a.volume = Math.max(0, Math.min(1, a.volume + Math.sign(target - a.volume) * Math.min(Math.abs(target - a.volume), xf && fin ? 0.09 : xf ? 0.012 : mood === 'hush' ? 0.15 : 0.03)));
    // Gyorsulás (a hangmagasság nem változik, csak a tempó)
    a.playbackRate = match ? 1 + 0.1 * k : fin ? 1 + 0.06 * Math.max(0, (k - FINALE_K) / (1 - FINALE_K)) : 1;
    const f = fx.get(t);
    if (f) {
      f.shelf.gain.value = match ? 1 + 6 * k : fin ? 6 + 3 * k : 0;           // basszus (dB)
      f.lp.frequency.value = now < muffledUntil ? 600                                // lassított felvétel
        : match && t !== current ? 350                                         // a leváltott meccszene tompán cseng le
        : match && u > 0 ? (7000 + 13000 * k) * (350 / 20000) ** u              // felvezetés: egyre mélyebbre merül
        : match ? 7000 + 13000 * k : 20000;                                    // nyugodtabb részeken kicsit tompább
    }
    if (target > 0 && a.paused) a.play().catch(() => { /* még nem volt kattintás/billentyű */ });
    if (target === 0 && a.volume === 0 && !a.paused) a.pause();
  }
  if (current) el(current);
}, 50);
