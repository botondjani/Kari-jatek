/** Foci: egy labda, két kapu a pálya két szélén, mindig két csapat. A labda a játékosokról lepattan (futva vezetni,
 *  fejjel ütni lehet), a lökés gombbal rúgni (jobb karral célozva, különben az ellenfél kapuja felé). Gól 1 pont.
 *  A Game hívja. */
import type { Game } from './game';
import { closestSegSeg, type Vec } from './geom';
import { TEAM_NAMES } from './lobby';
import type { Player } from './player';
import { collidePoint, crossT, type Pt } from './pointphys';
import { navFor, segAt } from './nav';
import { ballPlay } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { sfx } from './sfx';
import { World, type WSeg } from './world';

const BALL_R = 0.26, GRAV = 26;
/** Kapu: magasság és mélység. */
const GOAL = { H: 2.1, D: 1.1 };
/** Rúgás: ekkora sebességgel, ilyen közelről; ugyanaz a játékos ennyi időnként érhet a labdához; gól után ennyivel jön új
 *  labda; ha ennyi ideig senki sem ér hozzá, középen újra. */
const KICK_V = 15, KICK_REACH = 1.1, TOUCH_GAP = 0.12, RESET = 1.8, STALE = 15;
/** A labda sebességcsökkenése egy tervezési lépés (1/30 mp) alatt: két képkockányi 0,999. */
const DRAG = 0.999 ** 2;

export interface Goal { x: number; y: number; side: -1 | 1; /** Melyik csapat kapuja (ide a másik rúg); egy csapatnál null: bárki. */ team: number | null }

export class Soccer {
  goals: Goal[] = [];
  ball: (Pt & { from: Player | null; at: number }) | null = null;
  private nextAt = 3;
  private touched = new Map<Player, number>();
  /** Az utolsó érintés helye és ideje (a visszajátszáshoz). */
  private lastTouch = { t: 0, x: 0, y: 0 };
  /** Kapufák és háló mint vonalak (a labda ütközéséhez). */
  private segs: { segs: WSeg[] };

  constructor(private g: Game) {
    navFor(g.world);   // a pályagráf most készüljön el, ne az első robotnál / labdánál
    for (const side of [-1, 1] as const) this.goals.push(this.place(side));
    const teams = [...new Set(g.players.map((s) => s.p.team))].sort((a, b) => a - b);
    if (teams.length === 2) { this.goals[0].team = teams[0]; this.goals[1].team = teams[1]; }
    const segs: WSeg[] = [];
    for (const o of this.goals) {
      const back = o.x + o.side * GOAL.D, top = o.y - GOAL.H;
      segs.push(seg(o.x, top, back, top), seg(back, top, back, o.y));
    }
    this.segs = { segs };
  }

