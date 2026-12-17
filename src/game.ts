import { Crate, Plane } from './crate';
import { Debris } from './debris';
import type { InputSource } from './input';
import { COLORS, type Entry, type Settings, TEAM_NAMES } from './lobby';
import { Player } from './player';
import { Blast, type Effect, FloatText, Grenade, Shot } from './projectiles';
import { drawPlayer, drawWorld, strokeStyle } from './render';
import { randomWeapon, WEAPONS } from './weapons';
import type { World } from './world';

const PUSH = { REACH: 1.1, HEIGHT: 0.9, VX: 10, VY: 5, STUN: 0.3 };
const BLAST_R = 2.6;
const SWORD_REACH = 1.5;
const PLANE_FIRST = 4, PLANE_MIN = 9, PLANE_RAND = 6, MAX_CRATES = 2;
/** Ennyi időn belüli találat számít kiütésnek, ha utána meghal (pl. lelökték). */
const CREDIT_TIME = 6;
/** A „Vége!” felirat ideje az eredmények előtt. */
const END_DELAY = 2;

export interface Slot { src: InputSource; p: Player; wasAlive: boolean; name: string }

export interface Standing { name: string; color: string; kills: number; deaths: number; lives: number; place: number }
export interface Result { title: string; color: string; rows: Standing[] }

/** Egy futó meccs: játékosok, interakciók, győzelem. */
export class Game {
  players: Slot[] = [];
  debris: Debris[] = [];
  shots: Shot[] = [];
  grenades: Grenade[] = [];
  crates: Crate[] = [];
  planes: Plane[] = [];
  effects: Effect[] = [];
  time = 0;
  timeLeft: number;
  /** A meccs véget ért; endDelay után jön az eredmény. */
  finished = false;
  private endDelay = END_DELAY;
  private nextPlane = PLANE_FIRST;

  constructor(readonly world: World, readonly settings: Settings, roster: Entry[]) {
    this.timeLeft = settings.time ? settings.time * 60 : Infinity;
    for (const e of roster) {
      // Egyéniben mindenki külön csapat, így a friendly fire szabálya mindkét módra ugyanaz
      const p = new Player(e.color, settings.lives, settings.mode === 'team' ? e.team : 10 + e.slot);
      p.spawn(this.world, this.alivePositions());
      this.players.push({ src: e.src, p, wasAlive: true, name: e.name });
    }
  }

  get readyForResults() { return this.finished && this.endDelay <= 0; }

  private alivePositions() { return this.players.filter((s) => s.p.alive).map((s) => s.p); }

  step(dt: number) {
    this.time += dt;
    if (this.finished) {
      this.endDelay -= dt;
    } else {
      this.timeLeft -= dt;
      for (const s of this.players) {
        const { src, p } = s;
        p.update(src.read(), this.world, dt);
        // A halál bárhonnan jöhet (kiesés, lövés), ezért itt vesszük észre
        if (s.wasAlive && !p.alive) this.onDeath(s, dt);
        if (p.wantsRespawn) p.spawn(this.world, this.alivePositions());
        s.wasAlive = p.alive;
      }
      for (const s of this.players) {
        if (s.p.pushing) this.push(s);
        if (s.p.firing) this.fire(s, dt);
      }
      this.updateShots(dt);
      this.updateCrates(dt);
      this.checkEnd();
    }
    for (const d of this.debris) d.update(this.world, dt);
    this.debris = this.debris.filter((d) => !d.dead);
    this.effects = this.effects.filter((e) => e.update(dt));
  }

  private onDeath(s: Slot, dt: number) {
    const p = s.p;
    this.debris.push(new Debris(p, p.color, dt));
    s.src.rumble?.(1, 1, 350);
    p.deaths++;
    const k = p.lastHitBy;
    if (k && k !== p && this.time - p.lastHitAt < CREDIT_TIME) k.kills++;
    if (p.lives <= 0) p.outAt = this.time;
  }

  /** Találat rögzítése a kiütés jóváírásához. */
  private credit(target: Player, by: Player) { target.lastHitBy = by; target.lastHitAt = this.time; }

  /** Versenyzők: egyéniben a játékosok, csapatban a csapatok. */
  private contenders(): Map<number, Player[]> {
    const m = new Map<number, Player[]>();
    for (const { p } of this.players) m.set(p.team, [...(m.get(p.team) ?? []), p]);
    return m;
  }

  private checkEnd() {
    const groups = [...this.contenders().values()];
    const inGame = groups.filter((g) => g.some((p) => p.lives > 0)).length;
    // Gyakorlásnál (egy versenyző) akkor vége, ha ő is kiesett
    if (inGame <= (groups.length >= 2 ? 1 : 0) || this.timeLeft <= 0) {
      this.finished = true;
      this.timeLeft = Math.max(0, this.timeLeft);
    }
  }

