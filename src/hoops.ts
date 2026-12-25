/** Kosárlabda: egy labda, két palánk a pálya két szélén. Aki hozzáér a szabad labdához, felveszi; a lökés gombbal dob
 *  (célzássegítéssel a palánk felé), meglökve vagy elgáncsolva elejti. Dobott kosár 1,
 *  zsákolás (labdával a gyűrűhöz ugrani, és ott megnyomni) 2 pont. Mindig két csapat játszik, és az ellenfél kosarára dob;
 *  a sajátjába dobott labda nem ér pontot. A palánk és a gyűrű tömör: se a labda, se a játékos nem megy át rajta. A Game hívja. */
import { type Ball, bounceSides, clearShelves, drawBall, drawNext, drawTrail, elsewhere, newBall, pick, pressed, scatter, seg, spinBall } from './ball';
import { Bot } from './bot';
import { Confetti } from './fx';
import type { Game } from './game';
import { closestSegSeg, type Vec } from './geom';
import { TEAM_NAMES } from './lobby';
import { type Act, DUNK_FLY, P, type Player, SLAM_AT, SWING_W } from './player';
import { easeInOut, hipAt, leanPoint, saltoE, spinPoint, unlean } from './render';
import { collidePoint, crossT } from './pointphys';
import { ballPlay } from './plays';
import { navFor, segAt } from './nav';
import { Ring, Sparks } from './projectiles';
import { Rescue } from './rescue';
import { sfx } from './sfx';
import { World, type WSeg } from './world';

const BALL_R = 0.22, GRAV = 26;
/** Gyűrű: fél szélesség, lehetséges magasságok a talaj fölött; háló hossza és alul a fél szélessége; palánk: távolság a
 *  gyűrű közepétől, teteje és alja a gyűrűhöz képest; SKEW: térhatás (a közeli széle ennyivel kijjebb látszik). */
const RIM = { HW: 0.5, H: [2.9, 3.2], NET: 0.6, NW: 0.27 }, BOARD = { DX: 0.64, TOP: 1.15, BOT: 0.3, SKEW: 0.2 };
/** A labdás lassabb; dobás után ennyi ideig nem veheti vissza; kosár után ennyivel jön új labda; ha ennyi ideig senki sem
 *  veszi fel, középen újra. */
const SPIN_AFTER = 4, HOLD_SPEED = 0.9, REGRAB = 0.35, RESET = 1.5, STALE = 8;
/** Ilyen közelről nyúl a szabad labda felé. */
const REACH = 1.25;
/** Kiesett vagy elérhetetlen labda helyett ennyivel jön új. */
const LOST = 1;
/** Célzássegítés eddig a távolságig. */
const ASSIST = 13;
/** A célzássegítés hibája (egység a gyűrűnél): alap, távolságonként, futva, ha szorongatják; SHORT: inkább rövid lesz (a hosszú
 *  a palánkról gyakran bepattan). */
const MISS = { BASE: 0.2, FAR: 0.18, RUN: 1.5, PRESS: 1.5, SHORT: 0.12 };
/** Zsákolás: utána ennyit lóg a gyűrűn (YANK: amikor meg is rángatja); ilyen közelről indul (vízszintesen, és a talpa legfeljebb
 *  ennyivel a gyűrű alatt). */
const DUNK = { HANG: 0.6, YANK: 0.92, X: 1.2, Y: 1.35 };
/** Az új labda ekkora oldalirányú lendülettel (véletlenül) esik le. */
const SERVE = 2.5;
/** A zsákolások neve a legjobb jeleneteknél. */
const DUNKS = ['Zsákolás', 'Kétkezes zsákolás', 'Szélmalom-zsákolás', 'Zsákolás a láb alatt átvéve', '360 fokos zsákolás', 'Szaltós zsákolás'];
/** A láb alatt átvett zsákolás útja: a repülés része, és a labda helye (előre, fel) a talpponttól. */
const UNDER = [[0, 0.3, -0.8], [0.2, 0.44, -0.62], [0.42, 0.2, -0.3], [0.58, -0.22, -0.36], [0.74, -0.42, -0.8], [0.88, -0.3, -1.12], [1, -0.08, -1.22]];
/** A labda helye a felugrás u részénél (1: a csúcson, a feje mögé felhúzva, lecsapás előtt), a talpponthoz képest; x: a gyűrű felé;
 *  from: ahol a zsákolás elején volt. */
function dunkPath(kind: number, u: number, from: [number, number]): [number, number] {
  const e = easeInOut(u), k = u * SLAM_AT;
  // Egy és két kézzel: ívben a feje fölött hátra
  if (kind < 2) { const x = kind ? -0.1 : -0.16, y = kind ? -1.22 : -1.18, a = (1 - e) * (1 - e), b = 2 * e * (1 - e), c = e * e; return [from[0] * a + 0.36 * b + x * c, from[1] * a - 1.16 * b + y * c]; }
  const [x, y] = dunkTrick(kind, u, k, e), m = easeInOut(Math.min(1, u / 0.3));
  return [from[0] + (x - from[0]) * m, from[1] + (y - from[1]) * m];
}
function dunkTrick(kind: number, u: number, k: number, e: number): [number, number] {
  if (kind === 3) {
    const i = Math.max(0, UNDER.findIndex((q) => q[0] >= u) - 1), [k0, x0, y0] = UNDER[i], [k1, x1, y1] = UNDER[i + 1], v = (u - k0) / (k1 - k0);
    return [x0 + (x1 - x0) * v, y0 + (y1 - y0) * v];
  }
  // 360: kinyújtott karral viszi körbe; szaltós: a hasához szorítja, a végén fel
  if (kind === 4) { const v = Math.max(0, (u - 0.75) / 0.25); return [0.36 * Math.cos(Math.PI * 2 * easeInOut(Math.min(1, k / 0.85))) * (1 - v) - 0.1 * v, -0.8 - 0.4 * u]; }
  if (kind === 5) { const v = easeInOut(Math.max(0, (u - 0.66) / 0.34)); return [0.27 - 0.35 * v, -0.62 - 0.6 * v]; }
  // Szélmalom: a teljes karja körbelendül elöl le, hátul fel
  const wind = Math.PI * (0.35 + 1.55 * e);
  return [0.02 + 0.4 * Math.sin(wind), -0.77 - 0.42 * Math.cos(wind)];
}
/** Mennyire dől a gyűrű felé a felugrás u részénél: a csúcsra hátrafeszül (a láb alatt átvevő előbb a labda fölé hajol). */
const ARCH = [0.34, 0.3, 0.3, 0.26, 0.2, 0.16];
function dunkLean(kind: number, u: number) {
  const up = easeInOut(Math.max(0, (u - 0.6) / 0.4));
  return (kind === 3 ? 0.32 * Math.sin(Math.PI * Math.min(1, u / 0.65)) : kind < 3 ? -0.1 * Math.sin(Math.PI * u) : 0) - ARCH[kind] * up;
}
/** Lecsapáskor ennyire csuklik előre; a gyűrűn lógva a lengés szöge a t. pillanatban (a talpa a gyűrű alá, aztán vissza). */
const SNAP = 0.3;
const swing = (t: number) => (-SNAP * Math.cos(SWING_W * t) + 0.24 * Math.sin(SWING_W * t)) * Math.exp(-1.1 * t);
/** Rángatás: ilyen gyakran csinálja. SWING: a lengés fordulópontjai (idő, szög): a lendülete előreviszi, visszaleng, még egy kisebb,
 *  és hátrafelé lengve engedi el. PULLS: előrelengés közben felhúzza magát (kezdete, teteje), aztán ráejti a súlyát (ekkor rándul a
 *  gyűrű), és mekkorát: egy nagy és egy kisebb húzás. */
