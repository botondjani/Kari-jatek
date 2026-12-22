/** Ajándékbontás és bemutató: mindenki X-szel csatlakozik (sorban kapják a neveket), együtt gombnyomásokkal kibontanak egy
 *  dobozt, kiugrik belőle a négy figura, rövid film mutatja meg, mi ez a játék, aztán név szerint, sorban mindenki X-re
 *  bemutatkozik a saját táncával, és jön a gyakorlás (main.ts). */
import { Confetti } from './fx';
import { ROBOT_COLOR } from './horde';
import { type Controls, type InputSource, NO_CONTROLS } from './input';
import { COLORS, GAME_KINDS, type GameKind, type Lobby, nameOf } from './lobby';
import { POINT, SOLO } from './player';
import { Blast, FloatText, Ring, Sparks } from './projectiles';
import { sfx } from './sfx';
import { type Cam, type Cast, family, glowText, type Line, Stage } from './stage';
import { drawSnow } from './xmas';

const LS = 'kari.intro';
export const introSeen = () => localStorage.getItem(LS) === '1';

/** Ennyi gombnyomás bontja ki; ennyi idővel az utolsó után még remeg. */
const PRESSES = 24, FLOOR = 9;
/** A bemutatkozó tánc hossza (képkocka). */
const SOLO_N = 150;
/** A nappali: komód balra, kanapé jobbra, közte polcok és egy ugródeszka. */
const ROOM: Line[] = [
  [-20, FLOOR, 20, FLOOR], [-6.4, 7.1, -3.6, 7.1], [-6.4, 7.1, -6.4, FLOOR], [-3.6, 7.1, -3.6, FLOOR],
  [3.8, 7.5, 6.6, 7.5], [3.8, 7.5, 3.8, FLOOR], [6.6, 7.5, 6.6, FLOOR],
  [-2.2, 5.3, 0.8, 5.3, 'oneway'], [3, 4.6, 5.6, 4.6, 'oneway'], [1.7, FLOOR - 0.05, 2.7, FLOOR - 0.05, 'spring'],
];
const FLAT: Line[] = [[-20, FLOOR, 20, FLOOR]];
const FIELD: Line[] = [[-7.5, FLOOR, 7.5, FLOOR], [-1.5, 6.9, 1.5, 6.9, 'oneway']];
const WIDE: Cam = { x: 0, y: 5, z: 1 }, NEAR: Cam = { x: 0, y: 6.1, z: 1.25 };

/** Egy jelenet: n a képkocka a jelenet elejétől (60/mp). */
interface Scene {
  frames: number; text?: string; tag?: string; lines: Line[]; kind?: GameKind; cast?: () => Cast[];
  cam: (s: Stage, n: number) => Cam;
  setup: (s: Stage) => void;
  run: (s: Stage, n: number) => void;
}
const smooth = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
const two = () => family().slice(0, 2);
const close = (x: number, z: number, y = FLOOR - 1.1): (() => Cam) => () => ({ x, y, z });
/** Lassú közelítés. */
const push = (x: number, y: number, z0: number, z1: number, frames: number) => (_: Stage, n: number): Cam => ({ x, y, z: z0 + (z1 - z0) * Math.min(1, n / frames) });
/** Fut dir felé, és a megadott helyeken ugrik (amíg fölfelé megy, nyomva tartja). */
function run(s: Stage, i: number, dir: number, jumps: number[] = [], more: Partial<Controls> = {}) {
  const x = s.x(i), p = s.p[i], near = !!dir && jumps.some((j) => (x - j) * dir >= 0 && (x - j) * dir < 0.3);
  s.hold(i, { moveX: dir, jump: (near && p.grounded) || (p.vy < 0 && s.c[i].jump), ...more });
}

