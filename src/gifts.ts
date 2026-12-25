/** Ajándékgyűjtés: szán húz át az égen és ajándékokat szór; a saját (csapat) puttonyába kell vinni vagy dobni őket. Egyszerre egy
 *  lehet valakinél, meglökve elejti, ○: eldobja (a puttonya felé magától céloz). Más puttonyába üres kézzel bele lehet bújni,
 *  és kirángatni belőle a legfelsőt. A Game hívja. */
import { Bot, clear } from './bot';
import { drawChute } from './crate';
import type { Game } from './game';
import type { Vec } from './geom';
import { joy, type Player } from './player';
import { scene } from './plays';
import { crossT } from './pointphys';
import { FloatText, Sparks } from './projectiles';
import { drawFigure, IDLE, limb, strokeStyle } from './render';
import { engine, sfx } from './sfx';
import { spot } from './spots';
import { World } from './world';
import { drawHat } from './xmas';

/** A szán: ennyi időnként jön (az utolsó 25 mp-ben sűrűbben), ekkora sebességgel, ilyen magasan. */
const PASS = 7.5, RUSH = 4.5, SLEIGH = { V: 7.5, Y: 1.75 };
/** Ennyi ideig marad a földön; esés ejtőernyővel, elejtve gravitációval; felvétel ennyiről; aki elejtette, ennyi ideig nem veheti fel. */
const STALE = 15, FALL = 3.6, GRAV = 30, TOUCH = 0.55, AGAIN = 0.7;
/** Lopás: ennyi ideig kotorászik érte (a nagyért és az aranyért tovább); utána ennyi ideig nem lehet onnan újra. */
const DIG = [0.85, 1.25], GUARD = 4.5;
/** Begyömöszöléskor ennyi időre torpan meg. */
const PLANT = 0.18;
/** Dobás: legfeljebb ilyen messziről céloz magától a puttonyra (a nagy csomaggal közelebbről). */
const RANGE = 6.5, RANGE_BIG = 3.5;
/** A puttony magassága és a szájának fél szélessége; ennyire kell mellé állni. */
const SACK_H = 0.84, MOUTH = 0.4, AT = { DX: 0.75, DY: 1 };
/** Az ugri-bugri csomag ennyi idő után kiugrik a kézből. */
const ESCAPE = 4.5;

/** small: egyszerű; big: nagy, a feje fölött viszi, lassú vele, eldobva ledönti, akit eltalál; hop: magától ugrál; gold: ritka. */
type Kind = 'small' | 'big' | 'hop' | 'gold';
const KIND: Record<Kind, { n: number; w: number; speed: number }> = {
  small: { n: 1, w: 0.42, speed: 0.92 }, big: { n: 2, w: 0.66, speed: 0.78 }, hop: { n: 2, w: 0.44, speed: 0.92 }, gold: { n: 3, w: 0.42, speed: 0.88 },
};
/** A körvonaluk színe: fajtánként egy, a játékosokétól eltérő. */
const COLOR: Record<Kind, string> = { small: '#ffe9cc', big: '#c79bff', hop: '#ff9ccb', gold: '#ffb52e' };
/** Ennyi idő alatt emeli fel a földről a kezébe (a nagyot lassabban). */
const LIFT = [0.16, 0.34];

interface Gift extends Vec {
  kind: Kind; /** Melyik formájú doboz. */ look: number;
  vx: number; vy: number; a: number; spin: number;
  /** Az égből ereszkedik. */ sky: boolean; carrier: Player | null; /** Mióta van nála, és honnan vette fel (a talppontjához képest). */ heldAt: number; grip: Vec;
  /** Mikor ért földet. */ landed: number; from: Player | null; /** Mikor ejtették el. */ lostAt: number;
  /** Eldobva repül: ki dobta, honnan. */ thrown: Vec | null;
  /** Kinek a puttonyából való. */ stolen: number | null; /** Az ugri következő ugrása. */ hopAt: number;
}
interface Sack extends Vec {
  team: number; in: Gift[]; /** Ki kotorászik benne, és hol tart (0..1). */ thief: Player | null; k: number; safe: number;
  /** Belapulás és a sebessége (rugózik). */ sq: number; sv: number;
  /** Épp belehulló ajándékok. */ drops: { o: Gift; t: number; x: number; y: number }[];
}
interface Pass { x: number; dir: number; plan: { x: number; kind: Kind }[] }

export class Gifts {
  list: Gift[] = [];
  sacks: Sack[];
  pass: Pass | null = null;
  private nextAt = 3;   // visszaszámlálás után
  private jolts = new Map<Player, number>();
  /** Mióta áll más puttonya mellett; mióta nyomja el magát kotorászás közben. */
  private still = new Map<Player, number>();
  private leave = new Map<Player, number>();
  private count = 0;

  constructor(private g: Game) {
    // A puttonyok egymástól távol, ahonnan egymáshoz el lehet jutni (gödörbe, a láva szintje alá nem), véletlen sorrendben
    const wide = (p: Vec) => p.x > 1 && p.x < g.world.W - 1 && g.world.segs.some((s) => s.walkable && Math.min(s.ax, s.bx) < p.x - 0.7 && Math.max(s.ax, s.bx) > p.x + 0.7 && Math.abs(World.yAt(s, p.x) - p.y) < 0.2);
    const teams = [...g.scores.keys()], at: Vec[] = [], dry = g.lava ? g.lava.end - 0.5 : Infinity;
    for (const _ of teams) at.push(spot(g, at, (p) => Math.min(9, ...at.map((o) => Math.hypot(o.x - p.x, o.y - p.y))) + Math.random() - (p.y > dry ? 500 : 0) - (p.y < 4 ? 6 : 0) - (wide(p) ? 0 : 8), 60));
    at.sort(() => Math.random() - 0.5);
    this.sacks = teams.map((team, i) => ({ ...at[i], team, in: [], thief: null, k: 0, safe: 0, sq: 0, sv: 0, drops: [] }));
  }

