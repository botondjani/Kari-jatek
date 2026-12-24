/** Foci: egy labda, két kapu a pálya két szélén, mindig két csapat. A labda a játékosokról lepattan (futva vezetni,
 *  fejjel ütni lehet), a lökés gombbal rúgni (jobb karral célozva, különben az ellenfél kapuja felé). Gól 1 pont.
 *  A Game hívja. */
import type { Game } from './game';
import { type Ball, bodyHit, bounceSides, clearShelves, drawBall, drawNext, drawTrail, elsewhere, newBall, pick, pressed, scatter, seg, spinBall } from './ball';
import { Confetti } from './fx';
import { closestSegSeg, type Vec } from './geom';
import { TEAM_NAMES } from './lobby';
import { type Act, joy, P, type Player } from './player';
import { collidePoint, crossT } from './pointphys';
import { navFor, segAt, segBelow } from './nav';
import { ballPlay } from './plays';
import { Ring, Sparks } from './projectiles';
import { Rescue } from './rescue';
import { sfx } from './sfx';
import { World, type WSeg } from './world';

const BALL_R = 0.26, GRAV = 26;
/** Kapu: magasság, mélység lent és fent (a háló hátul ferde), és a rajz térhatása: a közeli kapufa ennyivel kijjebb, a távoli
 *  ennyivel beljebb látszik. */
const GOAL = { H: 2.1, D: 1.25, DT: 0.6, SKEW: 0.27 };
/** Milyen mély a kapu h magasságban. */
const depth = (h: number) => GOAL.D + (GOAL.DT - GOAL.D) * Math.max(0, Math.min(1, h / GOAL.H));
/** Rúgás: ekkora sebességgel, ilyen közelről; rúgás után a rúgó teste ennyi ideig nincs útban a labdának; gól után ennyivel jön új
 *  labda; ha ennyi ideig senki sem ér hozzá, középen újra. */
const KICK_V = 15, KICK_REACH = 1.1, KICK_FREE = 0.2, RESET = 1.8, STALE = 8;
/** A célzássegítés hibája (radián): alap, távolságonként, futva, ha szorongatják. */
const MISS = { BASE: 0.05, FAR: 0.042, RUN: 0.17, PRESS: 0.23 };
/** Ennyivel lehet rosszabb a legjobbnál a kapuk véletlenszerűen választott helye; a két kapu legalább ilyen messze van egymástól (a
 *  pálya szélességéhez képest), és ennyi hely van előttük nekifutni. */
const VARY = 1.5, APART = 0.55, RUNUP = 1.5;
/** Kiesett vagy elérhetetlen labda helyett ennyivel jön új. */
const LOST = 1;
/** A kép aljáról visszapattanó labda sebessége: oldalra (arra, amerre ment, legalább és legfeljebb ennyivel) és felfelé. */
const THROW_IN = { MIN: 3.5, MAX: 7, UP: 20 };
/** Ha a labda ennyi ideig egy keskeny helyen pattog (pl. egy zugban többen fejelgetik), ugyanígy kidobja onnan (ha nem ér hozzá
 *  senki, nem: csak fekszik). */
const JAM = 5, NOOK = 1.5;
/** Ennél erősebb becsapódás hátralöki, akit eltalál. */
const HARD = 15;
/** Ennyire van a test közepétől a hozzáérő labda. */
const TOUCH = BALL_R + P.R + 0.03;
/** A gépi játékos ekkora eséllyel rúg, valahányszor (másodpercenként kb. hétszer) dönt. */
const BOT_KICK = 0.2;
/** A saját kapujához ilyen közeli labdát a gépi játékos a feje fölött átemelve menti, ha a kapuja felé néz (ne vezesse be). */
const CLEAR = 6;
/** Ha a lövés után ennyi időn belül egy védőről pattan be, a gól a lövőé (nem öngól). */
const DEFLECT = 1.6;
/** A labda sebességcsökkenése egy tervezési lépés (1/30 mp) alatt: két képkockányi 0,999. */
const DRAG = 0.999 ** 2;

export interface Goal { x: number; y: number; side: -1 | 1; /** Melyik csapat kapuja (ide a másik rúg); egy csapatnál null: bárki. */ team: number | null }

/** Látványos gólok a legjobb jelenetekhez: felirat és többletpont. */
const TRICKS: Record<string, [string, number] | undefined> = { bicycle: ['Ollózós gól', 2], volley: ['Gól kapásból', 1.2], header: ['Fejesgól', 1.5],
  scorpion: ['Skorpiógól', 2.2], tornado: ['Pörgésből kapásgól', 1.7], rabona: ['Keresztlábas gól', 1.7], heel: ['Sarkazott gól', 1.5], dive: ['Csukafejes gól', 1.8] };
/** Az új labda ekkora oldalirányú lendülettel (véletlenül) esik le. */
const SERVE = 2.5;
/** Ugyanaz a rúgás merészebb mozdulattal (csak látvány), és milyen gyakran. */
const FLAIR: Partial<Record<Act, [Act, number]>> = { kick: ['rabona', 0.35], bicycle: ['scorpion', 0.4], volley: ['tornado', 0.5], header: ['dive', 0.5] };

