/** Fagyos fogócska: mindenki sorban egy-egy rövid ideig a fogó. Akit megérint, megfagy; a többiek érintéssel kiolvasztják (vagy
 *  pár másodperc után magától felenged). Pont jár a fagyasztásért, a kiolvasztásért, és annak, aki a végéig megúszta. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import type { Player } from './player';
import { modePlay } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { strokeStyle } from './render';
import { sfx } from './sfx';

/** Egy fogó ideje; az elején ennyi ideig áll, amíg a többiek szétszaladnak; szünet a következő fogóig. */
const TURN = 20, HEAD = 1.8, REST = 2;
/** Ennyi idő után magától felenged (2, 3 és több játékosnál: ketten nincs, aki kiolvassza, ott gyorsan); ennyi időnek el kell telnie, mire kiolvasztható; utána ennyi ideig nem fagyasztható újra. */
const THAW = [2, 5, 8], SET = 0.5, SAFE = 2.5;
/** Fagyasztás után a fogó ennyi ideig nem fagyaszthat újra (a többiek elszaladhatnak). */
const COOL = 1.2;
/** Érintés: ennyire kell közel érni. */
const TOUCH = { DX: 0.6, DY: 1 };
const ICE = '#a8e4ff';

export class Freeze {
  catcher: Player | null = null;
  /** Mikor kezdődött a mostani fogó ideje. */
  since = 0;
  /** Ki mióta fagyott. */
  readonly frozen = new Map<Player, number>();
  private safe = new Map<Player, number>();
  /** Leesett: fagyva jön vissza (ne legyen menekülés). */
  private fell = new Set<Player>();
  private nextAt = 3;   // visszaszámlálás után
  private turn: number;
  private coolUntil = 0;
  private melt: number;
  private spots: Vec[];

  constructor(private g: Game) {
    this.melt = THAW[Math.max(0, Math.min(2, g.players.length - 2))];
    this.turn = Math.floor(Math.random() * g.players.length);
    this.spots = Array.from({ length: 16 }, () => g.world.randomFloorPoint());
  }

