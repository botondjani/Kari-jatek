/** Ajándékgyűjtés: ajándékok potyognak az égből, a saját (csapat) zsákjához kell vinni őket. Egyszerre egy lehet valakinél,
 *  meglökve elejti; a másik zsákjánál állva ki lehet lopni belőle egyet. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import { joy, type Player } from './player';
import { modePlay } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { strokeStyle } from './render';
import { sfx } from './sfx';
import { spot } from './spots';
import { World } from './world';

/** Ennyi másodpercenként esik új (ha kevesebb van kint, mint a játékosok száma, de legalább 2); ennyi ideig marad a földön. */
const EVERY = 2.4, STALE = 14;
/** Esés az égből (ejtőernyővel), elejtve gravitációval; felvétel ennyiről; aki elejtette, ennyi ideig nem veheti fel. */
const FALL = 3.6, GRAV = 30, TOUCH = 0.55, AGAIN = 0.7;
/** A vivő kicsit lassabb; a zsáknál ennyire kell állni; lopáshoz ennyi ideig, és utána ennyi ideig nem lehet onnan újra. */
const SPEED = 0.9, SACK = { DX: 0.75, DY: 1 }, STEAL = 0.8, GUARD = 3;
const BOX = '#fff3d6', RIBBON = '#ff4f6a';

interface Gift extends Vec { vx: number; vy: number; /** Az égből ereszkedik. */ sky: boolean; carrier: Player | null; /** Mikor ért földet. */ landed: number; from: Player | null; /** Mikor ejtették el. */ lostAt: number; /** Kinek a zsákjából való. */ stolen: number | null }
interface Sack extends Vec { team: number; /** Ki lop belőle és mióta (0..1). */ thief: Player | null; k: number; safe: number; pop: number }

export class Gifts {
  list: Gift[] = [];
  sacks: Sack[];
  private nextAt = 3;   // visszaszámlálás után
  private jolts = new Map<Player, number>();

  constructor(private g: Game) {
    // A zsákok egymástól távol, ahonnan egymáshoz el lehet jutni (gödörbe, a láva szintje alá nem), véletlen sorrendben
    const teams = [...g.scores.keys()], at: Vec[] = [], dry = g.lava ? g.lava.end - 0.5 : Infinity;
    for (const _ of teams) at.push(spot(g, at, (p) => Math.min(9, ...at.map((o) => Math.hypot(o.x - p.x, o.y - p.y))) + Math.random() - (p.y > dry ? 500 : 0), 60));
    at.sort(() => Math.random() - 0.5);
    this.sacks = teams.map((team, i) => ({ ...at[i], team, thief: null, k: 0, safe: 0, pop: -9 }));
  }

