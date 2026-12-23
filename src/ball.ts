/** A foci és a kosárlabda közös részei: a labda állapota (pörgés, csóva), rajza, és az ütközése a játékosok testével. */
import type { Game } from './game';
import { closestSegSeg, type Vec } from './geom';
import { P, type Player } from './player';
import type { Pt } from './pointphys';
import type { World, WSeg } from './world';

export interface Ball extends Pt {
  from: Player | null; at: number;
  /** Elfordulás és pörgés (rad, rad/mp). */
  rot: number; spin: number;
  /** Az utolsó helyei (x, y párok) a csóvához. */
  trail: number[];
  /** Már bement: csak esik, gurul, játszani nem lehet vele. */
  dead: boolean;
}
const TRAIL = 9;
export const newBall = (x: number, y: number, at: number): Ball => ({ x, y, px: x, py: y, from: null, at, rot: 0, spin: 0, trail: Array.from({ length: TRAIL }, () => [x, y]).flat(), dead: false });

/** Pörgés és csóva egy lépése; rolling: épp ért valamihez (gurul). */
export function spinBall(b: Ball, r: number, rolling: boolean, dt: number) {
  if (rolling) b.spin = (b.x - b.px) / dt / r;
  b.rot += b.spin * dt;
  b.trail.splice(0, 2); b.trail.push(b.x, b.y);
}

/** A pálya két oldaláról visszapattan (különben folyton kirepülne a képből). true, ha most pattant. */
export function bounceSides(b: Pt, r: number, W: number): boolean {
  const x = Math.max(r, Math.min(W - r, b.x)), v = b.x - b.px;
  if (x === b.x) return false;
  b.x = x; b.px = x + v * 0.6;
  return true;
}

/** Hozzáér-e a labda a játékos testéhez: a test felől kifelé mutató normál és az átfedés. */
export function bodyHit(b: Pt, r: number, p: Player): { nx: number; ny: number; pen: number } | null {
  const R = P.R + 0.03, h = Math.max(p.height, 2 * R);
  const c = closestSegSeg(b.x, b.y, b.x, b.y, p.x, p.y - h + R, p.x, p.y - R);
  if (c.d2 >= (r + R) ** 2) return null;
  const d = Math.sqrt(c.d2), pen = r + R - d;
  // Ha rálépett, vagy pont benne van, oldalra pattan ki
  if (d < 1e-3 || b.y > p.y - R) return { nx: Math.sign(b.x - p.x) || p.facing, ny: 0, pen };
  return { nx: (b.x - c.x2) / d, ny: (b.y - c.y2) / d, pen };
}

type V3 = [number, number, number];
const norm = ([x, y, z]: V3): V3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
/** Az ikozaéder 12 csúcsa: ezek körül vannak a focilabda fekete ötszögei; az élek felezőharmadai a varrások. */
const PHI = (1 + Math.sqrt(5)) / 2;
const VERTS: V3[] = ([[0, 1, PHI], [0, -1, PHI], [0, 1, -PHI], [0, -1, -PHI], [1, PHI, 0], [-1, PHI, 0], [1, -PHI, 0], [-1, -PHI, 0], [PHI, 0, 1], [-PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, -1]] as V3[]).map(norm);
const near = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.4;
const third = (a: V3, b: V3): V3 => norm([a[0] * 2 + b[0], a[1] * 2 + b[1], a[2] * 2 + b[2]]);
const PENTS: { c: V3; pts: V3[] }[] = VERTS.map((c) => {
  const ns = VERTS.filter((o) => o !== c && near(c, o)), u = norm([ns[0][0] - c[0], ns[0][1] - c[1], ns[0][2] - c[2]]);
  const w: V3 = [c[1] * u[2] - c[2] * u[1], c[2] * u[0] - c[0] * u[2], c[0] * u[1] - c[1] * u[0]];
  const ang = (o: V3) => Math.atan2(o[0] * w[0] + o[1] * w[1] + o[2] * w[2], o[0] * u[0] + o[1] * u[1] + o[2] * u[2]);
  return { c, pts: ns.sort((a, b) => ang(a) - ang(b)).map((n) => third(c, n)) };
});
const SEAMS: [V3, V3][] = VERTS.flatMap((a, i) => VERTS.slice(i + 1).filter((b) => near(a, b)).map((b) => [third(a, b), third(b, a)] as [V3, V3]));
/** Kosárlabda varrásai: két főkör és két oldalív. */
const CIRCLE = Array.from({ length: 19 }, (_, i) => (i / 18) * Math.PI * 2);
const LINES: V3[][] = [
  CIRCLE.map((a) => [Math.cos(a), 0, Math.sin(a)]), CIRCLE.map((a) => [0, Math.cos(a), Math.sin(a)]),
  ...[1, -1].map((s) => CIRCLE.map((a): V3 => norm([s * 0.72 + s * 0.12 * Math.cos(2 * a), Math.cos(a) * 0.72, Math.sin(a) * 0.72]))),
];

/** Gömb a (0, 0) körül: a pontot elforgatja; ami a túloldalon van, a peremre kerül. */
function project(yaw: number, r: number) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(0.45), sx = Math.sin(0.45);
  return ([x, y, z]: V3): V3 => {
    const x1 = x * cy + z * sy, z1 = z * cy - x * sy, y1 = y * cx - z1 * sx, z2 = z1 * cx + y * sx, k = z2 < 0 ? 1 / Math.max(1e-3, Math.hypot(x1, y1)) : 1;
    return [x1 * k * r, y1 * k * r, z2];
  };
}

