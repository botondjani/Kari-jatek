import type { Player } from './player';
import type { World } from './world';

export const ONEWAY_COLOR = '#3ee6ff';

export interface Pose { phase: number; speed: number; air: boolean; slide: boolean; push: boolean; facing: number }
export const IDLE: Pose = { phase: 0, speed: 0, air: false, slide: false, push: false, facing: 1 };

export type Line = [number, number, number, number];
export interface Parts { lines: Line[]; head: { x: number; y: number; r: number } }

/** A pálcikaember vonalai a talpponthoz képest, karaktermagasság egységben. */
export function figureParts(pose: Pose): Parts {
  const f = pose.facing;
  const lean = f * 0.07 * pose.speed;
  const hip = { x: 0, y: -0.42 };
  const neck = { x: lean, y: -0.76 };
  const sh = { x: lean * 0.9, y: -0.7 };

  let legA: number;
  if (pose.slide) legA = 0.25;
  else if (pose.air) legA = 0.35;
  else legA = Math.sin(pose.phase) * 0.75 * pose.speed + (1 - pose.speed) * 0.2;

  const lines: Line[] = [[hip.x, hip.y, neck.x, neck.y]];
  for (const sgn of [1, -1]) {
    const a = legA * sgn;
    lines.push([hip.x, hip.y, hip.x + Math.sin(a) * 0.42, hip.y + Math.cos(a) * 0.42]);
  }
  for (const sgn of [1, -1]) {
    let a: number;
    if (pose.push) a = f * (Math.PI / 2 + sgn * 0.12);             // lökés: két kar előre
    else if (pose.slide) a = -f * (2.6 - sgn * 0.25);              // falon: a fal felé nyúl
    else if (pose.air) a = 2.2 * sgn;
    else a = (0.3 + Math.abs(legA) * 0.5) * sgn - Math.sin(pose.phase) * 0.5 * pose.speed * sgn;
    lines.push([sh.x, sh.y, sh.x + Math.sin(a) * 0.36, sh.y + Math.cos(a) * 0.36]);
  }
  return { lines, head: { x: lean * 1.2, y: -0.88, r: 0.11 } };
}

export function strokeStyle(ctx: CanvasRenderingContext2D, color: string, s: number, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, 0.075 * s);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 0.18 * s;
}

/** Pálcikaember rajzolása. (x, y) a talppont eszközpixelben, s = pixel/karaktermagasság. */
export function drawFigure(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, pose: Pose, alpha = 1) {
  const { lines, head } = figureParts(pose);
  ctx.save();
  strokeStyle(ctx, color, s, alpha);
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of lines) { ctx.moveTo(x + x1 * s, y + y1 * s); ctx.lineTo(x + x2 * s, y + y2 * s); }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + head.x * s, y + head.y * s, head.r * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export const poseOf = (p: Player): Pose => ({
  phase: p.phase,
  speed: Math.min(1, Math.abs(p.vx) / 6.5),
  air: !p.grounded,
  slide: p.sliding,
  push: p.pushAnim > 0,
  facing: p.facing,
});

export function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, ppu: number, time: number) {
  if (!p.alive) return;
  const blink = p.invuln > 0 && Math.floor(time * 12) % 2 === 0;
  drawFigure(ctx, p.x * ppu, p.y * ppu, ppu, p.color, poseOf(p), blink ? 0.25 : 1);
}

/** Pálya a játékban: a tömör vonal halványan (a valódi bútor látszik), az átjárható szaggatottan. */
export function drawWorld(ctx: CanvasRenderingContext2D, w: World, showSolid: boolean) {
  const s = w.ppu;
  ctx.save();
  ctx.lineCap = 'round';
  for (const g of w.segs) {
    if (g.kind === 'solid' && !showSolid) continue;
    ctx.beginPath();
    ctx.moveTo(g.ax * s, g.ay * s);
    ctx.lineTo(g.bx * s, g.by * s);
    if (g.kind === 'oneway') {
      ctx.strokeStyle = ONEWAY_COLOR;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(2, 0.05 * s);
      ctx.setLineDash([0.18 * s, 0.14 * s]);
    } else {
      ctx.strokeStyle = '#fff';
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = Math.max(1, 0.03 * s);
      ctx.setLineDash([]);
    }
    ctx.stroke();
  }
  ctx.restore();
}
