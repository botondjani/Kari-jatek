/** Ajándékbontás és bemutató: együtt gombnyomásokkal kibontanak egy dobozt, kiugrik belőle a négy figura, rövid film mutatja
 *  meg, mi ez a játék, aztán név szerint, sorban mindenki X-szel csatlakozik (aki megnyomja, azé a név), bemutatkozik a saját
 *  táncával, és jön a gyakorlás (main.ts). */
import { newBall } from './ball';
import { faceUp } from './faces';
import { Confetti } from './fx';
import { ROBOT_COLOR } from './horde';
import { type Controls, type InputSource, NO_CONTROLS, okOf } from './input';
import { type Level, loadNamed } from './level';
import { COLORS, GAME_KINDS, type GameKind, type Lobby, nameOf } from './lobby';
import { navFor } from './nav';
import { POINT, SOLO } from './player';
import { Blast, FloatText, Ring, Sparks } from './projectiles';
import { PRESETS } from './presets';
import { sfx } from './sfx';
import { type Cam, type Cast, family, glowText, type Line, Stage } from './stage';
import type { WeaponKind } from './weapons';
import { World } from './world';
import { drawSnow } from './xmas';

const LS = 'kari.intro';
export const introSeen = () => localStorage.getItem(LS) === '1';

/** Ennyi gombnyomás bontja ki; ennyi idővel az utolsó után még remeg. */
const PRESSES = 24, FLOOR = 9;
/** A bemutatkozó tánc hossza (képkocka). */
const SOLO_N = 150;
const FLAT: Line[] = [[-20, FLOOR, 20, FLOOR]];
const WIDE: Cam = { x: 0, y: 5, z: 1 }, NEAR: Cam = { x: 0, y: 6.1, z: 1.25 };

/** A film a nappali pályáján játszódik (a rá behangolt változaton, ha a vonalai megvannak), közelítés nélkül: így a vonalak
 *  pont a valódi bútorokra esnek. A bútorok vonalai itt a játéknál erősebben látszanak. */
function living(): Level {
  const { name, level } = PRESETS[0], mine = loadNamed(name);
  const l = mine && mine.segs.length === level.segs.length ? mine : level;
  // A filmben a kapu és a palánk mindig ugyanott áll
  return { ...l, segs: l.segs.map((s, i) => ({ ...s, gen: true, goal: i === KALYHA || i === POLC ? s.goal : undefined, hoop: i === BAL || i === POLC ? s.hoop : undefined })) };
}
/** A pálya vonalai (sorszám a pályában): padló, kályha és vitrin teteje, jobb oldali polc, és a lebegő polcok balról jobbra. */
const PADLO = 0, KALYHA = 3, VITRIN = 6, POLC = 9, BAL_ALSO = 10, BAL = 11, KALYHA_FOLOTT = 12, KOZEP = 13, VITRIN_FOLOTT = 14, KAPU = 15, JOBB_ALSO = 16, JOBB_FELSO = 17;
type Spot = [seg: number, k: number];

/** Egy jelenet: n a képkocka a jelenet elejétől (60/mp). */
interface Scene {
  frames: number; text?: string; tag?: string; kind?: GameKind; cast?: () => Cast[];
  setup: (s: Stage) => void;
  run: (s: Stage, n: number) => void;
}
const smooth = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
const two = () => family().slice(0, 2);
/** Odateszi a pálya egy pontjára. */
const at = (s: Stage, i: number, [seg, k]: Spot, facing = 1, weapon?: WeaponKind) => s.put(i, ...s.spot(seg, k), facing, weapon);
/** Végigfut a megadott pontokon; az utolsón megáll. */
const legs = new WeakMap<Stage, number[]>();
function tour(s: Stage, i: number, spots: Spot[], more: Partial<Controls> = {}) {
  const l = legs.get(s) ?? [0, 0, 0, 0]; legs.set(s, l);
  if (s.go(i, ...spots[l[i]], more)) { if (l[i] < spots.length - 1) l[i]++; else return true; }
  return false;
}

/** A jobb oldali palánk a polcon áll (és marad előtte hely nekifutni). */
const onShelf = (s: Stage) => s.g.hoops!.hoops[1].x - s.half > s.spot(POLC, 0)[0] + 0.8;