export class Soccer {
  goals: Goal[] = [];
  ball: Ball | null = null;
  /** A játékosok előző helye (x): melyik oldalukról jött a labda. */
  private wasX = new Map<Player, number>();
  /** A háló kidudorodása kapunként: hol, merre, mióta. */
  private bulge = new Map<Goal, { x: number; y: number; dx: number; dy: number; t: number }>();
  private nextAt = 3;
  private touched = new Map<Player, number>();
  /** Hol (x) és mióta van a labda nagyjából egy helyben. */
  private nook = { x: 0, t: 0 };
  /** Az utolsó rúgás. */
  private shotBy: { p: Player; t: number } | null = null;
  /** Az utolsó érintés helye és ideje (a visszajátszáshoz). */
  private lastTouch: { t: number; x: number; y: number; how?: string } = { t: 0, x: 0, y: 0 };
  /** A pálya vonalai a kapuk nélkül, és a kapufák, háló mint vonalak (a labda ezekkel ütközik). */
  private base: { segs: WSeg[] };
  private segs: { segs: WSeg[] };
  private rescue: Rescue;
  /** Be lehet-e most rúgni az egyes kapukba (ritkán újraszámolva). */
  private open = new Map<Goal, { at: number; ok: boolean }>();
  /** Hova eshet le új labda, és most épp hova fog. */
  private starts: Vec[];
  private start: Vec;

  constructor(private g: Game) {
    const w = g.world, spots = (side: -1 | 1) => { const f = this.fixed(side); return f.length ? f : this.place(side); };
    const pairs = spots(-1).flatMap((l) => spots(1).map((r) => ({ o: [l.o, r.o], sc: l.sc + r.sc - 20 * Math.max(0, APART * w.W - (r.o.x - l.o.x)) }))), most = Math.max(...pairs.map((q) => q.sc));
    // A legjobbak közül véletlenül (meccsenként máshol)
    this.goals = pick(pairs.filter((q) => q.sc > most - VARY)).o;
    // Lebegő polc ne lógjon bele, és közvetlenül fölé se
    for (const o of this.goals) clearShelves(w, Math.min(o.x, o.x + o.side * GOAL.D) - 0.6, Math.max(o.x, o.x + o.side * GOAL.D) + 0.6, o.y - GOAL.H - 0.7, o.y - 0.15);
    this.base = { segs: [...w.segs] };
    const teams = [...new Set(g.players.map((s) => s.p.team))].sort((a, b) => a - b);
    if (teams.length === 2) { this.goals[0].team = teams[0]; this.goals[1].team = teams[1]; }
    const segs: WSeg[] = [];
    for (const o of this.goals) {
      const back = o.x + o.side * GOAL.DT, top = o.y - GOAL.H;
      segs.push(seg(o.x, top, back, top), seg(back, top, o.x + o.side * GOAL.D, o.y),
        // Az alja is zárt: átjárható platformon álló kapuba alulról sem mehet be
        seg(o.x, o.y, o.x + o.side * GOAL.D, o.y));
    }
    this.segs = { segs };
    // A felső háló és a hátulja a játékosnak is tömör: a kapuba csak elölről lehet bemenni
    g.world.segs.push(...segs.filter((_, i) => i % 3 < 2).map((s) => ({ ...s, hoop: true })));
    navFor(g.world);   // a pályagráf most készüljön el, ne az első robotnál / labdánál
    this.rescue = new Rescue(g.world, this.goals, GRAV);
    this.starts = this.rescue.starts(this.goals.map((o) => ({ x: o.x, y: o.y - 0.1 })));
    this.start = pick(this.starts);
  }

  /** A pályán kijelölt kapuhelyek azon az oldalon; a háló is a vonal fölé fér. */
  private fixed(side: -1 | 1): { o: Goal; sc: number }[] {
    const w = this.g.world;
    return w.segs.filter((s) => s.walkable && s.goalAt !== undefined).map((s) => {
      const x0 = Math.min(s.ax, s.bx), x1 = Math.max(s.ax, s.bx), mid = x0 + (x1 - x0) * s.goalAt!, h = GOAL.D / 2 + 0.05;
      const x = Math.max(x0 + h, Math.min(x1 - h, mid)) - (side * GOAL.D) / 2;
      return { o: { x, y: World.yAt(s, x), side, team: null }, sc: 0 };
    }).filter(({ o }) => (o.x - w.W / 2) * side > 0);
  }