const YANK = { OFTEN: 0.45, SWING: [[0, -SNAP], [0.27, 0.3], [0.58, -0.15], [0.76, 0.12], [1.02, -0.2]], PULLS: [[0.1, 0.32, 0.44, 1], [0.58, 0.74, 0.84, 0.6]] };
function yankSwing(t: number) {
  const i = Math.max(1, YANK.SWING.findIndex((q) => q[0] > t)), [t0, a0] = YANK.SWING[i - 1], [t1, a1] = YANK.SWING[i], u = Math.min(1, (t - t0) / (t1 - t0));
  return a0 + (a1 - a0) * (i === 1 ? Math.sin((Math.PI / 2) * u) : (1 - Math.cos(Math.PI * u)) / 2);
}
function pullAt(t: number) {
  const q = YANK.PULLS.find(([from, , end]) => t > from && t < end);
  return !q ? 0 : q[3] * (t < q[1] ? easeInOut((t - q[0]) / (q[1] - q[0])) : 1 - ((t - q[1]) / (q[2] - q[1])) ** 2);
}
/** Zsákolás közben a test a gyűrű előtt marad: a talppont ennyire van a gyűrű közepétől a csúcson, és a válla a kezétől lógva. */
const CLEAR = { TOP: RIM.HW + 0.36, ARM: 0.22 };
/** A gyűrű ennyire hajlik le a rajta lógó alatt. */
const BEND = 0.07;
/** A palánk véletlenszerűen választott helye ennyivel lehet rosszabb a legjobbnál. */
const VARY = 3;
/** A két palánk legalább ilyen messze van egymástól (a pálya szélességéhez képest). */
const APART = 0.55;
const ORANGE = '#ff8a2a';

export interface Hoop { x: number; y: number; side: -1 | 1; /** Melyik csapat kosara (ide a másik dob); egy csapatnál null: bárki. */ team: number | null; /** Mióta rázkódik (kosár, zsákolás) és mennyire; háló lebbenése. */ hitAt: number; power: number }
type HeldBall = Ball & { holder: Player | null };
/** Dobóhely: a helye, melyik vonalon van, és oldalirányban milyen messze a gyűrűtől. */
type Spot = Vec & { seg: number; far: number };

export class Hoops {
  hoops: Hoop[] = [];
  /** A labda (null: kiesett, amíg nem jön új). */
  ball: HeldBall | null = null;
  /** Folyamatban lévő zsákolás. */
  dunk: { p: Player; o: Hoop; kind: number; t: number; x: number; y: number; /** A labda helye az elején, a játékoshoz képest. */ from: [number, number]; jolts: number; done: boolean; /** Megrángatja-e a gyűrűt, és hány húzásnál tart. */ yank: boolean; pulls: number } | null = null;
  private lastKind = -1;
  private nextAt = 3;
  /** Az utolsó dobás helye és ideje (a visszajátszáshoz). */
  private shot = { t: 0, x: 0, y: 0 };
  /** A pálya vonalai a palánkok nélkül, és a palánkok, gyűrűk, hálók vonalai (a labda ezekkel ütközik). */
  private base: { segs: WSeg[] };
  private segs: { segs: WSeg[] } = { segs: [] };
  private rescue: Rescue;
  /** Gyűrűnként a dobóhelyek, és hova megy épp dobni a labdás gépi játékos. */
  private spots = new Map<Hoop, Spot[]>();
  private spot: { p: Player; o: Hoop; s: Spot } | null = null;
  /** Hova eshet le új labda, és most épp hova fog. */
  private starts: Vec[];
  private start: Vec;
  /** Mióta van a labda a kezében, mióta áll egy helyben, hol tart a pattogtatás. */
  private held = 0;
  private still = 0;
  private beat = 0;

  constructor(private g: Game) {
    const w = g.world;
    this.base = { segs: [...w.segs] };
    // Ha a pályán ki van jelölve a palánkok helye, ott állnak; különben a két oldal jelöltjei közül olyan párt választ,
    // amelyik nagyjából egyforma messze van a középtől (a kijelöltek közül bármelyiket)
    const fix = (side: -1 | 1) => w.segs.filter((s) => s.walkable && s.hoopAt !== undefined).map((s) => ({ s, x: Math.max(BOARD.DX + 0.25, Math.min(w.W - BOARD.DX - 0.25, Math.min(s.ax, s.bx) + Math.abs(s.bx - s.ax) * s.hoopAt!)) })).filter((q) => (q.x - w.W / 2) * side > 0)
      .map(({ s, x }) => ({ o: { x, y: World.yAt(s, x) - (s.hoopH ?? RIM.H[0]), side, team: null, hitAt: -9, power: 0 } as Hoop, sc: 0 }));
    const spots = (side: -1 | 1) => { const f = fix(side); return f.length ? f : this.place(side); };
    const [L, R] = [spots(-1), spots(1)], marked = fix(-1).length && fix(1).length, pairs = L.flatMap((l) => R.map((r) => ({ o: [l.o, r.o], sc: (marked ? 0 : l.sc + r.sc - 0.7 * Math.abs(l.o.x - (w.W - r.o.x))) - 20 * Math.max(0, APART * w.W - (r.o.x - l.o.x)) })));
    const most = Math.max(...pairs.map((q) => q.sc));
    this.hoops = pick(pairs.filter((q) => q.sc > most - VARY)).o;
    // A bal palánk az első csapaté (oda a második dob), a jobb a másodiké
    const teams = [...new Set(g.players.map((s) => s.p.team))].sort((a, b) => a - b);
    if (teams.length === 2) { this.hoops[0].team = teams[0]; this.hoops[1].team = teams[1]; }
    // Körülötte ne legyen lebegő polc: szabadon lógjon
    for (const h of this.hoops) clearShelves(w, h.x - 1.2, h.x + 1.2, h.y - 1.6, h.y + 1.6);
    this.base.segs = [...w.segs];
    for (const h of this.hoops) {
      this.segs.segs.push(...colliders(h));
      // A játékosoknak a palánk és a gyűrű a pálya része (a robotok útvonalkeresője is így látja)
      const bx = h.x + h.side * BOARD.DX;
      w.segs.push(...[seg(bx, h.y - BOARD.TOP, bx, h.y + BOARD.BOT), seg(h.x - h.side * RIM.HW, h.y, bx, h.y)].map((s) => ({ ...s, hoop: true })));
    }
    this.rescue = new Rescue(w, this.hoops, GRAV);
    this.starts = this.rescue.starts(this.hoops.map((h) => ({ x: h.x, y: floorUnder(w, h) - 0.1 })));
    this.start = pick(this.starts);
  }

