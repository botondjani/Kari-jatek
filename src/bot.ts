/**
 * Gépi játékos: a Hordák robotjai és a kiegyensúlyozó szimuláció.
 * Mozgás: néhány lehetséges terv (irány × ugrás) előre-szimulálása a játék saját fizikájával,
 * a legjobb, ami nem visz halálba. Harc: csak rálátással és lőtávon belül lő, reakcióidővel,
 * rövid sorozatokban, a célzási hibája egy-egy sorozaton belül állandó (nem szór).
 */
import type { Game } from './game';
import { type Controls, type InputSource, NO_CONTROLS } from './input';
import type { Player } from './player';
import { BOLT, COMET, type GoldCrate } from './legend';
import { Rescue } from './rescue';
import { isLegend, type WeaponKind } from './weapons';
import type { Crate } from './crate';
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
  /** A láda, amiért épp megy (a robotok ebből látják, hányan mennek már érte). */
  chasing: Crate | GoldCrate | null = null;
  /** Hol látja a célpontot: a szeme kicsit lemarad a mozgásáról, és a karja is csak véges sebességgel fordul. */
  private seen = { x: 0, y: 0, a: 0, on: null as Player | null };
  /** Mióta van valaki karnyújtásnyira (oda is reakcióidő kell). */
  private closeAt = Infinity;
  /** Mióta látja folyamatosan a célpontot (reakcióidő), a célzási hiba és mikor sorsol újat. */
  private seenAt = Infinity;
  private err = 0;
  private errUntil = 0;
  /** Sorozat: hány lövés van még belőle, meddig nem lő (a Player lövésszámlálójából látja, hogy elment egy). */
  private left = 1;
  private restUntil = 0;
  private count = 0;
  private held: WeaponKind | null = null;
  /** Meddig nem lök és nem csúszik be újra. */
  private shoveAt = 0;
  private slideAt = 0;
  private react: number;
  /** Célzási hiba a célpontnál, egységben, közelről (messzebbre nő). */
  private spread: number;

  /** Mióta áll egy helyben (a hely és az idő), és hova sétál, ha már túl régóta. */
  private rest = { x: 0, y: 0, at: 0 };
  private roam = { x: 0, y: 0, until: 0, /** Hol volt a célja, amikor elindult. */ gx: 0, gy: 0 };
  /** Melyik vonalról melyikre próbál átjutni, mióta; és amelyik nem ment, azt egy darabig kerüli. */
  private leg = { from: -1, to: -1, at: 0 };
  private skip = { from: -1, to: -1, until: 0 };

  /** skill 0..1; crates: keresi-e a ládákat (a Hordák robotjai nem). */
  constructor(readonly id: string, private skill = 0.8, private crates = true) {
    this.react = this.spread = 0;
    this.setSkill(skill);
  }

  setSkill(skill: number) {
    this.skill = skill;
    this.react = 0.8 - 0.45 * skill;
    this.spread = 0.4 + 1.3 * (1 - skill);
  }

  /** Új meccshez kapcsolódik (a menüben felvett robot-játékos minden körben újra): az előző kör állapota törlődik. */
  attach(g: Game) {
    this.game = g; this.p = g.players.find((s) => s.src === this)!.p;
    this.c = { ...NO_CONTROLS }; this.plan = { dir: 0, jump: false, commit: false, drop: false }; this.planT = 0; this.nextThink = 0;
    this.target = null; this.chasing = null; this.seenAt = Infinity; this.errUntil = 0; this.left = 1; this.restUntil = this.shoveAt = this.slideAt = 0; this.count = this.p.shots; this.held = null; this.edge = null;
    this.seen.on = null; this.closeAt = Infinity;
    this.rest = { x: 0, y: 0, at: 0 }; this.roam.until = 0; this.dunkUntil = 0; this.leg.to = -1; this.skip.until = 0; this.downAt = this.lowAt = Infinity;
  }
  active() { return true; }

  read(): Controls {
    const g = this.game;
    if (!g || !this.p.alive) { this.target = this.chasing = null; return NO_CONTROLS; }
    this.trigger(g.time);
    if (g.time >= this.nextThink) { this.think(); this.nextThink = g.time + 0.08 + Math.random() * 0.15 * (1.4 - this.skill); }
    // Ugródeszkán pattan, de nem a terve szerint (vagy az nem sikerült): innen tervezi meg, hová érkezzen
    if (this.p.bounced && !(this.plan.spring && !this.st.side)) this.rebound();
    const t = this.target;
    if (t?.alive && this.p.weapon && this.p.weapon !== 'banana' && (this.c.aimX || this.c.aimY)) this.aim(t);
    if (this.planT === 0 || this.plan !== this.stPlan) { this.st = { side: 0 }; this.stPlan = this.plan; }
    const m = ctrl(this.plan, this.planT, this.p, this.st);
    this.planT += DT;
    return { ...this.c, ...m, fire: this.c.fire && !(this.p.weapon && g.time < this.restUntil) };
  }

  /** Emberi tempó: rövid sorozatok, köztük pihenő; új fegyvernél egy pillanat, míg kézbe áll. */
  private trigger(now: number) {
    const p = this.p, slow = 1.35 - 0.45 * this.skill;
    if (p.shots !== this.count) {
      const T = TRIGGER[this.held ?? 'pistol'], more = --this.left > 0;
      this.restUntil = now + between(more ? T.gap : T.rest) * slow;
      if (!more) this.left = Math.round(between(T.burst));
      this.count = p.shots;
    }
    if (p.weapon === this.held) return;
    this.held = p.weapon;
    if (p.weapon) { this.left = Math.round(between(TRIGGER[p.weapon].burst)); this.restUntil = now + between(DRAW) * slow; }
  }

  private think() {
    const g = this.game!, p = this.p, w = g.world, c = this.c;
    c.slide = false; c.fire = false; c.aimX = 0; c.aimY = 0;

    const dist = (x: number, y: number) => Math.hypot(x - p.x, (y - p.y) * 1.4);
    for (const { p: q } of g.players) if (q.grounded) this.foot.set(q, { x: q.x, y: q.y });
    const enemy = this.pickTarget(dist);

    // Cél: ellenfél (fegyvertől függő távolságban) vagy láda; gránát elől menekül
    let gx = p.x, gy = p.y;
    const legend = isLegend(p.weapon);
    if (enemy) {
      // Lőfegyverrel távolságot tart, de csak ha onnan látja is (különben közelebb megy)
      const keep = !clear(w, p.x, p.y - 0.7, enemy.x, enemy.y - 0.6) ? 0 : p.weapon === 'pistol' || p.weapon === 'laser' || p.weapon === 'snowball' ? 5 : p.weapon === 'grenade' || legend ? 6 : p.weapon === 'boomerang' ? 4 : p.weapon === 'hook' ? 5 : p.weapon === 'shotgun' ? 2 : 0;
      // Ha épp a levegőben van, oda megy, ahonnan elugrott (különben a gödör fölött átugró után a gödörbe vetné magát)
      const at = enemy.grounded ? enemy : this.foot.get(enemy) ?? enemy;
      gx = at.x + Math.sign(p.x - at.x || 1) * keep; gy = at.y;
      // A távolságtartás ne vigye fal mögé, bútor belsejébe
      if (keep && !clear(w, at.x, at.y - 0.5, gx, at.y - 0.5)) gx = at.x;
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
      : g.hoops ? g.hoops.goalFor(p, this.wantDunk)
      : g.soccer ? g.soccer.goalFor(p)
      : g.paint ? g.paint.goalFor(p)
      : g.chairs ? g.chairs.goalFor(p)
      : g.gifts ? g.gifts.goalFor(p)
      : g.freeze ? g.freeze.goalFor(p)
      : g.hill ? { x: g.hill.x, y: g.hill.y }
      : carrying ? own!.home
      : own && own.carrier ? { x: own.carrier.x, y: own.carrier.y }
      : g.flags.filter((f) => f.team !== p.team).sort((a, b) => dist(a.x, a.y) - dist(b.x, b.y))[0]
      // Csak saját zászló van (Zászlóvédés): őrzi, vagy visszaviszi
      ?? (own ? { x: own.x, y: own.y } : null);
    // Ahol a kiütés nem ér pontot (labda, csillag, festés, krumpli), mindig a cél számít, nem a közeli ellenfél
    const peace = !this.objective && !!(g.potato || g.soccer || g.paint || g.hoops || g.stars || g.chairs || g.gifts || g.freeze);
    if (obj && (peace || !(enemy && dist(enemy.x, enemy.y) < 2.5 && !carrying))) { gx = obj.x; gy = obj.y; }
    // Az arany láda mindennél jobban vonzza: már akkor indul, amikor a helikopter leereszti (oda, ahová leér)
    const heli = this.crates && !carrying && !legend && g.heli, gold = heli && heli.state !== 'in' && !heli.crate.taken && this.mayChase(heli.crate, GOLD_CHASERS) ? heli.crate : null;
    // Láda: csak ha nem megy már érte elég, nála közelebbi robot (a többiek harcolnak, vagy másik ládát keresnek)
    const crate = !this.crates || carrying || gold ? undefined : g.crates.filter((k) => !k.gone && k.age > 0 && this.mayChase(k)).sort((a, b) => dist(a.cx, a.y) - dist(b.cx, b.y))[0];
    this.chasing = gold ?? (crate && (!p.weapon || !enemy || dist(crate.cx, crate.y) < dist(gx, gy) * 0.7) ? crate : null);
    if (this.chasing) { gx = this.chasing.cx; gy = this.chasing.y; }
    if (gold) { const nav = navFor(w), i = segBelow(w, gx, gy - 0.2); if (i >= 0) gy = World.yAt(nav.segs[i], gx); }
    [gx, gy] = this.outOfPit(gx, gy, p.x);
    [gx, gy] = this.keepMoving(gx, gy);
    if (!obj) [gx, gy] = this.outOfNook(gx, gy);
    // Láva: a cél a láva fölött legyen
    if (g.lava && gy > g.lava.y - 1.5) [gx, gy] = this.aboveLava(g.lava.y - 1.5);
    const danger = g.grenades.find((n) => Math.hypot(n.x - p.x, n.y - (p.y - 0.5)) < 3.5 && n.fuse < 1.3 - this.react * 0.8);
    if (danger) { gx = p.x + Math.sign(p.x - danger.x || 1) * 5; gy = p.y; }
    // Az óriásmeteor elől elfut; a villám elől, amikor már nem követi, oldalra ugrik (nem mindig veszi észre)
    const comet = g.comets.find((k) => k.owner !== p && Math.hypot(k.tx - p.x, k.ty - p.y) < COMET.R);
    if (comet) { gx = p.x + (Math.sign(p.x - comet.tx) || 1) * 6; gy = p.y; }
    const bolt = g.bolts.find((k) => k.owner !== p && k.t < BOLT.LOCK && Math.abs(k.x - p.x) < 1.2);
    if (bolt && Math.random() < 0.5 * this.skill) { gx = p.x + (Math.sign(p.x - bolt.x) || 1) * 4; gy = p.y; }
    const z = g.zone ?? [0, w.W];
    gx = Math.max(z[0] + 0.8, Math.min(z[1] - 0.8, gx));

    this.goal = [gx, gy];
    this.navigate(gx, gy);
    if (g.time < this.leave.until) return;
    // Kosárlabda: a palánk alól néha zsákol, különben a közelében dob
    if (g.hoops?.holder === p) {
      if (g.time > this.dunkUntil) { this.wantDunk = Math.random() < 0.3 && g.hoops.dunkSpot(p); this.dunkUntil = g.time + 5; }
      const d = g.hoops.dunkFor(p);
      if (d && this.wantDunk) { this.plan = { dir: d, jump: true, commit: false, drop: false, dur: 0.15 }; this.planT = 0; this.edge = null; return; }
      // A dobóhelyén megáll, a kosár felé fordul, és egy pillanat múlva dob
      const to = this.wantDunk ? 0 : g.hoops.shotFor(p);
      if (to) {
        this.plan = { dir: to === p.facing ? 0 : to, jump: false, commit: false, drop: false, dur: 0.05 }; this.planT = 0; this.edge = null;
        c.fire = to === p.facing && Math.abs(p.vx) < 2 && Math.random() < 0.5;
      }
      return;
    }
    // Foci: rúgás, ha a labda előtte van, és a kapu felé néz
    if (g.soccer?.shotFor(p)) { c.fire = true; return; }
    const save = g.soccer?.clearFor(p);
    if (save) { c.aimX = save; c.aimY = -0.9; c.fire = true; return; }

    // Festékbomba: oda dobja, ahol a legtöbbet fest
    if (g.paint?.carrier === p) { const a = g.paint.throwFor(p); if (a) { [c.aimX, c.aimY] = a; c.fire = true; } return; }

    if (!enemy || enemy.invuln > 0) { this.seenAt = Infinity; return; }
    // Itt csak akkor lök vagy csúszik be, ha azzal a célért tesz: a labdásra, a bombás vivőre, vagy aki épp elé vágna
    if (peace && !this.worthHitting(enemy)) return;
    const ex = enemy.x - p.x, ey = (enemy.y - 0.6) - (p.y - 0.7), d = Math.hypot(ex, ey);
    if (d > 1.6) this.closeAt = Infinity; else if (this.closeAt === Infinity) this.closeAt = g.time;
    if (Math.abs(ex) < 1.0 && Math.abs(enemy.y - p.y) < 0.8 && g.time - this.closeAt > this.react * 0.5 && Math.random() < 0.4 * this.skill + 0.15) {
      // Lökéshez az ellenfél felé kell nézni (ha pont egy helyen állnak, a mostani irányba lök)
      const to = Math.abs(ex) < 0.1 ? p.facing : Math.sign(ex);
      if (to !== p.facing) this.plan = { ...this.plan, dir: to };
      else if (!p.weapon && enemy.shield <= 0 && g.hoops?.holder !== p && g.time > this.shoveAt) { c.fire = true; this.shoveAt = g.time + between(SHOVE); }
    }
    // Becsúszás: közeli, egy szinten lévő ellenfél felé
    if (Math.abs(ex) > 1 && Math.abs(ex) < 3 && Math.abs(enemy.y - p.y) < 0.3 && Math.sign(ex) === p.facing && g.time > this.slideAt && Math.random() < 0.15 * this.skill) { c.slide = true; this.slideAt = g.time + between(SLIDE); }
    const los = clear(w, p.x, p.y - 0.7, enemy.x, enemy.y - 0.6);
    // Reakcióidő: csak akkor lő, ha már egy ideje látja
    if (!los) this.seenAt = Infinity; else if (this.seenAt === Infinity) this.seenAt = g.time;
    if (!p.weapon) return;
    // Célzási hiba: egy darabig ugyanaz (így a sorozat egy irányba megy, nem szór)
    if (g.time >= this.errUntil) { this.err = (Math.random() - 0.5) * 2 * this.spread; this.errUntil = g.time + 0.6 + Math.random() * 0.6; }
    const reach = this.aim(enemy);
    // Messzebbre lassabban szánja rá magát
    const ready = g.time - this.seenAt >= this.react + Math.max(0, d - 4) * 0.05 && g.time >= this.restUntil;
    // Lövedékkel: ne a pajzsba (visszapattan), és ne a társába
    const shoot = ready && reach && enemy.shield <= 0 && !this.allyInLine(enemy, d);
    const close = g.time - this.closeAt > this.react * 0.4;
    switch (p.weapon) {
      case 'pistol': c.fire = shoot && d < 11; break;
      case 'shotgun': c.fire = shoot && d < 4.5; break;
      case 'sword': c.fire = close && d < 1.3; break;
      case 'snowball': c.fire = shoot && d < 10; break;
      case 'grenade': c.fire = ready && reach && d > 2.5 && d < 10 && !this.allyNear(enemy, 2.6); break;
      case 'boomerang': c.fire = shoot && d < 7; break;
      case 'glove': c.fire = close && d < 1.2; break;
      case 'laser': c.fire = shoot && d < 13; break;
      // Különleges fegyver: az ellenfél felé dobja (ő maga nem sérül)
      case 'meteor': case 'storm': case 'hole': c.fire = ready && reach && d > 3.5 && d < 10; break;
      case 'hook': c.fire = shoot && d > 2 && d < 8; break;
      // Mászóhorog: ha az ellenfél fölötte van, felhúzza magát hozzá
      case 'grapple': c.fire = enemy.y < p.y - 2 && Math.abs(ex) < 6; break;
      // Banánhéj: célzás nélkül maga mögé ejti, ha mögötte, közel üldözi valaki, vagy ha összeakaszkodtak (utána már lökhet)
      case 'banana': c.fire = d < 3 && Math.sign(ex) === -Math.sign(p.vx) && Math.abs(p.vx) > 2 || (close && d < 1.2 && Math.random() < 0.15); c.aimX = c.aimY = 0; break;
      case 'hammer': c.fire = (close && d < 1.2) || (p.grounded && enemy.grounded && Math.abs(enemy.y - p.y) < 0.4 && ex * p.facing > 0 && Math.abs(ex) < 1.8) || (!p.grounded && Math.abs(ex) < 1.5 && enemy.y > p.y + 0.5); break;
    }
  }

  /** Kosár: zsákolni akar-e ezzel a labdával, és meddig érvényes a döntés. */
  wantDunk = false;
  private dunkUntil = 0;

  /** Mehet-e a ládáért: legfeljebb max közelebbi robot mehet már érte (aki úton van, kis előnnyel, hogy ne kapkodjanak). */
  private mayChase(k: Crate | GoldCrate, max = CHASERS) {
    const d = (b: Bot) => Math.hypot(k.cx - b.p.x, (k.y - b.p.y) * 1.4) - (b.chasing === k ? 2 : 0), mine = d(this);
    return this.game!.players.filter((s) => s.src !== this && s.src instanceof Bot && s.p.alive && s.src.chasing === k && d(s.src) <= mine).length < max;
  }

  /** Pontverseny kiütés nélkül: érdemes-e most meglökni az ellenfelet. */
  private worthHitting(q: Player) {
    const g = this.game!, p = this.p;
    if (g.hoops) return g.hoops.holder === q && Math.random() < 0.25;   // szerelni szabad, de ne azonnal
    if (g.potato) return g.potato.holder === q;
    if (g.soccer) { const b = g.soccer.ball; return !!b && !b.dead && Math.hypot(b.x - q.x, b.y - q.y) < 1 && Math.random() < 0.3; }
    if (g.chairs) return g.chairs.phase === 'stop' ? g.chairs.sits(q) && !g.chairs.firm(q) : Math.random() < 0.05;
    if (g.gifts) return !g.gifts.giftOf(p) && p.dig === null && (!!g.gifts.giftOf(q) || g.gifts.digs(q) === p.team);
    if (g.freeze) return g.freeze.catcher === q || (g.freeze.catcher === p && !g.freeze.frozen.has(q));   // a menekülő ellöki magától a fogót, a fogó lökéssel is fagyaszt
    const t = g.stars?.target;
    return !!t && Math.hypot(t.x - q.x, t.y - q.y) < Math.hypot(t.x - p.x, t.y - p.y) && Math.random() < 0.2;
  }

  /** A két bútor közti mély gödörbe nem megy le rögtön senki után: a peremen várja, amíg kijön; ha ő van lent, pár másodperc után kijön. */
  private outOfPit(gx: number, gy: number, x: number): [number, number] {
    const g = this.game!, p = this.p;
    if (!pits.has(g.world)) pits.set(g.world, new Rescue(g.world, [], 26));
    const pit = pits.get(g.world)!, goal = pit.rim(gx, gy, x), me = pit.rim(p.x, p.y, this.away || (this.away = Math.random() < 0.5 ? -99 : 99));
    if (!me && p.grounded) this.downAt = Infinity; else if (me && this.downAt === Infinity) this.downAt = g.time;
    if (!goal) { this.lowAt = Infinity; return [gx, gy]; }
    if (this.lowAt === Infinity) this.lowAt = g.time;
    // Lent: harcol egy kicsit, aztán a trambulinnal kiugrik; fent: csak akkor megy le, ha a célja már régóta ott van
    const out = me ? (g.time - this.downAt > 2.5 ? me : null) : g.time - this.lowAt < 4 ? goal : null;
    if (!me && !out) this.away = 0;
    return out ? [out.x, out.y] : [gx, gy];
  }
  /** Mióta van lent a gödörben ő, illetve a célja; és merre fog kijönni. */
  private downAt = Infinity;
  private lowAt = Infinity;
  private away = 0;

  /** Keskeny zugban ne lökdösődjön sokáig valakivel: pár másodperc után kimegy egy szomszédos vonalra, és ott folytatja. */
  private outOfNook(gx: number, gy: number): [number, number] {
    const g = this.game!, p = this.p, now = g.time, l = this.leave;
    if (Math.hypot(p.x - this.nook.x, p.y - this.nook.y) > NOOK) this.nook = { x: p.x, y: p.y, at: now };
    else if (now - this.nook.at > 3.5 && now > l.until && p.grounded) {
      const nav = navFor(g.world), i = segAt(g.world, p.x, p.y), s = nav.segs[i];
      if (s && Math.abs(s.bx - s.ax) < NOOK) { const out = nav.edges[i].filter((e) => nav.reachable(e.to).size > 2), e = out[Math.floor(Math.random() * out.length)]; if (e) this.leave = { x: e.lx, y: World.yAt(nav.segs[e.to], e.lx), until: now + 2.5 }; }
    }
    if (now >= l.until || (p.grounded && Math.hypot(l.x - p.x, l.y - p.y) < 0.6)) { l.until = Math.min(l.until, now); return [gx, gy]; }
    return [l.x, l.y];
  }
  private nook = { x: 0, y: 0, at: 0 };
  private leave = { x: 0, y: 0, until: -1 };

  /** Ne álldogáljon: ha már jó helyen van, ott járkál; ha elakadt, elindul valahova máshova, és onnan próbálja újra. */
  private keepMoving(gx: number, gy: number): [number, number] {
    const g = this.game!, p = this.p, r = this.rest, now = g.time;
    if (Math.hypot(p.x - r.x, p.y - r.y) > 0.6 || !p.grounded) this.rest = { x: p.x, y: p.y, at: now };
    else if (now - r.at > 0.8 && now > this.roam.until) {
      const there = Math.hypot(gx - p.x, gy - p.y) < 1.2 && now - r.at < 2;
      if (there) {
        const h = g.hill;
        if (h) this.roam = { x: Math.max(h.x - h.hw + 0.2, Math.min(h.x + h.hw - 0.2, gx + (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.6))), y: gy, until: now + 0.6, gx, gy };
        else this.roam = { ...this.stroll(gx, gy), until: now + 1.8, gx, gy };
      } else {
        // A saját vonalán a távolabbi vége felé sétál: onnan új nekifutással próbálja újra
        const i = segAt(g.world, p.x, p.y), s = navFor(g.world).segs[i];
        const near = s && Math.abs(p.x - s.ax) < Math.abs(p.x - s.bx) ? 0 : 1;
        const x = s ? s.ax + (s.bx - s.ax) * Math.abs(near - 0.65 - 0.25 * Math.random()) : 0;
        this.roam = { ...(s ? { x, y: World.yAt(s, x) } : g.world.randomFloorPoint()), until: now + 0.9, gx, gy };
      }
    }
    const o = this.roam;
    // Ha közben máshová kell mennie, vagy odaért, nem sétál tovább
    if (Math.hypot(gx - o.gx, gy - o.gy) > 1.5 || (p.grounded && Math.hypot(o.x - p.x, o.y - p.y) < 0.4)) o.until = Math.min(o.until, now);
    return now < o.until ? [o.x, o.y] : [gx, gy];
  }

  /** Várakozás közben hová sétáljon: a mostani polc egy távolabbi pontjára, vagy (ha nem a kaput, zászlót őrzi) egy szomszédosra. */
  private stroll(gx: number, gy: number): { x: number; y: number } {
    const g = this.game!, p = this.p, nav = navFor(g.world), i = segAt(g.world, p.x, p.y), s = nav.segs[i];
    if (!s) return { x: gx, y: gy };
    const lo = Math.min(s.ax, s.bx) + 0.3, hi = Math.max(s.ax, s.bx) - 0.3, out: { x: number; y: number }[] = [];
    for (const x of [p.x - 1.4 - Math.random() * 2, p.x + 1.4 + Math.random() * 2]) { const q = Math.max(lo, Math.min(hi, x)); if (Math.abs(q - p.x) > 0.9) out.push({ x: q, y: World.yAt(s, q) }); }
    if (!g.soccer && !g.flags.length) for (const e of nav.edges[i]) if (nav.reachable(e.to).has(i) && Math.hypot(e.lx - p.x, World.yAt(nav.segs[e.to], e.lx) - p.y) < 5 && Math.random() < 0.05) out.push({ x: e.lx, y: World.yAt(nav.segs[e.to], e.lx) });
    return out.length ? out[Math.floor(Math.random() * out.length)] : { x: Math.abs(p.x - lo) > Math.abs(p.x - hi) ? lo : hi, y: gy };
  }

  /** Célzás a célpontra (minden képkockában frissül, így ugrás közben sem marad el): előretartás, ívelt dobás,
   *  és a sorozatonként állandó célzási hiba. false, ha a dobás nem éri el. */
  private aim(enemy: Player): boolean {
    const p = this.p, c = this.c, e = this.seen;
    if (e.on !== enemy) { this.seen = { x: enemy.x, y: enemy.y, a: c.aimX || c.aimY ? Math.atan2(c.aimY, c.aimX) : p.facing > 0 ? 0 : Math.PI, on: enemy }; return this.aim(enemy); }
    // A szeme lemarad: hirtelen irányváltást, ugrást csak késve követ
    const k = 1 - Math.exp(-DT / (0.32 - 0.24 * this.skill));
    e.x += (enemy.x - e.x) * k; e.y += (enemy.y - e.y) * k;
    const ex = e.x - p.x, ey = (e.y - 0.6) - (p.y - 0.7), d = Math.hypot(ex, ey);
    // Előretartás: hova ér az ellenfél, mire odaér a lövedék
    const lead = p.weapon === 'pistol' ? d / 32 : p.weapon === 'snowball' ? d / 17 : p.weapon === 'boomerang' ? d / 15 : 0;
    let ax = ex + enemy.vx * lead * this.skill, ay = ey, reach = true;
    if (p.weapon === 'snowball') ay -= 0.024 * ax * ax;
    if (p.weapon === 'grenade') [ax, ay, reach] = ballistic(ax, ey, 12, 30);
    if (p.weapon === 'meteor' || p.weapon === 'storm' || p.weapon === 'hole') [ax, ay, reach] = ballistic(ax, ey, 13, 25);
    // A hiba a távolsággal nő; a kar véges sebességgel fordul, és amíg nem ért oda, nem lő
    const ang = Math.atan2(ay, ax) + Math.atan((this.err * (0.4 + d / 5)) / Math.max(1, d)), turn = Math.atan2(Math.sin(ang - e.a), Math.cos(ang - e.a)), max = (3 + 8 * this.skill) * DT;
    e.a += Math.max(-max, Math.min(max, turn));
    c.aimX = Math.cos(e.a); c.aimY = Math.sin(e.a);
    return reach && Math.abs(turn) < 0.25;
  }

  /** Célpont: a legközelebbi elérhető ellenfél, de akit már más robot üldöz, az kevésbé vonzó (szétoszlanak);
   *  a mostanit csak akkor váltja, ha egy másik jóval jobb (ne kapkodjon). */
  private pickTarget(dist: (x: number, y: number) => number): Player | null {
    const g = this.game!, p = this.p;
    const chasers = (q: Player) => g.players.filter((s) => s.src !== this && s.src instanceof Bot && s.src.target === q).length;
    // Aki nagyon nyerésre áll, azt kicsit jobban célba veszik (a Hordák robotjai nem)
    const lead = p.robot ? null : g.runaway;
    let best: Player | null = null, bs = Infinity, cur = Infinity;
    for (const { p: q } of g.players) {
      if (!q.alive || !g.isEnemy(p, q)) continue;
      const sc = dist(q.x, q.y) + 3 * chasers(q) + (q.invuln > 0 ? 4 : 0) + (q.shield > 0 ? 3 : 0) - (lead?.team === q.team ? RIVAL * lead.k : 0);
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
  /** Ki hol állt utoljára a földön. */
  private foot = new WeakMap<Player, { x: number; y: number }>();

  /** Útvonal: a platformgráf szerint a következő elrugaszkodási pontig, ott a kiszámolt ugrás. */
  private navigate(gx: number, gy: number) {
    const p = this.p, w = this.game!.world, nav = navFor(w);
    if (!p.grounded) {
      // Levegőben: a megkezdett ugrás célja felé kormányoz
      if (this.edge?.plan.wall || this.edge?.plan.double || (this.edge?.plan.spring && p.vy < 2)) return;   // falugrás, dupla ugrás és felpattanás közben nem kormányoz át
      if (this.edge) { const s = nav.segs[this.edge.to]; return this.choosePlan(this.edge.lx, Math.min(s.ay, s.by), this.edge.to); }
      return this.choosePlan(gx, gy);
    }
    const cur = segAt(w, p.x, p.y), goal = segBelow(w, gx, gy);
    // A megkezdett nekifutást (lelépést) végigviszi: ha közben újratervezne, a szélről folyton visszafordulna
    if (this.edge && this.plan === this.edge.plan && cur === this.edge.from && this.planT < RUNUP) return;
    this.edge = null;
    const now = this.game!.time, k = this.skip;
    const e = cur >= 0 && goal >= 0 && cur !== goal ? nav.next(cur, goal, p.x, now < k.until && k.from === cur ? k.to : -1) ?? nav.next(cur, goal, p.x) : null;
    // Ha egy átugrás sokadszorra sem sikerül, egy ideig más úton megy
    if (e && (this.leg.from !== e.from || this.leg.to !== e.to)) this.leg = { from: e.from, to: e.to, at: now };
    else if (e && now - this.leg.at > 2.5) { this.skip = { from: e.from, to: e.to, until: now + 5 }; this.leg.to = -1; }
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

  /** Felpattant az ugródeszkáról: arra az ívre áll, ahonnan a leggyorsabban ér a céljához (különben helyben pattogna). */
  private rebound() {
    const p = this.p, g = this.game!, w = g.world, nav = navFor(w), [gx, gy] = this.goal, goal = segBelow(w, gx, gy);
    let best = Infinity;
    for (const plan of PLANS) {
      const o = simulate(p, plan, w, 2.5);
      if (o.dead || o.seg < 0 || (g.zone && (o.x < g.zone[0] + 0.3 || o.x > g.zone[1] - 0.3)) || (g.lava && o.y > g.lava.y - 0.2)) continue;
      const c = o.t + (goal < 0 ? Math.abs(o.x - gx) / 6.5 : nav.cost(o.seg, goal, o.x, gx));
      if (c < best) { best = c; this.plan = plan; this.planT = 0; this.edge = { from: -2, to: o.seg, x: p.x, plan, t: o.t, lx: o.x }; }
    }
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

export function clear(w: World, x0: number, y0: number, x1: number, y1: number) {
  return !w.segs.some((s) => s.kind === 'solid' && crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by) !== null);
}

/** Dobási irány adott sebességgel és gravitációval (lapos ív); ha nem éri el, 45° (és false). */
export function ballistic(dx: number, dy: number, v: number, g: number): [number, number, boolean] {
  const x = Math.abs(dx), y = -dy;
  const disc = v ** 4 - g * (g * x * x + 2 * y * v * v);
  const th = disc < 0 ? Math.PI / 4 : Math.atan((v * v - Math.sqrt(disc)) / (g * x || 1e-6));
  return [Math.sign(dx || 1) * Math.cos(th), -Math.sin(th), disc >= 0];
}

/** Pályánként a mély gödrök. */
/** Ennél keskenyebb vonal zug (két robot ott csak egymást lökdösné). */
const NOOK = 2;
const pits = new WeakMap<World, Rescue>();

/** Ennyi ideig tarthat egy ugrás előtti nekifutás vagy lelépés a polcról. */
const RUNUP = 0.7;

/** Egy ládáért, illetve az arany ládáért egyszerre legfeljebb ennyi robot megy. */
const CHASERS = 2, GOLD_CHASERS = 3;

/** Hogyan húzza meg a ravaszt, ahogy egy ember: egymás után hányszor (burst), két lövés közt mennyit vár (gap), és utána mennyit
 *  pihen, céloz, helyezkedik (rest); mp, [legalább, legfeljebb]. Az ügyetlenebb robot lassabb. */
const TRIGGER: Record<WeaponKind, { burst: [number, number]; gap: [number, number]; rest: [number, number] }> = {
  pistol: { burst: [1, 3], gap: [0.45, 0.8], rest: [0.9, 1.9] }, snowball: { burst: [1, 3], gap: [0.55, 0.9], rest: [0.9, 2] },
  shotgun: { burst: [1, 2], gap: [1.2, 1.6], rest: [1.2, 2.2] }, laser: { burst: [1, 1], gap: [0, 0], rest: [1.6, 2.8] },
  grenade: { burst: [1, 1], gap: [0, 0], rest: [1.8, 3.4] }, boomerang: { burst: [1, 1], gap: [0, 0], rest: [1.1, 2.2] },
  hook: { burst: [1, 1], gap: [0, 0], rest: [1.4, 2.8] }, grapple: { burst: [1, 1], gap: [0, 0], rest: [1.5, 3] },
  sword: { burst: [1, 3], gap: [0.48, 0.75], rest: [0.6, 1.3] }, glove: { burst: [1, 2], gap: [0.55, 0.9], rest: [0.7, 1.5] },
  hammer: { burst: [1, 1], gap: [0, 0], rest: [0.9, 1.8] }, banana: { burst: [1, 1], gap: [0, 0], rest: [1.2, 2.5] },
  meteor: { burst: [1, 1], gap: [0, 0], rest: [1, 1] }, storm: { burst: [1, 1], gap: [0, 0], rest: [1, 1] }, hole: { burst: [1, 1], gap: [0, 0], rest: [1, 1] },
};
/** Felvétel után ennyi idő, mire használni kezdi; lökések és becsúszások közt ennyi szünet (mp). */
const DRAW: [number, number] = [0.4, 1], SHOVE: [number, number] = [0.6, 1.4], SLIDE: [number, number] = [1.5, 3.5];
/** Ennyivel számít közelebbinek a nagyon nyerésre álló ellenfél. */
const RIVAL = 3.5;
const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
