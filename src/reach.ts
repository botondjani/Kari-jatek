import { Nav, REACH_PLANS } from './nav';
import type { World } from './world';

export type ReachProblem = 'unreachable' | 'trapped' | 'isolated';

/**
 * Pálya-ellenőrzés. A fő rész: az a platformcsoport, amelyen belül bárhonnan bárhova el lehet jutni
 * (a leghosszabb ilyen). Ami ezen kívül esik: ide nem lehet feljutni, innen nem lehet visszajutni, vagy egyik sem.
 */
export function reachProblems(w: World): Map<number, ReachProblem> {
  const nav = new Nav(w, REACH_PLANS, w.segs);
  const walk = w.segs.map((s, i) => (s.walkable ? i : -1)).filter((i) => i >= 0);
  const out = new Map<number, ReachProblem>();
  if (walk.length < 2) return out;
  const fwd = (i: number) => [...new Set(nav.edges[i].map((e) => e.to))];
  const back = (i: number) => walk.filter((j) => nav.edges[j].some((e) => e.to === i));
  const closure = (start: number[], next: (i: number) => number[]) => {
    const seen = new Set(start), todo = [...start];
    while (todo.length) for (const j of next(todo.pop()!)) if (!seen.has(j)) { seen.add(j); todo.push(j); }
    return seen;
  };
  const len = (i: number) => Math.hypot(w.segs[i].bx - w.segs[i].ax, w.segs[i].by - w.segs[i].ay);
  // Erősen összefüggő csoportok; a fő rész a leghosszabb
  let main = new Set<number>(), best = -1;
  const done = new Set<number>();
  for (const i of walk) {
    if (done.has(i)) continue;
    const f = closure([i], fwd), b = closure([i], back);
    const scc = [...f].filter((j) => b.has(j));
    scc.forEach((j) => done.add(j));
    const total = scc.reduce((a, j) => a + len(j), 0);
    if (total > best) { best = total; main = new Set(scc); }
  }
  const toMain = closure([...main], back), fromMain = closure([...main], fwd);
  for (const i of walk) {
    if (main.has(i)) continue;
    const up = fromMain.has(i), down = toMain.has(i);
    out.set(i, up ? 'trapped' : down ? 'unreachable' : 'isolated');
  }
  return out;
}
