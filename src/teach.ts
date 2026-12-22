/** Gyakorlás: kis bemutató a kép tetején. Egy figura körbe-körbe megcsinálja azt a feladatot, amelyiknél a leglassabb
 *  játékos tart; mellette a gomb, ami akkor villan fel, amikor épp nyomja. */
import type { Game, LessonId } from './game';
import type { Controls } from './input';
import { silently } from './sfx';
import { type Cam, glowText, type Line, Stage } from './stage';

const F = 9, FLAT: Line[] = [[-20, F, 20, F]];
type Icon = 'stick' | 'jump' | 'fire' | 'slide' | 'drop';
interface Demo { icon: Icon; frames: number; lines?: Line[]; cam?: Cam; cast?: number; setup: (s: Stage) => void; run: (s: Stage, n: number) => void }
const CAM: Cam = { x: 0, y: 7.55, z: 2.8 };
const DEMOS: Record<LessonId, Demo> = {
  run: { icon: 'stick', frames: 130, setup: (s) => s.put(0, -3, F), run: (s, n) => s.hold(0, { moveX: n < 50 ? 1 : n > 65 && n < 115 ? -1 : 0 }) },
  // Előbb egy rövid, aztán egy hosszan nyomott ugrás
  jump: { icon: 'jump', frames: 170, cam: { x: 0, y: 7.1, z: 2.2 }, setup: (s) => s.put(0, 0, F), run: (s, n) => s.hold(0, { jump: (n > 20 && n < 24) || (n > 80 && n < 112) }) },
  double: { icon: 'jump', frames: 120, cam: { x: 0, y: 6.6, z: 1.9 }, setup: (s) => s.put(0, -1.5, F), run: (s, n) => s.hold(0, { moveX: n > 20 && n < 75 ? 0.5 : 0, jump: (n > 25 && n < 45) || (n > 52 && n < 72) }) },
  drop: { icon: 'stick', frames: 120, lines: [...FLAT, [-2, 6.9, 2, 6.9, 'oneway']], cam: { x: 0, y: 7.3, z: 2.4 }, setup: (s) => s.put(0, 0, 6.9), run: (s, n) => s.hold(0, { moveY: n > 45 && n < 60 ? 1 : 0 }) },
  wall: {
    icon: 'jump', frames: 150, lines: [...FLAT, [1.4, 2, 1.4, F]], cam: { x: 0, y: 6.4, z: 1.7 }, setup: (s) => s.put(0, -1.2, F),
    run: (s, n) => {
      const p = s.p[0], first = n > 20 && n < 36, kick = n > 42 && n < 60;
      s.hold(0, { moveX: n < 20 ? 0 : n <= 42 ? 1 : p.grounded ? 0 : -0.6, jump: first || kick });
    },
  },
  spring: { icon: 'stick', frames: 140, lines: [...FLAT, [0.4, F - 0.05, 1.4, F - 0.05, 'spring']], cam: { x: 0, y: 6, z: 1.4 }, setup: (s) => s.put(0, -3, F), run: (s, n) => s.hold(0, { moveX: n > 15 && s.x(0) < 0.8 ? 1 : 0 }) },
  push: { icon: 'fire', frames: 120, cast: 2, setup: (s) => { s.put(0, -1.2, F); s.put(1, -0.6, F, -1); }, run: (s, n) => s.hold(0, { fire: n > 35 && n < 42 }) },
  slide: { icon: 'slide', frames: 130, cast: 2, setup: (s) => { s.put(0, -3.7, F); s.put(1, 1, F, -1); }, run: (s, n) => s.hold(0, { moveX: n > 10 && n < 60 ? 1 : 0, slide: n > 34 && n < 40 }) },
  crate: {
    icon: 'stick', frames: 170, cam: { x: 0, y: 7, z: 2.2 }, setup: (s) => { s.put(0, -3, F); s.drop(1, 4.6); },
    run: (s, n) => {
      const p = s.p[0];
      if (!s.g.crates.length && p.weapon !== 'pistol') { p.shield = 0; p.pickUp('pistol'); s.g.effects = []; }
      s.hold(0, { moveX: n > 20 && s.x(0) < 0.9 ? 1 : 0 });
    },
  },
  shoot: { icon: 'fire', frames: 130, cast: 2, setup: (s) => { s.put(0, -3, F, 1, 'pistol'); s.put(1, 2.6, F, -1); }, run: (s, n) => s.hold(0, { fire: (n > 35 && n < 41) || (n > 75 && n < 81) }) },
  throw: { icon: 'drop', frames: 110, setup: (s) => s.put(0, -1.5, F, 1, 'pistol'), run: (s, n) => s.hold(0, { drop: n > 40 && n < 46 }) },
};
/** A kontroller gombjai a saját színükkel. */
const BUTTON: Record<Exclude<Icon, 'stick'>, [string, string]> = { jump: ['✕', '#7fb2ff'], fire: ['○', '#ff7a7a'], slide: ['□', '#ff9be0'], drop: ['△', '#6fe8b0'] };