  /** Palánk lehetséges helyei a pálya egyik szélén, pontozva: járható pont fölött, de magasan, a szélhez közel, ahol körülötte és
   *  fölötte is szabad a hely, és ahová a legtöbb helyről be lehet dobni. */
  private place(side: -1 | 1): { o: Hoop; sc: number }[] {
    const w = this.g.world, cands: { o: Hoop; sc: number }[] = [], from: Vec[] = [], pits = new Rescue(w.clone(), [], GRAV);   // másolaton: a pályagráf a palánkokkal együtt készüljön el
    const open = (x: number, y: number) => !w.segs.some((o) => o.kind === 'solid' && crossT(x, y, x, -1, o.ax, o.ay, o.bx, o.by) !== null);
    for (const s of w.segs) {
      if (!s.walkable) continue;
      for (let x = Math.min(s.ax, s.bx) + 0.3; x <= Math.max(s.ax, s.bx) - 0.3; x += 0.4) {
        const fy = World.yAt(s, x), edge = side < 0 ? x : w.W - x;
        if (!open(x, fy - 0.1)) continue;
        from.push({ x, y: fy });
        if (edge < 1.3 || edge > w.W * 0.35) continue;
        for (const h of RIM.H) {
          const y = fy - h, x0 = x - (side < 0 ? 0.95 : 1.2), x1 = x + (side < 0 ? 1.2 : 0.95), top = y - BOARD.TOP;
          // Férjen ki a képre, és ne a bal felső kijelző mögött legyen; körülötte ne legyen vonal
          if (top < 0.35 || (x < 10 && top < 1.2)) continue;
          const over = (a: number, b: number, shelf = false) => w.segs.some((q) => q.virtual === shelf && Math.max(q.ax, q.bx) > x0 && Math.min(q.ax, q.bx) < x1 && Math.max(q.ay, q.by) > a && Math.min(q.ay, q.by) < b);
          if (over(top - 0.1, y + 1.3)) continue;   // a gyűrű alatt fejjel is el lehessen férni
          if (pits.inPit(x) && fy > w.H * 0.75) continue;   // gödör alján ne legyen
          cands.push({ o: { x, y, side, team: null, hitAt: -9, power: 0 }, sc: -0.6 * Math.max(0, y - w.H * 0.4) - edge * 0.25 - (over(y - 3.5, top) ? 4 : 0) - (over(top - 0.1, y + 1.3, true) ? 2 : 0) });
        }
      }
    }
    if (!cands.length) return [{ o: { x: side < 0 ? 2 : w.W - 2, y: w.H - 1 - RIM.H[1], side, team: null, hitAt: -9, power: 0 }, sc: 0 }];
    cands.sort((a, b) => b.sc - a.sc);
    const top: typeof cands = [];
    for (const c of cands) if (top.length < 10 && top.every((t) => Math.hypot(t.o.x - c.o.x, t.o.y - c.o.y) > 0.7)) top.push(c);
    for (const c of top) {
      const pts = from.filter((f, i) => i % 2 === 0 && (f.x - c.o.x) * side < 0.5 && Math.abs(f.x - c.o.x) < 10);
      c.sc += pts.length ? 8 * pts.filter((f) => this.arc({ x: f.x, y: f.y - 1.1 }, c.o, colliders(c.o))).length / pts.length : 0;
    }
    return top;
  }

  get holder() { return this.ball?.holder ?? null; }

  /** Ahová a labda kerül, ha kézben van (a talpponthoz képest): futva pattogtatja, a levegőben a feje fölé emeli, állva a
   *  mellkasa előtt fogja, és ha sokáig áll, az ujján pörgeti. two: két kézzel fogja. */
  private hand(p: Player, dt: number): { x: number; y: number; two: boolean; low?: boolean } {
    const f = p.facing, k = p.mods.scale, run = Math.abs(p.vx) > 1;
    this.held += dt;
    this.still = p.grounded && !run ? this.still + dt : 0;
    if (!p.grounded) { this.beat = 0; return p.wallDir ? { x: f * 0.3 * k, y: -0.62 * k, two: false } : { x: f * 0.12 * k, y: -(p.height + 0.24 * k), two: true }; }
    if (p.tackle > 0) return { x: f * 0.32, y: -0.4, two: false };
    if (run) {
      this.beat += dt * 2.7;
      const u = this.beat % 1, h = 1 - (2 * u - 1) ** 2;   // fent hosszabban, lent csak koppan
      return { x: f * 0.42 * k, y: -(BALL_R + (0.62 * k - BALL_R) * (1 - h * 0.97)), two: false, low: true };
    }
    // Állva elkapja, aztán térdhajlítva pattogtatja, és ha sokáig áll, az ujján pörgeti
    if (this.still > 0.5 && this.still < SPIN_AFTER) {
      this.beat += dt * 2.1;
      const u = this.beat % 1, h = 1 - (2 * u - 1) ** 2;
      return { x: f * 0.34 * k, y: -(BALL_R + (0.52 * k - BALL_R) * (1 - h * 0.97)), two: false, low: true };
    }
    this.beat = 0;
    return this.still > SPIN_AFTER ? { x: f * 0.22 * k, y: -(p.height + 0.32 * k), two: false } : { x: f * 0.27 * k, y: -0.6 * k, two: true };
  }

