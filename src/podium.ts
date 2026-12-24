/** Kupaátadás: hátulról az elsőig mindenki befut és felugrik a dobogóra, dobpergés után a győztes szaltózva; reflektorok
 *  kísérik, korona és serleg ereszkedik le hozzá, a végén mindenki táncol. */
import type { Cup } from './cup';
import { faceUp } from './faces';
import { Confetti } from './fx';
import { Ring, Sparks } from './projectiles';
import { crown } from './render';
import { sfx } from './sfx';
import { type Cam, glowText, Stage, STAGE_H, type Line } from './stage';

const FLOOR = 8.7, HALF = 1.05;
/** Helyezésenként: a fok közepe és magassága (a 4. a földön áll mellette), honnan rugaszkodik el, milyen magasra (az egyenes
 *  fölé), és mennyi ideig repül. A magasság olyan, hogy a már ott állók feje fölött menjen el. */
const STEPS = [
  { x: 0, h: 2.4, from: -5, arc: 2.6, dur: 0.95 }, { x: -2.3, h: 1.6, from: -4.5, arc: 1.4, dur: 0.7 },
  { x: 2.3, h: 1.1, from: 6.2, arc: 2, dur: 0.8 }, { x: 4.9, h: 0, from: 0, arc: 0, dur: 0 },
];
const METAL = ['#ffd23b', '#d8dee8', '#e09a5a', '#8a93a6'];
/** Az első érkezés, két érkezés között eltelt idő, a dobpergés hossza, és a győzelem ünneplése a díjak előtt (mp). */
const FIRST = 1.3, GAP = 1.9, DRUM = 1.8, PARTY = 3.2;
/** A győztes landolása után: mikorra ér le a korona és a serleg; utána felváltva emeli a serleget és táncol. */
const CROWN = 0.9, TROPHY = 1.7, LIFT = 4.5, REST = 4;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };

interface Guest { i: number; step: number; at: number; name: string; color: string; place: number; total: number; jumpAt: number; hereAt: number }

export class Podium {
  private s: Stage;
  private t = 0;
  /** Érkezési sorrendben (hátulról). */
  private queue: Guest[];
  /** A győztes landolása (ekkortól ünnep). */
  private wonAt = Infinity;
  private nextBurst = 0;
  private nextDrum = 0;
  /** Reflektorok: hová világítanak éppen. */
  private lamps = [-6, -2.4, 2.4, 6].map((x) => ({ x, tx: x, ty: FLOOR, spot: true }));
  /** Vakuk a nézőtéren. */
  private flashes: { x: number; y: number; t: number }[] = [];

  constructor(cv: HTMLCanvasElement, cup: Cup) {
    const list = cup.standings, n = list.length, wide = ((cv.width / cv.height) * STAGE_H) / 2 + 3;
    const lines: Line[] = [[-wide, FLOOR, wide, FLOOR]];
    STEPS.slice(0, Math.min(3, n)).forEach(({ x, h }) => lines.push([x - HALF, FLOOR - h, x + HALF, FLOOR - h], [x - HALF, FLOOR - h, x - HALF, FLOOR], [x + HALF, FLOOR - h, x + HALF, FLOOR]));
    this.s = new Stage(cv, lines, list.map((m) => ({ name: m.name, color: m.color })));
    this.queue = list.map((m, i) => ({ i, step: i, at: FIRST + (n - 1 - i) * GAP + (i ? 0 : DRUM + (n > 1 ? 1 : 0)), name: m.name, color: m.color, place: cup.placeOf(m), total: m.total, jumpAt: 0, hereAt: Infinity })).reverse();
  }

  /** Az első kettő balról jön, a többi jobbról. */
  private dir(q: Guest) { return q.step < 2 ? 1 : -1; }
  /** A győztes landolása óta eltelt idő (előtte negatív). */
  private get won() { return this.t - this.wonAt; }

  /** Zene: induló; a dobpergéstől a győztes landolása utáni harsona végéig halkan, onnan a győzelmi zene. */
  get mood() { return this.won > 1.1 ? 'victory' : this.t > this.queue.at(-1)!.at - DRUM ? 'pause' : 'ceremony'; }
  /** Lement az ünneplés (jöhetnek a díjak). */
  get ready() { return this.won > PARTY; }

