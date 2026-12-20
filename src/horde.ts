/** Együtt a robotok ellen: Hordák (hullámok, rekord), Zászlóvédés, Területvédés. Közös: hullámokban érkező robotok,
 *  a kiesett társ felélesztése. A Game hívja. */
import { Bot } from './bot';
import type { Game, Slot } from './game';
import { DIFFS, type Diff } from './lobby';
import { Flag, Hill, pickBases } from './modes';
import type { Vec } from './geom';
import { navFor, segAt, segBelow } from './nav';
import { Player } from './player';
import { FloatText, Ring, Sparks } from './projectiles';
import { drawFigure, IDLE, strokeStyle } from './render';
import { sfx } from './sfx';
import type { WeaponKind } from './weapons';
import { Plane } from './crate';

/** Nehézségenként: ügyesség, létszám-szorzó, hányadik hullámtól hoznak fegyvert. */
const DIFF: Record<Diff, { skill: number; count: number; armedFrom: number }> = {
  easy: { skill: 0.4, count: 0.75, armedFrom: 4 },
  normal: { skill: 0.65, count: 1, armedFrom: 3 },
  hard: { skill: 0.85, count: 1.3, armedFrom: 2 },
};
/** Az első hullám a visszaszámlálás után ennyivel; két hullám között szünet. */
const FIRST = 1.5, BREAK = 5;
/** Érkezés előtt ennyi ideig villog a helye; két érkezés között legalább ennyi idő. */
const WARN = 1, GAP = 0.7;
/** Felélesztés: ennyi ideig kell mellette állni (ennyire közel); ha elmegy, lassan visszafogy. */
const REVIVE = { T: 2.5, DX: 1.1, DY: 1.3 };
export const ROBOT_COLOR = '#b8c4d4';
/** Fegyverek a hullámok szerint (a fegyveres hullámtól számítva 0., 2., 4. hullámtól). */
const ARMS: WeaponKind[][] = [['pistol', 'snowball', 'sword'], ['boomerang', 'shotgun', 'glove'], ['grenade', 'hammer']];
const BEST_KEY = 'kari.hordeBest';
/** Zászlóvédés: ennyi elvitt zászló a vereség; Területvédés: ennyi mp robot-birtoklás. */
export const STEALS = 3, HOLD = 30;
const FLAG_COLOR = '#ffd23b';
/** A zászlót vivő robot ennyiszeres sebességgel fut. */
const CARRY_SPEED = 0.7;
/** Elakadt robot: ennyi időnként nézi, ennyi után teleportál ki. */
const STUCK = { EVERY: 0.5, T: 6 };
/** Névelő a sorszám elé: „az 1.”, „az 5.”, „a 3.” */
export const art = (n: number) => (n === 1 || /^5/.test(String(n)) ? 'az' : 'a');

interface Down { s: Slot; x: number; y: number; prog: number }

export class Horde {
  wave = 0;
  private toSpawn = 0;
  /** Hátralévő szünet a következő hullámig (0: hullám megy). */
  pause = FIRST;
  private nextSpawn = 0;
  pending: { x: number; y: number; at: number }[] = [];
  downs: Down[] = [];
  banner: { text: string; sub: string; at: number; alarm?: boolean } | null = null;
  /** Zászlóvédés: ki vitte a zászlót legutóbb (a felkapás pillanatát jelezzük). */
  private carrier: Player | null = null;
  /** Ki hányszor élesztett fel valakit (eredménytábla). */
  revives = new Map<Player, number>();
  /** A rekord a meccs előtt, és a meccs végén: új rekord-e. */
  readonly best: number;
  newBest = false;
  private seq = 0;
  /** Robotonként: mióta akadt el (nem jut el se a céljához, se a célpontjához, vagy nem halad), és hol volt legutóbb. */
  private stuck = new Map<Player, { t: number; x: number; y: number }>();
  private nextStuck = 0;
  private d: (typeof DIFF)[Diff];
  /** Zászlóvédés: a robotok kapuja (ide viszik a zászlót), és hányszor vitték el. */
  portal: Vec | null = null;
  steals = 0;
  private readonly defend: boolean;