  /** Kapu lehetséges helyei a pálya egyik szélén (pontozva), ha nincs kijelölve: járható felületen, a szélhez közel, fölötte és mögötte szabad hely, alatta talaj.
   *  A kapu szája (x) a pálya közepe felé néz, a háló a szél felé. A jelöltek közül az, ahová a legtöbb helyről be lehet
   *  rúgni (és ami alacsonyan van). */
  private place(side: -1 | 1): { o: Goal; sc: number }[] {
    const w = this.g.world, cands: { x: number; y: number; sc: number }[] = [];
    for (const s of w.segs) {
      if (!s.walkable) continue;
      for (let x = Math.min(s.ax, s.bx); x <= Math.max(s.ax, s.bx); x += 0.25) {
        const y = World.yAt(s, x), edge = side < 0 ? x : w.W - x;
        if (edge < 1.6 || edge > w.W * 0.35) continue;
        const x0 = Math.min(x, x + side * GOAL.D) - 0.2, x1 = Math.max(x, x + side * GOAL.D) + 0.2, top = y - GOAL.H - 0.3;
        // A kapu alatt végig talaj (a labda ne essen ki alóla), fölötte szabad hely, ne a bal felső kijelző mögött
        if (Math.min(s.ax, s.bx) > x0 + 0.2 || Math.max(s.ax, s.bx) < x1 - 0.2 || top < 0.5 || (x < 10 && top < 1)) continue;
        if (w.segs.some((o) => o !== s && !o.virtual && Math.max(o.ax, o.bx) > x0 && Math.min(o.ax, o.bx) < x1 && Math.max(o.ay, o.by) > top && Math.min(o.ay, o.by) < y - 0.15)) continue;
        // Felülről nyitott (ne bútor belsejében)
        if ([x, x + side * GOAL.D].some((cx) => w.segs.some((o) => o.kind === 'solid' && crossT(cx, y - 0.1, cx, -1, o.ax, o.ay, o.bx, o.by) !== null))) continue;
        const front = side < 0 ? Math.max(s.ax, s.bx) - x : x - Math.min(s.ax, s.bx);
        cands.push({ x, y, sc: -edge * 0.3 + y * 0.6 - 3 * Math.max(0, RUNUP - front) });
      }
    }
    if (!cands.length) return [{ o: { x: side < 0 ? 2.5 : w.W - 2.5, y: w.H - 1, side, team: null }, sc: 0 }];
    // A legjobb néhány (egymástól távoli) jelöltnél: honnan lehet berúgni (a talaj pontjairól, a pálya közepe felé)
    cands.sort((a, b) => b.sc - a.sc);
    const top: typeof cands = [];
    for (const c of cands) if (top.length < 8 && top.every((t) => Math.hypot(t.x - c.x, t.y - c.y) > 1)) top.push(c);
    // Felülről nyitott pontokról (a bútorok belseje nem számít)
    const from: Vec[] = [];
    for (const s of w.segs) {
      if (!s.walkable) continue;
      for (let x = Math.min(s.ax, s.bx) + 0.4; x < Math.max(s.ax, s.bx) - 0.4; x += 1) {
        const y = World.yAt(s, x) - 0.3;
        if (!w.segs.some((o) => o.kind === 'solid' && crossT(x, y, x, -1, o.ax, o.ay, o.bx, o.by) !== null)) from.push({ x, y });
      }
    }
    return top.map((c) => {
      const o: Goal = { x: c.x, y: c.y, side, team: null };
      const pts = from.filter((f) => (f.x - c.x) * side < -1);
      const cover = pts.length ? pts.filter((f) => this.shot(f, o, true)).length / pts.length : 0;
      return { o, sc: cover * 10 + c.sc };
    });
  }

  /** A csapat kapuja előtt (kezdéskor és újraéledéskor itt áll). */
  home(team: number): Vec | null {
    const o = this.goals.find((x) => x.team === team);
    return o ? { x: o.x - o.side * 1.5, y: o.y } : null;
  }

  /** Ahová a csapat rúg: a másik kapu (egy csapatnál a közelebbi). */
  target(p: Player): Goal {
    const own = this.goals.find((o) => o.team === p.team);
    return own ? this.goals.find((o) => o !== own)! : [...this.goals].sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
  }

  update(dt: number) {
    const g = this.g, w = g.world, pan = (x: number) => ((x / w.W) * 2 - 1) * 0.8;
    if (!this.ball) {
      if (g.time >= this.nextAt) this.spawnBall();
      return;
    }
    for (const u of this.bulge.values()) u.t += dt;
    const b = this.ball, ox = b.x, oy = b.y;
    const vx = (b.x - b.px) * 0.999, vy = (b.y - b.py) * 0.999, v = Math.hypot(vx, vy) / dt;
    b.px = b.x; b.py = b.y;
    b.x += vx; b.y += vy + GRAV * dt * dt;
    // A gólvonal előtt a labda nem akad a léc szélébe: ami elölről, a léc alatt átér a vonalon, az gól
    const into = this.goals.find((o) => {
      const u = (ox - o.x) * o.side, v = (b.x - o.x) * o.side, h = o.y - (v > 0 ? oy + ((b.y - oy) * u) / (u - v) : b.y);
      return u <= 0 && h > 0 && (v <= 0 || h < GOAL.H);
    });
    // Előbb a kapu (a háló puhán fogja meg), aztán a pálya: mindkettő számít, különben a guruló labda átmenne a hálón
    const net = !into && collidePoint(b, BALL_R, this.segs as unknown as World, b.dead ? 0.1 : 0.3, b.dead ? 0.5 : 0.9);
    const hit = collidePoint(b, BALL_R, this.base as unknown as World, 0.6, 0.985), side = bounceSides(b, BALL_R, w.W);
    if (net) {
      const o = this.goals[Math.abs(b.x - this.goals[0].x) < Math.abs(b.x - this.goals[1].x) ? 0 : 1], u = this.bulge.get(o);
      if (v > 3 && (!u || u.t > 0.25)) this.bulge.set(o, { x: b.x, y: b.y, dx: (vx / dt / v) * Math.min(0.42, v * 0.03), dy: (vy / dt / v) * Math.min(0.42, v * 0.03), t: 0 });
    }
    if ((hit || net || side) && v > 4) sfx.bounce(pan(b.x));
    spinBall(b, BALL_R, hit, dt);
    if (b.dead) {
      // Gól után a hálóban marad, amíg nem jön az új
      const o = this.goals.find((q) => this.inside(q, ox, oy));
      if (o && (b.x - o.x) * o.side < BALL_R) { b.x = o.x + o.side * BALL_R; b.px = b.x; }
      if (hit) b.px += (b.x - b.px) * 0.08;
      if (g.time >= this.nextAt) this.spawnBall();
      return;
    }
    if (Math.abs(b.x - this.nook.x) > NOOK) this.nook = { x: b.x, t: g.time };
    const low = b.y > w.H + BALL_R && !g.lava;
    // Ha a pálya széle mellett leesik, a kép alja visszadobja (ne kelljen új labdára várni) arra, amerre ment; beszorulva
    // is kirepül, a pálya közepe felé
    if (low || (g.time - this.nook.t > JAM && g.time - b.at < 1)) {
      this.nook.t = g.time;
      const go = (b.x - b.px) / dt, dir = low && Math.abs(go) > 0.5 ? Math.sign(go) : Math.sign(w.W / 2 - b.x);
      if (low) b.y = w.H;
      b.px = b.x - dir * Math.max(THROW_IN.MIN, low ? Math.min(THROW_IN.MAX, Math.abs(go)) : 0) * dt; b.py = b.y + THROW_IN.UP * dt;
      sfx.spring(pan(b.x)); g.effects.push(new Ring(b.x, b.y - 0.3, '#ffd23b'));
      return;
    }
    if (b.x < -1 || b.x > w.W + 1 || b.y > w.H + 1 || (g.lava && b.y > g.lava.y) || g.time - b.at > STALE) { this.reset(); return; }
    // Gödörből kirepül; ahová senki sem jut el, onnan új labda
    const got = this.rescue.step(b, BALL_R, g.players.map((s) => s.p), dt, g.time);
    if (got === 'lost') { this.reset(); return; }
    if (got) { b.at = g.time; sfx.spring(pan(b.x)); g.effects.push(new Ring(b.x, b.y, '#ffd23b')); return; }
    for (const { p } of g.players) { if (p.alive) this.body(p, ox, dt); this.wasX.set(p, p.x); }
    for (const o of this.goals) {
      if ((b.x - o.x) * o.side <= 0 || (o !== into && !this.inside(o, b.x, b.y))) continue;
      if (o === into) b.y = Math.max(b.y, o.y - GOAL.H + BALL_R);
      // A kapuba csak elölről, a gólvonalon át lehet bejutni: ha máshogy került be, visszapattan
      if (!this.inside(o, ox, oy) && (ox - o.x) * o.side > 0.02) { b.x = ox; b.y = oy; b.px = ox + vx * 0.4; b.py = oy + vy * 0.4; continue; }
      const team = o.team === null ? b.from?.team : this.goals.find((x) => x !== o)!.team!;
      if (team !== undefined) { this.score(o, team); return; }
    }
  }

