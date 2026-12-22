import { closestSegSeg } from './geom';
import { collidePoint, type Pt } from './pointphys';
import type { Effect } from './projectiles';
import type { World } from './world';

/** Fegyverek látványa: összecsendülés, hüvelyek, füst, nyomok a felületen, elvágott kötél. A játékra nem hatnak. */
type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Két fegyver összecsap: négyágú csillanás, fehér mag és táguló gyűrű. */
export class Clash implements Effect {
  private age = 0;
  private a = rnd(-0.3, 0.3);
  constructor(private x: number, private y: number, private color: string, private size = 1) {}
  update(dt: number) { return (this.age += dt) < 0.3; }
  draw(ctx: Ctx, s: number) {
    const k = this.age / 0.3, x = this.x * s, y = this.y * s, u = this.size * s, out = 1 - (1 - k) ** 3;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = ctx.shadowColor = this.color; ctx.shadowBlur = 0.3 * s; ctx.lineWidth = Math.max(1.5, 0.07 * u * (1 - k));
    ctx.beginPath(); ctx.arc(x, y, (0.15 + 0.75 * out) * u, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = this.a + k * 0.5 + (i / 8) * TAU, r = (i % 2 ? 0.07 : i % 4 ? 0.45 : 0.85) * (1 - k * 0.7) * u;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

/** Kirepülő hüvely (vagy a gránát biztosítója): pattog, csörög, elhalványul. */
export class Casing implements Effect {
  private age = 0;
  private a = Math.random() * TAU;
  private spin = rnd(-25, 25);
  private p: Pt;
  constructor(private w: World, x: number, y: number, vx: number, vy: number, private len: number, private color: string) {
    this.p = { x, y, px: x - vx / 60, py: y - vy / 60 };
  }
  update(dt: number) {
    const p = this.p, vx = p.x - p.px, vy = p.y - p.py;
    p.px = p.x; p.py = p.y;
    p.x += vx; p.y += vy + 30 * dt * dt;
    if (collidePoint(p, 0.03, this.w, 0.4, 0.6)) this.spin *= 0.5;
    this.a += this.spin * dt;
    return (this.age += dt) < 1.4;
  }
  draw(ctx: Ctx, s: number) {
    const dx = Math.cos(this.a) * this.len * 0.5, dy = Math.sin(this.a) * this.len * 0.5, { x, y } = this.p;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1.4 - this.age) * 2.5);
    ctx.strokeStyle = this.color; ctx.lineWidth = Math.max(2, 0.045 * s); ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo((x - dx) * s, (y - dy) * s); ctx.lineTo((x + dx) * s, (y + dy) * s); ctx.stroke();
    ctx.restore();
  }
}

/** Füst: lassuló, felszálló, növekvő gomolyok. */
export class Smoke implements Effect {
  private age = 0;
  private ps: { x: number; y: number; vx: number; vy: number; r: number }[] = [];
  constructor(x: number, y: number, n: number, speed: number, private size: number, private life: number, dx = 0, dy = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * rnd(0.2, 1);
      this.ps.push({ x, y, vx: Math.cos(a) * v + dx, vy: Math.sin(a) * v + dy, r: size * rnd(0.5, 1) });
    }
  }
  update(dt: number) {
    const drag = Math.exp(-4 * dt);
    for (const p of this.ps) { p.vx *= drag; p.vy = p.vy * drag - 1.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += this.size * 1.1 * dt; }
    return (this.age += dt) < this.life;
  }
  draw(ctx: Ctx, s: number) {
    const k = this.age / this.life;
    ctx.save();
    ctx.globalAlpha = 0.26 * (1 - k) * Math.min(1, k * (this.life > 1 ? 3 : 8));   // a robbanás füstje a tűz után jön elő
    ctx.fillStyle = '#a8a4a0';
    for (const p of this.ps) { ctx.beginPath(); ctx.arc(p.x * s, p.y * s, p.r * s, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
}

export type MarkKind = 'scorch' | 'snow' | 'crack' | 'hit';
const MARK_LIFE: Record<MarkKind, number> = { scorch: 3, snow: 5, crack: 2.5, hit: 0.7 };

/** Nyom a legközelebbi felületen: izzó égés, odatapadt hó, repedés, golyónyom. A felület végén nem lóg túl. */
export class Mark implements Effect {
  private age = 0;
  /** A felület menti (u) és rá merőleges (n) alakzat, a találat helyéhez képest. */
  private bits: [number, number, number][] = [];
  private constructor(readonly kind: MarkKind, private x: number, private y: number, private tx: number, private ty: number, private nx: number, private ny: number, lo: number, hi: number, size: number) {
    const fit = (u: number) => Math.max(lo, Math.min(hi, u));
    if (kind === 'snow') for (let i = 0; i < 6; i++) this.bits.push([fit(rnd(-1, 1) * size), 0.02, rnd(0.05, 0.1)]);
    else if (kind === 'crack') {
      // Két oldalra futó, a felületbe hatoló villás repedések: egymás utáni pontok, a harmadik szám 1 = új ág
      for (const side of [-1, -0.35, 0.35, 1]) for (let i = 0; i < 4; i++) this.bits.push([fit(side * size * (i / 3) * rnd(0.8, 1.1)), -Math.abs(1.2 - Math.abs(side)) * 0.38 * (i / 3) - (i ? rnd(0, 0.07) : 0), i ? 0 : 1]);
    } else this.bits.push([fit(-size), 0, 0], [fit(size), 0, 0]);
  }

  /** null, ha nincs felület a közelben. from: a találat iránya (melyik oldalra kerüljön a nyom). */
  static on(w: World, kind: MarkKind, x: number, y: number, size: number, reach = 0.35): Mark | null {
    let best: { c: { x2: number; y2: number; d2: number }; s: World['segs'][number] } | null = null;
    for (const s of w.segs) {
      const c = closestSegSeg(x, y, x, y, s.ax, s.ay, s.bx, s.by);
      if (c.d2 < reach * reach && (!best || c.d2 < best.c.d2)) best = { c, s };
    }
    if (!best) return null;
    const { c, s } = best, len = Math.hypot(s.bx - s.ax, s.by - s.ay) || 1, tx = (s.bx - s.ax) / len, ty = (s.by - s.ay) / len;
    let nx = -ty, ny = tx;
    if ((x - c.x2) * nx + (y - c.y2) * ny < 0 || (c.d2 < 1e-9 && ny > 0)) { nx = -nx; ny = -ny; }
    const at = (c.x2 - s.ax) * tx + (c.y2 - s.ay) * ty;
    return new Mark(kind, c.x2, c.y2, tx, ty, nx, ny, -at, len - at, size);
  }

  update(dt: number) { return (this.age += dt) < MARK_LIFE[this.kind]; }
  draw(ctx: Ctx, s: number) {
    const k = this.age / MARK_LIFE[this.kind];
    const X = (u: number, n: number) => (this.x + this.tx * u + this.nx * n) * s, Y = (u: number, n: number) => (this.y + this.ty * u + this.ny * n) * s;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    if (this.kind === 'snow') {
      // Lassan elolvad
      ctx.globalAlpha = 0.9 * Math.min(1, (1 - k) * 3); ctx.fillStyle = '#eef6ff';
      for (const [u, n, r] of this.bits) { ctx.beginPath(); ctx.arc(X(u, n), Y(u, n), r * (1 - 0.6 * k) * s, 0, TAU); ctx.fill(); }
    } else if (this.kind === 'crack') {
      ctx.globalAlpha = 0.8 * (1 - k); ctx.strokeStyle = '#e8e0c8'; ctx.lineWidth = Math.max(1.5, 0.035 * s);
      ctx.beginPath();
      for (const [u, n, start] of this.bits) { if (start) ctx.moveTo(X(u, n), Y(u, n)); else ctx.lineTo(X(u, n), Y(u, n)); }
      ctx.stroke();
    } else {
      // Fehéren izzik, aztán narancs, végül sötétvörösen kihuny
      const [[a], [b]] = this.bits, big = this.kind === 'scorch';
      for (const [w, color, al, f] of [[0.13, '#ff5a1a', 0.5, 1], [0.06, '#ffd070', 1, 0.7]] as const) {
        const q = f * (1 - 0.5 * k), h = w * (big ? 1 : 0.6);
        ctx.globalAlpha = al * Math.max(0, 1 - k * (f === 1 ? 1 : 2)); ctx.fillStyle = color;
        // A két végén kihegyesedő folt
        ctx.beginPath(); ctx.moveTo(X(a * q, 0), Y(a * q, 0)); ctx.quadraticCurveTo(X(0, h), Y(0, h), X(b * q, 0), Y(b * q, 0)); ctx.quadraticCurveTo(X(0, -h), Y(0, -h), X(a * q, 0), Y(a * q, 0)); ctx.fill();
      }
    }
    ctx.restore();
  }
}

/** Elvágott kötél: a két fele elernyed, lehull és elhalványul. */
export class CutRope implements Effect {
  private age = 0;
  private ps: { x: number; y: number; vx: number; vy: number }[] = [];
  constructor(x0: number, y0: number, x1: number, y1: number, private cut: number) {
    const o = Math.random() * TAU;
    for (let i = 0; i <= 12; i++) {
      const k = i / 12;
      this.ps.push({ x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, vx: (k < cut ? -1 : 1) * Math.sign(x1 - x0) * 1.5 * Math.exp(-6 * Math.abs(k - cut)), vy: -1.2 + 1.4 * Math.sin(k * 9 + o) });
    }
  }
  update(dt: number) {
    for (const p of this.ps) { p.vy += 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    return (this.age += dt) < 0.7;
  }
  draw(ctx: Ctx, s: number) {
    ctx.save();
    ctx.globalAlpha = 1 - this.age / 0.7;
    ctx.strokeStyle = '#c8a070'; ctx.lineWidth = Math.max(1.5, 0.03 * s); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    const gap = Math.max(1, Math.min(12, Math.round(this.cut * 12)));
    this.ps.forEach((p, i) => (i === 0 || i === gap ? ctx.moveTo(p.x * s, p.y * s) : ctx.lineTo(p.x * s, p.y * s)));
    ctx.stroke();
    ctx.restore();
  }
}

/** Konfetti: szétlövődik, aztán pörögve, lebegve hullik. */
export class Confetti implements Effect {
  private age = 0;
  private bits: { x: number; y: number; vx: number; vy: number; c: string; ph: number }[];
  constructor(x: number, y: number, n: number, v: number, private life = 5) {
    const colors = ['#ff3b3b', '#3b8bff', '#3bff6a', '#ffd23b', '#ff7ae0', '#ffffff'];
    this.bits = Array.from({ length: n }, (_, i) => {
      const a = -Math.PI / 2 + rnd(-1.1, 1.1), k = v * rnd(0.35, 1);
      return { x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, c: colors[i % colors.length], ph: rnd(0, TAU) };
    });
  }
  update(dt: number) {
    const drag = Math.exp(-dt * 1.8);
    for (const b of this.bits) { b.vx *= drag; b.vy = b.vy * drag + 5 * dt; b.x += (b.vx + Math.sin(this.age * 3 + b.ph) * 0.6) * dt; b.y += b.vy * dt; }
    return (this.age += dt) < this.life;
  }
  draw(ctx: Ctx, s: number) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (this.life - this.age) * 1.5);
    for (const b of this.bits) {
      const w = 0.16 * s, h = 0.09 * s * Math.cos(this.age * 9 + b.ph);
      ctx.fillStyle = b.c; ctx.fillRect(b.x * s - w / 2, b.y * s - h / 2, w, h);
    }
    ctx.restore();
  }
}
