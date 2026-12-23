/**
 * Hanghatások: felvett hangfájlok (public/sfx, szabadon használható csomagokból, lásd README).
 * Minden hangnak több változata van; véletlenül választva, kicsit eltérő hangmagassággal szólnak,
 * így az ismétlés nem gépies. A pan (-1..1) a hang helye a képen: bal szélen bal hangszóró.
 */
const COUNTS = {
  pistol: 4, shotgun: 1, explosion: 2, jump: 4, land: 4, spring: 4, push: 2, throw: 4, bounce: 3, sword: 5, swordHit: 4,
  snowHit: 4, hit: 4, wallHit: 2, death: 4, pickup: 1, crateLand: 3, respawn: 2, join: 4, leave: 2, blip: 3, pauseOn: 1,
  pauseOff: 1, count: 1, go: 1, tick: 1, siren: 1, fanfare: 1, score: 1, capture: 2, hillMove: 1, sizzle: 1, out: 2, streak: 1, plane: 1, heli: 1, star: 3, starGold: 1,
  freeze: 3, iceBreak: 3, iceTap: 3, paper: 4, plop: 2, creak: 2, flush: 1, sleigh: 1, scratch: 1, cushion: 3,
};
export type Name = keyof typeof COUNTS;

let ac: AudioContext | null = null;
let master: GainNode;
let muffler: BiquadFilterNode;
/** Eddig (performance.now) tompított a hang (lassított felvétel); a zene is ezt nézi. */
export let muffledUntil = 0;
let muted = localStorage.getItem('kari.muted') === '1';
const buffers: Partial<Record<Name, AudioBuffer[]>> = {};
const last: Partial<Record<Name, number>> = {};

async function loadAll(ctx: AudioContext) {
  await Promise.all((Object.keys(COUNTS) as Name[]).map(async (n) => {
    const list: AudioBuffer[] = [];
    for (let i = 1; i <= COUNTS[n]; i++) {
      try { list.push(await ctx.decodeAudioData(await (await fetch(`./sfx/${n}-${i}.ogg`)).arrayBuffer())); } catch { /* hiányzó hang: csend */ }
    }
    buffers[n] = list;
  }));
}

/** A böngésző csak felhasználói művelet (kattintás, billentyű) után enged hangot. */
export function initAudio() {
  const start = () => {
    if (!ac) {
      ac = new AudioContext();
      const comp = ac.createDynamicsCompressor();
      comp.connect(ac.destination);
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.8;
      muffler = ac.createBiquadFilter();
      muffler.type = 'lowpass'; muffler.frequency.value = 20000;
      master.connect(muffler).connect(comp);
      loadAll(ac);
    }
    if (ac.state === 'suspended') ac.resume();
  };
  addEventListener('pointerdown', start);
  addEventListener('keydown', start);
}

export const isMuted = () => muted;

/** Tompítás (mintha víz alatt szólna) ennyi másodpercig, utána magától visszaáll. */
export function muffle(sec: number) {
  muffledUntil = performance.now() + sec * 1000;
  if (!ac) return;
  const f = muffler.frequency, now = ac.currentTime;
  f.cancelScheduledValues(now);
  f.setTargetAtTime(700, now, 0.04);
  f.setTargetAtTime(20000, now + sec, 0.25);
}
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('kari.muted', muted ? '1' : '0');
  if (ac) master.gain.value = muted ? 0 : 0.8;
  return muted;
}

export interface PlayOpts { pan?: number; vol?: number; rate?: number; jitter?: number; delay?: number }
/** A meccs hangjait a visszajátszás is megjegyzi (ha figyel). */
let listener: ((name: Name, o: PlayOpts) => void) | null = null;
export const listenSfx = (f: typeof listener) => { listener = f; };

/** Egy változat lejátszása (nem ugyanaz, mint legutóbb). */
let quiet = false;
/** Amit közben a játék lejátszana, az néma marad (a gyakorlás kis bemutatója). */
export function silently(fn: () => void) { quiet = true; try { fn(); } finally { quiet = false; } }

