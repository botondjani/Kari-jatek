/** Székfoglaló: amíg szól a zene, mindenki ugrál; amikor elhallgat, eggyel kevesebb szék jelenik meg, mint ahány játékos. Aki
 *  hamarabb ül le, több pontot kap, aki lemarad, semmit; a széken ülőt le lehet lökni. Senki sem esik ki. A Game hívja. */
import { Bot } from './bot';
import type { Game } from './game';
import type { Vec } from './geom';
import { DANCES, P, type Player } from './player';
import { modePlay } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { strokeStyle } from './render';
import { sfx } from './sfx';
import { spot } from './spots';

/** Ennyi ideig szól a zene (véletlen a kettő között); legfeljebb ennyi idő van leülni; ha minden szék foglalt, ennyi idő múlva
 *  vége (addig még le lehet lökni valakit); ennyi szünet a következő zenéig. */
const MUSIC = [4, 8], LIMIT = 9, HOLD = 1.1, REST = 2;
/** Ennyire kell a szék közepéhez érni; akit lelöktek, ennyi ideig nem ülhet vissza. */
const REACH = 0.42, AGAIN = 0.5;
/** A robotok ennyi idő múlva veszik észre, hogy elhallgatott a zene. */
const NOTICE = 0.45;
const FREE = '#ffe27a';

interface Seat extends Vec { p: Player | null; /** Mióta ül rajta. */ at: number }

export class Chairs {
  phase: 'music' | 'stop' | 'done' = 'music';
  /** Mikor kezdődött, és (zenénél) meddig tart. */
  since = 0;
  private until: number;
  seats: Seat[] = [];
  /** Mióta foglalt minden szék. */
  private fullAt = Infinity;
  private jolts = new Map<Player, number>();
  private wait = new Map<Player, number>();
  private roam = new Map<Player, { p: Vec; until: number }>();
  private noteAt = 0;

  constructor(private g: Game) { this.until = 3 + this.length(); }   // visszaszámlálás után
  private length() { return MUSIC[0] + Math.random() * (MUSIC[1] - MUSIC[0]); }

  /** Elhallgatott-e a zene. */
  get quiet() { return this.phase !== 'music'; }
  sits(p: Player) { return this.seats.some((s) => s.p === p); }
  /** Felirat a sarokba: mióta látszik. */
  get stopped() { return this.phase === 'stop' ? this.g.time - this.since : null; }

  private go(phase: Chairs['phase']) { this.phase = phase; this.since = this.g.time; }

  update(dt: number) {
    const g = this.g, pan = (x: number) => ((x / g.world.W) * 2 - 1) * 0.8;
    if (this.phase === 'music') {
      // Hangjegyek a figurák fölött (némítva is látszik, hogy szól a zene); a robotok néha táncolnak
      if (g.time >= this.noteAt) {
        this.noteAt = g.time + 0.35;
        const up = g.players.filter((s) => s.p.alive), s = up[Math.floor(Math.random() * up.length)];
        if (s) g.effects.push(new FloatText(Math.random() < 0.5 ? '♪' : '♫', s.p.x + Math.random() - 0.5, s.p.y - 1.3, s.p.color));
      }
      for (const { p, src } of g.players) if (src instanceof Bot && p.alive && p.grounded && p.dance <= 0 && Math.random() < dt * 0.2) { p.dance = P.DANCE; p.danceT = 0; p.danceKind = Math.floor(Math.random() * DANCES); }
      if (g.time >= this.until) this.stop();
      return;
    }
    // Aki leugrik, akit lelöknek, vagy aki meghal, annak a széke felszabadul
    for (const s of this.seats) {
      const p = s.p;
      if (!p) continue;
      if (!p.alive || p.jumped || !p.grounded || p.down > 0 || p.tackle > 0 || p.jolts !== this.jolts.get(p)) { s.p = null; p.sitting = false; this.fullAt = Infinity; this.wait.set(p, g.time + AGAIN); continue; }
      p.x += (s.x - p.x) * Math.min(1, dt * 18); p.y = s.y; p.vx = 0;
    }
    if (this.phase === 'done') {
      if (g.time - this.since > REST) { for (const s of this.seats) if (s.p) s.p.sitting = false; this.seats = []; this.go('music'); this.until = g.time + this.length(); }
      return;
    }
    // Láva alá került szék: máshová kerül
    this.seats.forEach((s, i) => { if (g.lava && s.y > g.lava.y - 0.4) { if (s.p) s.p.sitting = false; this.seats[i] = this.place(this.seats.filter((o) => o !== s)); this.fullAt = Infinity; } });
    for (const { p, src } of g.players) {
      if (!p.alive || !p.grounded || p.tackle > 0 || p.down > 0 || this.sits(p) || g.time < (this.wait.get(p) ?? 0)) continue;
      const s = this.seats.find((o) => !o.p && Math.abs(o.x - p.x) < REACH && Math.abs(o.y - p.y) < 0.2);
      if (!s) continue;
      s.p = p; s.at = g.time;
      p.sitting = true; p.invuln = 0; p.dance = 0; p.stopAct();
      this.jolts.set(p, p.jolts);
      g.effects.push(new Ring(s.x, s.y - 0.4, p.color), new Sparks(s.x, s.y - 0.3, p.color, 10, 4, 0.3));
      sfx.capture(pan(s.x));
      src.rumble?.(0.4, 0.5, 120);
    }
    if (this.seats.every((s) => s.p)) this.fullAt = Math.min(this.fullAt, g.time);
    // Az utolsó 3 másodperc ketyeg
    const left = LIMIT - (g.time - this.since);
    if (left < 3 && Math.ceil(left) !== Math.ceil(left + dt)) sfx.tick();
    if (left <= 0 || g.time - this.fullAt > HOLD) this.score();
  }

