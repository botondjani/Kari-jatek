/**
 * Gépi játékos: a Hordák robotjai és a kiegyensúlyozó szimuláció.
 * Mozgás: néhány lehetséges terv (irány × ugrás) előre-szimulálása a játék saját fizikájával,
 * a legjobb, ami nem visz halálba. Harc: csak rálátással és lőtávon belül lő, reakcióidővel,
 * rövid sorozatokban, a célzási hibája egy-egy sorozaton belül állandó (nem szór).
 */
import type { Game } from './game';
import { type Controls, type InputSource, NO_CONTROLS } from './input';
import type { Player } from './player';
import type { WeaponKind } from './weapons';
import { crossT } from './pointphys';
import { World } from './world';
import { ctrl, DT, type Edge, navFor, type Plan, type PlanState, segAt, segBelow, simulate, PLANS } from './nav';

export class Bot implements InputSource {
  game: Game | null = null;
  p!: Player;
  private c: Controls = { ...NO_CONTROLS };
  private plan: Plan = { dir: 0, jump: false, commit: false, drop: false };
  private st: PlanState = { side: 0 };
  private stPlan: Plan | null = null;
  private planT = 0;
  private nextThink = 0;
  goal: [number, number] = [0, 0];
  /** Saját játékcél (a Hordák robotjainak): hova menjen; null: csak harcol. Ha nincs megadva, a játékmód szerint. */
  objective?: (carrying: boolean) => { x: number; y: number } | null;
  /** Akit éppen üldöz (a robotok ebből osztják el egymás között a célpontokat). */
  target: Player | null = null;
  /** Mióta látja folyamatosan a célpontot (reakcióidő), a célzási hiba és mikor sorsol újat. */
  private seenAt = Infinity;
  private err = 0;
  private errUntil = 0;
  /** Sorozat: hány lövés ment el, meddig pihen; a lőszer változásából számolja. */
  private shots = 0;
  private restUntil = 0;
  private lastAmmo = 0;
  private react: number;
  /** Célzási hiba a célpontnál, egységben (a távolságtól független, így messzire is lehet találni). */
  private spread: number;

  /** Mióta áll egy helyben (a hely és az idő), és hova sétál, ha már túl régóta. */
  private rest = { x: 0, y: 0, at: 0 };
  private roam = { x: 0, y: 0, until: 0 };

  /** skill 0..1; crates: keresi-e a ládákat (a Hordák robotjai nem). */
  constructor(readonly id: string, private skill = 0.8, private crates = true) {
    this.react = this.spread = 0;
    this.setSkill(skill);
  }

  setSkill(skill: number) {
    this.skill = skill;
    this.react = 0.5 - 0.35 * skill;
    this.spread = 0.1 + 1.1 * (1 - skill);
  }

  /** Új meccshez kapcsolódik (a menüben felvett robot-játékos minden körben újra): az előző kör állapota törlődik. */
  attach(g: Game) {
    this.game = g; this.p = g.players.find((s) => s.src === this)!.p;
    this.c = { ...NO_CONTROLS }; this.plan = { dir: 0, jump: false, commit: false, drop: false }; this.planT = 0; this.nextThink = 0;
    this.target = null; this.seenAt = Infinity; this.errUntil = 0; this.shots = 0; this.restUntil = 0; this.lastAmmo = 0; this.edge = null;
    this.rest = { x: 0, y: 0, at: 0 }; this.roam.until = 0;
  }
  active() { return true; }

  read(): Controls {
    const g = this.game;
    if (!g || !this.p.alive) { this.target = null; return NO_CONTROLS; }
    // Sorozat számolása: elfogyott egy lövés
    if (this.p.weapon && this.p.ammo < this.lastAmmo && ++this.shots >= (BURST[this.p.weapon] ?? Infinity)) {
      this.shots = 0; this.restUntil = g.time + (0.35 + Math.random() * 0.5) * (1.4 - this.skill);
    }
    this.lastAmmo = this.p.weapon ? this.p.ammo : 0;
    if (g.time >= this.nextThink) { this.think(); this.nextThink = g.time + 0.08 + Math.random() * 0.15 * (1.4 - this.skill); }
    const t = this.target;
    if (t?.alive && this.p.weapon && this.p.weapon !== 'banana' && (this.c.aimX || this.c.aimY)) this.aim(t);
    if (this.planT === 0 || this.plan !== this.stPlan) { this.st = { side: 0 }; this.stPlan = this.plan; }
    const m = ctrl(this.plan, this.planT, this.p, this.st);
    this.planT += DT;
    return { ...this.c, ...m };
  }

