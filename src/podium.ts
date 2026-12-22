/** Kupaátadás: a játékosok hátulról az elsőig sorban a dobogóra pottyannak, a győztesre korona és konfetti hullik. */
import type { Cup } from './cup';
import { Confetti } from './fx';
import { sfx } from './sfx';
import { glowText, Stage, type Line } from './stage';

const FLOOR = 8.7;
/** Helyezésenként: a fok közepe és magassága (a 4. a földön áll mellette). */
const STEPS: [number, number][] = [[0, 2], [-2.3, 1.25], [2.3, 0.7], [4.9, 0]];
/** Az első érkezés, és két érkezés között eltelt idő; a győztes előtt ennyivel hosszabb a szünet. */
const FIRST = 0.8, GAP = 1.1, DRUM = 0.9;

export class Podium {
  private s: Stage;
  private t = 0;
  /** Érkezési sorrendben (hátulról): melyik fokra, mikor. */
  private queue: { i: number; step: number; at: number; color: string; place: number; here: boolean }[];
  private nextBurst = 0;

  constructor(cv: HTMLCanvasElement, cup: Cup) {
    const list = cup.standings, half = 1.05;
    const lines: Line[] = [[-7, FLOOR, 7, FLOOR]];
    STEPS.slice(0, Math.min(3, list.length)).forEach(([x, h]) => lines.push([x - half, FLOOR - h, x + half, FLOOR - h], [x - half, FLOOR - h, x - half, FLOOR], [x + half, FLOOR - h, x + half, FLOOR]));
    this.s = new Stage(cv, lines, list.map((m) => ({ name: m.name, color: m.color })));
    this.queue = list.map((m, i) => ({ i, step: i, at: FIRST + (list.length - 1 - i) * GAP + (i === 0 ? DRUM : 0), color: m.color, place: cup.placeOf(m), here: false })).reverse();
    this.queue.forEach((q) => this.s.put(q.i, STEPS[q.step][0], -3 - q.i));
  }

  /** Mindenki a helyén van (jöhetnek a díjak). */
  get ready() { return this.t > this.queue.at(-1)!.at + 1.2; }

  update(dt: number) {
    const g = this.s.g;
    this.t += dt;
    for (const q of this.queue) {
      const p = this.s.p[q.i];
      if (this.t < q.at) { p.y = -3; p.vy = 0; continue; }
      if (!q.here && p.grounded) {
        q.here = true;
        if (q.place === 1) {
          p.crown = true; sfx.fanfare();
          g.effects.push(new Confetti(p.x, p.y - 1, 120, 16));
        } else sfx.capture(0);
      }
      // Aki megérkezett, táncol; ha abbahagyta, újrakezdi
      this.s.hold(q.i, { taunt: q.here && p.dance <= 0 && this.t % (0.7 + q.i * 0.2) < 0.1 });
    }
    if (this.ready && this.t > this.nextBurst) {
      this.nextBurst = this.t + 1.6;
      g.effects.push(new Confetti(this.s.half + (Math.random() - 0.5) * 12, 2 + Math.random() * 3, 40, 9, 4));
    }
    g.step(dt);
  }

  draw(ctx: CanvasRenderingContext2D) {
    this.s.draw(ctx);
    for (const q of this.queue) if (q.step < 3) {
      const [X, Y] = this.s.at(ctx, STEPS[q.step][0], FLOOR - STEPS[q.step][1] / 2);
      glowText(ctx, `${q.place}.`, X, Y, 3 + STEPS[q.step][1] * 2.5, ['#ffd23b', '#d8dee8', '#e09a5a', '#888'][q.place - 1], q.here ? 1 : 0.35);
    }
  }

  dispose() { this.s.g.dispose(); }
}