  /** Helyezések: több élet, később esett ki, több kiütés. Csapatban összesítve. */
  result(): Result {
    const key = (ps: Player[]) => [
      ps.reduce((a, p) => a + Math.max(0, p.lives), 0),
      Math.max(...ps.map((p) => p.outAt)),
      ps.reduce((a, p) => a + p.kills, 0),
    ];
    const cmp = (a: number[], b: number[]) => b[0] - a[0] || (b[1] === a[1] ? 0 : b[1] > a[1] ? 1 : -1) || b[2] - a[2];
    const groups = [...this.contenders().entries()].map(([team, ps]) => ({ team, ps, key: key(ps) }));
    groups.sort((a, b) => cmp(a.key, b.key));
    const placeOf = new Map<number, number>();
    groups.forEach((g, i) => placeOf.set(g.team, i > 0 && cmp(groups[i - 1].key, g.key) === 0 ? placeOf.get(groups[i - 1].team)! : i + 1));

    const rows = this.players
      .map(({ p, name }) => ({ name, color: p.color, kills: p.kills, deaths: p.deaths, lives: Math.max(0, p.lives), place: placeOf.get(p.team)! }))
      .sort((a, b) => a.place - b.place || b.kills - a.kills);

    let title: string, color = '#ffffff';
    if (groups.length < 2) title = 'Gyakorlás vége';
    else if (cmp(groups[0].key, groups[1].key) === 0) title = 'Döntetlen!';
    else if (this.settings.mode === 'team') { title = `A ${TEAM_NAMES[groups[0].team]} csapat nyert!`; color = COLORS[groups[0].team]; }
    else { const w = this.players.find((s) => s.p === groups[0].ps[0])!; title = `${w.name} nyert!`; color = w.p.color; }
    return { title, color, rows };
  }

  /** Eltalálhatja-e a lövő a célt. Csapatmódban itt lesz a friendly fire tiltása. */
  canHit(attacker: Player, target: Player) { return attacker !== target && attacker.team !== target.team; }

  private slotOf(p: Player) { return this.players.find((s) => s.p === p)!; }

  private targetsFor(owner: Player) {
    return this.players.map((s) => s.p).filter((q) => q.alive && q.invuln <= 0 && this.canHit(owner, q));
  }

  private fire(a: Slot, dt: number) {
    const p = a.p, sx = p.x, sy = p.y - 0.7, ax = p.aimX, ay = p.aimY;
    switch (p.weapon) {
      case 'pistol':
        this.shots.push(new Shot('bullet', p, sx, sy, ax * 32, ay * 32));
        a.src.rumble?.(0, 0.25, 50);
        break;
      case 'shotgun': {
        const base = Math.atan2(ay, ax);
        for (let i = 0; i < 6; i++) {
          const ang = base + (Math.random() - 0.5) * 0.35, v = 26 + Math.random() * 4;
          this.shots.push(new Shot('pellet', p, sx, sy, Math.cos(ang) * v, Math.sin(ang) * v));
        }
        p.knockback(p.vx - ax * 6, p.vy - ay * 5, 0.12);   // visszarúgás
        a.src.rumble?.(0.8, 0.6, 120);
        break;
      }
      case 'snowball':
        this.shots.push(new Shot('snowball', p, sx, sy, ax * 17 + p.vx * 0.3, ay * 17 - 2));
        break;
      case 'grenade': {
        // Célzás nélkül előre-felfelé dob
        let gx = ax, gy = p.aiming ? ay : -0.6;
        const m = Math.hypot(gx, gy); gx /= m; gy /= m;
        this.grenades.push(new Grenade(p, sx, sy, gx * 12 + p.vx * 0.4, gy * 12 + p.vy * 0.2, dt));
        break;
      }
      case 'sword':
        for (const q of this.targetsFor(p)) {
          const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
          if (d > SWORD_REACH || (d > 0.5 && (dx * ax + dy * ay) / d < 0.25)) continue;
          this.credit(q, p);
          q.hurt(999, p.facing * 9, -5, 0.3);
          this.slotOf(q).src.rumble?.(1, 1, 300);
        }
        a.src.rumble?.(0.3, 0.3, 80);
        break;
    }
  }

  private updateShots(dt: number) {
    for (const sh of this.shots) {
      const q = sh.update(this.world, dt, this.targetsFor(sh.owner));
      if (!q) continue;
      this.credit(q, sh.owner);
      const v = Math.hypot(sh.vx, sh.vy) || 1, dx = sh.vx / v, dy = sh.vy / v;
      if (sh.kind === 'bullet') q.hurt(34, dx * 5, dy * 5 - 2, 0.12);
      else if (sh.kind === 'pellet') q.hurt(40 * Math.max(0.15, Math.min(1, 1 - (sh.travelled - 1.5) / 5)), dx * 4.5, dy * 4.5 - 2, 0.15);
      else q.hurt(0, dx * 9, -4, 0.35);   // hógolyó: csak lök
      this.slotOf(q).src.rumble?.(0.5, 0.6, 120);
    }
    this.shots = this.shots.filter((s) => !s.dead);

    for (const g of this.grenades) {
      g.update(this.world, dt);
      if (g.exploded) this.explode(g);
    }
    this.grenades = this.grenades.filter((g) => !g.exploded);
  }

