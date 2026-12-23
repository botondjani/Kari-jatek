/** A játékmódok pályaelemei: király-zóna, zászlók, láva. A szabályokat a Game alkalmazza. */
import type { Vec } from './geom';
import type { Player } from './player';
import { strokeStyle } from './render';
import { World } from './world';

// ---- Király a dombon ----
const HILL_MOVE = 25, HILL_H = 2.5;

export class Hill {
  x = 0; y = 0; hw = 1.3;
  /** Hátralévő idő, amíg odébb ugrik. */
  timer = HILL_MOVE;
  /** Melyik csapat áll benne egyedül (ő kap pontot); contested: többen vannak benne. */
  holder: number | null = null;
  contested = false;

  /** maxY: ennél lejjebb nem lehet (a láva végső szintje fölött marad). */
  constructor(private w: World, private maxY = Infinity) { this.move(); }

  /** Új hely: felülről nyitott járható ponton, lehetőleg messze az előzőtől (és a láva fölött). */
  move(pref?: (p: Vec) => number) {
    let best: Vec | null = null;
    const score = (p: Vec) => (pref ? pref(p) : Math.abs(p.x - this.x)) - (p.y > this.maxY ? 100 + p.y : 0);
    for (let i = 0; i < (pref ? 40 : 20); i++) {
      const p = this.w.randomFloorPoint();
      if (!best || score(p) > score(best)) best = p;
    }
    const p = best!, s = this.w.segs.find((s) => s.walkable && p.x >= Math.min(s.ax, s.bx) && p.x <= Math.max(s.ax, s.bx) && Math.abs(World.yAt(s, p.x) - p.y) < 0.1);
    const lo = s ? Math.min(s.ax, s.bx) : p.x - 1, hi = s ? Math.max(s.ax, s.bx) : p.x + 1;
    this.hw = Math.max(0.6, Math.min(1.3, (hi - lo) / 2));
    this.x = Math.max(lo + this.hw, Math.min(hi - this.hw, p.x));
    this.y = s ? World.yAt(s, this.x) : p.y;
    this.timer = HILL_MOVE;
  }

  contains(p: Player) { return p.alive && Math.abs(p.x - this.x) < this.hw && p.y > this.y - HILL_H && p.y < this.y + 0.3; }

  update(dt: number, players: Player[]) {
    if ((this.timer -= dt) <= 0) this.move();
    const teams = new Set(players.filter((p) => this.contains(p)).map((p) => p.team));
    this.contested = teams.size > 1;
    this.holder = teams.size === 1 ? [...teams][0] : null;
  }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number, color: string | null) {
    // Az utolsó 3 másodpercben villog: mindjárt odébb ugrik
    if (this.timer < 3 && Math.floor(time * 6) % 2) return;
    const c = this.contested ? (Math.floor(time * 8) % 2 ? '#777777' : '#ffffff') : color ?? '#d8d0ff';
    const x0 = (this.x - this.hw) * s, x1 = (this.x + this.hw) * s, y = this.y * s, top = (this.y - HILL_H) * s;
    ctx.save();
    const g = ctx.createLinearGradient(0, top, 0, y);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, c);
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = g;
    ctx.fillRect(x0, top, x1 - x0, y - top);
    strokeStyle(ctx, c, s * 1.4, 0.95);
    ctx.beginPath();
    ctx.moveTo(x0, y); ctx.lineTo(x1, y);
    ctx.moveTo(x0, y); ctx.lineTo(x0, y - s * 0.4);
    ctx.moveTo(x1, y); ctx.lineTo(x1, y - s * 0.4);
    // korona a zóna fölött
    const cx = this.x * s, cy = top - s * 0.1, w = s * 0.35, h = s * 0.25;
    ctx.moveTo(cx - w, cy); ctx.lineTo(cx + w, cy); ctx.lineTo(cx + w, cy - h);
    ctx.lineTo(cx + w / 2, cy - h * 0.45); ctx.lineTo(cx, cy - h * 1.2); ctx.lineTo(cx - w / 2, cy - h * 0.45);
    ctx.lineTo(cx - w, cy - h); ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

