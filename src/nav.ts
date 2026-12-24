/** Platformgráf (botok és pálya-ellenőrzés): honnan hova lehet eljutni ugrással vagy lelépéssel, előre szimulálva. */
import { NO_CONTROLS } from './input';
import { Player } from './player';
import { World, type WSeg } from './world';

/** dur: meddig nyomja az irányt (ha nem commit); delay: mikor ugrik (nekifutás); wall: falugrás (falhoz érve újra ugrik,
 *  utána +1: tovább a fal elől, pl. két fal közt felfelé; -1: vissza a fal felé, fel a tetejére); spring: ráugrik az
 *  ugródeszkára, és a felpattanás után ennyi ideig nyomja az irányt; double: a tetőponton még egyet ugrik. */
export interface Plan { dir: number; jump: boolean; commit: boolean; drop: boolean; dur?: number; delay?: number; wall?: number; spring?: number; double?: boolean }
/** Falugrásos terv állapota (melyik falról rugaszkodott el utoljára; ugródeszkánál: mióta pattant fel). */
export interface PlanState { side: number }
export interface Edge { from: number; to: number; x: number; plan: Plan; t: number; lx: number }
export interface Outcome { dead: boolean; t: number; x: number; y: number; grounded: boolean; seg: number }

export const DT = 1 / 60, HOLD = 0.35;
/** Dupla ugrásnál eddig nyomja az elsőt (kb. a tetőpontig). */
const APEX = 0.33;

/** A terv vezérlése t idővel az indulás után; folyamatban lévő ugrást nem vág el. */
export function ctrl(pl: Plan, t: number, p: Player, st: PlanState = { side: 0 }) {
  const holding = (p as any).prevJump && p.vy < 0;
  if (pl.wall) {
    const touching = !p.grounded && p.wallDir !== 0;
    if (touching) st.side = p.wallDir;
    return {
      moveX: touching ? -p.wallDir : st.side ? st.side * pl.wall : pl.dir, moveY: 0,
      jump: t < HOLD || holding || (touching && !(p as any).prevJump && t > 0.1),
    };
  }
  if (pl.spring) {
    if (st.side || (t > 0.1 && !p.grounded && p.jumpKind === 3)) st.side += DT;
    return { moveX: st.side && st.side <= pl.spring ? pl.dir : 0, moveY: 0, jump: !st.side && t >= DT && t < 4 * DT };
  }
  if (pl.double) return { moveX: pl.commit || t < pl.dur! ? pl.dir : 0, moveY: 0, jump: (t >= DT && t < APEX) || (t >= APEX + 2 * DT && t < APEX + HOLD) };
  let jump = holding && t < HOLD;
  const d = pl.delay ?? DT;
  if (pl.jump && !holding) jump = t >= d && t < d + (pl.drop ? 3 * DT : HOLD);
  return { moveX: pl.commit || t < (pl.dur ?? 0.4) ? pl.dir : 0, moveY: pl.drop ? 1 : 0, jump };
}

