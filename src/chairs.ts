/** Székfoglaló: eggyel kevesebb szék van, mint játékos. Amíg szól a zene, a székek is táncolnak, és arrébb szökkennek (aki a
 *  közelükben ólálkodik, attól el); amikor elhallgat, megdermednek, és le lehet ülni. Aki hamarabb ül, több pontot kap, a trónus
 *  ráadást ér, aki lemarad, semmit; aki épp csak leült, azt még le lehet lökni. Senki sem esik ki. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import type { Player } from './player';
import { pickAngle, scene } from './plays';
import { Dust, FloatText, Sparks } from './projectiles';
import { strokeStyle } from './render';
import { sfx } from './sfx';
import { spot } from './spots';
import { World } from './world';

/** Ennyi ideig szól a zene (véletlen a kettő között); legfeljebb ennyi idő van leülni; ha minden szék foglalt, ennyi idő múlva
 *  vége (addig még le lehet lökni valakit); ennyi szünet a következő zenéig. */
const MUSIC = [4, 8], LIMIT = 9, HOLD = 1.1, REST = 2;
/** Ennyire kell a szék közepéhez érni; akit lelöktek, ennyi ideig nem ülhet vissza; leülés után ennyi ideig lehet kitúrni. */
const REACH = 0.42, AGAIN = 0.5, SETTLE = 0.6;
/** A robotok ennyi idő múlva veszik észre, hogy elhallgatott a zene. */
const NOTICE = 0.45;
const FREE = '#ffe27a';
/** Konyhaszék, fotel, gurulós irodai szék, vécé, trónus (ilyen gyakran van egy; ennyivel ér többet). */
type Kind = 'wood' | 'arm' | 'office' | 'toilet' | 'throne';
/** A székek körvonala: fajtánként egy, a játékosokétól eltérő semleges szín (az ülő figura így elválik tőle). */
const COLOR: Record<Kind, string> = { wood: '#e0a872', arm: '#d3a3bd', office: '#a9bccf', toilet: '#f2f7fa', throne: '#ffb52e' };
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
    this.fill(false);
  }

  /** Új székek a következő körre: mind más fajta; néha az egyik trónus. drop: fentről potyognak be, egymás után. */
  private fill(drop = true) {
    const n = Math.max(1, this.g.players.length - 1), kinds = (['wood', 'arm', 'office', 'toilet'] as Kind[]).sort(() => Math.random() - 0.5);
    this.seats = [];
    for (let i = 0; i < n; i++) {
      const kind = i === 0 && Math.random() < THRONE.OFTEN ? 'throne' : kinds[i % 4], at = this.place(this.seats);
      this.seats.push({ ...at, kind, f: Math.random() < 0.5 ? 1 : -1, p: null, at: 0, hop: !drop ? null : { x: at.x, y: -1, t: -0.12 * i, dur: 0.25 + 0.05 * at.y, h: (at.y + 1) / 4 }, moveAt: this.g.time + 1 + Math.random() * 2, sq: 0, sv: 0, rock: 0, lost: null });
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
      // Jelenet: valaki épp odaért volna
      const chaser = g.players.map((q) => q.p).find((q) => q.alive && Math.abs(q.y - s.y) < 0.5 && Math.abs(q.x - s.x) < 1.3 && (s.x - q.x) * q.vx > 1.5);
      const from = { x: s.x, y: s.y }, to = this.place(this.seats.filter((o) => o !== s), s), d = Math.hypot(to.x - s.x, to.y - s.y);
      s.f = Math.sign(to.x - s.x) || s.f; s.x = to.x; s.y = to.y;
      s.hop = { ...from, t: 0, dur: 0.32 + 0.045 * d, h: 0.7 + 0.12 * d + Math.max(0, from.y - to.y) * 0.1 };
      s.moveAt = g.time + 1.6 + Math.random() * 2.2;
      if (chaser && d > 2) scene(g, s.kind === 'toilet' ? 'Elszökött előle a vécé' : 'Elszökött előle a szék', 3.3, from.x, from.y - 0.5, chaser, { hold: 0.8, funny: true });
      sfx.chairHop(this.pan(from.x));
    }
  }
  /** Hol látszik épp a szék. */
  private where(s: Seat): Vec & { up: number } {
    const h = s.hop;
    if (!h) return { x: s.x, y: s.y, up: 0 };
    const k = Math.max(0, Math.min(1, h.t / h.dur));
    return { x: h.x + (s.x - h.x) * k, y: h.y + (s.y - h.y) * k - h.h * 4 * k * (1 - k), up: 1 };
  }
  private length() { return MUSIC[0] + Math.random() * (MUSIC[1] - MUSIC[0]); }

  /** Elhallgatott-e a zene. */
  get quiet() { return this.phase !== 'music'; }
  sits(p: Player) { return this.seats.some((s) => s.p === p); }
  /** Biztosan ül-e már (nem lehet kitúrni). */
  firm(p: Player) { return this.seats.some((s) => s.p === p && this.settled(s)); }
  private settled(s: Seat) { return this.g.time - s.at >= SETTLE; }
  /** Meglökik (dir irányba): ha már biztosan ül, csak a szék billen meg alatta. */
  holds(p: Player, dir: number) {
    const s = this.seats.find((o) => o.p === p && this.settled(o));
    if (s) { s.rock = 0.22 * dir; sfx.land(this.pan(s.x)); }
    return !!s;
  }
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
      if (g.time >= this.until || g.timeLeft <= 0) this.stop();   // lejárt az idő: ez az utolsó kör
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
      p.facing = s.f;   // a kar mozgatásától se forduljon el a széken
      if (this.phase === 'stop' && this.settled(s) && g.time - dt - s.at < SETTLE) { s.sv += 2; sfx.catch(pan(s.x)); }
    }
    if (this.phase === 'done') {
      if (g.time - this.since > REST) {
        // Újra szól a zene: a székek kidobják magukból, aki bennük maradt
        const up = this.seats.filter((s) => s.p), flung = up.find((s) => s.kind === 'throne' || s.kind === 'toilet') ?? up[0];
        for (const s of up) { const p = s.p!; p.sitting = false; p.vy = -10; p.vx = -s.f * 2.5; p.grounded = false; p.act(Math.random() < 0.5 ? 'salto' : 'cheer'); sfx.spring(pan(s.x)); }
        for (const s of this.seats) g.effects.push(new Dust(s.x, s.y - 0.1, 6, 2));
        if (flung) scene(g, flung.kind === 'throne' ? 'Lerepült a trónról' : flung.kind === 'toilet' ? 'Kilőtte a vécé' : 'Kidobta a szék', flung.kind === 'throne' || flung.kind === 'toilet' ? 3.7 : 3.3, flung.x, flung.y - 0.6, flung.p, { hold: 1, funny: true });
        this.fill(); this.go('music'); this.until = g.time + this.length();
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
      const last = this.seats.every((o) => o.p), gone = g.time - this.since, lost = l && l.p !== p && g.time - l.t < 3.5 ? l : undefined;
      const [score, label, victim, funny] = pickAngle([
        [2.2, 'Leült'], lost && (lost.by === p ? [4, 'Kitúrta a helyéről', lost.p] : [4.2, 'Lecsapott a megüresedett székre', lost.p]),
        rival && [3.6 + 0.7 * (1.4 - Math.hypot(rival.x - s.x, rival.y - s.y)) + (last ? 0.5 : 0), last ? 'Az orra elől ült az utolsóra' : 'Az orra elől ült le', rival],
        s.kind === 'throne' && [3.8, 'Trónfoglalás'], s.kind === 'toilet' && last && [4, 'A vécé is megteszi', undefined, true],
        p.landed > 13 && [4, 'Fentről huppant bele'], LIMIT - gone < 1.2 && [4.4, 'Az utolsó pillanatban'], gone < 1 && [3.5, 'Villámgyors reflex'],
        last && [3.4, 'Övé az utolsó szék'],
      ]);
      scene(g, label, score, ...at, p, { victim, funny, hold: 0.7, race: true });
      s.lost = null;
      p.sitting = true; p.invuln = 0; p.dance = 0; p.stopAct();
      p.facing = s.f; p.sitKind = s.kind === 'throne' ? 3 : s.kind === 'toilet' ? 2 : s.kind === 'arm' ? 1 : Math.random() < 0.5 ? 0 : 1;
      s.sv += 5.5; s.rock = p.vx * 0.03;
      this.jolts.set(p, p.jolts);
      g.effects.push(new Dust(s.x, s.y - 0.05, 4, 1.6));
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
    for (const s of this.seats) s.lost = null;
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
      g.effects.push(new FloatText(`+${v}`, s.x, s.y - 1.4, p.color), new Sparks(s.x, s.y - 0.6, p.color, 10, 5, 0.4));
      g.slotOf(p).src.rumble?.(0.6, 0.6, 200);
      g.slotOf(p).src.sound?.('point');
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

  /** A gépi játékos célja: zene alatt sétál, utána a legközelebbi szabad szék (ha nincs, a legközelebbi, ahonnan még ki lehet túrni valakit). */
  goalFor(p: Player): Vec {
    const g = this.g, mine = this.seats.find((s) => s.p === p);
    if (mine) return mine;
    if (this.phase === 'stop' && g.time - this.since > NOTICE) {
      const d = (s: Vec) => Math.hypot(s.x - p.x, (s.y - p.y) * 1.4), free = this.seats.filter((s) => !s.p).map((s) => ({ s, d: d(s) - (s.kind === 'throne' ? 1.5 : 0) + (g.players.some(({ p: q }) => q !== p && q.alive && d(s) > 1.5 && Math.hypot(q.x - s.x, (q.y - s.y) * 1.4) < d(s) - 1) ? 3 : 0) }));
      if (free.length) return free.reduce((a, b) => (b.d < a.d ? b : a)).s;
      const loose = this.seats.filter((s) => !this.settled(s));
      return (loose.length ? loose : this.seats).reduce((a, b) => (d(b) < d(a) ? b : a));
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
        const g = ctx.createLinearGradient(0, y - 2.6 * s, 0, y), a = y - ((o.kind === 'throne' ? 1.65 : 1.3) + 0.12 * Math.sin(time * 8)) * s;
        g.addColorStop(0, 'rgba(255,226,122,0)'); g.addColorStop(1, FREE);
        ctx.shadowBlur = 0; ctx.globalAlpha = 0.2 * k; ctx.fillStyle = g; ctx.fillRect(x - 0.42 * s, y - 2.6 * s, 0.84 * s, 2.6 * s);
        strokeStyle(ctx, FREE, s, k);
        ctx.beginPath(); ctx.moveTo(x, a - 0.45 * s); ctx.lineTo(x, a); ctx.moveTo(x - 0.16 * s, a - 0.17 * s); ctx.lineTo(x, a); ctx.lineTo(x + 0.16 * s, a - 0.17 * s); ctx.stroke();
      }
      if (!front && o.p && stop) {
        // Amíg ki lehet túrni, gyűrű telik a feje fölött; utána a pontja látszik
        const t = time - o.at, top = y - (o.kind === 'throne' ? 1.6 : 1.35) * s;
        if (t < SETTLE) { strokeStyle(ctx, o.p.color, s, 1); ctx.beginPath(); ctx.arc(x, top - 0.12 * s, 0.17 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, t / SETTLE)); ctx.stroke(); }
        else {
          ctx.fillStyle = o.p.color; ctx.textAlign = 'center'; ctx.font = `bold ${Math.round(s * 0.36 * (1 + 0.5 * Math.exp(-(t - SETTLE) * 12)))}px system-ui, sans-serif`;
          ctx.fillText(`+${pts.get(o)}`, x, top);
        }
      }
      ctx.translate(x, y - b * 0.13 * s); ctx.rotate(tilt); ctx.scale(o.f * (1 + sq * 0.6), 1 - sq);
      // Zene alatt halványabb: még nem lehet ráülni
      drawChair(ctx, o.kind, s, music ? 0.75 : 1, front, b * (o.f > 0 ? 1 : -1), stop && !o.p);
      ctx.restore();
    }
  }
  drawFront(ctx: CanvasRenderingContext2D, s: number, time: number) { this.draw(ctx, s, time, true); }
}