// ---- Zászlórablás ----
export const FLAG_RETURN = 10;

export class Flag {
  x: number; y: number;
  private vy = 0;
  carrier: Player | null = null;
  /** Mióta fekszik elejtve (ennyi után hazakerül). */
  dropped = 0;
  /** Aki elejtette: rögtön nem veheti vissza. */
  droppedBy: Player | null = null;

  constructor(readonly team: number, readonly color: string, readonly home: Vec) { this.x = home.x; this.y = home.y; }

  get atHome() { return !this.carrier && this.x === this.home.x && this.y === this.home.y; }

  reset() { this.carrier = this.droppedBy = null; this.x = this.home.x; this.y = this.home.y; this.vy = 0; this.dropped = 0; }

  drop(x: number, y: number, by: Player | null = null) { this.droppedBy = by; this.carrier = null; this.x = x; this.y = y; this.vy = 0; this.dropped = 0.001; }

  /** Ér-e hozzá a játékos (talppont a zászló tövéhez képest). */
  touches(p: Player) { return p.alive && Math.abs(p.x - this.x) < 0.6 && p.y > this.y - 1.6 && p.y < this.y + 0.6; }

  update(w: World, dt: number) {
    if (this.carrier) { this.x = this.carrier.x; this.y = this.carrier.y; return; }
    if (!this.dropped) return;
    if ((this.dropped += dt) > FLAG_RETURN) { this.reset(); return; }
    // Elejtve leesik a legközelebbi járható vonalra
    this.vy = Math.min(this.vy + 30 * dt, 15);
    const y1 = this.y + this.vy * dt;
    for (const s of w.segs) {
      if (!s.walkable || this.x < Math.min(s.ax, s.bx) || this.x > Math.max(s.ax, s.bx)) continue;
      const ly = World.yAt(s, this.x);
      if (this.y <= ly + 0.01 && y1 >= ly) { this.y = ly; this.vy = 0; return; }
    }
    this.y = y1;
    if (this.y > w.H + 1) this.reset();
  }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const c = this.carrier, dir = c ? -c.facing : 1;
    const bx = (c ? c.x - c.facing * 0.25 : this.x) * s, by = (c ? c.y - 0.6 : this.y) * s, h = (c ? 1.2 : 1.3) * s;
    ctx.save();
    // A bázis helye mindig látszik
    strokeStyle(ctx, this.color, s, this.atHome ? 0.9 : 0.35 + 0.2 * Math.sin(time * 6));
    ctx.beginPath();
    ctx.ellipse(this.home.x * s, this.home.y * s, 0.7 * s, 0.15 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    strokeStyle(ctx, this.color, s, this.dropped ? 0.5 + 0.5 * Math.sin(time * 10) : 1);
    ctx.beginPath();
    ctx.moveTo(bx, by); ctx.lineTo(bx, by - h);
    const wave = Math.sin(time * 7) * 0.06 * s;
    ctx.moveTo(bx, by - h); ctx.lineTo(bx + dir * 0.6 * s, by - h + 0.2 * s + wave); ctx.lineTo(bx, by - h + 0.45 * s);
    ctx.stroke();
    ctx.globalAlpha *= 0.45;
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.restore();
  }
}

/** Bázisok n csapatnak: egymástól minél távolabbi, felülről nyitott pontok, véletlen sorrendben
 *  (a pálya ritkán szimmetrikus, így körönként más csapat kapja a jobbik oldalt). */
/** A zászlók bázisai legalább ennyire legyenek egymástól (különben rögtön pontot lehet szerezni). */
const BASE_SEP = 4;

