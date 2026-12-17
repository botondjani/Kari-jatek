import type { WSeg } from './world';
import { World } from './world';

const CRATE = 0.5;
const CHUTE_VY = 3.5;
const PLANE_V = 9;
const LIFETIME = 25;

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

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    if (this.age > LIFETIME - 3 && Math.floor(time * 8) % 2 === 0) return;  // eltűnés előtt villog
    const x = this.x * s, y = this.y * s, h = CRATE * s;
    ctx.save();
    ctx.strokeStyle = '#ffb84d'; ctx.lineWidth = Math.max(2, 0.05 * s);
    ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 0.2 * s;
    ctx.strokeRect(x - h / 2, y - h, h, h);
    ctx.beginPath();
    ctx.moveTo(x - h / 2, y - h); ctx.lineTo(x + h / 2, y);
    ctx.moveTo(x + h / 2, y - h); ctx.lineTo(x - h / 2, y);
    ctx.stroke();
    if (!this.landed) {
      const sway = Math.sin(time * 2.5) * 0.15 * s, top = y - h - 0.9 * s;
      ctx.strokeStyle = '#ffffff'; ctx.shadowColor = '#ffffff'; ctx.lineWidth = Math.max(1, 0.03 * s);
      ctx.beginPath();
      ctx.arc(x + sway, top, 0.55 * s, Math.PI, 0);
      ctx.moveTo(x + sway - 0.55 * s, top); ctx.lineTo(x - h / 2, y - h);
      ctx.moveTo(x + sway + 0.55 * s, top); ctx.lineTo(x + h / 2, y - h);
      ctx.stroke();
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

  gone(w: World) { return this.x < -3 || this.x > w.W + 3; }

  draw(ctx: CanvasRenderingContext2D, s: number) {
    const d = this.dir, X = (u: number) => (this.x + u * d) * s, Y = (v: number) => (this.y + v) * s;
    ctx.save();
    ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = Math.max(2, 0.05 * s); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 0.15 * s;
    ctx.beginPath();
    // törzs
    ctx.moveTo(X(-1.1), Y(-0.05)); ctx.lineTo(X(0.9), Y(-0.05)); ctx.quadraticCurveTo(X(1.15), Y(0.05), X(0.9), Y(0.15));
    ctx.lineTo(X(-1.0), Y(0.15)); ctx.lineTo(X(-1.1), Y(-0.05));
    // farok
    ctx.moveTo(X(-1.1), Y(-0.05)); ctx.lineTo(X(-1.25), Y(-0.45)); ctx.lineTo(X(-0.85), Y(-0.05));
    // szárny
    ctx.moveTo(X(0.1), Y(0.05)); ctx.lineTo(X(-0.35), Y(0.55)); ctx.lineTo(X(-0.15), Y(0.55)); ctx.lineTo(X(0.45), Y(0.05));
    ctx.stroke();
    ctx.restore();
  }
}
