/** Csillagvadászat: egy csillag jelenik meg (inkább magasan, a játékosoktól távol); aki megérinti, pontot kap,
 *  és a következő helye előre felvillan. Minden 5. csillag arany (3 pont). A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import { navFor, segAt, segBelow } from './nav';
import { pickAngle, scene } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { joy, type Player } from './player';
import { strokeStyle } from './render';
import { sfx } from './sfx';

/** A következő csillag ennyi ideig villog előre; ha ennyi ideig senki sem éri el, odébb ugrik. */
const WARN = 1, STALE = 25;
/** Ilyen magasan lebeg a talaj fölött, és ennyire kell megközelíteni. */
const FLOAT = 0.8, REACH = 0.55;
const COLOR = '#fff36a', GOLD = '#ffb020';

export class Stars {
  /** A csillag helye (null: még csak a jelzés látszik), a következő helye, mikor jelent meg. */
  star: (Vec & { gold: boolean; at: number }) | null = null;
  next: (Vec & { at: number }) | null = null;
  private count = 0;
  /** Ki kapta el az utolsót, és hányadikat egymás után. */
  private row: { p: Player | null; n: number } = { p: null, n: 0 };

  /** A pályagráf már a visszaszámlálás alatt elkészül (az első csillag elérhetőségéhez kell). */
  constructor(private g: Game) { navFor(g.world); }

  /** A cél (a gépi játékosnak is): a csillag, vagy ha még csak villog, a helye. */
  get target(): Vec | null { return this.star ?? this.next; }

  update() {
    const g = this.g;
    if (!this.star && !this.next) this.plan(0);
    if (this.next && g.time >= this.next.at) {
      this.star = { x: this.next.x, y: this.next.y, gold: this.count % 5 === 4, at: g.time };
      this.next = null;
    }
    const s = this.star;
    if (!s) return;
    // Láva alá került vagy senki sem éri el: odébb ugrik
    if ((g.lava && s.y > g.lava.y - 1) || g.time - s.at > STALE) { this.star = null; this.plan(WARN); sfx.hillMove(0); return; }
    for (const { p, src } of g.players) {
      if (!p.alive || Math.abs(p.x - s.x) > REACH || s.y < p.y - p.height - REACH || s.y > p.y + REACH) continue;
      const n = s.gold ? 3 : 1;
      this.row = { p, n: this.row.p === p ? this.row.n + 1 : 1 };
      this.film(s, p, n);
      g.addScore(p.team, n);
      g.lastScore = { t: g.time, x: s.x, y: s.y };
      this.count++;
      this.star = null;
      p.act(joy(p));
      const c = s.gold ? GOLD : COLOR;
      g.effects.push(new Sparks(s.x, s.y, c, s.gold ? 40 : 22, s.gold ? 10 : 7, 0.5), new Ring(s.x, s.y, c), new FloatText(`+${n}`, s.x, s.y - 0.9, p.color));
      sfx.star(((s.x / g.world.W) * 2 - 1) * 0.8, s.gold);
      src.rumble?.(0.4, 0.6, 150);
      src.sound?.('point');
      this.plan(WARN);
      break;
    }
  }

