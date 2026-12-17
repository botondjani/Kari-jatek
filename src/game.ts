import { Crate, Plane } from './crate';
import { Debris } from './debris';
import type { InputSource } from './input';
import { P, Player } from './player';
import { Blast, type Effect, FloatText, Grenade, Shot } from './projectiles';
import { drawPlayer, drawWorld, strokeStyle } from './render';
import { randomWeapon, WEAPONS } from './weapons';
import type { World } from './world';

export const COLORS = ['#ff3b3b', '#3b8bff', '#3bff6a', '#ffd23b'];
export const MAX_PLAYERS = 4;

const PUSH = { REACH: 1.1, HEIGHT: 0.9, VX: 10, VY: 5, STUN: 0.3 };
const BLAST_R = 2.6;
const SWORD_REACH = 1.5;
const PLANE_FIRST = 4, PLANE_MIN = 9, PLANE_RAND = 6, MAX_CRATES = 2;

export interface Slot { src: InputSource; p: Player; wasAlive: boolean }

/** Egy futó meccs: játékosok, interakciók, szétesett testek. */
export class Game {
  players: Slot[] = [];
  debris: Debris[] = [];
  shots: Shot[] = [];
  grenades: Grenade[] = [];
  crates: Crate[] = [];
  planes: Plane[] = [];
  effects: Effect[] = [];
  time = 0;
  private nextPlane = PLANE_FIRST;

  constructor(readonly world: World) {}

  join(src: InputSource) {
    const used = new Set(this.players.map((s) => s.p.color));
    const color = COLORS.find((c) => !used.has(c))!;
    const p = new Player(color);
    p.spawn(this.world, this.alivePositions());
    this.players.push({ src, p, wasAlive: true });
    src.setColor?.(color);
    src.rumble?.(0.3, 0.3, 120);
  }

  private alivePositions() { return this.players.filter((s) => s.p.alive).map((s) => s.p); }

  step(dt: number, sources: InputSource[]) {
    this.time += dt;
    for (const s of sources) {
      if (this.players.length < MAX_PLAYERS && !this.players.some((pl) => pl.src === s) && s.active()) this.join(s);
    }
    for (const s of this.players) {
      const { src, p } = s;
      p.update(src.read(), this.world, dt);
      // A halál bárhonnan jöhet (kiesés, később lövés), ezért itt vesszük észre
      if (s.wasAlive && !p.alive) {
        this.debris.push(new Debris(p, p.color, dt));
        src.rumble?.(1, 1, 350);
      }
      if (p.wantsRespawn) p.spawn(this.world, this.alivePositions());
      s.wasAlive = p.alive;
    }
    for (const s of this.players) {
      if (s.p.pushing) this.push(s);
      if (s.p.firing) this.fire(s, dt);
    }
    this.updateShots(dt);
    this.updateCrates(dt);
    for (const d of this.debris) d.update(this.world, dt);
    this.debris = this.debris.filter((d) => !d.dead);
    this.effects = this.effects.filter((e) => e.update(dt));
  }

  /** Eltalálhatja-e a lövő a célt. Csapatmódban itt lesz a friendly fire tiltása. */
  canHit(attacker: Player, target: Player) { return attacker !== target; }

  private slotOf(p: Player) { return this.players.find((s) => s.p === p)!; }

  private targetsFor(owner: Player) {
    return this.players.map((s) => s.p).filter((q) => q.alive && q.invuln <= 0 && this.canHit(owner, q));
  }

  private fire(a: Slot, dt: number) {
    const p = a.p, sx = p.x, sy = p.y - 0.7, ax = p.aimX, ay = p.aimY;
    switch (p.weapon) {
      case 'pistol':
        this.shots.push(new Shot('bullet', p, sx, sy, ax * 32, ay * 32));
        a.src.rumble?.(0, 0.25, 50);
        break;
      case 'shotgun': {
        const base = Math.atan2(ay, ax);
        for (let i = 0; i < 6; i++) {
          const ang = base + (Math.random() - 0.5) * 0.35, v = 26 + Math.random() * 4;
          this.shots.push(new Shot('pellet', p, sx, sy, Math.cos(ang) * v, Math.sin(ang) * v));
        }
        p.knockback(p.vx - ax * 6, p.vy - ay * 5, 0.12);   // visszarúgás
        a.src.rumble?.(0.8, 0.6, 120);
        break;
      }
      case 'snowball':
        this.shots.push(new Shot('snowball', p, sx, sy, ax * 17 + p.vx * 0.3, ay * 17 - 2));
        break;
      case 'grenade': {
        // Célzás nélkül előre-felfelé dob
        let gx = ax, gy = p.aiming ? ay : -0.6;
        const m = Math.hypot(gx, gy); gx /= m; gy /= m;
        this.grenades.push(new Grenade(p, sx, sy, gx * 12 + p.vx * 0.4, gy * 12 + p.vy * 0.2, dt));
        break;
      }
      case 'sword':
        for (const q of this.targetsFor(p)) {
          const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
          if (d > SWORD_REACH || (d > 0.5 && (dx * ax + dy * ay) / d < 0.25)) continue;
          q.hurt(999, p.facing * 9, -5, 0.3);
          this.slotOf(q).src.rumble?.(1, 1, 300);
        }
        a.src.rumble?.(0.3, 0.3, 80);
        break;
    }
  }

