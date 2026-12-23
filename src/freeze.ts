/** Fagyos fogócska, körökben: mindenki egy teljes körben a fogó (közben nem cserélődik), minden kör új helyről, visszaszámlálással
 *  indul. Akit a fogó megérint vagy a lökésével (jeges csapás) elér, megfagy, amíg egy társa mellé állva ki nem olvasztja (kevesen játszva magától is
 *  felenged). Fagyottan ugrással odébb szökkenhet a jégtömb, meglökve messzire siklik. A körnek akkor van vége, ha mindenki megfagyott, vagy lejárt az idő. A Game hívja. */
import { Bot } from './bot';
import type { Game } from './game';
import type { Vec } from './geom';
import { type Controls, type InputSource, NO_CONTROLS } from './input';
import { joy, type Player } from './player';
import { scene } from './plays';
import { Dust, FloatText, Ring, Sparks } from './projectiles';
import { sfx } from './sfx';
import { spot } from './spots';

/** Egy kör ideje; a fogó a rajt után ennyi ideig még áll; szünet a következő kör visszaszámlálásáig, és az a visszaszámlálás. */
const HUNT = 30, HEAD = 0.8, REST = 2.6, COUNT = 3;
/** A fogó ennyivel gyorsabb a többieknél; fagyasztás után ennyi ideig nem fagyaszthat újra. */
const FAST = 1.04, COOL = 1.5;
/** Ennyi idő alatt olvaszt ki egy társ, aki mellette áll; utána ennyi ideig nem fagyasztható újra. */
const THAW = 0.5, SAFE = 2;
/** Ennyi idő alatt magától is felenged (2, 3 és több játékosnál): ketten nincs, aki kiolvassza, hárman csak egyvalaki. */
const SELF = [2.2, 3, 0];
/** Ketten a kör végig tart (ahányszor elkapja, annyi pont), ezért rövidebb. */
const HUNT2 = 20;
/** Érintés: ennyire kell közel érni a fagyasztáshoz és az olvasztáshoz. */
const TOUCH = { DX: 0.75, DY: 1 };
/** A fogó lökése jeges csapás: előre ennyire ér el, és amit ér, megfagy. */
const BLAST = 1.5;
/** Pont annak, aki megúszta a kört. */
const FREE = 2;
/** Szökkenés a jégtömbben: sebesség, és ennyi időnként egy. */
const HOP = { X: 2.4, Y: 6.2, EVERY: 0.6 };
const ICE = '#a8e4ff';

interface Ice {
  /** Mióta fagyott; mennyire olvadt ki (0..1). */ at: number; melt: number;
  /** Mikor szökkent; nyomva volt-e az ugrás; hány lökést kapott eddig. */ hopAt: number; held: boolean; jolts: number;
  /** Meglökték: honnan siklik. */ slide: Vec | null;
}

/** A jégtömb körvonala és belső élei (egység: karaktermagasság, a talppont a 0,0), lapokra bontva: [csúcsok, világosság]. */
const V: Record<string, [number, number]> = {
  a: [-0.4, 0], b: [-0.52, -0.34], c: [-0.43, -1.02], d: [-0.2, -1.2], e: [0.27, -1.38], f: [0.44, -1.06], g: [0.5, -0.5], h: [0.43, 0],
  p: [-0.25, -0.92], q: [0.24, -1.04], r: [0.27, -0.26], s: [-0.3, -0.3],
};
const RIM = 'abcdefgh', FACES: [string, number][] = [['absa', 0.34], ['bcps', 0.5], ['cdp', 0.75], ['deqp', 0.9], ['efq', 0.42], ['fgrq', 0.2], ['ghr', 0.14], ['ahrs', 0.26], ['spqr', 0.1]];
/** Kis kristályok a tömb tövében: hely, magasság, dőlés. */
const SHARDS = [[-0.52, 0.3, -0.14], [-0.4, 0.2, -0.05], [0.44, 0.24, 0.07], [0.55, 0.34, 0.16]];

