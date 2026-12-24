/** Festés: amerre futsz (talajon) vagy csúszol (falon), az a felület a te színed lesz, a másét átfested. Időnként
 *  festékbomba jelenik meg: aki felveszi, eldobhatja (lökés gomb), és ahol leér, ott nagy kört fest. Aki leesik, annak egy foltja visszaszürkül.
 *  A pont a festett felület aránya (%); a beállított idő végén a legtöbb nyer. A Game hívja. */
import type { Game } from './game';
import type { Vec } from './geom';
import type { Player } from './player';
import { navFor, segAt } from './nav';
import { crossT } from './pointphys';
import { clear } from './bot';
import { pickAngle, scene } from './plays';
import { FloatText, Ring, Sparks } from './projectiles';
import { sfx } from './sfx';

/** Egy festhető darab hossza; talajon ekkora körben fest a láb körül, falon a test körül. */
const CELL = 0.5, FOOT_R = 0.45, WALL_R = 0.75;
/** Eldobott festékbomba: sebesség, gravitáció, sugár a kézben és repülés közben. */
const THROW = { V: 13, G: 25, R: 0.2 };
/** Festékbomba: első és köztes idő, meddig marad kint, sugár; leesésnél ekkora folt szürkül vissza. */
const BOMB_FIRST = 8, BOMB_GAP = 13, BOMB_LIFE = 15, BOMB_R = 2.8, LOSS_R = 1.8;

interface Cell { x: number; y: number; ax: number; ay: number; bx: number; by: number; wall: boolean; owner: number; /** Mikor festették, és lecsöppenő festék hossza a két harmadánál. */ at: number; drip: [number, number]; /** A vonal sorszáma. */ seg: number }

export class Paint {
  cells: Cell[] = [];
  /** Festékbomba helye (null: nincs kint). */
  bomb: Vec | null = null;
  /** Akinél a festékbomba van, és az eldobott, még repülő bomba. */
  carrier: Player | null = null;
  private heldAt = 0;
  /** Akitől kiesett (meglökték), és meddig nem veheti vissza. */
  private dropped: { p: Player; until: number } | null = null;
  flying: { x: number; y: number; x0: number; y0: number; vx: number; vy: number; by: Player } | null = null;
  private bombAt = BOMB_FIRST;
  private count = new Map<number, number>();