  constructor(private g: Game) {
    this.d = DIFF[g.settings.diff];
    this.best = loadBest()[g.settings.diff] ?? 0;
    this.defend = g.kind !== 'horde';
    const dry = g.lava ? g.lava.end - 0.5 : Infinity;
    if (g.kind === 'flagdef') {
      const [home, portal] = pickBases(g.world, 2, dry);
      g.flags = [new Flag(0, FLAG_COLOR, home)];
      this.portal = portal;
      for (const { p } of g.players) { g.spawn(p); p.invuln = 0; }   // a zászló közelében kezdenek
    }
    if (g.kind === 'zonedef') {
      // A zóna nem ugrik odébb, és jól elérhető helyen van: középhez közel, inkább lent (nem egy eldugott sarokpolcon)
      const w = g.world;
      g.hill = new Hill(w, dry);
      g.hill.move((p) => -Math.abs(p.x - w.W / 2) / w.W * 10 - Math.abs(p.y - w.H * 0.75) / w.H * 6 + Math.random());
      g.hill.timer = Infinity;
    }
    navFor(g.world);   // a pályagráf most készüljön el (a visszaszámlálás alatt), ne az első robotnál
  }

  /** Mennyi ideig volt a zóna csak a robotoké (Területvédés). */
  get held() { return this.g.scores.get(1) ?? 0; }
  /** A robotok teljesítették a céljukat. */
  get lost() { return this.steals >= STEALS || this.held >= HOLD; }

  private get humans() { return this.g.players.filter((s) => !s.p.robot); }
  get robotsLeft() { return this.toSpawn + this.pending.length + this.g.players.filter((s) => s.p.robot && s.p.alive).length; }

  update(dt: number) {
    const g = this.g, humans = this.humans;
    // Felélesztés: egy élő társ áll a kiesett jele mellett
    for (const d of [...this.downs]) {
      const by = humans.find(({ p }) => p.alive && Math.abs(p.x - d.x) < REVIVE.DX && Math.abs(p.y - d.y) < REVIVE.DY);
      d.prog = Math.max(0, d.prog + (by ? 1 : -0.5) * dt / REVIVE.T);
      if (by && d.prog >= 1) {
        this.revive(d, true);
        this.revives.set(by.p, (this.revives.get(by.p) ?? 0) + 1);
        g.effects.push(new FloatText('Felélesztve!', d.x, d.y - 1.8, d.s.p.color));
      }
    }
    // Zászlóvédés: a zászlót vivő robot lassabb (utol lehet érni); ha elérte a kapuját, elvitte
    const f = g.flags[0], c = f?.carrier ?? null;
    for (const s of g.players) if (s.p.robot) s.p.speed = s.p === c ? CARRY_SPEED : 1;
    if (c?.robot && c !== this.carrier && !(this.banner?.alarm && g.time - this.banner.at < 4)) {
      this.banner = { text: 'Viszik a zászlót!', sub: 'Kapjátok el, mielőtt a kapuhoz ér!', at: g.time, alarm: true };
      sfx.siren();
    }
    this.carrier = c;
    if (this.portal && c?.robot && Math.abs(c.x - this.portal.x) < 0.8 && Math.abs(c.y - this.portal.y) < 1.2) {
      this.steals++;
      g.lastScore = { t: g.time, x: c.x, y: c.y - 0.5 };
      f.reset();
      sfx.out(0);
      g.effects.push(new Ring(c.x, c.y - 0.5, FLAG_COLOR), new Sparks(c.x, c.y - 0.5, FLAG_COLOR, 24, 8));
      if (!this.lost) this.banner = { text: 'Elvitték a zászlót!', sub: STEALS - this.steals === 1 ? 'Még egy, és vesztettetek!' : `Még ${STEALS - this.steals}, és vesztettetek`, at: g.time, alarm: true };
    }
    if (g.time >= this.nextStuck) { this.nextStuck = g.time + STUCK.EVERY; this.unstick(); }
    for (const q of [...this.pending]) if (g.time - q.at >= WARN) { this.pending.splice(this.pending.indexOf(q), 1); this.addBot(q.x, q.y); }
    if (this.pause > 0) {
      if ((this.pause -= dt) <= 0) this.startWave();
      return;
    }
    const alive = g.players.filter((s) => s.p.robot && s.p.alive).length;
    // Egyszerre kint lévő robotok: Hordákban 2 + játékosszám, védekezésben annyi, ahány játékos (legalább 2; legfeljebb 6),
    // de az elején kevesebb: az 1. hullámban 2, utána hullámonként eggyel több
    const max = Math.min(6, this.defend ? Math.max(2, humans.length) : 2 + humans.length, 1 + this.wave);
    if (this.toSpawn > 0 && alive + this.pending.length < max && g.time >= this.nextSpawn) {
      this.pending.push({ ...this.spawnPoint(), at: g.time });
      this.toSpawn--;
      this.nextSpawn = g.time + GAP;
    }
    if (!this.toSpawn && !this.pending.length && !alive) this.cleared();
  }

