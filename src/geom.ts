export interface Vec { x: number; y: number }

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function approach(v: number, target: number, step: number): number {
  return v < target ? Math.min(v + step, target) : Math.max(v - step, target);
}

export interface Closest { x1: number; y1: number; x2: number; y2: number; d2: number }

/** Legközelebbi pontok két szakasz között (p1-q1 és p2-q2). Ericson, Real-Time Collision Detection 5.1.9. */
export function closestSegSeg(
  p1x: number, p1y: number, q1x: number, q1y: number,
  p2x: number, p2y: number, q2x: number, q2y: number,
): Closest {
  const d1x = q1x - p1x, d1y = q1y - p1y;
  const d2x = q2x - p2x, d2y = q2y - p2y;
  const rx = p1x - p2x, ry = p1y - p2y;
  const a = d1x * d1x + d1y * d1y;
  const e = d2x * d2x + d2y * d2y;
  const f = d2x * rx + d2y * ry;
  const EPS = 1e-9;
  let s = 0, t = 0;
  if (a <= EPS && e <= EPS) {
    s = t = 0;
  } else if (a <= EPS) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry;
    if (e <= EPS) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y;
      const denom = a * e - b * b;
      s = denom > EPS ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  const x1 = p1x + d1x * s, y1 = p1y + d1y * s;
  const x2 = p2x + d2x * t, y2 = p2y + d2y * t;
  return { x1, y1, x2, y2, d2: (x1 - x2) ** 2 + (y1 - y2) ** 2 };
}

/** Pont távolsága egy szakasztól. */
export function distPointSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  return Math.sqrt(closestSegSeg(px, py, px, py, ax, ay, bx, by).d2);
}