/** Melyik járható vonalon áll (x, y talppont), -1 ha egyiken sem. */
export function segAt(w: World, x: number, y: number, segs = walkSegs(w)) {
  let best = -1, bd = 0.25;
  segs.forEach((s, i) => {
    if (!s.walkable || x < Math.min(s.ax, s.bx) - 0.25 || x > Math.max(s.ax, s.bx) + 0.25) return;
    // A ténylegesen alatta lévő vonal előnyt kap a szomszédos (pl. fal mögötti) darabbal szemben
    const d = Math.abs(World.yAt(s, x) - y) + (x < Math.min(s.ax, s.bx) || x > Math.max(s.ax, s.bx) ? 0.01 : 0);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** A pont alatti legközelebbi járható vonal. */
export function segBelow(w: World, x: number, y: number) {
  let best = -1, by = Infinity;
  walkSegs(w).forEach((s, i) => {
    if (!s.walkable || x < Math.min(s.ax, s.bx) || x > Math.max(s.ax, s.bx)) return;
    const ly = World.yAt(s, x);
    if (ly >= y - 0.3 && ly < by) { by = ly; best = i; }
  });
  return best;
}

export function simulate(p: Player, pl: Plan, w: World, horizon = 1.8, segs = walkSegs(w)): Outcome {
  const q: Player = Object.assign(Object.create(Player.prototype), p);
  const input = pl.commit || pl.spring ? 1.0 : pl.dur ?? 0.4, st = { side: 0 };
  for (let t = 0; t < horizon; t += DT) {
    q.update({ ...NO_CONTROLS, ...ctrl(pl, t, pl.wall || pl.spring ? q : p, st) }, w, DT);
    if (!q.alive) return { dead: true, t, x: q.x, y: q.y, grounded: false, seg: -1 };
    if (t > input && q.grounded) return { dead: false, t, x: q.x, y: q.y, grounded: true, seg: segAt(w, q.x, q.y, segs) };
  }
  return { dead: false, t: horizon, x: q.x, y: q.y, grounded: q.grounded, seg: q.grounded ? segAt(w, q.x, q.y, segs) : -1 };
}

export const PLANS: Plan[] = [];
for (const dir of [-1, 1]) for (const jump of [false, true]) for (const commit of [false, true]) PLANS.push({ dir, jump, commit, drop: false });
PLANS.push({ dir: 0, jump: true, commit: false, drop: false });
/** A pálya-ellenőrzéshez nekifutásos ugrások is: így az ember legjobb ugrását is számolja. */
export const REACH_PLANS: Plan[] = [...PLANS];
for (const dir of [-1, 1]) for (const delay of [0.15, 0.3]) REACH_PLANS.push({ dir, jump: true, commit: false, drop: false, delay, dur: delay + 0.5 });
// A robotok is nekifutnak (a pálya-ellenőrzés ezzel számol, a véletlen pályák így készülnek), és falugrással is kijutnak
// két fal közül (pl. a szekrény és a kályha közti gödörből)
PLANS.push(...REACH_PLANS.slice(PLANS.length));
for (const dir of [-1, 1]) for (const wall of [-1, 1]) PLANS.push({ dir, jump: true, commit: true, drop: false, wall });
// Az ugródeszkáról kétfelé, rövidebb vagy hosszabb ívben
for (const dir of [-1, 1]) for (const spring of [0.3, 0.5, 0.8]) PLANS.push({ dir, jump: true, commit: false, drop: false, spring });

// Dupla ugrás: magasabb polcra, vagy szűk helyről (pl. a kályha melletti zugból) kifelé
for (const dir of [-1, 1]) for (const dur of [0.45, 0.9]) PLANS.push({ dir, jump: true, commit: false, drop: false, dur, double: true });

const cache = new WeakMap<World, Nav>();
export const navFor = (w: World) => cache.get(w) ?? (cache.set(w, new Nav(w, w.film ? PLANS.filter((p) => !p.double) : PLANS)), cache.get(w)!);

const pieces = new WeakMap<World, WSeg[]>();
/**
 * A pálya vonalai, a járhatókat kettévágva ott, ahol egy tömör fal alja áll rajtuk (pl. a padlón álló bútor oldala).
 * Így a fal két oldala (és a bútor alatti rész) külön csomópont: az útkeresés nem hiszi, hogy át lehet sétálni a falon.
 */
export function walkSegs(w: World): WSeg[] {
  let out = pieces.get(w);
  if (out) return out;
  const walls = w.segs.filter((o) => o.kind === 'solid' && !o.walkable && Math.abs(o.nx) > 0.5);
  out = w.segs.flatMap((s) => {
    if (!s.walkable) return [s];
    const dx = s.bx - s.ax, ts: number[] = [];
    for (const o of walls) for (const [ex, ey, oy] of [[o.ax, o.ay, o.by], [o.bx, o.by, o.ay]]) {
      const t = (ex - s.ax) / dx;
      if (t > 0.01 && t < 0.99 && oy < ey && Math.abs(s.ay + t * (s.by - s.ay) - ey) < 0.08) ts.push(t);
    }
    const cuts = [0, ...ts.sort((a, b) => a - b), 1];
    return cuts.slice(1).map((t1, i) => {
      const t0 = cuts[i];
      return { ...s, ax: s.ax + dx * t0, ay: s.ay + (s.by - s.ay) * t0, bx: s.ax + dx * t1, by: s.ay + (s.by - s.ay) * t1 };
    }).filter((q) => Math.abs(q.bx - q.ax) > 0.05);
  });
  pieces.set(w, out);
  return out;
}

export class Nav {
  edges: Edge[][] = [];
  /** segs: a gráf csomópontjai (alapból a falaknál kettévágott vonalak; a pálya-ellenőrzés az eredetieket adja). */
  constructor(readonly w: World, plans = PLANS, readonly segs = walkSegs(w)) {
    segs.forEach((s, i) => {
      this.edges[i] = [];
      if (!s.walkable) return;
      const lo = Math.min(s.ax, s.bx) + 0.25, hi = Math.max(s.ax, s.bx) - 0.25;
      for (let x = lo; x <= hi + 1e-6; x += 0.4) {
        const p = standing(w, x, World.yAt(s, x), s);
        if (!p) continue;
        for (const pl of s.kind === 'oneway' ? [...plans, { dir: 0, jump: true, commit: false, drop: true }] : plans) {
          const o = simulate(p, pl, w, 2.5, segs);
          if (o.dead || o.seg < 0 || o.seg === i) continue;
          this.edges[i].push({ from: i, to: o.seg, x: p.x, plan: pl, t: o.t, lx: o.x });
        }
      }
    });
  }

  private reach = new Map<number, Set<number>>();
  /** Mely vonalakra lehet eljutni erről (önmagát is beleértve). */
  reachable(from: number): Set<number> {
    let r = this.reach.get(from);
    if (r) return r;
    r = new Set([from]);
    const todo = [from];
    while (todo.length) for (const e of this.edges[todo.pop()!] ?? []) if (!r.has(e.to)) { r.add(e.to); todo.push(e.to); }
    this.reach.set(from, r);
    return r;
  }

  /** A következő lépés a célvonal felé (Dijkstra, költség ≈ idő), null ha nincs út. skip: ezt a vonalat innen most kerülje. */
  next(from: number, to: number, px: number, skip = -1): Edge | null {
    const { via } = this.search(from, to, px, skip);
    let e = via[to];
    while (e && e.from !== from) e = via[e.from];
    return e;
  }

  /** Kb. mennyi idő innen a célvonal x pontja (végtelen, ha nincs út). */
  cost(from: number, to: number, px: number, x: number) {
    const { dist, pos } = this.search(from, to, px);
    return dist[to] + Math.abs(x - pos[to]) / 6.5;
  }

  private search(from: number, to: number, px: number, skip = -1) {
    const n = this.segs.length, dist = new Array(n).fill(Infinity), via: (Edge | null)[] = new Array(n).fill(null);
    const pos = new Array(n).fill(0);
    dist[from] = 0; pos[from] = px;
    const done = new Set<number>();
    while (true) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!done.has(i) && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || u === to) break;
      done.add(u);
      for (const e of this.edges[u]) {
        if (u === from && e.to === skip) continue;
        const d = dist[u] + Math.abs(e.x - pos[u]) / 6.5 + e.t + 0.3 + (e.plan.wall ? 1 : e.plan.double ? 0.2 : 0);   // falugrás helyett inkább az ugródeszka
        if (d < dist[e.to]) { dist[e.to] = d; via[e.to] = e; pos[e.to] = e.lx; }
      }
    }
    return { dist, via, pos };
  }
}

function standing(w: World, x: number, y: number, s: WSeg) {
  const p = new Player('#fff', 1, 0);
  p.x = x; p.y = y - 0.02; p.alive = true; p.grounded = true; p.groundOneway = s.kind === 'oneway';
  for (let i = 0; i < 3; i++) p.update(NO_CONTROLS, w, DT);
  return p.alive && p.grounded ? p : null;
}
