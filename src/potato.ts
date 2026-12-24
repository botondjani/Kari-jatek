/** Forró krumpli: egy játékosnál ketyeg a bomba, érintéssel adja tovább; akinél felrobban, életet veszít.
 *  A leesés nem visz el életet (a Game visszaadja), de a bomba a leesőnél marad, és közben is ketyeg. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import type { Player } from './player';
import { type Moment, pickAngle, type Play, playerTag } from './plays';
import { Blast, FloatText, Ring, Sparks } from './projectiles';
import { sfx } from './sfx';

/** Egy bomba ideje (véletlen a kettő között), a robbanás utáni szünet; átadás után ennyi ideig senkinek sem adható tovább,
 *  és ennyi ideig nem adható vissza annak, akitől jött. */
const FUSE = [10, 16], PAUSE = 1.5, PASS_GAP = 0.8, NO_BACK = 1.5;
/** A bomba sugara; ennyi ideig repül át a következő kezébe. */
const R = 0.19, FLY = 0.22;
/** Átadás: ennyire kell közel érni; a vivő ennyivel gyorsabb. */
const TOUCH = { DX: 0.6, DY: 1.0 }, SPEED = 1.15;
/** Aki leesik vele, annál visszatérés után legalább ennyi ideje van még (ne a képen kívül robbanjon). */
const LAND = 1.2;
/** A robbanás ennyire löki el a közelieket. */
const BLAST = { R: 2.6, VX: 11, VY: 9, STUN: 0.4 };

export class Potato {
  holder: Player | null = null;
  fuse = 0;
  total = 1;
  /** Ki adta át legutóbb (és meddig nem kaphatja vissza). */
  private from: { p: Player; until: number } | null = null;
  /** Mikor került a mostani vivőhöz, és honnan repült oda. */
  private got = { t: -9, x: 0, y: 0 };
  /** A következő bomba ideje (robbanás után, és a meccs elején). */
  private nextAt: number;
  private tickAt = 0;
  /** Leesett a bombával: hol. */
  private lost: Vec | null = null;
  /** Épp a bomba robban: ez a halál számít (a többi kiesés nem visz el életet). */
  exploding: Player | null = null;
  /** A robbanás előzményei a visszajátszáshoz: ki passzolta oda, és mikor (null: senki), ki volt még a közelben. */
  private last: { by: Player | null; at: Vec & { t: number }; near: Player[] } = { by: null, at: { t: 0, x: 0, y: 0 }, near: [] };
  /** Az átadások ideje. */
  private passes: number[] = [];
  /** Menekülési pontok a gépi játékosoknak. */
  private spots: Vec[];

  constructor(private g: Game) {
    this.nextAt = 3 + PAUSE;   // visszaszámlálás után
    this.spots = Array.from({ length: 16 }, () => g.world.randomFloorPoint());
  }

  update(dt: number) {
    const g = this.g, pan = (x: number) => ((x / g.world.W) * 2 - 1) * 0.8;
    for (const { p } of g.players) { p.speed = p === this.holder ? SPEED : 1; if (p !== this.holder) p.carry = null; }
    const h = this.holder;
    if (!h) {
      if (g.time < this.nextAt) return;
      const cands = g.players.filter((s) => s.p.alive && s.p.lives > 0);
      if (!cands.length) return;
      this.give(cands[Math.floor(Math.random() * cands.length)].p, null);
      this.fuse = this.total = FUSE[0] + Math.random() * (FUSE[1] - FUSE[0]);
      sfx.siren();
      return;
    }
    // Ketyegés: a vége felé egyre sűrűbben (leesve is)
    this.fuse -= dt;
    if (g.time >= this.tickAt) { sfx.tick(); this.tickAt = g.time + 0.12 + 0.75 * Math.max(0, this.fuse / this.total); }
    if (!h.alive) {
      // Leesett vele: nála marad, és közben is fogy az ideje
      this.lost ??= { x: Math.max(0, Math.min(g.world.W, h.x)), y: Math.min(g.world.H, h.y) };
      this.fuse = Math.max(this.fuse, LAND);
      return;
    }
    if (this.lost) {
      // Visszatért: a bomba utánarepül onnan, ahol leesett
      this.got = { t: g.time, ...this.lost }; this.lost = null;
      g.slotOf(h).src.rumble?.(0.6, 0.6, 250);
      g.effects.push(new FloatText('Bomba!', h.x, h.y - 1.5, '#ff8a3c'), new Ring(h.x, h.y - 0.6, '#ff8a3c'));
    }
    h.carry = { ...this.hold(h, g.time), two: true };
    if (this.fuse <= 0) { this.explode(h); return; }
    if (g.time - this.got.t < PASS_GAP || h.down > 0) return;   // elgáncsolva, a földön nem adja tovább
    // Átadás érintéssel (az előző vivő egy ideig nem kaphatja vissza; az éppen újraéledőnek és aki becsúszik neki, annak sem)
    for (const { p, src } of g.players) {
      if (p === h || !p.alive || p.invuln > 0 || p.slidesAt(h) || (this.from?.p === p && g.time < this.from.until)) continue;
      if (Math.abs(p.x - h.x) > TOUCH.DX || Math.abs(p.y - h.y) > TOUCH.DY) continue;
      this.give(p, h);
      this.passes = [...this.passes.slice(-5), g.time];
      h.act(Math.random() < 0.5 ? 'back' : 'twirl');
      sfx.catch(pan(p.x));
      src.rumble?.(0.5, 0.6, 150);
      break;
    }
  }

