/** Életes játékban aki kiesett, nem csak néz: egy felhőről hógolyózhat tovább. A hógolyója nem sebez, csak kicsit lök, és kiütés
 *  sem jár érte. A robotok felhőre nem ülnek. A Game hívja. */
import { Bot } from './bot';
import type { Game } from './game';
import type { Player } from './player';
import { Shot } from './projectiles';
import { drawFigure, IDLE, strokeStyle } from './render';
import { sfx } from './sfx';

/** A kiesés után ennyivel jön a felhő; két dobás közti idő; a dobás sebessége. */
const DELAY = 1.5, GAP = 1.6, THROW = 12;
/** Magassága a kép tetejétől, sebessége, és meddig mehet ki (balra a kijelzőt nem takarja). */
const Y = 2, SPEED = 5, LEFT = 3.2, RIGHT = 1.2;
/** Felirat ennyi ideig. */
export const CLOUD_NOTE = 4;

interface Cloud { p: Player; x: number; vx: number; at: number; readyAt: number; threwAt: number; ax: number; ay: number; aiming: boolean }

export class Clouds {
  list: Cloud[] = [];
  constructor(private g: Game) {}

  /** A legutóbb felhőre került játékos (a felirathoz). */
  get newest() { return this.list.at(-1); }

  update(dt: number) {
    const g = this.g, W = g.world.W;
    for (const { p, src } of g.players) {
      if (p.lives > 0 || src instanceof Bot || g.time < p.outAt + DELAY) continue;
      let c = this.list.find((o) => o.p === p);
      const k = src.read(), aim = Math.hypot(k.aimX, k.aimY);
      if (!c) {
        // Onnan indul, ahol kiesett; a még nyomva tartott gomb ne dobjon azonnal
        c = { p, x: Math.max(LEFT, Math.min(W - RIGHT, p.x)), vx: 0, at: g.time, readyAt: g.time + 0.6, threwAt: -9, ax: 0, ay: 1, aiming: false };
        this.list.push(c);
        sfx.respawn(this.pan(c.x));
      }
      c.vx += (k.moveX * SPEED - c.vx) * Math.min(1, dt * 6);
      c.x = Math.max(LEFT, Math.min(W - RIGHT, c.x + c.vx * dt));
      if (Math.abs(k.moveX) > 0.2) p.facing = Math.sign(k.moveX);
      c.aiming = aim > 0.3;
      c.ax = c.aiming ? k.aimX / aim : 0; c.ay = c.aiming ? k.aimY / aim : 1;
      if (!k.fire || g.time < c.readyAt) continue;
      c.readyAt = g.time + GAP; c.threwAt = g.time;
      const s = new Shot('snowball', p, c.x + c.ax * 0.4, Y + c.ay * 0.4, c.ax * THROW + c.vx * 0.5, c.ay * THROW);
      s.soft = true;
      g.shots.push(s);
      sfx.throw(this.pan(c.x));
    }
  }

  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }

  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    for (const c of this.list) {
      const since = time - c.at, x = c.x * s, y = (Y + 0.04 * Math.sin(time * 1.7 + c.at)) * s, a = Math.min(1, since * 2), f = c.p.facing;
      ctx.save();
      // Felhő: körvonal, a belseje sötét, hogy a pálya vonalai ne menjenek át rajta
      strokeStyle(ctx, '#c9d6ea', s * 0.6, a * 0.85);
      ctx.beginPath();
      ctx.arc(x - 0.42 * s, y + 0.02 * s, 0.17 * s, Math.PI * 0.5, Math.PI * 1.45);
      ctx.arc(x - 0.16 * s, y - 0.1 * s, 0.22 * s, Math.PI * 1.1, Math.PI * 1.75);
      ctx.arc(x + 0.19 * s, y - 0.08 * s, 0.2 * s, Math.PI * 1.3, Math.PI * 1.9);
      ctx.arc(x + 0.45 * s, y + 0.03 * s, 0.16 * s, Math.PI * 1.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(8,12,20,0.8)'; ctx.fill(); ctx.stroke();
      ctx.restore();
      drawFigure(ctx, x, y + 0.12 * s, s * 0.9, c.p.color, { ...IDLE, facing: f, t: time, sit: true, push: Math.max(0, 1 - (time - c.threwAt) / 0.25), face: c.p.face }, a);
      // Mellette készül a következő hógolyó; ha kész, pontok mutatják, merre száll
      const ready = Math.max(0, Math.min(1, 1 - (c.readyAt - time) / GAP));
      ctx.save();
      ctx.fillStyle = '#fff'; ctx.globalAlpha = a * (ready < 1 ? 0.5 : 1);
      ctx.beginPath(); ctx.arc(x - f * 0.36 * s, y - 0.3 * s, 0.09 * s * ready, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.p.color;
      for (let i = 1; i <= 3 && ready >= 1; i++) {
        const d = 0.35 + i * 0.3;
        ctx.globalAlpha = a * (0.55 - i * 0.12);
        ctx.beginPath(); ctx.arc(x + c.ax * d * s, y + c.ay * d * s, 0.045 * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}
