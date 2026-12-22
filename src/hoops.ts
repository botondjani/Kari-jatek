/** Kosárlabda: egy labda, két palánk a pálya két szélén. Aki hozzáér a szabad labdához, felveszi; a lökés gombbal dob
 *  (jobb karral célozva, különben célzássegítéssel a palánk felé), meglökve vagy elgáncsolva elejti. Dobott kosár 1,
 *  zsákolás (labdával felülről a gyűrűbe ugrani) 2 pont. Egyéniben bármelyik palánkba lehet dobni, két csapatnál
 *  mindkettőnek a saját palánkja van. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import { TEAM_NAMES } from './lobby';
import type { Player } from './player';
import { collidePoint, crossT, type Pt } from './pointphys';
import { ballPlay } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { Rescue } from './rescue';
import { sfx } from './sfx';
import { World, type WSeg } from './world';

const BALL_R = 0.22, GRAV = 26;
/** Gyűrű: fél szélesség, magasság a talaj fölött; palánk: távolság a gyűrű közepétől, teteje és alja a gyűrűhöz képest. */
const RIM = { HW: 0.5, H: 2.95 }, BOARD = { DX: 0.62, TOP: 1.5, BOT: 0.35 };
/** A labdás lassabb; dobás után ennyi ideig nem veheti vissza; kosár után ennyivel jön új labda; ha ennyi ideig senki sem
 *  veszi fel, középen újra. */
const HOLD_SPEED = 0.9, REGRAB = 0.35, RESET = 1.5, STALE = 8;
/** Kiesett vagy elérhetetlen labda helyett ennyivel jön új. */
const LOST = 1;
/** Dobás: kézi célzásnál ekkora sebességgel; célzássegítés eddig a távolságig. */
const THROW_V = 13, ASSIST = 13;
const ORANGE = '#ff8a2a';

export interface Hoop { x: number; y: number; side: -1 | 1; /** Ki dob ide (két csapatnál), egyéniben null: bárki. */ attacker: number | null }

export class Hoops {
  hoops: Hoop[] = [];
  /** A labda (null: kosár után, amíg nem jön új). */
  ball: (Pt & { holder: Player | null; from: Player | null; at: number }) | null = null;
  private nextAt = 3;
  /** Az utolsó dobás helye és ideje (a visszajátszáshoz). */
  private shot = { t: 0, x: 0, y: 0 };
  /** A palánkok és a gyűrű végei mint vonalak (a labda ütközéséhez). */
  private segs: { segs: WSeg[] };
  private rescue: Rescue;
  /** Ide esik le az új labda. */
  private start: Vec;

  constructor(private g: Game) {
    for (const side of [-1, 1] as const) this.hoops.push(this.place(side));
    // Két csapat: a bal palánk az elsőé (oda a második dob), a jobb a másodiké
    const teams = [...new Set(g.players.map((s) => s.p.team))].sort((a, b) => a - b);
    if (g.teamPlay && teams.length === 2) { this.hoops[0].attacker = teams[1]; this.hoops[1].attacker = teams[0]; }
    const segs: WSeg[] = [];
    for (const h of this.hoops) {
      const bx = h.x + h.side * BOARD.DX, back = h.x + h.side * RIM.HW, front = h.x - h.side * RIM.HW;
      segs.push(seg(bx, h.y - BOARD.TOP, bx, h.y + BOARD.BOT), seg(back, h.y, bx, h.y), seg(front - 0.01, h.y, front + 0.01, h.y));
    }
    this.segs = { segs };
    this.rescue = new Rescue(g.world, this.hoops, GRAV);
    this.start = this.rescue.start(this.hoops.map((h) => ({ x: h.x, y: h.y + RIM.H - 0.1 })));
  }

  /** Palánk helye a pálya egyik szélén: járható pont a szélhez közel, fölötte szabad hely. */
  private place(side: -1 | 1): Hoop {
    const w = this.g.world;
    let best: Vec | null = null, bs = -Infinity;
    for (let i = 0; i < 200; i++) {
      const q = w.randomFloorPoint();
      const edge = side < 0 ? q.x : w.W - q.x;
      if (edge < 1 || edge > w.W * 0.35) continue;
      // A gyűrű és a palánk körül legyen szabad hely; inkább lent (könnyebb elérni); ne a bal felső kijelző mögött
      const ry = q.y - RIM.H, x0 = q.x - 0.9, x1 = q.x + 0.9;
      const blocked = w.segs.some((s) => Math.max(s.ax, s.bx) > x0 && Math.min(s.ax, s.bx) < x1 && Math.max(s.ay, s.by) > ry - BOARD.TOP && Math.min(s.ay, s.by) < ry + 0.8);
      const hud = q.x < 6 && ry - BOARD.TOP < 3.2;
      const sc = -edge * 0.4 + q.y * 0.5 - (blocked ? 8 : 0) - (hud ? 30 : 0) - (ry - BOARD.TOP < 0.5 ? 20 : 0) + Math.random();
      if (sc > bs) { bs = sc; best = q; }
    }
    const p = best ?? { x: side < 0 ? 2 : w.W - 2, y: w.H - 1 };
    return { x: p.x, y: p.y - RIM.H, side, attacker: null };
  }