export function pickBases(w: World, n: number, maxY = Infinity): Vec[] {
  const all = Array.from({ length: 60 }, () => w.randomFloorPoint()).map((p) => ({ x: p.x, y: p.y + 0.05 }));
  // Láva esetén lehetőleg a végső szintje fölött; ha ott nem férnek el egymástól távol, az egész pályán
  const dry = all.filter((p) => p.y < maxY);
  if (dry.length >= Math.max(2, n)) {
    const out = spread(dry, n);
    if (out.every((p, i) => out.every((q, j) => i === j || Math.hypot(p.x - q.x, p.y - q.y) >= BASE_SEP))) return out;
  }
  return spread(all, n);
}

function spread(cands: Vec[], n: number): Vec[] {
  // Az első kettő: messze egymástól, de hasonló magasságban, hogy egyik se legyen könnyebb
  let a = cands[0], b = cands[1], best = -Infinity;
  for (const p of cands) for (const q of cands) {
    const f = Math.abs(p.x - q.x) - 2 * Math.abs(p.y - q.y);
    if (f > best) { best = f; a = p; b = q; }
  }
  const out = n === 1 ? [a] : [a, b];
  while (out.length < n) {
    out.push(cands.reduce((a, b) => {
      const d = (p: Vec) => Math.min(...out.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
      return d(b) > d(a) ? b : a;
    }));
  }
  return out.sort(() => Math.random() - 0.5);
}

// ---- Láva ----
/** „Azonnal” is csak ennyi idő után indul; ennyi idő alatt ér fel a végső szintjére. */
const LAVA_DELAY = 5, LAVA_RISE = 100;

export class Lava {
  y: number;
  /** Ide emelkedik fel; ennél lejjebb nem érdemes bázist, zónát tenni. */
  readonly end: number;
  private start: number;
  private delay: number;

  /** minutes: ennyi perc után kezd emelkedni (0: rögtön). toTop: életes játékban a végén a legmagasabb platformot is elönti
   *  (előbb-utóbb mindenki kiesik); pontos játékban a pálya félmagasságáig ér, és megáll az ott lévő platform alatt. */
  constructor(w: World, minutes: number, toTop: boolean) {
    const ys = w.segs.filter((s) => s.walkable).map((s) => Math.min(s.ay, s.by)).sort((a, b) => a - b);
    const top = ys.length ? ys[0] : w.H, bottom = ys.length ? ys[ys.length - 1] : w.H;
    this.start = this.y = w.H + 0.6;
    this.delay = Math.max(LAVA_DELAY, minutes * 60);
    if (toTop) this.end = top - 1.5;
    else {
      const mid = (top + bottom) / 2, above = ys.filter((y) => y <= mid);
      this.end = Math.min(this.start, above[above.length - 1] + 0.45);
    }
  }

  /** Ennyi másodperc múlva kezd emelkedni (negatív: már emelkedik). */
  startsIn(playTime: number) { return this.delay - playTime; }

  /** playTime: a visszaszámlálás utáni idő. */
  update(playTime: number) { this.y = this.at(playTime); }
  /** Milyen magasan áll (fog állni) akkor. */
  at(playTime: number) { return this.start + (this.end - this.start) * Math.max(0, Math.min(1, (playTime - this.delay) / LAVA_RISE)); }

  kills(p: Player) { return p.alive && p.y - 0.25 > this.y; }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const W = ctx.canvas.width, H = ctx.canvas.height, y = this.y * s;
    if (y >= H) return;
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, H);
    g.addColorStop(0, 'rgba(255, 110, 0, 0.75)');
    g.addColorStop(1, 'rgba(160, 20, 0, 0.6)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, y + Math.sin(x / (0.9 * s) + time * 2.5) * 0.08 * s);
    ctx.lineTo(W, H);
    ctx.fill();
    strokeStyle(ctx, '#ffb020', s * 1.2, 0.9);
    ctx.beginPath();
    for (let x = 0; x <= W + 20; x += 20) ctx.lineTo(x, y + Math.sin(x / (0.9 * s) + time * 2.5) * 0.08 * s);
    ctx.stroke();
    ctx.restore();
  }
}