  private startWave() {
    this.pause = 0;
    this.wave++;
    const n = this.humans.length;
    // Lassan épül fel (4 játékos, Közepes: 3, 4, 6, 7, 9 … robot); védekezésben folyamatosan jönnek, ezért egy-egy hullám kisebb
    this.toSpawn = Math.max(2, Math.round((1.5 + 1.2 * this.wave) * (0.5 + 0.15 * n) * this.d.count * (this.defend ? 0.7 : 1)));
    this.nextSpawn = this.g.time;
    this.banner = { text: `${this.wave}. hullám!`, sub: `${this.toSpawn} robot érkezik`, at: this.g.time };
    sfx.siren();
  }

  /** Hullám vége: szünet, a kiesettek visszatérnek, ládák érkeznek. */
  private cleared() {
    const g = this.g;
    this.pause = this.defend ? BREAK - 2 : BREAK;
    this.banner = { text: 'Hullám teljesítve!', sub: `Pihenő, aztán jön ${art(this.wave + 1)} ${this.wave + 1}. hullám`, at: g.time };
    sfx.score(0);
    for (const d of [...this.downs]) this.revive(d, false);
    const xs: number[] = [];
    for (let i = 0; xs.length < this.humans.length && i < 40; i++) {
      const t = g.world.randomFloorPoint();
      if ((!g.lava || t.y < g.lava.y - 2) && xs.every((o) => Math.abs(o - t.x) > 2)) xs.push(t.x);
    }
    if (xs.length) g.planes.push(new Plane(g.world, xs));
  }

  /** here: ott éled újra, ahol a jele volt (különben a szokásos kezdőponton). */
  private revive(d: Down, here: boolean) {
    const g = this.g, p = d.s.p;
    this.downs.splice(this.downs.indexOf(d), 1);
    p.lives = 1;
    g.spawn(p);
    if (here) { p.x = d.x; p.y = d.y; }
    p.outAt = Infinity;
    sfx.respawn(0);
    g.effects.push(new Ring(p.x, p.y - 0.5, p.color), new Sparks(p.x, p.y - 0.5, p.color, 16, 6));
  }

  /** Egy játékos elfogyott életekkel kiesett: a jele a halála helyéhez legközelebbi járható ponton. */
  down(s: Slot) {
    const g = this.g, w = g.world, p = s.p;
    const x = Math.max(0.5, Math.min(w.W - 0.5, p.x)), y = Math.max(1, Math.min(w.H, p.y));
    let best = w.randomFloorPoint(), bd = Infinity;
    for (let i = 0; i < 30; i++) {
      const q = w.randomFloorPoint(), dd = Math.hypot(q.x - x, q.y - y) + (g.lava && q.y > g.lava.y - 1 ? 100 : 0);
      if (dd < bd) { bd = dd; best = q; }
    }
    this.downs.push({ s, x: best.x, y: best.y, prog: 0 });
  }