  /** Kapu helye a pálya egyik szélén: járható felületen, a szélhez közel, fölötte és mögötte szabad hely, alatta talaj.
   *  A kapu szája (x) a pálya közepe felé néz, a háló a szél felé. A jelöltek közül az, ahová a legtöbb helyről be lehet
   *  rúgni (és ami alacsonyan van). */
  private place(side: -1 | 1): Goal {
    const w = this.g.world, cands: { x: number; y: number; sc: number }[] = [];
    for (const s of w.segs) {
      if (!s.walkable) continue;
      for (let x = Math.min(s.ax, s.bx); x <= Math.max(s.ax, s.bx); x += 0.25) {
        const y = World.yAt(s, x), edge = side < 0 ? x : w.W - x;
        if (edge < 1.6 || edge > w.W * 0.35) continue;
        const x0 = Math.min(x, x + side * GOAL.D) - 0.2, x1 = Math.max(x, x + side * GOAL.D) + 0.2, top = y - GOAL.H - 0.3;
        // A kapu alatt végig talaj (a labda ne essen ki alóla), fölötte szabad hely, ne a bal felső kijelző mögött
        if (Math.min(s.ax, s.bx) > x0 + 0.2 || Math.max(s.ax, s.bx) < x1 - 0.2 || top < 0.5 || (x < 6 && top < 3.2)) continue;
        if (w.segs.some((o) => o !== s && Math.max(o.ax, o.bx) > x0 && Math.min(o.ax, o.bx) < x1 && Math.max(o.ay, o.by) > top && Math.min(o.ay, o.by) < y - 0.15)) continue;
        // Felülről nyitott (ne bútor belsejében)
        if ([x, x + side * GOAL.D].some((cx) => w.segs.some((o) => o.kind === 'solid' && crossT(cx, y - 0.1, cx, -1, o.ax, o.ay, o.bx, o.by) !== null))) continue;
        cands.push({ x, y, sc: -edge * 0.3 + y * 0.6 });
      }
    }
    if (!cands.length) return { x: side < 0 ? 2.5 : w.W - 2.5, y: w.H - 1, side, team: null };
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
    let best = top[0], bs = -Infinity;
    for (const c of top) {
      const o: Goal = { x: c.x, y: c.y, side, team: null };
      const pts = from.filter((f) => (f.x - c.x) * side < -1);
      const cover = pts.length ? pts.filter((f) => this.shot(f, o, true)).length / pts.length : 0;
      if (cover * 10 + c.sc > bs) { bs = cover * 10 + c.sc; best = c; }
    }
    return { x: best.x, y: best.y, side, team: null };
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
    const b = this.ball;
    const vx = (b.x - b.px) * 0.999, vy = (b.y - b.py) * 0.999, ox = b.x;
    b.px = b.x; b.py = b.y;
    b.x += vx; b.y += vy + GRAV * dt * dt;
    const hit = collidePoint(b, BALL_R, w, 0.6, 0.985) || collidePoint(b, BALL_R, this.segs as unknown as World, 0.4, 0.9);
    if (hit && Math.hypot(vx, vy) / dt > 4) sfx.bounce(pan(b.x));
    // Gól: a labda teljesen átment a gólvonalon, a kapu magasságán belül
    for (const o of this.goals) {
      const inside = o.side < 0 ? b.x < o.x - BALL_R : b.x > o.x + BALL_R, was = o.side < 0 ? ox < o.x - BALL_R : ox > o.x + BALL_R;
      if (inside && !was && b.y > o.y - GOAL.H && b.y < o.y + 0.3 && Math.abs(b.x - o.x) < GOAL.D + 0.5) {
        const team = o.team === null ? b.from?.team : this.goals.find((x) => x !== o)!.team!;
        if (team !== undefined) { this.score(o, team); return; }
      }
    }
    if (b.x < -1 || b.x > w.W + 1 || b.y > w.H + 1 || (g.lava && b.y > g.lava.y) || g.time - b.at > STALE) { this.reset(); return; }
    // Érintés: a labda lepattan a játékosról (fejről felfelé), és viszi a lendületét
    for (const { p } of g.players) {
      if (!p.alive || g.time - (this.touched.get(p) ?? -1) < TOUCH_GAP) continue;
      const top = p.y - p.height, dx = b.x - p.x;
      if (Math.abs(dx) > 0.3 + BALL_R || b.y < top - BALL_R || b.y > p.y + 0.05) continue;
      this.touched.set(p, g.time);
      const s = Math.sign(dx) || p.facing, cvx = (b.x - b.px) / dt, cvy = (b.y - b.py) / dt;
      let nvx: number, nvy: number;
      if (b.y < top + 0.3) { nvx = cvx * 0.4 + p.vx * 0.7 + p.facing * 1.5; nvy = -Math.max(6, Math.abs(cvy) * 0.7 + 3); sfx.bounce(pan(b.x)); }
      else { nvx = p.vx * 1.2 + s * 2.2; nvy = Math.min(cvy, -1.5); }
      // Csak a sebessége változik (ha a helyét tolnánk, falnak álló játékosnál a falon túlra kerülhetne)
      b.px = b.x - nvx * dt; b.py = b.y - nvy * dt;
      b.from = p; b.at = g.time;
      this.lastTouch = { t: g.time, x: b.x, y: b.y };
    }
  }

