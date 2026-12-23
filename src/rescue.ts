/** A labda (foci, kosár) ne ragadjon be: a mély gödör (két magas fal köze, pl. a kályha és a vitrin között) alja rugóként
 *  kidobja; ha pedig olyan helyre került, ahová senki sem tud odamenni, szól, hogy új kell. */
import type { Vec } from './geom';
import { navFor, segAt } from './nav';
import type { Player } from './player';
import { crossT, type Pt } from './pointphys';
import { World, type WSeg } from './world';

/** Ennél magasabb falak közül nem lehet egyszerű ugrással kijönni; ennél szélesebb már nem gödör. */
const DEEP = 2.3, WIDE = 7;
/** Ennyi ideig lehet elérhetetlen helyen; ilyen magasra repül a gödör pereme fölé; ennyire a peremen túl ér le. */
const LOST = 1.2, OVER = 2.4, PAST = 0.9;
/** Ha a gödörben van ugródeszka, a mellette guruló labda ekkora gyorsulással gurul felé (csak onnan pattan ki). */
const ROLL = 10;

/** Ennyivel lehet rosszabb az új labda helye a legjobbnál (kb. kétszer ennyi egységnyi szórás oldalra); ilyen közel nem lehet
 *  a kapukhoz, palánkokhoz. */
const SPREAD = 3.4, AWAY = 2;

interface Pit { x0: number; x1: number; /** A két perem magassága. */ top0: number; top1: number; /** Merre dobja ki. */ dir: -1 | 1; y: (x: number) => number; /** Ugródeszka a gödör alján. */ spring?: WSeg }

export class Rescue {
  private pits: Pit[] = [];
  private lost = 0;
  private flash = 0;

  /** targets: kapuk / palánkok; a gödör arra dobja ki a labdát, ahol ezektől messzebb ér le (ne dobjon gólt). */
  constructor(private w: World, targets: Vec[], private grav: number) {
    const walls = w.segs.filter((s) => s.kind === 'solid' && !s.walkable && Math.abs(s.nx) > 0.5);
    for (const s of navFor(w).segs) {
      if (!s.walkable || s.kind !== 'solid') continue;
      const x0 = Math.min(s.ax, s.bx), x1 = Math.max(s.ax, s.bx);
      if (x1 - x0 > WIDE || x1 - x0 < 1) continue;
      /** A vonal végén álló fal teteje. */
      const top = (x: number) => Math.min(Infinity, ...walls.filter((o) => { const low = o.ay > o.by ? o.ax : o.bx; return Math.abs(low - x) < 0.15 && Math.abs(Math.max(o.ay, o.by) - World.yAt(s, x)) < 0.15; }).map((o) => Math.min(o.ay, o.by)));
      const top0 = top(x0), top1 = top(x1), mid = (x0 + x1) / 2, y = World.yAt(s, mid);
      if (Math.max(top0, top1) > y - DEEP) continue;
      // Teteje van (bútor belseje): onnan nem lehet kidobni, az elérhetetlen hely
      if (w.segs.some((o) => o.kind === 'solid' && o.walkable && World.yAt(o, mid) < y - 0.5 && mid > Math.min(o.ax, o.bx) && mid < Math.max(o.ax, o.bx))) continue;
      const far = (x: number, ty: number) => Math.min(...targets.map((t) => Math.hypot(t.x - x, t.y - ty)));
      this.pits.push({ x0, x1, top0, top1, dir: far(x0 - PAST, top0) > far(x1 + PAST, top1) ? -1 : 1, y: (x) => World.yAt(s, x), spring: w.segs.find((o) => o.kind === 'spring' && o.ax > x0 - 0.1 && o.bx < x1 + 0.1 && Math.abs(o.ay - y) < 0.5) });
    }
  }

  /** Mély gödörben (vagy a szájában) van-e az x. */
  inPit(x: number) { return this.pits.some((q) => x > q.x0 - 0.3 && x < q.x1 + 0.3); }

  /** Mély gödör alján van-e (a peremeinél jóval lejjebb); ha igen, a pereme azon az oldalon, amerre toX esik. */
  rim(x: number, y: number, toX: number): Vec | null {
    const q = this.pits.find((o) => x > o.x0 - 0.1 && x < o.x1 + 0.1 && y > Math.max(o.top0, o.top1) + 0.8);
    return q ? (toX < (q.x0 + q.x1) / 2 ? { x: q.x0 - PAST, y: q.top0 } : { x: q.x1 + PAST, y: q.top1 }) : null;
  }
  /** Merre dobja ki: amerre a labda megy (vx); ha egyenesen esett le, a kapuktól távolabbi oldalra. */
  private dirOf(q: Pit, vx: number) { return Math.abs(vx) > 0.5 ? Math.sign(vx) : q.dir; }
  /** Ha az x mély gödör fölött van: ahol a gödörből kidobott labda leér (a robotok ott várják, nem mennek le érte). */
  out(x: number, vx: number): Vec | null {
    const q = this.pits.find((o) => x > o.x0 && x < o.x1);
    return q ? (this.dirOf(q, vx) < 0 ? { x: q.x0 - PAST, y: q.top0 } : { x: q.x1 + PAST, y: q.top1 }) : null;
  }

