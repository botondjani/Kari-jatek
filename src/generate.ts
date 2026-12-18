import type { Level, Seg } from './level';
import { reachProblems } from './reach';
import { World } from './world';

/**
 * Véletlen pálya: a kézzel rajzolt (bútor) vonalakat megtartja, és köréjük tükrösen átjárható platformokat tesz.
 * Csak olyan platform kerül be, amelyre fel lehet jutni és vissza lehet jönni (a pálya-ellenőrzéssel nézve),
 * és nem ront a pályán (a bútorokon lévő hibát viszont javíthatja, pl. köztes polccal).
 * aspect: a vetített kép szélesség/magasság aránya.
 */
export function generateLevel(level: Level, aspect: number, rnd = Math.random): Level {
  const u = level.charSize, ux = u / aspect;   // egy karaktermagasság függőlegesen / vízszintesen (0..1 arányban)
  const segs: Seg[] = level.segs.filter((s) => !s.gen);
  const flat = (s: Seg) => s.kind !== 'spring' && Math.abs(s.b.y - s.a.y) < 0.03;
  // Padló, ha nincs: a kép alján végig
  const floorY = 0.95;
  if (!segs.some((s) => flat(s) && Math.min(s.a.y, s.b.y) > 0.7 && Math.abs(s.b.x - s.a.x) > 0.4)) {
    segs.push({ a: { x: 0.02, y: floorY }, b: { x: 0.98, y: floorY }, kind: 'solid', gen: true });
  }
  const problems = (s: Seg[]) => reachProblems(new World({ ...level, segs: s }, 1000 * aspect, 1000));
  let probs = problems(segs);
  // Elfér-e: fölötte-alatta legyen hely egy karakternek, mellette egy kis rés
  const free = (c: Seg) => segs.every((s) => {
    const x0 = Math.min(s.a.x, s.b.x), x1 = Math.max(s.a.x, s.b.x);
    if (c.b.x < x0 - 0.8 * ux || c.a.x > x1 + 0.8 * ux) return true;
    const y0 = Math.min(s.a.y, s.b.y), y1 = Math.max(s.a.y, s.b.y);
    // Valódi bútor alá nem (az a bútor belseje lenne)
    return c.a.y < y0 - 1.6 * u || (!!s.gen && c.a.y > y1 + 1.6 * u);
  });
  const target = Math.max(3, Math.min(10, Math.round(1 / (u * ux) / 32)));
  let placed = 0;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const plat = (x: number, y: number, w: number): Seg => ({ a: { x: r(x), y: r(y) }, b: { x: r(x + w), y: r(y) }, kind: 'oneway', gen: true });
  // A hely-ellenőrzés olcsó, a bejárhatóság drága: abból legfeljebb 30
  for (let tries = 0, checks = 0; tries < 400 && checks < 30 && placed < target; tries++) {
    // Egy meglévő járható vonal fölé, ugrásnyira (így nagy eséllyel elérhető; a pálya-ellenőrzés dönt)
    const anchors = segs.filter((s, i) => flat(s) && !probs.has(i) && Math.min(s.a.y, s.b.y) > 0.2 + 1.6 * u)
      .sort((p, q) => Math.min(p.a.y, p.b.y) - Math.min(q.a.y, q.b.y));
    const an = anchors[Math.floor(rnd() ** 2 * anchors.length)];   // inkább a legfelsők fölé: töltse ki a képet
    if (!an) break;
    const ax0 = Math.min(an.a.x, an.b.x), ax1 = Math.max(an.a.x, an.b.x);
    const w = (2.5 + rnd() * 3.5) * ux, y = Math.min(an.a.y, an.b.y) - (1.65 + rnd() * 0.45) * u;
    if (y < 0.2) continue;
    const x = Math.max(0.03, Math.min(0.97 - w, ax0 - w - 1.5 * ux + rnd() * (ax1 - ax0 + w + 3 * ux)));
    const one = plat(x, y, w), mx = 1 - x - w;   // tükörkép
    const options = mx > x + w + ux ? [[one, plat(mx, y, w)], [one]]
      : Math.abs(mx - x) < 2 * ux ? [[plat(0.5 - w / 2, y, w)]] : [[one]];
    for (const cands of options) {
      if (!cands.every(free)) continue;
      checks++;
      const next = [...segs, ...cands], p = problems(next);
      if (p.size > probs.size || cands.some((_, k) => p.has(segs.length + k))) continue;
      segs.push(...cands);
      probs = p;
      placed += cands.length;
      break;
    }
  }
  return { ...level, segs };
}
