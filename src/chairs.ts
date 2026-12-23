/** Székfoglaló: eggyel kevesebb szék van, mint játékos. Amíg szól a zene, a székek is táncolnak, és arrébb szökkennek (aki a
 *  közelükben ólálkodik, attól el); amikor elhallgat, megdermednek, és le lehet ülni. Aki hamarabb ül, több pontot kap, a trónus
 *  ráadást ér, aki lemarad, semmit; a széken ülőt le lehet lökni. Senki sem esik ki. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import type { Player } from './player';
import { scene } from './plays';
import { Dust, FloatText, Ring, Sparks } from './projectiles';
import { strokeStyle } from './render';
import { sfx } from './sfx';
import { spot } from './spots';
import { World } from './world';

/** Ennyi ideig szól a zene (véletlen a kettő között); legfeljebb ennyi idő van leülni; ha minden szék foglalt, ennyi idő múlva
 *  vége (addig még le lehet lökni valakit); ennyi szünet a következő zenéig. */
const MUSIC = [4, 8], LIMIT = 9, HOLD = 1.1, REST = 2;
/** Ennyire kell a szék közepéhez érni; akit lelöktek, ennyi ideig nem ülhet vissza. */
const REACH = 0.42, AGAIN = 0.5;
/** A robotok ennyi idő múlva veszik észre, hogy elhallgatott a zene. */
const NOTICE = 0.45;
const FREE = '#ffe27a';
/** Konyhaszék, fotel, gurulós irodai szék, vécé, trónus (ilyen gyakran van egy; ennyivel ér többet). */
type Kind = 'wood' | 'arm' | 'office' | 'toilet' | 'throne';
const THRONE = { OFTEN: 0.4, N: 2 };
/** A zene üteme (mp), amire a székek ugrálnak. */
const BEAT = 0.42;