export class Freeze {
  catcher!: Player;
  /** Hányadik kör (0-tól), és összesen hány lesz. */
  round = 0;
  readonly rounds: number;
  /** A vadászat kezdete, és ha már vége a körnek, az mikor volt. */
  private since = 0;
  private endAt: number | null = null;
  readonly frozen = new Map<Player, Ice>();
  private safe = new Map<Player, number>();
  /** Leesett: fagyva jön vissza (ne legyen menekülés). */
  private fell = new Set<Player>();
  private first: number;
  private spots: Vec[];
  /** Merre menekül a robot, és meddig tart ki mellette. */
  private flee = new Map<Player, { to: Vec; until: number }>();
  private duel: boolean;
  private hunt: number;
  private self: number;
  private coolUntil = 0;
  /** Mikor fagyasztott utoljára (duplához), és mikor kopogott utoljára valaki a jégen. */
  private lastIce = -9;
  private tapAt = 0;
  /** Dérnyom a fogó lába nyomán. */
  private trail: { x: number; y: number; t: number; k: number }[] = [];
  /** Minden kör lement. */
  over = false;
  message: { text: string; at: number } | null = null;

  constructor(private g: Game, each: number) {
    const n = g.players.length;
    this.duel = n === 2;
    this.hunt = this.duel ? HUNT2 : HUNT;
    this.self = SELF[Math.min(4, n) - 2] ?? 0;
    this.rounds = n * each;
    this.first = Math.floor(Math.random() * n);
    this.spots = Array.from({ length: 24 }, () => g.world.randomFloorPoint());
    this.begin();
  }

