import { closestSegSeg } from './geom';
import { World } from './world';

/** Verlet-pont: az előző helyzetből adódik a sebesség. */
export interface Pt { x: number; y: number; px: number; py: number }

/** Pont ütközése a pálya vonalaival; true, ha ütközött. */
export function collidePoint(p: Pt, r: number, w: World, restitution = 0.3, friction = 0.8): boolean {
  let hit = false;
  for (const s of w.segs) {
    if (s.kind === 'oneway' && (p.py > World.yAt(s, p.px) + 0.02 || p.y < p.py)) continue;
    // Gyors darab ne repüljön át a vonalon: a mozgás metszi-e a szakaszt?
    const t = crossT(p.px, p.py, p.x, p.y, s.ax, s.ay, s.bx, s.by);
    if (t !== null) {
      let nx = s.nx, ny = s.ny;
      if ((p.px - s.ax) * nx + (p.py - s.ay) * ny < 0) { nx = -nx; ny = -ny; }
      const vx = p.x - p.px, vy = p.y - p.py;
      p.x = p.px + vx * t + nx * r;
      p.y = p.py + vy * t + ny * r;
      bounce(p, nx, ny, vx, vy, restitution, friction);
      hit = true;
      continue;
    }
    const c = closestSegSeg(p.x, p.y, p.x, p.y, s.ax, s.ay, s.bx, s.by);
    if (c.d2 >= r * r) continue;
    const d = Math.sqrt(c.d2);
    let nx = s.nx, ny = s.ny;
    if (d > 1e-6) { nx = (p.x - c.x2) / d; ny = (p.y - c.y2) / d; }
    if (s.kind === 'oneway' && ny > -0.5) continue;
    p.x += nx * (r - d); p.y += ny * (r - d);
    bounce(p, nx, ny, p.x - p.px, p.y - p.py, restitution, friction);
    hit = true;
  }
  return hit;
}

/** Pattanás és súrlódás: a sebesség normál irányú része megfordul és csillapodik. */
function bounce(p: Pt, nx: number, ny: number, vx: number, vy: number, e: number, f: number) {
  const vn = vx * nx + vy * ny;
  if (vn >= 0) return;
  const tx = vx - vn * nx, ty = vy - vn * ny;
  p.px = p.x - (tx * f - vn * nx * e);
  p.py = p.y - (ty * f - vn * ny * e);
}

/** A p0→p1 mozgás és az a→b szakasz metszéspontjának paramétere (0..1), ha van. */
export function crossT(p0x: number, p0y: number, p1x: number, p1y: number, ax: number, ay: number, bx: number, by: number): number | null {
  const rx = p1x - p0x, ry = p1y - p0y, sx = bx - ax, sy = by - ay;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((ax - p0x) * sy - (ay - p0y) * sx) / den;
  const u = ((ax - p0x) * ry - (ay - p0y) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}