  /** A kapu belsejében van-e a pont. */
  private inside(o: Goal, x: number, y: number) {
    const t = (x - o.x) * o.side, h = o.y - y;
    return t > 0 && h > -0.1 && h < GOAL.H && t < depth(h);
  }

  /** A labda nem megy át a játékoson: lepattan róla (fejről felfelé), viszi a lendületét; a nagyon erős lövés hátralöki. */
  private body(p: Player, ox: number, dt: number) {
    const b = this.ball!, g = this.g, c = bodyHit(b, BALL_R, p);
    // Ha egy lépés alatt túljutott a test közepén, akkor is arra az oldalra pattan vissza, ahonnan jött (nem a túloldalon ki)
    const was = ox - (this.wasX.get(p) ?? p.x), now = b.x - p.x, through = was * now < 0 && b.y > p.y - p.height * 0.9;
    // Rúgás után a rúgó teste egy kicsit nincs útban, de átmenni rajta akkor sem tud
    if (!c || (!through && g.time < (this.touched.get(p) ?? -1))) return;
    if (through) { c.nx = Math.sign(was); c.ny = 0; c.pen = BALL_R + P.R + 0.03 + Math.abs(now); }
    const vx = (b.x - b.px) / dt, vy = (b.y - b.py) / dt, vn = (vx - p.vx) * c.nx + (vy - p.vy) * c.ny;
    // Kitolja magából; ha a labda mögött fal van, a labda felfelé ugrik ki
    const x0 = b.x, y0 = b.y;
    b.px = b.x; b.py = b.y; b.x += c.nx * c.pen; b.y += c.ny * c.pen;
    collidePoint(b, BALL_R, this.segs as unknown as World, 0, 1); collidePoint(b, BALL_R, g.world, 0, 1);
    // Falon át nem tolhatja ki
    if ([...g.world.segs, ...this.segs.segs].some((s) => s.kind === 'solid' && crossT(x0, y0, b.x, b.y, s.ax, s.ay, s.bx, s.by) !== null)) { b.x = x0; b.y = y0; }
    // Két játékos közé szorult (az egyik a másikba tolná): a helyén marad, és felfelé ugrik ki közülük
    const squeezed = g.players.some((s) => s.p !== p && s.p.alive && (bodyHit(b, BALL_R, s.p)?.pen ?? 0) > 0.05);
    if (squeezed) { b.x = x0; b.y = y0 - (this.roofed(b) ? 0 : 0.3); }
    const stuck = bodyHit(b, BALL_R, p), side = Math.sign(b.x - p.x) || p.facing;
    let nvx = vx, nvy = vy;
    if (squeezed) { nvx = 0; nvy = -9; }
    else if (stuck && stuck.pen > 0.08 && b.y > p.y - p.height * 0.5 && this.free(b, p.x + side * TOUCH)) { b.x = p.x + side * TOUCH; nvx = p.vx + side * 4; nvy = -2; }   // ráestek: oldalra pattan ki
    else if (stuck && stuck.pen > 0.08) { if (!this.roofed(b)) b.y -= 0.3; nvx = p.vx * 0.2; nvy = -9; }
    else if (vn < 0) {
      const s = Math.sign(b.x - p.x) || p.facing, fast = -vn > HARD && Math.hypot(vx, vy) > HARD * 0.8;
      if (fast) {
        nvx = vx - 1.35 * vn * c.nx; nvy = vy - 1.35 * vn * c.ny;
        p.knockback(-c.nx * Math.min(9, -vn * 0.4), -3.5, 0.2);
        g.slotOf(p).src.rumble?.(0.6, 0.5, 150);
        g.effects.push(new Sparks(b.x - c.nx * BALL_R, b.y - c.ny * BALL_R, '#ffffff', 10, 6, 0.3));
      } else if (c.ny < -0.6) {
        // Fejről, vállról: fejelés
        nvx = vx * 0.4 + p.vx * 0.7 + p.facing * 1.5; nvy = -Math.max(6, Math.abs(vy) * 0.7 + 3);
        p.act('header');
      } else { nvx = p.vx * 1.2 + s * 2.2; nvy = Math.min(vy, -1.5); }
      if (-vn > 4) sfx.bounce(((b.x / g.world.W) * 2 - 1) * 0.8);
      b.from = p; b.at = g.time;
      this.lastTouch = { t: g.time, x: b.x, y: b.y, how: c.ny < -0.6 ? 'header' : undefined };
    }
    b.px = b.x - nvx * dt; b.py = b.y - nvy * dt;
  }