  /** Nem mozoghat: fagyott, vagy a fogó, amíg a többiek szétszaladnak. */
  holds(p: Player) { return this.frozen.has(p) || (p === this.catcher && this.endAt === null && this.g.time - this.since < HEAD); }
  /** Aki nem mozoghat, annak a gombjai: a fagyott az ugrással a jégtömbbel együtt odébb szökkenhet (a robot a társa felé). */
  hop(p: Player, src: InputSource): Controls {
    const o = this.frozen.get(p), g = this.g;
    if (!o || this.endAt !== null || g.countdown > 0) return NO_CONTROLS;
    let dir = 0, jump = false;
    if (src instanceof Bot) {
      const q = g.players.map((s) => s.p).find((q) => q !== p && q !== this.catcher && q.alive && !this.frozen.has(q) && Math.abs(q.x - p.x) < 5 && Math.abs(q.y - p.y) < 0.6);
      if (q && !o.melt && g.time - o.hopAt > 1.1) { dir = Math.sign(q.x - p.x); jump = true; }
    } else { const c = src.read(); dir = c.moveX; jump = c.jump && !o.held; o.held = c.jump; }
    if (jump && p.grounded && g.time - o.hopAt > HOP.EVERY && g.time - o.at > 0.4) {
      o.hopAt = g.time; p.vx = dir * HOP.X; p.vy = -HOP.Y; p.grounded = false;
      g.effects.push(new Dust(p.x, p.y, 4, 2)); sfx.iceTap(this.pan(p.x));
    }
    return NO_CONTROLS;
  }
  /** A körből hátralévő idő. */
  get left() { return this.g.countdown > 0 ? this.hunt : Math.max(0, this.hunt - ((this.endAt ?? this.g.time) - this.since)); }
  /** Mennyire feszült (a zenéhez): körről körre, és a körön belül is nő. */
  get tension() { return 0.3 + 0.45 * (this.round / this.rounds) + 0.2 * (1 - this.left / this.hunt); }
  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }

  /** Új kör: mindenki új helyre kerül (a menekülők a fogótól távol), jön a visszaszámlálás. */
  private begin() {
    const g = this.g, c = g.players[(this.first + this.round) % g.players.length].p, order = [c, ...g.players.map((s) => s.p).filter((q) => q !== c)], at = this.places(order.length);
    this.catcher = c;
    this.frozen.clear(); this.safe.clear(); this.fell.clear(); this.flee.clear(); this.trail = [];
    this.endAt = this.message = null; this.lastIce = -9;
    order.forEach((p, i) => {
      g.spawn(p);
      p.x = at[i].x; p.y = at[i].y; p.vx = p.vy = p.invuln = 0;
      p.icy = p === c; p.speed = p === c ? FAST : 1;
      if (this.round) g.effects.push(new Ring(p.x, p.y - 0.5, p === c ? ICE : p.color));
    });
    if (this.round) { g.countdown = COUNT; sfx.count(); }
    this.since = g.time + g.countdown;
    g.slotOf(c).src.rumble?.(0.8, 0.8, 300);
  }

  /** Kezdőhelyek: elöl a fogóé, a többi tőle távol, ahonnan oda-vissza el lehet jutni hozzá. Ha onnan alig van ilyen hely, másikat keres. */
  private places(n: number): Vec[] {
    const g = this.g, d = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
    let best: Vec[] = [], far = -1;
    for (let k = 0; k < 6 && far < 6; k++) {
      const at = [spot(g, [], (v) => -Math.abs(Math.abs(v.x - g.world.W / 2) - g.world.W / 4) - 3 * Math.max(0, g.world.H * 0.42 - v.y), k ? 4 : 30)];   // ne középen és ne fent: ott a felirat
      while (at.length < n) at.push(spot(g, at.slice(0, 1), (v) => 2 * Math.min(8, d(v, at[0])) + Math.min(3, ...at.map((o) => d(v, o))), 60));
      const near = Math.min(...at.slice(1).map((o) => d(o, at[0])));
      if (near > far) { far = near; best = at; }
    }
    return best;
  }

  update(dt: number) {
    const g = this.g, c = this.catcher;
    if (this.endAt !== null) {
      if (g.time - this.endAt > REST) { this.round++; this.begin(); }
      return;
    }
    const runners = g.players.filter((s) => s.p !== c), near = (a: Player, b: Player) => Math.abs(a.x - b.x) < TOUCH.DX && Math.abs(a.y - b.y) < TOUCH.DY;
    const blast = c.alive && c.pushing && !this.holds(c);
    if (blast) sfx.frostBlast(this.pan(c.x));
    if (blast) g.effects.push(new Sparks(c.x + 0.3 * c.facing, c.y - 0.7, ICE, 22, 5, 0.3, 0, c.facing * 1.6, 0));
    const last = this.trail.at(-1);
    if (c.alive && c.grounded && (!last || Math.hypot(last.x - c.x, last.y - c.y) > 0.3)) this.trail.push({ x: c.x, y: c.y, t: g.time, k: Math.random() });
    this.trail = this.trail.filter((o) => g.time - o.t < 1.8);
    for (const { p, src } of runners) {
      p.rub = false;
      if (!p.alive) { this.frozen.delete(p); this.fell.add(p); continue; }
      if (this.fell.delete(p)) this.freeze(p);
      const ice = this.frozen.get(p);
      if (ice) {
        p.frost = 1.4;   // kicsit jégkék (de látszik, ki az), és messzebbre csúszik, ha meglökik
        // Leér vagy meglökik: koccan a jég; ha messzire siklott, az jelenet
        if (p.landed > 4 || p.jolts !== ice.jolts) { sfx.iceTap(this.pan(p.x)); g.effects.push(new Sparks(p.x, p.y - 0.1, ICE, 8, 4, 0.3)); }
        if (p.jolts !== ice.jolts) { ice.jolts = p.jolts; ice.slide = { x: p.x, y: p.y }; }
        if (ice.slide && p.grounded && Math.abs(p.vx) < 0.8) {
          if (Math.abs(p.x - ice.slide.x) > 2.5 && p.lastHitBy) scene(g, 'Jégtömb-tologatás', 4.1 + 0.15 * Math.abs(p.x - ice.slide.x), p.x, p.y - 0.5, p.lastHitBy, { victim: p, funny: true });
          ice.slide = null;
        }
        const by = runners.filter((s) => s.p !== p && s.p.alive && !this.frozen.has(s.p) && near(s.p, p));
        ice.melt = Math.max(0, ice.melt + (by.length ? (by.length * dt) / THAW : this.self ? dt / this.self : -dt));
        // Aki olvaszt, két kézzel dörzsöli a jeget
        for (const { p: q } of by) if (Math.abs(q.vx) < 2.5 && q.grounded) {
          q.rub = true; q.facing = Math.sign(p.x - q.x) || q.facing;
          if (Math.abs(p.x - q.x) < 0.55) q.vx = -q.facing * 2;   // a tömb mellé áll, nem bele
        }
        if (by.length && g.time - this.tapAt > 0.13) { this.tapAt = g.time; sfx.iceTap(this.pan(p.x)); g.effects.push(new Sparks((p.x + by[0].p.x) / 2, p.y - 0.65, '#e6f8ff', 5, 3.5, 0.3)); }
        if (ice.melt < 1) continue;
        this.thaw(p, by.length > 0);
        this.safe.set(p, g.time + SAFE);
        for (const s of by) { this.point(s.p, 1); s.src.rumble?.(0.4, 0.5, 120); }
        // Jelenet: annál jobb, minél közelebb volt a fogó, és ha ő volt az utolsó, aki még menteni tudott
        if (by.length) {
          const near = Math.max(0, 4 - Math.hypot(c.x - p.x, c.y - p.y)) * 0.35, last = runners.length > 2 && runners.filter((s) => s.p.alive && !this.frozen.has(s.p) && s.p !== p).length === 1;
          scene(g, last ? 'Az utolsó reménysugár' : near > 0.5 ? 'A fogó orra előtt mentette ki' : 'Kiolvasztotta', (last ? 3.9 : 2.8) + near, p.x, p.y - 0.5, by[0].p, { victim: p, hold: 0.6 });
        }
      } else if (c.alive && !this.holds(c) && g.time > this.coolUntil && g.time > (this.safe.get(p) ?? 0) && (near(c, p) || (blast && Math.abs(p.y - c.y) < TOUCH.DY && Math.abs(p.x - c.x) < BLAST && (p.x - c.x) * c.facing > 0))) {
        const air = !p.grounded && Math.abs(p.vy) > 2, twice = g.time - this.lastIce < 2.8, far = !near(c, p);
        scene(g, twice ? 'Dupla fagyasztás' : air ? 'Röptében fagyott jéggé' : far ? 'Jeges csapás' : 'Elkapta', twice ? 4.3 : air ? 3.9 : far ? 3.3 : 2, p.x, p.y - 0.5, c, { victim: p, hold: 0.7, funny: air && !twice });
        this.lastIce = g.time;
        this.freeze(p);
        this.coolUntil = g.time + COOL;
        this.point(c, 1);
        src.rumble?.(0.8, 0.8, 250);
        g.slotOf(c).src.rumble?.(0.4, 0.5, 120);
      }
    }
    const left = Math.ceil(this.left);
    if (!this.duel && runners.every((s) => this.frozen.has(s.p) || this.fell.has(s.p))) {
      this.point(c, Math.ceil(this.left / 10), 0.5);   // minél gyorsabb volt, annál több ráadás: 1–3
      scene(g, 'Mindenki megfagyott', 4.4 + this.left / this.hunt, c.x, c.y - 0.5, c, { hold: 1.2 });
      c.dance = REST; c.danceT = 0; c.danceKind = Math.floor(Math.random() * 7);
      this.end('Mindenki megfagyott!');
      sfx.allFrozen();
    } else if (left <= 0) {
      const free = runners.map((s) => s.p).filter((p) => p.alive && !this.frozen.has(p));
      for (const p of free) { this.point(p, FREE); p.act(joy(p)); }
      // Jelenet: egyedül maradt, és kihúzta a kör végéig
      if (!this.duel && free.length === 1) scene(g, 'Egyedül is megúszta', 3.8 + Math.max(0, 4 - Math.hypot(c.x - free[0].x, c.y - free[0].y)) * 0.3, free[0].x, free[0].y - 0.5, free[0], { hold: 1 });
      if (free.length) sfx.star(0, true);
      g.lastScore = null;   // lejárt az idő: nincs döntő mozdulat
      this.end('Lejárt a kör!');
    } else if (left <= 5 && Math.ceil(this.left + dt) > left) sfx.tick();
  }

  private end(text: string) {
    const g = this.g;
    this.endAt = g.time;
    this.message = { text, at: g.time };
    for (const { p } of g.players) p.rub = false;
    if (this.round + 1 >= this.rounds) this.over = true;
  }

  private point(p: Player, n: number, up = 0) {
    const g = this.g;
    g.addScore(p.team, n);
    g.lastScore = { t: g.time, x: p.x, y: p.y - 0.5 };
    g.effects.push(new FloatText(`+${n}`, p.x, p.y - 1.6 - up, p.color));
  }

  private freeze(p: Player) {
    this.frozen.set(p, { at: this.g.time, melt: 0, hopAt: this.g.time, held: true, jolts: p.jolts, slide: null });
    p.stopAct(); p.dance = p.tackle = p.down = p.invuln = 0; p.rub = false;
    if (p.grounded && Math.abs(p.vx) < 2.5) p.act('startle');   // aki áll, ijedten kapja fel a kezét, és úgy fagy meg
    p.iced = true;
    this.g.effects.push(new Ring(p.x, p.y - 0.5, ICE), new Sparks(p.x, p.y - 0.5, ICE, 18, 6, 0.4));
    sfx.freeze(this.pan(p.x));
  }

  private free(p: Player) { this.frozen.delete(p); p.iced = false; p.frost = 0; p.stopAct(); }
  private thaw(p: Player, saved: boolean) {
    this.free(p);
    if (p.grounded) p.act('shiver');
    this.g.effects.push(new Sparks(p.x, p.y - 0.6, '#e6f8ff', 34, 9, 0.6), new Ring(p.x, p.y - 0.5, p.color));
    sfx.thaw(this.pan(p.x), saved);
  }

  /** A gépi játékos célja: a fogó a legközelebbit üldözi; a többi kiolvaszt, ha hamarabb odaér, mint a fogó, különben menekül. */
  goalFor(p: Player): Vec | null {
    const c = this.catcher, g = this.g, d = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.4);
    if (this.endAt !== null) return null;
    const others = g.players.map((s) => s.p).filter((q) => q !== p && q !== c && q.alive);
    if (c === p) return others.filter((q) => !this.frozen.has(q) && g.time > (this.safe.get(q) ?? 0) - 0.5).sort((a, b) => d(a, p) - d(b, p))[0] ?? null;
    const ice = others.filter((q) => this.frozen.has(q) && d(q, c) > Math.min(2.5, d(q, p))).sort((a, b) => d(a, p) - d(b, p))[0];
    if (ice) return ice;
    // Kitart egy irány mellett, hogy ne kapkodjon
    const old = this.flee.get(p);
    if (old && g.time < old.until && d(old.to, p) > 0.8) return old.to;
    // A fogótól messze, ahová előbb ér oda, mint a fogó; ne a szélre szoruljon, és ne a fogón keresztül menjen
    const close = d(p, c) < 5;
    const sc = (s: Vec) => Math.min(8, d(s, c)) + 0.8 * Math.min(5, d(s, c) - d(s, p)) - 0.3 * Math.abs(s.x - g.world.W / 2) - (close && d(s, p) < 2.5 ? 5 : 0) - (Math.sign(s.x - p.x) === Math.sign(c.x - p.x) && Math.abs(s.x - p.x) > Math.abs(c.x - p.x) ? 4 : 0) - (g.lava && s.y > g.lava.y - 2 ? 50 : 0);
    const to = this.spots.reduce((a, b) => (sc(b) > sc(a) ? b : a));
    this.flee.set(p, { to, until: g.time + (close ? 0.9 : 0.4) });
    return to;
  }

  /** A figurák mögött: dérnyom a fogó lába nyomán, körülötte hideg fény és szállingózó hó. */
  drawBack(ctx: CanvasRenderingContext2D, s: number, time: number) {
    const c = this.catcher;
    ctx.save();
    ctx.shadowBlur = 0; ctx.lineCap = 'round';
    for (const o of this.trail) {
      // Kis jégkristályok nőnek ki a földből, aztán elolvadnak
      const age = time - o.t, k = Math.min(1, age / 0.15) * Math.min(1, (1.8 - age) / 0.9);
      if (k <= 0) continue;
      ctx.globalAlpha = 0.75 * k;
      for (const [dx, h, lean] of [[-0.09, 0.09, -0.04], [0, 0.17, 0.02], [0.1, 0.11, 0.05]]) spike(ctx, (o.x + dx + (o.k - 0.5) * 0.12) * s, o.y * s, h * (0.7 + 0.6 * o.k) * k * s, lean * s, 0.035 * s);
    }
    if (c.alive && !c.cheering) {
      const x = c.x * s, y = (c.y - 0.6 * c.mods.scale) * s, r = 0.95 * s, g = ctx.createRadialGradient(x, y, 0.1 * s, x, y, r);
      g.addColorStop(0, 'rgba(110,205,255,0.5)'); g.addColorStop(0.55, 'rgba(90,180,255,0.16)'); g.addColorStop(1, 'rgba(90,180,255,0)');
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(time * 4); ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8f8ff';
      for (let i = 0; i < 9; i++) {
        const u = (time * (0.35 + 0.05 * (i % 4)) + i * 0.37) % 1, a = i * 2.4 + time * 0.9;
        ctx.globalAlpha = 0.9 * Math.sin(Math.PI * u);
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * (0.3 + 0.3 * ((i * 0.618) % 1)) * s, (c.y - 1.35 * c.mods.scale + 1.4 * u) * s, (0.016 + 0.012 * (i % 3)) * s, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  /** A figurák előtt: jégtömb a fagyottakon; visszaszámlálás alatt nyíl mutat a fogóra. */
  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    for (const [p, ice] of this.frozen) if (p.alive && !p.cheering) drawIce(ctx, p, ice, s, time);
    const c = this.catcher;
    if (this.g.countdown <= 0 || !c.alive) return;
    const x = c.x * s, y = (c.y - 1.75 * c.mods.scale - c.mods.head - 0.12 * Math.abs(Math.sin(time * 5))) * s;
    ctx.save();
    ctx.fillStyle = c.color; ctx.shadowColor = c.color; ctx.shadowBlur = 0.2 * s;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 0.22 * s, y - 0.28 * s); ctx.lineTo(x - 0.08 * s, y - 0.28 * s); ctx.lineTo(x - 0.08 * s, y - 0.55 * s);
    ctx.lineTo(x + 0.08 * s, y - 0.55 * s); ctx.lineTo(x + 0.08 * s, y - 0.28 * s); ctx.lineTo(x + 0.22 * s, y - 0.28 * s); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

/** Egy jégkristály: a bal lapja világos, a jobb sötétebb. */
function spike(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, lean: number, w: number) {
  ctx.fillStyle = '#f2fbff'; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x + lean, y - h); ctx.lineTo(x + w * 0.2, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6cc4f5'; ctx.beginPath(); ctx.moveTo(x + w * 0.2, y); ctx.lineTo(x + lean, y - h); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
}

/** Jégtömbbe fagyott figura: áttetsző, csiszolt lapok, a széle a játékos színében is dereng, hósapka, csillanás; olvadva reped és fogy. */
function drawIce(ctx: CanvasRenderingContext2D, p: Player, ice: Ice, s: number, time: number) {
  const age = time - ice.at, grow = Math.min(1, age / 0.16), pop = grow < 1 ? 0.3 + 0.7 * grow : 1 + 0.1 * Math.exp(-(age - 0.16) * 9) * Math.cos((age - 0.16) * 30);
  const m = ice.melt, u = s * p.mods.scale, tall = (1.1 + p.mods.head) / 1.2, flip = p.color.charCodeAt(1) % 2 ? -1 : 1;
  const pt = (k: string): [number, number] => [V[k][0] * flip * u * (1 - 0.1 * m), V[k][1] * u * pop * tall * (1 - 0.12 * m)];
  const path = (ks: string) => { ctx.beginPath(); [...ks].forEach((k, i) => { const [x, y] = pt(k); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); };
  ctx.save();
  ctx.translate((p.x + (m > 0 ? Math.sin(time * 70) * 0.018 * m : 0)) * s, p.y * s);
  ctx.lineJoin = 'round'; ctx.shadowBlur = 0;
  // Csiszolt lapok
  for (const [ks, light] of FACES) {
    path(ks);
    ctx.globalAlpha = (0.16 + 0.34 * light) * (1 - 0.45 * m); ctx.fillStyle = light > 0.45 ? '#d9f4ff' : '#4fb2f0'; ctx.fill();
    ctx.globalAlpha = 0.4; ctx.strokeStyle = '#c4ecff'; ctx.lineWidth = Math.max(1, 0.012 * u); ctx.stroke();
  }
  // Körvonal: kívül a játékos színe dereng, belül jégfehér
  path(RIM);
  ctx.globalAlpha = 0.9; ctx.strokeStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 0.16 * u; ctx.lineWidth = Math.max(2, 0.06 * u); ctx.stroke();
  ctx.globalAlpha = 1; ctx.strokeStyle = '#f0fbff'; ctx.shadowBlur = 0; ctx.lineWidth = Math.max(1.5, 0.028 * u); ctx.stroke();
  // Kristályok a tövében
  for (const [x, h, lean] of SHARDS) spike(ctx, x * u, 0, h * pop * (1 - 0.6 * m) * u, lean * u, 0.06 * u);
  // Hósapka
  const [dx, dy] = pt('d'), [ex, ey] = pt('e'), [cx, cy] = pt('c'), mix = (a: number, b: number, k: number) => a + (b - a) * k;
  if (m < 0.6) {
    const k = 1 - m / 0.6, l = [mix(dx, cx, 0.35), mix(dy, cy, 0.35)], h = 0.1 * u * k;
    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.quadraticCurveTo(mix(l[0], dx, 0.4) - 0.05 * u * flip, dy - h, mix(dx, ex, 0.4), Math.min(dy, ey) - h * 0.9); ctx.quadraticCurveTo(ex, ey - h * 1.1, ex + 0.03 * u * flip, ey + 0.05 * u);
    ctx.quadraticCurveTo(mix(dx, ex, 0.75), ey + 0.09 * u * k, mix(dx, ex, 0.5), mix(dy, ey, 0.5) + 0.03 * u); ctx.quadraticCurveTo(dx, dy + 0.12 * u * k, l[0], l[1]); ctx.fill();
  }
  // Végigfutó csillanás
  const gl = (time * 0.45 + p.x * 0.13) % 1.6;
  if (gl < 1) {
    ctx.save(); path(RIM); ctx.clip();
    const x = mix(-0.8, 0.8, gl) * u, y = 1.4 * u;
    ctx.globalAlpha = 0.45; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(x - 0.05 * u, 0); ctx.lineTo(x + 0.25 * u, -y); ctx.lineTo(x + 0.37 * u, -y); ctx.lineTo(x + 0.07 * u, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (m > 0) {
    // Repedések, és fölötte telő ív: mennyi van még hátra
    ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.5, 0.025 * u); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x, y, a, n] of [[0.02, -0.6, -1.9, 4], [0.02, -0.6, 0.3, 4], [0.02, -0.6, 2.3, 4]]) {
      let X = x, Y = y; ctx.moveTo(X * u, Y * u);
      for (let i = 0; i < n * m; i++) { const b = a + (i % 2 ? 0.6 : -0.5); X += Math.cos(b) * 0.15; Y += Math.sin(b) * 0.15; ctx.lineTo(X * u, Y * u); }
    }
    ctx.stroke();
    ctx.strokeStyle = '#ffd98a'; ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 0.15 * u; ctx.lineWidth = Math.max(2, 0.07 * u);
    ctx.beginPath(); ctx.arc(0, -1.68 * u * tall, 0.17 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m); ctx.stroke();
  }
  ctx.restore();
}