  update(dt: number) {
    const g = this.s.g, last = this.queue.at(-1)!;
    this.t += dt;
    if (this.t > last.at - DRUM && this.t < last.at && this.t > this.nextDrum) { this.nextDrum = this.t + 0.09; sfx.land(0); }
    for (const q of this.queue) {
      if (q.hereAt < Infinity) this.celebrate(q);
      else if (this.t >= q.at) this.arrive(q);
      // A többiek a kép széle fölött várnak (oldalt kint kiesésnek számítana)
      else this.s.put(q.i, this.dir(q) * -(this.s.half - 0.05), this.t + dt < q.at ? -3 : FLOOR, this.dir(q));
    }
    if (this.won > 0.4 && this.t > this.nextBurst) {
      this.nextBurst = this.t + 0.8;
      const x = this.s.half + (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 4), y = 2 + Math.random() * 3;
      if (Math.random() < 0.4) g.effects.push(new Confetti(x, y, 40, 9, 4));
      else for (const c of [METAL[0], this.queue[Math.floor(Math.random() * this.queue.length)].color]) g.effects.push(new Sparks(x, y, c, 22, 5, 1.1, 3));
    }
    this.aim(dt);
    g.step(dt);
  }

  /** Befut, és a saját fokára ugrik (a pályája ki van számolva, hogy mindig odaérjen). */
  private arrive(q: Guest) {
    const p = this.s.p[q.i], o = STEPS[q.step], dir = this.dir(q), x = this.s.x(q.i);
    if (!q.jumpAt) {
      this.s.hold(q.i, { moveX: dir });
      if (!o.dur) { if ((x - o.x) * dir >= 0) this.land(q); return; }
      if ((x - o.from) * dir < 0) return;
      q.jumpAt = this.t;
      p.jumps++; p.jumpKind = q.step ? 1 : 3;   // a győztes szaltózik
      sfx.jump(0);
    }
    this.s.hold(q.i, {});
    const k = (this.t - q.jumpAt) / o.dur;
    if (k < 1) {
      p.x = this.s.half + o.from + (o.x - o.from) * k; p.y = FLOOR - o.h * k - 4 * o.arc * k * (1 - k);
      p.vx = 0; p.vy = (-o.h - 4 * o.arc * (1 - 2 * k)) / o.dur; p.grounded = false; p.facing = dir;
    } else if (p.grounded) this.land(q);
    else { p.x = this.s.half + o.x; p.vx = 0; }
  }

  private land(q: Guest) {
    const p = this.s.p[q.i], g = this.s.g;
    q.hereAt = this.t; p.vx = 0;
    g.effects.push(new Ring(p.x, p.y, q.color), new Sparks(p.x, p.y - 0.1, METAL[q.place - 1], 16, 5, 0.5));
    if (q.step) { sfx.capture(0); g.effects.push(new Confetti(p.x, p.y - 1, 26, 9, 3)); return; }
    this.wonAt = this.t;
    sfx.fanfare();
    for (const x of [-6, 0, 6]) g.effects.push(new Confetti(this.s.half + x, x ? FLOOR : p.y - 1, 110, 19, 6));
  }

  /** Aki a helyén van, táncol; a győztes (holtversenynél mindegyik) a koronát, serleget fogadja, aztán felváltva emeli és táncol. */
  private celebrate(q: Guest) {
    const p = this.s.p[q.i], won = this.won;
    if (q.place === 1 && won >= 0) {
      if (won >= CROWN && !p.crown) { p.crown = true; sfx.pickup(0); this.s.g.effects.push(new Sparks(p.x, p.y - 1.15 - faceUp(p.face), METAL[0], 14, 3, 0.4)); }
      if (this.lifting) {
        if (!p.cheering) { p.cheering = true; p.danceKind = 11; p.danceT = 0; p.facing = 1; }
        p.dance = 99; p.vx = 0;
        this.s.hold(q.i, {});
        return;
      }
      if (p.cheering) { p.cheering = false; p.dance = 0; }
    }
    this.s.dance(q.i);
  }
  private get lifting() { return this.won < TROPHY || (this.won - TROPHY) % (LIFT + REST) < LIFT; }

