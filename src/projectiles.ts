import { closestSegSeg, distPointSeg } from './geom';
import { P, type Player } from './player';
import { collidePoint, crossT, type Pt } from './pointphys';
import { drawWeapon } from './render';
import type { WeaponKind } from './weapons';
import type { World } from './world';

/** Pont távolsága a játékos testétől (kapszula); a kilógó végtagok miatt kicsit bővebb. */
export const bodyDist = (x: number, y: number, q: Player) => distPointSeg(x, y, q.x, q.y - q.height + P.R, q.x, q.y - P.R);

/** Az x0→x1 úton az első (a kiindulóponthoz legközelebbi) eltalált játékos és a találat helye. */
function firstHit(x0: number, y0: number, x1: number, y1: number, targets: Player[], r: number) {
  let best: { q: Player; x: number; y: number; d: number } | null = null;
  for (const q of targets) {
    const c = closestSegSeg(x0, y0, x1, y1, q.x, q.y - q.height + P.R, q.x, q.y - P.R);
    if (c.d2 >= r * r) continue;
    const d = Math.hypot(c.x1 - x0, c.y1 - y0);
    if (!best || d < best.d) best = { q, x: c.x1, y: c.y1, d };
  }
  return best;
}

export type ShotKind = 'bullet' | 'pellet' | 'snowball';

/** Lövedék: egyenes vagy enyhén ívelő pálya, a tömör vonalakon megáll, az átjárhatón átrepül. */
export class Shot {
  life: number;
  /** A kilövés (vagy visszaütés) óta eltelt idő. */
  age = 0;
  dead = false;
  /** Falba (tömör vonalba) csapódott. */
  hitWall = false;
  private ox: number; private oy: number;

