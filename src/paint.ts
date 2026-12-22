/** Festés: amerre futsz (talajon) vagy csúszol (falon), az a felület a te színed lesz, a másét átfested. Időnként
 *  festékbomba jelenik meg: aki felveszi, nagy kört fest maga körül. Aki leesik, annak egy foltja visszaszürkül.
 *  A pont a festett felület aránya (%); a beállított idő végén a legtöbb nyer. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import type { Player } from './player';
import { navFor, segAt } from './nav';
import { crossT } from './pointphys';
import { modePlay } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { sfx } from './sfx';

/** Egy festhető darab hossza; talajon ekkora körben fest a láb körül, falon a test körül. */
const CELL = 0.5, FOOT_R = 0.45, WALL_R = 0.75;
/** Festékbomba: első és köztes idő, meddig marad kint, sugár; leesésnél ekkora folt szürkül vissza. */
const BOMB_FIRST = 8, BOMB_GAP = 13, BOMB_LIFE = 15, BOMB_R = 2.6, LOSS_R = 1.8;

interface Cell { x: number; y: number; ax: number; ay: number; bx: number; by: number; wall: boolean; owner: number; /** A vonal sorszáma. */ seg: number }

export class Paint {
  cells: Cell[] = [];
  /** Festékbomba helye (null: nincs kint). */
  bomb: Vec | null = null;
  private bombAt = BOMB_FIRST;
  private count = new Map<number, number>();

