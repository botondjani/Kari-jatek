/** Jelenetek a visszajátszáshoz: minden kiütés, gól, kosár… pontszámot kap (mennyire látványos), feliratot, és azt, hogy
 *  kit mutasson a kamera. A mércét (BAR) elérők közül a legjobbak kerülnek a meccs végi összeállításba. */
import type { Game, KillEvent } from './game';
import type { Vec } from './geom';
import type { HitHow, Player } from './player';
import { isLegend } from './weapons';

/** Ennyi ponttól jó egy jelenet. */
export const BAR = 4;

/** Egy találat körülményei; via: a lövedék (golyó, gránát, bumeráng…), ha van, ezt követi a kamera. */
export interface Hit { via?: object; t: number; by: Player; how: HitHow; x: number; y: number; bx: number; by_: number; air: boolean; big: boolean; dance: boolean; crown: boolean }
/** Egy pillanat a jelenetben: t az ütés (gól) ideje, end a kiesésé (addig az áldozattal marad a kamera), by aki csinálta, on akivel
 *  történt. kind: spot-nál (villám, meteor, banánhéj…) csak az áldozat érdekes, aki csinálta, bárhol lehet; race: versenyfutás az
 *  (x, y) pontért (csillag, szék), a célt és a futókat együtt mutatja a kamera. */
export interface Moment { t: number; end: number; by: Player | null; on: Player | 'ball' | null; x: number; y: number; kind: 'melee' | 'ranged' | 'slam' | 'ball' | 'spot' | 'race'; via?: object }
export interface Play {
  moments: Moment[]; end: number; score: number; label: string;
  who: { name: string; color: string } | null; victim: { name: string; color: string } | null;
  /** A meccset eldöntő jelenet: mindig bekerül, a végére. */
  final?: boolean;
  /** Vicces jelenet: ha akad, legalább egy bekerül. */
  funny?: boolean;
  /** A jelenet csúcsa (hányadik pillanat): itt a leglassabb, és ekkor jelenik meg a felirat. */
  peak?: number;
}

export const playerTag = (g: Game, p: Player | null) => { const s = p && g.players.find((q) => q.p === p); return s ? { name: s.name, color: s.p.color } : null; };

const RANGED: HitHow[] = ['pistol', 'shotgun', 'laser', 'snowball', 'grenade', 'boomerang', 'toss', 'hook'];
const SPOT: HitHow[] = ['banana', 'meteor', 'storm', 'hole'];
/** Mennyit ér, mivel ütötték ki, és mi a felirata. */
const HOW: Partial<Record<HitHow, [number, string]>> = {
  sword: [1.5, 'Kardcsapás'], hammer: [1.5, 'Kalapácsütés'], glove: [1.6, 'Bokszkesztyű'], push: [0.8, 'Lelökve'], slide: [1.2, 'Elgáncsolva'],
  toss: [2, 'Fejbe dobta'], banana: [2.2, 'Banánhéj'], hook: [1.8, 'Csáklya'], boomerang: [1.2, 'Bumeráng'], grenade: [1.2, 'Gránát'],
  laser: [1.2, 'Lézer'], pistol: [0.5, 'Pisztoly'], shotgun: [0.8, 'Sörétes'], snowball: [0.5, 'Hógolyó'],
  meteor: [1.2, 'Meteoreső'], storm: [1.2, 'Villámcsapás'], hole: [1.2, 'Fekete lyuk'],
};
export const MULTI: [number, string][] = [[0, ''], [0, ''], [3.2, 'Dupla kiütés'], [5.2, 'Tripla kiütés'], [7, 'Megállíthatatlan']];
/** Ennyi időn belüli kiütések egy jelenetben (mint a sorozat). */
export const STREAK = 4;