const FILM: Scene[] = [
  { // Futás, ugrás a bútorokon
    frames: 270, text: 'A nappali fala a pálya!', lines: ROOM, cam: push(0, 5, 1, 1.06, 270),
    setup: (s) => { s.put(0, -8.6, FLOOR); s.put(1, 8.6, FLOOR, -1); s.put(2, -7.4, FLOOR); s.put(3, 7.4, FLOOR, -1); },
    run: (s, n) => {
      if (n > 5) run(s, 0, s.x(0) < 6 ? 1 : 0, [-7.6, -4, 0.3]);
      if (n > 25) run(s, 1, s.x(1) > -1.2 ? -1 : 0, [7.6, 4.1]);
      if (n > 45) run(s, 2, s.x(2) < -4.4 ? 1 : 0, [-7.3]);
      if (n > 150) s.hold(2, { taunt: n === 160 });
      if (n > 60) run(s, 3, s.x(3) > 1.9 ? -1 : 0, [7.35], { slide: n > 118 && n < 124 });
    },
  },
  { // Láda az égből, kard a kézbe
    frames: 190, text: 'Fegyverek potyognak az égből…', lines: FLAT, cast: two, cam: push(0, 7.3, 1.7, 1.95, 190),
    setup: (s) => { s.put(0, -3.4, FLOOR); s.put(1, 3.2, FLOOR, -1); s.drop(-0.2, 4.6); },
    run: (s, n) => {
      const p = s.p[0];
      if (n > 40) run(s, 0, p.weapon ? (n > 125 ? 0.8 : 0) : s.x(0) < -0.2 ? 1 : 0, [], { fire: n > 100 && n % 32 < 3 });
      // Bármi volt a ládában, legyen kard
      if (!s.g.crates.length && p.weapon !== 'sword') {
        p.shield = 0; p.pickUp('sword');
        s.g.effects = s.g.effects.filter((e) => !(e instanceof FloatText));
        s.g.effects.push(new FloatText('Kard!', p.x, p.y - 1.6, p.color));
      }
      if (n > 118) run(s, 1, 1);
    },
  },
  { // Összecsendülő kardok
    frames: 100, text: '…lehet velük vívni…', lines: FLAT, cast: two, cam: close(0, 3),
    setup: (s) => { s.put(0, -1.9, FLOOR, 1, 'sword'); s.put(1, 1.9, FLOOR, -1, 'sword'); },
    run: (s, n) => { const fire = n === 16 || n === 60; run(s, 0, s.x(0) < -0.6 ? 1 : 0, [], { fire }); run(s, 1, s.x(1) > 0.6 ? -1 : 0, [], { fire }); },
  },
  { // Kalapács
    frames: 80, text: '…odacsapni…', lines: FLAT, cast: () => [family()[3], family()[0]], cam: close(0.3, 2.6),
    setup: (s) => { s.put(0, -2.6, FLOOR, 1, 'hammer'); s.put(1, 1, FLOOR, -1); },
    run: (s, n) => run(s, 0, n < 40 ? 1 : 0, [-2.5], { fire: n >= 24 && n < 30 }),
  },
  { // Gránát
    frames: 112, text: '…meg robbantani!', lines: FLAT, cast: () => family().slice(1), cam: push(0.6, 7.6, 1.6, 1.85, 125),
    setup: (s) => { s.put(0, -4, FLOOR, 1, 'grenade'); s.put(1, 1.6, FLOOR, -1); s.put(2, 2.6, FLOOR, -1); },
    run: (s, n) => {
      s.hold(0, { fire: n === 12, aimX: 0.86, aimY: -0.5 });
      for (const g of s.g.grenades) if (n === 62) g.fuse = 0.01;
    },
  },
  { // Foci
    frames: 120, text: `${GAME_KINDS.length - 1} különböző játék van benne!`, tag: '⚽ Foci', lines: FIELD, kind: 'soccer', cast: () => family().map((m, i) => ({ ...m, team: i % 2, color: COLORS[i % 2] })),
    cam: (_, n) => ({ x: 1.6 + Math.min(1.4, n / 60), y: 7.2, z: 1.6 }),
    setup: (s) => { s.put(0, 0, FLOOR); s.put(1, -2.6, FLOOR); s.put(2, -4, FLOOR); s.put(3, 4.9, FLOOR, -1); s.g.soccer!.ball = { x: s.half + 1.2, y: FLOOR - 0.3, px: s.half + 1.2, py: FLOOR - 0.3, from: null, at: s.g.time }; },
    run: (s, n) => {
      run(s, 0, n < 14 ? 0.5 : 0, [], { fire: n === 14, taunt: n === 60 });
      run(s, 1, n > 10 && n < 40 ? 1 : 0); run(s, 2, n > 20 && n < 60 ? 1 : 0); run(s, 3, 0, [], { jump: n > 6 && n < 30 });
    },
  },
  { // Forró krumpli
    frames: 125, tag: '🥔 Forró krumpli', lines: FIELD, kind: 'potato', cam: push(2, 7.2, 1.45, 1.6, 125),
    setup: (s) => { s.put(0, -4.6, FLOOR); s.put(1, -2.9, FLOOR); s.put(2, 3.2, FLOOR, -1); s.put(3, 4.2, FLOOR, -1); Object.assign(s.g.potato!, { holder: s.p[0], fuse: 1.35, total: 8 }); },
    run: (s, n) => { run(s, 0, n < 28 ? 1 : -1); run(s, 1, n < 80 ? 1 : 0, [], { moveX: n < 10 ? 0 : 1 }); run(s, 2, 0); run(s, 3, n > 55 ? 1 : 0); },
  },
  { // Kosár: zsákolás
    frames: 110, tag: '🏀 Kosárlabda', lines: FIELD, kind: 'hoops', cam: (s) => ({ x: s.g.hoops!.hoops[1].x - s.half - 1.6, y: 6.6, z: 1.6 }),
    setup: (s) => {
      const hx = s.g.hoops!.hoops[1].x - s.half;
      s.put(0, hx - 5.6, FLOOR); s.put(1, hx - 1.8, FLOOR, -1); s.put(2, hx - 7, FLOOR); s.put(3, hx + 0.9, FLOOR, -1);
      s.g.hoops!.ball = { x: s.p[0].x, y: FLOOR - 0.6, px: s.p[0].x, py: FLOOR - 0.6, holder: s.p[0], from: null, at: s.g.time };
    },
    run: (s, n) => { run(s, 0, n < 40 ? 1 : 0, [], { jump: n > 18 && n < 40, fire: n === 34 }); run(s, 1, 0, [], { jump: n > 26 && n < 40 }); run(s, 2, n < 60 ? 1 : 0); },
  },
  { // Festés
    frames: 120, tag: '🎨 Festés', lines: ROOM, kind: 'paint', cam: push(0, 5.6, 1.1, 1.2, 120),
    setup: (s) => { s.put(0, -6, 7.1); s.put(1, 6.2, 7.5, -1); s.put(2, -3, FLOOR); s.put(3, 3.4, 4.6); s.g.paint!.bomb = { x: s.half + 0.4, y: FLOOR - 0.5 }; },
    run: (s, n) => { run(s, 0, 1, [-4, 0.2]); run(s, 1, -1, [4.2]); run(s, 2, 1); run(s, 3, n > 20 ? 1 : 0); },
  },
  { // Robotok
    frames: 215, text: 'Vagy fogjatok össze a robotok ellen!', lines: FLAT, cam: push(0.4, 7, 1.35, 1.5, 215),
    cast: () => [...family(), ...[0, 1, 2, 3].map(() => ({ name: '', color: ROBOT_COLOR, robot: true, team: 1 }))],
    setup: (s) => {
      (['sword', 'shotgun', 'hammer', 'pistol'] as const).forEach((w, i) => s.put(i, [-2.6, -4.6, -3.6, -6][i], FLOOR, 1, w));
      for (let i = 4; i < 8; i++) { s.put(i, 3.4 + (i - 4) * 1.3, FLOOR, -1); s.p[i].hp = 30; }
    },
    run: (s, n) => {
      for (let i = 4; i < 8; i++) run(s, i, n < 200 && s.x(i) > -1 ? -0.55 : 0);
      run(s, 0, n > 20 && n < 60 ? 1 : 0, [], { fire: n > 46 && n % 28 < 3 });
      run(s, 1, 0, [], { fire: n === 74 || n === 140 });
      run(s, 2, n > 84 && n < 128 ? 1 : 0, [-3.5], { fire: n > 104 && n < 110 });
      s.hold(3, { fire: n > 120 && n % 18 < 3 });
      if (n > 185) for (let i = 0; i < 4; i++) s.hold(i, { taunt: n === 188 + i * 4 });
    },
  },
];