  /** Itt éled újra a csapat. */
  home(team: number): Vec | undefined { return this.sacks.find((s) => s.team === team); }
  giftOf(p: Player) { return this.list.find((o) => o.carrier === p) ?? null; }
  /** Kinek a puttonyában kotorászik épp (csapat), vagy null. */
  digs(p: Player) { return this.sacks.find((s) => s.thief === p)?.team ?? null; }
  private at(s: Vec, p: Player) { return p.alive && Math.abs(p.x - s.x) < AT.DX && p.y > s.y - AT.DY && p.y < s.y + 0.4; }
  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }
  private make(kind: Kind, x: number, y: number, more: Partial<Gift> = {}): Gift {
    return { kind, look: this.count++, x, y, vx: 0, vy: 0, a: 0, spin: 0, sky: false, carrier: null, heldAt: 0, grip: { x: 0, y: 0 }, landed: Infinity, from: null, lostAt: 0, thrown: null, stolen: null, hopAt: 0, ...more };
  }

  update(dt: number) {
    const g = this.g, w = g.world;
    this.ride(dt);
    for (const { p } of g.players) {
      const o = this.giftOf(p);
      // Meglökve, elgáncsolva, eltalálva vagy kiesve elejti; az ugri egy idő után kiugrik a kezéből
      if (o && (!p.alive || p.down > 0 || p.jolts !== this.jolts.get(p))) this.drop(p, o);
      else if (o?.kind === 'hop' && g.time - o.heldAt > ESCAPE) { this.drop(p, o); o.vy = -10; o.vx = -p.facing * 3.5; sfx.wriggle(this.pan(p.x)); scene(g, 'Megszökött az ajándéka', 3.6, p.x, p.y - 0.5, p, { hold: 0.8, funny: true }); }
      const has = this.giftOf(p), k = p.mods.scale, run = Math.min(1, Math.abs(p.vx) / 5) * (p.grounded ? 1 : 0);
      p.speed = has ? KIND[has.kind].speed : 1;
      // A nagyot és az aranyat a feje fölé emeli, a többit magához öleli; futás közben a lépés ütemére ring
      const bob = 0.035 * run * Math.abs(Math.sin(p.phase));
      if (!has) { p.carry = null; continue; }
      const big = has.kind === 'big', to = big || has.kind === 'gold' ? { x: p.facing * 0.03 * k, y: (-1.3 - p.mods.head + bob) * k } : { x: p.facing * 0.27 * k, y: (-0.6 + bob) * k };
      // Felvétel: lehajol érte, onnan emeli fel; a nagy alatt végig rogyaszt
      const u = Math.min(1, (g.time - has.heldAt) / LIFT[big ? 1 : 0]), e = u * u * (3 - 2 * u), low = Math.max(0, 0.8 + has.grip.y);
      p.carry = { x: has.grip.x + (to.x - has.grip.x) * e, y: has.grip.y + (to.y - has.grip.y) * e, two: true, dip: Math.max(big ? 0.35 : 0, 1.6 * low * (1 - u)) };
    }
    this.list = this.list.filter((o) => this.move(o, w, dt));
    for (const o of [...this.list]) {
      if (o.carrier) continue;
      const s = g.players.find(({ p }) => p.alive && !this.giftOf(p) && p.down <= 0 && p.dig === null && Math.abs(p.x - o.x) < TOUCH && o.y > p.y - p.height - 0.35 && o.y < p.y + 0.4 && (o.from !== p || g.time - o.lostAt > AGAIN)
        && !(o.thrown && o.from && g.isEnemy(o.from, p) && Math.hypot(o.vx, o.vy) > 5));
      const f = o.from;
      if (s && f && g.isEnemy(f, s.p)) {
        // Jelenet: elkapta más dobását, vagy kiütötte a kezéből, és el is vitte
        if (o.thrown) scene(g, 'Elhalászta a dobást', 4.1, s.p.x, s.p.y - 0.7, s.p, { victim: f, hold: 0.4 });
        else if (f.lastHitBy === s.p && g.time - o.lostAt < 2.5 && g.time - f.lastHitAt < 3) scene(g, 'Kiverte a kezéből', 3.5 + 0.2 * KIND[o.kind].n, s.p.x, s.p.y - 0.7, s.p, { victim: f, hold: 0.4 });
      }
      if (s) { this.take(o, s.p); s.src.rumble?.(0.3, 0.5, 100); s.src.sound?.('pickup'); }
    }
    for (const s of this.sacks) this.sack(s, dt);
    // A robot a puttonya közelében inkább beledobja
    for (const { p, src } of g.players) {
      const o = src instanceof Bot ? this.giftOf(p) : null, s = o && this.sacks.find((q) => q.team === p.team)!;
      if (o && s && g.time - o.heldAt > 0.5 && Math.abs(s.x - p.x) < (o.kind === 'big' ? 2.6 : 5) && Math.abs(s.x - p.x) > 1.2 && Math.abs(s.y - p.y) < 3 && Math.random() < dt * 1.6 && clear(g.world, p.x, p.y - 1.2, s.x, s.y - 1.3)) {
        p.facing = Math.sign(s.x - p.x); this.throw(p);
      }
    }
  }

  /** A szán: végighúz az égen, és a kiszemelt helyek fölött kiejt egy-egy csomagot. */
  private ride(dt: number) {
    const g = this.g, W = g.world.W, free = this.list.filter((o) => !o.carrier).length, n = g.players.length;
    if (!this.pass && g.time >= this.nextAt) {
      const rush = g.timeLeft < 25;
      this.nextAt = g.time + (rush ? RUSH : PASS);
      const dir = Math.random() < 0.5 ? 1 : -1, plan: Pass['plan'] = [], many = Math.min(n + 1, n + 3 - free);
      for (let i = 0; i < many; i++) {
        const q = spot(g, this.sacks, (p) => Math.min(4, ...this.sacks.map((s) => Math.hypot(s.x - p.x, s.y - p.y))) + 1.5 * Math.min(3, ...this.list.map((o) => Math.abs(o.x - p.x)), ...plan.map((o) => Math.abs(o.x - p.x))) + Math.random() * 3 - (p.y < 3.4 ? 5 : 0), 16);
        const r = Math.random();
        plan.push({ x: q.x, kind: r < (rush ? 0.2 : 0.09) ? 'gold' : r < 0.3 ? 'big' : r < 0.45 ? 'hop' : 'small' });
      }
      if (plan.length) this.pass = { x: dir > 0 ? -1 : W + 1, dir, plan };
    }
    const s = this.pass;
    if (!s) return;
    if (!g.engines.has(this)) g.engines.set(this, engine('sleigh'));
    s.x += s.dir * SLEIGH.V * dt;
    const out = (s.x - W / 2) * s.dir - W / 2, edge = 1 - Math.min(1, Math.max(0, Math.abs(s.x - W / 2) - W / 2) / 3);
    g.engines.get(this)?.update(this.pan(s.x), 0.4 + 0.6 * edge, s.dir * SLEIGH.V);
    s.plan = s.plan.filter((q) => {
      if ((s.x - q.x) * s.dir < 0) return true;
      this.list.push(this.make(q.kind, q.x, SLEIGH.Y + 0.1, { vy: FALL, sky: true }));
      sfx.throw(this.pan(q.x));
      if (q.kind === 'gold') sfx.star(this.pan(q.x), true);
      return false;
    });
    if (out > 4.5) { this.pass = null; g.engines.get(this)?.stop(); g.engines.delete(this); }
  }

  private take(o: Gift, p: Player) {
    const x = Math.max(-0.4, Math.min(0.4, o.x - p.x)), y = Math.max(-1.3, Math.min(-0.15, o.y - p.y - 0.15));
    if (Math.abs(x) > 0.12 && p.grounded) p.facing = Math.sign(x);
    Object.assign(o, { carrier: p, sky: false, thrown: null, heldAt: this.g.time, grip: { x, y }, a: 0, spin: 0 });
    this.jolts.set(p, p.jolts);
    p.carry = { x, y, two: true };
    sfx.grab(this.pan(p.x));
  }

  private loose(o: Gift, p: Player, vx: number, vy: number) {
    Object.assign(o, { carrier: null, from: p, lostAt: this.g.time, landed: Infinity, vx, vy, spin: vx * 1.5 + (Math.random() - 0.5) * 4 });
    p.carry = null; p.speed = 1;
  }
  private drop(p: Player, o: Gift) {
    this.loose(o, p, p.vx * 0.25 + (Math.random() - 0.5) * 3, -7);
    o.x = p.x; o.y = p.y - 0.6;
  }

  /** ○ ajándékkal a kézben: eldobja. Ha a puttonya arra van és elég közel, abba céloz, különben előre (vagy amerre a jobb kar mutat). */
  throw(p: Player) {
    const o = this.giftOf(p), g = this.g;
    if (!o) return;
    const s = this.home(p.team)!, big = o.kind === 'big', y = p.y - p.height - 0.2, x = p.x + p.facing * 0.1, dx = s.x - x, d = Math.abs(dx);
    let v: [number, number];
    if (p.aiming) { const m = Math.hypot(p.aimX, p.aimY) || 1, V = big ? 8 : 13; v = [(p.aimX / m) * V, (p.aimY / m) * V]; }
    else if (d < (big ? RANGE_BIG : RANGE) && (dx * p.facing > 0 || d < 0.8)) {
      const T = 0.5 + 0.06 * d, off = (Math.random() - 0.5) * 0.16 * d;   // messziről pontatlanabb
      v = [(dx + off) / T, (s.y - SACK_H - y) / T - (GRAV * T) / 2];
    } else {
      // Nincs arra a puttonya: ha ellenfél áll előtte, őt dobja meg
      const q = g.players.map((o) => o.p).filter((q) => q.alive && g.isEnemy(p, q) && (q.x - p.x) * p.facing > 0.4 && Math.abs(q.x - p.x) < (big ? 3 : 5.5) && Math.abs(q.y - p.y) < 1.8).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
      const T = q ? 0.1 + 0.07 * Math.abs(q.x - x) : 0;
      v = q ? [(q.x - x) / T, (q.y - 0.55 - y) / T - (GRAV * T) / 2] : big ? [p.facing * 6, -4] : [p.facing * 10, -5];
    }
    this.loose(o, p, ...v);
    Object.assign(o, { x: clear(g.world, p.x, p.y - 0.6, x, y) ? x : p.x, y: clear(g.world, p.x, p.y - 0.6, x, y) ? y : p.y - 0.6, thrown: { x: p.x, y: p.y }, spin: p.facing * 7 });
    p.act(Math.random() < 0.25 && !big ? 'back' : 'shoot');
    sfx.throw(this.pan(p.x));
  }

  /** Esés, repülés, földet érés; false, ha eltűnt (kiesett, lávába esett, vagy senkinek sem kellett). */
  private move(o: Gift, w: World, dt: number) {
    const g = this.g;
    if (o.carrier) { o.x = o.carrier.x; o.y = o.carrier.y - 0.4; return true; }
    if (g.lava && o.y > g.lava.y) { sfx.sizzle(this.pan(o.x)); return false; }
    if (o.landed < Infinity) {
      if (g.time - o.landed > STALE) return false;
      if (o.kind === 'hop' && g.time > o.hopAt) this.hop(o);
      return true;
    }
    if (!o.sky) { o.vy = Math.min(15, o.vy + GRAV * dt); o.a += o.spin * dt; }
    let x1 = o.x + o.vx * dt;
    const y1 = o.y + o.vy * dt, h = KIND[o.kind].w * 0.4;
    // Falnak csapódva visszapattan (a közepe a mérvadó)
    if (o.vx) for (const s of w.segs) if (s.kind === 'solid' && !s.walkable && Math.abs(s.nx) > 0.5 && crossT(o.x, o.y - h, x1 + Math.sign(o.vx) * h, y1 - h, s.ax, s.ay, s.bx, s.by) !== null) { o.vx *= -0.4; o.spin *= -0.6; x1 = o.x; break; }
    if (x1 < 0.3 || x1 > w.W - 0.3) { o.vx *= -0.5; x1 = o.x; }
    // Eldobva eltalál valakit: meglöki, a nagy csomag le is dönti
    if (o.thrown && Math.hypot(o.vx, o.vy) > 5) for (const { p, src } of g.players) {
      if (p === o.from || !p.alive || !o.from || !g.isEnemy(o.from, p) || p.invuln > 0 || p.shield > 0 || Math.abs(p.x - x1) > 0.3 + h || y1 - h < p.y - p.height || y1 - h > p.y) continue;
      const dir = Math.sign(o.vx) || 1;
      if (o.kind !== 'big' || !p.trip(dir)) p.knockback(dir * 5.5, -3.5, 0.2, 0.75);
      p.lastHitBy = o.from; p.lastHitAt = g.time; p.lastHitHow = 'toss';
      scene(g, o.kind === 'big' ? 'Letarolta a csomaggal' : 'Telibe találta', o.kind === 'big' ? 4.7 : 3.9, x1, y1 - h, o.from, { victim: p, via: o, hold: 0.7, funny: o.kind === 'big' });
      Object.assign(o, { thrown: null, vx: -o.vx * 0.25, vy: -5 });
      g.effects.push(new Sparks(x1, y1 - h, COLOR[o.kind], 14, 6, 0.35));
      sfx.hit(this.pan(x1)); sfx.giftLand(this.pan(x1), true); src.rumble?.(0.6, 0.4, 160);
      return true;
    }
    // Beleesik egy puttonyba
    if (!o.sky && o.vy > 0) for (const s of this.sacks) {
      if (Math.abs(x1 - s.x) > MOUTH + 0.18 || o.y > s.y - 0.45 || y1 < s.y - SACK_H - 0.12) continue;
      o.x = x1; o.y = y1;
      this.store(s, o, o.from, true);
      return false;
    }
    o.x = x1;
    if (o.vy > 0) for (const s of w.segs) {
      if (!s.walkable || o.x < Math.min(s.ax, s.bx) || o.x > Math.max(s.ax, s.bx)) continue;
      const y = World.yAt(s, o.x);
      if (o.y > y + 0.01 || y1 < y) continue;
      o.y = y;
      if (!o.sky && o.vy > 6) { o.vy *= -0.3; o.vx *= 0.5; o.spin *= 0.5; o.thrown = null; sfx.giftLand(this.pan(o.x), o.kind === 'big'); return true; }
      Object.assign(o, { vx: 0, sky: false, landed: Math.min(o.landed, g.time), a: 0, spin: 0, thrown: null, hopAt: g.time + 0.6 + Math.random() });
      sfx.giftLand(this.pan(o.x), o.kind === 'big');
      return true;
    }
    o.y = y1;
    return o.y < w.H + 1;
  }

  /** Az ugri csomag odébb szökken, lehetőleg el a legközelebbi játékostól (a platformról nem ugrik le). */
  private hop(o: Gift) {
    const g = this.g, near = g.players.map((s) => s.p).filter((p) => p.alive).sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0];
    const scared = near && Math.hypot(near.x - o.x, near.y - o.y) < 2.5, dir = scared ? Math.sign(o.x - near.x) || 1 : Math.random() < 0.5 ? 1 : -1;
    const ok = (d: number) => g.world.segs.some((s) => { const x = o.x + d; return s.walkable && x > Math.min(s.ax, s.bx) + 0.2 && x < Math.max(s.ax, s.bx) - 0.2 && Math.abs(World.yAt(s, x) - o.y) < 0.4; });
    const v = scared ? 2.6 : 1.8, d = ok(dir * v * 0.5) ? dir : ok(-dir * v * 0.5) ? -dir : 0;
    o.vx = d * v; o.vy = -7.5; o.spin = 0; o.hopAt = Infinity;
    // A földön töltött idő tovább számít, hogy ne maradjon örökké
    const since = o.landed; o.landed = Infinity; o.lostAt = Math.min(o.lostAt, since);
    if (scared) sfx.wriggle(this.pan(o.x));
  }

  /** Bekerül a puttonyba: pont, a puttony megrogy. */
  private store(s: Sack, o: Gift, by: Player | null, air: boolean) {
    const g = this.g, n = KIND[o.kind].n;
    s.in.push(o);
    s.drops.push({ o, t: 0, x: o.x - s.x, y: o.y - s.y });
    s.sv += air ? 5 + n : 3 + n;
    g.addScore(s.team, n);
    g.lastScore = { t: g.time, x: s.x, y: s.y - 0.5 };
    const far = o.thrown ? Math.hypot(o.thrown.x - s.x, o.thrown.y - s.y) : 0;
    const [label, score] = o.stolen === s.team ? ['Visszaszerezte az ajándékát', 3.9] : o.stolen !== null ? ['Sikeres rablás', 3.9 + 0.2 * n] : far > 4 ? ['Távoli dobás a puttonyba', 3.8 + (far - 4) * 0.3]
      : o.kind === 'gold' ? ['Arany ajándék', 3.7] : air && !o.thrown ? ['Zsákolás a puttonyba', 3.2] : ['Ajándék a puttonyban', 0.4];
    scene(g, label as string, score as number, s.x, s.y - 0.7, by, { via: far > 4 ? o : undefined, hold: 0.6 });
    g.effects.push(new FloatText(`+${n}`, s.x, s.y - 1.75, g.teamColor(s.team)), new Sparks(s.x, s.y - SACK_H, COLOR[o.kind], 6 + 4 * n, 5, 0.45, 14, 0, -0.6));
    sfx.sack(this.pan(s.x), n, air);
    for (const { p, src } of g.players) if (p.team === s.team) { src.rumble?.(0.4 + 0.15 * n, 0.6, 180); src.sound?.('point'); }
  }

  /** Egy puttony: rugózik; a gazdája begyömöszöli, amit hozott; más, ha nincs nála semmi, belebújik, és kiránt belőle egyet. */
  private sack(s: Sack, dt: number) {
    const g = this.g;
    s.sv += (-190 * s.sq - 13 * s.sv) * dt; s.sq = Math.max(-0.25, Math.min(0.4, s.sq + s.sv * dt));
    for (const d of s.drops) d.t += dt;
    s.drops = s.drops.filter((d) => d.t < 0.3);
    for (const { p } of g.players) {
      // Gyömöszölés: egy pillanatra megtorpan a puttony mellett; ha továbbfut vagy elugrik, abbahagyja
      if (p.doing === 'stuff' && p.team === s.team) {
        if (p.grounded && p.doingT < PLANT) { p.vx = 0; p.x += (s.x - p.facing * (MOUTH + 0.15) - p.x) * Math.min(1, dt * 14); }
        else if (!p.grounded || Math.abs(p.vx) > 2.5) p.stopAct();
      }
      const o = this.giftOf(p);
      if (!o || p.team !== s.team || !this.at(s, p)) continue;
      const air = !p.grounded && p.y < s.y - 0.35;
      this.list.splice(this.list.indexOf(o), 1);
      o.carrier = null; o.thrown = null; o.x = p.x + (p.carry?.x ?? 0); o.y = p.y + (p.carry?.y ?? 0) + 0.15;
      p.carry = null; p.speed = 1; p.facing = Math.sign(s.x - p.x) || p.facing;
      // Felülről belevágja, a földön begyömöszöli
      p.act(air ? joy(p) : 'stuff');
      this.store(s, o, p, air);
    }
    // Kotorászás: aki megáll más puttonya mellett üres kézzel, belebújik
    const t = s.thief;
    if (t) {
      const push = Math.abs(t.vx) > 0.4 && !(g.slotOf(t).src instanceof Bot) ? (this.leave.get(t) ?? 0) + dt : 0;
      this.leave.set(t, push);
      const top = s.in.at(-1);
      if (!top || !t.alive || t.jumped || !t.grounded || t.down > 0 || t.tackle > 0 || t.pushing || t.jolts !== this.jolts.get(t) || push > 0.15) {
        const h = t.lastHitBy;
        if (t.jolts !== this.jolts.get(t) && h && h !== t) scene(g, h.team === s.team ? 'Rajtakapta a tolvajt' : 'Kilökte a puttonyból', h.team === s.team ? 4.6 : 4, s.x, s.y - 0.7, h, { victim: t, hold: 0.7, funny: true });
        s.thief = t.dig = null; return;
      }
      const f = Math.sign(s.x - t.x) || 1;
      t.vx = 0; t.facing = f; t.x += (s.x - f * (MOUTH + 0.02) - t.x) * Math.min(1, dt * 14);
      const was = t.dig!; t.dig = was + dt;
      s.sq += Math.sin(t.dig * 26) * dt * 1.2;   // dülöngél, ahogy túrja
      if (Math.floor(t.dig / 0.24) > Math.floor(was / 0.24)) { sfx.rummage(this.pan(s.x)); g.effects.push(new Sparks(s.x, s.y - SACK_H, COLOR.small, 4, 4, 0.5, 14, 0, -0.8)); }
      if ((s.k += dt / DIG[KIND[top.kind].n > 1 ? 1 : 0]) < 1) return;
      // Megvan: hanyatt-homlok kirántja
      s.in.pop();
      const n = KIND[top.kind].n;
      Object.assign(top, { x: s.x, y: s.y - SACK_H, stolen: top.stolen ?? s.team, landed: Infinity, from: null });
      top.stolen = s.team;
      const lead = (g.scores.get(s.team) ?? 0) === Math.max(...g.scores.values());
      scene(g, lead ? 'Kirabolta a vezetőt' : 'Kirabolta a puttonyt', 3.6 + 0.2 * n + (lead ? 0.5 : 0), s.x, s.y - 0.8, t, { from: { t: g.time - was, x: s.x, y: s.y - 0.7 }, hold: 0.6 });
      this.list.push(top);
      this.take(top, t);
      t.dig = null; t.vx = -f * 4.5; t.vy = -6.5; t.grounded = false; t.act('yank');
      g.addScore(s.team, -n);
      s.safe = g.time + GUARD; s.thief = null; s.k = 0; s.sv -= 7;
      g.effects.push(new FloatText(`−${n}`, s.x, s.y - 1.75, g.teamColor(s.team)), new Sparks(s.x, s.y - SACK_H, COLOR[top.kind], 10, 6, 0.5, 14, 0, -0.8));
      sfx.yank(this.pan(s.x));
      for (const { p, src } of g.players) if (p.team === s.team) src.rumble?.(0.6, 0.3, 200);
      return;
    }
    s.k = 0;
    for (const { p } of g.players) {
      const near = p.team !== s.team && s.in.length > 0 && g.time > s.safe && p.grounded && p.down <= 0 && p.tackle <= 0 && p.invuln <= 0 && p.dig === null && Math.abs(p.vx) < 1.2 && !this.giftOf(p) && this.at(s, p);
      const k = near ? (this.still.get(p) ?? 0) + dt : this.at(s, p) ? 0 : this.still.get(p) ?? 0;
      this.still.set(p, k);
      if (!near || k < 0.12) continue;
      s.thief = p; p.dig = 0; p.dance = 0; p.stopAct(); this.jolts.set(p, p.jolts); this.leave.set(p, 0); this.still.set(p, 0);
      sfx.rummage(this.pan(s.x));
      for (const q of g.players) if (q.p.team === s.team) q.src.rumble?.(0.25, 0.5, 250);
      break;
    }
  }

  /** A gépi játékos célja: haza az ajándékkal; elzavarni, aki a puttonyában turkál; a legkedvezőbb ajándék, vivő vagy teli puttony. */
  goalFor(p: Player): Vec | null {
    const g = this.g, d = (o: Vec) => Math.hypot(o.x - p.x, (o.y - p.y) * 1.4), mine = this.sacks.find((s) => s.team === p.team)!;
    if (this.giftOf(p)) return mine;
    if (p.dig !== null) return p;
    if (mine.thief && d(mine) < 6) return mine.thief;
    const free = g.players.map((s) => s.p).filter((q) => q !== p && q.alive && !this.giftOf(q));
    let best: Vec | null = null, bs = Infinity;
    const see = (o: Vec, cost: number) => { if (cost < bs) { bs = cost; best = o; } };
    for (const o of this.list) {
      const n = KIND[o.kind].n;
      if (o.carrier) { if (o.carrier.team !== p.team) see(o.carrier, d(o.carrier) + 3 - n); continue; }
      const floor = o.sky ? { x: o.x, y: this.floor(o) } : o;
      see(floor, d(floor) + 1.4 - 1.4 * n + (free.some((q) => Math.hypot(q.x - o.x, (q.y - floor.y) * 1.4) < d(floor) - 0.5) ? 4 : 0));
    }
    const most = Math.max(...g.scores.values());
    for (const s of this.sacks) if (s.team !== p.team && g.time > s.safe && !s.thief && s.in.length) see(s, d(s) + 6.5 - KIND[s.in.at(-1)!.kind].n * 0.7 - ((g.scores.get(s.team) ?? 0) === most ? 1 : 0));
    return best;
  }
  /** Hová esik le az égből jövő ajándék. */
  private floor(o: Gift) { return Math.min(...this.g.world.segs.filter((s) => s.walkable && o.x >= Math.min(s.ax, s.bx) && o.x <= Math.max(s.ax, s.bx)).map((s) => World.yAt(s, o.x)).filter((y) => y > o.y - 0.1), this.g.world.H); }

  /** A szán, a puttonyok és a szabad ajándékok (a játékosok mögött). */
  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    if (this.pass) drawSleigh(ctx, this.pass, s, time);
    for (const o of this.sacks) { this.sackBack(ctx, o, s, time); this.sackFront(ctx, o, s); }
    for (const o of this.list) {
      if (o.carrier || (o.landed < Infinity && time - o.landed > STALE - 3 && Math.floor(time * 8) % 2)) continue;
      const x = o.x * s, y = o.y * s, sw = o.sky ? Math.sin(time * 3 + o.x * 2) * 0.14 : 0, w = KIND[o.kind].w;
      ctx.save();
      if (o.sky) {
        // Ugyanaz az ernyő, mint a ládáé: alatta himbálózik a csomag
        ctx.translate(x, y - (w + 0.75) * s); ctx.rotate(sw * 0.6); ctx.translate(0, (w + 0.75) * s);
        drawChute(ctx, -(w + 0.75) * s, (0.36 + w * 0.3) * s, -w * 0.8 * s, w * s, s, COLOR[o.kind]);
        drawGift(ctx, o, 0, 0, sw, s, time);
        ctx.restore();
        continue;
      }
      if (o.kind === 'gold') glow(ctx, x, y - 0.2 * s, s, time);
      drawGift(ctx, o, x, y, 0, s, time);
      ctx.restore();
    }
  }

  /** Az ajándék a vivője kezében, és a kotorászó fölött a puttony eleje (a játékosok előtt). */
  drawHeld(ctx: CanvasRenderingContext2D, s: number) {
    const time = this.g.time;
    for (const o of this.list) {
      const p = o.carrier;
      if (!p?.carry || p.dance > 0) continue;
      const high = p.carry.y < -1.05 * p.mods.scale, w = KIND[o.kind].w * (high ? 0.95 : 0.86), run = Math.min(1, Math.abs(p.vx) / 5);
      const wild = o.kind === 'hop' ? Math.min(1, (time - o.heldAt) / ESCAPE) : 0, sh = wild * 0.05 * Math.sin(time * 40);
      const x = (p.x + p.carry.x + sh) * s, y = (p.y + p.carry.y + (high ? 0.12 : w * 0.42)) * s, a = -Math.max(-0.2, Math.min(0.2, p.vx * 0.02)) + 0.06 * run * Math.sin(p.phase) + wild * 0.2 * Math.sin(time * 31);
      if (o.kind === 'gold') glow(ctx, x, y - 0.2 * s, s, time);
      drawGift(ctx, o, x, y, a, s, time, w);
    }
    for (const o of this.sacks) if (o.thief || time < o.safe - GUARD + 0.12) this.sackFront(ctx, o, s);
  }

  private shape(o: Sack) {
    const fill = Math.min(1, (this.g.scores.get(o.team) ?? 0) / this.g.goal);
    return { m: MOUTH * (1 + 0.1 * fill) * (1 + o.sq * 0.6), b: (0.42 + 0.2 * fill) * (1 + o.sq), h: SACK_H * (1 - o.sq * 0.8), wob: o.thief ? 0.05 * Math.sin((o.thief.dig ?? 0) * 21) : 0 };
  }
  /** A puttony belseje, a kilátszó ajándékok és ami épp belehullik. */
  private sackBack(ctx: CanvasRenderingContext2D, o: Sack, s: number, time: number) {
    const { m, h, wob } = this.shape(o), x = (o.x + wob) * s, y = (o.y - h) * s, c = this.g.teamColor(o.team);
    ctx.save();
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    ctx.fillStyle = '#120c0a'; ctx.beginPath(); ctx.ellipse(x, y, m * s, 0.13 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c; ctx.globalAlpha = 0.25; ctx.fill(); ctx.globalAlpha = 1;
    // A tetején kikandikáló csomagok (az utolsó négy; ami épp hullik, még nem)
    const seen = o.in.filter((q) => !o.drops.some((d) => d.o === q)).slice(-4), jig = o.thief ? 0.05 : 0;
    seen.forEach((q, i) => {
      const n = seen.length - 1 - i, px = [0.02, -0.2, 0.21, -0.03][n], py = [0.1, 0.19, 0.17, 0.02][n] + jig * Math.sin(time * 30 + i * 2);
      drawGift(ctx, q, x + px * s, y + (py - 0.02) * s, [0.12, -0.35, 0.38, -0.1][n] + jig * 2 * Math.sin(time * 24 + i), s, time, 0.34);
    });
    for (const d of o.drops) {
      const k = Math.min(1, d.t / 0.26);
      drawGift(ctx, d.o, x + d.x * (1 - k) * s, (o.y + d.y * (1 - k)) * s - h * k * s + (0.35 * k * k - 0.5 * Math.sin(Math.PI * k)) * s, k * 1.2, s, time, KIND[d.o.kind].w * (1 - 0.25 * k));
    }
    rim(ctx, x, y, m * s, s, true);
    ctx.restore();
  }
  /** A puttony eleje: redőzött zsák, fehér perem, szám. */
  private sackFront(ctx: CanvasRenderingContext2D, o: Sack, s: number) {
    const { m, b, h, wob } = this.shape(o), x = o.x * s, y = o.y * s, t = (o.x + wob) * s, top = y - h * s, c = this.g.teamColor(o.team), M = m * s, B = b * s;
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    const body = () => {
      ctx.beginPath(); ctx.moveTo(t - M, top);
      ctx.bezierCurveTo(t - M * 0.95, top + 0.2 * h * s, x - B * 1.38, y - 0.42 * h * s, x - B * 1.05, y - 0.05 * s);
      ctx.quadraticCurveTo(x - B, y, x - B * 0.8, y); ctx.lineTo(x + B * 0.8, y);
      ctx.quadraticCurveTo(x + B, y, x + B * 1.05, y - 0.05 * s);
      ctx.bezierCurveTo(x + B * 1.38, y - 0.42 * h * s, t + M * 0.95, top + 0.2 * h * s, t + M, top);
      ctx.ellipse(t, top, M, 0.13 * s, 0, 0, Math.PI); ctx.closePath();
    };
    body(); ctx.fillStyle = '#000'; ctx.fill();
    ctx.globalAlpha = 0.22; ctx.fillStyle = c; ctx.fill();
    strokeStyle(ctx, c, s, 1); ctx.lineWidth = Math.max(2, 0.055 * s); ctx.stroke();
    // Redők a peremtől lefelé
    ctx.shadowBlur = 0; ctx.globalAlpha = 0.5; ctx.lineWidth = Math.max(1, 0.025 * s);
    ctx.beginPath(); for (const k of [-0.62, 0.62]) { ctx.moveTo(t + k * M, top + 0.17 * s); ctx.quadraticCurveTo(x + k * B * 1.15, y - 0.45 * h * s, x + k * B * 1.05, y - 0.14 * s); } ctx.stroke();
    rim(ctx, t, top, M, s, false);
    const n = this.g.scores.get(o.team) ?? 0;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `bold ${Math.round(0.4 * s)}px system-ui, sans-serif`;
    ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillText(String(n), x, y - 0.27 * s);
    if (o.thief) {
      // Lopás: a tolvaj színében körbefutó ív
      strokeStyle(ctx, o.thief.color, s * 1.3, 1);
      ctx.beginPath(); ctx.arc(x, y - 0.27 * s, 0.33 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, o.k)); ctx.stroke();
    }
    ctx.restore();
  }
}