/** Kiütés: a legtöbbet érő körülmény adja a feliratot. */
export function killPlay(g: Game, ev: KillEvent): Play {
  const p = ev.victim, k = ev.killer, h = ev.hit, self = !k && p.hp <= 0 && p.lastHitBy === p;
  const opts: [number, string][] = [];
  let score = 0, funny = false;
  const add = (n: number, label: string) => { score += n; if (label) opts.push([n, label]); };
  const fun = (n: number, label: string) => { add(n, label); funny = true; };
  // Ha a döntő pillanat egy magányos kiesés: mi történt
  const z = g.zone, alone = g.lava && p.y > g.lava.y - 0.5 ? 'Lávába esett' : z && (p.x < z[0] || p.x > z[1]) ? 'Kint rekedt' : p.y > g.world.H ? 'Lezuhant' : 'Kiesés';
  if (self) fun(4.5, 'Saját magát ütötte ki');
  else if (!k) {
    // Senki nem bántotta: csak akkor jelenet, ha mulatságos
    if (p.lastHitBy && p.lastHitBy !== p && p.hp <= 0) fun(4.4, 'Baráti tűz');
    else if (p.dance > 0) fun(4.6, 'Letáncolt a pályáról');
    else if (isLegend(p.weapon)) fun(4.3, 'Kincsével a mélybe');
    else if (p.deaths > 1 && p.invuln > 0.8) fun(4.2, 'Rekordgyors kiesés');
    if (p.robot) score *= 0.5;
  }
  else if (k && h) {
    const ranged = RANGED.includes(h.how), d = Math.hypot(h.x - h.bx, h.y - h.by_);
    add(1, '');
    const head = p.hp <= 0 && (p.hitH ?? 0) > 0.8;
    add(...(h.how === 'toss' && !head ? [1.6, 'Eldobott fegyver'] as [number, string] : HOW[h.how] ?? [0, 'Kiütés']));
    if (h.big) add(1.8, 'Égi kalapács');
    else if (h.air && !ranged) add(1.4, h.how === 'sword' ? 'Légi kardcsapás' : 'Levegőből');
    if (ranged && d > 7) add(Math.min(3, 1.8 + (d - 7) * 0.2), 'Mesterlövés');
    if (h.dance) fun(3, 'Tánc közben kapta');
    if (h.how === 'banana' && ev.fell) fun(2.2, 'Elcsúszott a banánhéjon');
    if (g.kills.some((e) => e.killer === p && e.victim === k && g.time - e.t < 1)) fun(3.2, 'Kölcsönös kiütés');
    else if (!k.alive) fun(2.6, 'Síron túli bosszú');
    if (h.crown) add(1, 'Trónfosztás');
    if (p.lives <= 0) add(0.8, '');
    // Sorozat: minél gyorsabban követik egymást, annál többet ér
    const row = g.kills.filter((e) => e.killer === k && g.time - e.t < STREAK), n = row.length;
    if (n >= 2) { const [v, label] = MULTI[Math.min(n, MULTI.length - 1)]; add(v * (1 - 0.5 * (g.time - row[0].t) / STREAK), label); }
    // Robotot ütni könnyebb: ott csak az igazán látványos számít
    if (p.robot) score *= 0.6;
  }
  const moment = ({ hit: e, victim: on, t: end, x, y }: KillEvent): Moment => {
    // Ha a találat és a halál közt sok idő telt el (vagy nem is volt találat), a kiesés a jelenet
    if (!e || end - e.t > 2.5) return { t: end, end, by: null, on, x, y: y - 0.5, kind: 'spot' };
    return { t: e.t, end, by: e.by, on, x: e.x, y: e.y - 0.5, kind: e.big ? 'slam' : SPOT.includes(e.how) || e.by === on ? 'spot' : RANGED.includes(e.how) ? 'ranged' : 'melee', via: e.via };
  };
  // Sorozatnál minden kiütés egy-egy pillanat
  const all = k ? g.kills.filter((e) => e.killer === k && g.time - e.t < STREAK) : [];
  const moments = (all.length ? all : [ev]).map(moment).sort((a, b) => a.t - b.t);
  return { moments, end: g.time, score, label: opts.sort((a, b) => b[0] - a[0])[0]?.[1] || alone, who: playerTag(g, k ?? p), victim: k ? playerTag(g, p) : null, funny };
}

/** Gól vagy kosár: from az utolsó érintés (rúgás, dobás) helye és ideje. */
export function ballPlay(g: Game, label: string, score: number, x: number, y: number, by: Player | null, from?: { t: number; x: number; y: number }): Play {
  // Zsákolásnál (nincs dobás) az ugrót követi a kamera, mint a kalapácsnál
  const moments: Moment[] = [{ t: g.time, end: g.time, by, on: 'ball', x, y, kind: from ? 'ball' : 'slam' }];
  if (from) {
    score += Math.min(2, Math.hypot(from.x - x, from.y - y) * 0.15);
    if (g.time - from.t < 2.5 && g.time - from.t > 0.3) moments.unshift({ t: from.t, end: from.t, by, on: 'ball', x: from.x, y: from.y, kind: 'ball' });
  }
  return { moments, end: g.time, score, label, who: playerTag(g, by), victim: null, funny: label === 'Öngól' };
}

const MODE = { flag: [4.6, 'Zászlórablás'], point: [4, 'Győztes pont'], slip: [4.3, 'Saját banánhéján csúszott el'] } as const;
/** Mi volt benne a legérdekesebb: a legtöbbet érő körülmény adja a feliratot (és hogy kivel történt), a többi csak emeli a pontját. */
export type Angle = [score: number, label: string, victim?: Player, funny?: boolean];
export function pickAngle(all: (Angle | false | undefined)[]): Angle {
  const as = (all.filter(Boolean) as Angle[]).sort((a, b) => b[0] - a[0]), [top] = as;
  return [top[0] + 0.25 * Math.min(3, as.length - 1), top[1], top[2], top[3]];
}

/** Jelenet a nem verekedős játékokból (Csillagvadászat, Székfoglaló, Ajándékgyűjtés, Fagyos fogócska): ott nem a kiütés a lényeg, hanem hogy mennyire volt
 *  éles, pimasz vagy mulatságos, amit csinált; ezt a pontszámot a játék adja. victim: akivel történt; from: ahol az egész kezdődött;
 *  hold: ennyi ideig marad még a szereplőn a kamera; via: az eldobott tárgy, amit követ; race: versenyfutás a pontért. */
export function scene(g: Game, label: string, score: number, x: number, y: number, by: Player | null, o: { victim?: Player; from?: Vec & { t: number }; hold?: number; via?: object; funny?: boolean; race?: boolean } = {}) {
  const m: Moment = { t: g.time, end: g.time + (o.hold ?? 0), by, on: o.victim ?? by, x, y, kind: o.race ? 'race' : o.via ? 'ranged' : o.victim ? 'melee' : 'spot', via: o.via };
  const moments = o.from && g.time - o.from.t < 5 ? [{ ...m, t: o.from.t, end: o.from.t, x: o.from.x, y: o.from.y, via: undefined }, m] : [m];
  g.plays.push({ moments, end: m.end, score, label, who: playerTag(g, by), victim: o.victim ? playerTag(g, o.victim) : null, funny: o.funny });
}

/** Különleges esemény. */
export function modePlay(g: Game, kind: keyof typeof MODE, x: number, y: number, by: Player | null): Play {
  const on = kind === 'point' ? null : by;
  return { funny: kind === 'slip', moments: [{ t: g.time, end: g.time, by, on, x, y, kind: 'spot' }], end: g.time, score: MODE[kind][0], label: MODE[kind][1], who: playerTag(g, by), victim: null };
}