  constructor(private g: Game) {
    navFor(g.world);   // a pályagráf most készüljön el, ne az első robotnál
    // Járható felületek és falak (a mennyezetek nem: oda nem lehet eljutni)
    for (const s of g.world.segs) {
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay), wall = !s.walkable;
      if (wall && Math.abs(s.nx) < 0.5) continue;
      const n = Math.max(1, Math.round(len / CELL));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, ax = s.ax + (s.bx - s.ax) * t0, ay = s.ay + (s.by - s.ay) * t0, bx = s.ax + (s.bx - s.ax) * t1, by = s.ay + (s.by - s.ay) * t1;
        const x = (ax + bx) / 2, y = (ay + by) / 2;
        // Bútor belsejében futó padlódarab (fölötte és két oldalán is tömör vonal): oda nem lehet eljutni
        if (!wall && enclosed(g, x, y - 0.3)) continue;
        this.cells.push({ x, y, ax, ay, bx, by, wall, owner: -1, at: -9, drip: [Math.random() ** 3 * 0.45, Math.random() ** 3 * 0.45], seg: wall ? -1 : segAt(g.world, x, y) });
      }
    }
    for (const t of g.scores.keys()) this.count.set(t, 0);
  }

  update(dt: number) {
    const g = this.g;
    this.brushes(dt);
    for (const { p } of g.players) {
      if (!p.alive) continue;
      if (p.grounded) this.paintAround(p.x, p.y, FOOT_R, p, false);
      else if (p.wallDir) this.paintAround(p.x, p.y - 0.5, WALL_R, p, true);
    }
    // Festékbomba
    this.fly(dt);
    if (this.carrier && !this.carrier.alive) { this.carrier = null; this.bombAt = g.time + 2; }
    if (!this.bomb && !this.carrier && !this.flying && g.time >= this.bombAt) { const q = this.bombSpot(); this.bomb = { x: q.x, y: q.y - 0.4 }; this.bombAt = g.time; sfx.respawn(this.pan(q.x)); }
    // Ha senki sem veszi fel, eltűnik, és máshol jön új
    if (this.bomb && g.time - this.bombAt > BOMB_LIFE) { this.bomb = null; this.bombAt = g.time + 2; }
    const b = this.bomb;
    if (b) for (const { p, src } of g.players) {
      if (!p.alive || p.down > 0 || (this.dropped?.p === p && g.time < this.dropped.until) || Math.abs(p.x - b.x) > 0.55 || b.y < p.y - p.height - 0.3 || b.y > p.y + 0.3) continue;
      this.carrier = p; this.heldAt = g.time; this.bomb = null;
      g.effects.push(new Ring(b.x, b.y, p.color));
      sfx.catch(this.pan(b.x));
      src.rumble?.(0.3, 0.4, 100);
      break;
    }
    const total = this.cells.length || 1;
    for (const [t, n] of this.count) g.scores.set(t, (100 * n) / total);
  }

  /** Eldobja a bombát: a jobb karral célozva, különben előre-felfelé. */
  throw(p: Player) {
    if (this.carrier !== p) return;
    let ax = p.aiming ? p.aimX : p.facing, ay = p.aiming ? p.aimY : -0.75;
    const m = Math.hypot(ax, ay); ax /= m; ay /= m;
    const at = this.hold(p);
    this.flying = { ...at, x0: at.x, y0: at.y, vx: ax * THROW.V + p.vx * 0.3, vy: ay * THROW.V, by: p };
    this.carrier = null; p.carry = null;
    const r = Math.random();
    p.act(r < 0.35 ? 'shoot' : r < 0.65 ? 'back' : !p.grounded && r < 0.85 ? 'salto' : 'twirl');
    sfx.throw(this.pan(p.x));
  }

  /** Meglökték a vivőt: a bomba a lába elé esik, bárki felveheti. */
  drop(p: Player) {
    if (this.carrier !== p) return;
    this.carrier = null; p.carry = null;
    this.bomb = { x: p.x, y: p.y - 0.4 }; this.bombAt = this.g.time;
    this.dropped = { p, until: this.g.time + 1 };
  }

  /** A kézben tartott bomba helye (falnál a teste előtt: ne lógjon át a túloldalra). */
  private hold(p: Player) {
    const x = p.x + p.facing * 0.3 * p.mods.scale, y = p.y - 0.75 * p.mods.scale;
    return { x: clear(this.g.world, p.x, y, x, y) ? x : p.x, y };
  }

  /** Egy lépés a repülő bombával; igaz, ha beleütközött valamibe (átjárható platformba csak felülről). */
  private hop(f: { x: number; y: number; vx: number; vy: number }, dt: number) {
    const w = this.g.world;
    f.vy += THROW.G * dt;
    const x1 = f.x + f.vx * dt, y1 = f.y + f.vy * dt;
    let t = 2;
    for (const s of w.segs) { if (s.kind !== 'solid' && f.vy < 0) continue; const c = crossT(f.x, f.y, x1, y1, s.ax, s.ay, s.bx, s.by); if (c !== null && c < t) t = c; }
    const k = Math.min(1, t) * (t <= 1 ? 0.98 : 1);
    f.x += (x1 - f.x) * k; f.y += (y1 - f.y) * k;
    return t <= 1;
  }

  /** Az eldobott bomba repül; ahol leér (vagy eltalál valakit), ott robban, és nagy kört fest. */
  private fly(dt: number) {
    const g = this.g, f = this.flying;
    if (!f) return;
    const wall = this.hop(f, dt), face = g.players.find(({ p }) => p !== f.by && p.alive && Math.abs(p.x - f.x) < 0.45 && f.y > p.y - p.height && f.y < p.y)?.p, hit = wall || face;
    if (!hit) {
      if (f.x < -1 || f.x > g.world.W + 1 || f.y > g.world.H + 1) { this.flying = null; this.bombAt = g.time + BOMB_GAP / 2; }
      return;
    }
    const n = this.paintAround(f.x, f.y, BOMB_R, f.by, null), c = f.by.color;
    g.effects.push(new Sparks(f.x, f.y, c, 70, 13, 0.7), new Sparks(f.x, f.y, '#ffffff', 14, 7, 0.4), new Ring(f.x, f.y, c), new FloatText(`+${n}`, f.x, f.y - 1.2, c));
    const [score, label, victim, funny] = pickAngle([
      [3.4 + n * 0.04, 'Festékbomba'], face && [4.4, 'Fejbe festette', face, true], Math.hypot(f.x - f.x0, f.y - f.y0) > 6 && [4.2, 'Távoli festékbomba'], n > 19 && [4.2, 'Óriásfolt'],
    ]);
    scene(g, label, score, f.x, f.y, f.by, { victim, funny, via: f, hold: 0.4 });
    g.addShake(0.35);
    sfx.slam(this.pan(f.x), true);
    g.slotOf(f.by).src.rumble?.(0.7, 0.7, 250);
    this.flying = null; this.bombAt = g.time + BOMB_GAP;
  }

  /** A gépi játékos dobása: a pár lehetséges irány közül amelyik a legtöbb darabot festi át; null, ha még vár jobb helyre. */
  throwFor(p: Player): [number, number] | null {
    const held = this.g.time - this.heldAt;
    if (held < 0.4) return null;
    let best: [number, number] | null = null, bn = 0;
    for (const deg of [10, 40, 60, 75, 105, 120, 140, 170]) {
      const a = (deg * Math.PI) / 180, dir: [number, number] = [Math.cos(a), -Math.sin(a)], f = { ...this.hold(p), vx: dir[0] * THROW.V + p.vx * 0.3, vy: dir[1] * THROW.V };
      let hit = false;
      for (let i = 0; i < 150 && !hit; i++) hit = this.hop(f, 1 / 60);
      const n = hit ? this.cells.filter((c) => c.owner !== p.team && Math.hypot(c.x - f.x, c.y - f.y) < BOMB_R).length : 0;
      if (n > bn) { bn = n; best = dir; }
    }
    return bn >= 14 - held * 4 ? best : null;
  }

  /** Befesti a pont körüli darabokat a játékos (csapata) színére; wall: csak falat / csak talajt / (null) mindkettőt.
   *  Visszaadja, hányat festett át. */
  private paintAround(x: number, y: number, r: number, p: Player, wall: boolean | null) {
    let n = 0;
    for (const c of this.cells) {
      if (c.owner === p.team || (wall !== null && c.wall !== wall) || Math.hypot(c.x - x, c.y - y) > r) continue;
      this.set(c, p.team);
      n++;
      if (wall !== null && Math.random() < 0.35) this.g.effects.push(new Sparks(c.x, c.y, p.color, 3, 2.5, 0.35, 20));
    }
    return n;
  }

  private set(c: Cell, owner: number) {
    if (c.owner >= 0) this.count.set(c.owner, (this.count.get(c.owner) ?? 1) - 1);
    c.owner = owner; c.at = this.g.time;
    if (owner >= 0) this.count.set(owner, (this.count.get(owner) ?? 0) + 1);
  }

  /** Az ecset hegye játékosonként: a keze után húzza, kicsit lemaradva. */
  private tips = new Map<Player, Vec>();
  private brushes(dt: number) {
    for (const { p } of this.g.players) {
      if (!p.alive) { this.tips.delete(p); p.carry = null; continue; }
      // A bombát két kézzel fogja, addig nincs ecset
      if (p === this.carrier) { const h = this.hold(p); this.tips.delete(p); p.carry = { x: h.x - p.x, y: h.y - p.y, two: true }; continue; }
      const k = p.mods.scale, f = p.facing, wall = !p.grounded && p.wallDir;
      // Talajon maga mögött húzza, falon a falnak nyomja, levegőben lobog utána
      const to = wall ? { x: p.x - p.wallDir * 0.19, y: p.y - 0.5 * k } : p.grounded ? { x: p.x - f * 0.42 * k, y: p.y - 0.03 } : { x: p.x - f * 0.4 * k - p.vx * 0.02, y: p.y - 0.45 * k - p.vy * 0.02 };
      const t = this.tips.get(p) ?? to, e = 1 - Math.exp(-28 * dt);
      t.x += (to.x - t.x) * e; t.y += (to.y - t.y) * (p.grounded || wall ? 1 - Math.exp(-60 * dt) : e);
      this.tips.set(p, t);
      p.carry = { x: wall ? -p.wallDir * 0.02 : -f * 0.2 * k, y: wall ? -0.82 * k : -0.46 * k, two: false };
    }
  }

  /** Leesett (meghalt) a játékos: a csapata egyik foltja visszaszürkül. */
  lost(p: Player) {
    const own = this.cells.filter((c) => c.owner === p.team);
    if (!own.length) return;
    const o = own[Math.floor(Math.random() * own.length)];
    let n = 0;
    for (const c of own) if (Math.hypot(c.x - o.x, c.y - o.y) <= LOSS_R) { this.set(c, -1); n++; }
    this.g.effects.push(new Sparks(o.x, o.y, '#888888', 25, 6, 0.6), new FloatText(`−${n}`, o.x, o.y - 1, p.color));
  }

  /** Festékbomba helye: véletlen talajpont, lehetőleg nem egy játékos mellett (azt ne ingyen kapja meg). */
  private bombSpot(): Vec {
    const g = this.g, near = (q: Vec) => Math.min(Infinity, ...g.players.filter((s) => s.p.alive).map((s) => Math.hypot(s.p.x - q.x, s.p.y - q.y)));
    let best = g.world.randomFloorPoint();
    for (let i = 0; i < 12 && near(best) < 4; i++) { const q = g.world.randomFloorPoint(); if (near(q) > near(best)) best = q; }
    return best;
  }

  private pan(x: number) { return ((x / this.g.world.W) * 2 - 1) * 0.8; }

  /** A gépi játékos célja: közeli festékbomba, különben egy közeli nem saját talajdarab, ahol nincs más játékos (hogy ne
   *  tülekedjenek egy helyen, egymás festékét átfestve). */
  private aims = new Map<Player, { c: Cell; until: number }>();
  goalFor(p: Player): Vec | null {
    const g = this.g, b = this.bomb;
    // Csak ahová innen el lehet jutni (ha épp a levegőben van, bárhová)
    const here = segAt(g.world, p.x, p.y), ok = here >= 0 ? navFor(g.world).reachable(here) : null;
    if (b && Math.hypot(b.x - p.x, b.y - p.y) < 9 && (!ok || ok.has(segAt(g.world, b.x, b.y + 0.4)))) return { x: b.x, y: b.y + 0.4 };
    const cur = this.aims.get(p);
    if (cur && cur.c.owner !== p.team && g.time < cur.until && (!ok || ok.has(cur.c.seg))) return cur.c;
    const others = g.players.filter((o) => o.p !== p && o.p.alive).map((o) => o.p);
    let best: Cell | null = null, bs = Infinity;
    for (const c of this.cells) {
      // A robot nem megy 0,8-nál közelebb a pálya széléhez: az onnan el nem érhető széli darabot ne válassza
      if (c.wall || c.owner === p.team || (ok && !ok.has(c.seg)) || c.x < 0.8 + FOOT_R * 0.5 || c.x > g.world.W - 0.8 - FOOT_R * 0.5) continue;
      const crowd = others.filter((o) => Math.hypot(o.x - c.x, o.y - c.y) < 3).length;
      const s = Math.hypot(c.x - p.x, (c.y - p.y) * 1.5) + crowd * 5 + Math.random() * 2;
      if (s < bs) { bs = s; best = c; }
    }
    if (!best) return null;
    this.aims.set(p, { c: best, until: g.time + 4 });
    return best;
  }

  /** Az ecsetek a játékosok kezében. */
  drawTools(ctx: CanvasRenderingContext2D, ppu: number) {
    for (const { p } of this.g.players) {
      const t = this.tips.get(p), c = p.carry;
      if (t && c && p.alive && p.dance <= 0 && p.down <= 0 && p.tackle <= 0) drawBrush(ctx, (p.x + c.x) * ppu, (p.y + c.y) * ppu, t.x * ppu, t.y * ppu, ppu * p.mods.scale, p.color);
    }
  }

  draw(ctx: CanvasRenderingContext2D, ppu: number, time: number) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, ppu * 0.13);
    const by = new Map<number, Cell[]>();
    for (const c of this.cells) if (c.owner >= 0) (by.get(c.owner) ?? by.set(c.owner, []).get(c.owner)!).push(c);
    for (const [t, cs] of by) {
      const col = this.g.teamColor(t);
      ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = ppu * 0.15;
      ctx.beginPath();
      for (const c of cs) { ctx.moveTo(c.ax * ppu, c.ay * ppu); ctx.lineTo(c.bx * ppu, c.by * ppu); }
      ctx.stroke();
      // Lecsöppenő festék: lassan nő, aztán megszárad
      ctx.shadowBlur = 0; ctx.lineWidth = Math.max(2, ppu * 0.06);
      ctx.beginPath();
      for (const c of cs) {
        const wet = Math.min(1, (time - c.at) / 1.6);
        c.drip.forEach((d, i) => { if (d < 0.03) return; const q = (i + 1) / 3, x = c.ax + (c.bx - c.ax) * q, y = c.ay + (c.by - c.ay) * q; ctx.moveTo(x * ppu, y * ppu); ctx.lineTo(x * ppu, (y + d * wet * (2 - wet)) * ppu); });
      }
      ctx.stroke();
      // A friss csík vastagabb és fényes
      ctx.strokeStyle = '#ffffff';
      for (const c of cs) {
        const fresh = 1 - (time - c.at) / 0.7;
        if (fresh <= 0) continue;
        ctx.globalAlpha = 0.55 * fresh; ctx.lineWidth = Math.max(2, ppu * (0.05 + 0.07 * fresh));
        ctx.beginPath(); ctx.moveTo(c.ax * ppu, c.ay * ppu); ctx.lineTo(c.bx * ppu, c.by * ppu); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.lineWidth = Math.max(3, ppu * 0.13);
    }
    const h = this.carrier, held = h ? this.hold(h) : this.flying;
    if (held) this.drawBomb(ctx, ppu, held.x, held.y, THROW.R, time, (h ?? this.flying!.by).color);
    const b = this.bomb;
    if (b) {
      // Festékbomba: lüktető, színes vödör-labda
      const left = BOMB_LIFE - (time - this.bombAt);
      if (left < 3 && Math.floor(time * 8) % 2) { ctx.restore(); return; }   // eltűnés előtt villog
      this.drawBomb(ctx, ppu, b.x, b.y + Math.sin(time * 4) * 0.08, 0.27 + 0.03 * Math.sin(time * 9), time, '#ffffff');
    }
    ctx.restore();
  }

  /** Festékbomba: színes, forgó pacákkal teli gömb, a dobó színében világít. */
  private drawBomb(ctx: CanvasRenderingContext2D, ppu: number, x: number, y: number, size: number, time: number, glow: string) {
    const r = size * ppu;
    ctx.save();
    ctx.translate(x * ppu, y * ppu);
    ctx.fillStyle = '#23232e'; ctx.shadowColor = glow; ctx.shadowBlur = ppu * 0.4;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ['#ff3b3b', '#3b8bff', '#3bff6a', '#ffd23b', '#ff6ad5'].forEach((c, i) => {
      const a = time * 2.5 + (i / 5) * Math.PI * 2;
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.33, 0, Math.PI * 2); ctx.fill();
    });
    ctx.strokeStyle = glow; ctx.lineWidth = Math.max(1.5, ppu * 0.035);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.45, r * 0.24, r * 0.14, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/** Festőecset a (hx, hy) kéztől a (tx, ty) hegyig (pixelben), s: pixel/karaktermagasság. */