  get holder() { return this.ball?.holder ?? null; }

  /** Ahová a labda kerül, ha kézben van (falnál nem lóg át a túloldalra, különben elejtve a bútor belsejébe esne). */
  private hand(p: Player): Vec {
    const y = p.y - p.height * 0.8, x = p.x + p.facing * 0.35, far = x + p.facing * BALL_R;
    return { x: this.g.world.segs.some((s) => s.kind === 'solid' && crossT(p.x, y, far, y, s.ax, s.ay, s.bx, s.by) !== null) ? p.x : x, y };
  }

  update(dt: number) {
    const g = this.g, w = g.world, pan = (x: number) => ((x / w.W) * 2 - 1) * 0.8;
    for (const { p } of g.players) p.speed = p === this.holder ? HOLD_SPEED : 1;
    if (!this.ball) {
      if (g.time >= this.nextAt) this.spawnBall();
      return;
    }
    const b = this.ball, h = b.holder;
    if (h) {
      // A labdás leesett, meghalt vagy elgáncsolták: elejti
      if (!h.alive) { if (h.x < 0 || h.x > w.W || h.y > w.H) this.reset(); else this.drop(h); return; }
      if (h.down > 0) { this.drop(h); return; }
      const prev = { x: b.x, y: b.y }, q = this.hand(h);
      b.px = b.x = q.x; b.py = b.y = q.y;
      // Zsákolás: a labdával felülről a gyűrűn át
      if (!h.grounded) for (const o of this.hoops) {
        if (prev.y < o.y && b.y >= o.y && Math.abs(b.x - o.x) < RIM.HW && (o.attacker === null || o.attacker === h.team)) { this.score(o, h.team, 2, h, true); return; }
      }
      return;
    }
    // Szabad labda: pattog, gurul, a palánkról és a gyűrűről visszapattan
    const vx = (b.x - b.px) * 0.9995, vy = (b.y - b.py) * 0.9995, oy = b.y;
    b.px = b.x; b.py = b.y;
    b.x += vx; b.y += vy + GRAV * dt * dt;
    const hit = collidePoint(b, BALL_R, w, 0.62, 0.97) || collidePoint(b, BALL_R, this.segs as unknown as World, 0.5, 0.9);
    if (hit && Math.hypot(vx, vy) / dt > 3) sfx.bounce(pan(b.x));
    for (const o of this.hoops) {
      if (oy < o.y && b.y >= o.y && Math.abs(b.x - o.x) < RIM.HW - BALL_R * 0.4) {
        const team = o.attacker ?? b.from?.team;
        if (team !== undefined) { this.score(o, team, 1, b.from, false); return; }
      }
    }
    if (b.x < -1 || b.x > w.W + 1 || b.y > w.H + 1 || (g.lava && b.y > g.lava.y) || g.time - b.at > STALE) { this.reset(); return; }
    // Gödörből kirepül; ahová senki sem jut el, onnan új labda
    const got = this.rescue.step(b, BALL_R, g.players.map((s) => s.p), dt);
    if (got === 'lost') { this.reset(); return; }
    if (got) { b.at = g.time; sfx.spring(pan(b.x)); g.effects.push(new Ring(b.x, b.y, '#ffd23b')); return; }
    // Felvétel: aki hozzáér (a dobó csak kicsit később)
    for (const { p, src } of g.players) {
      if (!p.alive || p.down > 0 || (p === b.from && g.time - b.at < REGRAB)) continue;
      if (Math.abs(p.x - b.x) > 0.5 || b.y < p.y - p.height - 0.3 || b.y > p.y + 0.2) continue;
      b.holder = p; b.from = p; b.at = g.time;
      p.speed = HOLD_SPEED;
      sfx.catch(pan(p.x));
      src.rumble?.(0.2, 0.4, 80);
      break;
    }
  }