export function play(name: Name, o: PlayOpts = {}) {
  if (quiet) return;
  const { pan = 0, vol = 1, rate = 1, jitter = 0.06, delay = 0 } = o;
  listener?.(name, o);
  const list = buffers[name];
  if (!ac || muted || !list?.length) return;
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === last[name]) i = (i + 1) % list.length;
  last[name] = i;
  const src = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner();
  src.buffer = list[i];
  src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * jitter);
  g.gain.value = vol;
  p.pan.value = Math.max(-1, Math.min(1, pan * 0.8));
  src.connect(g).connect(p).connect(master);
  src.start(ac.currentTime + delay);
}

export const sfx = {
  jump: (pan: number) => play('jump', { pan, vol: 0.25, jitter: 0.12 }),
  wallJump: (pan: number) => { play('land', { pan, vol: 0.35 }); play('jump', { pan, vol: 0.3, rate: 1.15 }); },
  airJump: (pan: number) => { play('jump', { pan, vol: 0.3, rate: 1.3 }); play('throw', { pan, vol: 0.2, rate: 1.5 }); },
  land: (pan: number) => play('land', { pan, vol: 0.4, jitter: 0.1 }),
  spring: (pan: number) => play('spring', { pan, vol: 0.6 }),
  push: (pan: number) => { play('throw', { pan, vol: 0.35, rate: 0.8 }); play('push', { pan, vol: 0.45, delay: 0.04 }); },
  slide: (pan: number) => { play('throw', { pan, vol: 0.4, rate: 0.6 }); play('land', { pan, vol: 0.35, rate: 0.8 }); },
  trip: (pan: number) => { play('hit', { pan, vol: 0.45, rate: 0.85 }); play('land', { pan, vol: 0.6, rate: 0.7, delay: 0.12 }); },
  empty: (pan: number) => play('wallHit', { pan, vol: 0.3, rate: 1.4 }),
  /** Kalapács lecsapása; big: levegőből. */
  slam: (pan: number, big: boolean) => { play('explosion', { pan, vol: big ? 0.55 : 0.35, rate: 1.4 }); play('land', { pan, vol: 0.9, rate: 0.55 }); },
  /** Kard hárít (lövedék, másik kard). */
  clang: (pan: number) => { play('swordHit', { pan, vol: 0.5, rate: 1.5 }); play('wallHit', { pan, vol: 0.35, rate: 1.8 }); },
  /** Két fegyver összecsap: csengés, alatta mély puffanás. */
  clash: (pan: number) => { play('swordHit', { pan, vol: 0.6, rate: 1.35 }); play('wallHit', { pan, vol: 0.45, rate: 2.1, delay: 0.03 }); play('hit', { pan, vol: 0.4, rate: 0.7 }); },
  /** A sörétes pumpálása lövés után. */
  pump: (pan: number) => { play('wallHit', { pan, vol: 0.3, rate: 0.9, delay: 0.38 }); play('wallHit', { pan, vol: 0.35, rate: 1.25, delay: 0.54 }); },
  cut: (pan: number) => { play('sword', { pan, vol: 0.45, rate: 1.7 }); play('throw', { pan, vol: 0.35, rate: 1.5, delay: 0.05 }); },
  whoosh: (pan: number, vol = 0.3) => play('sword', { pan, vol, rate: 0.7, jitter: 0.1 }),
  /** Tánc kezdete: kis dallam. */
  taunt: (pan: number) => { play('streak', { pan, vol: 0.35, rate: 1.5, jitter: 0 }); play('blip', { pan, vol: 0.3, rate: 1.3, delay: 0.18 }); },
  catch: (pan: number) => play('pickup', { pan, vol: 0.3, rate: 1.5 }),
  pistol: (pan: number) => play('pistol', { pan, vol: 0.55 }),
  laser: (pan: number) => { play('pistol', { pan, vol: 0.4, rate: 2.2 }); play('spring', { pan, vol: 0.35, rate: 2.5 }); },
  shotgun: (pan: number) => play('shotgun', { pan, vol: 0.8, jitter: 0.08 }),
  throw: (pan: number) => play('throw', { pan, vol: 0.45 }),
  bounce: (pan: number) => play('bounce', { pan, vol: 0.3, jitter: 0.1 }),
  explosion: (pan: number) => play('explosion', { pan, vol: 1, jitter: 0.08 }),
  meteor: (pan: number) => play('explosion', { pan, vol: 0.4, rate: 1.25, jitter: 0.15 }),
  /** Közeledő óriásmeteor: mélyülő süvítés. */
  comet: (pan: number) => { play('siren', { pan, vol: 0.5, rate: 0.6 }); play('explosion', { pan, vol: 0.35, rate: 0.35 }); },
  thunder: (pan: number) => { play('explosion', { pan, vol: 0.9, rate: 0.6 }); play('shotgun', { pan, vol: 0.6, rate: 0.5 }); },
  sword: (pan: number) => play('sword', { pan, vol: 0.55 }),
  swordHit: (pan: number) => play('swordHit', { pan, vol: 0.6 }),
  snowHit: (pan: number) => play('snowHit', { pan, vol: 0.6, jitter: 0.1 }),
  hit: (pan: number) => play('hit', { pan, vol: 0.55 }),
  wallHit: (pan: number) => play('wallHit', { pan, vol: 0.18, jitter: 0.15 }),
  death: (pan: number) => { play('death', { pan, vol: 0.8 }); play('hit', { pan, vol: 0.5, rate: 0.8 }); },
  pickup: (pan: number) => play('pickup', { pan, vol: 0.6 }),
  respawn: (pan: number) => play('respawn', { pan, vol: 0.4 }),
  crateLand: (pan: number) => play('crateLand', { pan, vol: 0.5 }),
  // Lobbi és menü
  join: (i: number) => play('join', { vol: 0.5, rate: [1, 1.12, 1.26, 1.33][i % 4], jitter: 0 }),
  leave: () => play('leave', { vol: 0.5 }),
  blip: () => play('blip', { vol: 0.5 }),
  pause: (on: boolean) => play(on ? 'pauseOn' : 'pauseOff', { vol: 0.5, jitter: 0 }),
  // Visszaszámlálás, idő
  count: () => play('count', { vol: 0.6, jitter: 0 }),
  go: () => play('go', { vol: 0.7, jitter: 0 }),
  tick: () => play('tick', { vol: 0.5, jitter: 0 }),
  siren: () => play('siren', { vol: 0.7, jitter: 0 }),
  fanfare: () => play('fanfare', { vol: 0.7, jitter: 0 }),
  // Játékmódok
  score: (pan: number) => play('score', { pan, vol: 0.7, jitter: 0 }),
  /** Csillag felvétele: rövid csilingelés (az arany hosszabb, felfelé futó). */
  star: (pan: number, gold: boolean) => play(gold ? 'starGold' : 'star', { pan, vol: gold ? 0.6 : 0.5, jitter: 0 }),
  // Székfoglaló: elhallgat a zene (lemezjátszó); székek ugrálnak; leülés, pukipárna, vécé, trónus
  scratch: () => play('scratch', { vol: 0.9, jitter: 0 }),
  chairHop: (pan: number) => play('land', { pan, vol: 0.22, rate: 1.7, jitter: 0.2 }),
  sit: (pan: number) => { play('land', { pan, vol: 0.5, rate: 0.75 }); play('creak', { pan, vol: 0.35, delay: 0.06 }); },
  cushion: (pan: number) => play('cushion', { pan, vol: 0.7, jitter: 0.12 }),
  /** Lemaradt a székről: huppanás és durcás dobbantások. */
  miss: (pan: number) => { play('hit', { pan, vol: 0.4, rate: 0.7 }); for (let i = 0; i < 4; i++) play('land', { pan, vol: 0.35, rate: 0.7, delay: 0.25 + i * 0.165 }); },
  flush: (pan: number) => play('flush', { pan, vol: 0.45, jitter: 0.03 }),
  throne: (pan: number) => { play('starGold', { pan, vol: 0.5, jitter: 0 }); play('join', { pan, vol: 0.35, rate: 1.3, delay: 0.1 }); },
  // Ajándékgyűjtés: papírzörgés, huppanás; a puttonyba kerül (n: hány pont; dunk: felülről vágja bele); kotorászás; kirántja
  grab: (pan: number) => { play('paper', { pan, vol: 0.55 }); play('pickup', { pan, vol: 0.25, rate: 1.4 }); },
  giftLand: (pan: number, big: boolean) => { play('crateLand', { pan, vol: big ? 0.45 : 0.22, rate: big ? 0.9 : 1.5 }); play('paper', { pan, vol: 0.2, rate: 1.2 }); },
  sack: (pan: number, n: number, dunk: boolean) => {
    play('plop', { pan, vol: 0.7, rate: n > 1 ? 0.85 : 1 }); if (dunk) play('push', { pan, vol: 0.5, rate: 0.8 });
    for (let i = 0; i < n + 1; i++) play('star', { pan, vol: 0.38, rate: [1, 1.26, 1.5, 2][i], jitter: 0, delay: 0.1 + i * 0.09 });
  },
  rummage: (pan: number) => play('paper', { pan, vol: 0.5, rate: 0.85, jitter: 0.2 }),
  yank: (pan: number) => { play('plop', { pan, vol: 0.8, rate: 0.7 }); play('throw', { pan, vol: 0.4, rate: 1.2, delay: 0.03 }); },
  wriggle: (pan: number) => play('spring', { pan, vol: 0.28, rate: 1.7, jitter: 0.2 }),
  // Fagyos fogócska: ráfagy a jég; jeges csapás; kopogás a jégen; szétpattan, és felfelé futó csilingelés: kiszabadult!
  freeze: (pan: number) => play('freeze', { pan, vol: 0.85 }),
  frostBlast: (pan: number) => { play('throw', { pan, vol: 0.5, rate: 0.55 }); play('snowHit', { pan, vol: 0.35, rate: 0.7, delay: 0.05 }); },
  iceTap: (pan: number) => play('iceTap', { pan, vol: 0.4, jitter: 0.15 }),
  thaw: (pan: number, saved: boolean) => {
    play('iceBreak', { pan, vol: 0.6 });
    if (saved) [1, 1.26, 1.5, 2].forEach((rate, i) => play('star', { pan, vol: 0.42, rate, jitter: 0, delay: 0.14 + i * 0.075 }));
  },
  allFrozen: () => { play('freeze', { vol: 0.8, rate: 0.7 }); play('starGold', { vol: 0.5, rate: 0.75, jitter: 0, delay: 0.25 }); },
  capture: (pan: number) => play('capture', { pan, vol: 0.5 }),
  hillMove: (pan: number) => play('hillMove', { pan, vol: 0.5 }),
  sizzle: (pan: number) => play('sizzle', { pan, vol: 0.6, rate: 0.7 }),
  streak: (n: number, pan: number) => play('streak', { pan, vol: 0.5, rate: 1 + 0.12 * n, jitter: 0 }),
  /** Kiesett (elfogyott az élete). */
  out: (pan: number) => play('out', { pan, vol: 0.7 }),
  /** Gyakorlásban egy feladat kész. */
  done: (pan: number) => play('capture', { pan, vol: 0.6, rate: 1.2 }),
};

/** Repülő vagy helikopter: folyamatos motorhang, a gép helyével együtt vándorol. */
const ENGINE = { plane: { vol: 0.4, rate: 1 }, sleigh: { vol: 0.42, rate: 1 }, heli: { vol: 0.6, rate: 0.82 } };
export function engine(kind: keyof typeof ENGINE) {
  const buf = buffers[kind]?.[0], E = ENGINE[kind];
  if (!ac || muted || !buf) return null;
  const src = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner();
  src.buffer = buf; src.loop = true;
  g.gain.value = 0;
  src.connect(g).connect(p).connect(master);
  src.start();
  return {
    /** v: a gép vízszintes sebessége; közeledve kicsit magasabb, távolodva mélyebb a hangja (Doppler). */
    update(pan: number, vol: number, v: number) {
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.gain.setTargetAtTime(vol * E.vol, ac!.currentTime, 0.05);
      src.playbackRate.setTargetAtTime(E.rate * (1 - Math.max(-0.1, Math.min(0.1, pan * v * 0.02))), ac!.currentTime, 0.1);
    },
    stop() { g.gain.setTargetAtTime(0, ac!.currentTime, 0.1); src.stop(ac!.currentTime + 0.5); },
  };
}
