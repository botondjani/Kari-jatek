/** Hordák: együtt a robotok ellen. Hullámok, a kiesett társ felélesztése, rekord. A Game hívja. */
import { Bot } from './bot';
import type { Game, Slot } from './game';
import { DIFFS, type Diff } from './lobby';
import { navFor } from './nav';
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
  banner: { text: string; sub: string; at: number } | null = null;
  /** Ki hányszor élesztett fel valakit (eredménytábla). */
  revives = new Map<Player, number>();
  /** A rekord a meccs előtt, és a meccs végén: új rekord-e. */
  readonly best: number;
  newBest = false;
  private seq = 0;
  private d: (typeof DIFF)[Diff];

  constructor(private g: Game) {
    this.d = DIFF[g.settings.diff];
    this.best = loadBest()[g.settings.diff] ?? 0;
    navFor(g.world);   // a pályagráf most készüljön el (a visszaszámlálás alatt), ne az első robotnál
  }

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
    for (const q of [...this.pending]) if (g.time - q.at >= WARN) { this.pending.splice(this.pending.indexOf(q), 1); this.addBot(q.x, q.y); }
    if (this.pause > 0) {
      if ((this.pause -= dt) <= 0) this.startWave();
      return;
    }
    const alive = g.players.filter((s) => s.p.robot && s.p.alive).length;
    if (this.toSpawn > 0 && alive + this.pending.length < Math.min(6, 2 + humans.length) && g.time >= this.nextSpawn) {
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
    this.toSpawn = Math.max(2, Math.round((2 + 1.5 * this.wave) * (0.6 + 0.2 * n) * this.d.count));
    this.nextSpawn = this.g.time;
    this.banner = { text: `${this.wave}. hullám!`, sub: `${this.toSpawn} robot érkezik`, at: this.g.time };
    sfx.siren();
  }

  /** Hullám vége: szünet, a kiesettek visszatérnek, ládák érkeznek. */
  private cleared() {
    const g = this.g;
    this.pause = BREAK;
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

  /** Érkezési pont: járható hely, minél messzebb a játékosoktól. */
  private spawnPoint() {
    const g = this.g, w = g.world, hs = this.humans.filter((s) => s.p.alive).map((s) => s.p);
    let best = w.randomFloorPoint(), bs = -Infinity;
    for (let i = 0; i < 16; i++) {
      const q = w.randomFloorPoint();
      const sc = Math.min(8, ...hs.map((p) => Math.hypot(p.x - q.x, p.y - q.y)))
        - (g.lava && q.y > g.lava.y - 1.5 ? 100 : 0) - (this.pending.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < 1.5) ? 5 : 0) + Math.random();
      if (sc > bs) { bs = sc; best = q; }
    }
    return best;
  }

  private addBot(x: number, y: number) {
    const g = this.g, d = this.d;
    const bot = new Bot(`robot${this.seq++}`, Math.min(0.95, d.skill + 0.015 * (this.wave - 1)), false);
    const p = new Player(ROBOT_COLOR, 1, 1);
    p.robot = true; p.mods = g.mods;
    p.spawn(g.world);
    p.x = x; p.y = y; p.invuln = 0.6;
    const k = this.wave - d.armedFrom;
    if (k >= 0 && Math.random() < Math.min(0.7, 0.25 + 0.1 * k)) {
      const pool = ARMS.slice(0, Math.min(ARMS.length, 1 + Math.floor(k / 2))).flat();
      p.pickUp(pool[Math.floor(Math.random() * pool.length)]);
      p.weaponTime = Infinity;
    }
    g.players.push({ src: bot, p, wasAlive: true, name: 'Robot' });
    bot.attach(g);
    g.effects.push(new Ring(x, y - 0.5, '#9fe8ff'), new Sparks(x, y - 0.5, '#9fe8ff', 14, 6));
    sfx.respawn(((x / g.world.W) * 2 - 1) * 0.8);
  }

  /** Mindenki kiesett: vége (a rekordot is itt menti). */
  get over() {
    const h = this.humans;
    return h.length > 0 && h.every(({ p }) => !p.alive && p.lives <= 0);
  }

  saveBest() {
    if (this.wave <= this.best) return;
    this.newBest = true;
    const all = loadBest();
    all[this.g.settings.diff] = this.wave;
    localStorage.setItem(BEST_KEY, JSON.stringify(all));
  }

  get resultSub() {
    const name = DIFFS[this.g.settings.diff];
    return this.newBest ? `🏆 Új rekord! (${name})` : this.best ? `Rekord: ${this.best}. hullám (${name})` : name;
  }

  /** A pályán: érkező robotok helye, a kiesettek jele a felélesztés állásával. */
  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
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
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 5);
      ctx.fillText('Állj mellé!', X, Y - 2.05 * ppu);
      ctx.restore();
    }
  }

  /** A kijelzőn (az életek alatt): hullám és a hátralévő robotok, szünetben a visszaszámlálás. */
  drawHud(ctx: CanvasRenderingContext2D, hp: number, x0: number, y: number) {
    ctx.save();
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
    ctx.fillStyle = '#9fe8ff'; ctx.shadowColor = '#3fb0ff'; ctx.shadowBlur = bp * 0.35;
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