  /** Dobás (a lökés gomb a labdással): jobb karral célozva, különben a palánk felé (célzássegítés), vagy előre ívben. */
  throw(p: Player) {
    const b = this.ball, g = this.g;
    if (!b || b.holder !== p) return;
    let vx: number, vy: number;
    const t = this.target(p);
    if (p.aiming) { const d = Math.hypot(p.aimX, p.aimY) || 1; vx = (p.aimX / d) * THROW_V; vy = (p.aimY / d) * THROW_V; }
    else if (t && Math.abs(t.x - b.x) < ASSIST) [vx, vy] = lob(t.x - b.x, t.y - 0.15 - b.y, 0.025 + 0.007 * Math.abs(t.x - b.x));
    else { vx = p.facing * 8; vy = -9; }
    const dt = 1 / 60;
    b.holder = null; b.from = p; b.at = g.time;
    this.shot = { t: g.time, x: b.x, y: b.y };
    b.px = b.x - (vx + p.vx * 0.2) * dt; b.py = b.y - vy * dt;
    sfx.throw(((b.x / g.world.W) * 2 - 1) * 0.8);
  }

  /** A célzássegítés palánkja: amerre néz (és ahová dobhat), a közelebbi. */
  private target(p: Player): Hoop | null {
    const ok = this.hoops.filter((o) => o.attacker === null || o.attacker === p.team);
    const ahead = ok.filter((o) => Math.sign(o.x - p.x) === p.facing);
    return (ahead.length ? ahead : []).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0] ?? null;
  }

  /** Elejti (meglökték, elgáncsolták, leesett): felpattan a helyén. */
  drop(p: Player) {
    const b = this.ball;
    if (!b || b.holder !== p) return;
    const dt = 1 / 60;
    b.holder = null; b.from = p; b.at = this.g.time;
    b.px = b.x - p.vx * 0.4 * dt; b.py = b.y + 4 * dt;
  }

  private score(o: Hoop, team: number, n: number, by: Player | null, dunk: boolean) {
    const g = this.g, x = o.x, y = o.y + 0.3;
    g.addScore(team, n);
    g.lastScore = { t: g.time, x, y };
    const far = Math.abs(this.shot.x - x) > 6;
    g.plays.push(dunk ? ballPlay(g, 'Zsákolás', 6, x, y, by) : ballPlay(g, far ? 'Távoli kosár' : 'Kosár', far ? 3.4 : 2.8, x, y, by, this.shot));
    const c = g.teamColor(team);
    g.effects.push(new Sparks(x, y, c, dunk ? 50 : 30, dunk ? 12 : 8, 0.6), new Ring(x, y, c), new Ring(x, y - 0.4, ORANGE),
      new FloatText(dunk ? `Zsákolás! +${n}` : `Kosár! +${n}`, x, y - 1.6, by?.color ?? c));
    sfx.score(((x / g.world.W) * 2 - 1) * 0.8);
    if (dunk) sfx.slam(((x / g.world.W) * 2 - 1) * 0.8, true);
    for (const s of g.players) if (s.p.team === team) s.src.rumble?.(0.6, 0.6, 250);
    this.ball = null;
    this.nextAt = g.time + RESET;
  }

  private reset() { this.ball = null; this.nextAt = this.g.time + LOST; }

  /** Új labda a kezdőpont fölül leesik. */
  private spawnBall() {
    const { x, y } = this.start;
    this.ball = { x, y, px: x, py: y, holder: null, from: null, at: this.g.time };
    sfx.respawn(0);
  }

  /** A gépi játékos célja: labdával a palánk elé, különben a labda (vagy aki viszi). */
  goalFor(p: Player): Vec | null {
    const b = this.ball;
    if (!b) return null;
    if (b.holder === p) {
      const t = this.hoops.filter((o) => o.attacker === null || o.attacker === p.team).sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0];
      return { x: t.x, y: t.y + RIM.H };   // a palánk alá (közben, ha elég közel ér, dob)
    }
    if (b.holder && !this.g.isEnemy(p, b.holder)) return null;
    return { x: b.x, y: b.y };
  }

  /** A gépi játékos dobjon-e most (a palánk felé néz, és elég közel van). */
  shotFor(p: Player) {
    const t = this.holder === p ? this.target(p) : null;
    return !!t && Math.abs(t.x - p.x) < 5 && p.grounded;
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    this.rescue.draw(ctx, ppu, time, '#ffd23b');
    for (const o of this.hoops) {
      const X = o.x * ppu, Y = o.y * ppu, bx = (o.x + o.side * BOARD.DX) * ppu;
      const c = o.attacker === null ? '#ffffff' : this.g.teamColor(o.attacker);
      ctx.save();
      ctx.lineCap = 'round';
      // Palánk
      ctx.strokeStyle = '#e8f0ff'; ctx.lineWidth = Math.max(3, ppu * 0.08); ctx.shadowColor = '#9fd3ff'; ctx.shadowBlur = ppu * 0.15;
      ctx.beginPath(); ctx.moveTo(bx, Y - BOARD.TOP * ppu); ctx.lineTo(bx, Y + BOARD.BOT * ppu); ctx.stroke();
      // Háló
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(1, ppu * 0.025);
      const hw = RIM.HW * ppu, nd = 0.55 * ppu;
      for (let i = 0; i <= 4; i++) {
        const a = X - hw + (2 * hw * i) / 4, b2 = X - hw * 0.55 + (1.1 * hw * i) / 4;
        ctx.beginPath(); ctx.moveTo(a, Y); ctx.lineTo(b2, Y + nd); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(X - hw * 0.78, Y + nd * 0.5); ctx.lineTo(X + hw * 0.78, Y + nd * 0.5); ctx.stroke();
      // Gyűrű (két csapatnál a dobó csapat színével)
      ctx.strokeStyle = o.attacker === null ? ORANGE : c; ctx.lineWidth = Math.max(3, ppu * 0.075); ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = ppu * 0.2;
      ctx.beginPath(); ctx.moveTo(X - hw, Y); ctx.lineTo(X + hw, Y); ctx.lineTo(bx, Y); ctx.stroke();
      if (o.attacker !== null) {
        ctx.shadowBlur = 0; ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `bold ${Math.round(ppu * 0.26)}px system-ui, sans-serif`;
        ctx.fillText(`${TEAM_NAMES[o.attacker]} ide dob`, X, Y - (BOARD.TOP + 0.3) * ppu);
      }
      ctx.restore();
    }
    const b = this.ball;
    if (b) {
      const X = b.x * ppu, Y = b.y * ppu, r = BALL_R * ppu, rot = b.holder ? 0 : b.x * 2.5;
      ctx.save();
      ctx.fillStyle = ORANGE; ctx.shadowColor = ORANGE; ctx.shadowBlur = ppu * 0.25;
      ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = '#5a2a00'; ctx.lineWidth = Math.max(1, ppu * 0.025);
      ctx.translate(X, Y); ctx.rotate(rot);
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke();
      ctx.beginPath(); ctx.arc(-r * 1.25, 0, r * 0.9, -0.8, 0.8); ctx.stroke();
      ctx.beginPath(); ctx.arc(r * 1.25, 0, r * 0.9, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
      ctx.restore();
    } else if (time < this.nextAt) {
      // Középen jelzi, hol jön az új labda
      ctx.save();
      ctx.globalAlpha = 0.3 + 0.3 * Math.sin(time * 14); ctx.strokeStyle = ORANGE; ctx.lineWidth = Math.max(2, ppu * 0.04);
      ctx.beginPath(); ctx.arc(this.start.x * ppu, this.start.y * ppu, BALL_R * ppu, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
}

/** Ívelt dobás sebessége a (dx, dy) pontba (dy lefelé pozitív): a legalacsonyabb szögből, amivel már lefelé
 *  (legalább kb. 30°-ban) érkezik, így felülről esik a gyűrűbe; err: az erő véletlen hibája (arány). */
function lob(dx: number, dy: number, err: number): [number, number] {
  const X = Math.max(0.3, Math.abs(dx)), s = Math.sign(dx) || 1;
  for (let deg = 45; deg <= 82; deg += 2) {
    const th = (deg * Math.PI) / 180, den = 2 * Math.cos(th) ** 2 * (dy + X * Math.tan(th));
    if (den <= 0) continue;
    const v = Math.sqrt((GRAV * X * X) / den), vx = v * Math.cos(th), down = -v * Math.sin(th) + GRAV * (X / vx);
    if (v > 22 || down < 0.6 * vx) continue;
    // Hiba: az erő (és így a hossz) szóródik, a távolsággal nő
    const f = 1 + (Math.random() - 0.5) * 2 * err;
    return [s * v * f * Math.cos(th), -v * f * Math.sin(th)];
  }
  return [s * 8, -12];
}

/** Ütközési vonal (mint a pálya vonalai). */
function seg(ax: number, ay: number, bx: number, by: number): WSeg {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let nx = (by - ay) / len, ny = -(bx - ax) / len;
  if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
  return { ax, ay, bx, by, kind: 'solid', nx, ny, walkable: false, virtual: true };
}
