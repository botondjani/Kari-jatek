/** Helyek keresése a pályán a játékmódoknak (székek, ajándékok, menekülési pontok): járható, felülről nyitott pont, ahová el
 *  lehet jutni, ahonnan vissza is, nem a láva alatt és nem egy mély gödör alján. */
import type { Game } from './game';
import type { Vec } from './geom';
import { navFor, segAt, segBelow } from './nav';
import { Rescue } from './rescue';
import type { World } from './world';

const pits = new WeakMap<World, Rescue>();
const floorAt = (w: World, p: Vec) => { const i = segAt(w, p.x, p.y + 0.05); return i >= 0 ? i : segBelow(w, p.x, p.y - 0.1); };

/** A legtöbb pontot érő hely tries véletlen közül (from: ahonnan és ahová járható legyen). */
export function spot(g: Game, from: Vec[], score: (p: Vec) => number, tries = 40): Vec {
  const w = g.world, nav = navFor(w), ends = from.map((o) => floorAt(w, o)).filter((i) => i >= 0);
  if (!pits.has(w)) pits.set(w, new Rescue(w, [], 26));
  let best: Vec | null = null, bs = -Infinity;
  for (let i = 0; i < tries; i++) {
    const p = w.randomFloorPoint(), at = floorAt(w, p);
    let sc = score(p);
    if (g.lava && p.y > g.lava.y - 2) sc -= 1000;
    if (at < 0 || ends.some((e) => e !== at && !(nav.reachable(e).has(at) && nav.reachable(at).has(e)))) sc -= 100;
    if (pits.get(w)!.rim(p.x, p.y - 0.05, p.x)) sc -= 50;
    if (sc > bs) { bs = sc; best = p; }
  }
  return { x: best!.x, y: best!.y + 0.05 };
}
