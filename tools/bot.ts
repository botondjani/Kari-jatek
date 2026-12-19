/**
 * Gépi játékos a kiegyensúlyozáshoz (csak szimuláció, a játékban nincs).
 * Mozgás: néhány lehetséges terv (irány × ugrás) előre-szimulálása a játék saját fizikájával,
 * a legjobb, ami nem visz halálba. Harc: célzás, lövés, lökés.
 */
import type { Game } from '../src/game';
import { type Controls, type InputSource, NO_CONTROLS } from '../src/input';
import type { Player } from '../src/player';
import { crossT } from '../src/pointphys';
import { World } from '../src/world';
import { ctrl, DT, type Edge, navFor, type Plan, segAt, segBelow, simulate } from '../src/nav';

export class Bot implements InputSource {
  game: Game | null = null;
  p!: Player;
  private c: Controls = { ...NO_CONTROLS };
  private plan: Plan = { dir: 0, jump: false, commit: false, drop: false };
  private planT = 0;
  private nextThink = 0;
  goal: [number, number] = [0, 0];

  constructor(readonly id: string, private skill = 0.8) {}

  attach(g: Game) { this.game = g; this.p = g.players.find((s) => s.src === this)!.p; }
  active() { return true; }

  read(): Controls {
    const g = this.game;
    if (!g || !this.p.alive) return NO_CONTROLS;
    if (g.time >= this.nextThink) { this.think(); this.nextThink = g.time + 0.08 + Math.random() * 0.15 * (1.4 - this.skill); }
    const m = ctrl(this.plan, this.planT, this.p);
    this.planT += DT;
    return { ...this.c, ...m };
  }