  /** Odatolható-e oldalra a labda (nincs közben, és a helyén sem, tömör vonal). */
  private free(b: Vec, x: number) { const to = x + Math.sign(x - b.x) * BALL_R; return ![...this.g.world.segs, ...this.segs.segs].some((s) => s.kind === 'solid' && crossT(b.x, b.y, to, b.y, s.ax, s.ay, s.bx, s.by) !== null); }

  /** Tömör vonal van-e közvetlenül a labda fölött (akkor nem ugorhat ki felfelé). */
  private roofed(b: Vec) { return [...this.g.world.segs, ...this.segs.segs].some((s) => s.kind === 'solid' && crossT(b.x, b.y, b.x, b.y - 0.3 - BALL_R, s.ax, s.ay, s.bx, s.by) !== null); }

  /** Rúgás (a lökés gomb): ha elég közel van a labda; jobb karral célozva, különben az ellenfél kapuja felé (ha arra néz),
   *  vagy előre ívben. true, ha rúgott (akkor nem lök). */
  kick(p: Player): boolean {
    const b = this.ball, g = this.g;
    if (!b || b.dead || !p.alive || Math.hypot(b.x - p.x, (b.y - (p.y - 0.4)) * 0.8) > KICK_REACH) return false;
    let vx: number, vy: number;
    // A mozdulat attól függ, hol a labda; a rúgás ugyanaz. Előbb a láb elé (fejelésnél, ollózásnál a fej fölé) kerül, hogy ne a testen át repüljön
    // A földön állva, ha a labda mögötte van, megfordul, és arra rúgja (vagy sarkazza)
    let turned = false;
    if (p.grounded && !p.aiming && (b.x - p.x) * p.facing < -0.05) { p.facing = p.facing > 0 ? -1 : 1; turned = true; }
    const h = p.y - b.y, ahead = (b.x - p.x) * p.facing, t = this.target(p), toward = Math.sign(t.x - b.x) === p.facing;
    // A képszélhez szorult labdát visszaemeli a pályára (a feje fölött)
    const back = !p.aiming && this.cornered(b, p.facing) && !(toward && this.shot(b, t, true)), dir = Math.sign(p.aiming ? p.aimX : 0) || (back ? -p.facing : p.facing);
    // Célozva a háta mögé eső labdát a feje fölött emeli át
    const behind = (b.x - p.x) * dir < -0.05;
    const how = h > 0.8 ? 'header' : behind ? 'bicycle' : p.grounded ? 'kick' : ahead < 0.05 || h > 0.5 || Math.random() < 0.35 ? 'bicycle' : 'volley';
    if (behind || Math.abs(b.x - p.x) < TOUCH + 0.05) {
      const low = how === 'kick' || how === 'volley', to = low ? { x: p.x + dir * TOUCH, y: b.y } : { x: b.x, y: Math.min(b.y, p.y - p.height - BALL_R * 0.5) };
      if (![...g.world.segs, ...this.segs.segs].some((s) => s.kind === 'solid' && crossT(b.x, b.y, to.x, to.y, s.ax, s.ay, s.bx, s.by) !== null)) { b.x = to.x; b.y = to.y; }
    }
    const shot = toward && !back ? this.shot(b, t) : null;
    if (p.aiming) { const d = Math.hypot(p.aimX, p.aimY) || 1; vx = (p.aimX / d) * KICK_V; vy = (p.aimY / d) * KICK_V; }
    else if (shot) {
      // Célzássegítés: a szög szóródik
      const e = scatter() * (MISS.BASE + MISS.FAR * Math.abs(t.x - b.x) + (Math.abs(p.vx) > 2 ? MISS.RUN : 0) + (pressed(g, p) ? MISS.PRESS : 0)), c = Math.cos(e), sn = Math.sin(e);
      [vx, vy] = [shot[0] * c - shot[1] * sn, shot[0] * sn + shot[1] * c];
    } else [vx, vy] = this.cross(b, dir);
    const dt = 1 / 60;
    b.px = b.x - (vx + p.vx * 0.3) * dt; b.py = b.y - vy * dt;
    b.from = p; b.at = g.time; this.shotBy = { p, t: g.time };
    this.lastTouch = { t: g.time, x: b.x, y: b.y };
    this.touched.set(p, g.time + KICK_FREE); this.wasX.set(p, p.x);
    const [bold, often] = FLAIR[how]!, trick: Act = how === 'kick' && turned && Math.random() < 0.6 ? 'heel' : (bold !== 'dive' || !p.grounded) && Math.random() < often ? bold : how;
    p.act(trick); this.lastTouch.how = trick;
    g.effects.push(new Ring(b.x, b.y, '#ffffff'));
    sfx.throw(((b.x / g.world.W) * 2 - 1) * 0.8);
    return true;
  }

