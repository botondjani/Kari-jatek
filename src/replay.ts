/**
 * Visszajátszás a meccs végén: a legjobb jelenetek (plays.ts) időrendben, a végén a döntő pillanat. Meccs közben az
 * utolsó pár másodperc rajzutasításait gyűjti körbe írva (recorder.ts), és a jó jelenetekét félreteszi. Lejátszáskor
 * saját kamerája van: követi a szereplőket, az ütésnél közelít, lelassít, egy pillanatra megáll. A végén mindent elenged.
 */
import type { Game } from './game';
import { BAR, type Moment, MULTI, type Play, STREAK } from './plays';
import { Frame, playFrame, Recorder } from './recorder';
import { listenSfx, type Name, play, type PlayOpts, sfx } from './sfx';

/** Legfeljebb ennyi jelenet (a döntővel együtt). */
export const MAX_CLIPS = 5;
/** Ennyi játékidőt őriz (mp); egy jelenet az első ütés előtt PRE-vel kezdődik, és az utolsó esemény után POST-ig tart. */
const KEEP = 16, PRE = 1.7, PRE_MULTI = 2.3, POST = 1, POST_FINAL = 1.3;
/** Gólnál, kosárnál tovább tart: látszik a háló és az ünneplés is. */
const POST_BALL = 1.6;
/** Ami egy jelenet után ennyi mp-en belül történik, még hozzá tartozik (ugyanattól a játékostól STREAK-en belül is); egy összefűzött
 *  jelenet ütései legfeljebb ennyi időt ölelnek fel. */
const JOIN = 1.5, SPAN = 8.5;
/** Ha a meccsen kevés igazán jó jelenet volt, ennyi legyen: a hiányzók a következő legjobbak, legalább ennyi ponttal. */
const FEW = 3, FAIR = 2;
/** Ugyanazzal a felirattal legfeljebb ennyi jelenet (a gólok, kosarak kivételével), és minden ismétlés ennyivel ér kevesebbet. */
const SAME = 3, AGAIN = 0.7;
/** A nem verekedős új játékokban minden jelenet másról szóljon, és lehetőleg más legyen a főszereplője: ennyivel ér kevesebbet, ha már volt ilyen. */
const TWICE = 1.5, WHO = 0.6;
/** Itt ennyi pont is elég, ha ilyen jelenet még nem volt. */
const NEW = 3.2;
/** Ennyivel ér többet a legjobb vicces jelenet (hogy ha akad, legyen benne egy). */
const FUNNY = 2.5;
/** A kamerarugó keménysége: ennyivel (2 / STIFF mp) előre is néz, így nem marad le a szereplőkről. */
const STIFF = 8;
/** Az ütésnél ennyi ideig (valódi mp) áll a kép; két jelenet közt ennyi ideig tart az átkötés. */
const FREEZE = 0.16, WIPE = 0.8;
/** Egy jelenet legfeljebb ennyi valódi mp (a harmadik ütéstől ütésenként MORE-ral több); a hosszabbak ütések közti része legfeljebb
 *  PACE-szeresére gyorsul. */
const LONGEST = 7.6, MORE = 1, PACE = 2;
/** A lövedék útja lassítva legalább ennyi valódi mp-ig látszik. */
const FLIGHT = 0.75;
/** Csak ezután lehet továbbnyomni (hogy a meccs végén nyomkodott gomb ne ugorja át). */
const SKIP_AFTER = 0.6;
const LS = 'kari.highlights';
/** Ezek a hangok nem a jelenethez tartoznak. */
const NO_SFX = new Set<Name>(['fanfare', 'siren', 'tick', 'count', 'go', 'blip', 'pauseOn', 'pauseOff', 'join', 'leave']);

let on = localStorage.getItem(LS) !== '0';
/** Legjobb jelenetek a meccs végén (kikapcsolva csak a döntő pillanat). */
export const isHighlights = () => on;
export function toggleHighlights() { on = !on; localStorage.setItem(LS, on ? '1' : '0'); return on; }

interface Sound { t: number; name: Name; o: PlayOpts }
export interface Clip { play: Play; from: number; to: number; frames: Frame[]; sounds: Sound[] }
interface Cam { x: number; y: number; z: number; roll: number }