  /** A bomba helye a kezében (a talpponthoz képest): maga előtt tartja, és ahogy melegszik, egyre jobban dobálja. */
  private hold(h: Player, t: number) {
    const hot = 1 - Math.max(0, this.fuse / this.total), k = h.mods.scale;
    return { x: h.facing * 0.33 * k + 0.015 * Math.sin(t * 47) * hot, y: (-0.62 - (0.03 + 0.13 * hot) * Math.abs(Math.sin(t * (5 + 6 * hot)))) * k };
  }

  private give(p: Player, from: Player | null) {
    const o = this.holder, at = o ? this.hold(o, this.g.time) : null;
    this.got = { t: this.g.time, x: o ? Math.max(0, Math.min(this.g.world.W, o.x + at!.x)) : p.x, y: o ? Math.min(this.g.world.H, o.y + at!.y) : p.y - 5 };
    this.holder = p;
    this.from = from ? { p: from, until: this.g.time + NO_BACK } : null;
    this.g.effects.push(new FloatText('Bomba!', p.x, p.y - 1.5, '#ff8a3c'), new Ring(p.x, p.y - 0.6, '#ff8a3c'));
  }

  /** Jelenet a visszajátszáshoz: hogyan jutott idáig, akinél felrobbant. */
  play(h: Player): Play {
    const g = this.g, { by, at, near } = this.last, held = g.time - at.t, [score, label, victim, funny] = pickAngle([
      [3.4, 'Felrobbant a krumpli'], !!by && held < 1.8 && [5 - 0.4 * held, 'Az utolsó pillanatban passzolta oda', h, true],
      !!near.length && [4 + 0.4 * near.length, near.length > 1 ? 'Mindenkit elsodort' : 'Őt is elsodorta', near[0]],
      this.passes.filter((t) => g.time - t < 5).length > 3 && [4.5, 'Kézről kézre járt'], held > 7 && [3.9, 'Nem tudott megszabadulni tőle', undefined, true],
    ]), passed = victim === h;
    const boom: Moment = { t: g.time, end: g.time + 0.4, by: null, on: h, x: h.x, y: h.y - 0.8, kind: 'spot' };
    return { moments: passed ? [{ ...boom, ...at, end: at.t, by, kind: 'melee' }, boom] : [boom], end: boom.end, score, label, funny, who: playerTag(g, passed ? by : h), victim: victim ? playerTag(g, victim) : null };
  }

