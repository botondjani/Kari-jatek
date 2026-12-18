import { closestSegSeg } from './geom';
import { P, type Player } from './player';
import { collidePoint, crossT, type Pt } from './pointphys';
import type { World } from './world';

export type ShotKind = 'bullet' | 'pellet' | 'snowball';

/** Lövedék: egyenes vagy enyhén ívelő pálya, a tömör vonalakon megáll, az átjárhatón átrepül. */
export class Shot {
  life: number;
  dead = false;
  /** Falba (tömör vonalba) csapódott. */
  hitWall = false;
  private ox: number; private oy: number;

  constructor(
    readonly kind: ShotKind, readonly owner: Player,
    public x: number, public y: number, public vx: number, public vy: number,
  ) {
    this.ox = x; this.oy = y;
    this.life = kind === 'snowball' ? 3 : kind === 'pellet' ? 0.35 : 1.2;
  }

  get gravity() { return this.kind === 'snowball' ? 14 : 0; }

  /** Megtett út a kilövéstől (a sörét sebzése ettől függ). */
  get travelled() { return Math.hypot(this.x - this.ox, this.y - this.oy); }

  /** Mozgatás; az eltalált játékost adja vissza (ha van). */
  update(w: World, dt: number, targets: Player[]): Player | null {
    if ((this.life -= dt) <= 0) { this.dead = true; return null; }
    this.vy += this.gravity * dt;
    const x0 = this.x, y0 = this.y;
    let x1 = x0 + this.vx * dt, y1 = y0 + this.vy * dt;
    let tWall = 1;
    for (const s of w.segs) {
      if (s.kind !== 'solid') continue;
      const t = crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by);
      if (t !== null && t < tWall) tWall = t;
    }
    if (tWall < 1) { x1 = x0 + (x1 - x0) * tWall; y1 = y0 + (y1 - y0) * tWall; }
    // A kapszulán túl a kilógó kar és láb is számít (futás közben ~0,3-ig ér ki)
    const r = P.R + (this.kind === 'snowball' ? 0.12 : 0.1);
    for (const q of targets) {
      const c = closestSegSeg(x0, y0, x1, y1, q.x, q.y - q.height + P.R, q.x, q.y - P.R);
      if (c.d2 < r * r) { this.dead = true; this.x = c.x1; this.y = c.y1; return q; }
    }
    this.x = x1; this.y = y1;
    if (tWall < 1) this.hitWall = true;
    if (tWall < 1 || this.y > w.H + 2 || this.x < -2 || this.x > w.W + 2) this.dead = true;
    return null;
  }

  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    if (this.kind === 'snowball') {
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#fff'; ctx.shadowBlur = 0.2 * s;
      ctx.beginPath(); ctx.arc(this.x * s, this.y * s, 0.09 * s, 0, Math.PI * 2); ctx.fill();
    } else {
      const v = Math.hypot(this.vx, this.vy) || 1, len = this.kind === 'bullet' ? 0.45 : 0.25;
      ctx.strokeStyle = this.owner.color;
      ctx.shadowColor = this.owner.color; ctx.shadowBlur = 0.15 * s;
      ctx.lineWidth = Math.max(2, 0.05 * s); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(this.x * s, this.y * s);
      ctx.lineTo((this.x - (this.vx / v) * len) * s, (this.y - (this.vy / v) * len) * s);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export const FUSE = 1.3;

/** Gránát: pattog a vonalakon, időzítve robban. */
export class Grenade {
  fuse = FUSE;
  /** Ebben a lépésben pattant (hanghoz). */
  bounced = false;
  private p: Pt;

  constructor(readonly owner: Player, x: number, y: number, vx: number, vy: number, dt: number) {
    this.p = { x, y, px: x - vx * dt, py: y - vy * dt };
  }

  get x() { return this.p.x; }
  get y() { return this.p.y; }
  get exploded() { return this.fuse <= 0; }

  update(w: World, dt: number) {
    this.fuse -= dt;
    const p = this.p;
    const vx = (p.x - p.px) * 0.998, vy = (p.y - p.py) * 0.998;
    p.px = p.x; p.py = p.y;
    p.x += vx; p.y += vy + 30 * dt * dt;
    const speed = Math.hypot(vx, vy) / dt;
    this.bounced = collidePoint(p, 0.1, w, 0.45, 0.75) && speed > 3;
  }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    ctx.save();
    ctx.strokeStyle = '#9fd36b'; ctx.lineWidth = Math.max(2, 0.05 * s);
    ctx.shadowColor = '#9fd36b'; ctx.shadowBlur = 0.15 * s;
    ctx.beginPath(); ctx.arc(this.x * s, this.y * s, 0.1 * s, 0, Math.PI * 2); ctx.stroke();
    // Gyorsuló villogás a robbanás előtt
    const rate = this.fuse < 0.6 ? 16 : 6;
    if (Math.floor(time * rate) % 2 === 0) {
      ctx.fillStyle = '#ff4040'; ctx.shadowColor = '#ff4040';
      ctx.beginPath(); ctx.arc(this.x * s, (this.y - 0.12) * s, 0.035 * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

/** Rövid ideig látható effekt: robbanás, kardsuhintás nyoma, felirat. */
export interface Effect { update(dt: number): boolean; draw(ctx: CanvasRenderingContext2D, s: number): void }

export class Blast implements Effect {
  private age = 0;
  constructor(private x: number, private y: number, private r: number) {}
  update(dt: number) { return (this.age += dt) < 0.4; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = this.age / 0.4;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = '#fff3c0';
    ctx.shadowColor = '#ffa030'; ctx.shadowBlur = 0.6 * s;
    ctx.beginPath(); ctx.arc(this.x * s, this.y * s, this.r * (0.3 + 0.7 * k) * s * (k < 0.15 ? 1 : 0.6), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffa030'; ctx.lineWidth = Math.max(2, 0.08 * s);
    ctx.beginPath(); ctx.arc(this.x * s, this.y * s, this.r * (0.4 + 0.6 * k) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

export class FloatText implements Effect {
  private age = 0;
  constructor(private text: string, private x: number, private y: number, private color: string) {}
  update(dt: number) { return (this.age += dt) < 1.2; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1.2 - this.age) * 3);
    ctx.fillStyle = this.color;
    ctx.font = `bold ${Math.round(0.38 * s)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(this.text, this.x * s, (this.y - this.age * 0.6) * s);
    ctx.restore();
  }
}

/** Szikrák, por, hódarabok: kis vonalkák, amelyek szétrepülnek és elhalványulnak. */
export class Sparks implements Effect {
  private age = 0;
  private ps: { x: number; y: number; vx: number; vy: number }[] = [];
  constructor(x: number, y: number, private color: string, n: number, speed: number, private life = 0.35, private gravity = 20, dirX = 0, dirY = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
      this.ps.push({ x, y, vx: Math.cos(a) * v + dirX * speed, vy: Math.sin(a) * v + dirY * speed });
    }
  }
  update(dt: number) {
    for (const p of this.ps) { p.vy += this.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    return (this.age += dt) < this.life;
  }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    ctx.globalAlpha = 1 - this.age / this.life;
    ctx.strokeStyle = this.color; ctx.lineWidth = Math.max(1.5, 0.035 * s); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const p of this.ps) { ctx.moveTo(p.x * s, p.y * s); ctx.lineTo((p.x - p.vx * 0.025) * s, (p.y - p.vy * 0.025) * s); }
    ctx.stroke();
    ctx.restore();
  }
}

/** Porfelhő: kis, táguló, lassuló gömbök a talpnál (ugrás, landolás) vagy a falnál (falugrás). */
export class Dust implements Effect {
  private age = 0;
  private ps: { x: number; y: number; vx: number; vy: number; r: number }[] = [];
  /** nx, ny: a felület iránya, amely mentén szétterül (talajon 1, 0; falon 0, 1). */
  constructor(x: number, y: number, n: number, strength: number, nx = 1, ny = 0, private life = 0.45) {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1, v = strength * (0.5 + Math.random() * 0.8);
      this.ps.push({ x, y, vx: nx * side * v + (Math.random() - 0.5), vy: ny * side * v - Math.random() * 1.2, r: 0.05 + Math.random() * 0.06 });
    }
  }
  update(dt: number) {
    const drag = Math.exp(-6 * dt);
    for (const p of this.ps) { p.vx *= drag; p.vy *= drag; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 0.25; }
    return (this.age += dt) < this.life;
  }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = this.age / this.life;
    ctx.save();
    ctx.globalAlpha = 0.35 * (1 - k) * (1 - k);
    ctx.fillStyle = '#cfcfcf';
    ctx.beginPath();
    for (const p of this.ps) { ctx.moveTo((p.x + p.r) * s, p.y * s); ctx.arc(p.x * s, p.y * s, p.r * s, 0, Math.PI * 2); }
    ctx.fill();
    ctx.restore();
  }
}

/** Táguló gyűrű (újraéledés). */
export class Ring implements Effect {
  private age = 0;
  constructor(private x: number, private y: number, private color: string) {}
  update(dt: number) { return (this.age += dt) < 0.45; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = this.age / 0.45;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = this.color; ctx.shadowColor = this.color; ctx.shadowBlur = 0.3 * s;
    ctx.lineWidth = Math.max(2, 0.06 * s);
    ctx.beginPath(); ctx.arc(this.x * s, this.y * s, (0.3 + k * 1.2) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}