const smooth = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export class Replay {
  private rec = new Recorder();
  private ring: Frame[] = [];
  private spare: Frame[] = [];
  private sounds: Sound[] = [];
  /** Folyamatban lévő jelenetek: ami egymás után, egybefüggően történik, egy csoportba kerül. */
  private pending: Play[][] = [];
  clips: Clip[] = [];
  private game: Game | null = null;

  /** Lejátszás: hányadik jelenet, hol tart (játékidő), mióta megy (valódi mp), mennyi van még a megállásból. */
  private at = -1;
  private t = 0;
  private real = 0;
  private hold = 0;
  /** Mióta volt az utolsó ütés (valódi mp; a villanáshoz). */
  private since = 9;
  private hits = 0;
  private wipe = 0;
  private cam: Cam = { x: 0, y: 0, z: 1, roll: 0 };
  /** A kamera sebessége (lágyan indul és áll meg), és az ütésnél a pillanatnyi ráközelítés (gyorsan lecseng). */
  private camV: Cam = { x: 0, y: 0, z: 0, roll: 0 };
  private punch = 0;
  /** Pillanatonként: mikor indult el a lövedék (null: nincs), és meddig követhető, aki csinálta / akivel történt (utána már újraéledt). */
  private flown: (number | null)[] = [];
  private until: [number, number][] = [];
  /** Ennyiszeres sebességgel megy az ütések közt. */
  private pace = 1;

  /** Itt nem a kiütések érdekesek, hanem a játék saját jelenetei (plays.ts, scene), és azok legyenek mind különbözők. */
  private get calm() { const g = this.game; return !!(g?.chairs || g?.gifts || g?.freeze || g?.stars || g?.potato || g?.paint); }
  get playing() { return this.at >= 0; }
  get clip(): Clip | null { return this.clips[this.at] ?? null; }

  /** Új meccs. */
  reset(game: Game) {
    this.stop();
    this.game = game;
    listenSfx((name, o) => { if (this.game && !this.playing && !NO_SFX.has(name)) this.sounds.push({ t: this.game.time, name, o }); });
  }

  /** Vége: minden felvételt elenged. */
  stop() {
    listenSfx(null);
    this.at = -1; this.game = null; this.wipe = 0;
    this.ring = []; this.spare = []; this.sounds = []; this.pending = []; this.clips = [];
  }

  /** A meccs egy képének kirajzolása, közben felvétele. */
  draw(ctx: CanvasRenderingContext2D, game: Game, showSolid: boolean) {
    const last = this.ring.at(-1);
    // Gyakorlásban nincs visszajátszás; álló időben (szünet, megakadás) ugyanaz a kép, nem kell még egyszer
    if (this.game !== game || game.kind === 'practice' || (last && game.time <= last.t)) { game.draw(ctx, showSolid); return; }
    const f = this.spare.pop() ?? new Frame();
    game.draw(ctx, showSolid, { r: this.rec, f });
    this.ring.push(f);
    while (this.ring[0].t < game.time - KEEP) { const old = this.ring.shift()!; if (!old.kept) this.spare.push(old); }
    while (this.sounds.length && this.sounds[0].t < game.time - KEEP) this.sounds.shift();
    this.collect(game);
  }

  /** Az új jelenetek figyelése és összefűzése; ami már lement (és elég jó), azt félreteszi. */
  private collect(game: Game, all = false) {
    for (const p of game.plays.splice(0)) {
      if (!p.final && (!on || p.score < 0.5)) continue;
      // A nem verekedős játékokban nincs sorozat: csak ami tényleg egybefolyik, az egy jelenet
      const calm = this.calm, first = p.moments[0].t, near = this.pending.find((q) => {
        const end = Math.max(...q.map((o) => o.end)), same = p.who && q.some((o) => o.who?.name === p.who!.name);
        return first - end < (calm ? 0.4 : same ? STREAK : JOIN) && p.end - Math.min(...q.map((o) => o.moments[0].t)) < (calm ? 4 : SPAN);
      });
      if (near) near.push(p); else this.pending.push([p]);
    }
    this.pending = this.pending.filter((q) => {
      if (game.time < Math.max(...q.map((p) => p.end)) + STREAK && !all) return true;
      this.keep(this.join(q), game.time);
      return false;
    });
  }

  /** Az egybefüggő események egy jelenetté: minden kiütés, gól egy-egy pillanat benne, a legjobb adja a feliratot. */
  private join(q: Play[]): Play {
    const worth = (p: Play) => (p.final ? 1e9 : p.score), best = q.reduce((a, b) => (worth(b) >= worth(a) ? b : a));
    const moments: Moment[] = [];
    for (const m of q.flatMap((p) => p.moments)) if (!moments.some((o) => o.on === m.on && Math.abs(o.end - m.end) < 0.02)
      // Ami a fő eseménnyel egyszerre, de a pálya másik felén történt, azt nem lehet megmutatni
      // (a nem verekedős játékokban csak az tartozik hozzá, ami ugyanott vagy ugyanazzal történt)
      && (best.moments.includes(m) || (!this.calm || best.moments.some((o) => (m.by && o.by === m.by) || Math.hypot(o.x - m.x, o.y - m.y) < 3))) && (best.moments.includes(m) || !best.moments.some((o) => Math.abs(o.t - m.t) < 0.3 && Math.hypot(o.x - m.x, o.y - m.y) > 6))) moments.push(m);
    moments.sort((a, b) => a.t - b.t);
    const out: Play = { ...best, moments, end: Math.max(...(this.calm ? moments : q).map((p) => p.end)), score: Math.max(...q.map((p) => p.score)) + Math.min(1.5, 0.3 * (moments.length - 1)), funny: best.funny, final: best.final };
    // Hosszabb sorozat: a kiütések közt végig kevesebb telt el, mint amennyi a sorozathoz kell
    const row = new Map<string, Play[]>();
    if (!this.calm) for (const p of q) if (p.who && p.victim) row.set(p.who.name, [...(row.get(p.who.name) ?? []), p]);
    for (const [, ps] of row) {
      const n = Math.min(ps.length, MULTI.length - 1), [v, label] = MULTI[n];
      if (n >= 3 && v + 2 > out.score) Object.assign(out, { score: v + 2, label: best.final ? best.label : label, who: best.final ? best.who : ps[0].who, victim: best.final ? best.victim : ps[ps.length - 1].victim, funny: false });
    }
    const victims = new Set(q.filter((p) => p.victim).map((p) => p.victim!.name));
    if (!this.calm && out.score < BAR && victims.size >= 3) { out.score += 2.4; out.label = 'Tömegverekedés'; }
    const top = best.moments[best.moments.length - 1];
    out.peak = best.label === out.label ? Math.max(0, moments.findIndex((m) => m.on === top.on && Math.abs(m.end - top.end) < 0.02)) : moments.length - 1;
    return out;
  }

  private keep(play: Play, now: number) {
    const calm = this.calm, fresh = !this.clips.some((c) => c.play.label === play.label);
    if (!play.final && play.score < (this.clips.length < FEW ? FAIR : calm && fresh ? NEW : BAR)) return;
    const ms = play.moments, last = ms[ms.length - 1], to = Math.min(now, play.end + (last.on === 'ball' ? POST_BALL : play.final ? POST_FINAL : POST));
    // Az előző jelenet végét nem mutatja még egyszer
    const before = Math.max(-Infinity, ...this.clips.filter((c) => c.from < ms[0].t).map((c) => c.to));
    const from = Math.max(Math.min(before, ms[0].t - 0.7), ms[0].t - (ms.length > 1 ? PRE_MULTI : PRE), now - KEEP + 0.1);
    const frames = this.ring.filter((f) => f.t >= from && f.t <= to);
    if (frames.length < 20) return;
    const clip: Clip = { play, from: frames[0].t, to: frames.at(-1)!.t, frames, sounds: this.sounds.filter((s) => s.t >= from && s.t <= to) };
    const all = [...this.clips, clip], fun = all.filter((c) => c.play.funny).sort((a, b) => b.play.score - a.play.score)[0];
    // Hányadik legjobb az azonos feliratúak közt: változatosság kell, ne ötször ugyanaz
    const rank = (c: Clip) => all.filter((o) => o !== c && o.play.label === c.play.label && (o.play.score > c.play.score || (o.play.score === c.play.score && o.from < c.from))).length;
    const star = (c: Clip) => all.filter((o) => o !== c && c.play.who && o.play.who?.name === c.play.who.name && o.play.score > c.play.score).length;
    const worth = (c: Clip) => (c.play.final ? 1e9 : c.play.score + (c === fun ? FUNNY : 0) - rank(c) * (calm ? TWICE : AGAIN) - (calm ? star(c) * WHO : 0));
    const fair = !calm && all.length > FEW ? all.filter((c) => !c.play.final && c.play.score < BAR).sort((a, b) => worth(a) - worth(b))[0] : undefined;
    const dull = fair ?? all.find((c) => !c.play.final && c.play.moments.at(-1)!.on !== 'ball' && rank(c) >= (calm && all.length > FEW ? 1 : SAME));
    if (dull || all.length > MAX_CLIPS) all.splice(all.indexOf(dull ?? all.reduce((a, b) => (worth(b) < worth(a) ? b : a))), 1);
    if (all.includes(clip)) for (const f of frames) f.kept = true;
    this.clips = all.sort((a, b) => a.from - b.from);
  }

  /** A meccs után: indul az összeállítás; false, ha nincs mit mutatni. */
  start() {
    if (!this.game) return false;
    this.collect(this.game, true);
    if (!this.clips.length) return false;
    this.ring = []; this.spare = [];
    this.open(0);
    this.wipe = WIPE / 2;   // az első jelenetre csak rányílik
    return true;
  }

  private open(i: number) {
    this.at = i;
    const c = this.clips[i];
    const ms = c.play.moments, fs = c.frames;
    this.flown = ms.map((m) => { const f = m.via && fs.find((q) => q.at(m.via)); return f && f.t < m.t && f.t > c.from ? f.t : null; });
    const gone = (key: unknown, t: number) => { const f = key ? fs.find((q) => q.t > t && !q.at(key)) : undefined; return f ? f.t - 0.02 : Infinity; };
    this.until = ms.map((m) => [gone(m.by, m.t), gone(m.on, m.t)]);
    for (this.pace = 1; this.pace < PACE && this.length() > LONGEST + MORE * Math.max(0, ms.length - 2);) this.pace += 0.1;
    this.t = c.from; this.real = 0; this.hold = 0; this.since = 9; this.hits = 0;
    this.cam = this.target(); this.camV = { x: 0, y: 0, z: 0, roll: 0 }; this.punch = 0;
  }

  /** Továbbnyomás a következő jelenetre. */
  next() { if (this.playing && this.real > SKIP_AFTER && !this.wipe) this.cut(); }
  private cut() { this.wipe = WIPE; sfx.whoosh(0, 0.15); }

  /** Ennyiszeres sebességgel megy: a lövedék útján és az ütésnél lelassul, utána visszagyorsul; több ütésnél a csúcs a leglassabb. */
  private speed(t = this.t): number {
    const { moments: ms, peak = ms.length - 1 } = this.clip!.play;
    let v = this.pace;
    ms.forEach((m, i) => {
      const d = t - m.t, low = i === peak ? 0.2 : 0.4, t0 = this.flown[i];
      if (t0 !== null && t < m.t) v = Math.min(v, mix(this.pace, Math.max(0.13, Math.min(this.pace, (m.t - t0) / FLIGHT)), smooth((t - t0 + 0.2) / 0.18)));
      v = Math.min(v, d < 0 ? mix(this.pace, low, smooth((d + 0.5) / 0.38)) : mix(low, this.pace, smooth((d - 0.08) / 0.55)));
      // Kalapáccsal lecsapás előtt az ugrás tetején is lebeg egy kicsit
      if (m.kind === 'slam') { const a = this.apex(m); v = Math.min(v, mix(0.35, this.pace, smooth(Math.abs(t - a) / 0.22))); }
    });
    return v;
  }

  /** Ennyi valódi mp-ig tart a jelenet a mostani tempóval. */
  private length() {
    const c = this.clip!;
    let s = FREEZE * c.play.moments.length;
    for (let t = c.from; t < c.to; s += 1 / 30) t += this.speed(t) / 30;
    return s;
  }

  /** Az ütés előtti ugrás legmagasabb pontjának ideje. */
  private apex(m: Moment) {
    let best = m.t, y = Infinity;
    for (const f of this.clip!.frames) {
      if (f.t < m.t - 1.2 || f.t > m.t) continue;
      const q = f.at(m.by);
      if (q && q[1] < y) { y = q[1]; best = f.t; }
    }
    return best;
  }

  /** Továbblépés dt valódi idővel; true, ha vége az egésznek. */
  update(dt: number): boolean {
    const c = this.clip;
    if (!c) return true;
    this.real += dt; this.since += dt;
    if (this.wipe > 0) {
      const was = this.wipe;
      this.wipe = Math.max(0, this.wipe - dt);
      // Az átkötés közepén, takarásban vált
      if (was > WIPE / 2 && this.wipe <= WIPE / 2) { if (this.at + 1 >= this.clips.length) return true; this.open(this.at + 1); return false; }
    }
    if (this.hold > 0) this.hold -= dt;
    else {
      const v = this.speed(), was = this.t, ms = c.play.moments;
      this.t = Math.min(c.to, this.t + dt * v);
      for (const s of c.sounds) if (s.t > was && s.t <= this.t) play(s.name, { ...s.o, rate: (s.o.rate ?? 1) * (0.6 + 0.4 * v) });
      if (this.hits < ms.length && this.t >= ms[this.hits].t) {
        // Az ütés pillanata: megáll, felvillan, rezdül egyet a kamera
        this.t = ms[this.hits++].t;
        this.hold = FREEZE; this.since = 0;
        this.punch = 1;
      }
      if (this.t >= c.to && !this.wipe) this.cut();
    }
    // Rugalmas követés, túllendülés nélkül (kritikusan csillapított rugó): nem rándul, amikor új célpontra vált
    const W = STIFF, g = this.target(Math.min(c.to, this.t + (this.hold > 0 ? 0 : (2 / W) * this.speed()))), e = Math.exp(-W * dt);
    for (const q of ['x', 'y', 'z', 'roll'] as const) {
      const d = this.cam[q] - g[q], n = (this.camV[q] + W * d) * dt;
      this.camV[q] = (this.camV[q] - W * n) * e;
      this.cam[q] = g[q] + (d + n) * e;
    }
    this.punch *= Math.exp(-dt * 6);
    return false;
  }

  /** Hol van a szereplő a t időben (ha épp nem látszik, ahol utoljára, vagy ha addig nem volt a pályán, ahol legközelebb látszik). */
  private where(key: unknown, t: number): [number, number] | null {
    const fs = this.clip!.frames, at = this.index(t);
    for (let i = at; i >= 0; i--) { const q = fs[i].at(key); if (q) return q; }
    for (let i = at + 1; i < fs.length; i++) { const q = fs[i].at(key); if (q) return q; }
    return null;
  }

  /** A lejátszás helyéhez tartozó képkocka (a t előtti utolsó). */
  private index(t = this.t) {
    const fs = this.clip!.frames;
    let lo = 0, hi = fs.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fs[m].t <= t) lo = m; else hi = m - 1; }
    return lo;
  }

  /** Melyik pillanat van soron: az ütés után az áldozat kieséséig marad, de a következő ütés előtt időben továbblép. */
  private current(t: number) {
    const ms = this.clip!.play.moments;
    let i = 0;
    for (let j = 1; j < ms.length; j++) {
      const p = ms[j - 1], start = (this.flown[j] ?? ms[j].t) - 0.45;
      if (t >= Math.min(Math.max(p.t, p.end) + 0.3, Math.max(p.t + 0.15, start))) i = j;
    }
    return i;
  }

  /** Hová nézzen most a kamera: a soron következő (vagy épp megtörtént) pillanat szereplőire. */
  private target(t = this.t): Cam {
    const w = this.game!.world, i = this.current(t), m = this.clip!.play.moments[i], d = t - m.t, t0 = this.flown[i];
    const spot: [number, number] = [m.x, m.y], until = this.until[i];
    // Aki kiesett, azt nem követi az új helyére, amikor újraéled
    const b = (m.on && this.where(m.on, Math.min(t, until[1]))) ?? spot, a = (m.by && this.where(m.by, Math.min(t, until[0]))) ?? b;
    let x: number, y: number, z: number, heads = true;
    const near = smooth((d + 0.75) / 0.6);   // 0: még messze az ütés, 1: ott vagyunk
    const after = smooth((d - 0.12) / 0.5);
    const far = Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.6), fit = w.W / (far * 1.25 + 4.5), ux = (b[0] - a[0]) / Math.max(1e-3, far);
    if (m.kind === 'ranged' && t0 !== null) {
      // Lövés, dobás: rákúszik a fegyverre, aztán a lövedékkel repül az áldozatig, és nála marad
      const shot = t > t0 && d < 0 ? this.where(m.via, t) : null, load = smooth((t - t0 + 0.75) / 0.6);
      if (d >= 0) { x = b[0]; y = b[1]; z = mix(3, 2.1, after); }
      else if (shot) { [x, y] = shot; z = 3; heads = false; }
      else { x = a[0] + ux * 0.45 * load; y = a[1] - 0.1 * load; z = mix(2, 3.2, load); }
    } else if (m.kind === 'ranged') {
      // Lézer (vagy ha a lövés még a jelenet előtt volt): a lövőtől indul, és a sugárral megy át az áldozatra
      const k = smooth((d + 0.45) / 0.4);
      x = mix(a[0] + ux * 0.4, b[0], k); y = mix(a[1], b[1], k);
      z = mix(mix(2, 2.9, near), 2, after);
    } else if (m.kind === 'ball') {
      // Gól, kosár: a labdával megy (közben a kapu, gyűrű felé is néz), aztán vissza az ünneplő szerzőre
      const k = smooth((d - 0.6) / 0.5), q = d < 0 ? [mix(b[0], spot[0], 0.2), mix(b[1], spot[1], 0.2)] : spot;
      x = mix(q[0], a[0], m.by ? k : 0); y = mix(q[1], a[1], m.by ? k : 0);
      z = mix(1.7, 2.6, near);
    } else if (m.kind === 'race') {
      // Versenyfutás: a cél és a futók együtt, ahogy közelednek, úgy szorul a kép; utána a győztes, majd vele együtt a lemaradt is
      const run = [a, spot, ...(b !== a && Math.hypot(b[0] - m.x, b[1] - m.y) < 7 ? [b] : [])], end = [a, ...(b !== a && far < 4 ? [b] : [])];
      // A legalsó láb is a felirat fölött, a legfelső fej is a sáv alatt legyen
      const frame = (ps: [number, number][], max: number) => {
        const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(...ys);
        const k = Math.max(1.15, Math.min(max, w.W / (x1 - x0 + 5), (w.H * 0.6) / (y1 - Math.min(...ys) + 1.6)));
        return [(x0 + x1) / 2, y1 - (0.25 * w.H) / k, k];
      };
      const p = frame(run, 3), q = frame(end, 2.7), k = smooth((d - 0.25) / 0.5);
      x = mix(p[0], q[0], k); y = mix(p[1], q[1], k); z = mix(p[2], q[2], k); heads = false;
    } else if (m.kind === 'spot') {
      // Csapás, csúszás, kiesés: csak az áldozat számít
      [x, y] = b; z = mix(mix(1.8, 2.7, near), m.by ? 2 : 1.5, after);
    } else if (m.kind === 'slam') {
      // Kalapácsos lecsapás, zsákolás: az ugrót követi
      const k = d < 0 ? 0.15 : mix(Math.min(0.5, (w.W * 0.26) / Math.max(1e-3, far)), 0.9, after);
      x = mix(a[0], b[0], k); y = mix(a[1], b[1], k);
      z = mix(mix(2.3, 3, near), 2, after);
    } else {
      // Közelharc: a támadó fegyverével megy, az ütésnél a pengére közelít, utána az elrepülő áldozattal
      const tip = Math.min(0.6, far * 0.5), k = mix(tip / Math.max(1e-3, far), 0.6, near);
      x = mix(a[0] + (b[0] - a[0]) * k, b[0], after); y = mix(a[1] + (b[1] - a[1]) * k, b[1], after);
      z = mix(Math.min(mix(1.8, 3.6, near), Math.max(1.6, fit)), 2.1, after);
    }
    // Két gyors, egymás utáni ütés: a másik helye is legyen a képen
    const n = this.clip!.play.moments[i + 1];
    if (n && n.t - m.t < 0.6) {
      const k = 0.5 * smooth((d + 0.3) / 0.4), q = (n.on && this.where(n.on, Math.min(t, this.until[i + 1][1]))) ?? [n.x, n.y];
      z = Math.min(z, mix(z, Math.max(1.3, w.W / (Math.hypot(q[0] - x, (q[1] - y) * 1.6) * 1.25 + 4.5)), 2 * k));
      x = mix(x, q[0], k); y = mix(y, q[1], k);
    }
    const dir = Math.sign(b[0] - a[0]) || 1;
    const roll = 0.045 * dir * near * (1 - after);
    // A kép széle ne lógjon túl nagyon a pályán; oldalt egy kicsit lehet (a szélén álló se a sarokba szoruljon), fent is (a mozivászon-sáv ne vágja le a fejeket), és alul is, hogy a szereplők a felirat fölé kerüljenek
    const hw = w.W / 2 / z, hh = w.H / 2 / z;
    x = Math.max(hw * 0.6, Math.min(w.W - hw * 0.6, x)); y = Math.max(hh * 0.5, Math.min(w.H - hh * 0.6, y + hh * 0.2));
    // Akik a képen vannak, azoknak a feje is látszódjon (a felső sáv alatt), hacsak nem kellene nagyon elfordulni értük; a rugó
    // lemaradása miatt az ugrás tetejével előre számol
    if (heads) for (const [key, q] of [[m.by, a], [m.on, b]] as const) {
      let head = q[1];
      if (key && key !== 'ball') for (const s of [-0.25, -0.12, 0.12, 0.25]) head = Math.min(head, this.where(key, Math.min(t + s, key === m.on ? until[1] : until[0]))?.[1] ?? head);
      const up = y - (head - 1.25 + hh * 0.78);
      if (Math.abs(q[0] - x) < hw && up > 0) y -= Math.min(up, hh * 0.8);
    }
    if (heads) y = Math.max(y, Math.min(w.H - hh * 0.6, b[1] - hh * 0.5));   // de akivel történik, az zuhanás közben se lógjon ki alul
    return { x, y, z, roll };
  }

  /** A lejátszott kép: a felvétel a kamerával, fölötte a feliratok. */
  render(ctx: CanvasRenderingContext2D, time: number) {
    const c = this.clip;
    if (!c || !this.game) return;
    const W = ctx.canvas.width, H = ctx.canvas.height, ppu = this.game.world.ppu, i = this.index();
    const f = c.frames[i], g = c.frames[Math.min(i + 1, c.frames.length - 1)];
    ctx.save();
    const { x, y, roll } = this.cam, z = this.cam.z * (1 + 0.08 * this.punch);
    ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.rotate(roll); ctx.translate(-x * ppu, -y * ppu);
    playFrame(ctx, f, g, g.t > f.t ? Math.max(0, Math.min(1, (this.t - f.t) / (g.t - f.t))) : 0, z);
    ctx.restore();
    this.overlay(ctx, W, H, time);
  }

  private overlay(ctx: CanvasRenderingContext2D, W: number, H: number, time: number) {
    const p = this.clip!.play, u = H / 100, color = p.who?.color ?? '#ffd23b', peak = (p.peak ?? p.moments.length - 1) + 1, last = this.hits >= peak;
    // Átkötés: a jelenet lágyan feketébe úszik, majd onnan a következő elő (a fejléc a helyén marad)
    const vis = this.wipe > 0 ? smooth(Math.abs(2 * this.wipe / WIPE - 1)) : 1;
    ctx.save();
    // Ütés: villanás és a kép széléről befutó vonalak
    if (this.since < 0.3) {
      const k = 1 - this.since / 0.3;
      ctx.fillStyle = `rgba(255,255,255,${0.18 * k * k})`; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = color; ctx.globalAlpha = 0.45 * k;
      const R = Math.hypot(W, H) / 2;
      ctx.beginPath();
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.07, w = 0.012 + 0.01 * (i % 2), r = R * (0.62 + 0.13 * ((i * 7) % 5) / 5 + 0.15 * (1 - k));
        ctx.moveTo(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
        ctx.lineTo(W / 2 + Math.cos(a - w) * R * 1.1, H / 2 + Math.sin(a - w) * R * 1.1);
        ctx.lineTo(W / 2 + Math.cos(a + w) * R * 1.1, H / 2 + Math.sin(a + w) * R * 1.1);
      }
      ctx.fill(); ctx.globalAlpha = 1;
    }
    // A kép széle felé sötétedik: a figyelem a jeleneten marad
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.52);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    if (vis < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - vis})`; ctx.fillRect(0, 0, W, H); }
    // Mozivászon-sávok, bennük a fejléc
    const bar = u * 9 * smooth(this.at ? 1 : this.real / 0.4);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const top = bar - u * 4.5, bottom = H - bar + u * 4.5;
    if (Math.floor(time * 2) % 2 === 0) { ctx.fillStyle = '#ff3030'; ctx.beginPath(); ctx.arc(u * 5, top, u * 1.1, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(u * 3.4)}px system-ui, sans-serif`;
    ctx.fillText(p.final ? 'DÖNTŐ PILLANAT' : p.funny ? 'VICCES PILLANAT' : 'LEGJOBB JELENETEK', u * 8, top);
    // Hányadik jelenet: pöttyök jobbra fent
    const n = this.clips.length;
    if (n > 1) for (let i = 0; i < n; i++) {
      ctx.fillStyle = i === this.at ? '#fff' : i < this.at ? '#888' : '#333';
      ctx.beginPath(); ctx.arc(W - u * (5 + (n - 1 - i) * 3.4), top, u * (i === this.at ? 1.2 : 0.8), 0, Math.PI * 2); ctx.fill();
    }
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = `${Math.round(u * 2.2)}px system-ui, sans-serif`;
    ctx.fillText(`${this.at < n - 1 ? 'X: következő · ' : ''}OPTIONS / Enter: eredmény`, W - u * 4, bottom);
    // Név (és hogy kivel történt) becsúszik; a felirat az utolsó ütéssel csattan be
    ctx.textAlign = 'left'; ctx.globalAlpha = vis;
    const slide = smooth((this.real - 0.15) / 0.35);
    if (p.who && slide > 0) {
      const x0 = u * 5 - (1 - slide) * u * 60;
      ctx.font = `bold ${Math.round(u * 4.2)}px system-ui, sans-serif`;
      ctx.fillStyle = p.who.color; ctx.fillText(p.who.name, x0, bottom);
      if (p.victim && last) {
        const x1 = x0 + ctx.measureText(p.who.name).width + u * 2;
        ctx.fillStyle = '#fff'; ctx.fillText('▸', x1, bottom);
        ctx.fillStyle = p.victim.color; ctx.fillText(p.victim.name, x1 + u * 5, bottom);
      }
    }
    if (last) {
      const k = this.hits === peak ? Math.min(1, (this.since < 9 ? this.since : 9) / 0.16) : 1, s = mix(1.9, 1, smooth(k));
      const label = p.label.toUpperCase() + '!';
      // A hosszú felirat kisebb, hogy a kép szélén ne lógjon ki
      const font = (v: number) => { ctx.font = `900 italic ${Math.round(u * v)}px system-ui, sans-serif`; };
      font(9.5); font(9.5 * Math.min(1, (W - u * 12) / ctx.measureText(label).width));
      ctx.translate(u * 5, H - bar - u * 7); ctx.scale(s, s); ctx.rotate(-0.03);
      ctx.globalAlpha = k * vis;
      ctx.lineJoin = 'round'; ctx.lineWidth = u * 1.8; ctx.strokeStyle = '#000'; ctx.strokeText(label, 0, 0);
      ctx.shadowColor = color; ctx.shadowBlur = u * 2.5;
      ctx.fillStyle = '#fff'; ctx.fillText(label, 0, 0);
    }
    ctx.restore();
  }
}