  private updateShots(dt: number) {
    for (const sh of this.shots) {
      const q = sh.update(this.world, dt, this.targetsFor(sh.owner));
      if (!q) continue;
      const v = Math.hypot(sh.vx, sh.vy) || 1, dx = sh.vx / v, dy = sh.vy / v;
      if (sh.kind === 'bullet') q.hurt(34, dx * 5, dy * 5 - 2, 0.12);
      else if (sh.kind === 'pellet') q.hurt(40 * Math.max(0.15, Math.min(1, 1 - (sh.travelled - 1.5) / 5)), dx * 4.5, dy * 4.5 - 2, 0.15);
      else q.hurt(0, dx * 9, -4, 0.35);   // hógolyó: csak lök
      this.slotOf(q).src.rumble?.(0.5, 0.6, 120);
    }
    this.shots = this.shots.filter((s) => !s.dead);

    for (const g of this.grenades) {
      g.update(this.world, dt);
      if (g.exploded) this.explode(g);
    }
    this.grenades = this.grenades.filter((g) => !g.exploded);
  }

  private explode(g: Grenade) {
    this.effects.push(new Blast(g.x, g.y, BLAST_R));
    for (const s of this.players) {
      const q = s.p;
      if (!q.alive) continue;
      const dx = q.x - g.x, dy = q.y - 0.5 - g.y, d = Math.hypot(dx, dy) || 0.01;
      const k = 1 - d / BLAST_R;
      if (k <= 0) continue;
      s.src.rumble?.(k, k, 250);
      if (q.invuln > 0 || !this.canHit(g.owner, q)) continue;
      q.hurt(30 + 110 * k, (dx / d) * (5 + 11 * k), (dy / d) * (5 + 11 * k) - 4 * k, 0.35);
    }
  }

  private updateCrates(dt: number) {
    if ((this.nextPlane -= dt) <= 0 && !this.planes.length && this.crates.length < MAX_CRATES && this.world.segs.some((s) => s.walkable)) {
      const t = this.world.randomFloorPoint();
      this.planes.push(new Plane(this.world, Math.max(0.5, Math.min(this.world.W - 0.5, t.x))));
      this.nextPlane = PLANE_MIN + Math.random() * PLANE_RAND;
    }
    for (const pl of this.planes) { const c = pl.update(dt); if (c) this.crates.push(c); }
    this.planes = this.planes.filter((pl) => !pl.gone(this.world));
    for (const c of this.crates) {
      c.update(this.world, dt);
      for (const { src, p } of this.players) {
        if (!p.alive || c.gone || Math.hypot(p.x - c.cx, p.y - 0.5 - c.cy) > 0.65) continue;
        const w = randomWeapon(p.weapon);
        p.pickUp(w);
        c.age = Infinity;
        this.effects.push(new FloatText(WEAPONS[w].name, p.x, p.y - 1.3, p.color));
        src.rumble?.(0.2, 0.5, 100);
      }
    }
    this.crates = this.crates.filter((c) => !c.gone);
  }

  private push(a: Slot) {
    const p = a.p;
    let hit = false;
    for (const b of this.players) {
      const q = b.p;
      if (b === a || !q.alive || q.invuln > 0) continue;
      const dx = (q.x - p.x) * p.facing;
      if (dx < -0.2 || dx > PUSH.REACH || Math.abs(q.y - p.y) > PUSH.HEIGHT) continue;
      q.knockback(p.facing * PUSH.VX, -PUSH.VY, PUSH.STUN);
      b.src.rumble?.(0.7, 0.5, 180);
      hit = true;
    }
    if (hit) a.src.rumble?.(0, 0.4, 80);
  }

  draw(ctx: CanvasRenderingContext2D, showSolid: boolean) {
    const ppu = this.world.ppu;
    drawWorld(ctx, this.world, showSolid);
    for (const c of this.crates) c.draw(ctx, ppu, this.time);
    for (const pl of this.planes) pl.draw(ctx, ppu);
    for (const d of this.debris) d.draw(ctx, ppu);
    for (const g of this.grenades) g.draw(ctx, ppu, this.time);
    for (const { p } of this.players) drawPlayer(ctx, p, ppu, this.time);
    for (const sh of this.shots) sh.draw(ctx, ppu);
    for (const e of this.effects) e.draw(ctx, ppu);
    this.drawLives(ctx, ppu);
  }

  /** Életek: játékosonként kis fejek a kép tetején. */
  private drawLives(ctx: CanvasRenderingContext2D, ppu: number) {
    const r = Math.max(4, ppu * 0.09), gap = r * 3, group = gap * P.LIVES + r * 3;
    const n = this.players.length, x0 = ctx.canvas.width / 2 - (n * group) / 2 + r * 2;
    this.players.forEach(({ p }, i) => {
      for (let k = 0; k < P.LIVES; k++) {
        ctx.save();
        strokeStyle(ctx, p.color, ppu * 0.5, k < p.lives ? 0.9 : 0.15);
        ctx.beginPath();
        ctx.arc(x0 + i * group + k * gap, r * 2.5, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    });
  }
}