  private think() {
    const g = this.game!, p = this.p, w = g.world, c = this.c;
    c.slide = false; c.fire = false; c.aimX = 0; c.aimY = 0;

    const enemies = g.players.map((s) => s.p).filter((q) => q.alive && g.isEnemy(p, q));
    const dist = (x: number, y: number) => Math.hypot(x - p.x, (y - p.y) * 1.4);
    enemies.sort((a, b) => dist(a.x, a.y) - dist(b.x, b.y));
    const enemy = enemies[0] ?? null;

    // Cél: ellenfél (fegyvertől függő távolságban) vagy láda; gránát elől menekül
    let gx = p.x, gy = p.y;
    if (enemy) {
      const keep = p.weapon === 'pistol' || p.weapon === 'laser' || p.weapon === 'snowball' ? 5 : p.weapon === 'grenade' ? 6 : p.weapon === 'boomerang' ? 4 : p.weapon === 'hook' ? 5 : p.weapon === 'shotgun' ? 2 : 0;
      gx = enemy.x + Math.sign(p.x - enemy.x || 1) * keep; gy = enemy.y;
    }
    // Játékmód célja: király-zóna, zászló
    const carrying = g.flags.find((f) => f.carrier === p);
    const own = g.flags.find((f) => f.team === p.team);
    const obj = g.hill ? { x: g.hill.x, y: g.hill.y }
      : carrying ? own!.home
      : own && own.carrier ? { x: own.carrier.x, y: own.carrier.y }
      : g.flags.filter((f) => f.team !== p.team).sort((a, b) => dist(a.x, a.y) - dist(b.x, b.y))[0] ?? null;
    if (obj && !(enemy && dist(enemy.x, enemy.y) < 2.5 && !carrying)) { gx = obj.x; gy = obj.y; }
    const crate = g.crates.filter((k) => !k.gone && k.age > 0).sort((a, b) => dist(a.cx, a.y) - dist(b.cx, b.y))[0];
    if (crate && !carrying && (!p.weapon || !enemy || dist(crate.cx, crate.y) < dist(gx, gy) * 0.7)) { gx = crate.cx; gy = crate.y; }
    // Láva: a cél a láva fölött legyen
    if (g.lava && gy > g.lava.y - 1.5) [gx, gy] = this.aboveLava(g.lava.y - 1.5);
    const danger = g.grenades.find((n) => Math.hypot(n.x - p.x, n.y - (p.y - 0.5)) < 3.5 && n.fuse < 1.3);
    if (danger) { gx = p.x + Math.sign(p.x - danger.x || 1) * 5; gy = p.y; }
    const z = g.zone ?? [0, w.W];
    gx = Math.max(z[0] + 0.8, Math.min(z[1] - 0.8, gx));

    this.goal = [gx, gy];
    this.navigate(gx, gy);

    if (!enemy || enemy.invuln > 0) return;
    const ex = enemy.x - p.x, ey = (enemy.y - 0.6) - (p.y - 0.7), d = Math.hypot(ex, ey);
    if (Math.abs(ex) < 1.0 && Math.abs(enemy.y - p.y) < 0.8 && Math.random() < 0.5 * this.skill + 0.2) {
      // Lökéshez az ellenfél felé kell nézni
      if (Math.sign(ex) !== p.facing) this.plan = { ...this.plan, dir: Math.sign(ex) };
      else if (!p.weapon) c.fire = true;
    }
    // Becsúszás: közeli, egy szinten lévő ellenfél felé
    if (Math.abs(ex) > 1 && Math.abs(ex) < 3 && Math.abs(enemy.y - p.y) < 0.3 && Math.sign(ex) === p.facing && Math.random() < 0.15 * this.skill) c.slide = true;
    if (!p.weapon) return;
    const los = clear(w, p.x, p.y - 0.7, enemy.x, enemy.y - 0.6);
    // Előretartás: hova ér az ellenfél, mire odaér a lövedék
    const lead = p.weapon === 'pistol' ? d / 32 : p.weapon === 'snowball' ? d / 17 : p.weapon === 'boomerang' ? d / 15 : 0;
    let ax = ex + enemy.vx * lead * this.skill, ay = ey;
    if (p.weapon === 'snowball') ay -= 0.024 * ax * ax;
    if (p.weapon === 'grenade') [ax, ay] = ballistic(ax, ey, 12, 30);
    if (p.weapon === 'meteor' || p.weapon === 'storm' || p.weapon === 'hole') [ax, ay] = ballistic(ax, ey, 13, 25);
    const ang = Math.atan2(ay, ax) + (Math.random() - 0.5) * 0.7 * (1.1 - this.skill);
    c.aimX = Math.cos(ang); c.aimY = Math.sin(ang);
    switch (p.weapon) {
      case 'pistol': c.fire = los && d < 16; break;
      case 'shotgun': c.fire = los && d < 4.5; break;
      case 'sword': c.fire = d < 1.3; break;
      case 'snowball': c.fire = los && d < 10; break;
      case 'grenade': c.fire = d > 2.5 && d < 10; break;
      case 'boomerang': c.fire = los && d < 7; break;
      case 'glove': c.fire = d < 1.2; break;
      case 'laser': c.fire = los && d < 18; break;
      // Különleges fegyver: az ellenfél felé dobja (ő maga nem sérül)
      case 'meteor': case 'storm': case 'hole': c.fire = d > 3 && d < 10; break;
      case 'hook': c.fire = los && d > 2 && d < 8; break;
      // Mászóhorog: ha az ellenfél fölötte van, felhúzza magát hozzá
      case 'grapple': c.fire = enemy.y < p.y - 2 && Math.abs(ex) < 6; break;
      // Banánhéj: célzás nélkül (a futás iránya szerint maga mögé ejti), ha üldözik
      case 'banana': c.fire = d < 5 && Math.random() < 0.3; c.aimX = c.aimY = 0; break;
      case 'hammer': c.fire = d < 1.2 || (p.grounded && enemy.grounded && Math.abs(enemy.y - p.y) < 0.4 && Math.abs(ex) < 2.2) || (!p.grounded && Math.abs(ex) < 1.5 && enemy.y > p.y + 0.5); break;
    }
  }

  private edge: Edge | null = null;