  private explode(g: Grenade) {
    this.effects.push(new Blast(g.x, g.y, BLAST_R));
    for (const s of this.players) {
      const q = s.p;
      if (!q.alive) continue;
      const dx = q.x - g.x, dy = q.y - 0.5 - g.y, d = Math.hypot(dx, dy) || 0.01;
      const k = 1 - d / BLAST_R;
      if (k <= 0) continue;
      s.src.rumble?.(k, k, 250);
      if (q.invuln > 0 || !this.canHit(g.owner, q)) continue;
      this.credit(q, g.owner);
      q.hurt(30 + 110 * k, (dx / d) * (5 + 11 * k), (dy / d) * (5 + 11 * k) - 4 * k, 0.35);
    }
  }

  private updateCrates(dt: number) {
    if ((this.nextPlane -= dt) <= 0 && !this.planes.length && this.crates.length < MAX_CRATES && this.world.segs.some((s) => s.walkable)) {
      const t = this.world.randomFloorPoint();
      this.planes.push(new Plane(this.world, Math.max(0.5, Math.min(this.world.W - 0.5, t.x))));
      this.nextPlane = PLANE_MIN + Math.random() * PLANE_RAND;
    }
    for (const pl of this.planes) { const c = pl.update(dt); if (c) this.crates.push(c); }
    this.planes = this.planes.filter((pl) => !pl.gone(this.world));
    for (const c of this.crates) {
      c.update(this.world, dt);
      for (const { src, p } of this.players) {
        if (!p.alive || c.gone || Math.hypot(p.x - c.cx, p.y - 0.5 - c.cy) > 0.65) continue;
        const w = randomWeapon(p.weapon);
        p.pickUp(w);
        c.age = Infinity;
        this.effects.push(new FloatText(WEAPONS[w].name, p.x, p.y - 1.3, p.color));
        src.rumble?.(0.2, 0.5, 100);
      }
    }
    this.crates = this.crates.filter((c) => !c.gone);
  }

  private push(a: Slot) {
    const p = a.p;
    let hit = false;
    for (const b of this.players) {
      const q = b.p;
      if (!this.canHit(p, q) || !q.alive || q.invuln > 0) continue;
      const dx = (q.x - p.x) * p.facing;
      if (dx < -0.2 || dx > PUSH.REACH || Math.abs(q.y - p.y) > PUSH.HEIGHT) continue;
      this.credit(q, p);
      q.knockback(p.facing * PUSH.VX, -PUSH.VY, PUSH.STUN);
      b.src.rumble?.(0.7, 0.5, 180);
      hit = true;
    }
    if (hit) a.src.rumble?.(0, 0.4, 80);
  }

  draw(ctx: CanvasRenderingContext2D, showSolid: boolean) {
    const ppu = this.world.ppu;
    drawWorld(ctx, this.world, showSolid);
    for (const c of this.crates) c.draw(ctx, ppu, this.time);
    for (const pl of this.planes) pl.draw(ctx, ppu);
    for (const d of this.debris) d.draw(ctx, ppu);
    for (const g of this.grenades) g.draw(ctx, ppu, this.time);
    for (const { p } of this.players) drawPlayer(ctx, p, ppu, this.time);
    for (const sh of this.shots) sh.draw(ctx, ppu);
    for (const e of this.effects) e.draw(ctx, ppu);
    this.drawHud(ctx, ppu);
  }

  /** Életek a kép tetején (csapatonként csoportosítva), alatta az idő; a végén „Vége!”. */
  private drawHud(ctx: CanvasRenderingContext2D, ppu: number) {
    const W = ctx.canvas.width, lives = this.settings.lives;
    const r = Math.max(4, ppu * 0.08), gap = r * 2.8, group = gap * lives + r * 2.5;
    const order = [...this.players].sort((a, b) => a.p.team - b.p.team);
    const teamGaps = order.filter((s, i) => i > 0 && s.p.team !== order[i - 1].p.team).length;
    let x = W / 2 - (order.length * group + teamGaps * r * 3) / 2 + r * 2;
    order.forEach(({ p }, i) => {
      if (i > 0 && p.team !== order[i - 1].p.team) x += r * 3;
      for (let k = 0; k < lives; k++) {
        ctx.save();
        strokeStyle(ctx, p.color, ppu * 0.5, k < p.lives ? 0.9 : 0.15);
        ctx.beginPath();
        ctx.arc(x + k * gap, r * 2.5, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      x += group;
    });
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bbb';
    if (this.timeLeft !== Infinity) {
      const t = Math.ceil(this.timeLeft), warn = t <= 10 && !this.finished;
      ctx.font = `bold ${Math.round(r * 2.6)}px system-ui, sans-serif`;
      if (warn) ctx.fillStyle = Math.floor(this.time * 4) % 2 ? '#ff5050' : '#fff';
      ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W / 2, r * 7.5);
    }
    if (this.finished && !this.readyForResults) {
      ctx.font = `bold ${Math.round(ppu * 1.6)}px system-ui, sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#fff'; ctx.shadowBlur = ppu * 0.3;
      ctx.fillText(this.timeLeft <= 0 ? 'Lejárt az idő!' : 'Vége!', W / 2, ctx.canvas.height * 0.4);
    }
    ctx.restore();
  }
}