  /** Nem mozoghat: fagyott, vagy a fogó, amíg a többiek szétszaladnak. */
  holds(p: Player) { return this.frozen.has(p) || (p === this.catcher && this.g.time - this.since < HEAD); }
  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }

  update() {
    const g = this.g, c = this.catcher;
    if (!c) { if (g.time >= this.nextAt) this.begin(); return; }
    const runners = g.players.filter((s) => s.p !== c), near = (a: Player, b: Player) => Math.abs(a.x - b.x) < TOUCH.DX && Math.abs(a.y - b.y) < TOUCH.DY, near2 = (a: Player, b: Player) => a.alive && Math.hypot(a.x - b.x, a.y - b.y) < 2.5;
    for (const { p, src } of runners) {
      if (!p.alive) { this.frozen.delete(p); this.fell.add(p); continue; }
      if (this.fell.delete(p)) this.freeze(p);
      const at = this.frozen.get(p);
      if (at !== undefined) {
        p.frost = 1.4;   // kicsit jégkék (de látszik, ki az), és messzebbre csúszik, ha meglökik
        const by = g.time - at > SET ? runners.find((s) => s.p !== p && s.p.alive && !this.frozen.has(s.p) && near(s.p, p)) : undefined;
        if (!by && g.time - at < this.melt) continue;
        this.thaw(p);
        this.safe.set(p, g.time + SAFE);
        // Jelenet: ha a fogó orra előtt mentette ki
        if (by) { this.point(by.p, 1); if (near2(c, p)) g.plays.push(modePlay(g, 'thaw', p.x, p.y - 0.5, by.p)); by.src.rumble?.(0.4, 0.5, 120); }
      } else if (c.alive && !this.holds(c) && g.time > this.coolUntil && g.time > (this.safe.get(p) ?? 0) && near(c, p)) {
        this.freeze(p);
        this.coolUntil = g.time + COOL;
        this.point(c, 1);
        src.rumble?.(0.8, 0.8, 250);
        g.slotOf(c).src.rumble?.(0.4, 0.5, 120);
      }
    }
    if (runners.length > 1 && runners.every((s) => this.frozen.has(s.p) || this.fell.has(s.p))) {
      // Mindenkit megfagyasztott: egy ráadás pont, és jön a következő
      this.point(c, 1);
      g.effects.push(new FloatText('Mind megfagyott!', c.x, c.y - 2, ICE));
      g.plays.push(modePlay(g, 'freeze', c.x, c.y - 0.5, c));
      this.end();
    } else if (g.time - this.since > HEAD + TURN) {
      for (const { p } of runners) if (p.alive && !this.frozen.has(p)) this.point(p, 1);
      this.end();
    }
  }

  private begin() {
    const g = this.g;
    this.catcher = g.players[this.turn++ % g.players.length].p;
    this.since = g.time;
    this.fell.clear(); this.safe.clear();
    this.catcher.dance = 0;
    g.effects.push(new Ring(this.catcher.x, this.catcher.y - 0.5, ICE));
    g.slotOf(this.catcher).src.rumble?.(0.8, 0.8, 300);
    sfx.siren();
  }

  private end() {
    for (const p of [...this.frozen.keys()]) this.thaw(p);
    this.catcher = null;
    this.nextAt = this.g.time + REST;
  }

  private point(p: Player, n: number) {
    const g = this.g;
    g.addScore(p.team, n);
    g.lastScore = { t: g.time, x: p.x, y: p.y - 0.5 };
    g.effects.push(new FloatText(`+${n}`, p.x, p.y - 1.5, p.color));
    sfx.score(this.pan(p.x));
  }

  private freeze(p: Player) {
    this.frozen.set(p, this.g.time);
    p.stopAct(); p.dance = p.tackle = p.invuln = 0;
    this.g.effects.push(new Ring(p.x, p.y - 0.5, ICE), new Sparks(p.x, p.y - 0.5, ICE, 18, 6, 0.4));
    sfx.snowHit(this.pan(p.x));
  }

  private thaw(p: Player) {
    this.frozen.delete(p);
    p.frost = 0;
    this.g.effects.push(new Sparks(p.x, p.y - 0.5, ICE, 30, 9, 0.5));
    sfx.clang(this.pan(p.x));
  }

  /** A gépi játékos célja: a fogó a legközelebbit üldözi; a többi kiolvaszt, ha hamarabb odaér, mint a fogó, különben menekül. */
  goalFor(p: Player): Vec | null {
    const c = this.catcher, g = this.g, d = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.4);
    const others = g.players.map((s) => s.p).filter((q) => q !== p && q !== c && q.alive);
    if (!c) return null;
    if (c === p) return others.filter((q) => !this.frozen.has(q) && g.time > (this.safe.get(q) ?? 0) - 0.5).sort((a, b) => d(a, p) - d(b, p))[0] ?? null;
    const ice = others.filter((q) => this.frozen.has(q) && d(q, c) > Math.min(3, d(q, p))).sort((a, b) => d(a, p) - d(b, p))[0];
    if (ice) return ice;
    // A fogótól messze, de ne rajta keresztül
    const sc = (s: Vec) => Math.min(9, d(s, c)) - 0.35 * d(s, p) - (Math.sign(s.x - p.x) === Math.sign(c.x - p.x) && Math.abs(s.x - p.x) > Math.abs(c.x - p.x) ? 4 : 0) - (g.lava && s.y > g.lava.y - 2 ? 50 : 0);
    return this.spots.reduce((a, b) => (sc(b) > sc(a) ? b : a));
  }

  /** Jégtömb a fagyottakon; a fogó fölött forgó hópehely, körülötte a hátralévő ideje. */
  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    ctx.save();
    for (const [p, at] of this.frozen) {
      if (!p.alive || p.cheering) continue;
      const k = p.mods.scale, w = 0.42 * k * s, h = (p.height + 0.18) * s, x = p.x * s, left = this.melt - (time - at);
      const X = x + (left < 1.5 ? Math.sin(time * 60) * 0.02 * s : 0), y = p.y * s, r = 0.1 * s;   // olvadás előtt remeg
      ctx.shadowBlur = 0; ctx.fillStyle = ICE; ctx.globalAlpha = 0.3;
      ctx.beginPath(); ctx.moveTo(X - w, y); ctx.lineTo(X - w * 0.94, y - h + r); ctx.lineTo(X - w * 0.94 + r, y - h); ctx.lineTo(X + w * 0.92 - r, y - h); ctx.lineTo(X + w * 0.92, y - h + r); ctx.lineTo(X + w, y); ctx.closePath(); ctx.fill();
      strokeStyle(ctx, '#dff6ff', s * 0.7, 0.95); ctx.stroke();
      // Csillanások
      ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.moveTo(X - w * 0.65, y - h * 0.62); ctx.lineTo(X - w * 0.3, y - h * 0.88); ctx.moveTo(X - w * 0.62, y - h * 0.42); ctx.lineTo(X - w * 0.42, y - h * 0.56); ctx.moveTo(X + w * 0.4, y - h * 0.12); ctx.lineTo(X + w * 0.7, y - h * 0.32); ctx.stroke();
    }
    const c = this.catcher;
    if (c?.alive) {
      const x = c.x * s, y = (c.y - 1.62 * c.mods.scale - c.mods.head) * s, r = 0.2 * s, k = Math.max(0, Math.min(1, 1 - (time - this.since - HEAD) / TURN));
      // Hideg fény a fogó körül
      const cy = (c.y - 0.55) * s, g = ctx.createRadialGradient(x, cy, 0.1 * s, x, cy, 0.95 * s);
      g.addColorStop(0, 'rgba(120,215,255,0.55)'); g.addColorStop(1, 'rgba(120,215,255,0)');
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 7); ctx.shadowBlur = 0; ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, cy, 0.95 * s, 0, Math.PI * 2); ctx.fill();
      strokeStyle(ctx, '#ffffff', s * 0.75, 1); ctx.shadowColor = ICE;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = time * 1.2 + (i * Math.PI) / 3, ux = Math.cos(a), uy = Math.sin(a);
        ctx.moveTo(x, y); ctx.lineTo(x + ux * r, y + uy * r);
        for (const e of [-0.5, 0.5]) { ctx.moveTo(x + ux * r * 0.6, y + uy * r * 0.6); ctx.lineTo(x + Math.cos(a + e) * r * 0.95, y + Math.sin(a + e) * r * 0.95); }
      }
      ctx.stroke();
      strokeStyle(ctx, ICE, s * 0.75, 0.9);
      ctx.beginPath(); ctx.arc(x, y, r * 1.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
    }
    ctx.restore();
  }
}
