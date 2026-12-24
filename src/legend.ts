import { crossT } from './pointphys';
import type { Player } from './player';
import { P } from './player';
import type { LegendKind } from './weapons';
import { World } from './world';

/** Ultraritka különleges fegyverek: a meccs vége felé legfeljebb kétszer hozza helikopter. Aki felveszi, eldobja:
 *  ahol a jeladó földet ér, ott csap le (a dobót nem éri). color: a jeladó és a fegyver színe. */
export const LEGENDS: Record<LegendKind, { name: string; hint: string; dur: number; color: string }> = {
  meteor: { name: '☄️ Armageddon!', hint: 'Meteoreső! Mozogj, és fuss az óriásmeteor elől!', dur: 6.5, color: '#ff8a3a' },
  storm: { name: '⚡ Villámvihar!', hint: 'A villámok követnek! Válts irányt, mielőtt lecsapnak!', dur: 6, color: '#9fd0ff' },
  hole: { name: '🌀 Fekete lyuk!', hint: 'Mindent beszív! Fuss előle!', dur: 5, color: '#c080ff' },
};

/** Eldobott jeladó: ívben repül, ahol vonalat vagy játékost ér (vagy ha letelt az ideje), ott indul a csapás. */
export class Beacon {
  dead = false;
  private age = 0;
  constructor(readonly owner: Player, readonly kind: LegendKind, public x: number, public y: number, public vx: number, public vy: number) {}