  update(dt: number) {
    const g = this.g, w = g.world, pan = (x: number) => ((x / w.W) * 2 - 1) * 0.8;
    for (const { p } of g.players) { p.speed = p === this.holder ? HOLD_SPEED : 1; p.lean = p.grip = null; if (p !== this.holder) p.carry = null; this.offRim(p); }
    if (this.dunk) this.dunkStep(dt);
    const b = this.ball;
    if (!b) { if (g.time >= this.nextAt) this.spawnBall(); return; }
    const h = b.holder;
    if (h) {
      if (this.dunk) return;
      // A labdás leesett, meghalt vagy elgáncsolták: elejti
      if (!h.alive) { if (h.x < 0 || h.x > w.W || h.y > w.H) this.reset(); else this.drop(h); return; }
      if (h.down > 0) { this.drop(h); return; }
      const q = this.hand(h, dt), e = q.low ? 1 : 1 - Math.exp(-22 * dt);
      // A kézhez simul; falon nem lóg át a túloldalra (különben elejtve a bútor belsejébe esne)
      let x = b.x - b.px + (q.x - (b.x - b.px)) * e, y = b.y - b.py + (q.y - (b.y - b.py)) * e;
      if (q.low && this.held < 0.15) y = q.y;
      const cy = h.y - h.height * 0.6, far = h.x + x + Math.sign(x) * BALL_R;
      if (this.wall(h.x, cy, far, cy) || this.wall(h.x, cy, h.x + x, h.y + y)) x = 0;
      // px, py kézben a játékos helye: így a következő lépés a hozzá képesti helyből indul
      b.px = h.x; b.py = h.y; b.x = h.x + x; b.y = h.y + y;
      b.spin = q.low ? h.facing * 5 : this.still > SPIN_AFTER ? 14 : 0;
      b.rot += b.spin * dt; b.trail = b.trail.map((_, i) => (i % 2 ? b.y : b.x));
      h.carry = { x, y: q.low ? Math.min(y - BALL_R * 0.8, -0.44 * h.mods.scale) : y + (q.two ? 0 : y < -h.height ? BALL_R : BALL_R * 0.5), two: q.two, low: q.low && this.still > 0 };
      // Ember a dobás gombbal zsákol, robot akkor, ha eldöntötte
      const src = g.slotOf(h).src;
      if (!h.grounded && h.vy > -7 && src instanceof Bot && src.wantDunk) this.tryDunk(h);
      return;
    }
    // Szabad labda: pattog, gurul, a palánkról és a gyűrűről visszapattan
    const vx = (b.x - b.px) * 0.9995, vy = (b.y - b.py) * 0.9995, oy = b.y, v = Math.hypot(vx, vy) / dt;
    b.px = b.x; b.py = b.y;
    b.x += vx; b.y += vy + GRAV * dt * dt;
    if (b.dead) {
      // Kosár után a hálón át lefelé csúszik, aztán kigurul
      const o = this.hoops.find((q) => Math.abs(b.x - q.x) < RIM.HW + 0.1 && b.y > q.y - 0.3 && b.y < q.y + RIM.NET + 0.25);
      if (o) this.slip(b, o, dt);
      spinBall(b, BALL_R, collidePoint(b, BALL_R, this.base as unknown as World, 0.55, 0.95), dt);
      if (g.time >= this.nextAt) this.spawnBall();
      return;
    }
    // Mindkettő számít (a palánk a pályától függetlenül), különben pl. guruló labda átmenne rajta
    // A saját kosárba dobott labda nem ér pontot, csak átcsúszik a hálón
    const net = this.hoops.find((o) => o.team !== null && o.team === b.from?.team && Math.abs(b.x - o.x) < RIM.HW && b.y > b.py && b.y >= o.y && b.y < o.y + RIM.NET + 0.25);
    if (net) this.slip(b, net, dt);
    const rim = !net && collidePoint(b, BALL_R, this.segs as unknown as World, 0.55, 0.9), hit = collidePoint(b, BALL_R, this.base as unknown as World, 0.62, 0.97), side = bounceSides(b, BALL_R, w.W);
    if ((hit || rim || side) && v > 3) sfx.bounce(pan(b.x));
    if (rim && v > 4) { const o = this.nearest(b.x); o.hitAt = g.time; o.power = Math.min(0.5, v * 0.03); }
    spinBall(b, BALL_R, hit, dt);
    for (const o of this.hoops) {
      if (oy < o.y && b.y >= o.y && Math.abs(b.x - o.x) < RIM.HW) {
        const team = b.from?.team;
        if (team !== undefined && team !== o.team) { this.score(o, team, 1, b.from, false); return; }
      }
    }
    if (b.x < -1 || b.x > w.W + 1 || b.y > w.H + 1 || (g.lava && b.y > g.lava.y) || g.time - b.at > STALE) { this.reset(); return; }
    // Gödörből kirepül; ahová senki sem jut el, onnan új labda
    const got = this.rescue.step(b, BALL_R, g.players.map((s) => s.p), dt, g.time);
    if (got === 'lost') { this.reset(); return; }
    if (got) { b.at = g.time; sfx.spring(pan(b.x)); g.effects.push(new Ring(b.x, b.y, '#ffd23b')); return; }
    // Aki a közelében van, felé nyúl
    for (const { p } of g.players) if (p.alive && p.down <= 0 && p.pushAnim <= 0 && p.tackle <= 0 && !p.doing && (b.x - p.x) * p.facing > -0.25 && Math.hypot(b.x - p.x, b.y - (p.y - 0.75 * p.height)) < REACH) p.carry = { x: b.x - p.x, y: b.y - p.y, two: true };
    // Felvétel: aki hozzáér (a dobó csak kicsit később)
    for (const { p, src } of g.players) {
      if (!p.alive || p.down > 0 || (p === b.from && g.time - b.at < REGRAB)) continue;
      if (Math.abs(p.x - b.x) > 0.5 || b.y < p.y - p.height - 0.3 || b.y > p.y + 0.2 || this.wall(p.x, p.y - 0.5, b.x, b.y)) continue;
      b.holder = p; b.from = p; b.at = g.time;
      b.px = p.x; b.py = p.y;   // kézben: a játékos helye
      this.held = this.still = this.beat = 0;
      p.speed = HOLD_SPEED;
      sfx.catch(pan(p.x));
      src.rumble?.(0.2, 0.4, 80);
      break;
    }
  }

  /** Tömör vonal (palánk is) van-e a két pont között. */
  private wall(x0: number, y0: number, x1: number, y1: number) { return this.g.world.segs.some((s) => s.kind === 'solid' && crossT(x0, y0, x1, y1, s.ax, s.ay, s.bx, s.by) !== null); }
  private nearest(x: number) { return Math.abs(x - this.hoops[0].x) < Math.abs(x - this.hoops[1].x) ? this.hoops[0] : this.hoops[1]; }

  /** A gyűrűn nem lehet megállni: aki ráesik, lepattan róla a pálya felé. */
  private offRim(p: Player) {
    if (!p.alive || !p.grounded || this.dunk?.p === p) return;
    const o = this.hoops.find((q) => Math.abs(p.y - q.y) < 0.12 && Math.abs(p.x - q.x) < BOARD.DX + P.R);
    if (!o) return;
    p.vx = -o.side * 5; p.vy = -7; p.grounded = false;
    o.hitAt = this.g.time; o.power = 0.5;
    sfx.spring(((p.x / this.g.world.W) * 2 - 1) * 0.8);
  }

  /** Zsákolás, ha a labdás a gyűrű közelében van a levegőben (a palánk elől vagy fölülről). */
  private tryDunk(p: Player): boolean {
    const o = this.hoops.find((q) => q.team !== p.team && Math.abs(p.x - q.x + q.side * 0.25) < DUNK.X && (p.x - q.x) * q.side < BOARD.DX - 0.1 && p.y - q.y < DUNK.Y && p.y > q.y - 1.4);
    if (!o || this.dunk || this.wall(p.x, p.y - 0.8, o.x - o.side * RIM.HW, o.y - 0.3)) return false;
    // Mindig más zsákolás jön, mint legutóbb; kétszer olyan gyakran a merészebbek közül
    const kinds = [0, 1, 2, 3, 3, 4, 4, 5, 5].filter((k) => k !== this.lastKind), kind = this.lastKind = kinds[Math.floor(Math.random() * kinds.length)];
    this.dunk = { p, o, kind, t: 0, x: p.x, y: p.y, from: [((this.ball!.x - p.x) * o.side) / p.mods.scale, (this.ball!.y - p.y) / p.mods.scale], jolts: p.jolts, done: false, yank: Math.random() < YANK.OFTEN, pulls: 0 };
    p.facing = o.side;
    p.act(`dunk${kind}` as Act);
    sfx.whoosh(((o.x / this.g.world.W) * 2 - 1) * 0.8);
    return true;
  }

