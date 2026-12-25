import './shim';
import { Game } from '../src/game';
import type { Entry, GameKind, Settings } from '../src/lobby';
import { COLORS, GAMES } from '../src/lobby';
import { World } from '../src/world';
import { Bot } from '../src/bot';
import { LEVELS } from './levels';

declare const process: { argv: string[] };
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const N = +(args.n ?? 40), DT = 1 / 60;
const teams: number[] = (args.teams ?? '0,1,2,3').split(',').map(Number);   // pl. 0,0,1,1 = 2v2
const levels = (args.levels ?? Object.keys(LEVELS).join(',')).split(',');

type Stat = Record<string, number>;
const add = (o: Stat, k: string, v = 1) => (o[k] = (o[k] ?? 0) + v);

for (const name of levels) {
  const world = new World(LEVELS[name], 1920, 1080);
  const short: Stat = {}, scoreLines: string[] = [];
  const dur: number[] = [], causes: Stat = {}, hold: Stat = {}, kills: Stat = {}, misc: Stat = {};
  const won: Stat = {};
  let timeouts = 0, lifeTimes: number[] = [];
  for (let m = 0; m < N; m++) {
    const game = (args.game ?? 'survive') as GameKind;
    const settings: Settings = { mode: new Set(teams).size < teams.length ? 'team' : 'ffa', game, lives: +(args.lives ?? 3), time: +(args.time ?? 5), lava: +(args.lava ?? -1), ff: args.ff !== '0', chaos: (args.chaos ? args.chaos.split(',') : []) as Settings['chaos'], goals: args.goal ? { [game]: +args.goal } : {}, diff: (args.diff ?? 'normal') as Settings['diff'] };
    // Együttműködős játékban a gépi játékosok a célért vannak (nem a ládákért futkosnak)
    const bots = teams.map((_, i) => new Bot('b' + i, 0.3 + Math.random() * 0.6, !GAMES[game].coop));
    const roster: Entry[] = bots.map((b, i) => ({ src: b, slot: i, who: -1, order: 0, lost: false, ready: true, row: 'ready' as const, team: teams[i], name: `${i + 1}. játékos`, color: COLORS[i] }));
    const g = new Game(world, settings, roster);
    bots.forEach((b) => b.attach(g));
    const born = new Map(g.players.map((s) => [s.p, 0]));
    while (!g.readyForResults && g.time < 900) {
      const before = new Set(g.crates);
      g.step(DT);
      for (const c of g.crates) if (!before.has(c)) add(misc, 'láda');
      for (const c of before) if (!g.crates.includes(c)) add(misc, c.age === Infinity ? 'felvett' : 'lejárt');
      for (const { p } of g.players) {
        if (p.alive && p.weapon) add(hold, p.weapon, DT);
        if (p.alive) add(misc, 'élő', DT);
        if (p.alive && born.get(p) === -1) born.set(p, g.time);
        if (!p.alive && born.get(p)! >= 0) {
          const life = g.time - born.get(p)!;
          lifeTimes.push(life); born.set(p, -1);
          if (life < 4) { const k = g.kills[g.kills.length - 1]; add(short, k.killer ? `${k.how}${k.fell ? ' (lees)' : ''}` : 'magától/zóna'); }
        }
      }
    }
    const playTime = g.time - 3 - 2;
    dur.push(playTime);
    if (g.timeLeft <= 0) {
      timeouts++;
      if (args.why) console.log('  időtúllépés:', g.players.map(({ p }) => `${p.lives}♥ ${p.alive ? `(${p.x.toFixed(1)},${p.y.toFixed(1)}) ${p.weapon ?? '-'}` : 'halott'}`).join(' | '));
    }
    for (const k of g.kills) {
      const c = k.killer ? `${k.how}${k.fell ? ' (lees)' : ''}` : g.lava && k.victim.y > g.lava.y ? 'láva' : k.fell ? 'magától leesett' : 'öngyilk';
      add(causes, c);
      if (k.killer && k.how) add(kills, k.how);
    }
    add(misc, 'halál', g.kills.length);
    for (const w of g.result().winners) add(won, w);
    if (g.horde) { add(misc, 'hullám', g.horde.wave); add(misc, 'felélesztés', [...g.horde.revives.values()].reduce((a, b) => a + b, 0)); }
    if (!g.usesLives) scoreLines.push([...g.scores.values()].map((v) => Math.floor(v)).join('-'));   // csapatsorrendben
  }
  dur.sort((a, b) => a - b);
  const total = misc['halál'];
  console.log(`\n== ${name}  (${N} meccs, csapatok ${teams.join(',')})`);
  console.log(`meccs hossza: medián ${dur[N >> 1].toFixed(0)}s, 10% ${dur[Math.floor(N * 0.1)].toFixed(0)}s, 90% ${dur[Math.floor(N * 0.9)].toFixed(0)}s; időtúllépés ${timeouts}/${N}`);
  lifeTimes.sort((a, b) => a - b);
  console.log(`élet hossza: medián ${lifeTimes[lifeTimes.length >> 1]?.toFixed(1)}s; 4s alatti halál ${(100 * lifeTimes.filter((t) => t < 4).length / lifeTimes.length).toFixed(0)}%`);
  console.log(`fegyveres idő aránya: ${(100 * Object.values(hold).reduce((a, b) => a + b, 0) / misc['élő']).toFixed(0)}%`);
  console.log('győzelmek:', teams.map((_, i) => `${i + 1}. ${won[`${i + 1}. játékos`] ?? 0}`).join(', '));
  if (scoreLines.length) console.log('végeredmények:', scoreLines.join('  '));
  if (misc['hullám'] !== undefined) console.log(`elért hullám átlag: ${(misc['hullám'] / N).toFixed(1)}, felélesztés/meccs: ${((misc['felélesztés'] ?? 0) / N).toFixed(1)}`);
  console.log(`ládák: ${misc['láda']}, felvett ${misc['felvett'] ?? 0}, lejárt ${misc['lejárt'] ?? 0}`);
  console.log('rövid életek oka:', Object.entries(short).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('halálok:', Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(100 * v / total).toFixed(0)}%`).join(', '));
  console.log('kiütés / fegyverben töltött perc:', Object.keys(hold).map((w) => `${w} ${((kills[w] ?? 0) / (hold[w] / 60)).toFixed(2)}`).join(', '), `| lökés összesen ${kills.push ?? 0}`);
}