  /** Rúgás (a lökés gomb): ha elég közel van a labda; jobb karral célozva, különben az ellenfél kapuja felé (ha arra néz),
   *  vagy előre ívben. true, ha rúgott (akkor nem lök). */
  kick(p: Player): boolean {
    const b = this.ball, g = this.g;
    if (!b || !p.alive || Math.hypot(b.x - p.x, (b.y - (p.y - 0.4)) * 0.8) > KICK_REACH) return false;
    let vx: number, vy: number;
    const t = this.target(p), shot = Math.sign(t.x - b.x) === p.facing ? this.shot(b, t) : null;
    if (p.aiming) { const d = Math.hypot(p.aimX, p.aimY) || 1; vx = (p.aimX / d) * KICK_V; vy = (p.aimY / d) * KICK_V; }
    else if (shot) {
      // Célzássegítés: a szög kicsit szóródik (a távolsággal jobban)
      const e = (Math.random() - 0.5) * 2 * (0.02 + 0.003 * Math.abs(t.x - b.x)), c = Math.cos(e), sn = Math.sin(e);
      [vx, vy] = [shot[0] * c - shot[1] * sn, shot[0] * sn + shot[1] * c];
    } else { vx = p.facing * 11; vy = -7; }
    const dt = 1 / 60;
    b.px = b.x - (vx + p.vx * 0.3) * dt; b.py = b.y - vy * dt;
    b.from = p; b.at = g.time;
    this.lastTouch = { t: g.time, x: b.x, y: b.y };
    this.touched.set(p, g.time + 0.15);
    sfx.throw(((b.x / g.world.W) * 2 - 1) * 0.8);
    return true;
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
    const g = this.g, x = o.x + o.side * GOAL.D * 0.5, y = o.y - GOAL.H * 0.5, by = this.ball?.from;
    g.addScore(team, 1);
    g.lastScore = { t: g.time, x, y };
    const own = !!by && by.team !== team, k = this.lastTouch, far = Math.abs(k.x - x) > 8;
    g.plays.push(ballPlay(g, own ? 'Öngól' : far ? 'Távoli gól' : 'Gól', 4.2, x, y, by ?? null, k));
    const c = g.teamColor(team);
    g.effects.push(new Sparks(x, y, c, 45, 11, 0.6), new Ring(x, y, c), new Ring(x, y, '#ffffff'),
      new FloatText(by && by.team !== team ? 'Öngól! +1' : 'GÓL! +1', x - o.side * 1.2, y - 1.6, by?.color ?? c));
    sfx.score(((x / g.world.W) * 2 - 1) * 0.8);
    for (const s of g.players) if (s.p.team === team) s.src.rumble?.(0.6, 0.6, 250);
    this.reset();
  }

  private reset() { this.ball = null; this.nextAt = this.g.time + RESET; }

  /** Kezdőpont: a középhez közeli, alacsonyan lévő talaj fölött, ahová mindkét kapu elől el lehet jutni (ne egy
   *  elérhetetlen polcra essen). */
  private get kickoff(): Vec {
    if (this.k0) return this.k0;
    const w = this.g.world, nav = navFor(w), from = this.goals.map((o) => segAt(w, o.x, o.y - 0.1));
    const reach = (a: number, b: number) => a === b || (a >= 0 && b >= 0 && nav.next(a, b, nav.segs[a].ax) !== null);
    let best: Vec = { x: w.W / 2, y: 1 }, bs = -Infinity;
    for (const [i, s] of nav.segs.entries()) {
      if (!s.walkable || Math.abs(s.bx - s.ax) < 1.5) continue;
      const ok = from.every((f) => reach(f, i) && reach(i, f));
      // A középhez legközelebbi, felülről nyitott pont a vonalon (ne bútor belsejében)
      for (let x = Math.min(s.ax, s.bx) + 0.5; x <= Math.max(s.ax, s.bx) - 0.5; x += 0.25) {
        const y = World.yAt(s, x);
        if ([x - 0.6, x, x + 0.6].some((cx) => w.segs.some((o) => o.kind === 'solid' && crossT(cx, y - 0.1, cx, -1, o.ax, o.ay, o.bx, o.by) !== null))) continue;
        const sc = y * 0.6 - Math.abs(x - w.W / 2) - (ok ? 0 : 50);
        if (sc > bs) { bs = sc; best = { x, y: y - 1.6 }; }
      }
    }
    return (this.k0 = best);
  }
  private k0: Vec | null = null;

  /** Új labda a kezdőpont fölül leesik. */
  private spawnBall() {
    const k = this.kickoff, x = k.x + (Math.random() - 0.5) * 0.3;
    this.ball = { x, y: k.y, px: x, py: k.y, from: null, at: this.g.time };
    sfx.respawn(0);
  }