/** Az ülőke magassága (a rajzolt ülő figurához, render.ts SIT). */
const SEAT_H = 0.26;

/** Egy szék a (0, 0) talajpont fölé, jobbra nézve (a támla bal oldalt): világító körvonal, sötét belső; lift: melyik lábát emeli tánc
 *  közben; lit: szabad és le lehet ülni. */
function drawChair(ctx: CanvasRenderingContext2D, kind: Kind, s: number, alpha: number, front: boolean, lift: number, lit: boolean) {
  const c = COLOR[kind], h = -SEAT_H, up = (q: number) => -0.09 * Math.max(0, lift * q);
  const pen = (w: number, k = 1) => { strokeStyle(ctx, c, s, alpha * k); ctx.lineWidth = w; if (!lit) ctx.shadowBlur *= 0.4; };
  const shape = (draw: () => void, w = 0.05) => { ctx.beginPath(); draw(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fill(); ctx.globalAlpha = 0.2 * alpha; ctx.fillStyle = c; ctx.fill(); pen(w); ctx.stroke(); };
  /** Vonalláncok: [x, y, x, y, …]; k: a hátsó részek halványabbak. */
  const line = (w: number, k: number, ...ps: number[][]) => { pen(w, k); ctx.beginPath(); for (const p of ps) for (let i = 0; i < p.length; i += 2) if (i) ctx.lineTo(p[i], p[i + 1]); else ctx.moveTo(p[i], p[i + 1]); ctx.stroke(); };
  ctx.scale(s, s);
  if (front) {
    // Az ülő figura elé: a fotel karfája
    if (kind === 'arm') shape(() => ctx.roundRect(-0.22, -0.43, 0.44, 0.12, 0.06), 0.045);
  } else if (kind === 'wood') {
    line(0.05, 0.5, [-0.17, -0.84, -0.13, h, -0.13, up(1)], [0.3, h, 0.3, up(-1)]);
    line(0.035, 0.8, [-0.29, -0.76, -0.17, -0.79], [-0.28, -0.62, -0.16, -0.65], [-0.265, -0.48, -0.145, -0.51]);
    line(0.055, 1, [-0.3, -0.82, -0.24, h, -0.26, up(-1)], [0.21, h, 0.24, up(1)]);
    shape(() => ctx.roundRect(-0.27, -0.3, 0.57, 0.07, 0.03));
  } else if (kind === 'arm') {
    line(0.055, 0.7, [-0.24, -0.06, -0.27, up(1)], [0.24, -0.06, 0.27, up(-1)]);
    shape(() => { ctx.moveTo(-0.2, -0.1); ctx.lineTo(-0.36, -0.1); ctx.bezierCurveTo(-0.46, -0.5, -0.5, -0.92, -0.32, -0.95); ctx.bezierCurveTo(-0.16, -0.97, -0.14, -0.6, -0.12, -0.25); ctx.closePath(); });
    shape(() => ctx.roundRect(-0.3, -0.2, 0.6, 0.14, 0.05)); shape(() => ctx.roundRect(-0.2, -0.31, 0.5, 0.11, 0.05), 0.035);
  } else if (kind === 'office') {
    // Csillagláb kerekekkel, gázrugó, íves támla
    line(0.045, 0.8, [0, h, 0, -0.12], [-0.25, -0.07 + up(1), 0, -0.12, 0.25, -0.07 + up(-1)], [-0.1, -0.27, -0.29, -0.4]);
    pen(0.03); ctx.beginPath(); for (const [x, q] of [[-0.26, 1], [0, 0], [0.26, -1]]) { ctx.moveTo(x + 0.04, -0.045 + up(q)); ctx.arc(x, -0.045 + up(q), 0.04, 0, Math.PI * 2); } ctx.stroke();
    shape(() => { ctx.moveTo(-0.3, -0.38); ctx.quadraticCurveTo(-0.22, -0.62, -0.33, -0.92); ctx.quadraticCurveTo(-0.27, -0.97, -0.22, -0.9); ctx.quadraticCurveTo(-0.12, -0.62, -0.21, -0.38); ctx.closePath(); }, 0.045);
    shape(() => ctx.roundRect(-0.25, -0.32, 0.54, 0.09, 0.045));
  } else if (kind === 'toilet') {
    // Tartály, felhajtott tető, csésze, ülőke
    shape(() => ctx.roundRect(-0.4, -0.8, 0.17, 0.46, 0.03)); line(0.04, 1, [-0.43, -0.8, -0.2, -0.8]);
    line(0.05, 0.8, [-0.2, -0.32, -0.13, -0.74]);
    shape(() => { ctx.moveTo(-0.32, -0.27); ctx.lineTo(0.3, -0.27); ctx.bezierCurveTo(0.3, -0.1, 0.14, -0.12, 0.12, up(-1)); ctx.lineTo(-0.22, up(1)); ctx.bezierCurveTo(-0.2, -0.12, -0.33, -0.12, -0.32, -0.27); ctx.closePath(); });
    shape(() => ctx.roundRect(-0.28, -0.32, 0.61, 0.05, 0.025), 0.035);
  } else {
    // Trónus: magas, háromágú támla, gömbökkel a csúcsain
    line(0.065, 0.8, [-0.24, h, -0.27, up(1)], [0.22, h, 0.27, up(-1)]);
    shape(() => { ctx.moveTo(-0.18, -0.2); ctx.lineTo(-0.4, -0.2); ctx.lineTo(-0.44, -1.12); ctx.lineTo(-0.36, -1.02); ctx.lineTo(-0.29, -1.24); ctx.lineTo(-0.22, -1.02); ctx.lineTo(-0.13, -1.12); ctx.closePath(); });
    ctx.fillStyle = c; ctx.beginPath(); for (const [x, y] of [[-0.44, -1.15], [-0.29, -1.28], [-0.13, -1.15]]) { ctx.moveTo(x + 0.04, y); ctx.arc(x, y, 0.04, 0, Math.PI * 2); } ctx.fill();
    line(0.03, 0.6, [-0.35, -0.9, -0.31, -0.32], [-0.23, -0.9, -0.22, -0.32]);
    shape(() => ctx.roundRect(-0.3, -0.3, 0.61, 0.12, 0.04));
  }
}
