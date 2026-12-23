/**
 * Visszajátszás a meccs végén: a legjobb jelenetek (plays.ts) időrendben, a végén a döntő pillanat. Meccs közben az
 * utolsó pár másodperc rajzutasításait gyűjti körbe írva (recorder.ts), és a jó jelenetekét félreteszi. Lejátszáskor
 * saját kamerája van: követi a szereplőket, az ütésnél közelít, lelassít, egy pillanatra megáll. A végén mindent elenged.
 */
import type { Game } from './game';
import { BAR, type Moment, type Play } from './plays';
import { Frame, playFrame, Recorder } from './recorder';
import { listenSfx, type Name, play, type PlayOpts, sfx } from './sfx';

/** Legfeljebb ennyi jelenet (a döntővel együtt). */
export const MAX_CLIPS = 5;
/** Ennyi játékidőt őriz (mp); egy jelenet az első ütés előtt PRE-vel kezdődik, és az utolsó esemény után POST-ig tart. */
const KEEP = 12, PRE = 1.7, PRE_MULTI = 2.3, POST = 1, POST_FINAL = 1.3;
/** Gólnál, kosárnál tovább tart: látszik a háló és az ünneplés is. */
const POST_BALL = 1.6;
/** A kamerarugó keménysége: ennyivel (2 / STIFF mp) előre is néz, így nem marad le a szereplőkről. */
const STIFF = 8;
/** Az ütésnél ennyi ideig (valódi mp) áll a kép; két jelenet közt ennyi ideig tart az átkötés. */
const FREEZE = 0.16, WIPE = 0.8;
/** Egy jelenet legfeljebb ennyi valódi mp (átkötéssel együtt 8); a hosszabbak ütések közti része legfeljebb PACE-szeresére gyorsul. */
const LONGEST = 7.6, PACE = 2;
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
  private pending: Play[] = [];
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
  /** Ennyiszeres sebességgel megy az ütések közt. */
  private pace = 1;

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

  /** Az új jelenetek figyelése; ami már lement (és elég jó), azt félreteszi. */
  private collect(game: Game, all = false) {
    for (const p of game.plays.splice(0)) if (p.final || (on && p.score >= BAR)) this.pending.push(p);
    this.pending = this.pending.filter((p) => {
      const to = p.end + (p.moments.at(-1)?.on === 'ball' ? POST_BALL : p.final ? POST_FINAL : POST);
      if (game.time < to && !all) return true;
      this.keep(p, Math.min(to, game.time));
      return false;
    });
  }

  private keep(play: Play, to: number) {
    const from = Math.max(play.moments[0].t - (play.moments.length > 1 ? PRE_MULTI : PRE), to - KEEP + 0.1);
    // Egymásba lógó jelenetekből (pl. dupla, majd tripla) a jobbik marad; a döntő mindig
    const worth = (p: Play) => (p.final ? 1e9 : p.score);
    const over = this.clips.filter((c) => c.to - POST > from && c.from < to);
    if (over.some((c) => worth(c.play) > worth(play))) return;
    this.clips = this.clips.filter((c) => !over.includes(c));
    if (this.clips.length >= MAX_CLIPS) {
      const worst = this.clips.reduce((a, b) => (worth(b.play) < worth(a.play) ? b : a));
      if (worth(worst.play) >= worth(play)) return;
      this.clips.splice(this.clips.indexOf(worst), 1);
    }
    const frames = this.ring.filter((f) => f.t >= from && f.t <= to);
    if (frames.length < 20) return;
    for (const f of frames) f.kept = true;
    this.clips.push({ play, from: frames[0].t, to: frames.at(-1)!.t, frames, sounds: this.sounds.filter((s) => s.t >= from && s.t <= to) });
    this.clips.sort((a, b) => a.from - b.from);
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
    for (this.pace = 1; this.pace < PACE && this.length() > LONGEST;) this.pace += 0.1;
    this.t = c.from; this.real = 0; this.hold = 0; this.since = 9; this.hits = 0;
    this.cam = this.target(); this.camV = { x: 0, y: 0, z: 0, roll: 0 }; this.punch = 0;
  }

  /** Továbbnyomás a következő jelenetre. */
  next() { if (this.playing && this.real > SKIP_AFTER && !this.wipe) this.cut(); }
  private cut() { this.wipe = WIPE; sfx.whoosh(0, 0.15); }

  /** Ennyiszeres sebességgel megy: az ütés előtt lelassul, utána visszagyorsul; több ütésnél az utolsó a leglassabb. */
  private speed(t = this.t): number {
    const ms = this.clip!.play.moments;
    let v = this.pace;
    ms.forEach((m, i) => {
      const d = t - m.t, low = i === ms.length - 1 ? 0.2 : 0.4;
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

  /** Hol van a szereplő a t időben (ha már nem látszik, ahol utoljára látszott). */
  private where(key: unknown, t: number): [number, number] | null {
    const fs = this.clip!.frames;
    let i = this.index(t);
    while (i > 0 && !fs[i].at(key)) i--;
    return fs[i].at(key);
  }

  /** A lejátszás helyéhez tartozó képkocka (a t előtti utolsó). */
  private index(t = this.t) {
    const fs = this.clip!.frames;
    let lo = 0, hi = fs.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fs[m].t <= t) lo = m; else hi = m - 1; }
    return lo;
  }

  /** Hová nézzen most a kamera: a soron következő (vagy épp megtörtént) pillanat szereplőire. */
  private target(t = this.t): Cam {
    const w = this.game!.world, ms = this.clip!.play.moments;
    const m = ms.find((q) => t < q.t + 0.3) ?? ms[ms.length - 1], d = t - m.t;
    const spot: [number, number] = [m.x, m.y], a = (m.by && this.where(m.by, t)) ?? spot, b = (m.on && this.where(m.on, t)) ?? spot;
    let x: number, y: number, z: number;
    const near = smooth((d + 0.75) / 0.6);   // 0: még messze az ütés, 1: ott vagyunk
    const after = smooth((d - 0.12) / 0.5);
    if (m.kind === 'ranged') {
      // Lövés: a lövőtől indul, és a lövedékkel megy át az áldozatra
      // (a végén kinyílik, hogy a lövő is látszódjon, ne csak az üres hely)
      const k = smooth((d + 0.7) / 0.6), open = smooth((d - 0.3) / 0.4) * (m.by ? 1 : 0), far = Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.6);
      x = mix(a[0], b[0], k - 0.5 * open); y = mix(a[1], b[1], k - 0.5 * open);
      z = mix(mix(mix(2, 2.7, near), 1.9, after), Math.max(1, Math.min(2, w.W / (far * 1.25 + 4.5))), open);
      // Ha a lövő az áldozat fölött (vagy alatt) van, ő is férjen a képbe
      z = mix(z, Math.min(z, Math.max(1.5, w.W / (far * 1.25 + 4.5))), smooth((6 - Math.abs(a[0] - b[0])) / 2));
    } else if (m.kind === 'ball') {
      // Gól, kosár: a labdával megy, aztán vissza az ünneplő szerzőre
      const k = smooth((d - 0.35) / 0.4), q = d < 0 ? [mix(b[0], a[0], 0.3), mix(b[1], a[1], 0.3)] : spot;
      x = mix(q[0], a[0], m.by ? k : 0); y = mix(q[1], a[1], m.by ? k : 0);
      z = mix(1.7, 2.6, near);
    } else {
      // Közelharc: mindkettőjük a képen, ütés után az elrepülő áldozattal; kalapácsnál az ugrót követi
      const far = Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.6);
      // Ha nem férnek el együtt, a támadóval megy, és csak odaérve kerül középre a másik is
      const k = m.kind === 'slam' && d < 0 ? 0.15 : mix(Math.min(0.5, (w.W * 0.26) / Math.max(1e-3, far)), 0.9, after), fit = w.W / (far * 1.25 + 4.5);
      x = mix(a[0], b[0], k); y = mix(a[1], b[1], k);
      z = m.kind === 'slam' ? mix(2.3, 3, near) : mix(1.7, 3.2, near);
      z = mix(Math.min(z, m.kind === 'slam' ? z : Math.max(1.5, fit)), 2, after);
    }
    const dir = Math.sign(b[0] - a[0]) || 1;
    const roll = 0.045 * dir * near * (1 - after);
    // A kép széle ne lógjon túl a pályán; fent lehet (a mozivászon-sáv ne vágja le a fejeket), és alul is, hogy a szereplők a felirat fölé kerüljenek
    const hw = w.W / 2 / z, hh = w.H / 2 / z;
    x = Math.max(hw, Math.min(w.W - hw, x)); y = Math.max(hh * 0.5, Math.min(w.H - hh * 0.6, y + hh * 0.2));
    // Akik a képen vannak, azoknak a feje is látszódjon (a felső sáv alatt), hacsak nem kellene nagyon elfordulni értük; a rugó
    // lemaradása miatt az ugrás tetejével előre számol
    for (const [key, q] of [[m.by, a], [m.on, b]] as const) {
      let head = q[1];
      if (key && key !== 'ball') for (const s of [-0.25, -0.12, 0.12, 0.25]) head = Math.min(head, this.where(key, t + s)?.[1] ?? head);
      const up = y - (head - 1.25 + hh * 0.78);
      if (Math.abs(q[0] - x) < hw && up > 0) y -= Math.min(up, hh * 0.8);
    }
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
    const p = this.clip!.play, u = H / 100, color = p.who?.color ?? '#ffd23b', last = this.hits >= p.moments.length;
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
    ctx.fillText(p.final ? 'DÖNTŐ PILLANAT' : 'LEGJOBB JELENETEK', u * 8, top);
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
      const k = this.hits === p.moments.length ? Math.min(1, (this.since < 9 ? this.since : 9) / 0.16) : 1, s = mix(1.9, 1, smooth(k));
      const label = p.label.toUpperCase() + '!';
      ctx.font = `900 italic ${Math.round(u * 9.5)}px system-ui, sans-serif`;
      ctx.translate(u * 5, H - bar - u * 7); ctx.scale(s, s); ctx.rotate(-0.03);
      ctx.globalAlpha = k * vis;
      ctx.lineJoin = 'round'; ctx.lineWidth = u * 1.8; ctx.strokeStyle = '#000'; ctx.strokeText(label, 0, 0);
      ctx.shadowColor = color; ctx.shadowBlur = u * 2.5;
      ctx.fillStyle = '#fff'; ctx.fillText(label, 0, 0);
    }
    ctx.restore();
  }
}