type Phase = 'join' | 'gift' | 'names' | 'film' | 'title' | 'ready';

export class Intro {
  private phase: Phase = 'join';
  private stage: Stage;
  /** A jelenet (vagy szakasz) kezdete óta eltelt képkockák; hányadik filmjelenet. */
  private n = 0;
  private scene = 0;
  private presses = 0;
  /** Az utolsó gombnyomás óta (a doboz ettől ugrik), és hogy melyik oldalra billen. */
  private jolt = 9;
  private side = 1;
  private prev = new Map<InputSource, Controls>();
  private lid: { x: number; y: number; vx: number; vy: number; a: number } | null = null;
  /** Csatlakozásnál: mióta ugrott a játékos kártyája (X-re ugrik, így látszik, kié melyik kontroller). */
  private hop = [9, 9, 9, 9];
  /** A végén: ki nyomott már X-et. */
  private ready = new Set<InputSource>();
  /** Ki táncol éppen, és mikortól; ki mutat a következőre; ki nyomott X-et, mielőtt sorra került. */
  private solo: { slot: number; at: number } | null = null;
  private pointer = -1;
  /** Bemutatkozásnál a kamera: arra közelít, aki táncol, aztán arra a kettőre, akik közt a mutatás megy. */
  private focus = { x: 0, z: 1 };
  private early: { slot: number; at: number } | null = null;
  private doneAt = Infinity;