  constructor(private g: Game) {
    navFor(g.world);   // a pályagráf most készüljön el, ne az első robotnál
    // Járható felületek és falak (a mennyezetek nem: oda nem lehet eljutni)
    for (const s of g.world.segs) {
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay), wall = !s.walkable;
      if (wall && Math.abs(s.nx) < 0.5) continue;
      const n = Math.max(1, Math.round(len / CELL));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, ax = s.ax + (s.bx - s.ax) * t0, ay = s.ay + (s.by - s.ay) * t0, bx = s.ax + (s.bx - s.ax) * t1, by = s.ay + (s.by - s.ay) * t1;
        const x = (ax + bx) / 2, y = (ay + by) / 2;
        // Bútor belsejében futó padlódarab (fölötte és két oldalán is tömör vonal): oda nem lehet eljutni
        if (!wall && enclosed(g, x, y - 0.3)) continue;
        this.cells.push({ x, y, ax, ay, bx, by, wall, owner: -1, seg: wall ? -1 : segAt(g.world, x, y) });
      }
    }
    for (const t of g.scores.keys()) this.count.set(t, 0);
  }

  update() {
    const g = this.g;
    for (const { p } of g.players) {
      if (!p.alive) continue;
      if (p.grounded) this.paintAround(p.x, p.y, FOOT_R, p, false);
      else if (p.wallDir) this.paintAround(p.x, p.y - 0.5, WALL_R, p, true);
    }
    // Festékbomba
    if (!this.bomb && g.time >= this.bombAt) { const q = this.bombSpot(); this.bomb = { x: q.x, y: q.y - 0.4 }; this.bombAt = g.time; sfx.respawn(this.pan(q.x)); }
    // Ha senki sem veszi fel, eltűnik, és máshol jön új
    if (this.bomb && g.time - this.bombAt > BOMB_LIFE) { this.bomb = null; this.bombAt = g.time + 2; }
    const b = this.bomb;
    if (b) for (const { p, src } of g.players) {
      if (!p.alive || Math.abs(p.x - b.x) > 0.55 || b.y < p.y - p.height - 0.3 || b.y > p.y + 0.3) continue;
      const n = this.paintAround(b.x, b.y, BOMB_R, p, null);
      g.effects.push(new Sparks(b.x, b.y, p.color, 60, 12, 0.7), new Ring(b.x, b.y, p.color), new FloatText(`Festékbomba! +${n}`, b.x, b.y - 1.4, p.color));
      g.plays.push(modePlay(g, 'paint', b.x, b.y, p));
      sfx.slam(this.pan(b.x), true);
      src.rumble?.(0.7, 0.7, 250);
      this.bomb = null; this.bombAt = g.time + BOMB_GAP;
      break;
    }
    const total = this.cells.length || 1;
    for (const [t, n] of this.count) g.scores.set(t, (100 * n) / total);
  }

  /** Befesti a pont körüli darabokat a játékos (csapata) színére; wall: csak falat / csak talajt / (null) mindkettőt.
   *  Visszaadja, hányat festett át. */
  private paintAround(x: number, y: number, r: number, p: Player, wall: boolean | null) {
    let n = 0;
    for (const c of this.cells) {
      if (c.owner === p.team || (wall !== null && c.wall !== wall) || Math.hypot(c.x - x, c.y - y) > r) continue;
      this.set(c, p.team);
      n++;
      if (wall !== null && Math.random() < 0.5) this.g.effects.push(new Sparks(c.x, c.y, p.color, 3, 3, 0.3));
    }
    return n;
  }

  private set(c: Cell, owner: number) {
    if (c.owner >= 0) this.count.set(c.owner, (this.count.get(c.owner) ?? 1) - 1);
    c.owner = owner;
    if (owner >= 0) this.count.set(owner, (this.count.get(owner) ?? 0) + 1);
  }

  /** Leesett (meghalt) a játékos: a csapata egyik foltja visszaszürkül. */
  lost(p: Player) {
    const own = this.cells.filter((c) => c.owner === p.team);
    if (!own.length) return;
    const o = own[Math.floor(Math.random() * own.length)];
    let n = 0;
    for (const c of own) if (Math.hypot(c.x - o.x, c.y - o.y) <= LOSS_R) { this.set(c, -1); n++; }
    this.g.effects.push(new Sparks(o.x, o.y, '#888888', 25, 6, 0.6), new FloatText(`−${n}`, o.x, o.y - 1, p.color));
  }

  /** Festékbomba helye: véletlen talajpont, lehetőleg nem egy játékos mellett (azt ne ingyen kapja meg). */
  private bombSpot(): Vec {
    const g = this.g, near = (q: Vec) => Math.min(Infinity, ...g.players.filter((s) => s.p.alive).map((s) => Math.hypot(s.p.x - q.x, s.p.y - q.y)));
    let best = g.world.randomFloorPoint();
    for (let i = 0; i < 12 && near(best) < 4; i++) { const q = g.world.randomFloorPoint(); if (near(q) > near(best)) best = q; }
    return best;
  }

  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }

  /** A gépi játékos célja: közeli festékbomba, különben egy közeli nem saját talajdarab, ahol nincs más játékos (hogy ne
   *  tülekedjenek egy helyen, egymás festékét átfestve). */
  private aims = new Map<Player, { c: Cell; until: number }>();
  goalFor(p: Player): Vec | null {
    const g = this.g, b = this.bomb;
    // Csak ahová innen el lehet jutni (ha épp a levegőben van, bárhová)
    const here = segAt(g.world, p.x, p.y), ok = here >= 0 ? navFor(g.world).reachable(here) : null;
    if (b && Math.hypot(b.x - p.x, b.y - p.y) < 9 && (!ok || ok.has(segAt(g.world, b.x, b.y + 0.4)))) return { x: b.x, y: b.y + 0.4 };
    const cur = this.aims.get(p);
    if (cur && cur.c.owner !== p.team && g.time < cur.until && (!ok || ok.has(cur.c.seg))) return cur.c;
    const others = g.players.filter((o) => o.p !== p && o.p.alive).map((o) => o.p);
    let best: Cell | null = null, bs = Infinity;
    for (const c of this.cells) {
      // A robot nem megy 0,8-nál közelebb a pálya széléhez: az onnan el nem érhető széli darabot ne válassza
      if (c.wall || c.owner === p.team || (ok && !ok.has(c.seg)) || c.x < 0.8 + FOOT_R * 0.5 || c.x > g.world.W - 0.8 - FOOT_R * 0.5) continue;
      const crowd = others.filter((o) => Math.hypot(o.x - c.x, o.y - c.y) < 3).length;
      const s = Math.hypot(c.x - p.x, (c.y - p.y) * 1.5) + crowd * 5 + Math.random() * 2;
      if (s < bs) { bs = s; best = c; }
    }
    if (!best) return null;
    this.aims.set(p, { c: best, until: g.time + 4 });
    return best;
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, ppu * 0.13);
    const by = new Map<number, Cell[]>();
    for (const c of this.cells) if (c.owner >= 0) (by.get(c.owner) ?? by.set(c.owner, []).get(c.owner)!).push(c);
    for (const [t, cs] of by) {
      const col = this.g.teamColor(t);
      ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = ppu * 0.15;
      ctx.beginPath();
      for (const c of cs) { ctx.moveTo(c.ax * ppu, c.ay * ppu); ctx.lineTo(c.bx * ppu, c.by * ppu); }
      ctx.stroke();
    }
    const b = this.bomb;
    if (b) {
      // Festékbomba: lüktető, színes vödör-labda
      const left = BOMB_LIFE - (time - this.bombAt);
      if (left < 3 && Math.floor(time * 8) % 2) { ctx.restore(); return; }   // eltűnés előtt villog
      const X = b.x * ppu, Y = (b.y + Math.sin(time * 4) * 0.08) * ppu, r = ppu * (0.28 + 0.03 * Math.sin(time * 9));
      const g = ctx.createRadialGradient(X - r * 0.3, Y - r * 0.3, r * 0.1, X, Y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, `hsl(${(time * 120) % 360} 100% 60%)`); g.addColorStop(1, `hsl(${(time * 120 + 120) % 360} 100% 45%)`);
      ctx.shadowColor = '#ffffff'; ctx.shadowBlur = ppu * 0.4; ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.round(ppu * 0.28)}px system-ui, sans-serif`;
      ctx.fillText('🎨', X, Y - r * 1.9);
    }
    ctx.restore();
  }
}

/** Tömör vonal zárja-e körbe a pontot (fölötte, balra és jobbra is, közelről). */
function enclosed(g: Game, x: number, y: number) {
  const hit = (dx: number, dy: number) => g.world.segs.some((o) => o.kind === 'solid' && crossT(x, y, x + dx, y + dy, o.ax, o.ay, o.bx, o.by) !== null);
  return hit(0, -6) && hit(-6, 0) && hit(6, 0);
}