/** Labda rajza (X, Y pixelben, r sugár pixelben); a minta a gömbön fordul el. */
export function drawBall(ctx: CanvasRenderingContext2D, kind: 'soccer' | 'hoops', X: number, Y: number, r: number, rot: number, alpha = 1) {
  const foot = kind === 'soccer', at = project(rot * 0.22 + 0.5, r);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(X, Y);
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.05);
  if (foot) { g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#eef2fa'); g.addColorStop(1, '#a9b3c8'); }
  else { g.addColorStop(0, '#ffc07a'); g.addColorStop(0.45, '#f58426'); g.addColorStop(1, '#b04a0c'); }
  ctx.fillStyle = g; ctx.shadowColor = foot ? '#cfe0ff' : '#ff8a2a'; ctx.shadowBlur = r * 0.7;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0; ctx.lineCap = ctx.lineJoin = 'round';
  ctx.save();
  ctx.rotate(rot);
  if (foot) {
    ctx.strokeStyle = '#8b95ab'; ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath();
    for (const [a, b] of SEAMS) { const p = at(a), q = at(b), hid = p[2] < 0 && q[2] < 0; ctx.moveTo(p[0], p[1]); ctx.lineTo(hid ? p[0] : q[0], hid ? p[1] : q[1]); }
    ctx.stroke();
    ctx.fillStyle = '#1d2230';
    ctx.beginPath();
    for (const { c, pts } of PENTS) {
      const hid = at(c)[2] < -0.35, first = at(pts[0]);
      pts.forEach((v, i) => { const q = hid ? first : at(v); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.closePath();
    }
    ctx.fill();
  } else {
    ctx.strokeStyle = '#4a2006'; ctx.lineWidth = Math.max(1.2, r * 0.1);
    ctx.beginPath();
    for (const l of LINES) l.forEach((v, i) => { const q = at(v); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
    ctx.stroke();
  }
  ctx.restore();
  // Csillanás (nem forog a labdával)
  ctx.globalAlpha = alpha * (foot ? 0.7 : 0.45); ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.45, r * 0.24, r * 0.14, -0.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Csóva a gyors labda mögött. */
export function drawTrail(ctx: CanvasRenderingContext2D, b: Ball, r: number, ppu: number, color: string, alpha = 1) {
  const v = Math.hypot(b.x - b.px, b.y - b.py) * 60, k = Math.max(0, Math.min(1, (v - 8) / 9)) * alpha, t = b.trail;
  ctx.save();
  ctx.strokeStyle = color; ctx.lineCap = 'round';
  for (let i = 0; i + 3 < t.length; i += 2) {
    const u = (i / 2 + 1) / (t.length / 2);
    ctx.globalAlpha = 0.4 * k * u; ctx.lineWidth = Math.max(1, 2 * r * ppu * (0.25 + 0.7 * u));
    ctx.beginPath(); ctx.moveTo(t[i] * ppu, t[i + 1] * ppu); ctx.lineTo(t[i + 2] * ppu, t[i + 3] * ppu); ctx.stroke();
  }
  ctx.restore();
}

/** Ide jön az új labda: halvány kör, körülötte fogyó visszaszámláló ív (left: 1-től 0-ig). */
export function drawNext(ctx: CanvasRenderingContext2D, at: Vec, r: number, ppu: number, time: number, left: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineCap = 'round';
  ctx.globalAlpha = 0.45 + 0.25 * Math.sin(time * 14); ctx.lineWidth = Math.max(2, ppu * 0.04);
  ctx.beginPath(); ctx.arc(at.x * ppu, at.y * ppu, r * ppu, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 0.9; ctx.lineWidth = Math.max(3, ppu * 0.07); ctx.shadowColor = color; ctx.shadowBlur = ppu * 0.3;
  ctx.beginPath(); ctx.arc(at.x * ppu, at.y * ppu, r * 2 * ppu, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/** A célzássegítés szórása: -1..1, középen sűrűbb. */
export const scatter = () => Math.random() + Math.random() - 1;
/** Szorongatja-e egy ellenfél (a közelében van, és talpon). */
export const pressed = (g: Game, p: Player) => g.players.some(({ p: q }) => q.alive && q.down <= 0 && g.isEnemy(p, q) && Math.hypot(q.x - p.x, q.y - p.y) < 1.7);
/** Lebegő (nem valódi bútor) polcok eltüntetése a kosár, kapu útjából ebben a meccsben. */
export function clearShelves(w: World, x0: number, x1: number, y0: number, y1: number) {
  w.segs = w.segs.filter((s) => !(s.virtual && Math.max(s.ax, s.bx) > x0 && Math.min(s.ax, s.bx) < x1 && Math.max(s.ay, s.by) > y0 && Math.min(s.ay, s.by) < y1));
}

/** Új kezdőhely: nem ott, ahol az előbb (ha van több szint, általában másikon). */
export function elsewhere(a: Vec[], last: Vec): Vec {
  const far = a.filter((q) => Math.abs(q.x - last.x) > 1.5), levels = [...new Set(far.map((q) => q.y.toFixed(1)))];
  if (!levels.length) return pick(a);
  const y = pick(levels);
  return pick(far.filter((q) => q.y.toFixed(1) === y));
}

export const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Ütközési vonal (mint a pálya vonalai). */
export function seg(ax: number, ay: number, bx: number, by: number): WSeg {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let nx = (by - ay) / len, ny = -(bx - ax) / len;
  if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
  return { ax, ay, bx, by, kind: 'solid', nx, ny, walkable: false, virtual: true };
}
