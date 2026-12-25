/** Kari-kupa: több rövid, különböző játék egymás után, körönként pontokkal; az utolsó kör dupla. Közben számolja, ki mit
 *  csinált a legtöbbet: ebből lesznek a kupa végén a díjak. */
import type { Game } from './game';
import { type Entry, type GameKind, GAMES, gameLabel, COLORS, type Settings, tint } from './lobby';
import type { Player } from './player';

/** Pont helyezésenként; csapatjátékban (Foci) a győztes, a vesztes, döntetlennél mindenki. */
const POINTS = [5, 3, 2, 1], TEAM_POINTS = { win: 4, lose: 1, draw: 2 };
/** A körök felváltva harcosak és ügyességiek; a döntő játéka (alapból Utolsó túlélő) előtte nem kerül sorra. */
const FIGHT: GameKind[] = ['survive', 'kills', 'duel', 'snow', 'brawl'];
const SKILL: GameKind[] = ['soccer', 'potato', 'paint', 'stars', 'hoops', 'koth', 'chairs', 'gifts', 'freeze'];
/** Ezek közül lehet választani, mi kerülhessen a kupába, és mi legyen a döntő (alapból az első). */
export const CUP_GAMES = [...FIGHT, ...SKILL];
export const CUP_ROUNDS = [3, 5, 7];
/** Rövidebb körök, mint külön játszva: idő (perc), cél, életek. */
const SHORT: Partial<Record<GameKind, { time: number; goal?: number; lives?: number }>> = {
  kills: { time: 2.5, goal: 8 }, duel: { time: 2.5 }, snow: { time: 2.5 }, brawl: { time: 2.5 }, survive: { time: 3 },
  soccer: { time: 2.5, goal: 3 }, potato: { time: 3, lives: 2 }, paint: { time: 1.5 }, stars: { time: 2.5, goal: 15 }, hoops: { time: 2.5, goal: 7 }, koth: { time: 2.5, goal: 20 },
  chairs: { time: 2.5, goal: 20 }, gifts: { time: 2.5, goal: 40 }, freeze: { time: 2.5, goal: 1 },
};

/** Amit a díjakhoz számolunk. */
const STATS = ['kills', 'dance', 'jumps', 'run', 'blocks', 'shots', 'falls', 'slides', 'walls', 'hits', 'weapons', 'lives'] as const;
type Stat = (typeof STATS)[number];
/** Díjak: ikon, cím, és hogyan írjuk ki az értéket. */
const AWARDS: Record<Stat, [string, string, (v: number) => string]> = {
  kills: ['💥', 'Kiütésmester', (v) => `${v} kiütés`],
  dance: ['🕺', 'Parkett ördöge', (v) => `${Math.round(v)} mp tánc`],
  jumps: ['🦘', 'Kenguru', (v) => `${v} ugrás`],
  run: ['🏃', 'Maratonfutó', (v) => `${Math.round(v * 1.5)} méter`],
  blocks: ['🤺', 'Mesterkivédő', (v) => `${v} kivédett ütés`],
  shots: ['🎯', 'Pergőtűz', (v) => `${v} támadás fegyverrel`],
  falls: ['🪂', 'Ejtőernyős', (v) => `${v} kiesés`],
  slides: ['🛷', 'Szánkóbajnok', (v) => `${v} becsúszás`],
  walls: ['🧗', 'Falmászó', (v) => `${Math.round(v)} mp a falon`],
  hits: ['🥊', 'Kőkemény', (v) => `${v} ütést állt ki`],
  weapons: ['🎁', 'Fegyvergyűjtő', (v) => `${v} fegyver`],
  lives: ['❤️', 'Túlélőművész', (v) => `${v} megmaradt élet`],
};
/** Ennyi alatt nem jár érte díj (hogy ne egyetlen tánclépésért legyen valaki a parkett ördöge). */
const MIN: Partial<Record<Stat, number>> = { dance: 1, run: 20, walls: 2, jumps: 5 };

export interface Award { icon: string; title: string; text: string }
interface Member { slot: number; name: string; color: string; total: number; last: number; wins: number; stats: Record<Stat, number> }
/** A legutóbbi kör eredménye, a kiíráshoz. */
interface Round { kind: GameKind; title: string; color: string }

