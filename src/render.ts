import { P, type Player } from './player';
import type { WeaponKind } from './weapons';
import type { World } from './world';

export const ONEWAY_COLOR = '#3ee6ff';

export interface Pose {
  phase: number; speed: number; air: boolean; slide: boolean; push: boolean; facing: number;
  /** Fegyvert tartó kar szöge (0 = le, π/2 = jobbra), ha van fegyver. */
  aimA: number | null;
}
export const IDLE: Pose = { phase: 0, speed: 0, air: false, slide: false, push: false, facing: 1, aimA: null };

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
    if (pose.aimA !== null && sgn === 1) a = pose.aimA;              // fegyvert tartó kar
    else if (pose.push) a = f * (Math.PI / 2 + sgn * 0.12);        // lökés: két kar előre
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

/** A fegyvert tartó kar szöge; kardsuhintáskor fentről lefelé lendül. */
function armAngle(p: Player): number | null {
  if (!p.weapon) return null;
  const a = Math.atan2(p.aimX, p.aimY);
  if (p.weapon !== 'sword') return a;
  const k = 1 - p.swing / P.SWING;
  return p.swing > 0 ? a + p.facing * (1.3 - 2.5 * k) : a + p.facing * 0.5;
}

export const poseOf = (p: Player): Pose => ({
  phase: p.phase,
  speed: Math.min(1, Math.abs(p.vx) / 6.5),
  air: !p.grounded,
  slide: p.sliding,
  push: p.pushAnim > 0,
  facing: p.facing,
  aimA: armAngle(p),
});

const WEAPON_LOOK: Record<WeaponKind, { len: number; color: string; width: number }> = {
  pistol: { len: 0.24, color: '#d0d0d0', width: 0.07 },
  shotgun: { len: 0.5, color: '#c8a070', width: 0.08 },
  sword: { len: 0.8, color: '#cfe8ff', width: 0.05 },
  grenade: { len: 0, color: '#9fd36b', width: 0 },
  snowball: { len: 0, color: '#ffffff', width: 0 },
};

export function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, ppu: number, time: number) {
  if (!p.alive) return;
  const blink = p.invuln > 0 && Math.floor(time * 12) % 2 === 0;
  const color = p.hitFlash > 0 ? '#ffffff' : p.color;
  const pose = poseOf(p);
  drawFigure(ctx, p.x * ppu, p.y * ppu, ppu, color, pose, blink ? 0.25 : 1);
  // Fagyás: jégkék réteg, annál erősebb, minél többször találta el hógolyó
  if (p.frost > 0.1) drawFigure(ctx, p.x * ppu, p.y * ppu, ppu, '#bfe8ff', pose, Math.min(0.75, p.frost * 0.18) * (blink ? 0.25 : 1));
  if (!p.weapon || pose.aimA === null) return;

  // Fegyver a kézben
  const parts = figureParts(pose);
  const arm = parts.lines[3];
  const hx = (p.x + arm[2]) * ppu, hy = (p.y + arm[3]) * ppu;
  const dx = Math.sin(pose.aimA), dy = Math.cos(pose.aimA);
  const look = WEAPON_LOOK[p.weapon];
  ctx.save();
  ctx.globalAlpha = blink ? 0.25 : 1;
  ctx.strokeStyle = ctx.fillStyle = look.color;
  ctx.shadowColor = look.color; ctx.shadowBlur = 0.12 * ppu;
  ctx.lineCap = 'round';
  if (look.len) {
    ctx.lineWidth = Math.max(2, look.width * ppu);
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + dx * look.len * ppu, hy + dy * look.len * ppu); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(hx, hy, 0.08 * ppu, 0, Math.PI * 2); ctx.fill();
  }
  // Célzópontok, ha a jobb karral céloz
  if (p.aiming && p.weapon !== 'sword') {
    ctx.shadowBlur = 0;
    ctx.fillStyle = p.color;
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.5 - i * 0.12;
      const d = 0.6 + i * 0.45;
      ctx.beginPath(); ctx.arc(hx + p.aimX * d * ppu, hy + p.aimY * d * ppu, 0.045 * ppu, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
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
