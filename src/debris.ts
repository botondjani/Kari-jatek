import { closestSegSeg } from './geom';
import type { Player } from './player';
import { figureParts, poseOf, strokeStyle } from './render';
import { World } from './world';

/** Verlet-pont: az előző helyzetből adódik a sebesség. */
interface Pt { x: number; y: number; px: number; py: number }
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
    const parts = figureParts(poseOf(p));
    const cx = p.x, cy = p.y - 0.5;
    const pt = (lx: number, ly: number, vx: number, vy: number): Pt => {
      const x = p.x + lx, y = p.y + ly;
      return { x, y, px: x - vx * dt, py: y - vy * dt };
    };
    // Kifelé szóródó lendület a test közepétől, plusz a játékos saját mozgása
    const kick = (x: number, y: number) => {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy) || 1;
      const k = (3 + Math.random() * 3) * burst;
      return [p.vx * 0.6 + (dx / d) * k + (Math.random() - 0.5) * 2, p.vy * 0.6 + (dy / d) * k - 3 * burst];
    };
    for (const [x1, y1, x2, y2] of parts.lines) {
      const [vx, vy] = kick(p.x + (x1 + x2) / 2, p.y + (y1 + y2) / 2);
      const spin = (Math.random() - 0.5) * 6;
      const a = pt(x1, y1, vx - spin * (y2 - y1), vy + spin * (x2 - x1));
      const b = pt(x2, y2, vx + spin * (y2 - y1), vy - spin * (x2 - x1));
      this.sticks.push({ a, b, len: Math.hypot(x2 - x1, y2 - y1) });
    }
    const [hvx, hvy] = kick(p.x + parts.head.x, p.y + parts.head.y);
    this.head = pt(parts.head.x, parts.head.y, hvx, hvy - 2);
    this.headR = parts.head.r;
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
    for (const p of pts) collide(p, p === this.head ? this.headR : R, w);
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

function collide(p: Pt, r: number, w: World) {
  for (const s of w.segs) {
    if (s.kind === 'oneway' && (p.py > World.yAt(s, p.px) + 0.02 || p.y < p.py)) continue;
    // Gyors darab ne repüljön át a vonalon: a mozgás metszi-e a szakaszt?
    const t = crossT(p.px, p.py, p.x, p.y, s.ax, s.ay, s.bx, s.by);
    if (t !== null) {
      let nx = s.nx, ny = s.ny;
      if ((p.px - s.ax) * nx + (p.py - s.ay) * ny < 0) { nx = -nx; ny = -ny; }
      const vx = p.x - p.px, vy = p.y - p.py;
      p.x = p.px + vx * t + nx * r;
      p.y = p.py + vy * t + ny * r;
      bounce(p, nx, ny, vx, vy);
      continue;
    }
    const c = closestSegSeg(p.x, p.y, p.x, p.y, s.ax, s.ay, s.bx, s.by);
    if (c.d2 >= r * r) continue;
    const d = Math.sqrt(c.d2);
    let nx = s.nx, ny = s.ny;
    if (d > 1e-6) { nx = (p.x - c.x2) / d; ny = (p.y - c.y2) / d; }
    if (s.kind === 'oneway' && ny > -0.5) continue;
    p.x += nx * (r - d); p.y += ny * (r - d);
    bounce(p, nx, ny, p.x - p.px, p.y - p.py);
  }
}

/** Pattanás és súrlódás: a sebesség normál irányú része megfordul és csillapodik. */
function bounce(p: Pt, nx: number, ny: number, vx: number, vy: number) {
  const vn = vx * nx + vy * ny;
  if (vn >= 0) return;
  const tx = vx - vn * nx, ty = vy - vn * ny;
  p.px = p.x - (tx * 0.8 - vn * nx * 0.3);
  p.py = p.y - (ty * 0.8 - vn * ny * 0.3);
}

/** A p0→p1 mozgás és az a→b szakasz metszéspontjának paramétere (0..1), ha van. */
function crossT(p0x: number, p0y: number, p1x: number, p1y: number, ax: number, ay: number, bx: number, by: number): number | null {
  const rx = p1x - p0x, ry = p1y - p0y, sx = bx - ax, sy = by - ay;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((ax - p0x) * sy - (ay - p0y) * sx) / den;
  const u = ((ax - p0x) * ry - (ay - p0y) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