/** Elmentett kupaállás. */
export interface SavedCup { at: number; rounds: number; games: GameKind[]; made: string; round: number; done: Round[]; members: Member[] }

const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Cup {
  games: GameKind[] = [];
  /** Melyik választással készült a sorrend. */
  private made = '';
  /** Hányadik kör jön (vagy megy éppen). */
  round = 0;
  members: Member[] = [];
  done: Round[] = [];
  /** Aki kimaradt (vagy újratöltés után még nem jött vissza): ha visszajön, folytatja a pontjaival. */
  private bench: Member[] = [];

  constructor(readonly rounds: number, from?: SavedCup) {
    if (from) { this.games = from.games; this.made = from.made; this.round = from.round; this.done = from.done; this.bench = from.members; } else this.plan([], CUP_GAMES[0]);
  }
  /** A kupa állása két kör közt, hogy az oldal újratöltése után folytatható legyen. */
  save(): SavedCup { return { at: Date.now(), rounds: this.rounds, games: this.games, made: this.made, round: this.round, done: this.done, members: [...this.members, ...this.bench] }; }

  /** A hátralévő körök játékai a kihagyottak nélkül (menet közben is változhat: a lejátszott körök maradnak). Felváltva harcos
   *  és ügyességi, amíg van; ismétlés csak akkor, ha kevesebb játék van, mint kör. */
  plan(skip: GameKind[], final: GameKind) {
    const key = [final, ...skip].join();
    if (this.made === key) return;
    this.made = key;
    const some = CUP_GAMES.filter((k) => k !== final && !skip.includes(k)), all = some.length ? some : [final], games = this.games.slice(0, this.round);
    let bag = shuffle(all.filter((k) => !games.includes(k)));
    while (games.length < this.rounds - 1) {
      if (!bag.length) bag = shuffle([...all]);
      const want = games.length % 2 ? SKILL : FIGHT, free = bag.filter((k) => k !== games.at(-1)), k = free.find((x) => want.includes(x)) ?? free[0] ?? bag[0];
      games.push(k); bag.splice(bag.indexOf(k), 1);
    }
    this.games = [...games, final];
  }

  get kind() { return this.games[this.round]; }
  get over() { return this.round >= this.rounds; }
  /** Az utolsó kör duplán számít. */
  get double() { return this.round === this.rounds - 1; }

  /** A mostani játékosok felvétele (menet közben is lehet csatlakozni: 0 pontról). */
  enroll(roster: Entry[]) {
    const all = [...this.members, ...this.bench], named = (e: Entry) => all.find((x) => x.name === e.name), taken = new Set(roster.map(named));
    this.members = roster.map((e) => {
      // Név szerint; akit közben átneveztek, vagy más ült a helyére, az a hely szerint
      const m = named(e) ?? this.members.find((x) => x.slot === e.slot && !taken.has(x));
      if (m) taken.add(m);
      return m ? { ...m, slot: e.slot, name: e.name, color: e.color } : { slot: e.slot, name: e.name, color: e.color, total: 0, last: 0, wins: 0, stats: Object.fromEntries(STATS.map((k) => [k, 0])) as Record<Stat, number> };
    });
    this.bench = all.filter((x) => !taken.has(x));
  }

  /** Állás: több pont, a kupa végén holtversenynél a jobb döntő, aztán több megnyert kör. */
  private cmp(a: Member, b: Member) { return b.total - a.total || (this.over ? b.last - a.last : 0) || b.wins - a.wins; }
  get standings() { return [...this.members].sort((a, b) => this.cmp(a, b)); }
  /** Helyezés (egyforma eredménynél közös). */
  placeOf(m: Member) { return 1 + this.members.filter((x) => this.cmp(x, m) < 0).length; }

  /** Csapatjátékban: az első az utolsóval van, a két középső együtt; három játékosnál az első egyedül. */
  private teamOf(slot: number) { const i = this.standings.findIndex((m) => m.slot === slot); return i === 0 || i === 3 ? 0 : 1; }
  get teams(): Member[][] | null { return GAMES[this.kind].teamOnly ? [0, 1].map((t) => this.members.filter((m) => this.teamOf(m.slot) === t)) : null; }

  /** A kör beállításai és játékosai. */
  settings(s: Settings): Settings {
    const o = SHORT[this.kind]!;
    return { ...s, mix: false, cup: false, mode: 'ffa', game: this.kind, time: o.time, lives: o.lives ?? 3, goals: o.goal ? { [this.kind]: o.goal } : {}, lava: -1, chaos: [] };
  }
  roster(roster: Entry[]): Entry[] {
    if (!this.teams) return roster;
    const seen = [0, 0];
    return roster.map((e) => {
      const team = this.teamOf(e.slot), color = tint(COLORS[team], [0, 0.45, 0.7][seen[team]++]);
      e.src.setColor?.(color, e.name);
      return { ...e, team, color };
    });
  }

  /** Számlálók játékosonként ebben a körben (a Player számlálói meccsenként nulláról indulnak). */
  private seen = new Map<Player, { weapon: boolean }>();
  private seenAt = -1;
  /** Minden játéklépés után: ki mennyit táncolt, futott… */
  watch(g: Game, dt: number) {
    // Megakadáskor áll a játék: ugyanaz a lépés ne számítson többször
    if (g.time === this.seenAt || g.countdown > 0 || g.finished) return;
    this.seenAt = g.time;
    g.players.forEach(({ p }, i) => {
      const s = this.members[i]?.stats;
      if (!s || !p.alive) return;
      if (p.dance > 0) s.dance += dt;
      if (p.grounded) s.run += Math.abs(p.vx) * dt;
      if (p.sliding) s.walls += dt;
      if (p.tackled) s.slides++;
      const was = this.seen.get(p);
      if (p.weapon && was && !was.weapon && g.kind !== 'snow' && g.kind !== 'duel') s.weapons++;
      this.seen.set(p, { weapon: !!p.weapon });
    });
  }

  /** Kör vége: pontok és számlálók. */
  finish(g: Game) {
    const r = g.result(), mul = this.double ? 2 : 1;
    g.players.forEach(({ p, name }, i) => {
      const m = this.members[i], row = r.rows.find((x) => x.name === name)!, won = r.winners.includes(name);
      m.last = mul * (g.teamPlay ? (!r.winners.length ? TEAM_POINTS.draw : won ? TEAM_POINTS.win : TEAM_POINTS.lose) : POINTS[row.place - 1]);
      m.total += m.last;
      if (won) m.wins++;
      const s = m.stats;
      s.kills += p.kills; s.jumps += p.jumps; s.shots += p.shots; s.blocks += p.blocks; s.hits += p.jolts;
      s.falls += g.kills.filter((k) => k.victim === p && k.fell).length;
      if (g.usesLives) s.lives += Math.max(0, p.lives);
    });
    this.done.push({ kind: this.kind, title: r.title, color: r.color });
    this.seen.clear(); this.seenAt = -1;
    this.round++;
  }

  /** Mindenkinek egy díj, mind más: az kapja, aki abban a legjobban kiemelkedik a többiek közül. */
  awards(): Map<number, Award> {
    const out = new Map<number, Award>(), free = new Set<Stat>(STATS);
    while (out.size < this.members.length) {
      const left = this.members.filter((m) => !out.has(m.slot));
      let best: { m: Member; k: Stat; sc: number } | null = null;
      for (const k of free) for (const m of left) {
        const v = m.stats[k], others = this.members.filter((x) => x !== m).map((x) => x.stats[k]);
        if (v < (MIN[k] ?? 1)) continue;
        const mean = others.reduce((a, b) => a + b, 0) / Math.max(1, others.length);
        // Aki tényleg első benne, az előbb kap; a kiugrást is mérjük (kevés darabnál óvatosan)
        const sc = (v + 1) / (mean + 1) + (others.every((x) => x <= v) ? 100 : 0) - (k === 'falls' ? 0.5 : 0);
        if (!best || sc > best.sc) best = { m, k, sc };
      }
      if (!best) { for (const m of left) out.set(m.slot, { icon: '🧘', title: 'Nyugodt erő', text: 'semmi sem hozta ki a sodrából' }); break; }
      const [icon, title, text] = AWARDS[best.k];
      free.delete(best.k);
      out.set(best.m.slot, { icon, title, text: text(best.m.stats[best.k]) });
    }
    return out;
  }

  /** A körök sora: megvolt / most jön / később. */
  track() {
    return this.games.map((k, i) => ({ icon: gameLabel(k)[0], name: gameLabel(k)[1], state: i < this.round ? 'past' : i === this.round ? 'now' : 'next' }));
  }
}
