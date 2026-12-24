/** Hol találtak el valakit: a test részei ott vannak, ahol épp látszanak (szaltó, fejenpörgés, becsúszás, fekvés közben is). */
import { faceUp } from './faces';
import { closestSegSeg } from './geom';
import { P, type Player } from './player';
import { figureParts, leanPoint, poseOf, spinPoint } from './render';

/** 0 láb, 1 törzs (és kar), 2 fej. */
export type Zone = 0 | 1 | 2;
/** A találat helye; flat: a sebzése nem függ attól, hol érte (kalapács: mindig teljes erővel sújt le). */
export interface Contact { zone: Zone; x: number; y: number; flat?: boolean }

interface Part { zone: Zone; ax: number; ay: number; bx: number; by: number; r: number }

function partsOf(p: Player): Part[] {
  const pose = poseOf(p), { lines, head } = figureParts(pose), k = p.mods.scale, face = !p.robot && faceUp(p.face) > 0;
  const lift = pose.raise && face ? 0.25 * (1 - Math.cos(pose.spin ?? 0)) : 0;   // fejenpörgésnél a nagy fej feljebb emeli
  const part = (zone: Zone, x1: number, y1: number, x2: number, y2: number, r: number): Part => {
    const at = (x: number, y: number) => {
      if (pose.spin) [x, y] = spinPoint(x, y, pose.spin);
      y -= lift;
      if (pose.tilt) [x, y] = leanPoint(x, y, pose.tilt);
      return [p.x + x * k, p.y + y * k];
    };
    const [ax, ay] = at(x1, y1), [bx, by] = at(x2, y2);
    return { zone, ax, ay, bx, by, r: r * k };
  };
  // A vonalak sorrendje (figureParts): törzs, két láb (comb, sípcsont), karok
  const out = lines.map(([x1, y1, x2, y2], i) => part(i > 0 && i < 5 ? 0 : 1, x1, y1, x2, y2, 0.04));
  // A fényképes fej az állától kb. 0,6 magas; a pálcikafej egy kör
  const u = head.r / 0.11, chin = head.y + head.r;
  out.push(face ? part(2, head.x, chin - 0.2 * u, head.x, chin - 0.42 * u, 0.2 * u) : part(2, head.x, head.y, head.x, head.y, head.r));
  return out;
}

/** Melyik testrészt éri a mozgás (lövedék útja, kinyújtott kéz, penge) az (x0, y0) ponttól az (x1, y1) pontig: a legközelebbit,
 *  és ha többet is ér, az elsőt. */
export function contact(q: Player, x0: number, y0: number, x1: number, y1: number): Contact {
  let best: Contact | null = null, bs = Infinity;
  for (const s of partsOf(q)) {
    const c = closestSegSeg(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by), gap = Math.max(0, Math.sqrt(c.d2) - s.r);
    const score = gap + 0.05 * Math.hypot(c.x1 - x0, c.y1 - y0);
    if (score < bs) { bs = score; best = { zone: s.zone, x: c.x1, y: c.y1 }; }
  }
  return best!;
}

/** Hozzáér-e az út a testhez: a (rugalmasan bő) kapszulához, vagy a fejhez ott, ahol látszik (a nagy fényképes fej kilóg a kapszulából).
 *  Becsúszva csak az alacsony kapszula számít: a lövés fölötte elmegy. Az út első pontját adja vissza. */
export function touch(q: Player, x0: number, y0: number, x1: number, y1: number, r: number): { x: number; y: number } | null {
  const c = closestSegSeg(x0, y0, x1, y1, q.x, q.y - q.height + P.R, q.x, q.y - P.R);
  if (c.d2 < (P.R + r) ** 2) return { x: c.x1, y: c.y1 };
  if (q.tackle > 0 || Math.min(Math.hypot(x0 - q.x, y0 - q.y), Math.hypot(x1 - q.x, y1 - q.y)) > 2.5 + Math.hypot(x1 - x0, y1 - y0)) return null;
  const h = partsOf(q).at(-1)!, d = closestSegSeg(x0, y0, x1, y1, h.ax, h.ay, h.bx, h.by);
  return d.d2 < (h.r + r * 0.5) ** 2 ? { x: d.x1, y: d.y1 } : null;
}
