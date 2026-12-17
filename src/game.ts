import { Debris } from './debris';
import type { InputSource } from './input';
import { P, Player } from './player';
import { drawPlayer, drawWorld, strokeStyle } from './render';
import type { World } from './world';

export const COLORS = ['#ff3b3b', '#3b8bff', '#3bff6a', '#ffd23b'];
export const MAX_PLAYERS = 4;

const PUSH = { REACH: 1.1, HEIGHT: 0.9, VX: 10, VY: 5, STUN: 0.3 };

export interface Slot { src: InputSource; p: Player; wasAlive: boolean }

/** Egy futó meccs: játékosok, interakciók, szétesett testek. */
export class Game {
  players: Slot[] = [];
  private debris: Debris[] = [];
  time = 0;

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
    for (const s of this.players) if (s.p.pushing) this.push(s);
    for (const d of this.debris) d.update(this.world, dt);
    this.debris = this.debris.filter((d) => !d.dead);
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
    for (const d of this.debris) d.draw(ctx, ppu);
    for (const { p } of this.players) drawPlayer(ctx, p, ppu, this.time);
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