const FILM: Scene[] = [
  { // Futás, ugrás a bútorokon, falugrás a gödörből
    frames: 330, text: 'A nappali fala a pálya!',
    setup: (s) => { at(s, 0, [BAL_ALSO, 0.3]); at(s, 1, [POLC, 0.9], -1); at(s, 2, [PADLO, 0.62], -1); at(s, 3, [JOBB_FELSO, 0.6], -1); },
    run: (s, n) => {
      const done = [
        n > 10 && tour(s, 0, [[KALYHA, 0.6], [KOZEP, 0.5], [VITRIN_FOLOTT, 0.4]]),
        n > 25 && tour(s, 1, [[KAPU, 0.5], [VITRIN, 0.55]]),
        n > 40 && tour(s, 2, [[KALYHA, 0.75], [KALYHA_FOLOTT, 0.5]]),
        n > 55 && tour(s, 3, [[POLC, 0.3], [JOBB_ALSO, 0.5], [KAPU, 0.4]]),
      ];
      done.forEach((d, i) => { if (d) s.dance(i); });
    },
  },
  { // Láda az égből, kard a kézbe
    frames: 190, text: 'Fegyverek potyognak az égből…', cast: two,
    setup: (s) => { at(s, 0, [KALYHA, 0.05]); at(s, 1, [KALYHA, 0.92], -1); const [x, y] = s.spot(KALYHA, 0.5); s.drop(x, y - 3); },
    run: (s, n) => {
      const p = s.p[0];
      if (n > 40) { if (p.weapon) s.go(0, KALYHA, n > 110 ? 0.9 : 0.6, { fire: n > 100 && n % 32 < 3 }); else s.go(0, KALYHA, 0.5); }
      // Bármi volt a ládában, legyen kard
      if (!s.g.crates.length && p.weapon !== 'sword') {
        p.shield = 0; p.pickUp('sword');
        s.g.effects = s.g.effects.filter((e) => !(e instanceof FloatText));
        s.g.effects.push(new FloatText('Kard!', p.x, p.y - 1.6, p.color));
      }
      if (n > 95) tour(s, 1, [[KOZEP, 0.6], [VITRIN, 0.5]]);
    },
  },
  { // Összecsendülő kardok
    frames: 110, text: '…lehet velük vívni…', cast: two,
    setup: (s) => { at(s, 0, [VITRIN, 0.05], 1, 'sword'); at(s, 1, [VITRIN, 0.95], -1, 'sword'); },
    run: (s, n) => { const fire = n === 16 || n === 60; s.go(0, VITRIN, 0.33, { fire }); s.go(1, VITRIN, 0.67, { fire }); },
  },
  { // Kalapács: a középső polcról a vitrinre
    frames: 90, text: '…odacsapni…', cast: () => [family()[3], family()[0]],
    setup: (s) => { at(s, 0, [KOZEP, 0.5], 1, 'hammer'); at(s, 1, [VITRIN, 0.35], -1); },
    run: (s, n) => { if (n > 8) s.go(0, VITRIN, 0.3, { fire: n >= 36 && n < 42 }); },
  },
  { // Gránát a kályháról a vitrinre
    frames: 112, text: '…meg robbantani!', cast: () => family().slice(1),
    setup: (s) => { at(s, 0, [KALYHA, 0.7], 1, 'grenade'); at(s, 1, [VITRIN, 0.35], -1); at(s, 2, [VITRIN, 0.7], -1); },
    run: (s, n) => {
      s.hold(0, { fire: n === 12, aimX: 0.86, aimY: -0.5 });
      for (const g of s.g.grenades) if (n === 62) g.fuse = 0.01;
    },
  },
  { // Foci
    frames: 150, text: `${GAME_KINDS.length - 1} különböző játék van benne!`, tag: '⚽ Foci', kind: 'soccer', cast: () => family().map((m, i) => ({ ...m, team: i % 2, color: COLORS[i % 2] })),
    setup: (s) => {
      at(s, 0, [VITRIN, 0.15]); at(s, 1, [JOBB_ALSO, 0.6], -1); at(s, 2, [KALYHA, 0.6]); at(s, 3, [POLC, 0.92], -1);
      const [x, y] = s.spot(VITRIN, 0.38); s.g.soccer!.ball = newBall(x + s.half, y - 0.3, s.g.time);
    },
    run: (s, n) => {
      if (n < 60) s.hold(0, { fire: n === 24 }); else s.dance(0);
      // A filmben mindig bemegy (a rúgás véletlen szórása nélkül)
      const b = s.g.soccer!.ball, v = n === 26 && b && s.g.soccer!.shot(b, s.g.soccer!.goals[1]);
      if (v) { b.px = b.x - v[0] / 60; b.py = b.y - v[1] / 60; }
      if (n > 36) tour(s, 1, [[KAPU, 0.6], [POLC, 0.2]]);   // már késő
      if (n > 10) tour(s, 2, [[KOZEP, 0.7]]) && s.dance(2);
    },
  },
  { // Forró krumpli
    frames: 150, tag: '🥔 Forró krumpli', kind: 'potato',
    setup: (s) => { at(s, 0, [KALYHA, 0.1]); at(s, 1, [KALYHA, 0.6]); at(s, 2, [VITRIN, 0.4], -1); at(s, 3, [KAPU, 0.5], -1); Object.assign(s.g.potato!, { holder: s.p[0], fuse: 1.8, total: 8 }); },
    run: (s, n) => {
      if (n < 40) s.go(0, KALYHA, 0.65); else s.go(0, BAL, 0.5);
      if (n > 14) tour(s, 1, [[KOZEP, 0.5], [VITRIN, 0.4]]);
      if (n > 40) tour(s, 2, [[KAPU, 0.6], [POLC, 0.3]]);
      if (n > 40) s.go(3, POLC, 0.8);
    },
  },
  { // Kosár: zsákolás a felső polcról (ha a játék a jobb oldali polcra tette a palánkot, akkor annak a széléről)
    frames: 120, tag: '🏀 Kosárlabda', kind: 'hoops', cast: () => family().map((m, i) => ({ ...m, team: i % 2, color: COLORS[i % 2] })),
    setup: (s) => {
      at(s, 0, onShelf(s) ? [POLC, 0.03] : [VITRIN_FOLOTT, 0.2]); at(s, 1, [KAPU, 0.1], -1); at(s, 2, [VITRIN, 0.3]); at(s, 3, [POLC, onShelf(s) ? 0.9 : 0.3], -1);
      s.g.hoops!.spawnBall(s.p[0]);
    },
    run: (s, n) => {
      const p = s.p[0], d = s.g.hoops!.hoops[1].x - p.x, shelf = onShelf(s);
      s.hold(0, { moveX: n < 60 && d > 0.15 ? Math.min(1, d) : 0, fire: d < 1.2 && !p.grounded && p.y < s.g.hoops!.hoops[1].y + 1, jump: !shelf && n < 60 && (p.grounded ? s.x(0) > s.spot(VITRIN_FOLOTT, 0.8)[0] : d > 2.5 && p.vy < 0) });
      if (shelf && p.grounded && d < 2.2 && s.g.hoops!.holder === p) p.vy = -15;
      s.hold(1, { jump: n > 26 && n < 44 });
      if (n > 10) s.go(2, KAPU, 0.2); if (n > 20 && !shelf) s.go(3, POLC, 0.05);
      if (n > 80) s.dance(0);
    },
  },
  { // Festés
    frames: 115, tag: '🎨 Festés', kind: 'paint',
    setup: (s) => { at(s, 0, [KALYHA, 0.05]); at(s, 1, [POLC, 0.9], -1); at(s, 2, [KALYHA_FOLOTT, 0.1]); at(s, 3, [KAPU, 0.9], -1); const [x, y] = s.spot(KOZEP, 0.6); s.g.paint!.bomb = { x: x + s.half, y: y - 0.5 }; },
    run: (s, n) => { tour(s, 0, [[KALYHA, 0.9], [KOZEP, 0.9]]); tour(s, 1, [[POLC, 0.05], [JOBB_FELSO, 0.6]]); tour(s, 2, [[KALYHA_FOLOTT, 0.9], [BAL, 0.1]]); if (n > 10) tour(s, 3, [[KAPU, 0.1], [VITRIN, 0.1]]); },
  },
  { // Robotok
    frames: 205, text: 'Vagy fogjatok össze a robotok ellen!',
    cast: () => [...family(), ...[0, 1, 2, 3].map(() => ({ name: '', color: ROBOT_COLOR, robot: true, team: 1 }))],
    setup: (s) => {
      at(s, 0, [VITRIN, 0.1], 1, 'sword'); at(s, 1, [KALYHA, 0.95], 1, 'shotgun'); at(s, 2, [KOZEP, 0.6], 1, 'hammer'); at(s, 3, [VITRIN_FOLOTT, 0.6], 1, 'pistol');
      at(s, 4, [VITRIN, 0.95], -1); at(s, 5, [KAPU, 0.6], -1); at(s, 6, [POLC, 0.2], -1); at(s, 7, [POLC, 0.5], -1);
      for (let i = 4; i < 8; i++) s.p[i].hp = 30;
    },
    run: (s, n) => {
      if (n > 20) s.go(5, VITRIN, 0.8); if (n < 90) s.hold(4, { moveX: n > 8 ? -0.4 : 0 });
      if (n > 60) s.go(6, KAPU, 0.3); if (n > 40) s.go(7, POLC, 0.1);
      if (n < 160) {
        s.go(0, VITRIN, 0.35, { fire: n > 20 && n < 95 && n % 28 < 3 });
        s.hold(1, { fire: n === 74 });
        if (n > 70) s.go(2, VITRIN, 0.6, { fire: n > 100 && n < 106 });
        const foe = [7, 6, 5].map((i) => s.p[i]).find((q) => q.alive), me = s.p[3];
        s.hold(3, foe ? { fire: n > 60 && n % 18 < 3, aimX: foe.x - me.x, aimY: foe.y - me.y } : {});
      } else for (let i = 0; i < 4; i++) s.hold(i, { taunt: n === 163 + i * 4 });
    },
  },
];