  /** A gyűrű lehajlása: találat után rázkódik, a rajta lógó alatt meghajlik. */
  private dip(o: Hoop, time: number) {
    const since = time - o.hitAt;
    return Math.max(-0.05, 0.16 * o.power * Math.exp(-since * 5) * Math.cos(since * 26)) + (this.dunk?.done && this.dunk.o === o ? BEND : 0);
  }

  /** Ahol a zsákoló talppontja van, amikor a szögben (a függőlegeshez képest) a gyűrűn lóg, és ennyire húzza fel magát. */
  private hang(p: Player, o: Hoop, a: number, pull: number, dip: number): Vec {
    const s = p.mods.scale, x = -CLEAR.ARM, y = 0.574 - 0.2 * pull, c = Math.cos(a), sn = Math.sin(a);
    return { x: o.x + o.side * (s * (x * c + y * sn) - RIM.HW - 0.02), y: o.y + dip + s * (y * c - x * sn + hipAt(a)) };
  }

  /** A zsákoló a gyűrű elé ugrik, a csúcson hátrafeszül, beleveri a labdát, kileng a gyűrűn (néha meg is rángatja), aztán leugrik.
   *  A teste végig a gyűrű előtt marad. Közben meg lehet lökni. */
  private dunkStep(dt: number) {
    const d = this.dunk!, { p, o } = d, b = this.ball, s = p.mods.scale, side = o.side, topX = -CLEAR.TOP * s;
    // Ha a gyűrű alól (vagy fölül) indul, előbb kilép elé
    const x0 = (d.x - o.x) * side, round = x0 > topX + 0.15, act = DUNK_FLY[d.kind], fly = act + (round ? 0.14 : 0);
    d.t += dt;
    if (!p.alive || p.jolts !== d.jolts || p.down > 0 || (!d.done && b?.holder !== p)) { this.dunk = null; p.carry = null; p.stopAct(); if (!d.done) this.drop(p); return; }
    const k = Math.min(1, d.t / fly), u = Math.min(1, k / SLAM_AT);
    p.vx = 0; p.vy = 0; p.grounded = false; p.facing = side;
    p.doingT = k < 1 ? k * act : act + Math.min(0.5, d.t - fly);
    if (!d.done && b) {
      // Felugrás: gyorsan indul, a csúcson egy pillanatra megáll a levegőben; aztán lecsap
      const topY = o.y + 0.72 * s, w = Math.max(0, (k - SLAM_AT) / (1 - SLAM_AT)), up = Math.min(1, u / 0.9), to = this.hang(p, o, -SNAP, 0, BEND);
      const wait = round ? 0.35 : 0, rise = Math.max(0, (up - wait) / (1 - wait));
      const y0 = round ? d.y + ((d.y > o.y ? Math.max(d.y, o.y + RIM.NET + 1.06 * s) : Math.min(d.y, o.y - 0.1)) - d.y) * easeInOut(Math.min(1, up / wait)) : d.y;
      const x = o.x + side * (x0 + (topX - x0) * easeInOut(round ? Math.min(1, up / 0.5) : up)), y = y0 + (topY - y0) * (1 - (1 - rise) ** 2);
      p.x = x + (to.x - x) * w * w; p.y = y + (to.y - y) * w * w;
      const lean = side * (dunkLean(d.kind, u) * (1 - w) + SNAP * w);
      p.lean = lean;
      const at = dunkPath(d.kind, u, d.from), sp = d.kind === 5 ? saltoE(k) : 1, spun = sp < 1 ? spinPoint(side * at[0], at[1], side * Math.PI * 2 * sp) : [side * at[0], at[1]];
      const [lx, ly] = leanPoint(spun[0], spun[1], lean), ax = p.x + lx * s, ay = p.y + ly * s;
      // Lecsapáskor a labda a gyűrű pereme fölött előre, aztán le
      b.px = p.x; b.py = p.y; b.x = ax + (o.x - side * 0.08 - ax) * (1 - (1 - w) ** 2); b.y = ay + (o.y - 0.05 - ay) * w ** 3;
      b.trail.splice(0, 2); b.trail.push(b.x, b.y);
      // A kéz a test forgatása előtti helyen fogja (lecsapáskor felülről)
      const [cx, cy] = w ? unlean((b.x - p.x) / s, (b.y - p.y) / s - 0.16 * w, lean) : [side * at[0], at[1]], two = d.kind === 1 || d.kind === 5;
      p.carry = { x: cx * s, y: (cy - (two ? 0.1 * w : 0)) * s, two, other: d.kind === 3 && u > 0.5 };
      if (k >= 1) {
        d.done = true; b.holder = null; b.x = o.x; b.y = o.y + 0.05; b.px = b.x; b.py = b.y - 14 * dt;
        this.score(o, p.team, 2, p, true);
      }
    } else {
      const t = d.t - fly, pull = d.yank ? pullAt(t) : 0, n = d.yank ? YANK.PULLS.filter((q) => t >= q[2]).length : 0;
      // Minden húzás végén a teljes súlya a gyűrűre esik
      if (n > d.pulls) {
        const big = YANK.PULLS[n - 1][3];
        d.pulls = n; o.hitAt = this.g.time; o.power = 0.95 * big;
        this.g.addShake(0.2 * big); this.g.slotOf(p).src.rumble?.(0.5, 0.5, 90);
        sfx.bounce(((o.x / this.g.world.W) * 2 - 1) * 0.8);
      }
      const dip = this.dip(o, this.g.time), at0 = d.yank ? yankSwing : swing, a = at0(t), at = this.hang(p, o, a, pull, dip);
      p.x = at.x; p.y = at.y; p.lean = -a * side; p.grip = { t, pull, lag: d.yank ? 0.11 * (a - at0(Math.max(0, t - dt))) / dt : undefined };
      const [cx, cy] = unlean((o.x - side * (RIM.HW + 0.02) - p.x) / s, (o.y + dip - p.y) / s, p.lean);
      p.carry = { x: cx * s, y: cy * s, two: d.kind === 1 || d.kind === 5 || (d.yank && t > 0.12), other: d.kind === 3, rim: true };
      if (t > (d.yank ? DUNK.YANK : DUNK.HANG)) { this.dunk = null; p.carry = p.lean = p.grip = null; p.stopAct(); p.vx = -side * 2.6; p.vy = -1; o.hitAt = this.g.time; o.power = BEND / 0.16; }   // elengedve a gyűrű visszarúg
    }
  }