  private explode(h: Player) {
    const g = this.g, x = h.x + h.facing * 0.3, y = h.y - 0.7;
    this.last = { by: this.from?.p ?? null, at: { t: this.got.t, x: h.x, y: h.y - 0.6 }, near: g.players.map((s) => s.p).filter((p) => p !== h && p.alive && Math.hypot(p.x - x, p.y - 0.6 - y) < BLAST.R) };
    h.carry = null;
    g.effects.push(new Blast(x, y, BLAST.R), new Sparks(x, y, '#ffb050', 40, 12, 0.6), new Ring(x, y, '#ff8a3c'));
    sfx.explosion(((x / g.world.W) * 2 - 1) * 0.8);
    for (const { p, src } of g.players) {
      if (p === h || !p.alive) continue;
      const dx = p.x - x, dy = p.y - 0.6 - y, d = Math.hypot(dx, dy);
      if (d > BLAST.R) continue;
      const k = 1 - d / BLAST.R * 0.5;
      p.knockback(Math.sign(dx || 1) * BLAST.VX * k, -BLAST.VY * k, BLAST.STUN);
      src.rumble?.(0.6, 0.6, 200);
    }
    this.exploding = h;
    h.die();
    this.holder = null;
    this.from = null;
    this.nextAt = g.time + PAUSE;
  }

  /** A gépi játékos célja: a vivő a legközelebbi másikat üldözi, a többiek a vivőtől legtávolabbi pontra futnak. */
  goalFor(p: Player): Vec | null {
    const h = this.holder;
    if (!h) return null;
    if (h === p) {
      const t = this.g.players.map((s) => s.p).filter((q) => q !== p && q.alive && q.invuln <= 0)
        .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      return t ? { x: t.x, y: t.y } : null;
    }
    return this.spots.reduce((a, b) => (Math.hypot(b.x - h.x, b.y - h.y) > Math.hypot(a.x - h.x, a.y - h.y) ? b : a));
  }

  /** A bomba a vivő kezében (átadáskor ívben repül oda): kanóc (fogy), a végén szikra; a vége felé pirosan lüktet. */
  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    const h = this.holder;
    if (!h || !h.alive) return;
    const k = Math.max(0, this.fuse / this.total), at = this.hold(h, time), fly = Math.max(0, 1 - (time - this.got.t) / FLY), r = R * ppu;
    const X = (h.x + at.x + (this.got.x - h.x - at.x) * fly) * ppu, Y = (h.y + at.y + (this.got.y - h.y - at.y) * fly - Math.sin(Math.PI * fly) * 0.5) * ppu;
    const hot = 1 - k, pulse = 0.5 + 0.5 * Math.sin(time * (6 + 30 * hot));
    ctx.save();
    // Izzás
    ctx.globalAlpha = 0.25 + 0.5 * hot * pulse;
    const gr = ctx.createRadialGradient(X, Y, r * 0.5, X, Y, r * 2.6);
    gr.addColorStop(0, '#ff5a2a'); gr.addColorStop(1, 'rgba(255,90,42,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, r * 2.6, 0, Math.PI * 2); ctx.fill();
    // Test
    ctx.globalAlpha = 1;
    const body = ctx.createRadialGradient(X - r * 0.35, Y - r * 0.35, r * 0.1, X, Y, r);
    body.addColorStop(0, '#9a9ab0'); body.addColorStop(0.35, '#55556a'); body.addColorStop(1, '#2a2a36');
    ctx.fillStyle = body; ctx.strokeStyle = hot > 0.6 && pulse > 0.5 ? '#ff4a3a' : '#ff9a5a';
    ctx.lineWidth = Math.max(1.5, ppu * 0.04);
    ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Kupak a kanóc tövénél
    ctx.fillStyle = '#77778a'; ctx.fillRect(X + r * 0.25, Y - r * 1.05, r * 0.5, r * 0.3);
    // Kanóc: a fogyó idővel rövidül
    const fx = X + r * 0.5, fy = Y - r * 0.85, len = (0.08 + 0.26 * k) * ppu;
    const ex = fx + len * 0.6, ey = fy - len * 0.8;
    ctx.strokeStyle = '#c9a36a'; ctx.lineWidth = Math.max(2, ppu * 0.04);
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx + len * 0.1, fy - len * 0.6, ex, ey); ctx.stroke();
    // Szikra
    ctx.fillStyle = Math.floor(time * 20) % 2 ? '#fff6a0' : '#ffb030';
    ctx.shadowColor = '#ffb030'; ctx.shadowBlur = ppu * 0.25;
    ctx.beginPath(); ctx.arc(ex, ey, ppu * (0.05 + 0.025 * Math.sin(time * 40)), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