  /** Reflektorok: az érkezőt követik, dobpergéskor össze-vissza pásztáznak, a végén a győztesen állnak meg. */
  private aim(dt: number) {
    const t = this.t, last = this.queue.at(-1)!, q = [...this.queue].reverse().find((x) => t >= x.at), drum = t > last.at - DRUM && t < last.at;
    this.lamps.forEach((l, i) => {
      const mid = i === 1 || i === 2, follow = !!q && !drum && (mid || t < q.hereAt);
      const x = follow ? this.s.x(q.i) : (drum ? 5.5 : 4.5) * Math.sin(t * (drum ? 4 : 0.8) + i * 1.9), y = follow ? this.s.p[q.i].y : FLOOR;
      const k = 1 - Math.exp(-dt * 9);
      l.tx += (x - l.tx) * k; l.ty += (y - l.ty) * k;
      l.spot = Math.abs(l.ty - y) < 0.25 && (!follow || this.s.p[q.i].grounded);   // fényfolt csak a földön
    });
    this.flashes = this.flashes.filter((f) => t - f.t < 0.16);
    if (Math.random() < dt * (this.won > 0 ? 9 : drum ? 5 : 1.5)) this.flashes.push({ x: (Math.random() - 0.5) * 2 * this.s.half, y: 4.6 + Math.random() * 3.6, t });
  }

  draw(ctx: CanvasRenderingContext2D) {
    const s = this.s, won = this.won, W = ctx.canvas.width, last = this.queue.at(-1)!;
    // Landolás után ráközelít a győztesre (a 4. helyezett is férjen a képbe), a díjakra visszatávolodik
    const near = smooth(won / 0.5) * (1 - smooth((won - PARTY + 0.8) / 0.8));
    const cam: Cam = { x: 0, y: STAGE_H / 2 + 0.3 * near, z: 1 + Math.min(0.45, s.half / 5.6 - 1) * near }, at = (x: number, y: number) => s.at(ctx, x, y, cam), U = s.g.world.ppu * cam.z;
    for (const f of this.flashes) { const [x, y] = at(f.x, f.y); this.star(ctx, x, y, U * 0.5 * (1 - (this.t - f.t) / 0.16), '#ffffff'); }
    this.drawSteps(ctx, at, U);
    this.drawLights(ctx, at, U);
    s.draw(ctx, cam);
    for (const q of this.queue) {
      const p = s.p[q.i], [x, y] = at(p.x - s.half, p.y), o = STEPS[q.step];
      if (q.step === 3 && q.hereAt < Infinity) glowText(ctx, q.name, x, y - (1.65 + faceUp(q.name)) * U, 3, q.color);
      if (q.place !== 1 || won < 0) continue;
      if (won < CROWN) crown(ctx, x, y - (1.15 + faceUp(q.name) + 4 * (1 - smooth(won / CROWN))) * U, 0.16 * U, METAL[0]);
      // A serleg lebegve ereszkedik a felemelt kezek közé; tánc közben mellette áll a dobogón
      const hop = 0.12 * Math.abs(Math.sin(p.danceT * Math.PI * 3)), drop = 4.5 * (1 - smooth((won - 0.5) / (TROPHY - 0.5)));
      if (this.lifting) this.drawTrophy(ctx, x, y - (1.27 + 0.6 * faceUp(q.name) + hop + drop) * U, U); else this.drawTrophy(ctx, at(o.x + 0.72, 0)[0], y, U * 0.8);
    }
    if (won > PARTY) return;
    const show = [...this.queue].reverse().find((q) => q.hereAt < Infinity), pop = (since: number, size: number) => size * (1 + 0.8 * Math.max(0, 1 - since / 0.18));
    if (won >= 0) {
      const names = this.queue.filter((q) => q.place === 1).map((q) => q.name).reverse().join(' és ');
      glowText(ctx, `${names}!`, W / 2, 0.13 * ctx.canvas.height, pop(won, Math.min(13, 130 / names.length)), names === last.name ? last.color : METAL[0], won / 0.1);
    } else if (this.t > last.at - DRUM) glowText(ctx, show?.place === 1 ? 'És a másik győztes…' : 'És a győztes…', W / 2, 0.16 * ctx.canvas.height, 9 + 0.5 * Math.sin(this.t * 25), '#ffffff');
    else if (show) {
      const since = this.t - show.hereAt;
      glowText(ctx, `${show.place}. hely: ${show.name}`, W / 2, 0.15 * ctx.canvas.height, pop(since, 9), show.color, since / 0.1);
      glowText(ctx, `${show.total} pont`, W / 2, 0.25 * ctx.canvas.height, 4.5, METAL[show.place - 1], since / 0.1);
    } else glowText(ctx, '🏆 Eredményhirdetés', W / 2, 0.16 * ctx.canvas.height, 9, METAL[0], this.t / 0.3);
  }

