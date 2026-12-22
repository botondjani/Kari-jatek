/** Jelenetek a visszajátszáshoz: minden kiütés, gól, kosár… pontszámot kap (mennyire látványos), feliratot, és azt, hogy
 *  kit mutasson a kamera. A mércét (BAR) elérők közül a legjobbak kerülnek a meccs végi összeállításba. */
import type { Game } from './game';
import type { HitHow, Player } from './player';

/** Ennyi ponttól jó egy jelenet. */
export const BAR = 4;

/** Egy találat körülményei. */
export interface Hit { t: number; by: Player; how: HitHow; x: number; y: number; bx: number; by_: number; air: boolean; big: boolean; dance: boolean; crown: boolean }
/** Egy pillanat a jelenetben: t az ütés (gól) ideje, by aki csinálta, on akivel történt; a kamera ide közelít. */
export interface Moment { t: number; by: Player | null; on: Player | 'ball' | null; x: number; y: number; kind: 'melee' | 'ranged' | 'slam' | 'ball' }
export interface Play {
  moments: Moment[]; end: number; score: number; label: string;
  who: { name: string; color: string } | null; victim: { name: string; color: string } | null;
  /** A meccset eldöntő jelenet: mindig bekerül, a végére. */
  final?: boolean;
}

const nameOf = (g: Game, p: Player | null) => { const s = p && g.players.find((q) => q.p === p); return s ? { name: s.name, color: s.p.color } : null; };

const RANGED: HitHow[] = ['pistol', 'shotgun', 'laser', 'snowball', 'grenade', 'boomerang', 'toss', 'hook', 'banana', 'meteor', 'storm', 'hole'];
/** Mennyit ér, mivel ütötték ki, és mi a felirata. */
const HOW: Partial<Record<HitHow, [number, string]>> = {
  sword: [1.5, 'Kardcsapás'], hammer: [1.5, 'Kalapácsütés'], glove: [1.6, 'Bokszkesztyű'], push: [0.8, 'Lelökve'], slide: [1.2, 'Elgáncsolva'],
  toss: [2, 'Fejbe dobta'], banana: [2.2, 'Banánhéj'], hook: [1.8, 'Csáklya'], boomerang: [1.2, 'Bumeráng'], grenade: [1.2, 'Gránát'],
  laser: [1.2, 'Lézer'], pistol: [0.5, 'Pisztoly'], shotgun: [0.8, 'Sörétes'], snowball: [0.5, 'Hógolyó'],
  meteor: [1.2, 'Meteoreső'], storm: [1.2, 'Villámcsapás'], hole: [1.2, 'Fekete lyuk'],
};
const MULTI: [number, string][] = [[0, ''], [0, ''], [3.2, 'Dupla kiütés'], [5.2, 'Tripla kiütés'], [7, 'Megállíthatatlan']];
/** Ennyi időn belüli kiütések egy jelenetben (mint a sorozat). */
const STREAK = 4;

/** Kiütés: a legtöbbet érő körülmény adja a feliratot. */
export function killPlay(g: Game, p: Player, k: Player | null, hits: Map<Player, Hit>): Play {
  const h = hits.get(p), self = !k && p.hp <= 0 && p.lastHitBy === p;
  const opts: [number, string][] = [];
  let score = 0;
  const add = (n: number, label: string) => { score += n; if (label) opts.push([n, label]); };
  if (self) add(4.3, 'Saját magát ütötte ki');
  else if (k && h) {
    const ranged = RANGED.includes(h.how), d = Math.hypot(h.x - h.bx, h.y - h.by_);
    add(1, '');
    add(...(HOW[h.how] ?? [0, 'Kiütés']));
    if (h.big) add(1.8, 'Égi kalapács');
    else if (h.air && !ranged) add(1.4, h.how === 'sword' ? 'Légi kardcsapás' : 'Levegőből');
    if (ranged && d > 7) add(Math.min(3, 1.8 + (d - 7) * 0.2), 'Mesterlövés');
    if (h.dance) add(3, 'Tánc közben kapta');
    if (h.crown) add(1, 'Trónfosztás');
    if (p.lives <= 0) add(0.8, '');
    // Sorozat: minél gyorsabban követik egymást, annál többet ér
    const row = g.kills.filter((e) => e.killer === k && g.time - e.t < STREAK), n = row.length;
    if (n >= 2) { const [v, label] = MULTI[Math.min(n, MULTI.length - 1)]; add(v * (1 - 0.5 * (g.time - row[0].t) / STREAK), label); }
    // Robotot ütni könnyebb: ott csak az igazán látványos számít
    if (p.robot) score *= 0.6;
  }
  const moment = (q: Player, by: Player | null, end: number): Moment => {
    const e = hits.get(q);
    // Ha a találat és a halál közt sok idő telt el, a kiesés a jelenet
    if (!e || end - e.t > 2) return { t: end, by: by ?? q, on: q, x: q.x, y: q.y - 0.5, kind: 'melee' };
    return { t: e.t, by: e.by, on: q, x: e.x, y: e.y - 0.5, kind: e.big ? 'slam' : RANGED.includes(e.how) ? 'ranged' : 'melee' };
  };
  // Sorozatnál minden kiütés egy-egy pillanat
  const all = k ? g.kills.filter((e) => e.killer === k && g.time - e.t < STREAK) : [];
  const moments = (all.length ? all : [{ victim: p, killer: k, t: g.time }]).map((e) => moment(e.victim, e.killer, e.t)).sort((a, b) => a.t - b.t);
  return { moments, end: g.time, score, label: opts.sort((a, b) => b[0] - a[0])[0]?.[1] ?? 'Kiesés', who: nameOf(g, k ?? p), victim: k ? nameOf(g, p) : null };
}

/** Gól vagy kosár: from az utolsó érintés (rúgás, dobás) helye és ideje. */
export function ballPlay(g: Game, label: string, score: number, x: number, y: number, by: Player | null, from?: { t: number; x: number; y: number }): Play {
  // Zsákolásnál (nincs dobás) az ugrót követi a kamera, mint a kalapácsnál
  const moments: Moment[] = [{ t: g.time, by, on: 'ball', x, y, kind: from ? 'ball' : 'slam' }];
  if (from) {
    score += Math.min(2, Math.hypot(from.x - x, from.y - y) * 0.15);
    if (g.time - from.t < 2.5 && g.time - from.t > 0.3) moments.unshift({ t: from.t, by, on: 'ball', x: from.x, y: from.y, kind: 'ball' });
  }
  return { moments, end: g.time, score, label, who: nameOf(g, by), victim: null };
}

const MODE = { flag: [4.6, 'Zászlórablás'], potato: [3.4, 'Felrobbant a krumpli'], point: [4, 'Győztes pont'], gold: [4.2, 'Arany csillag'], paint: [4.2, 'Festékbomba'] } as const;
/** Különleges esemény a játékmódokban; more: ennyivel ér többet. */
export function modePlay(g: Game, kind: keyof typeof MODE, x: number, y: number, by: Player | null, more = 0): Play {
  return { moments: [{ t: g.time, by, on: null, x, y, kind: 'melee' }], end: g.time, score: MODE[kind][0] + more, label: MODE[kind][1], who: nameOf(g, by), victim: null };
}
