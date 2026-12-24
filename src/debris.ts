import { faceOf } from './faces';
import type { Player } from './player';
import { figureParts, poseOf, spinPoint, strokeStyle } from './render';
import { collidePoint, type Pt } from './pointphys';
import type { Effect } from './projectiles';
import type { World } from './world';
import { drawHat } from './xmas';

interface Stick { a: Pt; b: Pt; len: number }

const GRAVITY = 38;
const LIFE = 3.5;
const FADE = 1.0;
const R = 0.05;

/** A meghalt pálcikaember darabjaira esik: minden vonal külön repül, a fej is. */
export class Debris {
  private sticks: Stick[] = [];
  private head: Pt;
  private headR: number;
  private age = 0;

  constructor(p: Player, readonly color: string, dt: number, burst = 1) {
    const pose = poseOf(p), parts = figureParts(pose), spin = pose.spin ?? 0;
    const cx = p.x, cy = p.y - 0.5;
    const k = p.mods.scale;   // törpéknél kisebb
    const pt = (lx: number, ly: number, vx: number, vy: number): Pt => {
      // Pörgés (szaltó, bukfenc) közben is onnan essen szét, ahol a test épp látszik
      if (spin) [lx, ly] = spinPoint(lx, ly, spin);
      const x = p.x + lx * k, y = p.y + ly * k;
      return { x, y, px: x - vx * dt, py: y - vy * dt };
    };
    // Kifelé szóródó lendület a test közepétől, plusz a játékos saját mozgása
    const kick = (x: number, y: number) => {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
      const k = (3 + Math.random() * 3) * burst;
      return [p.vx * 0.6 + (dx / d) * k + (Math.random() - 0.5) * 2, p.vy * 0.6 + (dy / d) * k - 3 * burst];
    };
    // Amelyik testrészét a döntő találat érte, az repül a legnagyobbat (a vonalak: törzs, 4 láb, karok)
    const zone = p.hp <= 0 && p.hitH !== null ? (p.hitH < 0.36 ? 0 : p.hitH < 0.78 ? 1 : 2) : -1;
    const far = (z: number, [vx, vy]: number[]) => (z === zone ? [vx + p.hitDir * 6 * burst, vy - 2 * burst] : [vx, vy]);
    parts.lines.forEach(([x1, y1, x2, y2], i) => {
      const [vx, vy] = far(i > 0 && i < 5 ? 0 : 1, kick(p.x + (x1 + x2) / 2, p.y + (y1 + y2) / 2));
      const spin = (Math.random() - 0.5) * 6;
      const a = pt(x1, y1, vx - spin * (y2 - y1), vy + spin * (x2 - x1));
      const b = pt(x2, y2, vx + spin * (y2 - y1), vy - spin * (x2 - x1));
      this.sticks.push({ a, b, len: Math.hypot(x2 - x1, y2 - y1) * k });
    });
    const [hvx, hvy] = far(2, kick(p.x + parts.head.x, p.y + parts.head.y));
    this.head = pt(parts.head.x, parts.head.y, hvx, hvy - 2);
    this.headR = parts.head.r * k;
  }

  get dead() { return this.age > LIFE; }

  update(w: World, dt: number) {
    this.age += dt;
    const pts = [this.head, ...this.sticks.flatMap((s) => [s.a, s.b])];
    for (const p of pts) {
      const vx = (p.x - p.px) * 0.995, vy = (p.y - p.py) * 0.995;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + GRAVITY * dt * dt;
    }
    for (const s of this.sticks) {
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, d = Math.hypot(dx, dy) || 1e-6;
      const k = (d - s.len) / d / 2;
      s.a.x += dx * k; s.a.y += dy * k; s.b.x -= dx * k; s.b.y -= dy * k;
    }
    for (const p of pts) collidePoint(p, p === this.head ? this.headR : R, w);
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number) {
    const alpha = Math.min(1, (LIFE - this.age) / FADE);
    ctx.save();
    strokeStyle(ctx, this.color, ppu, alpha);
    ctx.beginPath();
    for (const s of this.sticks) { ctx.moveTo(s.a.x * ppu, s.a.y * ppu); ctx.lineTo(s.b.x * ppu, s.b.y * ppu); }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(this.head.x * ppu, this.head.y * ppu, this.headR * ppu, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Lerepült mikulássapka: pörögve a földre esik, és ott marad; a gazdája fölveszi, ha hozzáér (újraéledve magától visszakerül). */
export class LostHat implements Effect {
  private pt: Pt;
  private age = 0;
  private a = 0;
  private spin: number;
  private dir: number;

  constructor(private owner: Player, private w: World, vx: number, vy: number, dt: number) {
    const x = owner.x, y = owner.y - 1.05 * owner.mods.scale;
    this.pt = { x, y, px: x - vx * dt, py: y - vy * dt };
    this.spin = Math.sign(vx || 1) * (9 + Math.random() * 6);
    this.dir = owner.facing;
    owner.hat = false;
  }

  update(dt: number) {
    const p = this.pt, o = this.owner;
    this.age += dt;
    if (!o.hat && o.alive && this.age > 0.8 && Math.abs(o.x - p.x) < 0.4 && p.y < o.y + 0.2 && p.y > o.y - 1.2) o.hat = true;
    if (o.hat || p.y > this.w.H + 1) return false;
    const vx = (p.x - p.px) * 0.985, vy = (p.y - p.py) * 0.985;
    p.px = p.x; p.py = p.y;
    p.x += vx; p.y += vy + GRAVITY * 0.6 * dt * dt;
    if (collidePoint(p, 0.06, this.w, 0.35, 0.7)) this.spin *= 0.6;
    this.a += this.spin * dt;
    // Megállva talpra billen
    if (Math.abs(this.spin) < 1.5) { this.spin = 0; this.a += (Math.round(this.a / (Math.PI * 2)) * Math.PI * 2 - this.a) * Math.min(1, dt * 10); }
    return true;
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number) {
    const r = (faceOf(this.owner.face) ? 0.15 : 0.11) * ppu * this.owner.mods.scale;
    ctx.save();
    ctx.translate(this.pt.x * ppu, this.pt.y * ppu); ctx.rotate(this.a);
    drawHat(ctx, 0, r * 0.5, r, this.dir);
    ctx.restore();
  }
}