  /** Mozgatás; ha földet ért, a helye. */
  update(w: World, dt: number, players: Player[]): { x: number; y: number } | null {
    this.vy += 25 * dt;
    const x1 = this.x + this.vx * dt, y1 = this.y + this.vy * dt;
    let t = 1;
    for (const s of w.segs) { const c = crossT(this.x, this.y, x1, y1, s.ax, s.ay, s.bx, s.by); if (c !== null && c < t) t = c; }
    this.x += (x1 - this.x) * t * 0.98; this.y += (y1 - this.y) * t * 0.98;
    const hitP = players.some((q) => q.alive && Math.abs(q.x - this.x) < P.R + 0.2 && this.y > q.y - q.height && this.y < q.y);
    if (t < 1 || hitP || (this.age += dt) > 2.5 || this.y > w.H + 1 || this.x < -1 || this.x > w.W + 1) {
      this.dead = true;
      return { x: Math.max(0, Math.min(w.W, this.x)), y: Math.min(this.y, w.H) };
    }
    return null;
  }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const c = LEGENDS[this.kind].color, r = (0.13 + 0.03 * Math.sin(time * 20)) * s;
    ctx.save();
    ctx.fillStyle = ctx.shadowColor = c; ctx.shadowBlur = 0.4 * s;
    ctx.beginPath(); ctx.arc(this.x * s, this.y * s, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(this.x * s, this.y * s, r * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

const HELI = { Y: 1.5, V: 4.5, LOWER: 1.3 };
const GOLD = 0.6;

/** Arany láda: kötélen ereszkedik a helikopterből, a vonalakon (átjárhatón is) megáll. */
export class GoldCrate {
  landed = false;
  taken = false;
  age = 0;
  constructor(public x: number, public y: number) {}   // y = a láda alja
  get cx() { return this.x; }
  get cy() { return this.y - GOLD / 2; }

  /** Lefelé ereszti; true, ha most ért le. */
  lower(w: World, dy: number) {
    if (this.landed) return false;
    const y0 = this.y, y1 = y0 + dy;
    for (const s of w.segs) {
      if (!s.walkable || this.x < Math.min(s.ax, s.bx) || this.x > Math.max(s.ax, s.bx)) continue;
      const ly = World.yAt(s, this.x);
      if (y0 <= ly + 0.01 && y1 >= ly) { this.y = ly; this.landed = true; return true; }
    }
    this.y = y1;
    return false;
  }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const x = this.x * s, y = this.y * s, h = GOLD * s, pulse = 0.6 + 0.4 * Math.sin(time * 4);
    ctx.save();
    // Fénysugár fölötte (lerakva), körülötte csillogás
    if (this.landed) {
      const g = ctx.createLinearGradient(0, y - 6 * s, 0, y);
      g.addColorStop(0, 'rgba(255,215,90,0)'); g.addColorStop(1, `rgba(255,215,90,${0.25 * pulse})`);
      ctx.fillStyle = g; ctx.fillRect(x - h * 0.6, y - 6 * s, h * 1.2, 6 * s);
    }
    ctx.globalAlpha = 0.5 * pulse; ctx.fillStyle = '#ffd75a'; ctx.shadowColor = '#ffd75a'; ctx.shadowBlur = 0.8 * s;
    ctx.beginPath(); ctx.arc(x, y - h / 2, h * 0.95, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.shadowBlur = 0.4 * s;
    ctx.fillStyle = '#5a3e08'; ctx.fillRect(x - h / 2, y - h, h, h);
    ctx.strokeStyle = '#ffe48a'; ctx.lineWidth = Math.max(2, 0.06 * s); ctx.strokeRect(x - h / 2, y - h, h, h);
    ctx.fillStyle = '#ffe48a'; ctx.font = `bold ${Math.round(h * 0.75)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', x, y - h / 2);
    // Csillagszórás
    for (let i = 0; i < 5; i++) {
      const a = time * 1.3 + i * 1.26, r = h * (0.9 + 0.25 * Math.sin(time * 3 + i));
      const k = (Math.sin(time * 6 + i * 2) + 1) / 2;
      ctx.globalAlpha = k; ctx.fillRect(x + Math.cos(a) * r - 0.03 * s, y - h / 2 + Math.sin(a) * r - 0.03 * s, 0.06 * s, 0.06 * s);
    }
    ctx.restore();
  }
}

/** Helikopter: lassan berepül, a cél fölött lebegve kötélen leereszti az arany ládát, aztán elrepül. */
export class Heli {
  x: number;
  readonly y = HELI.Y;
  state: 'in' | 'lower' | 'out' = 'in';
  readonly crate: GoldCrate;
  private dir: number;
  private rope = 0;

  constructor(w: World, private tx: number) {
    this.dir = tx < w.W / 2 ? 1 : -1;
    this.x = this.dir > 0 ? -3 : w.W + 3;
    this.crate = new GoldCrate(this.x, this.y + 0.9 + GOLD);
  }

  /** true: a láda most ért le. */
  update(w: World, dt: number) {
    let landed = false;
    if (this.state === 'in') {
      const d = this.tx - this.x;
      // A cél előtt lelassít
      this.x += Math.sign(d) * Math.min(Math.abs(d), HELI.V * Math.min(1, 0.25 + Math.abs(d) / 3) * dt);
      if (Math.abs(d) < 0.02) this.state = 'lower';
    } else if (this.state === 'lower') {
      if (this.crate.taken) this.state = 'out';
      else { landed = this.crate.lower(w, HELI.LOWER * dt); if (landed) this.state = 'out'; }
      if (this.crate.y > w.H + 1) { this.crate.taken = true; this.state = 'out'; }
    } else this.x += this.dir * HELI.V * 1.4 * dt;
    // Amíg rajta lóg, a kötél a ládáig ér; utána felhúzza
    if (!this.crate.landed && !this.crate.taken) { this.crate.x = this.x; this.rope = this.crate.y - GOLD - this.y - 0.3; }
    else this.rope = Math.max(0, this.rope - 3 * dt);
    return landed;
  }

  gone(w: World) { return this.state === 'out' && (this.x < -4 || this.x > w.W + 4); }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const d = this.dir, bob = Math.sin(time * 2.2) * 0.06, tilt = this.state === 'lower' ? 0 : 0.12 * d;
    const X = (u: number) => u * s, Y = (v: number) => v * s;
    ctx.save();
    // Kötél a ládáig
    if (this.rope > 0.01) {
      ctx.strokeStyle = '#e8d8a8'; ctx.lineWidth = Math.max(1.5, 0.03 * s);
      ctx.beginPath(); ctx.moveTo(this.x * s, (this.y + 0.3 + bob) * s); ctx.lineTo(this.x * s, (this.y + 0.3 + bob + this.rope) * s); ctx.stroke();
    }
    ctx.translate(this.x * s, (this.y + bob) * s); ctx.rotate(tilt); ctx.scale(d, 1);
    ctx.lineCap = ctx.lineJoin = 'round';
    // Farok és farokrotor
    ctx.strokeStyle = ctx.shadowColor = '#ffd75a'; ctx.shadowBlur = 0.15 * s; ctx.lineWidth = Math.max(2, 0.07 * s);
    ctx.beginPath(); ctx.moveTo(X(-0.4), Y(-0.05)); ctx.lineTo(X(-1.5), Y(-0.15)); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, 0.03 * s); ctx.globalAlpha = 0.6;
    const tr = Math.sin(time * 50) * 0.28;
    ctx.beginPath(); ctx.moveTo(X(-1.5), Y(-0.15 - tr)); ctx.lineTo(X(-1.5), Y(-0.15 + tr)); ctx.stroke();
    ctx.globalAlpha = 1;
    // Törzs: arany-fekete, nagy üvegfülke
    ctx.beginPath(); ctx.ellipse(0, 0, 0.62 * s, 0.32 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#2a2206'; ctx.fill();
    ctx.strokeStyle = ctx.shadowColor = '#ffd75a'; ctx.lineWidth = Math.max(2, 0.05 * s); ctx.stroke();
    ctx.fillStyle = ctx.shadowColor = '#9fe8ff';
    ctx.beginPath(); ctx.ellipse(X(0.28), Y(-0.04), 0.24 * s, 0.17 * s, 0, -Math.PI / 2, Math.PI / 2); ctx.fill();
    // Talpak
    ctx.strokeStyle = '#ffd75a'; ctx.lineWidth = Math.max(1.5, 0.035 * s);
    ctx.beginPath();
    ctx.moveTo(X(-0.3), Y(0.3)); ctx.lineTo(X(-0.35), Y(0.42)); ctx.moveTo(X(0.3), Y(0.3)); ctx.lineTo(X(0.35), Y(0.42));
    ctx.moveTo(X(-0.6), Y(0.42)); ctx.lineTo(X(0.6), Y(0.42)); ctx.stroke();
    // Főrotor: elmosódott sáv és egy villanó lapát
    ctx.beginPath(); ctx.moveTo(0, Y(-0.32)); ctx.lineTo(0, Y(-0.45)); ctx.stroke();
    ctx.strokeStyle = ctx.shadowColor = '#ffffff';
    ctx.globalAlpha = 0.3; ctx.lineWidth = Math.max(2, 0.05 * s);
    ctx.beginPath(); ctx.ellipse(0, Y(-0.47), 1.3 * s, 0.05 * s, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = Math.max(2, 0.04 * s);
    const r = Math.cos(time * 30) * 1.3;
    ctx.beginPath(); ctx.moveTo(X(-r), Y(-0.47)); ctx.lineTo(X(r), Y(-0.47)); ctx.stroke();
    ctx.restore();
  }
}

/** Meteor: ferdén zuhan, az első vonalba (vagy játékosba) csapódva felrobban; big: nagyobb, és nagyobbat robban. */
export class Meteor {
  dead = false;
  constructor(readonly owner: Player, public x: number, public y: number, public vx: number, public vy: number, readonly big = false) {}

  /** Mozgatás; ha becsapódott, a helye. */
  update(w: World, dt: number, players: Player[]): { x: number; y: number } | null {
    const x1 = this.x + this.vx * dt, y1 = this.y + this.vy * dt;
    let t = 1;
    for (const s of w.segs) { const c = crossT(this.x, this.y, x1, y1, s.ax, s.ay, s.bx, s.by); if (c !== null && c < t) t = c; }
    let hx = this.x + (x1 - this.x) * t, hy = this.y + (y1 - this.y) * t;
    for (const q of players) {
      if (!q.alive) continue;
      // Egyszerű közelítés: a mozgás végpontja a test közelében
      if (Math.abs(q.x - hx) < P.R + 0.25 && hy > q.y - q.height && hy < q.y + 0.1) { t = 0; hx = q.x; hy = Math.max(hy, q.y - q.height); break; }
    }
    this.x = hx; this.y = hy;
    if (t < 1) { this.dead = true; return { x: hx, y: hy }; }
    if (this.y > w.H + 2) this.dead = true;
    return null;
  }

  draw(ctx: CanvasRenderingContext2D, s: number) {
    const m = Math.hypot(this.vx, this.vy), ux = this.vx / m, uy = this.vy / m;
    if (this.big) { fireball(ctx, s, this.x, this.y, 0.38, ux, uy); return; }
    // Csóva: két áttetsző vonal (színátmenet és elmosás nélkül, hogy sok meteor se lassítson)
    ctx.save();
    ctx.lineCap = 'round'; ctx.strokeStyle = '#ff7a2a';
    ctx.globalAlpha = 0.35; ctx.lineWidth = 0.24 * s;
    ctx.beginPath(); ctx.moveTo(this.x * s, this.y * s); ctx.lineTo((this.x - ux * 1.6) * s, (this.y - uy * 1.6) * s); ctx.stroke();
    ctx.globalAlpha = 0.8; ctx.lineWidth = 0.12 * s;
    ctx.beginPath(); ctx.moveTo(this.x * s, this.y * s); ctx.lineTo((this.x - ux * 0.8) * s, (this.y - uy * 0.8) * s); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = '#fff0c0';
    ctx.beginPath(); ctx.arc(this.x * s, this.y * s, 0.15 * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/** Izzó kőgolyó lángcsóvával; (ux, uy): merre repül. */
function fireball(ctx: CanvasRenderingContext2D, s: number, x: number, y: number, r: number, ux: number, uy: number) {
  ctx.save();
  ctx.translate(x * s, y * s); ctx.rotate(Math.atan2(uy, ux));   // +x: előre
  const R = r * s;
  for (const [len, w, c, a] of [[7, 1.1, '#d83a10', 0.35], [5, 0.85, '#ff7a2a', 0.5], [3.2, 0.6, '#ffd070', 0.7]] as const) {
    ctx.globalAlpha = a; ctx.fillStyle = c;
    ctx.beginPath(); ctx.moveTo(0.3 * R, -w * R);
    ctx.quadraticCurveTo(-len * 0.4 * R, -w * R * (0.8 + 0.3 * Math.random()), -len * R * (0.85 + 0.3 * Math.random()), (Math.random() - 0.5) * R * 0.6);
    ctx.quadraticCurveTo(-len * 0.4 * R, w * R * (0.8 + 0.3 * Math.random()), 0.3 * R, w * R);
    ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.shadowColor = '#ff8a30'; ctx.shadowBlur = 0.6 * R;
  ctx.fillStyle = '#ffb040'; ctx.beginPath(); ctx.arc(0, 0, R * 1.1, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#5a2a1c'; ctx.beginPath(); ctx.arc(-0.08 * R, 0, R * 0.92, 0, Math.PI * 2); ctx.fill();
  // Kráterek és izzó repedések
  ctx.fillStyle = '#3c1a12';
  for (const [cx, cy, cr] of [[-0.35, -0.35, 0.22], [0.2, 0.3, 0.26], [-0.45, 0.4, 0.14]]) { ctx.beginPath(); ctx.arc(cx * R, cy * R, cr * R, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = '#ff9a3a'; ctx.lineWidth = Math.max(1, 0.09 * R); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0.7 * R, -0.3 * R); ctx.lineTo(0.25 * R, -0.12 * R); ctx.lineTo(0.05 * R, -0.45 * R);
  ctx.moveTo(0.25 * R, -0.12 * R); ctx.lineTo(-0.1 * R, 0.1 * R); ctx.lineTo(-0.2 * R, 0.6 * R); ctx.stroke();
  ctx.restore();
}

/** Az Armageddon óriásmeteorja: DUR mp alatt ér a célpontjába, addig egyre szűkülő jel mutatja, hová csapódik. */
export const COMET = { DUR: 1.7, R: 5.2, DMG: 95, SIZE: 1.05 };
export class Comet {
  private t = 0;
  private side = Math.random() < 0.5 ? 1 : -1;
  constructor(readonly owner: Player, readonly tx: number, readonly ty: number) {}
  private get k() { return Math.min(1, this.t / COMET.DUR) ** 1.7; }
  get x() { return this.tx + this.side * 9 * (1 - this.k); }
  get y() { return this.ty - (this.ty + 4) * (1 - this.k); }
  /** true: most csapódik be. */
  update(dt: number) { return (this.t += dt) >= COMET.DUR; }
  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const k = this.t / COMET.DUR, x = this.tx * s, y = this.ty * s;
    ctx.save();
    ctx.globalAlpha = 0.12 + 0.1 * k; ctx.fillStyle = '#ff4020';
    ctx.beginPath(); ctx.arc(x, y, COMET.R * 0.8 * s, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * (10 + 14 * k)); ctx.strokeStyle = '#ff6030'; ctx.lineWidth = Math.max(2, 0.07 * s);
    ctx.setLineDash([0.35 * s, 0.22 * s]);
    ctx.beginPath(); ctx.arc(x, y, COMET.R * 0.8 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(x, y, COMET.R * 0.8 * (1 - k) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    const d = Math.hypot(9, this.ty + 4);
    fireball(ctx, s, this.x, this.y, COMET.SIZE, (-this.side * 9) / d, (this.ty + 4) / d);
  }
}

/** Ahol a fentről függőlegesen lecsapó villám először tömör vonalat ér x-nél (az átjárható polcokon átcsap); ha nincs, a kép alja. */
export function boltEnd(w: World, x: number) {
  let t = 1;
  for (const s of w.segs) { if (s.kind === 'oneway') continue; const c = crossT(x, -1, x, w.H + 2, s.ax, s.ay, s.bx, s.by); if (c !== null && c < t) t = c; }
  return Math.min(w.H, -1 + (w.H + 3) * t);
}

/** Villám: előbb figyelmeztető jel (WARN mp), aztán lecsap x-nél; HALF félszélességben sebez. on: akit követ; az utolsó LOCK mp-ben
 *  már nem mozdul (oda céloz, ahol a mostani irányába futva lenne). Akit eltalál, arról CHAIN távolságig átugrik a többiekre. */
export interface Bolt { t: number; x: number; owner: Player; on?: Player }
export const BOLT = { WARN: 0.95, LOCK: 0.32, DMG: 55, HALF: 0.8, CHAIN: 3.5, CHAIN_DMG: 22 };

/** A villám figyelmeztetése: villódzó célkereszt és szaggatott vonal az égből. */
export function drawBoltWarning(ctx: CanvasRenderingContext2D, s: number, b: Bolt, y: number, time: number) {
  const k = 1 - b.t / BOLT.WARN, locked = b.t < BOLT.LOCK, on = locked || Math.floor(time * (6 + 14 * k)) % 2 === 0;
  ctx.save();
  if (locked) { ctx.globalAlpha = 0.22; ctx.fillStyle = '#9fd0ff'; ctx.fillRect((b.x - BOLT.HALF) * s, 0, BOLT.HALF * 2 * s, y * s); }
  ctx.strokeStyle = ctx.shadowColor = locked ? '#ffffff' : '#bfe0ff'; ctx.shadowBlur = 0.2 * s;
  ctx.globalAlpha = on ? 0.9 : 0.35;
  ctx.setLineDash([0.15 * s, 0.15 * s]); ctx.lineWidth = Math.max(1, 0.03 * s);
  ctx.beginPath(); ctx.moveTo(b.x * s, 0); ctx.lineTo(b.x * s, y * s); ctx.stroke();
  ctx.setLineDash([]); ctx.lineWidth = Math.max(2, 0.05 * s);
  const r = (0.7 - 0.35 * k) * s;
  ctx.beginPath(); ctx.arc(b.x * s, (y - 0.05) * s, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/** Cikcakkos villámvonal pontjai két pont közt. */
function zigzag(x0: number, y0: number, x1: number, y1: number, step: number, jitter: number) {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)), pts: number[] = [];
  for (let i = 0; i <= n; i++) { const k = i / n, j = i && i < n ? jitter : 0; pts.push(x0 + (x1 - x0) * k + (Math.random() - 0.5) * j, y0 + (y1 - y0) * k + (Math.random() - 0.5) * j); }
  return pts;
}
const trace = (ctx: CanvasRenderingContext2D, s: number, p: number[]) => { ctx.moveTo(p[0] * s, p[1] * s); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * s, p[i + 1] * s); };

/** Lecsapó villám: cikcakk az égből a becsapódásig, elágazásokkal; egyszer újra felvillan, a helyén izzó folt marad. flash: a kép is felvillan. */
export class Lightning {
  private age = 0;
  private main: number[];
  private twigs: number[][] = [];
  constructor(private x: number, private y: number, private flash = false) {
    this.main = zigzag(x + (Math.random() - 0.5) * 1.6, -0.2, x, y, 0.55, 0.6);
    for (let i = 0; i < 4; i++) {
      const j = 2 * Math.floor((0.15 + 0.6 * Math.random()) * (this.main.length / 2)), px = this.main[j], py = this.main[j + 1], side = i % 2 ? 1 : -1;
      this.twigs.push(zigzag(px, py, px + side * (0.8 + Math.random() * 1.6), Math.min(y, py + 0.8 + Math.random() * 1.8), 0.35, 0.35));
    }
  }
  update(dt: number) { return (this.age += dt) < 0.55; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const a = this.age, k = a < 0.16 ? 1 - a / 0.2 : a < 0.24 ? 0.9 : Math.max(0, 0.8 * (1 - (a - 0.24) / 0.3));
    ctx.save();
    if (this.flash && a < 0.07) { ctx.fillStyle = 'rgba(220,235,255,0.22)'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const [w, c, glow] of [[0.34, '#5a9aff', 0.5], [0.16, '#a8d4ff', 0], [0.07, '#ffffff', 0]] as const) {
      ctx.globalAlpha = k * (glow ? 0.6 : 1); ctx.strokeStyle = ctx.shadowColor = c; ctx.shadowBlur = glow * s; ctx.lineWidth = w * s;
      ctx.beginPath(); trace(ctx, s, this.main); ctx.stroke();
      ctx.lineWidth = w * 0.45 * s;
      ctx.beginPath(); for (const t of this.twigs) trace(ctx, s, t); ctx.stroke();
    }
    ctx.globalAlpha = k * 0.7; ctx.fillStyle = '#d8ecff'; ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.ellipse(this.x * s, this.y * s, (0.5 + a * 2.2) * s, (0.12 + a * 0.25) * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/** Átugró villám: az eltalált játékosról a közelben állóra. */
export class Arc {
  private age = 0;
  private pts: number[];
  constructor(x0: number, y0: number, x1: number, y1: number) { this.pts = zigzag(x0, y0, x1, y1, 0.3, 0.35); }
  update(dt: number) { return (this.age += dt) < 0.3; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    ctx.globalAlpha = 1 - this.age / 0.3; ctx.lineJoin = 'round';
    for (const [w, c] of [[0.16, '#7fb8ff'], [0.05, '#ffffff']] as const) { ctx.strokeStyle = c; ctx.lineWidth = w * s; ctx.beginPath(); trace(ctx, s, this.pts); ctx.stroke(); }
    ctx.restore();
  }
}

/** Viharos ég: sötét, itt-ott belülről felvillanó felhők a kép tetején és szakadó eső; k: mennyire erős (0..1). */
export function drawStormSky(ctx: CanvasRenderingContext2D, s: number, time: number, k: number) {
  const W = ctx.canvas.width / s, H = ctx.canvas.height / s, n = Math.ceil(W / 1.7);
  ctx.save();
  ctx.globalAlpha = 0.3 * k; ctx.fillStyle = '#0a1430'; ctx.fillRect(-W * s, -H * s, 3 * W * s, 3 * H * s);   // a kép szélén túl is (visszajátszás)
  ctx.globalAlpha = 0.4 * k; ctx.strokeStyle = '#8fb4e8'; ctx.lineWidth = Math.max(1, 0.02 * s);
  ctx.beginPath();
  for (let i = 0; i < 46; i++) {
    const x = ((i * 0.618 * W + time * -3) % (W + 2) + W + 2) % (W + 2), y = ((i * 0.37 * H + time * (15 + (i % 5))) % (H + 1));
    ctx.moveTo(x * s, y * s); ctx.lineTo((x - 0.12) * s, (y + 0.6) * s);
  }
  ctx.stroke();
  for (let row = 1; row >= 0; row--) for (let i = -1; i <= n; i++) {
    const x = i * 1.7 + row * 0.9 + Math.sin(time * 0.5 + i * 2.1 + row) * 0.35, y = (row ? 0.55 : 0.05) - (1 - k) * 1.8, lit = Math.sin(time * 9 + i * 12.9 + row * 5) > 0.93;
    ctx.globalAlpha = 0.85 * k; ctx.fillStyle = lit ? '#a9c4f0' : row ? '#2c3654' : '#46547a';
    ctx.beginPath(); ctx.ellipse(x * s, y * s, 1.45 * s, (0.62 + 0.14 * Math.sin(i * 3.7)) * s, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Lángoló ég: felül izzó vörös fény, a háttérben távoli hullócsillagok, lentről szálló parázs. */
export function drawFireSky(ctx: CanvasRenderingContext2D, s: number, time: number, k: number) {
  const W = ctx.canvas.width / s, H = ctx.canvas.height / s;
  ctx.save();
  const g = ctx.createLinearGradient(0, 0, 0, H * s);
  g.addColorStop(0, 'rgba(255, 80, 20, 0.5)'); g.addColorStop(0.45, 'rgba(180, 30, 10, 0.22)'); g.addColorStop(1, 'rgba(120, 10, 0, 0.1)');
  ctx.globalAlpha = k * (0.85 + 0.15 * Math.sin(time * 7)); ctx.fillStyle = g; ctx.fillRect(-W * s, -H * s, 3 * W * s, 3 * H * s);
  ctx.globalAlpha = 0.45 * k; ctx.strokeStyle = '#ffb070'; ctx.lineWidth = Math.max(1, 0.03 * s); ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const u = (time * 0.45 + i * 0.381) % 1, x = ((i * 0.618) % 1) * (W + 4) - u * 4, y = u * H * 0.75 - 0.5;
    ctx.moveTo(x * s, y * s); ctx.lineTo((x + 0.4) * s, (y - 0.75) * s);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffc060';
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const u = (time * (0.12 + (i % 4) * 0.04) + i * 0.271) % 1, x = ((i * 0.753) % 1) * W + Math.sin(time * 1.5 + i) * 0.4, y = H * (1 - u), r = 0.03 + 0.02 * (i % 3);
    ctx.moveTo((x + r) * s, y * s); ctx.arc(x * s, y * s, r * s, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

/** Fekete lyuk: forgó, sötét örvény világító peremmel. */
export function drawHole(ctx: CanvasRenderingContext2D, s: number, x: number, y: number, r: number, time: number, k: number) {
  ctx.save();
  ctx.translate(x * s, y * s);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4 * s);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.4, 'rgba(60,0,90,0.6)'); g.addColorStop(1, 'rgba(60,0,90,0)');
  ctx.globalAlpha = k; ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r * 2.4 * s, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ctx.shadowColor = '#c080ff'; ctx.shadowBlur = 0.4 * s; ctx.lineWidth = Math.max(2, 0.05 * s);
  for (let i = 0; i < 4; i++) {
    const a = -time * 4 + (i * Math.PI) / 2;
    ctx.beginPath(); ctx.arc(0, 0, r * (1.1 + 0.25 * i) * s, a, a + 1.6); ctx.stroke();
  }
  ctx.fillStyle = '#000'; ctx.shadowColor = '#c080ff'; ctx.shadowBlur = 0.6 * s;
  ctx.beginPath(); ctx.arc(0, 0, r * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
