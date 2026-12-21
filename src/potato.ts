/** Forró krumpli: egy játékosnál ketyeg a bomba, érintéssel adja tovább; akinél felrobban, életet veszít.
 *  A leesés itt nem büntet (a Game visszaadja az életet). A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import type { Player } from './player';
import { Blast, FloatText, Ring, Sparks } from './projectiles';
import { sfx } from './sfx';

/** Egy bomba ideje (véletlen a kettő között), a robbanás utáni szünet, a visszaadási tilalom. */
const FUSE = [10, 16], PAUSE = 1.5, NO_BACK = 1;
/** Átadás: ennyire kell közel érni; a vivő ennyivel gyorsabb. */
const TOUCH = { DX: 0.6, DY: 1.0 }, SPEED = 1.15;
/** A robbanás ennyire löki el a közelieket. */
const BLAST = { R: 2.6, VX: 11, VY: 9, STUN: 0.4 };

export class Potato {
  holder: Player | null = null;
  fuse = 0;
  total = 1;
  /** Ki adta át legutóbb (és meddig nem kaphatja vissza). */
  private from: { p: Player; until: number } | null = null;
  /** A következő bomba ideje (robbanás után, és a meccs elején). */
  private nextAt: number;
  private tickAt = 0;
  /** Épp a bomba robban: ez a halál számít (a többi kiesés nem visz el életet). */
  exploding: Player | null = null;
  /** Menekülési pontok a gépi játékosoknak. */
  private spots: Vec[];

  constructor(private g: Game) {
    this.nextAt = 3 + PAUSE;   // visszaszámlálás után
    this.spots = Array.from({ length: 16 }, () => g.world.randomFloorPoint());
  }

  update(dt: number) {
    const g = this.g, pan = (x: number) => ((x / g.world.W) * 2 - 1) * 0.8;
    for (const { p } of g.players) p.speed = p === this.holder ? SPEED : 1;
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
    if (!h.alive) return;   // leesett: amíg visszajön, nem ketyeg
    this.fuse -= dt;
    // Ketyegés: a vége felé egyre sűrűbben
    if (g.time >= this.tickAt) { sfx.tick(); this.tickAt = g.time + 0.12 + 0.75 * Math.max(0, this.fuse / this.total); }
    if (this.fuse <= 0) { this.explode(h); return; }
    // Átadás érintéssel (az előző vivő egy ideig nem kaphatja vissza; az éppen újraéledőnek sem adható)
    for (const { p, src } of g.players) {
      if (p === h || !p.alive || p.invuln > 0 || (this.from?.p === p && g.time < this.from.until)) continue;
      if (Math.abs(p.x - h.x) > TOUCH.DX || Math.abs(p.y - h.y) > TOUCH.DY) continue;
      this.give(p, h);
      sfx.catch(pan(p.x));
      src.rumble?.(0.5, 0.6, 150);
      break;
    }
  }

  private give(p: Player, from: Player | null) {
    this.holder = p;
    this.from = from ? { p: from, until: this.g.time + NO_BACK } : null;
    this.g.effects.push(new FloatText('Bomba!', p.x, p.y - 2.2, '#ff8a3c'));
  }

  private explode(h: Player) {
    const g = this.g, x = h.x, y = h.y - h.height - 0.3;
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

  /** A bomba a vivő feje fölött: kanóc (fogy), a végén szikra; a vége felé pirosan lüktet. */
  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    const h = this.holder;
    if (!h || !h.alive) return;
    const k = Math.max(0, this.fuse / this.total), X = h.x * ppu, Y = (h.y - h.height - 0.5) * ppu, r = 0.36 * ppu;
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
    ctx.lineWidth = Math.max(2, ppu * 0.06);
    ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Kupak a kanóc tövénél
    ctx.fillStyle = '#77778a'; ctx.fillRect(X + r * 0.25, Y - r * 1.05, r * 0.5, r * 0.3);
    // Kanóc: a fogyó idővel rövidül
    const fx = X + r * 0.5, fy = Y - r * 0.85, len = (0.15 + 0.5 * k) * ppu;
    const ex = fx + len * 0.6, ey = fy - len * 0.8;
    ctx.strokeStyle = '#c9a36a'; ctx.lineWidth = Math.max(2, ppu * 0.04);
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.quadraticCurveTo(fx + len * 0.1, fy - len * 0.6, ex, ey); ctx.stroke();
    // Szikra
    ctx.fillStyle = Math.floor(time * 20) % 2 ? '#fff6a0' : '#ffb030';
    ctx.shadowColor = '#ffb030'; ctx.shadowBlur = ppu * 0.3;
    ctx.beginPath(); ctx.arc(ex, ey, ppu * (0.07 + 0.03 * Math.sin(time * 40)), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