interface Seat extends Vec {
  kind: Kind; f: number; p: Player | null; /** Mióta ül rajta. */ at: number;
  /** Szökken: honnan, mióta, meddig, milyen magasra. */ hop: { x: number; y: number; t: number; dur: number; h: number } | null; /** Mikor vált helyet legközelebb. */ moveAt: number;
  /** Belapulás (rugózik) és a sebessége; dülöngélés. */ sq: number; sv: number; rock: number;
  /** Leült, de most lökték le róla (kinek a helye volt, ki lökte). */ lost: { p: Player; by: Player | null; t: number } | null;
}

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

  constructor(private g: Game) {
    this.until = 3 + this.length();   // visszaszámlálás után
    this.fill();
  }

  /** Új székek a következő körre: mind más fajta; néha az egyik trónus. */
  private fill() {
    const n = Math.max(1, this.g.players.length - 1), kinds = (['wood', 'arm', 'office', 'toilet'] as Kind[]).sort(() => Math.random() - 0.5);
    this.seats = [];
    for (let i = 0; i < n; i++) {
      const kind = i === 0 && Math.random() < THRONE.OFTEN ? 'throne' : kinds[i % 4], at = this.place(this.seats);
      this.seats.push({ ...at, kind, f: Math.random() < 0.5 ? 1 : -1, p: null, at: 0, hop: null, moveAt: this.g.time + 1 + Math.random() * 2, sq: 0.3, sv: 0, rock: 0, lost: null });
    }
  }
  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }

  /** A székek mozgása: ütemre ugrándoznak, időnként arrébb szökkennek; a rugózás a zene után is tart. */
  private dance(dt: number) {
    const g = this.g, music = this.phase === 'music';
    for (const s of this.seats) {
      s.sv += (-210 * s.sq - 12 * s.sv) * dt; s.sq = Math.max(-0.3, Math.min(0.45, s.sq + s.sv * dt)); s.rock *= Math.exp(-5 * dt);
      const h = s.hop;
      if (h && (h.t += dt * (music ? 1 : 2.2)) >= h.dur) { s.hop = null; s.sv += 4; sfx.chairHop(this.pan(s.x)); }   // elhallgatott a zene: gyorsan leér
      if (!music || s.hop || g.countdown > 0) continue;
      // Ha valaki mellette ólálkodik, hamar arrébb szökik
      if (g.players.some(({ p }) => p.alive && Math.hypot(p.x - s.x, p.y - s.y) < 1.1)) s.moveAt = Math.min(s.moveAt, g.time + 0.45);
      if (g.time < s.moveAt) continue;
      const from = { x: s.x, y: s.y }, to = this.place(this.seats.filter((o) => o !== s), s), d = Math.hypot(to.x - s.x, to.y - s.y);
      s.f = Math.sign(to.x - s.x) || s.f; s.x = to.x; s.y = to.y;
      s.hop = { ...from, t: 0, dur: 0.32 + 0.045 * d, h: 0.7 + 0.12 * d + Math.max(0, from.y - to.y) * 0.1 };
      s.moveAt = g.time + 1.6 + Math.random() * 2.2;
      sfx.chairHop(this.pan(from.x));
    }
  }
  /** Hol látszik épp a szék. */
  private where(s: Seat): Vec & { up: number } {
    const h = s.hop;
    if (!h) return { x: s.x, y: s.y, up: 0 };
    const k = Math.min(1, h.t / h.dur);
    return { x: h.x + (s.x - h.x) * k, y: h.y + (s.y - h.y) * k - h.h * 4 * k * (1 - k), up: 1 };
  }
  private length() { return MUSIC[0] + Math.random() * (MUSIC[1] - MUSIC[0]); }

  /** Elhallgatott-e a zene. */
  get quiet() { return this.phase !== 'music'; }
  sits(p: Player) { return this.seats.some((s) => s.p === p); }
  /** Felirat a sarokba: mióta látszik. */
  get stopped() { return this.phase === 'stop' ? this.g.time - this.since : null; }

  private go(phase: Chairs['phase']) { this.phase = phase; this.since = this.g.time; }

  update(dt: number) {
    const g = this.g, pan = (x: number) => this.pan(x);
    this.dance(dt);
    if (this.phase === 'music') {
      // Hangjegyek a figurák fölött (némítva is látszik, hogy szól a zene)
      if (g.time >= this.noteAt) {
        this.noteAt = g.time + 0.35;
        const up = g.players.filter((s) => s.p.alive), s = up[Math.floor(Math.random() * up.length)];
        if (s) g.effects.push(new FloatText(Math.random() < 0.5 ? '♪' : '♫', s.p.x + Math.random() - 0.5, s.p.y - 1.3, s.p.color));
      }
      if (g.time >= this.until) this.stop();
      return;
    }
    // Aki leugrik, akit lelöknek, vagy aki meghal, annak a széke felszabadul
    for (const s of this.seats) {
      const p = s.p;
      if (!p) continue;
      if (!p.alive || p.jumped || !p.grounded || p.down > 0 || p.tackle > 0 || p.jolts !== this.jolts.get(p)) {
        s.p = null; p.sitting = false; this.fullAt = Infinity; this.wait.set(p, g.time + AGAIN);
        s.sv -= 5; s.rock = p.vx * 0.05;
        if (p.jolts !== this.jolts.get(p) || p.down > 0) {
          s.lost = { p, by: p.lastHitBy, t: g.time };
          if (p.lastHitBy && p.lastHitBy !== p && this.phase === 'stop') scene(g, 'Lelökte a székről', 3.2, s.x, s.y - 0.5, p.lastHitBy, { victim: p, hold: 0.5 });
        }
        if (s.kind === 'toilet') sfx.flush(pan(s.x));
        continue;
      }
      p.x += (s.x - p.x) * Math.min(1, dt * 18); p.y = s.y; p.vx = 0;
    }
    if (this.phase === 'done') {
      if (g.time - this.since > REST) {
        // Újra szól a zene: a székek kidobják magukból, aki bennük maradt
        for (const s of this.seats) if (s.p) { const p = s.p; p.sitting = false; p.vy = -10; p.vx = -s.f * 2.5; p.grounded = false; p.act(Math.random() < 0.5 ? 'salto' : 'cheer'); sfx.spring(pan(s.x)); }
        this.fill(); this.go('music'); this.until = g.time + this.length();
        for (const s of this.seats) g.effects.push(new Ring(s.x, s.y - 0.4, '#d8cdb4'));
      }
      return;
    }
    // Láva alá került szék: máshová kerül
    this.seats.forEach((s, i) => { if (g.lava && s.y > g.lava.y - 0.4) { if (s.p) s.p.sitting = false; this.seats[i] = { ...s, ...this.place(this.seats.filter((o) => o !== s)), p: null }; this.fullAt = Infinity; } });
    for (const { p, src } of g.players) {
      if (!p.alive || !p.grounded || p.tackle > 0 || p.down > 0 || this.sits(p) || g.time < (this.wait.get(p) ?? 0)) continue;
      const s = this.seats.find((o) => !o.p && !o.hop && Math.abs(o.x - p.x) < REACH && Math.abs(o.y - p.y) < 0.2);
      if (!s) continue;
      s.p = p; s.at = g.time;
      // Jelenet: kitúrt valakit a helyéről; megszerezte a trónust; valaki orra elől ült le
      const rival = g.players.map((q) => q.p).find((q) => q !== p && q.alive && !this.sits(q) && Math.hypot(q.x - s.x, q.y - s.y) < 1.4), l = s.lost, at = [s.x, s.y - 0.5] as const;
      if (l && l.p !== p && g.time - l.t < 3.5) scene(g, l.by === p ? 'Kitúrta a helyéről' : 'Lecsapott a megüresedett székre', l.by === p ? 4 : 4.2, ...at, p, { victim: l.p, hold: 0.6 });
      else if (rival) scene(g, 'Az orra elől ült le', 3.6 + 0.7 * (1.4 - Math.hypot(rival.x - s.x, rival.y - s.y)) + (this.seats.every((o) => o.p || o === s) ? 0.6 : 0), ...at, p, { victim: rival, hold: 0.6 });
      else if (s.kind === 'throne') scene(g, 'Trónfoglalás', 3.8, ...at, p, { hold: 0.8 });
      s.lost = null;
      p.sitting = true; p.invuln = 0; p.dance = 0; p.stopAct();
      p.facing = s.f; p.sitKind = s.kind === 'throne' ? 3 : s.kind === 'toilet' ? 2 : s.kind === 'arm' ? 1 : Math.random() < 0.5 ? 0 : 1;
      s.sv += 5.5; s.rock = p.vx * 0.03;
      this.jolts.set(p, p.jolts);
      g.effects.push(new Ring(s.x, s.y - 0.4, p.color), new Sparks(s.x, s.y - 0.3, p.color, 10, 4, 0.3));
      if (s.kind === 'throne') sfx.throne(pan(s.x)); else sfx.sit(pan(s.x));
      if (s.kind === 'arm' || s.kind === 'office' ? Math.random() < 0.45 : s.kind === 'toilet') { sfx.cushion(pan(s.x)); g.effects.push(new Dust(s.x, s.y - 0.25, 5, 1.6, 0, 1)); }
      src.rumble?.(0.4, 0.5, 120);
    }
    if (this.seats.every((s) => s.p)) this.fullAt = Math.min(this.fullAt, g.time);
    // Az utolsó 3 másodperc ketyeg
    const left = LIMIT - (g.time - this.since);
    if (left < 3 && Math.ceil(left) !== Math.ceil(left + dt)) sfx.tick();
    if (left <= 0 || g.time - this.fullAt > HOLD) this.score();
  }

  /** Elhallgat a zene: a székek ott maradnak, ahol épp vannak. */
  private stop() {
    const g = this.g;
    this.go('stop');
    this.fullAt = Infinity;
    for (const s of this.seats) { g.effects.push(new Ring(s.x, s.y - 0.4, FREE)); s.lost = null; }
    for (const { p, src } of g.players) { p.dance = 0; src.rumble?.(0.5, 0.5, 200); }
    sfx.scratch();
  }

  /** Új hely: a többi széktől és a játékosoktól is távol, ahová mindenki el tud jutni, és ki is fér; self: inkább a közelében. */
  private place(others: Vec[], self?: Seat): Vec {
    const ps = this.g.players.filter((s) => s.p.alive).map((s) => s.p), near = (list: Vec[], p: Vec, max: number) => Math.min(max, ...list.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
    const wide = (p: Vec) => p.x > 0.6 && p.x < this.g.world.W - 0.6 && this.g.world.segs.some((s) => s.walkable && Math.min(s.ax, s.bx) < p.x - 0.4 && Math.max(s.ax, s.bx) > p.x + 0.4 && Math.abs(World.yAt(s, p.x) - p.y) < 0.2);
    return spot(this.g, ps, (p) => near(others, p, 6) * 1.2 + near(ps, p, 4) + Math.random() * 3 - (near(others, p, 9) < 1.4 ? 20 : 0) - (wide(p) ? 0 : 8) - (self ? 0.5 * Math.hypot(p.x - self.x, p.y - self.y) : 0), self ? 14 : 40);
  }

  /** Ketten csak egy szék van: 2 pontot ér. */
  private worth(s: Seat, n: number) { return n + (this.seats.length === 1 ? 1 : 0) + (s.kind === 'throne' ? THRONE.N : 0); }

  /** Vége a körnek: aki hamarabb ült le, több pontot kap; aki lemaradt, hisztizik. */
  private score() {
    const g = this.g, taken = this.seats.filter((s) => s.p).sort((a, b) => a.at - b.at), n = this.seats.length;
    this.go('done');
    taken.forEach((s, i) => {
      const p = s.p!;
      const v = this.worth(s, n - i);
      g.addScore(p.team, v);
      g.effects.push(new FloatText(`+${v}`, s.x, s.y - 1.4, p.color), new Sparks(s.x, s.y - 0.6, p.color, 18, 6, 0.4));
      g.slotOf(p).src.rumble?.(0.6, 0.6, 200);
    });
    for (const { p } of g.players) if (p.alive && !this.sits(p) && p.grounded) { p.act(Math.random() < 0.5 ? 'sulk' : 'stomp'); if (this.seats.every((s) => s.p)) sfx.miss(this.pan(p.x)); }
    const last = taken.at(-1);
    if (!last) return;
    g.lastScore = { t: g.time, x: taken[0].x, y: taken[0].y - 0.5 };
    // Jelenet: aki lemaradt, hisztizik; annál jobb, minél közelebb járt hozzá. Ha ezzel dőlt el a meccs, a győztes legyen a képen
    const out = g.players.map((s) => s.p).filter((p) => p.alive && !this.sits(p) && p.grounded).sort((a, b) => Math.hypot(a.x - last.x, a.y - last.y) - Math.hypot(b.x - last.x, b.y - last.y))[0];
    const top = [...taken].sort((a, b) => (g.scores.get(b.p!.team) ?? 0) - (g.scores.get(a.p!.team) ?? 0))[0];
    if ((g.scores.get(top.p!.team) ?? 0) >= g.goal) scene(g, 'Győztes ülés', 4, top.x, top.y - 0.5, top.p, { hold: 1 });
    else if (out && this.seats.every((s) => s.p)) scene(g, 'Neki nem jutott szék', 3.7 + 0.3 * Math.max(0, 3 - Math.hypot(out.x - last.x, out.y - last.y)), out.x, out.y - 0.5, out, { hold: 1.2, funny: true });
    sfx.score(((last.x / g.world.W) * 2 - 1) * 0.8);
  }

  /** A gépi játékos célja: zene alatt sétál, utána a legközelebbi szabad szék (ha nincs, lelöki a legközelebbi ülőt). */
  goalFor(p: Player): Vec {
    const g = this.g, mine = this.seats.find((s) => s.p === p);
    if (mine) return mine;
    if (this.phase === 'stop' && g.time - this.since > NOTICE) {
      const d = (s: Vec) => Math.hypot(s.x - p.x, (s.y - p.y) * 1.4), free = this.seats.filter((s) => !s.p).map((s) => ({ s, d: d(s) - (s.kind === 'throne' ? 1.5 : 0) + (g.players.some(({ p: q }) => q !== p && q.alive && d(s) > 1.5 && Math.hypot(q.x - s.x, (q.y - s.y) * 1.4) < d(s) - 1) ? 3 : 0) }));
      if (free.length) return free.reduce((a, b) => (b.d < a.d ? b : a)).s;
      return this.seats.reduce((a, b) => (d(b) < d(a) ? b : a));
    }
    let r = this.roam.get(p);
    if (!r || g.time > r.until) { const near = this.seats[Math.floor(Math.random() * this.seats.length)];
      r = { p: near && Math.random() < 0.6 ? { x: near.x + (Math.random() < 0.5 ? -1.6 : 1.6), y: near.y } : spot(g, [p], () => Math.random(), 6), until: g.time + 2 + Math.random() * 2 }; this.roam.set(p, r); }
    // Zene alatt a székek körül ólálkodik, ha nem épp máshol sétál
    return r.p;
  }

  /** A székek (a játékosok mögött); front: ami az ülő figura elé kerül (karfa, vécécsésze). */
  draw(ctx: CanvasRenderingContext2D, s: number, time: number, front = false) {
    const music = this.phase === 'music', stop = this.phase === 'stop';
    const pts = new Map(this.seats.filter((o) => o.p).sort((a, b) => a.at - b.at).map((o, i) => [o, this.worth(o, this.seats.length - i)]));
    for (const o of this.seats) {
      if (front && !o.p) continue;
      const at = this.where(o), x = at.x * s, y = at.y * s, k = Math.min(1, (time - this.since) * 5);
      // Ütemre pattog; a levegőben megnyúlik
      const b = music && !at.up ? Math.abs(Math.sin((time * Math.PI) / BEAT + o.f)) : 0, sq = o.sq * 0.7 + (at.up ? -0.14 : 0), tilt = o.rock + (music ? (at.up ? 0.22 * o.f : 0.1 * Math.sin((time * Math.PI) / BEAT + o.f)) : 0);
      ctx.save();
      if (!front && !o.p && stop) {
        // Szabad szék: fényoszlop és lefelé mutató nyíl, hogy messziről is látszódjon
        const c = o.kind === 'throne' ? '#ffb52e' : FREE, g = ctx.createLinearGradient(0, y - 2.6 * s, 0, y), a = y - ((o.kind === 'throne' ? 1.65 : 1.3) + 0.12 * Math.sin(time * 8)) * s;
        g.addColorStop(0, 'rgba(255,226,122,0)'); g.addColorStop(1, c);
        ctx.shadowBlur = 0; ctx.globalAlpha = 0.3 * k; ctx.fillStyle = g; ctx.fillRect(x - 0.42 * s, y - 2.6 * s, 0.84 * s, 2.6 * s);
        strokeStyle(ctx, c, s, k);
        ctx.beginPath(); ctx.moveTo(x, a - 0.45 * s); ctx.lineTo(x, a); ctx.moveTo(x - 0.16 * s, a - 0.17 * s); ctx.lineTo(x, a); ctx.lineTo(x + 0.16 * s, a - 0.17 * s); ctx.stroke();
      }
      if (!front && o.p && stop) {
        ctx.fillStyle = o.p.color; ctx.textAlign = 'center'; ctx.font = `bold ${Math.round(s * 0.36)}px system-ui, sans-serif`;
        ctx.fillText(`+${pts.get(o)}`, x, y - (o.kind === 'throne' ? 1.6 : 1.35) * s);
      }
      ctx.translate(x, y - b * 0.13 * s); ctx.rotate(tilt); ctx.scale(o.f * (1 + sq * 0.6), 1 - sq);
      // Zene alatt halványabb: még nem lehet ráülni
      drawChair(ctx, o.kind, o.p?.color ?? (music ? '#d8cdb4' : FREE), s, music ? 0.75 : 1, front, b * (o.f > 0 ? 1 : -1));
      ctx.restore();
    }
  }
  drawFront(ctx: CanvasRenderingContext2D, s: number, time: number) { this.draw(ctx, s, time, true); }
}