  /** Dobás (a lökés gomb a labdással): a palánk felé (célzássegítés), vagy előre ívben. A
   *  gyűrűhöz közel, a levegőben zsákolás. */
  throw(p: Player) {
    const b = this.ball, g = this.g;
    if (!b || b.holder !== p || this.dunk) return;
    if (!p.grounded && this.tryDunk(p)) return;
    // A feje fölül engedi el (ha oda felfér)
    const rx = p.x + p.facing * 0.12, ry = p.y - p.height - 0.24;
    [b.x, b.y] = this.wall(p.x, p.y - 0.5, rx, ry - BALL_R) ? [p.x, p.y - 0.6] : [rx, ry];
    let vx: number, vy: number;
    const t = this.target(p), far = t ? Math.abs(t.x - b.x) : 0;
    const arc = t && far < ASSIST ? this.arc(b, t) ?? lob(t.x - b.x, t.y - 0.1 - b.y, 60) : null;
    if (arc) {
      // Hiba: az erő (és így a hossz) szóródik
      const miss = MISS.BASE + MISS.FAR * far + (Math.abs(p.vx) > 2 ? MISS.RUN : 0) + (pressed(g, p) ? MISS.PRESS : 0);
      const f = 1 + ((scatter() - MISS.SHORT) * miss) / (2 * Math.max(1.5, far));
      vx = arc[0] * f; vy = arc[1] * f;
    } else { vx = p.facing * 8; vy = -9; }
    const dt = 1 / 60;
    b.holder = null; b.from = p; b.at = g.time;
    this.shot = { t: g.time, x: b.x, y: b.y };
    b.px = b.x - (vx + (arc ? 0 : p.vx * 0.2)) * dt; b.py = b.y - vy * dt; b.spin = -p.facing * 6;
    p.carry = null; p.act('shoot');
    sfx.throw(((b.x / g.world.W) * 2 - 1) * 0.8);
  }

  /** Ív a gyűrűbe: a legalacsonyabb szögből, amivel akadály (palánk, polc, bútor) nélkül, felülről esik bele. */
  private arc(b: Vec, o: Hoop, own = this.segs.segs): [number, number] | null {
    const x0 = Math.min(b.x, o.x) - 1, x1 = Math.max(b.x, o.x) + 1, near = [...this.base.segs, ...own].filter((s) => Math.max(s.ax, s.bx) > x0 && Math.min(s.ax, s.bx) < x1);
    for (let deg = 46; deg <= 82; deg += 3) {
      const v = lob(o.x - b.x, o.y - 0.1 - b.y, deg);
      if (!v || Math.hypot(...v) > 23) continue;
      let ok = true;
      const T = Math.abs(o.x - b.x) / Math.abs(v[0]), n = Math.ceil(T * 40);
      for (let i = 1; ok && i < n; i++) {
        const t = (i / n) * T, x = b.x + v[0] * t, y = b.y + v[1] * t + (GRAV * t * t) / 2, down = v[1] + GRAV * t > 0;
        if (Math.abs(x - o.x) < RIM.HW - BALL_R && y > o.y - 0.4) break;
        ok = y > 0.2 && !near.some((s) => (s.kind === 'solid' || down) && closestSegSeg(x, y, x, y, s.ax, s.ay, s.bx, s.by).d2 < BALL_R * BALL_R);
      }
      if (ok) return v;
    }
    return null;
  }