  private think() {
    const g = this.game!, p = this.p, w = g.world, c = this.c;
    c.slide = false; c.fire = false; c.aimX = 0; c.aimY = 0;

    const dist = (x: number, y: number) => Math.hypot(x - p.x, (y - p.y) * 1.4);
    const enemy = this.pickTarget(dist);

    // Cél: ellenfél (fegyvertől függő távolságban) vagy láda; gránát elől menekül
    let gx = p.x, gy = p.y;
    if (enemy) {
      // Lőfegyverrel távolságot tart, de csak ha onnan látja is (különben közelebb megy)
      const keep = !clear(w, p.x, p.y - 0.7, enemy.x, enemy.y - 0.6) ? 0 : p.weapon === 'pistol' || p.weapon === 'laser' || p.weapon === 'snowball' ? 5 : p.weapon === 'grenade' ? 6 : p.weapon === 'boomerang' ? 4 : p.weapon === 'hook' ? 5 : p.weapon === 'shotgun' ? 2 : 0;
      gx = enemy.x + Math.sign(p.x - enemy.x || 1) * keep; gy = enemy.y;
    }
    // Játékmód célja: király-zóna, zászló
    const carrying = g.flags.find((f) => f.carrier === p);
    const own = g.flags.find((f) => f.team === p.team);
    // Szimulációban a gépi játékos is feléleszti a kiesett társát (a robotok ezt nem ismerik)
    const down = !p.robot && g.horde?.downs.slice().sort((a, b) => dist(a.x, a.y) - dist(b.x, b.y))[0];
    const obj = this.objective ? this.objective(!!carrying)
      : down ? down
      : g.stars ? g.stars.target
      : g.potato ? g.potato.goalFor(p)
      : g.hoops ? g.hoops.goalFor(p)
      : g.soccer ? g.soccer.goalFor(p)
      : g.paint ? g.paint.goalFor(p)
      : g.hill ? { x: g.hill.x, y: g.hill.y }
      : carrying ? own!.home
      : own && own.carrier ? { x: own.carrier.x, y: own.carrier.y }
      : g.flags.filter((f) => f.team !== p.team).sort((a, b) => dist(a.x, a.y) - dist(b.x, b.y))[0]
      // Csak saját zászló van (Zászlóvédés): őrzi, vagy visszaviszi
      ?? (own ? { x: own.x, y: own.y } : null);
    // Forró krumpliban, fociban, festésben és a kosárlabdával a kézben mindig a cél számít, nem a közeli ellenfél
    if (obj && (g.potato || g.soccer || g.paint || g.hoops?.holder === p || !(enemy && dist(enemy.x, enemy.y) < 2.5 && !carrying))) { gx = obj.x; gy = obj.y; }
    const crate = g.crates.filter((k) => !k.gone && k.age > 0).sort((a, b) => dist(a.cx, a.y) - dist(b.cx, b.y))[0];
    if (crate && this.crates && !carrying && (!p.weapon || !enemy || dist(crate.cx, crate.y) < dist(gx, gy) * 0.7)) { gx = crate.cx; gy = crate.y; }
    [gx, gy] = this.keepMoving(gx, gy);
    // Láva: a cél a láva fölött legyen
    if (g.lava && gy > g.lava.y - 1.5) [gx, gy] = this.aboveLava(g.lava.y - 1.5);
    const danger = g.grenades.find((n) => Math.hypot(n.x - p.x, n.y - (p.y - 0.5)) < 3.5 && n.fuse < 1.3);
    if (danger) { gx = p.x + Math.sign(p.x - danger.x || 1) * 5; gy = p.y; }
    const z = g.zone ?? [0, w.W];
    gx = Math.max(z[0] + 0.8, Math.min(z[1] - 0.8, gx));

    this.goal = [gx, gy];
    this.navigate(gx, gy);
    // Kosárlabda: a palánk közelében dob
    if (g.hoops?.holder === p) c.fire = g.hoops.shotFor(p);
    // Foci: rúgás, ha a labda előtte van, és a kapu felé néz
    if (g.soccer?.shotFor(p)) { c.fire = true; return; }

    if (!enemy || enemy.invuln > 0) { this.seenAt = Infinity; return; }
    const ex = enemy.x - p.x, ey = (enemy.y - 0.6) - (p.y - 0.7), d = Math.hypot(ex, ey);
    if (Math.abs(ex) < 1.0 && Math.abs(enemy.y - p.y) < 0.8 && Math.random() < 0.5 * this.skill + 0.2) {
      // Lökéshez az ellenfél felé kell nézni (ha pont egy helyen állnak, a mostani irányba lök)
      const to = Math.abs(ex) < 0.1 ? p.facing : Math.sign(ex);
      if (to !== p.facing) this.plan = { ...this.plan, dir: to };
      else if (!p.weapon && enemy.shield <= 0 && g.hoops?.holder !== p) c.fire = true;
    }
    // Becsúszás: közeli, egy szinten lévő ellenfél felé
    if (Math.abs(ex) > 1 && Math.abs(ex) < 3 && Math.abs(enemy.y - p.y) < 0.3 && Math.sign(ex) === p.facing && Math.random() < 0.15 * this.skill) c.slide = true;
    const los = clear(w, p.x, p.y - 0.7, enemy.x, enemy.y - 0.6);
    // Reakcióidő: csak akkor lő, ha már egy ideje látja
    if (!los) this.seenAt = Infinity; else if (this.seenAt === Infinity) this.seenAt = g.time;
    if (!p.weapon) return;
    // Célzási hiba: egy darabig ugyanaz (így a sorozat egy irányba megy, nem szór)
    if (g.time >= this.errUntil) { this.err = (Math.random() - 0.5) * 2 * this.spread; this.errUntil = g.time + 0.6 + Math.random() * 0.6; }
    const reach = this.aim(enemy);
    const ready = g.time - this.seenAt >= this.react && g.time >= this.restUntil;
    // Lövedékkel: ne a pajzsba (visszapattan), és ne a társába
    const shoot = ready && enemy.shield <= 0 && !this.allyInLine(enemy, d);
    switch (p.weapon) {
      case 'pistol': c.fire = shoot && d < 14; break;
      case 'shotgun': c.fire = shoot && d < 4.5; break;
      case 'sword': c.fire = d < 1.3; break;
      case 'snowball': c.fire = shoot && d < 10; break;
      case 'grenade': c.fire = ready && reach && d > 2.5 && d < 10 && !this.allyNear(enemy, 2.6); break;
      case 'boomerang': c.fire = shoot && d < 7; break;
      case 'glove': c.fire = d < 1.2; break;
      case 'laser': c.fire = shoot && d < 18; break;
      // Különleges fegyver: az ellenfél felé dobja (ő maga nem sérül)
      case 'meteor': case 'storm': case 'hole': c.fire = ready && reach && d > 3.5 && d < 10; break;
      case 'hook': c.fire = shoot && d > 2 && d < 8; break;
      // Mászóhorog: ha az ellenfél fölötte van, felhúzza magát hozzá
      case 'grapple': c.fire = enemy.y < p.y - 2 && Math.abs(ex) < 6; break;
      // Banánhéj: célzás nélkül maga mögé ejti, ha mögötte, közel üldözi valaki
      case 'banana': c.fire = d < 3 && Math.sign(ex) === -Math.sign(p.vx) && Math.abs(p.vx) > 2; c.aimX = c.aimY = 0; break;
      case 'hammer': c.fire = d < 1.2 || (p.grounded && enemy.grounded && Math.abs(enemy.y - p.y) < 0.4 && Math.abs(ex) < 2.2) || (!p.grounded && Math.abs(ex) < 1.5 && enemy.y > p.y + 0.5); break;
    }
  }