type Phase = 'gift' | 'names' | 'film' | 'title' | 'ready';

export class Intro {
  private phase: Phase = 'gift';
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
  /** Ki táncol éppen, és mikortól; ki mutat a következőre. */
  private solo: { slot: number; at: number } | null = null;
  private pointer = -1;
  /** Bemutatkozásnál a kamera: arra közelít, aki táncol, aztán arra a kettőre, akik közt a mutatás megy. */
  private focus = { x: 0, z: 1 };
  private doneAt = Infinity;
  /** A film pályája: a nappali (végig ugyanaz). */
  private room: World;

  constructor(private cv: HTMLCanvasElement, private sources: InputSource[], private lobby: Lobby) {
    lobby.clear();   // mindenki itt, a nevén szólítva csatlakozik
    this.stage = new Stage(cv, FLAT, family());
    this.room = new World(living(), cv.width, cv.height);
    this.room.film = true;
    navFor(this.room);   // az útvonalak most készüljenek el, ne a film közben
    for (const s of sources) this.prev.set(s, s.read());
  }

  /** A zenéhez: a film alatt pörgős. */
  get mood() { return this.phase === 'gift' ? 'off' : this.phase === 'film' ? 'match' : 'lobby'; }

  /** A doboz mellett látszik a behangolás gombja és a telefonos QR-kód. */
  get wrapped() { return this.phase === 'gift'; }
  /** Laptopról (Enter, kattintás): bontás közben egy ütés, film közben ugrás a végére, a végén tovább. */
  poke() { if (this.phase === 'gift') this.hit(); else this.skip(); }
  private skip() { if (this.phase === 'ready') this.doneAt = Math.min(this.doneAt, this.n); else if (this.phase !== 'title') this.title(); }
  private has(slot: number) { return this.lobby.roster.some((e) => e.slot === slot); }