  constructor(private cv: HTMLCanvasElement, private sources: InputSource[], private lobby: Lobby) {
    this.stage = new Stage(cv, FLAT, family());
    for (const s of sources) this.prev.set(s, s.read());
  }

  /** A zenéhez: a film alatt pörgős. */
  get mood() { return this.phase === 'gift' ? 'off' : this.phase === 'film' ? 'match' : 'lobby'; }

  /** Csatlakozás közben látszanak a gombok (behangolás, kezdés) és a telefonos QR-kód. */
  get joining() { return this.phase === 'join'; }
  /** Laptopról (Enter, kattintás): bontás közben egy ütés, film közben ugrás a végére, a végén tovább. */
  poke() { if (this.phase === 'gift') this.hit(); else if (this.phase !== 'join') this.skip(); }
  /** Mindenki csatlakozott: jöhet a doboz. */
  begin() { if (this.phase === 'join') { this.phase = 'gift'; this.n = 0; } }
  private skip() { if (this.phase === 'ready') this.doneAt = Math.min(this.doneAt, this.n); else if (this.phase !== 'title') this.title(); }
  private slotOf(s: InputSource) { return this.lobby.roster.find((e) => e.src === s)?.slot; }

  /** Egy lépés; true: vége. */
  update(dt: number): boolean {
    this.n++; this.jolt += dt; this.hop = this.hop.map((t) => t + dt);
    if (this.phase === 'join') this.lobby.updateJoin();
    for (const s of this.sources) {
      const c = s.read(), p = this.prev.get(s) ?? NO_CONTROLS;
      this.prev.set(s, c);
      if (this.phase === 'join') {
        const slot = this.slotOf(s);
        if (slot === undefined) continue;
        if (c.jump && !p.jump) { this.hop[slot] = 0; sfx.join(slot); s.rumble?.(0.3, 0.4, 120); }
        if (c.start && !p.start) { this.begin(); break; }
      } else if (this.phase === 'gift') {
        for (const k of ['jump', 'slide', 'fire', 'drop', 'taunt', 'start'] as const) if (c[k] && !p[k]) { this.hit(); s.rumble?.(0.4, 0.5, 90); break; }
      } else if (c.start && !p.start) this.skip();
      if (this.phase === 'ready' && c.jump && !p.jump && !this.ready.has(s)) this.setReady(s);
    }
    const s = this.stage;
    if (this.lid) { const l = this.lid; l.vy += 20 * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.a += 7 * dt; }
    if (this.phase === 'join' || this.phase === 'gift') return false;
    if (this.phase === 'names') {
      for (let i = 0; i < 4; i++) if (this.n > 110 + i * 10) s.dance(i);
      if (this.n > 420) this.film(0);
    } else if (this.phase === 'film') {
      const f = FILM[this.scene];
      f.run(s, this.n);
      if (this.n >= f.frames) { if (this.scene + 1 < FILM.length) this.film(this.scene + 1); else this.title(); }
    } else {
      if (this.phase === 'title') for (let i = 0; i < 4; i++) s.dance(i); else this.introduce();
      if (this.phase === 'title' && this.n > 330) { this.phase = 'ready'; this.n = 0; for (const p of s.p) p.dance = 0; }
    }
    this.stage.g.step(dt);
    if (this.phase === 'ready' && this.n >= this.doneAt) { localStorage.setItem(LS, '1'); return true; }
    return false;
  }