  /** Ne álldogáljon: ha már jó helyen van, ott járkál; ha elakadt, elindul valahova máshova, és onnan próbálja újra. */
  private keepMoving(gx: number, gy: number): [number, number] {
    const g = this.game!, p = this.p, r = this.rest, now = g.time;
    if (Math.hypot(p.x - r.x, p.y - r.y) > 0.6 || !p.grounded) this.rest = { x: p.x, y: p.y, at: now };
    else if (now - r.at > 0.8 && now > this.roam.until) {
      const there = Math.hypot(gx - p.x, gy - p.y) < 1.2 && now - r.at < 2;
      if (there) {
        const h = g.hill, x = gx + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6);
        this.roam = { x: h ? Math.max(h.x - h.hw + 0.2, Math.min(h.x + h.hw - 0.2, x)) : x, y: gy, until: now + 0.6 };
      } else {
        // A saját vonalán a távolabbi vége felé sétál: onnan új nekifutással próbálja újra
        const i = segAt(g.world, p.x, p.y), s = navFor(g.world).segs[i];
        const near = s && Math.abs(p.x - s.ax) < Math.abs(p.x - s.bx) ? 0 : 1;
        const x = s ? s.ax + (s.bx - s.ax) * Math.abs(near - 0.65 - 0.25 * Math.random()) : 0;
        this.roam = { ...(s ? { x, y: World.yAt(s, x) } : g.world.randomFloorPoint()), until: now + 0.9 };
      }
    }
    return now < this.roam.until ? [this.roam.x, this.roam.y] : [gx, gy];
  }

  /** Célzás a célpontra (minden képkockában frissül, így ugrás közben sem marad el): előretartás, ívelt dobás,
   *  és a sorozatonként állandó célzási hiba. false, ha a dobás nem éri el. */
  private aim(enemy: Player) {
    const p = this.p, c = this.c, ex = enemy.x - p.x, ey = (enemy.y - 0.6) - (p.y - 0.7), d = Math.hypot(ex, ey);
    // Előretartás: hova ér az ellenfél, mire odaér a lövedék
    const lead = p.weapon === 'pistol' ? d / 32 : p.weapon === 'snowball' ? d / 17 : p.weapon === 'boomerang' ? d / 15 : 0;
    let ax = ex + enemy.vx * lead * this.skill, ay = ey, reach = true;
    if (p.weapon === 'snowball') ay -= 0.024 * ax * ax;
    if (p.weapon === 'grenade') [ax, ay, reach] = ballistic(ax, ey, 12, 30);
    if (p.weapon === 'meteor' || p.weapon === 'storm' || p.weapon === 'hole') [ax, ay, reach] = ballistic(ax, ey, 13, 25);
    const ang = Math.atan2(ay, ax) + Math.atan(this.err / Math.max(1, d));
    c.aimX = Math.cos(ang); c.aimY = Math.sin(ang);
    return reach;
  }

  /** Célpont: a legközelebbi elérhető ellenfél, de akit már más robot üldöz, az kevésbé vonzó (szétoszlanak);
   *  a mostanit csak akkor váltja, ha egy másik jóval jobb (ne kapkodjon). */
  private pickTarget(dist: (x: number, y: number) => number): Player | null {
    const g = this.game!, p = this.p;
    const chasers = (q: Player) => g.players.filter((s) => s.src !== this && s.src instanceof Bot && s.src.target === q).length;
    let best: Player | null = null, bs = Infinity, cur = Infinity;
    for (const { p: q } of g.players) {
      if (!q.alive || !g.isEnemy(p, q)) continue;
      const sc = dist(q.x, q.y) + 3 * chasers(q) + (q.invuln > 0 ? 4 : 0) + (q.shield > 0 ? 3 : 0);
      if (q === this.target) cur = sc;
      if (sc < bs) { bs = sc; best = q; }
    }
    if (this.target && cur < bs + 2) best = this.target;
    if (best !== this.target) this.seenAt = Infinity;
    return (this.target = best);
  }

  /** Van-e társa a lövés útjában (az ellenfélnél közelebb). */
  private allyInLine(enemy: Player, d: number) {
    const p = this.p, x0 = p.x, y0 = p.y - 0.7, dx = enemy.x - x0, dy = enemy.y - 0.6 - y0;
    return this.game!.players.some(({ p: q }) => {
      if (q === p || !q.alive || this.game!.isEnemy(p, q)) return false;
      const t = ((q.x - x0) * dx + (q.y - 0.6 - y0) * dy) / (d * d);
      return t > 0 && t < 1 && Math.hypot(x0 + dx * t - q.x, y0 + dy * t - (q.y - 0.6)) < 0.6;
    });
  }

  /** Van-e társa a célpont közelében (gránátnál). */
  private allyNear(enemy: Player, r: number) {
    return this.game!.players.some(({ p: q }) => q !== this.p && q.alive && !this.game!.isEnemy(this.p, q) && Math.hypot(q.x - enemy.x, q.y - enemy.y) < r);
  }

  private edge: Edge | null = null;

  /** Útvonal: a platformgráf szerint a következő elrugaszkodási pontig, ott a kiszámolt ugrás. */
  private navigate(gx: number, gy: number) {
    const p = this.p, w = this.game!.world, nav = navFor(w);
    if (!p.grounded) {
      // Levegőben: a megkezdett ugrás célja felé kormányoz
      if (this.edge?.plan.wall) return;   // falugrás közben nem kormányoz át
      if (this.edge) { const s = nav.segs[this.edge.to]; return this.choosePlan(this.edge.lx, Math.min(s.ay, s.by), this.edge.to); }
      return this.choosePlan(gx, gy);
    }
    this.edge = null;
    const cur = segAt(w, p.x, p.y), goal = segBelow(w, gx, gy);
    const e = cur >= 0 && goal >= 0 && cur !== goal ? nav.next(cur, goal, p.x) : null;
    if (!e) return this.choosePlan(gx, gy);
    if (Math.abs(p.x - e.x) > 0.3) return this.choosePlan(e.x, World.yAt(nav.segs[cur], e.x), cur, true);
    const o = simulate(p, e.plan, w);
    if (!o.dead && o.seg === e.to) { this.edge = e; this.plan = e.plan; this.planT = 0; return; }
    // Innen a gráf ugrása nem jön ki, de egy másik (pl. falugrás) igen?
    const alt = PLANS.find((pl) => { const q = simulate(p, pl, w); return !q.dead && q.seg === e.to; });
    if (alt) { this.edge = { ...e, plan: alt }; this.plan = alt; this.planT = 0; return; }
    // Innen (vagy ezzel a lendülettel) sehogy sem megy: pontosan az elrugaszkodási pontra lép; ha az nem
    // megy, helyben tervez, egyenesen a következő vonalra
    if (Math.abs(p.x - e.x) > 0.05) { this.choosePlan(e.x, World.yAt(nav.segs[cur], e.x), cur, true); if (this.plan.dir) return; }
    const s = nav.segs[e.to];
    this.choosePlan(e.lx, World.yAt(s, e.lx), e.to);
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
    if (p.grounded) for (const dur of walkOnly ? [0.1, 0.04] : [0.1]) plans.push({ dir: -1, jump: false, commit: false, drop: false, dur }, { dir: 1, jump: false, commit: false, drop: false, dur });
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
      if (!walkOnly && pl.dir && pl.dir === this.plan.dir && pl.jump === this.plan.jump) s -= 0.25;   // ne kapkodjon (de egy helyben állni ne ragadjon)
      if (s < bestScore) { bestScore = s; best = pl; }
    }
    if (bestScore === Infinity) best = fallback;
    this.plan = best; this.planT = 0;
  }
}

function clear(w: World, x0: number, y0: number, x1: number, y1: number) {
  return !w.segs.some((s) => s.kind === 'solid' && crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by) !== null);
}

/** Dobási irány adott sebességgel és gravitációval (lapos ív); ha nem éri el, 45° (és false). */
function ballistic(dx: number, dy: number, v: number, g: number): [number, number, boolean] {
  const x = Math.abs(dx), y = -dy;
  const disc = v ** 4 - g * (g * x * x + 2 * y * v * v);
  const th = disc < 0 ? Math.PI / 4 : Math.atan((v * v - Math.sqrt(disc)) / (g * x || 1e-6));
  return [Math.sign(dx || 1) * Math.cos(th), -Math.sin(th), disc >= 0];
}

/** Ennyi lövés után rövid szünetet tart (a többinél nincs szünet). */
const BURST: Partial<Record<WeaponKind, number>> = { pistol: 3, snowball: 3, laser: 1, shotgun: 1, hook: 1 };