  /** Ha innen nem lehet berúgni: beadás abba az irányba, amerre néz, úgy, hogy a kapun, bútoron átemelve a pálya közepéhez a
   *  legközelebb érjen le. */
  private cross(b: Vec, dir: number): [number, number] {
    const w = this.g.world, segs = [...this.base.segs, ...this.segs.segs], dt = 1 / 30;
    let best: [number, number] = [dir * 11, -7], bs = Infinity;
    for (const [v, up] of [[11, 7], [10, 12], [8, 15], [5, 17]]) {
      let x = b.x, y = b.y, uy = -up, sc = 20;
      for (let i = 0; i < 60; i++) {
        const nx = x + dir * v * dt, ny = y + uy * dt;
        const hit = segs.find((s) => (s.kind === 'solid' || ny > y) && crossT(x, y, nx, ny, s.ax, s.ay, s.bx, s.by) !== null);
        uy += GRAV * dt; x = nx; y = ny;
        if (hit) { sc = Math.abs(x - w.W / 2) + (hit.walkable ? 0 : 6); break; }
        if (x < 0 || x > w.W || y > w.H) break;
      }
      if (sc < bs) { bs = sc; best = [dir * v, -up]; }
    }
    return best;
  }

  /** A labda a képszélhez szorult-e abban az irányban. */
  private cornered(b: Vec, dir: number) { return (dir > 0 ? this.g.world.W - b.x : b.x) < 1.5; }

  /** Merre játssza meg a labdát a gépi játékos: a kapu felé, ha onnan be lehet rúgni, különben a pálya közepe felé. */
  private way(p: Player): number {
    const b = this.ball!, t = this.target(p);
    let e = this.open.get(t);
    if (!e || Math.abs(this.g.time - e.at) > 0.4) this.open.set(t, e = { at: this.g.time, ok: !!this.shot(b, t, true) });
    return Math.sign(e.ok ? t.x - b.x : this.g.world.W / 2 - b.x) || 1;
  }

  /** Célzássegítés: olyan rúgás (sebesség, szög), amivel a labda akadály nélkül a kapu szájába ér; a leggyorsabban
   *  odaérő. null, ha nincs ilyen. rough: gyorsabb, durvább keresés (a kapu helyének választásához). */
  shot(b: Vec, o: Goal, rough = false): [number, number] | null {
    // A kapu mögül (a háló felől) nincs segítség
    if ((b.x - o.x) * o.side > 0) return null;
    const segs = [...this.g.world.segs, ...(this.segs?.segs ?? [])], dir = Math.sign(o.x - b.x) || 1, dt = 1 / 30;
    /** Hány mp alatt ér be ezzel a rúgással (Infinity: nem ér be). */
    const fly = (vx: number, vy: number) => {
      let x = b.x, y = b.y, uy = vy;
      for (let t = dt; t < 2.5; t += dt) {
        const nx = x + vx * dt, ny = y + uy * dt + 0.5 * GRAV * dt * dt;
        uy += GRAV * dt;
        vx *= DRAG; uy *= DRAG;   // a labda lassul (mint a valódi mozgásnál, képkockánként 0,999)
        if (ny < 0.5) return Infinity;   // ne repüljön ki a képből felül (ott nem látszik, és a nagy ív pontatlan)
        // A gólvonalon át: a kapu nyílásában (a labda sugarával beljebb)
        if ((nx - o.x) * dir >= 0) {
          const k = (o.x - x) / (nx - x), cy = y + (ny - y) * k;
          return cy > o.y - GOAL.H + BALL_R && cy < o.y - BALL_R ? t : Infinity;
        }
        // A labda sugarát is számítva (ne súrolja a sarkot)
        const hit = segs.find((sg) => (sg.kind === 'solid' || ny > y) && (crossT(x, y, nx, ny, sg.ax, sg.ay, sg.bx, sg.by) !== null || closestSegSeg(nx, ny, nx, ny, sg.ax, sg.ay, sg.bx, sg.by).d2 < BALL_R * BALL_R));
        // A kapu előtti talajra esik, onnan begurul
        if (hit) return hit.walkable && ny > y && Math.abs(World.yAt(hit, nx) - o.y) < 0.3 && (o.x - nx) * dir >= 0 && (o.x - nx) * dir < 2 ? t + 0.4 : Infinity;
        x = nx; y = ny;
      }
      return Infinity;
    };
    // A legbiztosabb rúgás: amelynél a szomszédos szögek is beérnek (a szórás ne vigye ki), azon belül a leggyorsabb
    let best: [number, number] | null = null, bs = Infinity;
    const step = rough ? 5 : 2.5;
    for (const v of rough ? [12, 16, 21] : [9, 12, 15, 18, 21]) {
      const ts: number[] = [];
      for (let deg = -5; deg <= 80; deg += step) { const th = (deg * Math.PI) / 180; ts.push(fly(dir * v * Math.cos(th), -v * Math.sin(th))); }
      ts.forEach((t, i) => {
        if (t === Infinity) return;
        const sc = t + ((ts[i - 1] ?? Infinity) === Infinity ? 2 : 0) + ((ts[i + 1] ?? Infinity) === Infinity ? 2 : 0);
        if (sc < bs) { const th = ((-5 + i * step) * Math.PI) / 180; bs = sc; best = [dir * v * Math.cos(th), -v * Math.sin(th)]; }
      });
    }
    return best;
  }