/** A puttony fehér pereme (mint a mikulássapkáé): a szája hátsó vagy első íve. */
function rim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, s: number, back: boolean) {
  ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.lineCap = 'round';
  ctx.strokeStyle = back ? '#aab2c0' : '#ffffff'; ctx.lineWidth = (back ? 0.07 : 0.12) * s;
  ctx.beginPath(); ctx.ellipse(x, y, r, 0.13 * s, 0, 0, Math.PI, back); ctx.stroke();
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, time: number) {
  const R = (0.62 + 0.06 * Math.sin(time * 5)) * s, g = ctx.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, 'rgba(255,190,60,.45)'); g.addColorStop(1, 'rgba(255,190,60,0)');
  ctx.save(); ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2);
  ctx.restore();
}

/** Ajándékdoboz: világító körvonal, sötét belső, szalag, masni; (x, y) az alja közepe, a a dőlése (a közepe körül). */
function drawGift(ctx: CanvasRenderingContext2D, o: Pick<Gift, 'kind' | 'look' | 'a' | 'landed' | 'carrier' | 'sky'>, x: number, y: number, a: number, s: number, time: number, w0 = KIND[o.kind].w) {
  const c = COLOR[o.kind], w = w0 * s, h = w * (o.kind === 'big' ? 0.8 : [0.8, 0.66, 0.95][o.look % 3]), lid = h * 0.28, L = w * 0.44;
  // Az ugri: a levegőben nyúlik, a földön néha megrázkódik, és felbillen a fedele
  const live = o.kind === 'hop', up = live && !o.carrier && o.landed === Infinity && !o.sky, peek = live ? Math.max(0, Math.sin(time * 3 + o.look * 2)) ** 3 * (up ? 1.6 : 1) : 0;
  ctx.save();
  ctx.translate(x, y - h / 2); ctx.rotate(a + o.a); if (up) ctx.scale(0.92, 1.1); ctx.translate(0, h / 2);
  if (live && !o.carrier && !up) ctx.translate(Math.sin(time * 45) * 0.02 * s * Math.max(0, Math.sin(time * 5 + o.look)), 0);
  const part = (px: number, py: number, pw: number, ph: number) => {
    ctx.beginPath(); ctx.rect(px, py, pw, ph);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fill(); ctx.globalAlpha = 0.25; ctx.fillStyle = c; ctx.fill();
    ctx.globalAlpha = 0.85; ctx.fillRect(-w * 0.075, py, w * 0.15, ph);   // szalag
    strokeStyle(ctx, c, s, 1); ctx.lineWidth = Math.max(1.5, 0.035 * s); ctx.stroke();
  };
  part(-L, lid - h, L * 2, h - lid);
  if (peek > 0.05) {
    // Az ugriból nyúlfülek kandikálnak ki
    strokeStyle(ctx, '#ffffff', s, 1); ctx.lineWidth = Math.max(1.5, 0.045 * s);
    ctx.beginPath(); for (const q of [-1, 1]) { ctx.moveTo(q * w * 0.1, lid - h); ctx.quadraticCurveTo(q * w * 0.12, -h - peek * w * 0.4, q * w * 0.2, -h - peek * w * 0.62); } ctx.stroke();
  }
  // Fedél, kicsit túllóg; rajta két hurkos masni
  ctx.translate(-w / 2, lid - h); ctx.rotate(-0.28 * peek); ctx.translate(w / 2, h - lid - peek * w * 0.12);
  part(-w / 2, -h, w, lid);
  const q = Math.min(w * 0.34, 0.17 * s);
  ctx.beginPath(); for (const e of [-1, 1]) { ctx.moveTo(0, -h); ctx.bezierCurveTo(e * q * 0.3, -h - q * 1.1, e * q * 1.3, -h - q * 0.95, e * q, -h - q * 0.25); ctx.quadraticCurveTo(e * q * 0.6, -h, 0, -h); } ctx.stroke();
  ctx.restore();
}