/** Az ülőke magassága (a rajzolt ülő figurához, render.ts SIT). */
const SEAT_H = 0.26;

/** Egy szék a (0, 0) talajpont fölé, jobbra nézve (a támla bal oldalt); c: a körvonala; lift: melyik lábát emeli tánc közben. */
function drawChair(ctx: CanvasRenderingContext2D, kind: Kind, c: string, s: number, alpha: number, front: boolean, lift: number) {
  const h = -SEAT_H * s, u = (v: number) => v * s, up = (q: number) => -0.09 * s * Math.max(0, lift * q);
  const shape = (fill: string, draw: () => void, line = true, lw = 0.05) => { ctx.beginPath(); draw(); ctx.globalAlpha = alpha; ctx.shadowBlur = 0; ctx.fillStyle = fill; ctx.fill(); if (line) { strokeStyle(ctx, c, s, alpha); ctx.lineWidth = Math.max(1.5, lw * s); ctx.stroke(); } };
  const rr = (x: number, y: number, w: number, hh: number, r: number) => ctx.roundRect(u(x), u(y), u(w), u(hh), u(r));
  const bar = (col: string, w: number, ...p: number[]) => { ctx.globalAlpha = alpha; ctx.shadowBlur = 0; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.5, w * s); ctx.beginPath(); for (let i = 0; i < p.length; i += 4) { ctx.moveTo(p[i], p[i + 1]); ctx.lineTo(p[i + 2], p[i + 3]); } ctx.stroke(); };
  if (front) {
    // Az ülő figura elé: a fotel karfája
    if (kind === 'arm') { shape('#5c2f3f', () => rr(-0.24, -0.43, 0.46, 0.13, 0.065)); shape('#7a4155', () => ctx.arc(u(0.17), u(-0.365), u(0.075), 0, 7)); }
    return;
  }
  if (kind === 'wood') {
    // Konyhaszék: hátsó lábak sötétebben, lécelt támla, párna
    bar('#6b4a2b', 0.05, u(-0.13), h, u(-0.13), up(1), u(0.3), h, u(0.3), up(-1));
    strokeStyle(ctx, c, s, alpha); ctx.lineWidth = u(0.055);
    ctx.beginPath(); ctx.moveTo(u(-0.3), u(-0.82)); ctx.lineTo(u(-0.24), h); ctx.lineTo(u(-0.26), up(-1)); ctx.moveTo(u(0.21), h); ctx.lineTo(u(0.24), up(1)); ctx.stroke();
    bar('#c89a63', 0.045, u(-0.29), u(-0.76), u(-0.17), u(-0.79), u(-0.28), u(-0.62), u(-0.16), u(-0.65), u(-0.265), u(-0.48), u(-0.145), u(-0.51)); bar('#8d6438', 0.05, u(-0.17), u(-0.84), u(-0.12), h);
    shape('#a8743f', () => rr(-0.27, -0.29, 0.56, 0.07, 0.03)); shape('#d9624e', () => rr(-0.22, -0.335, 0.45, 0.055, 0.027), false);
  } else if (kind === 'arm') {
    // Fotel: nagy, gombokkal tűzött háttámla, duci ülőpárna, falábak
    bar('#8d6438', 0.06, u(-0.24), u(-0.08), u(-0.27), up(1), u(0.24), u(-0.08), u(0.27), up(-1));
    shape('#5c2f3f', () => { ctx.moveTo(u(-0.2), u(-0.1)); ctx.lineTo(u(-0.36), u(-0.1)); ctx.bezierCurveTo(u(-0.46), u(-0.5), u(-0.5), u(-0.92), u(-0.32), u(-0.95)); ctx.bezierCurveTo(u(-0.16), u(-0.97), u(-0.14), u(-0.6), u(-0.12), u(-0.25)); ctx.closePath(); });
    ctx.fillStyle = '#e7b7c6'; ctx.shadowBlur = 0; ctx.beginPath(); for (const [x, y] of [[-0.3, -0.78], [-0.28, -0.6], [-0.27, -0.42]]) { ctx.moveTo(u(x + 0.025), u(y)); ctx.arc(u(x), u(y), u(0.025), 0, 7); } ctx.fill();
    shape('#7a4155', () => rr(-0.3, -0.2, 0.6, 0.15, 0.05)); shape('#9a566d', () => rr(-0.2, -0.31, 0.5, 0.13, 0.06), false);
    ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.18 * alpha; ctx.beginPath(); rr(-0.15, -0.29, 0.38, 0.03, 0.015); ctx.fill();
  } else if (kind === 'office') {
    // Gurulós irodai szék: csillagláb kerekekkel, gázrugó, hálós támla
    bar('#8a94a3', 0.05, 0, h, 0, u(-0.1), 0, u(-0.1), u(-0.25), u(-0.06) + up(1), 0, u(-0.1), u(0.25), u(-0.06) + up(-1), 0, u(-0.1), u(0.05), u(-0.05));
    ctx.fillStyle = '#d5dbe3'; ctx.beginPath(); for (const [x, q] of [[-0.26, 1], [0.05, 0], [0.26, -1]]) { ctx.moveTo(u(x + 0.045), u(-0.045) + up(q)); ctx.arc(u(x), u(-0.045) + up(q), u(0.045), 0, 7); } ctx.fill();
    bar('#8a94a3', 0.05, u(-0.1), u(-0.27), u(-0.29), u(-0.4));
    shape('#27313d', () => { ctx.moveTo(u(-0.3), u(-0.38)); ctx.quadraticCurveTo(u(-0.22), u(-0.62), u(-0.33), u(-0.92)); ctx.quadraticCurveTo(u(-0.27), u(-0.97), u(-0.22), u(-0.9)); ctx.quadraticCurveTo(u(-0.12), u(-0.62), u(-0.21), u(-0.38)); ctx.closePath(); });
    bar('#5d6b7c', 0.018, u(-0.25), u(-0.8), u(-0.19), u(-0.8), u(-0.24), u(-0.68), u(-0.17), u(-0.68), u(-0.245), u(-0.56), u(-0.175), u(-0.56));
    shape('#33404f', () => rr(-0.25, -0.32, 0.54, 0.1, 0.05));
  } else if (kind === 'toilet') {
    // Vécé: tartály a lehúzóval, felhajtott tető, csésze, papírtekercs
    shape('#dfe7ee', () => rr(-0.4, -0.78, 0.17, 0.44, 0.03)); shape('#f6fafc', () => rr(-0.42, -0.84, 0.21, 0.08, 0.03), true, 0.035);
    bar('#aeb9c4', 0.03, u(-0.3), u(-0.86), u(-0.26), u(-0.86));
    shape('#eef4f8', () => { ctx.moveTo(u(-0.24), u(-0.3)); ctx.lineTo(u(-0.17), u(-0.76)); ctx.quadraticCurveTo(u(-0.12), u(-0.8), u(-0.11), u(-0.7)); ctx.lineTo(u(-0.17), u(-0.3)); ctx.closePath(); }, true, 0.03);
    shape('#eef4f8', () => { ctx.moveTo(u(-0.32), u(-0.27)); ctx.lineTo(u(0.3), u(-0.27)); ctx.bezierCurveTo(u(0.3), u(-0.1), u(0.14), u(-0.12), u(0.12), up(-1)); ctx.lineTo(u(-0.22), up(1)); ctx.bezierCurveTo(u(-0.2), u(-0.12), u(-0.33), u(-0.12), u(-0.32), u(-0.27)); ctx.closePath(); });
    shape('#ffffff', () => rr(-0.28, -0.32, 0.61, 0.06, 0.03), true, 0.035);
    ctx.fillStyle = '#9fb2c3'; ctx.globalAlpha = 0.5 * alpha; ctx.shadowBlur = 0; ctx.beginPath(); ctx.moveTo(u(-0.3), u(-0.24)); ctx.bezierCurveTo(u(-0.3), u(-0.12), u(-0.17), u(-0.13), u(-0.19), 0); ctx.lineTo(u(-0.1), 0); ctx.bezierCurveTo(u(-0.1), u(-0.14), u(-0.2), u(-0.14), u(-0.2), u(-0.24)); ctx.fill();
  } else {
    // Trónus: magas, csipkés arany támla, bíbor párna, oroszlánlábak, ékkövek
    bar('#a8741a', 0.075, u(-0.24), h, u(-0.27), up(1), u(0.22), h, u(0.27), up(-1));
    shape('#f0b429', () => { ctx.moveTo(u(-0.18), u(-0.2)); ctx.lineTo(u(-0.4), u(-0.2)); ctx.lineTo(u(-0.44), u(-1.12)); ctx.lineTo(u(-0.36), u(-1.02)); ctx.lineTo(u(-0.29), u(-1.24)); ctx.lineTo(u(-0.22), u(-1.02)); ctx.lineTo(u(-0.13), u(-1.12)); ctx.closePath(); });
    shape('#8d1f4b', () => rr(-0.37, -0.95, 0.17, 0.66, 0.05), false);
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); for (const [x, y] of [[-0.44, -1.14], [-0.29, -1.27], [-0.13, -1.14]]) { ctx.moveTo(u(x + 0.035), u(y)); ctx.arc(u(x), u(y), u(0.035), 0, 7); } ctx.fill();
    shape('#f0b429', () => rr(-0.3, -0.26, 0.61, 0.09, 0.03)); shape('#c22c66', () => rr(-0.26, -0.33, 0.53, 0.08, 0.04), false);
    ctx.fillStyle = '#7be0ff'; ctx.beginPath(); for (const x of [-0.15, 0, 0.15]) { ctx.moveTo(u(x), u(-0.245)); ctx.lineTo(u(x + 0.03), u(-0.215)); ctx.lineTo(u(x), u(-0.185)); ctx.lineTo(u(x - 0.03), u(-0.215)); } ctx.fill();
  }
}