  /** Elhallgat a zene: megjelennek a székek. */
  private stop() {
    const g = this.g;
    this.go('stop');
    this.fullAt = Infinity;
    this.seats = [];
    for (let i = Math.max(1, g.players.length - 1); i > 0; i--) this.seats.push(this.place(this.seats));
    for (const s of this.seats) g.effects.push(new Ring(s.x, s.y - 0.4, FREE));
    for (const { p, src } of g.players) { p.dance = 0; src.rumble?.(0.5, 0.5, 200); }
    sfx.siren();
  }

  /** Új szék: egymástól és a játékosoktól is távol, ahová mindenki el tud jutni. */
  private place(others: Vec[]): Seat {
    const ps = this.g.players.filter((s) => s.p.alive).map((s) => s.p), near = (list: Vec[], p: Vec, max: number) => Math.min(max, ...list.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
    const at = spot(this.g, ps, (p) => near(others, p, 6) * 1.2 + near(ps, p, 4) + Math.random() * 3 - (near(others, p, 9) < 1.3 ? 20 : 0));
    return { ...at, p: null, at: 0 };
  }

  /** Vége a körnek: aki hamarabb ült le, több pontot kap. */
  private score() {
    const g = this.g, taken = this.seats.filter((s) => s.p).sort((a, b) => a.at - b.at), n = this.seats.length;
    this.go('done');
    taken.forEach((s, i) => {
      const p = s.p!;
      g.addScore(p.team, n - i);
      g.effects.push(new FloatText(`+${n - i}`, s.x, s.y - 1.4, p.color), new Sparks(s.x, s.y - 0.6, p.color, 18, 6, 0.4));
      g.slotOf(p).src.rumble?.(0.6, 0.6, 200);
    });
    const last = taken.at(-1);
    if (!last) return;
    g.lastScore = { t: g.time, x: taken[0].x, y: taken[0].y - 0.5 };
    // Jelenet: ha valaki épp az orra előtt maradt le az utolsó székről
    if (g.players.some(({ p }) => p.alive && !this.sits(p) && Math.hypot(p.x - last.x, p.y - last.y) < 2)) g.plays.push(modePlay(g, 'chair', last.x, last.y - 0.5, last.p));
    sfx.score(((last.x / g.world.W) * 2 - 1) * 0.8);
  }

  /** A gépi játékos célja: zene alatt sétál, utána a legközelebbi szabad szék (ha nincs, lelöki a legközelebbi ülőt). */
  goalFor(p: Player): Vec {
    const g = this.g, mine = this.seats.find((s) => s.p === p);
    if (mine) return mine;
    if (this.phase === 'stop' && g.time - this.since > NOTICE) {
      const d = (s: Vec) => Math.hypot(s.x - p.x, (s.y - p.y) * 1.4), free = this.seats.filter((s) => !s.p);
      return (free.length ? free : this.seats).reduce((a, b) => (d(b) < d(a) ? b : a));
    }
    let r = this.roam.get(p);
    if (!r || g.time > r.until) { r = { p: spot(g, [p], () => Math.random(), 6), until: g.time + 2 + Math.random() * 2 }; this.roam.set(p, r); }
    return r.p;
  }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const k = this.phase === 'done' ? Math.min(1, (REST - (time - this.since)) * 3) : Math.min(1, (time - this.since) * 5);
    if (k <= 0) return;
    const pts = new Map(this.seats.filter((o) => o.p).sort((a, b) => a.at - b.at).map((o, i) => [o, this.seats.length - i]));
    ctx.save();
    for (const o of this.seats) {
      const c = o.p?.color ?? FREE, x = o.x * s, y = o.y * s, f = o.p ? (o.p.facing < 0 ? -1 : 1) : 1, w = 0.24 * s, h = SEAT_H * s;
      if (!o.p && this.phase === 'stop') {
        // Szabad szék: fényoszlop és lefelé mutató nyíl, hogy messziről is látszódjon
        const g = ctx.createLinearGradient(0, y - 2.6 * s, 0, y), a = y - (1.25 + 0.12 * Math.sin(time * 8)) * s;
        g.addColorStop(0, 'rgba(255,226,122,0)'); g.addColorStop(1, FREE);
        ctx.shadowBlur = 0; ctx.globalAlpha = 0.3 * k; ctx.fillStyle = g; ctx.fillRect(x - 0.42 * s, y - 2.6 * s, 0.84 * s, 2.6 * s);
        strokeStyle(ctx, c, s, k);
        ctx.beginPath(); ctx.moveTo(x, a - 0.45 * s); ctx.lineTo(x, a); ctx.moveTo(x - 0.16 * s, a - 0.17 * s); ctx.lineTo(x, a); ctx.lineTo(x + 0.16 * s, a - 0.17 * s); ctx.stroke();
      }
      strokeStyle(ctx, c, s, k);
      ctx.beginPath();
      ctx.moveTo(x - f * w, y - h - 0.52 * s); ctx.lineTo(x - f * w, y);                        // támla és hátsó láb
      ctx.moveTo(x - f * w, y - h); ctx.lineTo(x + f * w, y - h); ctx.lineTo(x + f * w, y);   // ülőke és első láb
      ctx.stroke();
      if (o.p && this.phase === 'stop') {
        ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.font = `bold ${Math.round(s * 0.36)}px system-ui, sans-serif`;
        ctx.fillText(`+${pts.get(o)}`, x, y - 1.35 * s);
      }
    }
    ctx.restore();
  }
}
/** Az ülőke magassága (a rajzolt ülő figurához, render.ts SIT). */
const SEAT_H = 0.26;
