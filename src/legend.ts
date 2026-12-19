import { crossT } from './pointphys';
import type { Player } from './player';
import { P } from './player';
import type { LegendKind } from './weapons';
import { World } from './world';

/** Ultraritka különleges fegyverek: a meccs vége felé legfeljebb kétszer hozza helikopter. Aki felveszi, eldobja:
 *  ahol a jeladó földet ér, ott csap le (a dobót nem éri). color: a jeladó és a fegyver színe. */
export const LEGENDS: Record<LegendKind, { name: string; hint: string; dur: number; color: string }> = {
  meteor: { name: '☄️ Armageddon!', hint: 'Meteoreső! Bújj be valami alá!', dur: 5, color: '#ff8a3a' },
  storm: { name: '⚡ Villámvihar!', hint: 'Villámok csapnak le! Bújj be valami alá!', dur: 3.8, color: '#9fd0ff' },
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

/** Meteor: ferdén zuhan, az első vonalba (vagy játékosba) csapódva felrobban. */
export class Meteor {
  dead = false;
  constructor(readonly owner: Player, public x: number, public y: number, public vx: number, public vy: number) {}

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

/** Ahol a fentről függőlegesen lecsapó villám (vagy bármi) először vonalat ér x-nél; ha nincs, a kép alja alatt. */
export function firstLineBelowTop(w: World, x: number) {
  let t = 1;
  for (const s of w.segs) { const c = crossT(x, -1, x, w.H + 2, s.ax, s.ay, s.bx, s.by); if (c !== null && c < t) t = c; }
  return -1 + (w.H + 3) * t;
}

/** Villám: előbb figyelmeztető jel (WARN mp), aztán lecsap x-nél; HALF félszélességben sebez. */
export interface Bolt { t: number; x: number; owner: Player }
export const BOLT = { WARN: 0.8, DMG: 50, HALF: 0.8 };

/** A villám figyelmeztetése: villódzó célkereszt és szaggatott vonal az égből. */
export function drawBoltWarning(ctx: CanvasRenderingContext2D, s: number, b: Bolt, y: number, time: number) {
  const k = 1 - b.t / BOLT.WARN, on = Math.floor(time * (6 + 14 * k)) % 2 === 0;
  ctx.save();
  ctx.strokeStyle = ctx.shadowColor = '#bfe0ff'; ctx.shadowBlur = 0.2 * s;
  ctx.globalAlpha = on ? 0.9 : 0.35;
  ctx.setLineDash([0.15 * s, 0.15 * s]); ctx.lineWidth = Math.max(1, 0.03 * s);
  ctx.beginPath(); ctx.moveTo(b.x * s, 0); ctx.lineTo(b.x * s, y * s); ctx.stroke();
  ctx.setLineDash([]); ctx.lineWidth = Math.max(2, 0.05 * s);
  const r = (0.7 - 0.35 * k) * s;
  ctx.beginPath(); ctx.arc(b.x * s, (y - 0.05) * s, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/** Lecsapó villám: cikcakk vonal az égből a becsapódásig; gyorsan elhalványul. */
export class Lightning {
  private age = 0;
  private pts: number[] = [];
  constructor(private x: number, private y: number) {
    for (let v = 0; v < y; v += 0.6) this.pts.push(x + (Math.random() - 0.5) * 0.5);
  }
  update(dt: number) { return (this.age += dt) < 0.35; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = 1 - this.age / 0.35;
    ctx.save();
    if (this.age < 0.06) { ctx.fillStyle = 'rgba(220,235,255,0.35)'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
    ctx.lineJoin = 'round';
    for (const [w, c] of [[0.2, '#7fb8ff'], [0.07, '#ffffff']] as const) {
      ctx.globalAlpha = k; ctx.strokeStyle = ctx.shadowColor = c; ctx.shadowBlur = 0.4 * s; ctx.lineWidth = w * s;
      ctx.beginPath(); ctx.moveTo(this.x * s, 0);
      this.pts.forEach((px, i) => ctx.lineTo(px * s, i * 0.6 * s));
      ctx.lineTo(this.x * s, this.y * s); ctx.stroke();
    }
    ctx.restore();
  }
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

/** Meteoreső területe: halvány vörös sáv a kép tetejétől az aljáig, lüktető szélekkel. */
export function drawMeteorZone(ctx: CanvasRenderingContext2D, s: number, x0: number, x1: number, time: number, k: number) {
  const H = ctx.canvas.height;
  ctx.save();
  ctx.globalAlpha = 0.12 * k; ctx.fillStyle = '#ff5020';
  ctx.fillRect(x0 * s, 0, (x1 - x0) * s, H);
  ctx.globalAlpha = (0.35 + 0.25 * Math.sin(time * 8)) * k; ctx.strokeStyle = '#ff7a2a'; ctx.lineWidth = Math.max(2, 0.05 * s);
  ctx.setLineDash([0.3 * s, 0.2 * s]);
  ctx.beginPath(); ctx.moveTo(x0 * s, 0); ctx.lineTo(x0 * s, H); ctx.moveTo(x1 * s, 0); ctx.lineTo(x1 * s, H); ctx.stroke();
  ctx.restore();
}