  /** Egy ütés a dobozon; az utolsónál kinyílik. */
  private hit() {
    this.presses++; this.jolt = 0; this.side = -this.side;
    const g = this.stage.g, cx = this.stage.half;
    if (this.presses < PRESSES) {
      sfx.land(0); if (this.presses % 4 === 0) sfx.streak(this.presses / 6, 0);
      g.effects.push(new Sparks(cx + (Math.random() - 0.5) * 2.4, FLOOR - 2, '#ffd23b', 5, 4, 0.5));
      return;
    }
    this.phase = 'names'; this.n = 0;
    this.lid = { x: 0, y: FLOOR - 2.2, vx: 2.5, vy: -15, a: 0 };
    g.effects.push(new Blast(cx, FLOOR - 2.2, 2.6), new Ring(cx, FLOOR - 2, '#ffd23b'), new Confetti(cx, FLOOR - 2, 170, 20, 6));
    sfx.explosion(0); sfx.fanfare();
    this.stage.p.forEach((_, i) => { this.stage.put(i, (i - 1.5) * 0.4, FLOOR - 2.1, i < 2 ? -1 : 1); this.stage.p[i].knockback([-7.4, -4.6, 4.6, 7.4][i], i % 3 ? -15 : -17, 1.2); });
    for (const s of this.sources) s.rumble?.(1, 1, 500);
  }

  private swap(s: Stage) { this.stage.g.dispose(); this.stage = s; this.n = 0; this.lid = null; }

  private film(i: number) {
    const f = FILM[i];
    this.phase = 'film'; this.scene = i;
    this.swap(new Stage(this.cv, f.lines, (f.cast ?? family)(), f.kind));
    // A játékok visszaszámlálás utáni állapotból induljanak
    this.stage.g.time = 5;
    f.setup(this.stage);
  }

  private title() {
    this.phase = 'title';
    this.swap(new Stage(this.cv, FLAT, family()));
    const w = Math.min(3.4, this.stage.half * 0.42);
    for (let i = 0; i < 4; i++) this.stage.put(i, (i - 1.5) * w, 2 - i * 0.8, i < 2 ? 1 : -1);
    this.stage.g.effects.push(new Confetti(this.stage.half, 6, 140, 18, 6));
    sfx.fanfare();
  }

  /** Akitől épp az X-et kérjük (sorban a nevek szerint), vagy -1, ha már mindenki megvolt. */
  private get turn() {
    const r = this.lobby.roster, left = r.filter((e) => !this.ready.has(e.src)).map((e) => e.slot);
    return left.length ? Math.min(...left) : r.length ? -1 : 0;
  }

  /** Bemutatkozás: aki sorra került, eltáncolja a sajátját, aztán a következőre mutat; az utolsó után kezdődik a gyakorlás. */
  private introduce() {
    const s = this.stage, next = this.turn;
    if (this.solo && this.n - this.solo.at >= SOLO_N) {
      if (next < 0) this.doneAt = this.n; else this.pointer = this.solo.slot;
      this.solo = null;
    }
    const who = this.solo ? [this.solo.slot] : next >= 0 && this.pointer >= 0 ? [this.pointer, next] : [], f = this.focus;
    const xs = who.map((i) => s.x(i)), mid = who.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    // A kép széle ne lógjon túl a színpadon; ketten kényelmesen férjenek el
    const z = who.length === 1 ? 2.1 : who.length ? Math.min(1.7, (1.5 * s.half) / (Math.abs(xs[0] - xs[1]) + 2)) : 1;
    f.x += (mid - f.x) * 0.07; f.z += (z - f.z) * 0.07;
    for (let i = 0; i < 4; i++) {
      const p = s.p[i], kind = this.solo?.slot === i ? SOLO + i : this.pointer === i && next >= 0 ? POINT : -1;
      s.hold(i, {});
      if (kind < 0) { if (p.cheering) { p.cheering = false; p.dance = 0; } continue; }
      if (kind === POINT) p.facing = next > i ? 1 : -1;
      if (!p.cheering || p.danceKind !== kind) p.danceT = 0;
      p.cheering = true; p.danceKind = kind; p.dance = 99;
    }
  }

  private isReady(slot: number) { return this.lobby.roster.some((e) => e.slot === slot && this.ready.has(e.src)); }

  private setReady(src: InputSource) {
    // Aki az elején kimaradt, itt még beszállhat
    if (this.slotOf(src) === undefined) this.lobby.claim(src);
    const i = this.slotOf(src);
    if (i === undefined) return;
    // Csak az jön, akit szólítunk; a többieknek kiírjuk, hogy várjanak
    if (this.solo || i !== this.turn) { this.early = { slot: i, at: this.n }; return; }
    this.ready.add(src);
    this.solo = { slot: i, at: this.n }; this.pointer = -1; this.early = null;
    sfx.join(i);
    const p = this.stage.p[i];
    this.stage.g.effects.push(new Ring(p.x, p.y - 0.5, p.color), new Confetti(p.x, p.y - 1, 30, 9, 3));
  }