  /** Itt éled újra a csapat. */
  home(team: number): Vec | undefined { return this.sacks.find((s) => s.team === team); }
  giftOf(p: Player) { return this.list.find((o) => o.carrier === p) ?? null; }
  private at(s: Vec, p: Player) { return p.alive && Math.abs(p.x - s.x) < SACK.DX && p.y > s.y - SACK.DY && p.y < s.y + 0.4; }
  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }

  update(dt: number) {
    const g = this.g, w = g.world;
    if (g.time >= this.nextAt) {
      this.nextAt = g.time + EVERY;
      if (this.list.filter((o) => !o.carrier).length < Math.max(2, g.players.length)) {
        const q = spot(g, this.sacks, (p) => Math.min(4, ...this.sacks.map((s) => Math.hypot(s.x - p.x, s.y - p.y))) + Math.min(3, ...this.list.map((o) => Math.abs(o.x - p.x))) + Math.random() * 3, 20);
        this.list.push({ x: q.x, y: -0.6, vx: 0, vy: FALL, sky: true, carrier: null, landed: Infinity, from: null, lostAt: 0, stolen: null });
      }
    }
    for (const { p } of g.players) {
      const o = this.giftOf(p);
      // Meglökve, elgáncsolva, eltalálva vagy kiesve elejti
      if (o && (!p.alive || p.down > 0 || p.jolts !== this.jolts.get(p))) this.drop(p, o);
      const has = !!this.giftOf(p);
      p.speed = has ? SPEED : 1;
      p.carry = has ? { x: p.facing * 0.3 * p.mods.scale, y: -0.62 * p.mods.scale, two: true } : null;
    }
    this.list = this.list.filter((o) => this.move(o, w, dt));
    for (const o of this.list) {
      if (o.carrier) continue;
      const s = g.players.find(({ p }) => p.alive && !this.giftOf(p) && p.down <= 0 && Math.abs(p.x - o.x) < TOUCH && o.y > p.y - p.height - 0.35 && o.y < p.y + 0.4 && (o.from !== p || g.time - o.lostAt > AGAIN));
      if (s) { this.take(o, s.p); s.src.rumble?.(0.3, 0.5, 100); }
    }
    for (const s of this.sacks) this.sack(s, dt);
  }

  private take(o: Gift, p: Player) {
    o.carrier = p; o.sky = false;
    this.jolts.set(p, p.jolts);
    this.g.effects.push(new Sparks(p.x, p.y - 0.6, BOX, 8, 4, 0.3));
    sfx.pickup(this.pan(p.x));
  }

  private drop(p: Player, o: Gift) {
    const g = this.g;
    Object.assign(o, { carrier: null, from: p, lostAt: g.time, landed: Infinity, x: p.x, y: p.y - 0.6, vx: p.vx * 0.25 + (Math.random() - 0.5) * 3, vy: -7 });
    p.carry = null;
    if (p.alive) g.effects.push(new FloatText('Elejtette!', p.x, p.y - 1.6, p.color));
  }

  /** Esés, földet érés; false, ha eltűnt (kiesett, lávába esett, vagy senkinek sem kellett). */
  private move(o: Gift, w: World, dt: number) {
    const g = this.g;
    if (o.carrier) { o.x = o.carrier.x; o.y = o.carrier.y - 0.4; return true; }
    if (g.lava && o.y > g.lava.y) { sfx.sizzle(this.pan(o.x)); return false; }
    if (o.landed < Infinity) return g.time - o.landed < STALE;
    if (!o.sky) o.vy = Math.min(15, o.vy + GRAV * dt);
    const y1 = o.y + o.vy * dt;
    o.x = Math.max(0.3, Math.min(w.W - 0.3, o.x + o.vx * dt));
    if (o.vy > 0) for (const s of w.segs) {
      if (!s.walkable || o.x < Math.min(s.ax, s.bx) || o.x > Math.max(s.ax, s.bx)) continue;
      const y = World.yAt(s, o.x);
      if (o.y > y + 0.01 || y1 < y) continue;
      o.y = y; o.vx = 0; o.sky = false; o.landed = g.time;
      sfx.land(this.pan(o.x));
      return true;
    }
    o.y = y1;
    return o.y < w.H + 1;
  }

  /** Egy zsák: a gazdája beleteszi, amit hozott; más, ha nincs nála semmi, egy kis idő alatt kivesz belőle egyet. */
  private sack(s: Sack, dt: number) {
    const g = this.g, n = g.scores.get(s.team) ?? 0;
    for (const { p, src } of g.players) {
      const o = this.giftOf(p);
      if (!o || p.team !== s.team || !this.at(s, p)) continue;
      this.list.splice(this.list.indexOf(o), 1);
      p.carry = null; p.act(joy(p));
      g.addScore(s.team, 1);
      s.pop = g.time;
      g.lastScore = { t: g.time, x: s.x, y: s.y - 0.5 };
      if (o.stolen !== null && o.stolen !== s.team) g.plays.push(modePlay(g, 'gift', s.x, s.y - 0.5, p));
      g.effects.push(new FloatText('+1', s.x, s.y - 1.6, p.color), new Ring(s.x, s.y - 0.5, p.color), new Sparks(s.x, s.y - 0.8, BOX, 16, 6, 0.4));
      sfx.score(this.pan(s.x));
      src.rumble?.(0.5, 0.6, 180);
    }
    const thief = n >= 1 && g.time > s.safe ? g.players.find(({ p }) => p.team !== s.team && p.down <= 0 && p.invuln <= 0 && !this.giftOf(p) && this.at(s, p))?.p ?? null : null;
    if (thief !== s.thief) { s.thief = thief; s.k = 0; }
    if (!thief || (s.k += dt / STEAL) < 1) return;
    const o: Gift = { x: s.x, y: s.y, vx: 0, vy: 0, sky: false, carrier: null, landed: Infinity, from: null, lostAt: 0, stolen: s.team };
    this.list.push(o);
    this.take(o, thief);
    g.addScore(s.team, -1);
    s.safe = g.time + GUARD; s.thief = null; s.k = 0; s.pop = g.time;
    g.effects.push(new FloatText('Ellopta!', thief.x, thief.y - 1.6, thief.color));
    for (const { p, src } of g.players) if (p.team === s.team) src.rumble?.(0.6, 0.3, 200);
  }

  /** A gépi játékos célja: haza az ajándékkal; különben a legkedvezőbb ajándék, a közeli vivő, vagy egy teli zsák. */
  goalFor(p: Player): Vec | null {
    const g = this.g, d = (o: Vec) => Math.hypot(o.x - p.x, (o.y - p.y) * 1.4);
    if (this.giftOf(p)) return this.home(p.team)!;
    const free = g.players.map((s) => s.p).filter((q) => q !== p && q.alive && !this.giftOf(q));
    let best: Vec | null = null, bs = Infinity;
    const see = (o: Vec, cost: number) => { if (cost < bs) { bs = cost; best = o; } };
    for (const o of this.list) {
      if (o.carrier) { if (o.carrier.team !== p.team) see(o.carrier, d(o.carrier) + 2); continue; }
      const floor = o.sky ? { x: o.x, y: this.floor(o) } : o;
      see(floor, d(floor) + (free.some((q) => Math.hypot(q.x - o.x, (q.y - floor.y) * 1.4) < d(floor) - 0.5) ? 4 : 0));
    }
    for (const s of this.sacks) if (s.team !== p.team && g.time > s.safe && (g.scores.get(s.team) ?? 0) >= 1) see(s, d(s) + 4);
    return best;
  }
  /** Hová esik le az égből jövő ajándék. */
  private floor(o: Gift) { return Math.min(...this.g.world.segs.filter((s) => s.walkable && o.x >= Math.min(s.ax, s.bx) && o.x <= Math.max(s.ax, s.bx)).map((s) => World.yAt(s, o.x)).filter((y) => y > o.y - 0.1), this.g.world.H); }

  /** A zsákok és a szabad ajándékok (a játékosok mögött). */
  draw(ctx: CanvasRenderingContext2D, s: number, time: number) {
    for (const o of this.sacks) {
      const n = Math.max(0, this.g.scores.get(o.team) ?? 0), c = this.g.teamColor(o.team), pop = Math.max(0, 1 - (time - o.pop) * 4);
      const r = (0.36 + 0.22 * Math.min(1, n / this.g.goal) + 0.07 * pop) * s, x = o.x * s, y = o.y * s;
      ctx.save();
      // Ha van benne, a tetején kilátszik egy ajándék
      if (n >= 1) box(ctx, x + r * 0.25, y - r * 2.05, 0.26 * s, 0.35, s);
      strokeStyle(ctx, c, s, 1);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.45, y - r * 1.75);
      ctx.quadraticCurveTo(x - r * 1.35, y - r * 0.9, x - r * 0.85, y);
      ctx.lineTo(x + r * 0.85, y);
      ctx.quadraticCurveTo(x + r * 1.35, y - r * 0.9, x + r * 0.45, y - r * 1.75);
      ctx.closePath();
      ctx.fillStyle = '#000'; ctx.globalAlpha = 0.75; ctx.fill();
      ctx.fillStyle = c; ctx.globalAlpha = 0.3; ctx.fill();
      ctx.globalAlpha = 1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - r * 0.62, y - r * 1.5); ctx.lineTo(x + r * 0.62, y - r * 1.5); ctx.stroke();   // kötél a szájánál
      ctx.fillStyle = '#fff'; ctx.shadowBlur = 0; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.round(r * 0.95)}px system-ui, sans-serif`;
      ctx.fillText(String(n), x, y - r * 0.68);
      if (o.thief) {
        // Lopás: a tolvaj színében körbefutó ív
        strokeStyle(ctx, o.thief.color, s * 1.3, 1);
        ctx.beginPath(); ctx.arc(x, y - r * 0.8, r * 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, o.k)); ctx.stroke();
      }
      ctx.restore();
    }
    for (const o of this.list) {
      if (o.carrier || (o.landed < Infinity && time - o.landed > STALE - 3 && Math.floor(time * 8) % 2)) continue;
      const x = o.x * s, y = o.y * s;
      ctx.save();
      if (o.sky) {
        // Kis ejtőernyő
        const sw = Math.sin(time * 3 + o.x) * 0.08 * s;
        strokeStyle(ctx, BOX, s * 0.6, 0.9);
        ctx.beginPath(); ctx.arc(x + sw, y - 0.95 * s, 0.38 * s, Math.PI, 0); ctx.closePath();
        for (const k of [-0.38, 0, 0.38]) { ctx.moveTo(x + sw + k * s, y - 0.95 * s); ctx.lineTo(x, y - 0.42 * s); }
        ctx.stroke();
      }
      box(ctx, x, y, 0.42 * s, 0, s);
      ctx.restore();
    }
  }

  /** Az ajándék a vivője kezében (a játékosok előtt). */
  drawHeld(ctx: CanvasRenderingContext2D, s: number) {
    for (const o of this.list) {
      const p = o.carrier;
      if (p?.carry && p.dance <= 0) box(ctx, (p.x + p.carry.x) * s, (p.y + p.carry.y + 0.17) * s, 0.36 * s, 0, s);
    }
  }
}

/** Ajándékdoboz szalaggal és masnival; (x, y) az alja közepe, w a szélessége, a a dőlése. */
function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, a: number, s: number) {
  const h = w * 0.85;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(a);
  ctx.globalAlpha = 1; ctx.shadowColor = BOX; ctx.shadowBlur = 0.15 * s;
  ctx.fillStyle = BOX; ctx.fillRect(-w / 2, -h, w, h);
  ctx.shadowBlur = 0; ctx.fillStyle = RIBBON;
  ctx.fillRect(-w * 0.09, -h, w * 0.18, h); ctx.fillRect(-w / 2, -h * 0.62, w, h * 0.18);
  ctx.strokeStyle = RIBBON; ctx.lineWidth = Math.max(1.5, w * 0.1); ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const d of [-1, 1]) { ctx.moveTo(0, -h); ctx.quadraticCurveTo(d * w * 0.12, -h - w * 0.36, d * w * 0.34, -h - w * 0.26); ctx.quadraticCurveTo(d * w * 0.36, -h - w * 0.06, 0, -h); }
  ctx.stroke();
  ctx.restore();
}