  private score(o: Goal, team: number) {
    const g = this.g, x = o.x + o.side * GOAL.D * 0.5, y = o.y - GOAL.H * 0.5, shot = this.shotBy;
    const by = shot && shot.p.team === team && g.time - shot.t < DEFLECT ? shot.p : this.ball?.from;
    g.addScore(team, 1);
    g.lastScore = { t: g.time, x, y };
    const own = !!by && by.team !== team, k = this.lastTouch, far = Math.abs(k.x - x) > 8, trick = TRICKS[k.how ?? ''];
    g.plays.push(ballPlay(g, own ? 'Öngól' : trick ? trick[0] : far ? 'Távoli gól' : 'Gól', 4.2 + (own ? 0 : trick?.[1] ?? 0), x, y, by ?? null, k));
    const c = g.teamColor(team);
    g.effects.push(new Sparks(x, y, c, 50, 12, 0.7), new Sparks(x, y, '#ffffff', 20, 8, 0.5), new Ring(x, y, c), new Confetti(o.x, y, 45, 11, 2.2));
    g.addShake(0.4);
    sfx.score(((x / g.world.W) * 2 - 1) * 0.8);
    for (const s of g.players) if (s.p.team === team) { s.src.rumble?.(0.6, 0.6, 250); if (s.p === by) s.p.act(joy(s.p)); }
    this.ball!.dead = true;
    this.next(RESET);
  }

  /** Mikor és hova jön új labda. */
  private next(wait: number) { this.nextAt = this.g.time + wait; this.start = elsewhere(this.starts, this.start); }
  private reset() { this.ball = null; this.next(LOST); }

  /** Új labda a kezdőpont fölül leesik. */
  private spawnBall() { this.ball = newBall(this.start.x, this.start.y, this.g.time); this.ball.px += (Math.random() - 0.5) * SERVE / 30; this.nook = { x: this.start.x, t: this.g.time }; sfx.respawn(0); }

  /** A gépi játékos célja: a labdához legközelebbi társ a labda mögé megy (onnan a kapu felé rúg), a többi védekezik
   *  (a labda és a saját kapu közé). */
  goalFor(p: Player): Vec | null {
    const g = this.g, b = this.ball && !this.ball.dead ? this.ball : { x: this.start.x, y: this.start.y + 1.6 - BALL_R };
    const dir = this.ball && !this.ball.dead ? this.way(p) : Math.sign(this.target(p).x - b.x) || 1;
    const mates = g.players.filter((s) => s.p.alive && s.p.team === p.team).map((s) => s.p);
    const closest = mates.sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
    const own = this.goals.find((o) => o.team === p.team);
    if (closest !== p && own) {
      // Ha a labda messze van a saját kaputól, feljebb jön, kicsit a labda mögé (a lepattanóért)
      const up = b.x + (own.x - b.x) * 0.35, at = segBelow(g.world, up, b.y - 1);
      if (Math.abs(b.x - own.x) > 6 && at >= 0 && !this.rescue.inPit(up)) return { x: up, y: World.yAt(navFor(g.world).segs[at], up) };
      // Védő: a saját kapu előtt, a kapu talaján, a labda felé eltolva
      const s = navFor(g.world).segs[segAt(g.world, own.x, own.y)], x = (b.x + own.x) / 2;
      return { x: s ? Math.max(Math.min(s.ax, s.bx) + 0.4, Math.min(Math.max(s.ax, s.bx) - 0.4, x)) : x, y: own.y };
    }
    // A saját kapuja előtti labdát a mező felől nem tolja be: megáll előtte (onnan a feje fölött átemelve menti)
    if (own && (p.x - b.x) * own.side < 0 && Math.abs(own.x - b.x) < CLEAR && Math.abs(own.y - b.y) < 3) return { x: b.x - own.side * 0.85, y: b.y + BALL_R };
    return this.rescue.out(b.x, this.ball ? (this.ball.x - this.ball.px) * 60 : 0) ?? { x: Math.max(0.5, Math.min(g.world.W - 0.5, b.x - dir * 0.5)), y: b.y + BALL_R };
  }

  /** A saját kapuja felé nézve a kapuja előtt van a labda: innen menteni kell (merre), különben 0. */
  clearFor(p: Player): number {
    const b = this.ball, own = this.goals.find((o) => o.team === p.team);
    return b && !b.dead && own && p.facing === own.side && Math.abs(own.x - b.x) < CLEAR && Math.abs(own.y - b.y) < 3
      && Math.hypot(b.x - p.x, b.y - (p.y - 0.4)) < KICK_REACH * 0.9 && Math.random() < 0.7 ? -own.side : 0;
  }

  /** Rúgjon-e most a gépi játékos: közel a labda, és a jó irányba néz (nem rögtön: közben vezeti, így van idő közbelépni). */
  shotFor(p: Player) {
    const b = this.ball;
    return !!b && !b.dead && Math.hypot(b.x - p.x, b.y - (p.y - 0.4)) < KICK_REACH * 0.9 && (this.way(p) === p.facing || this.cornered(b, p.facing)) && (b.x - p.x) * p.facing > -0.05 && Math.random() < BOT_KICK;
  }

