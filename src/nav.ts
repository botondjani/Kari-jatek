/** Platformgráf (botok és pálya-ellenőrzés): honnan hova lehet eljutni ugrással vagy lelépéssel, előre szimulálva. */
import { NO_CONTROLS } from './input';
import { Player } from './player';
import { World, type WSeg } from './world';

/** dur: meddig nyomja az irányt (ha nem commit); delay: mikor ugrik (nekifutás). */
export interface Plan { dir: number; jump: boolean; commit: boolean; drop: boolean; dur?: number; delay?: number }
export interface Edge { from: number; to: number; x: number; plan: Plan; t: number; lx: number }
export interface Outcome { dead: boolean; t: number; x: number; y: number; grounded: boolean; seg: number }

export const DT = 1 / 60, HOLD = 0.35;

/** A terv vezérlése t idővel az indulás után; folyamatban lévő ugrást nem vág el. */
export function ctrl(pl: Plan, t: number, p: Player) {
  const holding = (p as any).prevJump && p.vy < 0;
  let jump = holding && t < HOLD;
  const d = pl.delay ?? DT;
  if (pl.jump && !holding) jump = t >= d && t < d + (pl.drop ? 3 * DT : HOLD);
  return { moveX: pl.commit || t < (pl.dur ?? 0.4) ? pl.dir : 0, moveY: pl.drop ? 1 : 0, jump };
}

/** Melyik járható vonalon áll (x, y talppont), -1 ha egyiken sem. */
export function segAt(w: World, x: number, y: number) {
  let best = -1, bd = 0.25;
  w.segs.forEach((s, i) => {
    if (!s.walkable || x < Math.min(s.ax, s.bx) - 0.25 || x > Math.max(s.ax, s.bx) + 0.25) return;
    const d = Math.abs(World.yAt(s, x) - y);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** A pont alatti legközelebbi járható vonal. */
export function segBelow(w: World, x: number, y: number) {
  let best = -1, by = Infinity;
  w.segs.forEach((s, i) => {
    if (!s.walkable || x < Math.min(s.ax, s.bx) || x > Math.max(s.ax, s.bx)) return;
    const ly = World.yAt(s, x);
    if (ly >= y - 0.3 && ly < by) { by = ly; best = i; }
  });
  return best;
}

export function simulate(p: Player, pl: Plan, w: World, horizon = 1.8): Outcome {
  const q: Player = Object.assign(Object.create(Player.prototype), p);
  const input = pl.commit ? 1.0 : pl.dur ?? 0.4;
  for (let t = 0; t < horizon; t += DT) {
    q.update({ ...NO_CONTROLS, ...ctrl(pl, t, p) }, w, DT);
    if (!q.alive) return { dead: true, t, x: q.x, y: q.y, grounded: false, seg: -1 };
    if (t > input && q.grounded) return { dead: false, t, x: q.x, y: q.y, grounded: true, seg: segAt(w, q.x, q.y) };
  }
  return { dead: false, t: horizon, x: q.x, y: q.y, grounded: q.grounded, seg: q.grounded ? segAt(w, q.x, q.y) : -1 };
}

export const PLANS: Plan[] = [];
for (const dir of [-1, 1]) for (const jump of [false, true]) for (const commit of [false, true]) PLANS.push({ dir, jump, commit, drop: false });
PLANS.push({ dir: 0, jump: true, commit: false, drop: false });
/** A pálya-ellenőrzéshez nekifutásos ugrások is: így az ember legjobb ugrását is számolja. */
export const REACH_PLANS: Plan[] = [...PLANS];
for (const dir of [-1, 1]) for (const delay of [0.15, 0.3]) REACH_PLANS.push({ dir, jump: true, commit: false, drop: false, delay, dur: delay + 0.5 });

const cache = new WeakMap<World, Nav>();
export const navFor = (w: World) => cache.get(w) ?? (cache.set(w, new Nav(w)), cache.get(w)!);

export class Nav {
  edges: Edge[][] = [];
  constructor(readonly w: World, plans = PLANS) {
    w.segs.forEach((s, i) => {
      this.edges[i] = [];
      if (!s.walkable) return;
      const lo = Math.min(s.ax, s.bx) + 0.25, hi = Math.max(s.ax, s.bx) - 0.25;
      for (let x = lo; x <= hi + 1e-6; x += 0.4) {
        const p = standing(w, x, World.yAt(s, x), s);
        if (!p) continue;
        for (const pl of s.kind === 'oneway' ? [...plans, { dir: 0, jump: true, commit: false, drop: true }] : plans) {
          const o = simulate(p, pl, w, 2.5);
          if (o.dead || o.seg < 0 || o.seg === i) continue;
          this.edges[i].push({ from: i, to: o.seg, x: p.x, plan: pl, t: o.t, lx: o.x });
        }
      }
    });
  }

  /** A következő lépés a célvonal felé (Dijkstra, költség ≈ idő), null ha nincs út. */
  next(from: number, to: number, px: number): Edge | null {
    const n = this.w.segs.length, dist = new Array(n).fill(Infinity), via: (Edge | null)[] = new Array(n).fill(null);
    const pos = new Array(n).fill(0);
    dist[from] = 0; pos[from] = px;
    const done = new Set<number>();
    while (true) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!done.has(i) && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || u === to) break;
      done.add(u);
      for (const e of this.edges[u]) {
        const d = dist[u] + Math.abs(e.x - pos[u]) / 6.5 + e.t + 0.3;
        if (d < dist[e.to]) { dist[e.to] = d; via[e.to] = e; pos[e.to] = e.lx; }
      }
    }
    if (dist[to] === Infinity) return null;
    let e = via[to]!;
    while (e.from !== from) e = via[e.from]!;
    return e;
  }
}

function standing(w: World, x: number, y: number, s: WSeg) {
  const p = new Player('#fff', 1, 0);
  p.x = x; p.y = y - 0.02; p.alive = true; p.grounded = true; p.groundOneway = s.kind === 'oneway';
  for (let i = 0; i < 3; i++) p.update(NO_CONTROLS, w, DT);
  return p.alive && p.grounded ? p : null;
}