  /** Érkezési pont: járható hely, ahonnan el lehet jutni a célig (zászló, zóna, egy játékos), minél messzebb a játékosoktól
   *  (Zászlóvédésben a kapujuk közelében). */
  private spawnPoint() {
    const g = this.g, w = g.world, hs = this.humans.filter((s) => s.p.alive).map((s) => s.p), pt = this.portal;
    const t = g.flags[0]?.home ?? (g.hill ? { x: g.hill.x, y: g.hill.y } : hs[Math.floor(Math.random() * hs.length)]);
    let best = w.randomFloorPoint(), bs = -Infinity;
    for (let i = 0; i < 16; i++) {
      const q = w.randomFloorPoint();
      const sc = Math.min(8, ...hs.map((p) => Math.hypot(p.x - q.x, p.y - q.y))) - (pt ? Math.hypot(pt.x - q.x, pt.y - q.y) : 0)
        - (t && !this.reaches(q, t) ? 50 : 0)
        - (g.lava && q.y > g.lava.y - 1.5 ? 100 : 0) - (this.pending.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 1.5) ? 5 : 0) + Math.random();
      if (sc > bs) { bs = sc; best = q; }
    }
    return best;
  }

  /** Az elakadt robot (elzárt helyre esett, vagy egy helyben toporog messze a céljától) egy idő után kiteleportál,
   *  és máshol jön helyette másik (különben a hullám nem érne véget). */
  private unstick() {
    const g = this.g;
    for (const s of [...g.players]) {
      const p = s.p, bot = s.src as Bot;
      if (!p.robot || !p.alive) continue;
      const goal = bot.objective?.(g.flags[0]?.carrier === p) ?? null, t = bot.target?.alive ? bot.target : null;
      const prev = this.stuck.get(p) ?? { t: 0, x: p.x, y: p.y };
      const near = (goal && Math.hypot(goal.x - p.x, goal.y - p.y) < 2) || (t && Math.hypot(t.x - p.x, t.y - p.y) < 3);
      const blocked = p.grounded && !((goal && this.reaches(p, goal)) || (t && this.reaches(p, t)));
      const idle = Math.hypot(p.x - prev.x, p.y - prev.y) < 0.3 && !near && (goal || t);
      const n = { t: blocked || idle ? prev.t + STUCK.EVERY : 0, x: p.x, y: p.y };
      this.stuck.set(p, n);
      if (n.t < STUCK.T) continue;
      g.players.splice(g.players.indexOf(s), 1);
      this.stuck.delete(p);
      for (const f of g.flags) if (f.carrier === p) f.drop(p.x, p.y - 0.3);
      this.toSpawn++;
      g.effects.push(new Ring(p.x, p.y - 0.5, '#9fe8ff'), new Sparks(p.x, p.y - 0.5, '#9fe8ff', 14, 6));
    }
  }

  /** Eljut-e a robot a-ból b-be (a pályagráf szerint). */
  private reaches(a: Vec, b: Vec) {
    const w = this.g.world, from = segAt(w, a.x, a.y + 0.05), to = segBelow(w, b.x, b.y - 0.1);
    return from >= 0 && to >= 0 && (from === to || navFor(w).next(from, to, a.x) !== null);
  }

  private addBot(x: number, y: number) {
    const g = this.g, d = this.d;
    const bot = new Bot(`robot${this.seq++}`, Math.min(0.95, d.skill + 0.015 * (this.wave - 1)), false);
    const p = new Player(ROBOT_COLOR, 1, 1);
    p.robot = true; p.mods = g.mods;
    p.spawn(g.world);
    p.x = x; p.y = y; p.invuln = 0.6;
    // Védekezésben a cél a lényeg: a fegyveres robotok két hullámmal később jönnek
    const k = this.wave - d.armedFrom - (this.defend ? 2 : 0);
    if (k >= 0 && Math.random() < Math.min(0.7, 0.25 + 0.1 * k)) {
      const pool = ARMS.slice(0, Math.min(ARMS.length, 1 + Math.floor(k / 2))).flat();
      p.pickUp(pool[Math.floor(Math.random() * pool.length)]);
      p.weaponTime = Infinity;
    }
    // Védekezős játékban minden harmadik robot vadász (a játékosokat üldözi), a többi a célért megy
    if (this.defend) bot.objective = this.seq % 3 === 0 ? () => null : (carrying) => this.goal(carrying);
    g.players.push({ src: bot, p, wasAlive: true, name: 'Robot' });
    bot.attach(g);
    g.effects.push(new Ring(x, y - 0.5, '#9fe8ff'), new Sparks(x, y - 0.5, '#9fe8ff', 14, 6));
    sfx.respawn(((x / g.world.W) * 2 - 1) * 0.8);
  }

  /** A robot célja: a zászló (ha nála van, a kapu), vagy a zóna. */
  private goal(carrying: boolean): Vec | null {
    const g = this.g, f = g.flags[0];
    if (g.hill) return { x: g.hill.x, y: g.hill.y };
    if (!f) return null;
    if (carrying) return this.portal;
    return f.carrier ? null : { x: f.x, y: f.y };   // ha egy társa viszi, harcol
  }

  /** Mindenki kiesett.  */
  get allOut() {
    const h = this.humans;
    return h.length > 0 && h.every(({ p }) => !p.alive && p.lives <= 0);
  }

  /** Vége: mindenki kiesett; védekezésnél a robotok elérték a céljukat, vagy kitartottatok. */
  get over() { return this.allOut || (this.defend && (this.lost || this.g.timeLeft <= 0)); }

  /** Kitartottak (védekezős játékban). */
  get won() { return this.defend && !this.allOut && !this.lost && this.g.timeLeft <= 0; }

  /** Az eredménytábla címe, színe, alcíme. */
  result() {
    const name = DIFFS[this.g.settings.diff];
    if (!this.defend) {
      const w = Math.max(1, this.wave);
      return { title: `Elértétek ${art(w)} ${w}. hullámot!`, color: '#9fe8ff', sub: this.newBest ? `🏆 Új rekord! (${name})` : this.best ? `Rekord: ${this.best}. hullám (${name})` : name };
    }
    const flag = this.g.kind === 'flagdef';
    if (this.won) return { title: flag ? 'Megvédtétek a zászlót!' : 'Megvédtétek a területet!', color: '#7dff5a', sub: `${name} robotok ellen` };
    return { title: this.lost ? (flag ? 'A robotok elvitték a zászlót!' : 'A robotok elfoglalták a területet!') : 'Mindenki kiesett!', color: '#ff6a6a', sub: `${name} robotok ellen` };
  }

  saveBest() {
    if (this.defend || this.wave <= this.best) return;
    this.newBest = true;
    const all = loadBest();
    all[this.g.settings.diff] = this.wave;
    localStorage.setItem(BEST_KEY, JSON.stringify(all));
  }

  /** A pályán: érkező robotok helye, a kiesettek jele a felélesztés állásával. */
  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    if (this.portal) {
      // A robotok kapuja: forgó, villódzó piros ellipszisek; ha viszik a zászlót, erősebben, és szaggatott nyíl mutatja az utat
      const X = this.portal.x * ppu, Y = (this.portal.y - 0.8) * ppu, c = this.g.flags[0]?.carrier;
      ctx.save();
      if (c?.robot) {
        ctx.save();
        strokeStyle(ctx, '#ff4a4a', ppu * 0.8, 0.5 + 0.3 * Math.sin(time * 10));
        ctx.setLineDash([ppu * 0.25, ppu * 0.2]); ctx.lineDashOffset = -time * ppu * 2;
        const ax = c.x * ppu, ay = (c.y - 0.8) * ppu, ang = Math.atan2(Y - ay, X - ax), L = Math.hypot(X - ax, Y - ay), e = Math.max(0, L - 0.6 * ppu);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(ang) * e, ay + Math.sin(ang) * e); ctx.stroke();
        ctx.setLineDash([]);
        const hx = ax + Math.cos(ang) * e, hy = ay + Math.sin(ang) * e, a = 0.25 * ppu;
        ctx.beginPath(); ctx.moveTo(hx - Math.cos(ang - 0.5) * a, hy - Math.sin(ang - 0.5) * a); ctx.lineTo(hx, hy);
        ctx.lineTo(hx - Math.cos(ang + 0.5) * a, hy - Math.sin(ang + 0.5) * a); ctx.stroke();
        ctx.restore();
      }
      for (let i = 0; i < 3; i++) {
        strokeStyle(ctx, i === 1 ? '#ffd23b' : '#ff4a4a', ppu * (c?.robot ? 1.4 : 1), 0.5 + 0.3 * Math.sin(time * (c?.robot ? 12 : 5) + i * 2));
        ctx.beginPath(); ctx.ellipse(X, Y, (0.35 + 0.08 * i) * ppu, (0.8 - 0.1 * i) * ppu, Math.sin(time * 1.5 + i) * 0.3, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    const hill = this.g.hill;
    if (hill && this.defend && this.held > 0) {
      const mine = hill.holder === 1, X = hill.x * ppu, Y = (hill.y - 3.4) * ppu;   // a korona fölött
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.round(ppu * (mine ? 0.42 + 0.05 * Math.sin(time * 12) : 0.34))}px system-ui, sans-serif`;
      ctx.fillStyle = mine ? '#ff4a4a' : '#ffb0a0'; ctx.globalAlpha = mine ? 1 : 0.6;
      ctx.shadowColor = '#ff4a4a'; ctx.shadowBlur = mine ? ppu * 0.3 : 0;
      ctx.fillText(`🤖 ${Math.floor(this.held)} / ${HOLD} mp`, X, Y);
      ctx.restore();
    }
    for (const q of this.pending) {
      const k = Math.min(1, (time - q.at) / WARN), X = q.x * ppu, Y = q.y * ppu;
      ctx.save();
      const gr = ctx.createLinearGradient(0, Y - 3 * ppu, 0, Y);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#9fe8ff');
      ctx.globalAlpha = 0.15 + 0.25 * k; ctx.fillStyle = gr;
      ctx.fillRect(X - 0.3 * ppu * k, Y - 3 * ppu, 0.6 * ppu * k, 3 * ppu);
      strokeStyle(ctx, '#9fe8ff', ppu, 0.5 + 0.5 * Math.sin(time * 20));
      ctx.beginPath(); ctx.ellipse(X, Y, 0.5 * ppu * (1.5 - k * 0.5), 0.12 * ppu, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    for (const d of this.downs) {
      const X = d.x * ppu, Y = d.y * ppu, c = d.s.p.color;
      drawFigure(ctx, X, Y, ppu, c, { ...IDLE, crouch: 1 }, 0.3 + 0.15 * Math.sin(time * 4), false);
      ctx.save();
      strokeStyle(ctx, c, ppu * 0.8, 0.35);
      ctx.beginPath(); ctx.arc(X, Y - 1.6 * ppu, 0.22 * ppu, 0, Math.PI * 2); ctx.stroke();
      if (d.prog > 0) {
        strokeStyle(ctx, c, ppu * 1.2, 1);
        ctx.beginPath(); ctx.arc(X, Y - 1.6 * ppu, 0.22 * ppu, -Math.PI / 2, -Math.PI / 2 + d.prog * Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.round(ppu * 0.22)}px system-ui, sans-serif`;
      ctx.fillText('+', X, Y - 1.6 * ppu);
      ctx.font = `bold ${Math.round(ppu * 0.3)}px system-ui, sans-serif`;
      ctx.fillText(d.s.name, X, Y - 2.45 * ppu);
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 5);
      ctx.font = `bold ${Math.round(ppu * 0.24)}px system-ui, sans-serif`;
      ctx.fillText(d.prog > 0 ? 'Élesztés…' : 'Állj mellé!', X, Y - 2.05 * ppu);
      ctx.restore();
    }
  }

  /** A kijelzőn (az életek alatt): hullám és a hátralévő robotok, szünetben a visszaszámlálás. */
  drawHud(ctx: CanvasRenderingContext2D, hp: number, x0: number, y: number) {
    ctx.save();
    if (this.defend) {
      // A veszély: elvitt zászlók vagy a robotok ideje a zónában, csíkkal
      const k = this.portal ? this.steals / STEALS : this.held / HOLD;
      const text = this.portal ? `🚩 elvitték: ${this.steals}/${STEALS}` : `🛡️ robotoké: ${Math.floor(this.held)}/${HOLD} mp`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const hot = this.portal ? !!this.g.flags[0]?.carrier?.robot : this.g.hill?.holder === 1;
      ctx.font = `bold ${Math.round(hp * 0.46)}px system-ui, sans-serif`;
      ctx.fillStyle = k >= 0.6 || hot ? '#ff6a6a' : '#ffd23b';
      if (hot) { ctx.shadowColor = '#ff4a4a'; ctx.shadowBlur = hp * (0.2 + 0.15 * Math.sin(this.g.time * 10)); }
      ctx.fillText(text, x0, y);
      ctx.shadowBlur = 0;
      const bw = hp * 3.2, by = y + hp * 0.34, bh = hp * 0.12;
      ctx.globalAlpha = 0.25; ctx.fillRect(x0, by, bw, bh);
      ctx.globalAlpha = 1; ctx.fillRect(x0, by, bw * Math.min(1, k), bh);
      y += hp * 0.9;
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(hp * 0.5)}px system-ui, sans-serif`;
    ctx.fillStyle = '#e8e8e8'; ctx.shadowColor = '#9fe8ff'; ctx.shadowBlur = hp * 0.15;
    ctx.fillText(this.wave ? `${this.wave}. hullám` : 'Készüljetek!', x0, y);
    ctx.shadowBlur = 0; ctx.fillStyle = '#bbb';
    ctx.font = `${Math.round(hp * 0.3)}px system-ui, sans-serif`;
    ctx.fillText(this.pause > 0 ? `következő hullám: ${Math.ceil(this.pause)}` : `🤖 ${this.robotsLeft} robot`, x0, y + hp * 0.5);
    ctx.restore();
  }

  /** Középen felvillanó felirat (hullám kezdete, vége). */
  drawBanner(ctx: CanvasRenderingContext2D, bp: number, time: number) {
    const b = this.banner;
    if (!b || time - b.at > 2.5) return;
    const t = time - b.at, pop = 1 + 0.5 * Math.exp(-t * 8), W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, (2.5 - t) * 2);
    ctx.fillStyle = b.alarm ? '#ff6a6a' : '#9fe8ff'; ctx.shadowColor = b.alarm ? '#ff2a2a' : '#3fb0ff'; ctx.shadowBlur = bp * 0.35;
    ctx.font = `bold ${Math.round(bp * 1.1 * pop)}px system-ui, sans-serif`;
    ctx.fillText(b.text, W / 2, H * 0.3);
    ctx.font = `bold ${Math.round(bp * 0.45)}px system-ui, sans-serif`; ctx.fillStyle = '#e8f8ff';
    ctx.fillText(b.sub, W / 2, H * 0.3 + bp * 0.8);
    ctx.restore();
  }
}

function loadBest(): Partial<Record<Diff, number>> {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}') ?? {}; } catch { return {}; }
}