  /** A gépi játékos célja: a labdához legközelebbi társ a labda mögé megy (onnan a kapu felé rúg), a többi védekezik
   *  (a labda és a saját kapu közé). */
  goalFor(p: Player): Vec | null {
    const b = this.ball, g = this.g;
    if (!b) return null;
    const t = this.target(p), dir = Math.sign(t.x - b.x) || 1;
    const mates = g.players.filter((s) => s.p.alive && s.p.team === p.team).map((s) => s.p);
    const closest = mates.sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
    const own = this.goals.find((o) => o.team === p.team);
    // Védő: a saját kapu előtt, a kapu talaján, a labda felé eltolva
    if (closest !== p && own) {
      const s = navFor(g.world).segs[segAt(g.world, own.x, own.y)], x = (b.x + own.x) / 2;
      return { x: s ? Math.max(Math.min(s.ax, s.bx) + 0.4, Math.min(Math.max(s.ax, s.bx) - 0.4, x)) : x, y: own.y };
    }
    return { x: b.x - dir * 0.5, y: b.y + BALL_R };
  }

  /** Rúgjon-e most a gépi játékos: közel a labda, és a kapu felé néz. */
  shotFor(p: Player) {
    const b = this.ball;
    return !!b && Math.hypot(b.x - p.x, b.y - (p.y - 0.4)) < KICK_REACH * 0.9 && Math.sign(this.target(p).x - b.x) === p.facing;
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    for (const o of this.goals) {
      const X = o.x * ppu, Y = o.y * ppu, B = (o.x + o.side * GOAL.D) * ppu, T = (o.y - GOAL.H) * ppu;
      const c = o.team === null ? '#ffffff' : this.g.teamColor(o.team);
      ctx.save();
      ctx.lineCap = 'round';
      // Háló
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = Math.max(1, ppu * 0.02);
      for (let i = 1; i < 5; i++) { const y = T + ((Y - T) * i) / 5; ctx.beginPath(); ctx.moveTo(X, y); ctx.lineTo(B, y); ctx.stroke(); }
      for (let i = 1; i < 4; i++) { const x = X + ((B - X) * i) / 4; ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, Y); ctx.stroke(); }
      // Kapufa (a csapat színével)
      ctx.strokeStyle = c; ctx.lineWidth = Math.max(3, ppu * 0.08); ctx.shadowColor = c; ctx.shadowBlur = ppu * 0.2;
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X, T); ctx.lineTo(B, T); ctx.lineTo(B, Y); ctx.stroke();
      if (o.team !== null) {
        ctx.shadowBlur = 0; ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `bold ${Math.round(ppu * 0.26)}px system-ui, sans-serif`;
        ctx.fillText(`${TEAM_NAMES[o.team]} kapu`, (X + B) / 2, T - 0.35 * ppu);
      }
      ctx.restore();
    }
    const b = this.ball;
    if (b) {
      const X = b.x * ppu, Y = b.y * ppu, r = BALL_R * ppu;
      ctx.save();
      ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = ppu * 0.2;
      ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill();
      // Foltok (gurulva forognak)
      ctx.shadowBlur = 0; ctx.fillStyle = '#222';
      ctx.translate(X, Y); ctx.rotate(b.x / BALL_R);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, r * 0.2, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    } else if (time < this.nextAt) {
      // Ide jön az új labda: halvány kör, körülötte fogyó visszaszámláló ív
      const k = this.kickoff, left = Math.min(1, (this.nextAt - time) / RESET);
      ctx.save();
      ctx.strokeStyle = '#ffffff'; ctx.lineCap = 'round';
      ctx.globalAlpha = 0.45 + 0.25 * Math.sin(time * 14); ctx.lineWidth = Math.max(2, ppu * 0.04);
      ctx.beginPath(); ctx.arc(k.x * ppu, k.y * ppu, BALL_R * ppu, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.9; ctx.lineWidth = Math.max(3, ppu * 0.07); ctx.shadowColor = '#fff'; ctx.shadowBlur = ppu * 0.3;
      ctx.beginPath(); ctx.arc(k.x * ppu, k.y * ppu, BALL_R * 2 * ppu, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
}

/** Ütközési vonal (mint a pálya vonalai). */
function seg(ax: number, ay: number, bx: number, by: number): WSeg {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let nx = (by - ay) / len, ny = -(bx - ax) / len;
  if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
  return { ax, ay, bx, by, kind: 'solid', nx, ny, walkable: false, virtual: true };
}