export class Teach {
  private cv = document.createElement('canvas');
  private s: Stage | null = null;
  private id: LessonId | null = null;
  private n = 0;

  /** Minden játéklépés után. */
  update(g: Game) {
    const id = g.lessonNow?.id ?? null;
    if (id !== this.id || (id && this.n >= DEMOS[id].frames)) this.start(id, g.world.H * g.world.ppu);
    if (!this.s) return;
    this.n++;
    DEMOS[id!].run(this.s, this.n);
    silently(() => this.s!.g.step(1 / 60));
  }

  private start(id: LessonId | null, H: number) {
    this.dispose();
    this.id = id; this.n = 0;
    if (!id) return;
    const d = DEMOS[id];
    this.cv.height = Math.round(H * 0.22); this.cv.width = Math.round(H * 0.5);
    const cast = [{ name: '', color: '#ffffff' }, { name: '', color: '#8a93a6' }].slice(0, d.cast ?? 1);
    silently(() => { this.s = new Stage(this.cv, d.lines ?? FLAT, cast); d.setup(this.s); });
  }

  draw(ctx: CanvasRenderingContext2D, g: Game) {
    const lesson = g.lessonNow;
    if (!this.s || !lesson || lesson.id !== this.id) return;
    const u = ctx.canvas.height / 100, w = this.cv.width, h = this.cv.height, x = ctx.canvas.width / 2 - w / 2 + 7 * u, y = 2 * u, d = DEMOS[lesson.id];
    const c = this.cv.getContext('2d')!;
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    this.s.draw(c, d.cam ?? CAM);
    ctx.save();
    // Csak világosít: az ábra mögött járó játékos is látszik
    ctx.globalCompositeOperation = 'lighten';
    ctx.drawImage(this.cv, x, y);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.25 * u; ctx.strokeRect(x, y, w, h);
    this.drawIcon(ctx, d.icon, this.s.c[0], x - 9 * u, y + h / 2, 6 * u);
    // Vezetett gyakorláson nagyobb felirat, és ha mindenkinek megvan, dicséret
    const ok = !!g.guide && g.guide.okAt < Infinity;
    glowText(ctx, ok ? 'Szuper! ✓' : lesson.text, ctx.canvas.width / 2, y + h + 3.4 * u, g.guide ? 4.4 : 3.4, ok ? '#7dff5a' : '#ffd23b');
    // Kik tartanak ennél a feladatnál
    const who = g.players.filter((s) => g.lessonOf(s) === lesson && !s.src.id.startsWith('bot'));
    who.forEach((s, i) => glowText(ctx, s.name, ctx.canvas.width / 2 + (i - (who.length - 1) / 2) * 13 * u, y + h + (g.guide ? 8.4 : 7.6) * u, 2.6, s.p.color));
  }

  private drawIcon(ctx: CanvasRenderingContext2D, icon: Icon, c: Controls, x: number, y: number, r: number) {
    const on = icon === 'stick' ? !!(c.moveX || c.moveY) : c[icon], color = icon === 'stick' ? '#ffffff' : BUTTON[icon][1];
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = r * 0.1; ctx.globalAlpha = on ? 1 : 0.55;
    ctx.shadowColor = color; ctx.shadowBlur = on ? r * 0.7 : 0;
    ctx.fillStyle = on ? 'rgba(255,255,255,0.22)' : '#15151d';
    ctx.beginPath(); ctx.arc(x, y, on && icon !== 'stick' ? r * 0.92 : r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (icon === 'stick') {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x + c.moveX * r * 0.45, y + c.moveY * r * 0.45, r * 0.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (icon !== 'stick') glowText(ctx, BUTTON[icon][0], x, y, (r / ctx.canvas.height) * 115, color, on ? 1 : 0.75);
  }

  dispose() { this.s?.g.dispose(); this.s = null; this.id = null; }
}