  /** A célzássegítés palánkja: amerre néz (és ahová dobhat), a közelebbi. */
  private target(p: Player): Hoop | null {
    return this.hoops.filter((o) => o.team !== p.team && Math.sign(o.x - p.x) === p.facing).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0] ?? null;
  }

  /** Elejti (meglökték, elgáncsolták, leesett): felpattan a helyén. */
  drop(p: Player) {
    const b = this.ball;
    if (!b || b.holder !== p) return;
    const dt = 1 / 60;
    if (this.dunk?.p === p) { this.dunk = null; p.stopAct(); }
    // Falon túlra ne kerüljön
    if (this.wall(p.x, p.y - 0.5, b.x, b.y)) { b.x = p.x; b.y = p.y - 0.6; }
    b.holder = null; b.from = p; b.at = this.g.time; p.carry = null;
    b.px = b.x - p.vx * 0.4 * dt; b.py = b.y + 4 * dt;
  }

  private score(o: Hoop, team: number, n: number, by: Player | null, dunk: boolean) {
    const g = this.g, x = o.x, y = o.y + 0.3, b = this.ball!, pan = ((x / g.world.W) * 2 - 1) * 0.8;
    g.addScore(team, n);
    g.lastScore = { t: g.time, x, y };
    const far = Math.abs(this.shot.x - x) > 6;
    g.plays.push(dunk ? ballPlay(g, DUNKS[this.dunk?.kind ?? 0], 6 + ((this.dunk?.kind ?? 0) > 2 ? 0.8 : 0), x, y, by) : ballPlay(g, far ? 'Távoli kosár' : 'Kosár', far ? 3.4 : 2.8, x, y, by, this.shot));
    const c = g.teamColor(team);
    o.hitAt = g.time; o.power = dunk ? 1 : 0.35;
    // Felirat nincs: a zsákolás nagyot szól (rázkódás, konfetti), a dobott kosár csak egy kis szikra
    if (dunk) {
      g.effects.push(new Sparks(x, y, c, 60, 13, 0.7), new Sparks(x, y, '#ffffff', 20, 9, 0.4), new Ring(x, y, c), new Ring(x, y, '#ffffff'), new Confetti(x, y - 0.3, 50, 11, 2.2));
      g.addShake(0.5);
      sfx.slam(pan, true);
    } else g.effects.push(new Sparks(x, y + 0.2, c, 16, 5, 0.4), new Ring(x, y, c));
    sfx.score(pan);
    for (const s of g.players) if (s.p.team === team) { s.src.rumble?.(dunk ? 0.9 : 0.4, 0.6, dunk ? 300 : 180); s.src.sound?.('point'); if (s.p === by && !dunk && by.grounded) by.act('cheer'); }
    b.dead = true;
    this.next(RESET);
  }

  /** Mikor és hova jön új labda. */
  private next(wait: number) { this.nextAt = this.g.time + wait; this.start = elsewhere(this.starts, this.start); }
  private reset() { this.ball = null; this.next(LOST); }

  /** Új labda a kezdőpont fölül leesik; to: rögtön valaki kezében (bemutató). */
  spawnBall(to: Player | null = null) {
    const at = to ? { x: to.x, y: to.y - 0.6 } : this.start;
    this.ball = Object.assign(newBall(at.x, at.y, this.g.time), { holder: to });
    if (to) { this.ball.px = to.x; this.ball.py = to.y; this.ball.from = to; } else { this.ball.px += (Math.random() - 0.5) * SERVE / 30; sfx.respawn(0); }
  }

  /** A gépi játékos célja: labdával a palánk elé, különben a labda (vagy aki viszi). Ha épp nincs labda, ahová jön. */
  goalFor(p: Player, dunk = false): Vec | null {
    const b = this.ball;
    if (!b || b.dead) return { x: this.start.x, y: this.start.y + 1.6 };
    if (b.holder === p) {
      const t = this.hoops.filter((o) => o.team !== p.team).sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0];
      return dunk ? this.under(t, 0.6) : this.shotSpot(p, t) ?? this.under(t, 0.6);   // a palánk alá zsákolni, vagy ahonnan jól be tudja dobni
    }
    if (b.holder && !this.g.isEnemy(p, b.holder)) {
      // A társánál van: a palánk felé fut, a lepattanóhoz
      const t = this.hoops.find((o) => o.team !== null && o.team !== p.team) ?? this.nearest(p.x);
      return this.near(t, 3);
    }
    return b.holder ? { x: b.holder.x, y: b.holder.y } : this.rescue.out(b.x, (b.x - b.px) * 60) ?? { x: b.x, y: b.y };
  }

  /** A labda a hálóban: középre húzódik, és lassan csúszik lefelé. */
  private slip(b: Ball, o: Hoop, dt: number) { b.x += (o.x - b.x) * 0.25; b.px = b.x; b.y = Math.min(b.y, b.py + 7 * dt); }

  /** A csapat kosara előtt (kezdéskor és újraéledéskor itt áll). */
  home(team: number): Vec | undefined { const o = this.hoops.find((x) => x.team === team); return o && this.near(o, 1.5); }

  /** Ahonnan ebbe a gyűrűbe szabad az ív (a pálya felől, járható vonalon, nem gödörben; a gyűrű alól túl meredek), és milyen messze van tőle oldalt. */
  private spotsOf(o: Hoop) {
    let r = this.spots.get(o);
    if (r) return r;
    const w = this.g.world;
    this.spots.set(o, r = []);
    for (const [seg, s] of navFor(w).segs.entries()) {
      if (!s.walkable || s.kind === 'spring') continue;
      for (let x = Math.min(s.ax, s.bx) + 0.3; x <= Math.max(s.ax, s.bx) - 0.3; x += 0.4) {
        const far = (o.x - x) * o.side, y = World.yAt(s, x);
        if (far > 1.5 && far < 6.5 && !this.rescue.rim(x, y, x) && this.arc({ x, y: y - 1.2 }, o)) r.push({ x, y, seg, far });
      }
    }
    return r;
  }
  /** A palánk elé kb. d távolságra, ahonnan dobni is lehet. */
  private near(o: Hoop, d: number): Vec { return this.spotsOf(o).slice().sort((a, b) => Math.abs(a.far - d) - Math.abs(b.far - d))[0] ?? this.under(o, d); }
  /** Innen a legjobb dobóhely: gyorsan odaér, közel van a gyűrűhöz, és nem áll ott ellenfél (a levegőben az marad, ami volt). */
  private shotSpot(p: Player, o: Hoop) {
    const nav = navFor(this.g.world), at = p.grounded ? segAt(this.g.world, p.x, p.y) : -1, was = this.spot;
    if (at < 0) return was?.p === p && was.o === o ? was.s : null;
    const foes = this.g.players.filter((q) => q.p.alive && this.g.isEnemy(p, q.p)).map((q) => q.p);
    let best: Spot | null = null, bc = Infinity;
    for (const s of this.spotsOf(o)) { const c = nav.cost(at, s.seg, p.x, s.x) + 0.3 * s.far + (foes.some((q) => Math.hypot(q.x - s.x, q.y - s.y) < 1.8) ? 1.2 : 0); if (c < bc) { bc = c; best = s; } }
    this.spot = best && { p, o, s: best };
    return best;
  }

  /** A palánk elé d távolságra, de a palánk talajáról nem lelógva. */
  private under(o: Hoop, d: number): Vec {
    const y = floorUnder(this.g.world, o), s = this.g.world.segs.find((q) => q.walkable && Math.min(q.ax, q.bx) <= o.x && Math.max(q.ax, q.bx) >= o.x && Math.abs(World.yAt(q, o.x) - y) < 0.01), x = o.x - o.side * d;
    return { x: s ? Math.max(Math.min(s.ax, s.bx) + 0.2, Math.min(Math.max(s.ax, s.bx) - 0.2, x)) : x, y };
  }

  /** A gépi játékos dobjon-e most (a dobóhelyén áll, és van szabad ív): merre van a palánk, vagy 0. */
  shotFor(p: Player) {
    const s = this.spot;
    if (this.holder !== p || this.held < 0.25 || !p.grounded || s?.p !== p || Math.hypot(s.s.x - p.x, s.s.y - p.y) > 0.6) return 0;
    if (pressed(this.g, p) && this.held < 3) return 0;   // szorongatva mellémenne: előbb elfut előle
    return this.arc({ x: p.x, y: p.y - 1.2 }, s.o) ? s.o.side : 0;
  }
  /** Van-e a legközelebbi palánkja előtt talaj, ahonnan a gépi játékos zsákolni tud. */
  dunkSpot(p: Player) {
    const t = this.hoops.filter((o) => o.team !== p.team).sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0];
    const x = t.x - t.side * 0.7, d = floorUnder(this.g.world, { x, y: t.y }) - t.y;
    return d > 1.5 && d < 3.25;
  }
  /** Felugorhat-e innen a gépi játékos zsákolni (a palánk talaján, előtte áll). */
  dunkFor(p: Player): number {
    const o = this.holder === p && p.grounded ? this.hoops.find((q) => q.team !== p.team && Math.abs(p.x - q.x + q.side * 1.1) < 0.45 && p.y - q.y > 1.5 && p.y - q.y < 3.25) : null;
    return o ? o.side : 0;
  }

  /** A palánk egyik fele: hátul a tartója, a palánk és a gyűrű távoli íve; elöl a gyűrű közeli íve és a háló eleje. */
  private drawHoop(ctx: CanvasRenderingContext2D, ppu: number, o: Hoop, time: number, front: boolean) {
    const c = o.team === null ? ORANGE : this.g.teamColor(o.team), since = time - o.hitAt;
    // Találat után rázkódik: a gyűrű lebillen, a háló meglebben
    const w = o.power * Math.exp(-since * 5) * Math.cos(since * 26), dip = this.dip(o, time), sw = o.power * Math.exp(-since * 3.2);
    const X = (x: number) => (o.x + x * o.side) * ppu, Y = (y: number) => (o.y + y) * ppu, bx = BOARD.DX, k = BOARD.SKEW, th = Math.max(2.5, ppu * 0.07);
    const ry = 0.13, NW = RIM.NW;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    if (!front) {
      // A falra szerelve: konzol a palánk mögött
      const ax = bx + 0.24;
      ctx.globalAlpha = 0.45; ctx.strokeStyle = '#9fb0c8'; ctx.lineWidth = Math.max(2, ppu * 0.06);
      ctx.beginPath(); ctx.moveTo(X(ax), Y(0.35)); ctx.lineTo(X(ax), Y(-0.75)); ctx.moveTo(X(ax), Y(-0.35));
      ctx.lineTo(X(bx), Y(-0.45)); ctx.moveTo(X(ax), Y(0.25)); ctx.lineTo(X(bx), Y(-0.05)); ctx.stroke();
      // Palánk térben: a közeli széle kijjebb és lejjebb, a távoli beljebb és feljebb
      const quad = (t: number, b: number, m: number) => { ctx.beginPath(); ctx.moveTo(X(bx + k * m + dip * 0.3), Y(t + 0.09 * m)); ctx.lineTo(X(bx - k * m + dip * 0.3), Y(t - 0.06 * m)); ctx.lineTo(X(bx - k * m), Y(b - 0.09 * m)); ctx.lineTo(X(bx + k * m), Y(b + 0.09 * m)); ctx.closePath(); };
      ctx.globalAlpha = 0.28; ctx.fillStyle = '#dcecff'; quad(-BOARD.TOP, BOARD.BOT, 1); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#eef5ff'; ctx.lineWidth = th; ctx.shadowColor = o.team === null ? '#9fd3ff' : c; ctx.shadowBlur = ppu * 0.2; ctx.stroke();
      ctx.shadowBlur = 0; ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.5, ppu * 0.035); quad(-0.68, -0.12, 0.5); ctx.stroke();
      // Gyűrű rögzítése és távoli íve
      ctx.strokeStyle = c; ctx.lineWidth = th;
      ctx.beginPath(); ctx.moveTo(X(bx), Y(0)); ctx.lineTo(X(RIM.HW), Y(dip * 0.4)); ctx.stroke();
      ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.ellipse(X(0), Y(dip), RIM.HW * ppu, ry * ppu, -dip * o.side, Math.PI, Math.PI * 2); ctx.stroke();
    }
    // Háló: a gyűrű (közeli vagy távoli) ívéről lefelé szűkülő, keresztbe fonott zsinórok
    const N = 6, rows = 4, z = front ? 1 : -1;
    const pt = (i: number, r: number): [number, number] => {
      const a = (i / N) * Math.PI, q = r / rows, hw = RIM.HW + (NW - RIM.HW) * Math.sqrt(q) + 0.09 * sw * Math.sin(Math.PI * q) * Math.abs(Math.cos(since * 9)), up = 0.35 * sw * q * Math.max(0, Math.sin(since * 11));
      return [X(-Math.cos(a) * hw + 0.05 * w * q), Y(dip * (1 - q) + RIM.NET * q - up + z * ry * Math.sin(a) * (hw / RIM.HW))];
    };
    ctx.globalAlpha = front ? 0.95 : 0.4; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, ppu * 0.02);
    ctx.beginPath();
    for (let r = 0; r < rows; r++) for (let i = 0; i < N; i++) for (const d of [0, 1]) { const p = pt(i + d, r), q = pt(i + 1 - d, r + 1); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    ctx.stroke();
    if (front) {
      ctx.globalAlpha = 1; ctx.strokeStyle = c; ctx.lineWidth = th; ctx.shadowColor = c; ctx.shadowBlur = ppu * (0.2 + 0.4 * sw);
      ctx.beginPath(); ctx.ellipse(X(0), Y(dip), RIM.HW * ppu, ry * ppu, -dip * o.side, 0, Math.PI); ctx.stroke();
      if (o.team !== null) {
        ctx.shadowBlur = 0; ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `bold ${Math.round(ppu * 0.26)}px system-ui, sans-serif`;
        // A palánk fölött; ha ott a kijelző (óra, állás) van, a palánk mellett, a pálya felé
        const beside = o.y - BOARD.TOP < 1.5 && o.x < 8;
        if (beside) ctx.textAlign = o.side < 0 ? 'left' : 'right';
        ctx.fillText(`${TEAM_NAMES[o.team]} kosár`, X(beside ? 0.25 : 0.2), Y(-BOARD.TOP + (beside ? 0.35 : -0.35)));
      }
    }
    ctx.restore();
  }

  /** A játékosok mögött: tartó, palánk, a gyűrű és a háló távoli fele. */
  drawBack(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    this.rescue.draw(ctx, ppu, time, '#ffd23b');
    for (const o of this.hoops) this.drawHoop(ctx, ppu, o, time, false);
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    const b = this.ball, wait = !b || b.dead;
    if (b) { drawTrail(ctx, b, BALL_R, ppu, ORANGE, b.holder && !this.dunk ? 0 : 1); drawBall(ctx, 'hoops', b.x * ppu, b.y * ppu, BALL_R * ppu, b.rot, b.dead ? Math.max(0, Math.min(1, (this.nextAt - time) * 4)) : 1); }
    if (wait && time < this.nextAt) drawNext(ctx, this.start, BALL_R, ppu, time, Math.min(1, (this.nextAt - time) / RESET), ORANGE);
  }

  /** A játékosok és a labda előtt: a gyűrű és a háló közeli fele. */
  drawFront(ctx: CanvasRenderingContext2D, ppu: number, time: number) { for (const o of this.hoops) this.drawHoop(ctx, ppu, o, time, true); }
}