  /** A kapu egy pontja a képen (egységben): t mélyen (a gólvonaltól befelé), h magasan, z oldalt (-1 közeli, 1 távoli kapufa). */
  private at3(o: Goal, t: number, h: number, z: number): [number, number] {
    const u = this.bulge.get(o);
    let x = o.x + o.side * (t - GOAL.SKEW * z), y = o.y - h * (1 - 0.05 * z) - 0.07 - 0.08 * z;
    // A háló kidudorodik, ahol a labda eltalálta, aztán lengve visszaáll
    if (u && t > 0.05) {
      const k = Math.exp(-u.t * 3.5) * Math.cos(u.t * 13) * Math.exp(-((x - u.x) ** 2 + (y - u.y) ** 2) / 0.7) * Math.min(1, t / 0.4);
      x += u.dx * k; y += u.dy * k;
    }
    return [x, y];
  }

  /** A kapu egyik fele: hátul a távoli oldal, a hátsó és felső háló; elöl (a játékosok és a labda előtt) a közeli oldalháló. */
  private drawGoal(ctx: CanvasRenderingContext2D, ppu: number, o: Goal, front: boolean) {
    const c = o.team === null ? '#ffffff' : this.g.teamColor(o.team), z = front ? -1 : 1;
    const line = (n: number, f: (k: number) => [number, number, number]) => {
      for (let i = 0; i <= n; i++) { const [x, y] = this.at3(o, ...f(i / n)); if (i) ctx.lineTo(x * ppu, y * ppu); else ctx.moveTo(x * ppu, y * ppu); }
    };
    const frame = (...f: ((k: number) => [number, number, number])[]) => {
      for (const [w, col, blur] of [[0.12, c, 0.25], [0.055, '#ffffff', 0]] as const) {
        ctx.strokeStyle = ctx.shadowColor = col; ctx.lineWidth = Math.max(2, w * ppu); ctx.shadowBlur = blur * ppu;
        ctx.beginPath(); for (const q of f) line(1, q); ctx.stroke();
      }
      ctx.shadowBlur = 0;
    };
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, ppu * 0.016);
    ctx.globalAlpha = front ? 0.4 : 0.3;
    ctx.beginPath();
    for (let i = 1; i <= 5; i++) line(6, (k) => [depth(k * GOAL.H) * (i / 5), k * GOAL.H, z]);
    for (let i = 1; i <= 7; i++) line(5, (k) => [depth((i / 8) * GOAL.H) * k, (i / 8) * GOAL.H, z]);
    if (!front) {
      for (let i = 1; i <= 8; i++) line(4, (k) => [depth((i / 8) * GOAL.H), (i / 8) * GOAL.H, k * 2 - 1]);
      for (let i = 1; i <= 3; i++) line(6, (k) => [depth(k * GOAL.H), k * GOAL.H, i / 2 - 1]);
      for (let i = 1; i <= 2; i++) line(4, (k) => [GOAL.DT * (i / 3), GOAL.H, k * 2 - 1]);
      for (let i = 1; i <= 3; i++) line(4, (k) => [GOAL.DT * k, GOAL.H, i / 2 - 1]);
    }
    ctx.stroke();
    // Hátsó merevítők vékonyan, kapufák és felső léc vastagon, a csapat színével
    ctx.globalAlpha = front ? 0.8 : 0.5; ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.5, ppu * 0.035);
    ctx.beginPath(); line(1, (k) => [GOAL.DT * k, GOAL.H, z]); line(1, (k) => [depth((1 - k) * GOAL.H), (1 - k) * GOAL.H, z]); line(1, (k) => [GOAL.D * (1 - k), 0, z]);
    if (!front) line(1, (k) => [GOAL.D, 0, k * 2 - 1]);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (front) frame((k) => [0, GOAL.H * k, -1], (k) => [0, GOAL.H, k * 2 - 1]); else { ctx.globalAlpha = 0.8; frame((k) => [0, GOAL.H * k, 1]); ctx.globalAlpha = 1; }
    if (front && o.team !== null) {
      ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.round(ppu * 0.26)}px system-ui, sans-serif`;
      ctx.fillText(`${TEAM_NAMES[o.team]} kapu`, (o.x + o.side * GOAL.D * 0.4) * ppu, (o.y - GOAL.H - 0.42) * ppu);
    }
    ctx.restore();
  }

  /** A játékosok mögött: a kapuk hátsó fele. */
  drawBack(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    this.rescue.draw(ctx, ppu, time, '#ffd23b');
    for (const o of this.goals) this.drawGoal(ctx, ppu, o, false);
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    const b = this.ball, wait = !b || b.dead;
    if (b) { drawTrail(ctx, b, BALL_R, ppu, '#dfe8ff', b.dead ? 0 : 1); drawBall(ctx, 'soccer', b.x * ppu, b.y * ppu, BALL_R * ppu, b.rot, b.dead ? Math.max(0, Math.min(1, (this.nextAt - time) * 4)) : 1); }
    if (wait && time < this.nextAt) drawNext(ctx, this.start, BALL_R, ppu, time, Math.min(1, (this.nextAt - time) / RESET), '#ffffff');
  }

  /** A játékosok és a labda előtt: a kapuk közeli fele. */
  drawFront(ctx: CanvasRenderingContext2D, ppu: number) { for (const o of this.goals) this.drawGoal(ctx, ppu, o, true); }
}