  /** Új labda lehetséges helyei: talaj fölött, nagyjából félúton a kapuk (palánkok) közt, több szinten is, ahová az összes megadott pontról (kapuk,
   *  palánkok) el lehet jutni és vissza (ne egy elérhetetlen polcra vagy a gödörbe essen). A legjobb hely és a nála csak
   *  kicsit rosszabbak: ezek közül véletlenül választ a játék. */
  starts(from: Vec[]): Vec[] {
    const w = this.w, nav = navFor(w), mid = from.reduce((a, o) => a + o.x, 0) / from.length, side = 0.36 * (Math.max(...from.map((o) => o.x)) - Math.min(...from.map((o) => o.x))), ends = from.map((o) => segAt(w, o.x, o.y));
    const reach = (a: number, b: number) => a >= 0 && b >= 0 && nav.reachable(a).has(b);
    const all: { x: number; y: number; sc: number }[] = [];
    for (const [i, s] of nav.segs.entries()) {
      if (!s.walkable || Math.abs(s.bx - s.ax) < 2) continue;
      const ok = ends.every((f) => reach(f, i) && reach(i, f));
      // Felülről nyitott pontok a vonalon (ne bútor belsejében), a végeitől kicsit beljebb
      for (let x = Math.min(s.ax, s.bx) + 1; x <= Math.max(s.ax, s.bx) - 1; x += 0.25) {
        const y = World.yAt(s, x);
        if (this.inPit(x) && this.rim(x, y - 0.1, x)) continue;   // a gödör aljára ne (a fölötte lévő polcra igen)
        if (from.some((o) => Math.hypot(o.x - x, o.y - y) < AWAY)) continue;
        if ([x - 0.8, x, x + 0.8].some((cx) => w.segs.some((o) => o.kind === 'solid' && crossT(cx, y - 0.1, cx, -1, o.ax, o.ay, o.bx, o.by) !== null))) continue;
        all.push({ x, y: Math.max(0.6, y - 1.6), sc: y * 0.25 - Math.abs(x - mid) * 0.5 - (y < w.H * 0.35 ? 10 : 0) - (ok ? 0 : 50) - (Math.abs(x - mid) > side ? 10 : 0) });   // nagyon magas polcra ne (oda nehéz feljutni), és egyik kapuhoz se legyen sokkal közelebb
      }
    }
    const best = Math.max(...all.map((q) => q.sc));
    return all.length ? all.filter((q) => q.sc > best - SPREAD).map(({ x, y }) => ({ x, y })) : [{ x: w.W / 2, y: 1 }];
  }

  /** Szabad labdára, minden lépésben. 'out': most dobta ki a gödör; 'lost': új labda kell. */
  step(b: Pt, r: number, players: Player[], dt: number, time: number): 'out' | 'lost' | null {
    this.flash = Math.max(0, this.flash - dt * 2);
    const pit = this.pits.find((q) => b.x > q.x0 && b.x < q.x1 && b.y > q.y(b.x) - r - (q.spring ? 0.3 : 0.06) && b.y < q.y(b.x) + 0.1), sp = pit?.spring;
    if (pit && sp && (b.x < Math.min(sp.ax, sp.bx) - r / 2 || b.x > Math.max(sp.ax, sp.bx) + r / 2)) {
      // Az ugródeszka mellett nem pattan fel, csak odagurul
      b.px -= Math.sign((sp.ax + sp.bx) / 2 - b.x) * ROLL * dt * dt;
      this.lost = 0;
      return null;
    }
    if (pit) {
      // Olyan magasra, hogy a perem fölött már szabadon átérjen; ha a fal tövében van, a másik oldalra vagy a gödör közepe felé pattan
      const q = Math.sqrt(2 * this.grav * OVER), dir = this.dirOf(pit, (b.x - b.px) / dt);
      const jump = (d: number) => {
        const vy = Math.sqrt(2 * this.grav * (b.y - (d < 0 ? pit.top0 : pit.top1) + r + OVER)), up = (vy - q) / this.grav, down = (vy + q) / this.grav;
        const wall = d < 0 ? b.x - pit.x0 : pit.x1 - b.x, vx = (wall + PAST) / down;
        return { vy, v: vx * d, ok: vx * up < wall - r - 0.05, T: up + down };
      };
      const one = jump(dir), two = jump(-dir), { vy, v } = one.ok ? one : two.ok ? two : { vy: one.vy, v: ((pit.x0 + pit.x1) / 2 - b.x) / one.T };
      b.px = b.x - v * dt; b.py = b.y + vy * dt;
      this.flash = 1; this.lost = 0;
      if (pit.spring) pit.spring.hitAt = time;
      return 'out';
    }
    // El tud-e jutni oda valaki? (Aki épp a levegőben van, arról nem tudni.)
    const nav = navFor(this.w), at = segAt(this.w, b.x, b.y + r), from = at < 0 ? [] : players.filter((p) => p.alive && p.grounded).map((p) => segAt(this.w, p.x, p.y)).filter((i) => i >= 0);
    if (!from.length || from.some((i) => nav.reachable(i).has(at))) { if (at >= 0) this.lost = 0; return null; }
    if ((this.lost += dt) < LOST) return null;
    this.lost = 0;
    return 'lost';
  }

  /** A gödör alján felfelé futó nyilak: innen kirepül a labda. */
  draw(ctx: CanvasRenderingContext2D, s: number, time: number, color: string) {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, 0.06 * s); ctx.lineCap = ctx.lineJoin = 'round';
    for (const q of this.pits) if (!q.spring) for (let k = 0; k < 3; k++) {
      const x = (q.x0 + q.x1) / 2, y = q.y(x) - 0.15 - 0.22 * k, w = 0.28;
      ctx.globalAlpha = Math.min(1, 0.25 + 0.3 * Math.max(0, Math.sin(time * 5 - k * 1.1)) + 0.6 * this.flash);
      ctx.beginPath(); ctx.moveTo((x - w) * s, y * s); ctx.lineTo(x * s, (y - 0.17) * s); ctx.lineTo((x + w) * s, y * s); ctx.stroke();
    }
    ctx.restore();
  }
}