function drawBrush(ctx: CanvasRenderingContext2D, hx: number, hy: number, tx: number, ty: number, s: number, color: string) {
  const l = Math.hypot(tx - hx, ty - hy) || 1, dx = (tx - hx) / l, dy = (ty - hy) / l, w = 0.085 * s, b = 0.2 * s;
  const at = (a: number, n: number): [number, number] => [tx - dx * a - dy * n, ty - dy * a + dx * n];
  const line = (a: number, c: number, width: number, col: string) => { ctx.strokeStyle = col; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(...at(a, 0)); ctx.lineTo(...at(c, 0)); ctx.stroke(); };
  ctx.save();
  ctx.lineCap = 'round';
  line(b, l + 0.12 * s, 0.05 * s, '#c08a4e');   // nyél (a kézen kicsit túlér)
  ctx.lineCap = 'butt'; line(b * 0.8, b * 1.25, w * 1.7, '#c9d0de');   // fémgyűrű
  // Szőre: a festék színével, a hegyénél szétterül
  ctx.fillStyle = ctx.shadowColor = color; ctx.shadowBlur = 0.15 * s;
  ctx.beginPath(); ctx.moveTo(...at(b * 0.85, w * 0.8)); ctx.quadraticCurveTo(...at(b * 0.3, w * 1.5), ...at(-0.02 * s, w * 0.9)); ctx.lineTo(...at(0.01 * s, 0)); ctx.lineTo(...at(-0.02 * s, -w * 0.9)); ctx.quadraticCurveTo(...at(b * 0.3, -w * 1.5), ...at(b * 0.85, -w * 0.8)); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** Tömör vonal zárja-e körbe a pontot (fölötte, balra és jobbra is, közelről). */
function enclosed(g: Game, x: number, y: number) {
  const hit = (dx: number, dy: number) => g.world.segs.some((o) => o.kind === 'solid' && crossT(x, y, x + dx, y + dy, o.ax, o.ay, o.bx, o.by) !== null);
  return hit(0, -6) && hit(-6, 0) && hit(6, 0);
}