/** A szán, vonalakból, mint a figurák: két vágtató rénszarvas, gyeplő, csomagok, sofőr. (x: a szán közepe.) */
function drawSleigh(ctx: CanvasRenderingContext2D, ps: Pass, s: number, time: number) {
  const f = ps.dir, y0 = SLEIGH.Y + 0.06 * Math.sin(time * 3);
  ctx.save();
  ctx.translate(ps.x * s, y0 * s); ctx.scale(f * s, s);   // innentől karaktermagasság az egység, jobbra néz
  const pen = (c: string, w: number, alpha = 1) => { strokeStyle(ctx, c, s, alpha); ctx.lineWidth = w; };
  const deer = (at: number, ph: number, nose: boolean) => {
    const u = time * 10 + ph, y = -0.12 + 0.05 * Math.sin(u + 1), tip = 0.06 * Math.sin(u);   // vágta közben előre-hátra billeg
    const front = { x: at + 0.24, y: y - tip }, rear = { x: at - 0.24, y: y + tip }, head = { x: at + 0.47, y: y - tip - 0.3 };
    for (const far of [true, false]) {
      pen('#f0d9b5', 0.06, far ? 0.5 : 1);
      ctx.beginPath();
      for (const [hip, o, bend] of [[front, 0, 1], [rear, 2.6, -1]] as const) {
        const a = u + o + (far ? 0.7 : 0), [knee, foot] = limb(hip, { x: hip.x + 0.24 * Math.cos(a), y: hip.y + 0.36 - 0.14 * Math.max(0, Math.sin(a)) }, 0.2, 0.2, bend, 0);
        ctx.moveTo(hip.x, hip.y); ctx.lineTo(knee.x, knee.y); ctx.lineTo(foot.x, foot.y);
      }
      if (!far) {
        ctx.moveTo(rear.x - 0.08, rear.y - 0.09); ctx.lineTo(rear.x, rear.y); ctx.lineTo(front.x, front.y); ctx.lineTo(head.x - 0.05, head.y + 0.07);
        ctx.moveTo(head.x + 0.12, head.y); ctx.ellipse(head.x, head.y, 0.12, 0.08, 0.25, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.lineWidth = 0.035; const ax = head.x - (far ? 0.02 : 0.07), ay = head.y - 0.07;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(ax - 0.16, ay - 0.1, ax - 0.08, ay - 0.28); ctx.moveTo(ax - 0.1, ay - 0.12); ctx.lineTo(ax - 0.22, ay - 0.2); ctx.stroke();
    }
    if (nose) { ctx.fillStyle = ctx.shadowColor = '#ff4a4a'; ctx.shadowBlur = 0.3 * s; ctx.beginPath(); ctx.arc(head.x + 0.12, head.y + 0.03, 0.045, 0, Math.PI * 2); ctx.fill(); }
  };
  pen('#ffcf8a', 0.02, 0.8);
  ctx.beginPath(); ctx.moveTo(0.42, -0.3); ctx.quadraticCurveTo(1.2, 0.02, 2.72, -0.22); ctx.stroke();
  deer(1.5, 0, false); deer(2.5, 1.7, true);
  ctx.scale(1 / s, 1 / s);
  ps.plan.slice(0, 2).forEach((q, i) => drawGift(ctx, { kind: q.kind, look: i, a: 0, landed: 0, carrier: null, sky: true }, (-0.5 + i * 0.3) * s, -0.04 * s, (i - 0.5) * 0.25, s, time, 0.34));
  drawFigure(ctx, 0.2 * s, 0.12 * s, s * 0.85, '#ffffff', { ...IDLE, sit: true, sitKind: 3, facing: 1, t: time, noHat: true }, 1, true);
  drawHat(ctx, 0.15 * s, -0.55 * s, 0.1 * s, 1);
  ctx.scale(s, s);
  // Szán: ívelt, magas hátú test, felkunkorodó korcsolyatalp
  ctx.beginPath(); ctx.moveTo(-0.82, -0.42); ctx.bezierCurveTo(-0.85, -0.05, -0.7, 0.16, -0.35, 0.16); ctx.lineTo(0.3, 0.16); ctx.bezierCurveTo(0.6, 0.14, 0.5, -0.12, 0.7, -0.24); ctx.bezierCurveTo(0.46, -0.24, 0.42, -0.05, 0.2, -0.05); ctx.lineTo(-0.3, -0.05); ctx.bezierCurveTo(-0.55, -0.07, -0.6, -0.3, -0.82, -0.42); ctx.closePath();
  ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fill(); ctx.globalAlpha = 0.22; ctx.fillStyle = '#ffb84d'; ctx.fill(); pen('#ffb84d', 0.045); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-0.75, 0.32); ctx.lineTo(0.55, 0.32); ctx.bezierCurveTo(0.85, 0.32, 0.88, 0.08, 0.7, 0.08); ctx.moveTo(-0.4, 0.16); ctx.lineTo(-0.45, 0.32); ctx.moveTo(0.2, 0.16); ctx.lineTo(0.25, 0.32); ctx.stroke();
  ctx.restore();
}
