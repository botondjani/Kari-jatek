/** Bemutató színpad (intró, dobogó): kis saját pálya, rajta az igazi játék, forgatókönyv szerint mozgatott figurákkal.
 *  A koordináták egységben (1 = karaktermagasság), x a kép közepétől, y felülről (a kép 10 egység magas). */
import { Crate } from './crate';
import { Game } from './game';
import { type Controls, type InputSource, NO_CONTROLS } from './input';
import type { SegKind } from './level';
import { COLORS, type GameKind, nameOf } from './lobby';
import type { Player } from './player';
import type { WeaponKind } from './weapons';
import { World } from './world';

export const STAGE_H = 10;
export type Line = [x0: number, y0: number, x1: number, y1: number, kind?: SegKind];
export interface Cast { name: string; color: string; team?: number; robot?: boolean }
export interface Cam { x: number; y: number; z: number }
/** A négy testvér. */
export const family = (): Cast[] => COLORS.map((color, i) => ({ name: nameOf(i), color }));

export class Stage {
  readonly g: Game;
  readonly c: Controls[];
  readonly p: Player[];
  /** A kép fele (egységben): x = −half a bal széle. */
  readonly half: number;

  constructor(cv: HTMLCanvasElement, lines: Line[], cast: Cast[], kind: GameKind = 'kills') {
    const W = (cv.width / cv.height) * STAGE_H, nx = (x: number) => x / W + 0.5, ny = (y: number) => y / STAGE_H;
    this.half = W / 2;
    this.c = cast.map(() => ({ ...NO_CONTROLS }));
    const robots = cast.some((m) => m.robot);   // robotok ellen a négy testvér egy csapat
    const level = { charSize: 1 / STAGE_H, spawns: [], segs: lines.map(([x0, y0, x1, y1, k]) => ({ a: { x: nx(x0), y: ny(y0) }, b: { x: nx(x1), y: ny(y1) }, kind: k ?? 'solid' as SegKind, gen: true })) };
    const roster = cast.map((m, i) => ({ src: { id: `stage${i}`, read: () => this.c[i], active: () => false } as InputSource, slot: i, team: m.team ?? 0, name: m.name, color: m.color }));
    this.g = new Game(new World(level, cv.width, cv.height), { mode: robots ? 'team' : 'ffa', game: kind, lives: 9, time: 0, lava: -1, chaos: [], ff: !robots, goals: { kills: 99 }, diff: 'normal' }, roster, true);
    this.p = this.g.players.map((s) => s.p);
    cast.forEach((m, i) => { if (m.robot) Object.assign(this.p[i], { robot: true, lives: 1 }); });
  }

  put(i: number, x: number, y: number, facing = 1, weapon?: WeaponKind) {
    Object.assign(this.p[i], { x: x + this.half, y, vx: 0, vy: 0, facing, invuln: 0 });
    if (weapon) this.p[i].pickUp(weapon);
  }
  /** Ejtőernyős láda. */
  drop(x: number, y: number) { this.g.crates.push(new Crate(x + this.half, y)); }
  /** Helye a kép közepétől. */
  x(i: number) { return this.p[i].x - this.half; }
  /** Irányítás: csak a megadott gombok vannak nyomva. */
  hold(i: number, c: Partial<Controls>) { this.c[i] = { ...NO_CONTROLS, ...c }; }
  /** Megállás nélkül táncol: két-három másodpercenként másik táncra vált (minden lépésben hívni kell). */
  dance(i: number) {
    const p = this.p[i];
    if (p.danced) p.dance = 2.2 + i * 0.35;
    this.hold(i, { taunt: p.grounded && p.dance <= 0 && !this.c[i].taunt });
  }

  draw(ctx: CanvasRenderingContext2D, cam: Cam = { x: 0, y: STAGE_H / 2, z: 1 }) {
    // Közelítésnél a játék mértékét növeljük, így a vonalak és a ragyogás is arányosan nő
    const w = this.g.world as { ppu: number }, ppu = w.ppu;
    ctx.save();
    ctx.translate(ctx.canvas.width / 2 - (cam.x + this.half) * ppu * cam.z, ctx.canvas.height / 2 - cam.y * ppu * cam.z);
    w.ppu = ppu * cam.z;
    this.g.draw(ctx, true);
    w.ppu = ppu;
    ctx.restore();
  }
  /** Egy pont a képen (pixel), az adott kamerával. */
  at(ctx: CanvasRenderingContext2D, x: number, y: number, cam: Cam = { x: 0, y: STAGE_H / 2, z: 1 }): [number, number] {
    const s = this.g.world.ppu * cam.z;
    return [ctx.canvas.width / 2 + (x - cam.x) * s, ctx.canvas.height / 2 + (y - cam.y) * s];
  }
}

/** Világító felirat (size: a képmagasság százaléka). */
export function glowText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color = '#ffffff', alpha = 1, align: CanvasTextAlign = 'center') {
  const u = ctx.canvas.height / 100;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `900 ${Math.round(size * u)}px system-ui, sans-serif`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = size * u * 0.22; ctx.strokeStyle = '#000'; ctx.strokeText(text, x, y);
  ctx.shadowColor = color; ctx.shadowBlur = size * u * 0.3; ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.restore();
}