  /** Egy lépés; true: vége. */
  update(dt: number): boolean {
    this.n++; this.jolt += dt;
    for (const s of this.sources) {
      const c = s.read(), p = this.prev.get(s) ?? NO_CONTROLS;
      this.prev.set(s, c);
      if (this.phase === 'gift') {
        for (const k of ['jump', 'slide', 'fire', 'drop', 'taunt', 'start'] as const) if (c[k] && !p[k]) { this.hit(); s.rumble?.(0.4, 0.5, 90); break; }
      } else if (c.start && !p.start) this.skip();
      if (this.phase === 'ready' && okOf(c) && !okOf(p)) this.join(s);
    }
    const s = this.stage;
    if (this.lid) { const l = this.lid; l.vy += 20 * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.a += 7 * dt; }
    if (this.phase === 'gift') return false;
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
    this.swap(new Stage(this.cv, this.room, (f.cast ?? family)(), f.kind));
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

  /** Akitől épp az X-et kérjük (az első szabad név), vagy -1, ha már mindenki megvolt. */
  private get turn() { return [0, 1, 2, 3].findIndex((i) => !this.has(i)); }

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

  /** Akit szólítottunk, X-re csatlakozik: az lesz a neve, aki megnyomta (aki már megvan, vagy tánc közben nyomja, azt nem számítja). */
  private join(src: InputSource) {
    const i = this.turn;
    if (this.solo || i < 0 || this.lobby.roster.some((e) => e.src === src)) return;
    this.lobby.claim(src);
    this.solo = { slot: i, at: this.n }; this.pointer = -1;
    const p = this.stage.p[i];
    this.stage.g.effects.push(new Ring(p.x, p.y - 0.5, p.color), new Confetti(p.x, p.y - 1, 30, 9, 3));
  }

  draw(ctx: CanvasRenderingContext2D, time: number) {
    const W = ctx.canvas.width, H = ctx.canvas.height, u = H / 100, s = this.stage;
    if (this.phase !== 'film') drawSnow(ctx, W, H, time);
    const f = FILM[this.scene], near = this.phase === 'names' ? smooth((this.n - 70) / 60) : 1;
    const cam = this.phase === 'film' ? s.full : { x: 0, y: WIDE.y + (NEAR.y - WIDE.y) * near, z: 1 + (NEAR.z - 1) * near };
    if (this.phase === 'ready') { cam.x = this.focus.x; cam.z *= this.focus.z; cam.y = FLOOR - (FLOOR - cam.y) / this.focus.z; }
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
    if (this.phase === 'film') this.drawRoom(ctx);
    s.draw(ctx, cam);
    const tag = (i: number, a = 1, size = 4) => { const [X, Y] = s.at(ctx, s.x(i), s.p[i].y - 1.75 - faceUp(nameOf(i)) / 2, cam); glowText(ctx, nameOf(i), X, Y, size, COLORS[i], a); };
    if (this.phase === 'names') {
      for (let i = 0; i < 4; i++) tag(i, (this.n - 60 - i * 22) / 12, 4.6);
      glowText(ctx, 'Ezek ti vagytok!', W / 2, 13 * u, 9, '#ffffff', (this.n - 150) / 20);
    } else if (this.phase === 'film') {
      const show = (t: string, y: number, size: number, c: string) => glowText(ctx, t, W / 2, y * u, size, c, Math.min(1, this.n / 14, (f.frames - this.n) / 10));
      // A játékok közös felirata végig kint marad
      const text = f.text ?? (f.tag ? FILM.find((x) => x.tag)!.text : FILM[this.scene - 1]?.text);
      // A legfelső polcok fölött, hogy a pályát ne takarja
      if (text) glowText(ctx, text, W / 2, (f.tag ? 5.5 : 9) * u, f.tag ? 5 : 7, '#ffffff', f.text ? this.n / 14 : 1);
      if (f.tag) show(f.tag, 14.5, 6.5, '#ffd23b');
      // Csak a film eleje jön elő feketéből: utána a pálya végig, állandó fénnyel látszik
      if (!this.scene) { ctx.fillStyle = `rgba(0,0,0,${Math.max(0, 1 - this.n / 20)})`; ctx.fillRect(0, 0, W, H); }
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
      if (!solo && next > 0) glowText(ctx, 'Ha nincs több játékos: OPTIONS', W / 2, 96 * u, 2.6, '#aaaaaa');
      for (let i = 0; i < 4; i++) {
        const ok = this.has(i), asked = i === next;
        if (solo?.slot !== i) tag(i, ok || asked ? 1 : 0.4);   // a táncosé nagyban van fent
        if (solo) continue;
        const [X, Y] = s.at(ctx, s.x(i), s.p[i].y - 2.6 - (ok ? 0 : 0.15 * Math.sin(time * 6)), cam);
        if (ok || asked) glowText(ctx, ok ? '✓' : 'X', X, Y, ok ? 4 : 6, COLORS[i]);
      }
    }
  }

  /** A nappali bútorai a film alatt vastag, világító vonallal, hogy a falon is jól látsszanak. */
  private drawRoom(ctx: CanvasRenderingContext2D) {
    const w = this.room, u = w.ppu;
    ctx.save();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.085 * u; ctx.lineCap = 'round'; ctx.shadowColor = '#9fd3ff'; ctx.shadowBlur = 0.25 * u;
    ctx.beginPath();
    for (const g of w.segs) if (g.kind === 'solid') { ctx.moveTo(g.ax * u, g.ay * u); ctx.lineTo(g.bx * u, g.by * u); }
    ctx.stroke();
    ctx.restore();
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
