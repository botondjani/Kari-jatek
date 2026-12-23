import type { WSeg } from './world';
import { World } from './world';

const CRATE = 0.5;
const CHUTE_VY = 3.5;
const PLANE_V = 9;
const LIFETIME = 25;

/** Csíkos ejtőernyő a (0, top) pont fölé r sugárral; a zsinórjai a w széles teher tetejéhez (load) futnak. */
export function drawChute(ctx: CanvasRenderingContext2D, top: number, r: number, load: number, w: number, s: number, color: string) {
  const n = 6;
  ctx.lineWidth = Math.max(1, 0.025 * s); ctx.strokeStyle = '#ffffff'; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 0.1 * s;
  ctx.beginPath();
  ctx.moveTo(-r, top); ctx.lineTo(-w / 2, load); ctx.moveTo(r, top); ctx.lineTo(w / 2, load);
  ctx.moveTo(-r * 0.35, top + 0.05 * s); ctx.lineTo(-w / 4, load); ctx.moveTo(r * 0.35, top + 0.05 * s); ctx.lineTo(w / 4, load);
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : color;
    ctx.beginPath(); ctx.moveTo(0, top);
    ctx.arc(0, top, r, Math.PI + (i / n) * Math.PI, Math.PI + ((i + 1) / n) * Math.PI);
    ctx.closePath(); ctx.globalAlpha = 0.85; ctx.fill();
  }
  ctx.globalAlpha = 1;
  // a kupola alja hullámos
  ctx.strokeStyle = '#ffffff'; ctx.beginPath();
  for (let i = 0; i <= n; i++) { const px = -r + (2 * r * i) / n; if (i) ctx.quadraticCurveTo(px - r / n, top + 0.08 * s, px, top); else ctx.moveTo(px, top); }
  ctx.stroke();
}

/** Fegyveres láda: ejtőernyővel esik, a vonalakon (átjárhatón is) megáll. */
export class Crate {
  landed = false;
  age = 0;
  constructor(public x: number, public y: number) {}   // y = a láda alja

  get gone() { return this.age > LIFETIME; }
  get cx() { return this.x; }
  get cy() { return this.y - CRATE / 2; }

  update(w: World, dt: number) {
    this.age += dt;
    if (this.landed) return;
    const y0 = this.y, y1 = y0 + CHUTE_VY * dt;
    for (const s of w.segs) {
      if (!s.walkable || !overX(s, this.x)) continue;
      const ly = World.yAt(s, this.x);
      if (y0 <= ly + 0.01 && y1 >= ly) { this.y = ly; this.landed = true; return; }
    }
    this.y = y1;
    if (this.y > w.H + 1) this.age = LIFETIME + 1;
  }

