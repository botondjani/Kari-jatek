import type { Player } from './player';
import type { World } from './world';

export const ONEWAY_COLOR = '#3ee6ff';

export interface Pose { phase: number; speed: number; air: boolean; slide: boolean; facing: number }

/** Pálcikaember rajzolása. (x, y) a talppont eszközpixelben, s = pixel/karaktermagasság. */
export function drawFigure(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, pose: Pose, alpha = 1) {
  const f = pose.facing;
  const lean = f * 0.07 * pose.speed;
  const hip = { x: 0, y: -0.42 };
  const neck = { x: lean, y: -0.76 };
  const head = { x: lean * 1.2, y: -0.88 };

  let legA: number, armA: number;
  if (pose.slide) { legA = 0.25; armA = 2.6; }
  else if (pose.air) { legA = 0.35; armA = 2.2; }
  else { legA = Math.sin(pose.phase) * 0.75 * pose.speed + (1 - pose.speed) * 0.2; armA = 0.3 + Math.abs(legA) * 0.5; }

  const P = (px: number, py: number) => [x + px * s, y + py * s] as const;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, 0.075 * s);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 0.18 * s;
  ctx.beginPath();
  // törzs
  ctx.moveTo(...P(hip.x, hip.y)); ctx.lineTo(...P(neck.x, neck.y));
  // lábak
  for (const sgn of [1, -1]) {
    const a = legA * sgn;
    ctx.moveTo(...P(hip.x, hip.y));
    ctx.lineTo(...P(hip.x + Math.sin(a) * 0.42, hip.y + Math.cos(a) * 0.42));
  }
  // karok (falon csúszáskor a fal felé nyúlnak)
  const sh = { x: lean * 0.9, y: -0.7 };
  for (const sgn of [1, -1]) {
    const a = pose.slide ? -f * (armA - sgn * 0.25) : armA * sgn - (pose.air ? 0 : Math.sin(pose.phase) * 0.5 * pose.speed * sgn);
    ctx.moveTo(...P(sh.x, sh.y));
    ctx.lineTo(...P(sh.x + Math.sin(a) * 0.36, sh.y + Math.cos(a) * 0.36));
  }
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(...P(head.x, head.y), 0.11 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, ppu: number) {
  if (!p.alive) return;
  drawFigure(ctx, p.x * ppu, p.y * ppu, ppu, p.color, {
    phase: p.phase,
    speed: Math.min(1, Math.abs(p.vx) / 6.5),
    air: !p.grounded,
    slide: p.sliding,
    facing: p.facing,
  });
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