  /** A fokok: fémes lap, rajta a helyezés és a név; amíg üres, sötét. */
  private drawSteps(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number], U: number) {
    for (const q of this.queue) if (q.step < 3) {
      const o = STEPS[q.step], here = q.hereAt < Infinity, place = here ? q.place : q.step + 1, c = METAL[place - 1], lit = 0.25 + 0.75 * clamp((this.t - q.hereAt) / 0.2), [x, y] = at(o.x, FLOOR - o.h), h = o.h * U, w = 2 * HALF * U;
      ctx.save();
      const gr = ctx.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, c); gr.addColorStop(1, '#000');
      ctx.globalAlpha = 0.42 * lit; ctx.fillStyle = gr; ctx.fillRect(x - w / 2, y, w, h);
      // Világos perem a tetején
      ctx.globalAlpha = lit; ctx.fillStyle = ctx.shadowColor = c; ctx.shadowBlur = 0.3 * U; ctx.fillRect(x - w / 2, y, w, 0.12 * U);
      ctx.restore();
      const u = (U * STAGE_H) / ctx.canvas.height, size = Math.min(1.6 + o.h * 2.7, 8) * u;
      glowText(ctx, `${place}.`, x, y + (q.step === 2 ? 0.42 : 0.4 * o.h) * U, size, c, lit);
      if (here) glowText(ctx, q.name, x, y + (q.step === 2 ? 0.86 : 0.4 * o.h + 0.62) * U, Math.min(3.2, 30 / q.name.length) * u, q.color);
    }
  }

  private drawLights(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => [number, number], U: number) {
    const q = [...this.queue].reverse().find((x) => this.t >= x.at);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.lamps.forEach((l, i) => {
      const [x0, y0] = at(l.x, -2), [x1, y1] = at(l.tx, l.ty), color = this.won > 0 ? (i % 3 ? METAL[0] : this.queue[(i * 2 + Math.floor(this.t)) % this.queue.length].color) : q && (i % 3) ? q.color : '#8fb8ff';
      const gr = ctx.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, color); gr.addColorStop(1, '#000');
      ctx.globalAlpha = 0.3; ctx.fillStyle = gr;
      ctx.beginPath(); ctx.moveTo(x0 - 0.1 * U, y0); ctx.lineTo(x0 + 0.1 * U, y0); ctx.lineTo(x1 + 0.95 * U, y1); ctx.lineTo(x1 - 0.95 * U, y1); ctx.fill();
      if (!l.spot) return;
      ctx.globalAlpha = 0.28; ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(x1, y1, 0.95 * U, 0.14 * U, 0, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }

  /** Négyágú csillanás. */
  private star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
    ctx.save();
    ctx.fillStyle = ctx.shadowColor = color; ctx.shadowBlur = r * 0.6;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, d = i % 2 ? r * 0.14 : r; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
    ctx.fill();
    ctx.restore();
  }

  /** Arany serleg; (x, y): a talpa közepe, U: egy egység képpontban. */
  private drawTrophy(ctx: CanvasRenderingContext2D, x: number, y: number, U: number) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(U, U);
    const gr = ctx.createLinearGradient(-0.3, 0, 0.3, 0);
    gr.addColorStop(0, '#b97a10'); gr.addColorStop(0.35, '#fff2a8'); gr.addColorStop(0.6, '#ffd23b'); gr.addColorStop(1, '#a8690a');
    ctx.shadowColor = '#ffd23b'; ctx.shadowBlur = 0.35 * U;
    ctx.strokeStyle = '#ffd23b'; ctx.lineWidth = 0.055;
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * 0.27, -0.72); ctx.bezierCurveTo(d * 0.52, -0.74, d * 0.46, -0.4, d * 0.16, -0.36); ctx.stroke(); }
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(-0.3, -0.8); ctx.lineTo(0.3, -0.8); ctx.bezierCurveTo(0.29, -0.45, 0.16, -0.32, 0.05, -0.28); ctx.lineTo(0.05, -0.14); ctx.lineTo(-0.05, -0.14); ctx.lineTo(-0.05, -0.28); ctx.bezierCurveTo(-0.16, -0.32, -0.29, -0.45, -0.3, -0.8); ctx.fill();
    ctx.fillRect(-0.2, -0.14, 0.4, 0.14);
    ctx.restore();
    this.star(ctx, x - 0.13 * U, y - 0.66 * U, U * 0.24 * Math.max(0, Math.sin(this.t * 3)) ** 6, '#ffffff');
  }

  dispose() { this.s.g.dispose(); }
}