  /** Útvonal: a platformgráf szerint a következő elrugaszkodási pontig, ott a kiszámolt ugrás. */
  private navigate(gx: number, gy: number) {
    const p = this.p, w = this.game!.world, nav = navFor(w);
    if (!p.grounded) {
      // Levegőben: a megkezdett ugrás célja felé kormányoz
      if (this.edge) { const s = w.segs[this.edge.to]; return this.choosePlan(this.edge.lx, Math.min(s.ay, s.by), this.edge.to); }
      return this.choosePlan(gx, gy);
    }
    this.edge = null;
    const cur = segAt(w, p.x, p.y), goal = segBelow(w, gx, gy);
    const e = cur >= 0 && goal >= 0 && cur !== goal ? nav.next(cur, goal, p.x) : null;
    if (!e) return this.choosePlan(gx, gy);
    if (Math.abs(p.x - e.x) > 0.3) return this.choosePlan(e.x, World.yAt(w.segs[cur], e.x), cur, true);
    const o = simulate(p, e.plan, w);
    if (!o.dead && o.seg === e.to) { this.edge = e; this.plan = e.plan; this.planT = 0; return; }
    // Túl gyors: fékez, és a következő gondolkodásnál újra próbálja
    this.plan = { dir: 0, jump: false, commit: false, drop: false }; this.planT = 0;
  }

  /** A legközelebbi járható pont a megadott magasság fölött (ha nincs ilyen, a legmagasabb). */
  private aboveLava(maxY: number): [number, number] {
    const p = this.p;
    let best: [number, number] = [p.x, -Infinity], bd = Infinity, top: [number, number] = [p.x, Infinity];
    for (const s of this.game!.world.segs) {
      if (!s.walkable) continue;
      const lo = Math.min(s.ax, s.bx) + 0.3, hi = Math.max(s.ax, s.bx) - 0.3, x = Math.max(lo, Math.min(hi, p.x)), y = World.yAt(s, x);
      if (y < top[1]) top = [x, y];
      const d = Math.hypot(x - p.x, y - p.y);
      if (y < maxY && d < bd) { bd = d; best = [x, y]; }
    }
    return bd < Infinity ? best : top;
  }

  private choosePlan(gx: number, gy: number, wantSeg = -1, walkOnly = false) {
    const p = this.p, w = this.game!.world;
    const plans: Plan[] = [];
    for (const dir of [-1, 0, 1]) for (const jump of walkOnly ? [false] : [false, true]) for (const commit of dir ? [false, true] : [false]) plans.push({ dir, jump, commit, drop: false });
    if (p.grounded) plans.push({ dir: -1, jump: false, commit: false, drop: false, dur: 0.1 }, { dir: 1, jump: false, commit: false, drop: false, dur: 0.1 });
    if (p.grounded && p.groundOneway && !walkOnly) plans.push({ dir: 0, jump: true, commit: false, drop: true });
    let best = this.plan, bestScore = Infinity, bestDeath = -1, fallback = this.plan;
    for (const pl of plans) {
      const o = simulate(p, pl, w);
      const z = this.game!.zone;
      if (z && (o.x < z[0] + 0.3 || o.x > z[1] - 0.3)) o.dead = true;
      if (this.game!.lava && o.y > this.game!.lava.y - 0.2) o.dead = true;
      if (o.dead) { if (o.t > bestDeath) { bestDeath = o.t; fallback = pl; } continue; }
      if (walkOnly && o.seg !== wantSeg) continue;
      let s = (wantSeg >= 0 && o.seg === wantSeg ? -3 : 0) + Math.abs(o.x - gx) + 1.5 * Math.abs(o.y - gy) + (o.grounded ? 0 : 3) + (pl.jump ? 0.15 : 0) + o.t * 0.3;
      if (pl.dir === this.plan.dir && pl.jump === this.plan.jump) s -= 0.25;   // ne kapkodjon
      if (s < bestScore) { bestScore = s; best = pl; }
    }
    if (bestScore === Infinity) best = fallback;
    this.plan = best; this.planT = 0;
  }
}

function clear(w: World, x0: number, y0: number, x1: number, y1: number) {
  return !w.segs.some((s) => s.kind === 'solid' && crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by) !== null);
}

/** Dobási irány adott sebességgel és gravitációval (lapos ív); ha nem éri el, 45°. */
function ballistic(dx: number, dy: number, v: number, g: number): [number, number] {
  const x = Math.abs(dx), y = -dy;
  const disc = v ** 4 - g * (g * x * x + 2 * y * v * v);
  const th = disc < 0 ? Math.PI / 4 : Math.atan((v * v - Math.sqrt(disc)) / (g * x || 1e-6));
  return [Math.sign(dx || 1) * Math.cos(th), -Math.sin(th)];
}