  /** Jelenet a visszajátszáshoz: mitől volt érdekes ez a csillag (a pont előtt hívandó). */
  private film(s: NonNullable<Stars['star']>, p: Player, n: number) {
    const g = this.g, others = g.players.map((o) => o.p).filter((q) => q !== p && q.team !== p.team && q.alive), d = (q: Player) => Math.hypot(q.x - s.x, q.y - 0.6 - s.y);
    const near = others.filter((q) => d(q) < 2.4).sort((a, b) => d(a) - d(b)), pushed = others.find((q) => q.lastHitBy === p && g.time - q.lastHitAt < 2.5 && d(q) < 7);
    const mine = g.scores.get(p.team) ?? 0, top = Math.max(0, ...others.map((q) => g.scores.get(q.team) ?? 0)), row = this.row.n;
    const [score, label, victim] = pickAngle([
      [2.4, 'Csillagfogás'], s.gold && [4, 'Arany csillag'],
      near.length > 1 && [4.2, 'Tülekedés a csillagért', near[0]], !!near.length && [3.4 + 0.5 * (2.4 - d(near[0])), 'Az orra elől kapta el', near[0]],
      pushed && [4.1, 'Félrelökte az útból', pushed],
      !p.grounded && p.jumpKind > 1 && [p.jumpKind === 3 ? 4.1 : p.jumpKind === 2 ? 3.9 : 3.5, p.jumpKind === 3 ? 'Trambulinról kapta el' : p.jumpKind === 2 ? 'Falról rugaszkodott érte' : 'Dupla ugrással'],
      row > 2 && [row > 3 ? 4.8 : 4.4, row > 3 ? 'Megállíthatatlan' : 'Három egymás után'],
      mine <= top && mine + n > top && top > 1 && [3.8, 'Átvette a vezetést'], g.time - s.at < 0.8 && [3.6, 'Villámgyors'],
    ]);
    scene(g, label, score, s.x, s.y, p, { victim, hold: 0.7, race: true });
  }

  /** A következő hely: járható pont fölött, inkább magasan és messze a játékosoktól, a láva fölött,
   *  és olyan helyen, ahová valaki el is tud jutni (a pályagráf szerint). */
  private plan(delay: number) {
    const g = this.g, w = g.world, ps = g.players.filter((s) => s.p.alive).map((s) => s.p);
    let best: Vec | null = null, bs = -Infinity;
    for (let i = 0; i < 24; i++) {
      const q = w.randomFloorPoint();
      const near = Math.min(6, ...ps.map((p) => Math.hypot(p.x - q.x, p.y - q.y)));
      const sc = near + (w.H - q.y) * 0.25 + Math.random() * 2 - (g.lava && q.y > g.lava.y - 2 ? 100 : 0)
        - (ps.some((p) => reaches(g, p, q)) ? 0 : 50);
      if (sc > bs) { bs = sc; best = q; }
    }
    this.next = { x: best!.x, y: best!.y - FLOAT, at: g.time + delay };
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    const n = this.next, s = this.star;
    if (n) {
      // Előrejelzés: halvány, villogó körvonal
      ctx.save();
      drawStar(ctx, n.x * ppu, n.y * ppu, 0.35 * ppu, time, COLOR, ppu, 0.25 + 0.25 * Math.sin(time * 18), false);
      ctx.restore();
    }
    if (s) {
      const k = Math.min(1, (time - s.at) * 4), bob = Math.sin(time * 3) * 0.08;
      ctx.save();
      drawStar(ctx, s.x * ppu, (s.y + bob) * ppu, (s.gold ? 0.58 : 0.45) * ppu * (0.5 + 0.5 * k), time, s.gold ? GOLD : COLOR, ppu, 1, true);
      if (s.gold) {
        ctx.fillStyle = '#000'; ctx.globalAlpha = 1; ctx.shadowBlur = 0;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `bold ${Math.round(ppu * 0.3)}px system-ui, sans-serif`;
        ctx.fillText('3', s.x * ppu, (s.y + bob) * ppu + ppu * 0.03);
      }
      ctx.restore();
    }
  }
}

/** Eljut-e a játékos (a földön állva vagy a legközelebbi talajról) a pontra. */
function reaches(g: Game, a: Vec, b: Vec) {
  const w = g.world, from = segAt(w, a.x, a.y + 0.05) >= 0 ? segAt(w, a.x, a.y + 0.05) : segBelow(w, a.x, a.y), to = segBelow(w, b.x, b.y - 0.1);
  return from >= 0 && to >= 0 && (from === to || navFor(w).next(from, to, a.x) !== null);
}

/** Ötágú csillag (lassan forog); fill: kitöltve, különben csak a körvonala. */
function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, color: string, ppu: number, alpha: number, fill: boolean) {
  strokeStyle(ctx, color, ppu, alpha);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5 + Math.sin(time * 1.5) * 0.25, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = color; ctx.fill(); }
  ctx.stroke();
}