  constructor(
    readonly kind: ShotKind, public owner: Player,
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
    this.age += dt;
    if ((this.life -= dt) <= 0) { this.dead = true; return null; }
    this.vy += this.gravity * dt;
    const x0 = this.x, y0 = this.y;
    let x1 = x0 + this.vx * dt, y1 = y0 + this.vy * dt;
    let tWall = 1;
    for (const s of w.segs) {
      // A hógolyó az átjárható platformon is megáll, ha felülről esik rá
      if (s.kind !== 'solid' && !(this.kind === 'snowball' && s.kind === 'oneway' && this.vy > 0)) continue;
      const t = crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by);
      if (t !== null && t < tWall) tWall = t;
    }
    if (tWall < 1) { x1 = x0 + (x1 - x0) * tWall; y1 = y0 + (y1 - y0) * tWall; }
    // A kapszulán túl a kilógó kar és láb is számít (futás közben ~0,3-ig ér ki)
    const r = P.R + (this.kind === 'snowball' ? 0.12 : 0.1);
    const h = firstHit(x0, y0, x1, y1, targets, r);
    if (h) { this.dead = true; this.x = h.x; this.y = h.y; return h.q; }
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
      // Lemaradó hópelyhek
      ctx.shadowBlur = 0;
      for (let i = 1; i <= 4; i++) {
        const b = Math.min(this.age, i * 0.016);
        ctx.globalAlpha = 0.5 - i * 0.1;
        ctx.beginPath(); ctx.arc((this.x - this.vx * b) * s, (this.y - this.vy * b + 0.03 * Math.sin(this.age * 40 + i * 2)) * s, (0.075 - i * 0.012) * s, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // Elkeskenyedő fénycsík, elöl fehér maggal
      const v = Math.hypot(this.vx, this.vy) || 1, dx = this.vx / v, dy = this.vy / v, len = Math.min(this.travelled, this.kind === 'bullet' ? 0.9 : 0.4);
      for (const [c, w, l] of [[this.owner.color, this.kind === 'bullet' ? 0.045 : 0.03, len], ['#ffffff', 0.022, len * 0.45]] as const) {
        ctx.fillStyle = ctx.shadowColor = c; ctx.shadowBlur = 0.15 * s;
        ctx.beginPath();
        ctx.moveTo((this.x + dx * w * 1.5) * s, (this.y + dy * w * 1.5) * s);
        ctx.lineTo((this.x - dy * w) * s, (this.y + dx * w) * s);
        ctx.lineTo((this.x - dx * l) * s, (this.y - dy * l) * s);
        ctx.lineTo((this.x + dy * w) * s, (this.y - dx * w) * s);
        ctx.closePath(); ctx.fill();
      }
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
  private angle = 0;
  private p: Pt;

  constructor(public owner: Player, x: number, y: number, vx: number, vy: number, dt: number) {
    this.p = { x, y, px: x - vx * dt, py: y - vy * dt };
  }

  get x() { return this.p.x; }
  get y() { return this.p.y; }
  /** Elütés (kard, kalapács): új sebesség, és onnantól az ütőé. */
  bat(by: Player, vx: number, vy: number, dt: number) { this.owner = by; this.p.px = this.p.x - vx * dt; this.p.py = this.p.y - vy * dt; this.fuse = Math.max(this.fuse, 0.5); }
  get exploded() { return this.fuse <= 0; }
  /** Sebesség (a lépés 1/60 mp). */
  get vx() { return (this.p.x - this.p.px) * 60; }
  get vy() { return (this.p.y - this.p.py) * 60; }

  update(w: World, dt: number) {
    this.fuse -= dt;
    const p = this.p;
    const vx = (p.x - p.px) * 0.998, vy = (p.y - p.py) * 0.998;
    p.px = p.x; p.py = p.y;
    p.x += vx; p.y += vy + 30 * dt * dt;
    const speed = Math.hypot(vx, vy) / dt;
    this.angle += vx * 5;
    this.bounced = collidePoint(p, 0.1, w, 0.45, 0.75) && speed > 3;
  }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    ctx.save();
    // Repülés közben halvány ív mögötte
    for (let i = 1; i <= 4; i++) {
      const b = Math.min(FUSE - this.fuse, i * 0.02);
      ctx.globalAlpha = Math.max(0, 0.3 - i * 0.06); ctx.fillStyle = '#9fd36b';
      ctx.beginPath(); ctx.arc((this.x - this.vx * b) * s, (this.y - this.vy * b) * s, (0.08 - i * 0.012) * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawWeapon(ctx, 'grenade', this.x * s, this.y * s, Math.cos(this.angle), Math.sin(this.angle), 1, s * 1.15);
    // Gyorsuló villogás a robbanás előtt, a végén vörösen dagad
    const hot = Math.max(0, 1 - this.fuse / 0.5), on = Math.floor(time * (this.fuse < 0.6 ? 16 : 6)) % 2 === 0;
    ctx.fillStyle = ctx.shadowColor = '#ff4040'; ctx.shadowBlur = 0.25 * s;
    ctx.globalAlpha = on ? 0.9 : 0.2;
    ctx.beginPath(); ctx.arc(this.x * s, this.y * s, (0.035 + 0.1 * hot) * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

const BOOM = { V: 15, OUT: 0.36, PULL: 48, MAX: 17, LIFE: 4, CATCH: 0.5 };

/** Bumeráng: előre repül, aztán visszafordul a dobójához (falon át is), és mindkét úton sebez (egy úton mindenkit egyszer). */
export class Boomerang {
  t = 0;
  back = false;
  dead = false;
  /** Visszaért a dobó kezébe. */
  caught = false;
  spin = 0;
  hits = new Set<Player>();
  trail: { x: number; y: number }[] = [];

  constructor(readonly owner: Player, public x: number, public y: number, public vx: number, public vy: number) {}

  /** Visszafordítás (falnak ütközve vagy kardtól). */
  turn() { if (!this.back) { this.back = true; this.hits.clear(); } }

  /** Mozgatás; az eltalált játékosokat adja vissza. */
  update(w: World, dt: number, targets: Player[]): Player[] {
    this.t += dt;
    this.spin += dt * 22;
    if (this.t > BOOM.OUT) this.turn();
    const o = this.owner;
    if (!o.alive || this.t > BOOM.LIFE) { this.dead = true; return []; }
    if (this.back) {
      // Gyorsulás a dobó keze felé, oldalirányban csillapítva, hogy ne keringjen körülötte
      const dx = o.x - this.x, dy = o.y - 0.7 - this.y, d = Math.hypot(dx, dy) || 1;
      this.vx += (dx / d) * BOOM.PULL * dt; this.vy += (dy / d) * BOOM.PULL * dt;
      const along = (this.vx * dx + this.vy * dy) / d, side = 1 - Math.min(1, 4 * dt);
      this.vx = (dx / d) * along + (this.vx - (dx / d) * along) * side;
      this.vy = (dy / d) * along + (this.vy - (dy / d) * along) * side;
      const v = Math.hypot(this.vx, this.vy);
      if (v > BOOM.MAX) { this.vx *= BOOM.MAX / v; this.vy *= BOOM.MAX / v; }
      if (d < BOOM.CATCH) { this.dead = this.caught = true; return []; }
    } else {
      this.vx *= 1 - 1.2 * dt; this.vy *= 1 - 1.2 * dt;
    }
    const x0 = this.x, y0 = this.y, x1 = x0 + this.vx * dt, y1 = y0 + this.vy * dt;
    if (!this.back) {
      for (const s of w.segs) {
        if (s.kind !== 'solid' || crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by) === null) continue;
        this.turn(); this.vx *= -0.5; this.vy *= -0.5;
        return [];
      }
    }
    this.x = x1; this.y = y1;
    this.trail.push({ x: x0, y: y0 });
    if (this.trail.length > 6) this.trail.shift();
    const hit: Player[] = [];
    for (const q of targets) {
      if (this.hits.has(q)) continue;
      const c = closestSegSeg(x0, y0, x1, y1, q.x, q.y - q.height + P.R, q.x, q.y - P.R);
      if (c.d2 < (P.R + 0.16) ** 2) { this.hits.add(q); hit.push(q); }
    }
    return hit;
  }

  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    this.trail.forEach((p, i) => {
      ctx.globalAlpha = 0.08 + 0.05 * i;
      drawWeapon(ctx, 'boomerang', p.x * s, p.y * s, Math.cos(this.spin - (6 - i) * 0.35), Math.sin(this.spin - (6 - i) * 0.35), 1, s);
    });
    // Örvénylő ívek a pörgés nyomán
    ctx.strokeStyle = '#ffc070'; ctx.lineWidth = Math.max(1.5, 0.03 * s); ctx.lineCap = 'round'; ctx.globalAlpha = 0.45;
    for (const o of [0, Math.PI]) { ctx.beginPath(); ctx.arc(this.x * s, this.y * s, 0.3 * s, this.spin + o - 1.3, this.spin + o - 0.2); ctx.stroke(); }
    ctx.globalAlpha = 1;
    drawWeapon(ctx, 'boomerang', this.x * s, this.y * s, Math.cos(this.spin), Math.sin(this.spin), 1, s);
    ctx.restore();
  }
}

/** Eldobott (△) vagy elhasznált fegyver: pörögve repül, leesik, elhalványul. Eldobva az első ellenfelet meglöki. */
/** Elejtett fegyver: ennyi ideig fekszik a földön. */
export const LOOT_LIFE = 8;

export class Tossed {
  age = 0;
  /** Lökéstől elejtett fegyver: a megmaradt lövésekkel és idővel felvehető (from: aki elejtette). */
  loot: { ammo: number; time: number; from: Player } | null = null;
  taken = false;
  private p: Pt;
  private angle = 0;
  private spin: number;

  constructor(readonly kind: WeaponKind, public owner: Player, x: number, y: number, vx: number, vy: number, dt: number, public harmful: boolean) {
    this.p = { x, y, px: x - vx * dt, py: y - vy * dt };
    this.spin = (vx >= 0 ? 1 : -1) * (harmful ? 16 : 7);
  }

  get x() { return this.p.x; }
  get y() { return this.p.y; }
  /** Visszaütés (kard, kesztyű): az ütőé lesz, és az addigi gazdájára veszélyes. */
  bat(by: Player, vx: number, vy: number, dt: number) { this.owner = by; this.harmful = true; this.age = 0; this.kick(vx, vy, dt); }
  /** Meglökés (robbanás, kalapács). */
  kick(vx: number, vy: number, dt: number) { this.p.px = this.p.x - vx * dt; this.p.py = this.p.y - vy * dt; this.spin = (vx >= 0 ? 1 : -1) * 14; }
  get dead() { return this.taken || this.age > (this.loot ? LOOT_LIFE : 2) || this.p.y > 50; }

  /** Mozgatás; az eltalált játékost adja vissza (csak az elsőt, utána ártalmatlan). */
  update(w: World, dt: number, targets: Player[]): Player | null {
    this.age += dt;
    const p = this.p, vx = (p.x - p.px) * 0.995, vy = (p.y - p.py) * 0.995;
    p.px = p.x; p.py = p.y;
    p.x += vx; p.y += vy + 30 * dt * dt;
    this.angle += this.spin * dt;
    if (collidePoint(p, 0.08, w, 0.35, 0.6)) { this.harmful = false; this.spin *= 0.6; }
    if (!this.harmful) return null;
    const q = targets.find((q) => bodyDist(p.x, p.y, q) < P.R + 0.18);
    if (!q) return null;
    this.harmful = false;
    // Visszapattan róla
    p.px = p.x + vx * 0.4; p.py = p.y + vy * 0.2 + 3 * dt;
    return q;
  }

  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    if (this.loot) { if (this.age > LOOT_LIFE - 2 && Math.floor(this.age * 8) % 2 === 0) { ctx.restore(); return; } }   // eltűnés előtt villog
    else ctx.globalAlpha = Math.min(1, (2 - this.age) * 2);
    const dx = Math.cos(this.angle), dy = Math.sin(this.angle);
    // A fegyver közepe körül pörög
    drawWeapon(ctx, this.kind, (this.x - dx * 0.2) * s, (this.y - dy * 0.2) * s, dx, dy, 1, s);
    ctx.restore();
  }
}

export const PEEL_LIFE = 20;

/** Banánhéj: a földre esik, és aki rálép, elcsúszik rajta (a dobója az első fél másodpercben nem). */
export class Peel {
  age = 0;
  used = false;
  private p: Pt;
  private angle: number;

  constructor(readonly owner: Player, x: number, y: number, vx: number, vy: number, dt: number) {
    this.p = { x, y, px: x - vx * dt, py: y - vy * dt };
    this.angle = Math.random() * 6;
  }

  get x() { return this.p.x; }
  get y() { return this.p.y; }
  /** Meglökés (robbanás, kalapács). */
  kick(vx: number, vy: number, dt: number) { this.p.px = this.p.x - vx * dt; this.p.py = this.p.y - vy * dt; }
  get dead() { return this.used || this.age > PEEL_LIFE || this.p.y > 50; }

  update(w: World, dt: number) {
    this.age += dt;
    const p = this.p, vx = (p.x - p.px) * 0.99, vy = (p.y - p.py) * 0.99;
    p.px = p.x; p.py = p.y;
    p.x += vx; p.y += vy + 30 * dt * dt;
    if (collidePoint(p, 0.06, w, 0.1, 0.3)) this.angle *= 0.8;
    else this.angle += vx * 8;
  }

  /** Rálépett-e (talpa a héjon). */
  touches(q: Player) { return Math.abs(q.x - this.x) < 0.28 && Math.abs(q.y - this.y) < 0.3; }

  draw(ctx: CanvasRenderingContext2D, s: number) {
    ctx.save();
    // Az utolsó 3 másodpercben villog
    ctx.globalAlpha = PEEL_LIFE - this.age < 3 && Math.floor(this.age * 8) % 2 === 0 ? 0.3 : 1;
    ctx.translate(this.x * s, (this.y - 0.04) * s); ctx.rotate(Math.sin(this.angle) * 0.3);
    ctx.strokeStyle = ctx.shadowColor = '#ffe14a'; ctx.shadowBlur = 0.12 * s;
    ctx.lineWidth = Math.max(2, 0.05 * s); ctx.lineCap = 'round';
    // Három szétnyílt héjcsík, középen a szár
    ctx.beginPath();
    for (const a of [-1, 0, 1]) { ctx.moveTo(0, 0); ctx.quadraticCurveTo(a * 0.14 * s, -0.02 * s, a * 0.2 * s, 0.03 * s - (a ? 0 : 0.08 * s)); }
    ctx.stroke();
    ctx.strokeStyle = ctx.shadowColor = '#8a6a2a';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -0.07 * s); ctx.stroke();
    ctx.restore();
  }
}

export const HOOK = { V: 30, RANGE: 9, BACK: 36 };

/** Csáklya: a célzás irányába repül; vonalba akad (oda húzza a dobóját), vagy ellenfelet ránt magához. */
export class Hook {
  state: 'fly' | 'drag' | 'stuck' | 'back' = 'fly';
  dead = false;
  /** Fal: ebben a lépésben ütközött (hanghoz). */
  hitWall = false;
  /** Akit épp ránt. */
  target: Player | null = null;
  private dist = 0;
  private age = 0;

  /** climb: mászóhorog (falba akad és a dobóját húzza, játékost nem talál); különben csáklya (játékost ránt). */
  constructor(readonly owner: Player, public x: number, public y: number, public vx: number, public vy: number, readonly climb = false) {}

  /** A dobó keze (a kötél vége). */
  get hand() { const o = this.owner; return { x: o.x + o.facing * 0.2 * o.mods.scale, y: o.y - 0.7 * o.mods.scale }; }

  /** Egyenesen repül. Csáklya: falba ütközve visszajön, játékost eltalálva magához rántja (a Game indítja a húzást).
   *  Mászóhorog: falba akadva a dobóját húzza oda. */
  update(w: World, dt: number, targets: Player[]): Player | null {
    if (this.dead || !this.owner.alive) { this.dead = true; return null; }
    this.hitWall = false;
    this.age += dt;
    if (this.state === 'stuck') { if (!this.owner.climb) this.state = 'back'; return null; }
    if (this.state === 'drag') {
      const q = this.target!;
      if (!q.alive || !q.pull) { this.state = 'back'; this.target = null; return null; }
      this.x = q.x; this.y = q.y - q.height * 0.6;
      return null;
    }
    if (this.state === 'back') {
      const h = this.hand, dx = h.x - this.x, dy = h.y - this.y, d = Math.hypot(dx, dy);
      if (d < HOOK.BACK * dt + 0.1) { this.dead = true; return null; }
      this.x += (dx / d) * HOOK.BACK * dt; this.y += (dy / d) * HOOK.BACK * dt;
      return null;
    }
    const x0 = this.x, y0 = this.y, x1 = x0 + this.vx * dt, y1 = y0 + this.vy * dt;
    let tWall = 1;
    for (const s of w.segs) {
      const t = crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by);
      if (t !== null && t < tWall) tWall = t;
    }
    const ex = x0 + (x1 - x0) * tWall, ey = y0 + (y1 - y0) * tWall;
    const h = this.climb ? null : firstHit(x0, y0, ex, ey, targets, P.R + 0.15);
    if (h) { this.x = h.x; this.y = h.y; this.state = 'drag'; this.target = h.q; return h.q; }
    this.x = ex; this.y = ey;
    this.dist += Math.hypot(ex - x0, ey - y0);
    if (tWall < 1) {
      this.hitWall = true;
      if (this.climb) { this.state = 'stuck'; this.owner.climb = { x: ex, y: ey, t: P.CLIMB_T }; }
      else this.state = 'back';
    }
    else if (this.dist > HOOK.RANGE || ey > w.H + 1 || ex < -1 || ex > w.W + 1) this.state = 'back';
    return null;
  }

  draw(ctx: CanvasRenderingContext2D, s: number) {
    const h = this.hand, a = Math.atan2(this.y - h.y, this.x - h.x);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#c8a070'; ctx.lineWidth = Math.max(1.5, 0.025 * s);
    const L = Math.hypot(this.x - h.x, this.y - h.y), taut = this.state === 'drag' || this.state === 'stuck';
    const amp = taut ? 0.05 * Math.max(0, 1 - this.dist / 9) : Math.min(0.16, L * 0.06);
    ctx.beginPath(); ctx.moveTo(h.x * s, h.y * s);
    for (let i = 1; i <= 16; i++) {
      const k = i / 16, w = amp * Math.sin(k * Math.PI) * Math.sin(k * 14 - this.age * 38);
      ctx.lineTo((h.x + (this.x - h.x) * k - Math.sin(a) * w) * s, (h.y + (this.y - h.y) * k + Math.cos(a) * w) * s);
    }
    ctx.stroke();
    ctx.translate(this.x * s, this.y * s); ctx.rotate(a);
    ctx.strokeStyle = ctx.shadowColor = this.climb ? '#ffcf5a' : '#d8dce8'; ctx.shadowBlur = 0.1 * s; ctx.lineWidth = Math.max(2, 0.045 * s);
    ctx.beginPath();
    ctx.moveTo(-0.12 * s, 0); ctx.lineTo(0.02 * s, 0);
    for (const k of [-1, 1]) { ctx.moveTo(0.02 * s, 0); ctx.quadraticCurveTo(0.08 * s, k * 0.02 * s, 0.03 * s, k * 0.11 * s); }
    ctx.stroke();
    ctx.restore();
  }
}

/** Rövid ideig látható effekt: robbanás, kardsuhintás nyoma, felirat. */
export interface Effect { update(dt: number): boolean; draw(ctx: CanvasRenderingContext2D, s: number): void }

/** Lézersugár: cikázó, fényes vonal, gyorsan elhalványul. */
export class Beam implements Effect {
  private age = 0;
  constructor(private pts: { x: number; y: number }[], private color: string) {}
  update(dt: number) { return (this.age += dt) < 0.3; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = 1 - this.age / 0.3;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [w, c, a] of [[0.14, this.color, 0.5], [0.05, '#ffffff', 1]] as const) {
      ctx.globalAlpha = a * k; ctx.strokeStyle = ctx.shadowColor = c; ctx.shadowBlur = 0.3 * s;
      ctx.lineWidth = Math.max(1.5, w * s * (0.5 + k / 2));
      ctx.beginPath();
      this.pts.forEach((p, i) => (i ? ctx.lineTo(p.x * s, p.y * s) : ctx.moveTo(p.x * s, p.y * s)));
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** Robbanás: fehér villanás, szétgomolygó tűz, lökéshullám-gyűrű a hatótávig. */
export class Blast implements Effect {
  private age = 0;
  private lobes = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2 + Math.random() * 0.5, d: 0.25 + Math.random() * 0.4, r: 0.2 + Math.random() * 0.14 }));
  constructor(private x: number, private y: number, private r: number) {}
  update(dt: number) { return (this.age += dt) < 0.5; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = this.age / 0.5, out = easeOutQ(k), R = this.r * s, x = this.x * s, y = this.y * s;
    ctx.save();
    // Kívülről befelé: vörös, narancs, sárga; a belső hamarabb kihuny
    ctx.shadowColor = '#ff7020';
    for (const [c, size, end] of [['#d83a10', 1, 1], ['#ff8a20', 0.78, 0.85], ['#ffe08a', 0.5, 0.6]] as const) {
      ctx.globalAlpha = 0.85 * Math.max(0, 1 - k / end); ctx.fillStyle = c; ctx.shadowBlur = size === 1 ? 0.5 * s : 0;
      ctx.beginPath();
      for (const l of this.lobes) {
        const d = l.d * (0.35 + 0.65 * out) * R, r = l.r * size * (0.7 + 0.5 * out) * (1 - 0.75 * k * k) * R, px = x + Math.cos(l.a) * d, py = y + Math.sin(l.a) * d - k * 0.25 * R;
        ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    // Az első pillanatban fehéren villan, és rögtön összehúzódik
    const f = Math.max(0, 1 - k * 5);
    ctx.globalAlpha = Math.min(1, f * 2); ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#fff0c0'; ctx.shadowBlur = 0.6 * s;
    ctx.beginPath(); ctx.arc(x, y, R * 0.55 * f, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffc070'; ctx.lineWidth = Math.max(2, 0.09 * s * (1 - k));
    ctx.beginPath(); ctx.arc(x, y, R * (0.3 + 0.7 * out), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

export class FloatText implements Effect {
  private age = 0;
  constructor(private text: string, readonly x: number, public y: number, private color: string) {}
  /** Most jelent meg. */
  fresh = true;
  update(dt: number) { this.fresh = !this.age; return (this.age += dt) < 1.2; }
  /** Ha takarná a másikat, fölé kerül. */
  above(o: FloatText) {
    const half = 0.1 * (this.text.length + o.text.length), y = o.y - o.age * 0.6;
    if (Math.abs(this.x - o.x) < half && Math.abs(this.y - y) < 0.4) this.y = y - 0.42;
  }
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

/** Torkolattűz: két-három képkockányi fényes csillag a cső előtt, a lövés irányába nyúlva. */
export class Flash implements Effect {
  private age = 0;
  constructor(private x: number, private y: number, private dx: number, private dy: number, private size: number) {}
  update(dt: number) { return (this.age += dt) < 0.08; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = this.age / 0.08, L = this.size * (1 - 0.4 * k) * s, w = L * 0.35, x = this.x * s, y = this.y * s, nx = -this.dy, ny = this.dx;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = ctx.shadowColor = '#ffd870'; ctx.shadowBlur = 0.3 * s;
    ctx.beginPath();
    ctx.moveTo(x - this.dx * L * 0.2, y - this.dy * L * 0.2);
    ctx.lineTo(x + nx * w, y + ny * w);
    ctx.lineTo(x + this.dx * L, y + this.dy * L);
    ctx.lineTo(x - nx * w, y - ny * w);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, w * 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/** Becsapódás: gyorsan táguló fehér villanás és szétálló csíkok (erős találatnál). */
export class Impact implements Effect {
  private age = 0;
  private rays: number[];
  constructor(private x: number, private y: number, private color: string, private size = 1) {
    this.rays = Array.from({ length: 6 }, (_, i) => (i / 6) * Math.PI * 2 + Math.random() * 0.6);
  }
  update(dt: number) { return (this.age += dt) < 0.18; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = this.age / 0.18, r = (0.12 + 0.45 * easeOutQ(k)) * this.size * s, x = this.x * s, y = this.y * s;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = this.color; ctx.shadowBlur = 0.3 * s;
    ctx.beginPath(); ctx.arc(x, y, r * 0.55 * (1 - k), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = this.color; ctx.lineWidth = Math.max(2, 0.05 * s * (1 - k)); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const a of this.rays) { const c = Math.cos(a), d = Math.sin(a); ctx.moveTo(x + c * r * 0.6, y + d * r * 0.6); ctx.lineTo(x + c * r * 1.3, y + d * r * 1.3); }
    ctx.stroke();
    ctx.restore();
  }
}

/** Lökéshullám a talajon (kalapács): két oldalra futó ív és por. */
export class Shockwave implements Effect {
  private age = 0;
  constructor(private x: number, private y: number, private r: number) {}
  update(dt: number) { return (this.age += dt) < 0.4; }
  draw(ctx: CanvasRenderingContext2D, s: number) {
    const k = this.age / 0.4, d = this.r * easeOutQ(k), h = 0.35 * (1 - k);
    ctx.save();
    ctx.globalAlpha = 0.9 * (1 - k);
    ctx.strokeStyle = '#e8e0c8'; ctx.shadowColor = '#e8e0c8'; ctx.shadowBlur = 0.2 * s;
    ctx.lineWidth = Math.max(2, 0.07 * s * (1 - k * 0.5)); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const side of [-1, 1]) {
      const x = (this.x + side * d) * s, y = this.y * s;
      ctx.moveTo(x - side * 0.12 * s, y - h * s); ctx.quadraticCurveTo(x + side * 0.1 * s, y - h * 0.5 * s, x, y);
    }
    // repedés a talajon
    ctx.moveTo((this.x - d * 0.5) * s, this.y * s); ctx.lineTo((this.x + d * 0.5) * s, this.y * s);
    ctx.stroke();
    ctx.restore();
  }
}
const easeOutQ = (k: number) => 1 - (1 - k) * (1 - k);