  /** Mikor ért földet (az összenyomódáshoz). */
  private landedAt = -1;

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    if (this.age > LIFETIME - 3 && Math.floor(time * 8) % 2 === 0) return;  // eltűnés előtt villog
    if (this.landed && this.landedAt < 0) this.landedAt = this.age;
    // Földet éréskor kicsit összenyomódik, aztán visszarugózik
    const k = this.landed ? Math.min(1, (this.age - this.landedAt) / 0.35) : 1;
    const squash = Math.sin(k * Math.PI * 2) * (1 - k) * 0.25;
    const x = this.x * s, y = this.y * s, h = CRATE * s * (1 - squash), wd = CRATE * s * (1 + squash);
    const sway = this.landed ? 0 : Math.sin(time * 2.5) * 0.12;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(sway * 0.4);
    // Ejtőernyő: csíkos kupola, zsinórok a láda sarkaihoz
    // Az ernyő a kidobás után kinyílik (addig nem takarja a repülőt)
    const open = Math.min(1, Math.max(0, (this.age - 0.15) / 0.45));
    if (!this.landed && open > 0) {
      drawChute(ctx, -h - 0.95 * s * open, 0.6 * s * open, -h, wd, s, '#ff4a4a');
    }
    // Láda: sötét deszkák, világító keret, középen kérdőjel
    ctx.fillStyle = '#3a2410';
    ctx.fillRect(-wd / 2, -h, wd, h);
    ctx.strokeStyle = '#ffb84d'; ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 0.2 * s; ctx.lineWidth = Math.max(2, 0.045 * s);
    ctx.strokeRect(-wd / 2, -h, wd, h);
    ctx.lineWidth = Math.max(1, 0.02 * s); ctx.globalAlpha = 0.5;
    ctx.beginPath();
    for (const f of [1 / 3, 2 / 3]) { ctx.moveTo(-wd / 2, -h * f); ctx.lineTo(wd / 2, -h * f); }
    ctx.stroke();
    ctx.globalAlpha = 1;
    const pulse = 0.7 + 0.3 * Math.sin(time * 5);
    ctx.fillStyle = ctx.shadowColor = '#fff2a0'; ctx.shadowBlur = 0.25 * s * pulse;
    ctx.font = `bold ${Math.round(h * 0.75)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, -h / 2 + h * 0.04);
    ctx.restore();
  }
}

/** Felvételkor a láda szétnyílik: deszkák repülnek szét. */
export class CrateBurst {
  private age = 0;
  private parts: { x: number; y: number; vx: number; vy: number; a: number; va: number }[];
  constructor(x: number, y: number) {
    this.parts = [-1, -0.4, 0.4, 1].map((d) => ({ x: x + d * 0.15, y, vx: d * 3 + (Math.random() - 0.5), vy: -5 - Math.random() * 3, a: 0, va: d * 9 }));
  }
  update(dt: number) {
    for (const p of this.parts) { p.vy += 25 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; }
    return (this.age += dt) < 0.6;
  }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    ctx.strokeStyle = ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 0.15 * s; ctx.lineWidth = Math.max(2, 0.05 * s); ctx.lineCap = 'round';
    ctx.globalAlpha = 1 - this.age / 0.6;
    for (const p of this.parts) {
      const dx = Math.cos(p.a) * 0.22 * s, dy = Math.sin(p.a) * 0.22 * s;
      ctx.beginPath(); ctx.moveTo(p.x * s - dx, p.y * s - dy); ctx.lineTo(p.x * s + dx, p.y * s + dy); ctx.stroke();
    }
    ctx.restore();
  }
}

const overX = (s: WSeg, x: number) => x >= Math.min(s.ax, s.bx) && x <= Math.max(s.ax, s.bx);

/** Átrepülő repülő, amely a célpont fölött kidob egy ládát. */
export class Plane {
  x: number;
  readonly y = 1.1;
  private dir: number;

  /** Egy átrepülés több ládát is ledobhat, a megadott helyeken. */
  constructor(w: World, private dropXs: number[]) {
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.x = this.dir > 0 ? -2 : w.W + 2;
  }

  /** Mozgatás; az ebben a lépésben ledobott ládák. */
  update(dt: number): Crate[] {
    const before = this.x;
    this.x += this.dir * PLANE_V * dt;
    const now = this.dropXs.filter((x) => (before - x) * (this.x - x) <= 0);
    this.dropXs = this.dropXs.filter((x) => !now.includes(x));
    return now.map((x) => new Crate(x, this.y + 0.4));
  }

  get vx() { return this.dir * PLANE_V; }
  gone(w: World) { return this.x < -3 || this.x > w.W + 3; }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const d = this.dir, X = (u: number) => (this.x + u * d) * s, Y = (v: number) => (this.y + v + Math.sin(time * 1.7) * 0.05) * s;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    // Kondenzcsík mögötte
    const g = ctx.createLinearGradient(X(-1.2), 0, X(-4.5), 0);
    g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = Math.max(2, 0.08 * s);
    ctx.beginPath(); ctx.moveTo(X(-1.2), Y(0.05)); ctx.lineTo(X(-4.5), Y(0.05)); ctx.stroke();
    // Törzs: kitöltve, világító kerettel
    ctx.beginPath();
    ctx.moveTo(X(-1.2), Y(-0.08)); ctx.lineTo(X(0.75), Y(-0.12));
    ctx.quadraticCurveTo(X(1.2), Y(-0.1), X(1.22), Y(0.05)); ctx.quadraticCurveTo(X(1.15), Y(0.2), X(0.75), Y(0.22));
    ctx.lineTo(X(-0.9), Y(0.18)); ctx.closePath();
    ctx.fillStyle = '#20344a'; ctx.fill();
    ctx.strokeStyle = ctx.shadowColor = '#d8ecff'; ctx.shadowBlur = 0.15 * s; ctx.lineWidth = Math.max(2, 0.045 * s); ctx.stroke();
    // Vezérsík és szárny
    ctx.fillStyle = '#ff5a4a'; ctx.strokeStyle = ctx.shadowColor = '#ff8a7a';
    ctx.beginPath(); ctx.moveTo(X(-1.2), Y(-0.08)); ctx.lineTo(X(-1.35), Y(-0.5)); ctx.lineTo(X(-1.05), Y(-0.5)); ctx.lineTo(X(-0.75), Y(-0.1)); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(0.25), Y(0.08)); ctx.lineTo(X(-0.3), Y(0.6)); ctx.lineTo(X(-0.05), Y(0.6)); ctx.lineTo(X(0.6), Y(0.1)); ctx.closePath(); ctx.fill(); ctx.stroke();
    // Ablakok és pilótafülke
    ctx.fillStyle = ctx.shadowColor = '#9fe8ff';
    for (const u of [-0.6, -0.3, 0, 0.3]) { ctx.beginPath(); ctx.arc(X(u), Y(0.02), 0.05 * s, 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(X(0.7), Y(-0.1)); ctx.quadraticCurveTo(X(0.95), Y(-0.1), X(1.05), Y(0)); ctx.lineTo(X(0.7), Y(0)); ctx.closePath(); ctx.fill();
    // Forgó légcsavar: elmosódott korong és egy villanó lapát
    ctx.strokeStyle = ctx.shadowColor = '#ffffff'; ctx.lineWidth = Math.max(1.5, 0.035 * s);
    ctx.globalAlpha = 0.35;
    ctx.beginPath(); ctx.ellipse(X(1.25), Y(0.05), 0.04 * s, 0.32 * s, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    const ph = Math.sin(time * 40) * 0.3;
    ctx.beginPath(); ctx.moveTo(X(1.25), Y(0.05 - ph)); ctx.lineTo(X(1.25), Y(0.05 + ph)); ctx.stroke();
    ctx.restore();
  }
}