/** A talaj a palánk alatt. */
function floorUnder(w: World, o: Vec): number {
  return Math.min(w.H, ...w.segs.filter((s) => s.walkable && Math.min(s.ax, s.bx) <= o.x && Math.max(s.ax, s.bx) >= o.x).map((s) => World.yAt(s, o.x)).filter((y) => y > o.y + 1));
}

/** A labdának: palánk, a gyűrű rögzítése és első széle, és a háló két oldala: a gyűrűbe csak felülről lehet beesni. */
function colliders(h: Hoop): WSeg[] {
  const bx = h.x + h.side * BOARD.DX, back = h.x + h.side * RIM.HW, front = h.x - h.side * RIM.HW, y1 = h.y + RIM.NET;
  return [seg(bx, h.y - BOARD.TOP, bx, h.y + BOARD.BOT), seg(back, h.y, bx, h.y), seg(front, h.y, h.x - h.side * RIM.NW, y1), seg(back, h.y, h.x + h.side * RIM.NW, y1), seg(h.x - RIM.NW, y1, h.x + RIM.NW, y1)];
}

/** Ívelt dobás sebessége a (dx, dy) pontba (dy lefelé pozitív) adott szögből, ha így már lefelé (legalább kb. 30°-ban)
 *  érkezik; különben null. */
function lob(dx: number, dy: number, deg: number): [number, number] | null {
  const X = Math.max(0.3, Math.abs(dx)), s = Math.sign(dx) || 1, th = (deg * Math.PI) / 180, den = 2 * Math.cos(th) ** 2 * (dy + X * Math.tan(th));
  if (den <= 0) return null;
  const v = Math.sqrt((GRAV * X * X) / den), vx = v * Math.cos(th);
  return -v * Math.sin(th) + GRAV * (X / vx) < 0.6 * vx ? null : [s * vx, -v * Math.sin(th)];
}