  draw(ctx: CanvasRenderingContext2D, time: number) {
    const W = ctx.canvas.width, H = ctx.canvas.height, u = H / 100, s = this.stage;
    if (this.phase !== 'film') drawSnow(ctx, W, H, time);
    const f = FILM[this.scene], near = this.phase === 'names' ? smooth((this.n - 70) / 60) : 1;
    const cam = this.phase === 'film' ? f.cam(s, this.n) : { x: 0, y: WIDE.y + (NEAR.y - WIDE.y) * near, z: 1 + (NEAR.z - 1) * near };
    if (this.phase === 'ready') { cam.x = this.focus.x; cam.z *= this.focus.z; cam.y = FLOOR - (FLOOR - cam.y) / this.focus.z; }
    if (this.phase === 'join') { this.drawJoin(ctx, time); return; }
    if (this.phase === 'gift') {
      this.drawBox(ctx, time);
      for (const e of s.g.effects) e.draw(ctx, s.g.world.ppu);
      s.g.effects = s.g.effects.filter((e) => e.update(1 / 60));
      glowText(ctx, 'Ez a tiétek!', W / 2, 13 * u, 9, '#ffd23b');
      glowText(ctx, this.presses ? 'Még! Még! Mindenki!' : 'Bontsátok ki együtt: nyomkodjátok a gombokat!', W / 2, 25 * u, 4.4, '#ffffff', 0.65 + 0.35 * Math.sin(time * 5));
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) glowText(ctx, '🔇 Hanghoz kattints egyet a laptopon', W / 2, 97 * u, 2.2, '#888');
      return;
    }
    if (this.phase === 'names') this.drawBox(ctx, time, cam);
    s.draw(ctx, cam);
    const tag = (i: number, a = 1, size = 4) => { const [X, Y] = s.at(ctx, s.x(i), s.p[i].y - 1.75, cam); glowText(ctx, nameOf(i), X, Y, size, COLORS[i], a); };
    if (this.phase === 'names') {
      for (let i = 0; i < 4; i++) tag(i, (this.n - 60 - i * 22) / 12, 4.6);
      glowText(ctx, 'Ezek ti vagytok!', W / 2, 13 * u, 9, '#ffffff', (this.n - 150) / 20);
    } else if (this.phase === 'film') {
      const show = (t: string, y: number, size: number, c: string) => glowText(ctx, t, W / 2, y * u, size, c, Math.min(1, this.n / 14, (f.frames - this.n) / 10));
      // A játékok közös felirata végig kint marad
      const text = f.text ?? (f.tag ? FILM.find((x) => x.tag)!.text : FILM[this.scene - 1]?.text);
      if (text) glowText(ctx, text, W / 2, 12 * u, 7, '#ffffff', f.text ? this.n / 14 : 1);
      if (f.tag) show(f.tag, 23, 6, '#ffd23b');
      // Vágás: rövid feketéből
      ctx.fillStyle = `rgba(0,0,0,${Math.max(0, 1 - this.n / 8)})`; ctx.fillRect(0, 0, W, H);
      glowText(ctx, 'OPTIONS / Enter: ugrás a végére', W - 2 * u, 97.5 * u, 1.9, '#777', 1, 'right');
    } else if (this.phase === 'title') {
      const k = Math.min(1, this.n / 16);
      glowText(ctx, 'KARI-JÁTÉK', W / 2, 24 * u, 17 * (2.2 - 1.2 * k), '#ffd23b', k);
      glowText(ctx, '🎄 Boldog karácsonyt! 🎄', W / 2, 42 * u, 6.5, '#ffffff', (this.n - 50) / 25);
      for (let i = 0; i < 4; i++) tag(i, (this.n - 90) / 20);
    } else {
      const next = this.turn, solo = this.solo;
      if (solo) glowText(ctx, `${nameOf(solo.slot)}!`, W / 2, 20 * u, 14 * (1 + 0.6 * Math.max(0, 1 - (this.n - solo.at) / 12)), COLORS[solo.slot]);
      else if (next >= 0) glowText(ctx, `${nameOf(next)}, nyomj X-et!`, W / 2, 13 * u, 9.5 + 0.4 * Math.sin(time * 6), COLORS[next]);
      const e = this.early;
      if (e && this.n - e.at < 100 && !this.isReady(e.slot)) glowText(ctx, `Te ${nameOf(e.slot)} vagy: mindjárt te jössz!`, W / 2, 95 * u, 4, COLORS[e.slot], (100 - this.n + e.at) / 20);
      for (let i = 0; i < 4; i++) {
        const here = this.lobby.roster.some((e) => e.slot === i), ok = this.isReady(i);
        const asked = i === next;
        if (solo?.slot !== i) tag(i, ok || asked ? 1 : here ? 0.6 : 0.25);   // a táncosé nagyban van fent
        if (solo) continue;
        const [X, Y] = s.at(ctx, s.x(i), s.p[i].y - 2.6 - (ok ? 0 : 0.15 * Math.sin(time * 6)), cam);
        if (ok || asked) glowText(ctx, ok ? '✓' : 'X', X, Y, ok ? 4 : 6, COLORS[i]);
      }
    }
  }

  /** Csatlakozás: négy névkártya; akié a kontroller, annak a kártyája X-re ugrik. */
  private drawJoin(ctx: CanvasRenderingContext2D, time: number) {
    const W = ctx.canvas.width, u = ctx.canvas.height / 100, w = Math.min(36 * u, (W - 8 * u) / 4), h = 22 * u, y0 = 37 * u;
    const roster = this.lobby.roster, next = [0, 1, 2, 3].find((i) => !roster.some((e) => e.slot === i));
    glowText(ctx, 'Csatlakozzatok!', W / 2, 13 * u, 9, '#ffffff');
    glowText(ctx, 'Nyomjatok X-et a kontrolleren!', W / 2, 25 * u, 4.4, '#9fd3ff', 0.7 + 0.3 * Math.sin(time * 5));
    for (let i = 0; i < 4; i++) {
      const e = roster.find((r) => r.slot === i), t = this.hop[i], x = W / 2 + (i - 1.5) * w, y = y0 - (e ? Math.abs(Math.sin(t * 9)) * Math.exp(-t * 5) * 9 * u : 0);
      ctx.save();
      ctx.strokeStyle = COLORS[i]; ctx.lineWidth = 0.5 * u; ctx.globalAlpha = e ? 1 : i === next ? 0.6 : 0.25;
      if (e) { ctx.shadowColor = COLORS[i]; ctx.shadowBlur = (2 + 5 * Math.exp(-t * 4)) * u; } else ctx.setLineDash([2 * u, 1.5 * u]);
      ctx.fillStyle = '#101018';
      ctx.beginPath(); ctx.roundRect(x - w / 2 + 1.2 * u, y, w - 2.4 * u, h, 2 * u); ctx.fill(); ctx.stroke();
      ctx.restore();
      glowText(ctx, nameOf(i), x, y + 8.5 * u, 6.4, COLORS[i], e ? 1 : i === next ? 0.6 : 0.3);
      const id = e?.src.id ?? '';
      glowText(ctx, e ? `${id.startsWith('kb') ? '⌨️' : id.startsWith('gp') ? '🎮' : '📱'} csatlakozott` : i === next ? 'nyomj X-et!' : '…', x, y + 16.5 * u, 2.6, e ? '#ffffff' : '#aaaaaa');
    }
    if (roster.length) {
      glowText(ctx, 'Nyomj újra X-et: a te kártyád ugrik. Nem a te neved? Cseréljetek kontrollert!', W / 2, 67 * u, Math.min(3, (W / u) * 0.0235), '#ffffff');
      glowText(ctx, 'Ha mindenki megvan: OPTIONS', W / 2, 75 * u, 4, '#ffd23b', 0.7 + 0.3 * Math.sin(time * 5));
    }
  }

  /** Az ajándékdoboz: minden gombnyomásra ugrik egyet, egyre több fény szűrődik ki a fedele alól. */
  private drawBox(ctx: CanvasRenderingContext2D, time: number, cam: Cam = WIDE) {
    const s = this.stage.g.world.ppu * cam.z, k = Math.min(1, this.presses / PRESSES), open = !!this.lid;
    const [X, Y] = this.stage.at(ctx, 0, FLOOR, cam), w = 3 * s, h = 2 * s;
    // Kinyílás után a doboz lassan elhalványul
    const fade = open ? Math.max(0, Math.min(1, (130 - this.n) / 40)) : 1;
    if (fade <= 0) return;
    const j = Math.exp(-this.jolt * 9), hop = open ? 0 : Math.abs(Math.sin(this.jolt * 14)) * j * 0.45 * s;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(X, Y - hop);
    // Magától is mocorog, mintha lenne benne valaki
    const idle = open ? 0 : Math.max(0, Math.sin(time * 1.7)) ** 12 * Math.sin(time * 40) * 0.02;
    ctx.rotate(open ? 0 : this.side * j * 0.12 * Math.cos(this.jolt * 22) + idle);
    // Kiszűrődő fénysugarak
    if (k > 0.1) {
      ctx.save();
      ctx.translate(0, -h); ctx.globalCompositeOperation = 'lighter';
      const glow = open ? Math.max(0, 1 - this.n / 90) : k;
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (i - 4) * 0.34 + Math.sin(time * 0.9 + i) * 0.08, L = (1.2 + 5 * glow) * s * (0.8 + 0.2 * Math.sin(time * 5 + i * 2)), d = 0.05 + 0.05 * glow;
        const gr = ctx.createLinearGradient(0, 0, Math.cos(a) * L, Math.sin(a) * L);
        gr.addColorStop(0, `rgba(255,220,120,${0.55 * glow})`); gr.addColorStop(1, 'rgba(255,220,120,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - d) * L, Math.sin(a - d) * L); ctx.lineTo(Math.cos(a + d) * L, Math.sin(a + d) * L); ctx.fill();
      }
      ctx.restore();
    }
    const face = (x: number, y: number, bw: number, bh: number, light: string, dark: string) => {
      const gr = ctx.createLinearGradient(x, y, x, y + bh);
      gr.addColorStop(0, light); gr.addColorStop(1, dark);
      ctx.fillStyle = gr; ctx.shadowColor = '#ff4a4a'; ctx.shadowBlur = 0.35 * s;
      ctx.fillRect(x, y, bw, bh);
      ctx.shadowBlur = 0; ctx.strokeStyle = '#ff9a9a'; ctx.lineWidth = 0.05 * s; ctx.strokeRect(x, y, bw, bh);
    };
    face(-w / 2, -h, w, h, '#d8262e', '#7d0f18');
    // Pöttyök
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 12; i++) { const px = ((i % 4) - 1.5) * w * 0.25 + (i > 3 && i < 8 ? w * 0.06 : 0), py = -h * (0.2 + 0.3 * Math.floor(i / 4)); if (Math.abs(px) > 0.35 * s) { ctx.beginPath(); ctx.arc(px, py, 0.09 * s, 0, Math.PI * 2); ctx.fill(); } }
    const gold = '#ffd23b';
    ctx.fillStyle = gold; ctx.fillRect(-0.22 * s, -h, 0.44 * s, h);
    // Kísérőkártya a négy névvel
    ctx.save();
    ctx.translate(w * 0.29, -h * 0.5); ctx.rotate(0.07);
    ctx.fillStyle = '#fff8e6'; ctx.fillRect(-0.52 * s, -0.62 * s, 1.04 * s, 1.24 * s);
    ctx.font = `bold ${Math.round(0.24 * s)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) { ctx.fillStyle = ['#d01c1c', '#1c5fd0', '#128a35', '#b07c00'][i]; ctx.fillText(nameOf(i), 0, (i - 1.5) * 0.28 * s, 0.98 * s); }
    ctx.restore();
    // Fedél masnival: ütéskor felemelkedik, a végén elrepül
    if (this.lid) { ctx.translate(this.lid.x * s, (this.lid.y - FLOOR) * s); ctx.rotate(this.lid.a); }
    else ctx.translate(0, -h - (0.05 + 0.22 * k * (0.4 + 0.6 * j)) * s);
    face(-w / 2 - 0.15 * s, -0.5 * s, w + 0.3 * s, 0.5 * s, '#ff4a4a', '#b01820');
    ctx.fillStyle = gold; ctx.fillRect(-0.22 * s, -0.5 * s, 0.44 * s, 0.5 * s);
    ctx.strokeStyle = gold; ctx.lineWidth = 0.17 * s; ctx.lineJoin = 'round'; ctx.shadowColor = gold; ctx.shadowBlur = 0.25 * s;
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -0.55 * s); ctx.quadraticCurveTo(d * 0.5 * s, -1.5 * s, d * 0.95 * s, -1.05 * s); ctx.quadraticCurveTo(d * 1.05 * s, -0.6 * s, 0, -0.55 * s); ctx.stroke(); }
    ctx.restore();
  }

  dispose() { this.stage.g.dispose(); }
}
