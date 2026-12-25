import { ballistic, Bot, clear } from './bot';
import { Crate, CrateBurst, Plane } from './crate';
import { Debris, LostHat } from './debris';
import { closestSegSeg, distPointSeg } from './geom';
import { crossT } from './pointphys';
import { type Controls, type InputSource, NO_CONTROLS } from './input';
import { CHAOS, COLORS, coopTime, type Entry, GAMES, type GameKind, goalOf, lavaText, type Settings, TEAM_NAMES } from './lobby';
import { Arc, Beacon, BOLT, type Bolt, boltEnd, Comet, COMET, drawBoltWarning, drawFireSky, drawHole, drawStormSky, Heli, LEGENDS, Lightning, Meteor } from './legend';
import { Flag, FLAG_RETURN, Hill, Lava, pickBases } from './modes';
import { ALARM, HOLD, Horde, OURS, ROBOT_COLOR, STEALS } from './horde';
import { Stars } from './stars';
import { Potato } from './potato';
import { Chairs } from './chairs';
import { CLOUD_NOTE, Clouds } from './clouds';
import { Freeze } from './freeze';
import { Gifts } from './gifts';
import { Hoops } from './hoops';
import { Soccer } from './soccer';
import { Paint } from './paint';
import { CLAPS, DUO_T, type HitHow, type Mods, NO_MODS, P, Player, shieldCY, shieldR, SHOW } from './player';
import { Beam, Blast, Boomerang, Dust, type Effect, Flash, FloatText, Grenade, Hook, HOOK, Impact, Peel, Ring, Shockwave, Shot, Sparks, Tossed } from './projectiles';
import { killPlay, modePlay, type Hit, type Play } from './plays';
import type { Frame, Recorder } from './recorder';
import { Casing, Clash, Confetti, CutRope, Mark, type MarkKind, Smoke } from './fx';
import { crown, drawPlayer, drawWorld, strokeStyle } from './render';
import { engine, muffle, sfx } from './sfx';
import { LEGEND_KINDS, type LegendKind, randomItem, randomWeapon, WEAPONS, type WeaponKind } from './weapons';
import { World } from './world';
import { contact, type Contact, touch } from './body';
import { faceUp } from './faces';
import { isXmas } from './xmas';

const PUSH = { REACH: 0.85, HEIGHT: 0.9, VX: 8, VY: 4.5, STUN: 0.22 };
/** Becsúszás: ilyen közel érve gáncsol el (vízszintesen, függőlegesen). */
const TRIP = { DX: 0.55, DY: 0.45 };
const BLAST_R = 2.6;
/** Kard: hatótáv, sebzés (két találat öl), lökés. Suhintás közben a lövedékeket visszaüti. */
const SWORD = { REACH: 1.35, DMG: 50, VX: 9, VY: 5 };
/** Kalapács: a fej találata (közvetlen), és a lökéshullám hossza a talajon előrefelé (aki benne áll, elesik). Levegőből
 *  lecsapva BIG_HIT-en belül telibe talál, BIG_WAVE-ig mindkét irányba AREA..AREA_MIN sebzés, falon és platformon át nem. */
const HAMMER = { DMG: 45, VX: 11, VY: 8, WAVE: 1.6, BIG_HIT: 0.8, BIG_WAVE: 2.2, AREA: 25, AREA_MIN: 10 };
const BOOM_DMG = 30;
/** Sörét: egy szem sebzése közelről (hat szem van; távolabb gyorsan gyengül); a pisztolygolyóé és a hógolyóé. */
const PELLET = 27, BULLET = 25, SNOW_DMG = 8;
/** A kiesettek felhőről dobott hógolyója: nem sebez, csak megtaszít. */
const SOFT = { VX: 5, VY: 2.5, STUN: 0.15 };
/** Eldobott fegyver (△): kis sebzés, nagy lökés. */
const TOSS = { V: 14, DMG: 10, VX: 8, VY: 4.5 };
/** Aki lökéstől elejtette a zászlót vagy a fegyvert, ennyi ideig nem veheti vissza. */
const REGRAB = 0.8;
/** Az elejtett fegyvert a többiek is csak ennyi után vehetik fel (amíg a levegőben pörög). */
const GRAB = 0.35;
/** Bokszkesztyű: rugós ütés, kb. kétszer akkorát lök, mint a sima lökés. */
/** Ennyi nyom (égés, hó, repedés) lehet egyszerre a pályán. */
const MARKS = 24;
const GLOVE = { REACH: 1.3, MEET: 2.1, DMG: 20, VX: 16, VY: 8, STUN: 0.4 };
/** Csáklya: a megrántott ellenfél ekkora sebességgel repül a dobó felé. */
const YANK = { UP: 3, DMG: 25 };
/** Saját lövedéke ennyi idő után (ha visszajön, visszapattan) a dobót is eltalálja. */
const SELF_GRACE = 0.3;
/** Lézer: azonnali sugár, a tömör vonalakon (és a buborékpajzson) legfeljebb BOUNCES-szor pattan; a lövőt csak SELF_MIN út után találhatja el. */
const LASER = { DMG: 50, KB: 7, RANGE: 45, BOUNCES: 3, SELF_MIN: 1.5 };
/** Repülő: az első ennyi idő után, utána a játékosszámtól függően: 2 játékosnál PLANE_BASE..1,5×PLANE_BASE másodpercenként,
 *  többnél sűrűbben (4: ~10–14 mp, 6: ~7–11 mp). Annyi ládát dob, ahány élő játékosnál nincs fegyver (legalább egyet);
 *  egyszerre legfeljebb játékosszám + 1 láda lehet kint. */
const PLANE_FIRST = 2, PLANE_BASE = 16;
/** Ennyi időn belüli találat számít kiütésnek, ha utána meghal (pl. lelökték). */
const CREDIT_TIME = 6;
/** Ha a találat után ennyi ideig stabilan állt a földön, a későbbi kiesése már nem a találóé. */
const RECOVER = 1;
/** A „Vége!” felirat és a győztes táncának ideje a legjobb jelenetek előtt; ha a győztes épp nem él, csak ennyi. */
const END_DELAY = 3, NO_CHEER = 1.4;
/** Ennél nagyobb sebességű ütéstől lerepül a mikulássapka (ugyanettől bukfencezik is). */
const HAT_V = 10;
/** Ilyen közel egymáshoz egyszerre táncolva közös tánc indul. */
const DUO_NEAR = 1.6;
/** Visszaszámlálás a meccs elején (3, 2, 1, Harc!). */
const COUNTDOWN = 3;
/** Könnyítés: ennyiszeres sebzést és lökést kap. */
/** Utolsó perc: a kép két széléről halálzóna szűkül FINALE_SHRINK alatt FINALE_HALF félszélességig, és sűrűbben jön láda. */
/** A sarokban lévő kijelző és a középen felvillanó feliratok mérete a karaktermagassághoz képest. */
const HUD_SCALE = 0.6, BANNER_SCALE = 0.75;
/** Újraéledés: ennyi másodperccel előre nézi a halálzónát és a lávát, ennyire legyen beljebb / följebb, és távol egy csapástól. */
const SAFE = { AHEAD: 7, EDGE: 1, LAVA: 1.2, POWER: 4.5 };
/** Ennyi idővel a vége előtt kezd el fokozódni a hangulat (zene). */
const TENSE = 100;
const FINALE = 60, FINALE_SHRINK = 45, FINALE_HALF = 3.5;
/** Ennyi időn belüli kiütések számítanak sorozatnak. */
const STREAK_TIME = 4;
/** Lassított felvétel a döntő kiütésnél: ennyiszeres sebesség, ennyi (valódi) másodpercig. */
const SLOW = { K: 0.25, T: 1.5 };
const STREAK_TEXT = ['', '+1', 'Dupla!', 'Tripla!', 'Megállíthatatlan!'];

/** Káosz-események (🎲): az első EVENT_FIRST másodperc után EVENT_EVERY másodpercenként egy; dur: meddig tart. */
const EVENT_FIRST = 30, EVENT_EVERY = 55;
type EventKind = 'quake' | 'rain' | 'moon' | 'ice';
const EVENTS: Record<EventKind, { name: string; dur: number }> = {
  quake: { name: '💥 Földrengés!', dur: 6 },
  rain: { name: '🎁 Fegyvereső!', dur: 2 },
  moon: { name: '🌙 Holdugrás!', dur: 20 },
  ice: { name: '🧊 Jégpálya!', dur: 20 },
};
/** Különleges szállítmány: az első, ha a meccs intenzitása eléri FIRST-öt, a második SECOND-nál, legalább GAP mp-cel később. */
const LEGEND = { FIRST: 0.55, SECOND: 0.8, GAP: 40, COUNT: 2 };
/** Armageddon: az egész pályán hullik a meteor, másodpercenként RATE; AIMED részük az ellenfelekre céloz (ahová futnak, ERR hibával),
 *  minden BIG-edik nagy. R, BIG_R: a robbanások sugara. A végén a jeladó helyére óriásmeteor csapódik (COMET). */
const METEOR = { RATE: 13, AIMED: 0.45, ERR: 1.3, R: 1.3, BIG: 8, BIG_R: 2.3 };
/** Villámvihar: EVERY másodpercenként egy villám, sorban minden ellenfelet követ (köztük néhány véletlen helyre); a végén egyszerre
 *  mindenkire lecsap. */
const STORM = { EVERY: 0.45, STRAY: 3 };
/** Fekete lyuk: a becsapódás fölött; V a legnagyobb sodrás, R-en túl nem húz; CORE-on belül TICK másodpercenként sebez. */
const HOLE = { V: 10, R: 8, CORE: 1.1, TICK: 0.3, DMG: 15, SIZE: 0.55, LIFT: 1.4 };
/** A különleges fegyvert eddig lehet a kézben tartani. */
const LEGEND_HOLD = 30;
/** Egy épp tartó csapás: hol, ki dobta, mikor kezdődött; acc/tick: meteor-adagoló, sebzés-időzítő. */
interface Power { kind: LegendKind; owner: Player; x: number; y: number; at: number; acc: number; tick: number; next: number }
/** Vezetett gyakorlás (mp): dicséret két feladat között, egy feladat legalább / legfeljebb ennyi ideig tart, HOLD: a repülő visszatartása. */
const GUIDE = { PRAISE: 1.5, MIN: 5, MAX: 45, HOLD: 1000 };
const MOON = { grav: 0.45, jump: 0.78 }, ICE_GRIP = 0.12, TINY = 0.6, BIG_HEAD = 0.26;

/** lesson, moved, hadWeapon: a gyakorló kör állása. */
export interface Slot { src: InputSource; p: Player; wasAlive: boolean; name: string; lesson?: number; moved?: number; hadWeapon?: boolean }

/** Célzássegítés hatótávja fegyverenként (ami nincs itt, azzal nem segít), és az ívben dobottak sebessége, gravitációja. */
const ASSIST: Partial<Record<WeaponKind, number>> = { pistol: 7, laser: 7, snowball: 6, boomerang: 5, shotgun: 4, hook: 8, grenade: 8, meteor: 9, storm: 9, hole: 9 };
/** Szórás (fél szög, radián): kézzel célozva, illetve ha a fegyver magától céloz; hozzáadódik futás vagy ugrás közben, és minden
 *  gyors egymásutánban leadott lövés után. A robotok a saját célzási hibájukkal lőnek. */
const SPREAD = { HAND: 0.085, AUTO: 0.2, MOVE: 0.05, HEAT: 0.06 };
const LOB: Partial<Record<WeaponKind, [number, number]>> = { grenade: [12, 30], meteor: [13, 25], storm: [13, 25], hole: [13, 25] };

/** Gyakorló kör feladatai sorban; need: csak ha a pályán van hozzá való (fal, átjárható platform, ugródeszka). */
export type LessonId = 'run' | 'jump' | 'double' | 'drop' | 'wall' | 'spring' | 'push' | 'slide' | 'crate' | 'shoot' | 'throw';
interface Lesson { id: LessonId; text: string; done: (s: Slot) => boolean; need?: (w: World) => boolean }
const LESSONS: Lesson[] = [
  { id: 'run', text: 'Fuss jobbra-balra: bal kar', done: (s) => (s.moved ?? 0) > 5 },
  { id: 'jump', text: 'Ugorj: X vagy L2 (tartsd nyomva: nagyobbat ugrik)', done: (s) => s.p.jumped === 1 },
  { id: 'double', text: 'Dupla ugrás: a levegőben nyomd meg újra az X-et', done: (s) => s.p.jumped === 4 },
  { id: 'drop', text: 'Ess át az átjárható platformon: bal kar lefelé', done: (s) => s.p.dropping, need: (w) => w.segs.some((g) => g.kind === 'oneway') },
  { id: 'wall', text: 'Falugrás: ugorj a falnak, és nyomd újra az X-et', done: (s) => s.p.jumped === 2, need: (w) => w.segs.some((g) => g.kind === 'solid' && !g.walkable) },
  { id: 'spring', text: 'Ugorj rá az ugródeszkára!', done: (s) => !!s.p.bounced, need: (w) => w.segs.some((g) => g.kind === 'spring') },
  { id: 'push', text: 'Lökj: ○ (fegyver nélkül)', done: (s) => s.p.pushing },
  { id: 'slide', text: 'Csússz be: □ vagy R1 (futás közben)', done: (s) => s.p.tackled },
  { id: 'crate', text: 'Vegyél fel egy ládát: állj oda, ahová leesik', done: (s) => !!s.p.weapon },
  { id: 'shoot', text: 'Lőj: R2 vagy ○ (magától céloz; a jobb karral te irányítod)', done: (s) => s.p.firing },
  { id: 'throw', text: 'Dobd el a fegyvert: △', done: (s) => !!s.hadWeapon && !s.p.weapon && s.p.alive },
];

/** score: életes játékban a megmaradt élet, pontosban a (csapat)pont. */
export interface Standing { name: string; color: string; kills: number; deaths: number; score: number; place: number }
/** Halál: ki, kitől, mivel; fell = kiesett a képből (nem az életereje fogyott el). */
export interface KillEvent { t: number; victim: Player; killer: Player | null; how: HitHow | null; fell: boolean; x: number; y: number; hit?: Hit }

export interface Result { title: string; color: string; rows: Standing[]; scoreLabel: string; winners: string[]; sub?: string; coop?: boolean }

/** Egy futó meccs: játékosok, interakciók, győzelem. */
export class Game {
  players: Slot[] = [];
  debris: Debris[] = [];
  shots: Shot[] = [];
  grenades: Grenade[] = [];
  booms: Boomerang[] = [];
  tossed: Tossed[] = [];
  peels: Peel[] = [];
  hooks: Hook[] = [];
  crates: Crate[] = [];
  planes: Plane[] = [];
  effects: Effect[] = [];
  kills: KillEvent[] = [];
  time = 0;
  timeLeft: number;
  /** A meccs véget ért; endDelay után jön az eredmény. */
  finished = false;
  private cheer: Set<Player> | null = null;
  private endDelay = END_DELAY;
  /** A vezető csapat (döntetlennél marad, akié eddig volt), és a tagjai koronái; repülés közben k < 1. */
  private lead: number | null = null;
  private crowns: { p: Player; x0: number; y0: number; x: number; y: number; k: number }[] = [];
  /** Az ütések számlálója játékosonként: ebből látszik, ki kapott most ütést (a sapkához). */
  private jolts = new Map<Player, number>();
  countdown = COUNTDOWN;
  /** Képrázás erőssége (0..1); a pálya vonalai nem rázkódnak, hogy a valódi bútorokon maradjanak. */
  private shake = 0;
  readonly engines = new Map<object, ReturnType<typeof engine>>();
  /** Különleges szállítmány: helikopter az arany ládával, az épp tartó csapás és részei. */
  heli: Heli | null = null;
  beacons: Beacon[] = [];
  powers: Power[] = [];
  meteors: Meteor[] = [];
  bolts: Bolt[] = [];
  comets: Comet[] = [];
  private flashAt = -9;
  private legendsLeft = LEGEND.COUNT;
  private nextLegend = 0;
  private legendBanner: { text: string; sub: string; at: number } | null = null;
  private nextPlane = PLANE_FIRST;
  /** A szűkülő pálya közepe: a kép közepéhez legközelebbi járható pont. */
  private finaleX: number;
  readonly kind: GameKind;
  /** Pontos játékoknál a cél; életeseknél Infinity. */
  readonly goal: number;
  /** Pontok csapatonként (egyéniben mindenki külön csapat). */
  scores = new Map<number, number>();
  hill: Hill | null = null;
  flags: Flag[] = [];
  lava: Lava | null = null;
  /** Hordák: hullámok, robotok, felélesztés. */
  horde: Horde | null = null;
  /** Csillagvadászat. */
  stars: Stars | null = null;
  /** Forró krumpli. */
  potato: Potato | null = null;
  /** Kosárlabda. */
  hoops: Hoops | null = null;
  soccer: Soccer | null = null;
  paint: Paint | null = null;
  chairs: Chairs | null = null;
  gifts: Gifts | null = null;
  freeze: Freeze | null = null;
  /** Életes játékban a kiesettek felhői. */
  clouds: Clouds | null = null;
  /** Káosz-módosítók: minden játékos ezt az egy objektumot használja (az események átmenetileg átírják). */
  readonly mods: Mods;
  private baseMods: Mods;
  /** A futó káosz-esemény (és mikor kezdődött), a következő ideje. */
  event: { kind: EventKind; at: number } | null = null;
  private nextEvent = COUNTDOWN + EVENT_FIRST;
  /** Lassított felvétel: hátralévő valódi idő, és hol történt a kiütés. */
  slow = 0;
  /** Az eddigi jelenetek (kiütések, gólok…) pontszámmal: ezekből válogat a visszajátszás. */
  plays: Play[] = [];
  /** A legutóbbi találatok körülményei (ki honnan, ugrásból-e), a jelenetek pontozásához. */
  private hits = new Map<Player, Hit>();
  /** Az utolsó pontszerzés helye és ideje (zászló, domb): ha ez dönti el a meccset, arról is van lassítás és visszajátszás. */
  lastScore: { t: number; x: number; y: number } | null = null;
  /** Megakadás erős találatnál: ennyi (valódi) ideig áll a játék, hogy érezni lehessen az ütést. */
  private hitStop = 0;
  private slowSpot = { x: 0, y: 0 };

  /** demo: bemutató (intró, dobogó): se visszaszámlálás, se kijelző, se repülő. */
  readonly world: World;
  constructor(world: World, readonly settings: Settings, roster: Entry[], private demo = false) {
    this.kind = settings.game;
    this.world = world = this.kind === 'hoops' || this.kind === 'soccer' ? world.clone() : world;
    this.timeLeft = this.kind === 'horde' || this.kind === 'practice' || this.kind === 'freeze' ? Infinity : this.coop || this.kind === 'paint' ? coopTime(settings) * 60 : settings.time ? settings.time * 60 : Infinity;
    this.lessons = LESSONS.filter((l) => !l.need || l.need(world));
    const ch = new Set(settings.chaos);
    this.baseMods = {
      ...NO_MODS,
      ...(ch.has('moon') ? MOON : {}),
      grip: ch.has('ice') ? ICE_GRIP : 1,
      scale: ch.has('tiny') ? TINY : 1,
      head: ch.has('bighead') ? BIG_HEAD : 0,
    };
    this.mods = { ...this.baseMods };
    this.goal = this.kind === 'paint' ? 100 : goalOf(settings);   // Festés: a pont a festett felület %-a
    if (settings.lava >= 0 && this.kind !== 'practice') this.lava = new Lava(world, settings.lava, this.usesLives);
    const dry = this.lava ? this.lava.end - 0.5 : Infinity;
    if (this.kind === 'koth') this.hill = new Hill(world, dry);
    for (const e of roster) {
      // Egyéniben mindenki külön csapat, így a friendly fire szabálya mindkét módra ugyanaz
      // Együttműködős játékban mindenki egy csapat (a robotok a másik)
      const p = new Player(e.color, this.usesLives ? settings.lives : Infinity, this.coop ? 0 : this.teamPlay ? e.team : 10 + e.slot);
      p.mods = this.mods;
      p.face = e.name;
      this.spawn(p);
      p.invuln = 0;   // kezdéskor a visszaszámlálás véd, nem kell villogni
      // A robot-játékos nem gyakorol (ne várjon rá a gyakorlás vége)
      this.players.push({ src: e.src, p, wasAlive: true, name: e.name, lesson: e.src.id.startsWith('bot') ? this.lessons.length : 0, moved: 0 });
      this.scores.set(p.team, 0);
    }
    if (this.kind === 'ctf') {
      const teams = [...this.scores.keys()].sort((a, b) => a - b), bases = pickBases(world, teams.length, dry);
      this.flags = teams.map((t, i) => new Flag(t, this.teamColor(t), bases[i]));
      for (const { p } of this.players) { this.spawn(p); p.invuln = 0; }
    }
    if (this.coop) this.horde = new Horde(this);
    else if (this.usesLives && settings.clouds !== false) this.clouds = new Clouds(this);
    if (this.kind === 'stars') this.stars = new Stars(this);
    if (this.kind === 'potato') this.potato = new Potato(this);
    if (this.kind === 'paint') this.paint = new Paint(this);
    if (this.kind === 'chairs') this.chairs = new Chairs(this);
    if (this.kind === 'freeze') this.freeze = new Freeze(this, this.goal);
    if (this.kind === 'gifts') {
      this.gifts = new Gifts(this);
      for (const { p } of this.players) { this.spawn(p); p.invuln = 0; }
    }
    if (this.kind === 'soccer' || this.kind === 'hoops') {
      // Mindenki a saját kapuja, kosara előtt kezd
      if (this.kind === 'soccer') this.soccer = new Soccer(this); else this.hoops = new Hoops(this);
      for (const { p } of this.players) { this.spawn(p); p.invuln = 0; }
    }
    if (demo) { this.countdown = 0; this.nextPlane = Infinity; } else sfx.count();
    let best = world.W / 2, bd = Infinity;
    for (const s of world.segs) {
      if (!s.walkable) continue;
      const x = Math.max(Math.min(s.ax, s.bx) + 0.5, Math.min(Math.max(s.ax, s.bx) - 0.5, world.W / 2));
      if (Math.abs(x - world.W / 2) < bd) { bd = Math.abs(x - world.W / 2); best = x; }
    }
    this.finaleX = best;
  }

  /** Életes játék (utolsó túlélő, hógolyó, lökdösődés); a többiben végtelen élet és pontverseny. */
  get usesLives() { return !GAMES[this.kind].goal && this.kind !== 'practice' && this.kind !== 'paint'; }
  /** Csapatjáték (a csak egyéni játékokban, pl. Forró krumpli, a csapat beállítás nem számít). */
  get teamPlay() { return (this.settings.mode === 'team' || !!GAMES[this.kind].teamOnly) && !this.coop && !GAMES[this.kind].ffaOnly; }
  /** Együtt a robotok ellen. */
  get coop() { return !!GAMES[this.kind].coop; }
  /** Az emberi játékosok (a robotok nélkül). */
  get humans() { return this.players.filter((s) => !s.p.robot); }
  /** A gyakorló kör feladatai ezen a pályán. */
  private lessons = LESSONS;
  /** Gyakorlás: hol tart a játékos, és hol tart a leglassabb (ezt mutatja a bemutató, teach.ts). */
  lessonOf(s: Slot): Lesson | null { return this.lessons[s.lesson!] ?? null; }
  get lessonNow(): Lesson | null { return this.kind === 'practice' && this.countdown <= 0 ? this.lessons[this.guide?.at ?? Math.min(...this.players.map((s) => s.lesson!))] ?? null : null; }
  private practiceDoneAt = Infinity;
  /** Vezetett gyakorlás (ajándékbontás után): mindenki együtt halad, a következő feladat akkor jön, ha már mindenkinek
   *  sikerült (vagy túl régóta várnak valakire). at: hányadiknál tartanak, since: mióta, okAt: mióta van kész mindenki. */
  guide: { at: number; since: number; okAt: number } | null = null;

  /** A csapat (egyéniben a játékos) színe. */
  teamColor(t: number) { return this.coop ? (t === 1 ? ROBOT_COLOR : OURS) : this.teamPlay ? COLORS[t] : this.players.find((s) => s.p.team === t)?.p.color ?? '#fff'; }

  addScore(team: number, n: number) { this.scores.set(team, (this.scores.get(team) ?? 0) + n); }

  /** Fociban és kosárban nincs kézi célzás: az R2 mellett a jobb karon pihenő ujj ne vigye el a labdát, és ne fordítsa meg a
   *  játékost, így az R2 ugyanaz, mint a ○. */
  private controls(src: InputSource): Controls {
    const c = src.read();
    return (this.soccer || this.hoops) && !(src instanceof Bot) ? { ...c, aimX: 0, aimY: 0 } : c;
  }

  /** Kezdés és újraéledés: lávában a láva fölé, hógolyócsatában hógolyóval. */
  spawn(p: Player) {
    p.spawn(this.world, this.alivePositions());
    // Területvédésben a játékosok a zóna közelében
    const base = this.flags.find((f) => f.team === p.team)?.home ?? this.soccer?.home(p.team) ?? this.hoops?.home(p.team) ?? this.gifts?.home(p.team) ?? (this.coop && this.hill && !p.robot ? { x: this.hill.x, y: this.hill.y } : undefined);
    if (base) {
      // Zászlórablásban a saját bázis közelében (néhány véletlen pont közül a legközelebbi)
      let best = { x: p.x, y: p.y };
      for (let i = 0; i < 12; i++) { const q = this.world.randomFloorPoint(); if (Math.hypot(q.x - base.x, q.y - base.y) < Math.hypot(best.x - base.x, best.y - base.y)) best = q; }
      p.x = best.x; p.y = best.y;
    }
    // Ne kerüljön olyan helyre, ahol rögtön meghalna: ha a kijelölt pont nem biztonságos, a legbiztonságosabb a sok közül
    let safe = this.safety(p);
    for (let i = 0; i < 40 && safe < 0; i++) {
      const q = this.world.randomFloorPoint(), v = this.safety({ x: q.x, y: q.y, team: p.team });
      if (v > safe) { safe = v; p.x = q.x; p.y = q.y; }
    }
    this.giveFixed(p);
  }

  /** Mennyire biztonságos itt újraéledni (0: rendben, minél kisebb, annál rosszabb): SAFE.AHEAD másodperc múlva se legyen a
   *  halálzónában vagy a lávában, és ne egy épp tartó csapás közepén. */
  private safety(p: { x: number; y: number; team: number }) {
    let v = 0;
    const z = this.zoneAt(this.timeLeft - SAFE.AHEAD);
    if (z) v -= 20 * Math.max(0, z[0] + SAFE.EDGE - p.x, p.x - z[1] + SAFE.EDGE);
    if (this.lava) v -= Math.max(0, p.y - this.lava.at(this.time - COUNTDOWN + SAFE.AHEAD) + SAFE.LAVA);
    for (const w of this.powers) if (w.owner.team !== p.team) v -= Math.max(0, SAFE.POWER - Math.hypot(w.x - p.x, w.y - p.y));
    return v;
  }

  /** Hógolyócsatában hógolyó, kardpárbajban kard jár mindenkinek; más fegyver nincs. */
  private get fixedWeapon(): WeaponKind | null { return this.kind === 'snow' ? 'snowball' : this.kind === 'duel' ? 'sword' : null; }
  /** Ad egy saját fegyvert: végtelen, el sem fogy, le sem jár. */
  private giveFixed(p: Player) {
    const w = this.fixedWeapon;
    if (w && p.alive && !p.weapon) { p.pickUp(w); p.ammo = p.weaponTime = Infinity; }
  }
  /** Nincs láda és fegyvereső (saját fegyveres játékok és lökdösődés). */
  private get noCrates() { return !!this.fixedWeapon || this.kind === 'brawl' || !!GAMES[this.kind].skill; }

  /** A halálzónák belső széle [bal, jobb] az utolsó percben (életes játékok), különben null. */
  get zone() { return this.zoneAt(this.timeLeft); }
  private zoneAt(timeLeft: number): [number, number] | null {
    if (timeLeft > FINALE || !['survive', 'snow', 'duel', 'brawl'].includes(this.kind)) return null;
    const k = Math.min(1, (FINALE - timeLeft) / FINALE_SHRINK), W = this.world.W;
    return [k * Math.max(0, this.finaleX - FINALE_HALF), W - k * Math.max(0, W - this.finaleX - FINALE_HALF)];
  }

  get readyForResults() { return this.finished && this.endDelay <= 0; }

  /** A meccs feszültsége 0..1 (a zenéhez): fogyó idő, emelkedő láva, kevés élet, közeli cél, szoros állás. */
  get intensity() {
    if (this.kind === 'practice' || this.countdown > 0 || this.finished) return 0;
    if (this.horde) {
      // Hullámról hullámra nő; védekezésnél az idő és a veszély; ha már csak egy játékos maradt, végjáték
      const h = this.horde, left = this.humans.filter((s) => s.p.alive || s.p.lives > 0).length;
      let k = h.pause > 0 ? 0.25 : 0.4 + 0.035 * h.wave;
      if (this.timeLeft !== Infinity) {
        const total = coopTime(this.settings) * 60;
        k = Math.max(0.4 + 0.4 * (1 - this.timeLeft / total), 0.9 * (h.portal ? h.steals / STEALS : h.held / HOLD), this.timeLeft < 10 ? 0.95 : 0);
      }
      return Math.min(1, Math.max(k, left <= 1 && this.humans.length > 1 ? 0.9 : 0));
    }
    if (this.freeze) return this.freeze.tension;
    let k = 0;
    const total = this.settings.time * 60;
    if (this.timeLeft !== Infinity && total > 0) {
      k = Math.max(k, 0.55 * (1 - this.timeLeft / total));
      // Az utolsó perc előtt már érezhetően sűrűsödik
      const near = Math.min(TENSE, total * 0.6);
      if (this.timeLeft < near && near > FINALE) k = Math.max(k, 0.55 + 0.25 * Math.min(1, (near - this.timeLeft) / (near - FINALE)));
      if (this.timeLeft <= FINALE) k = Math.max(k, 0.8 + 0.2 * (1 - this.timeLeft / FINALE));
    }
    if (this.lava) {
      const rising = -this.lava.startsIn(this.time - COUNTDOWN);
      if (rising > 0) k = Math.max(k, Math.min(0.85, 0.45 + rising / 150));
    }
    if (this.usesLives) {
      const groups = [...this.contenders().values()];
      const left = groups.map((ps) => ps.reduce((a, p) => a + Math.max(0, p.lives), 0)).filter((v) => v > 0);
      // Már csak ketten (két csapat) maradtak, és ha valamelyiknek egy élete van, az a végjáték
      if (left.length <= 2 && groups.length > 2) k = Math.max(k, 0.6);
      if (left.length <= 2 && Math.min(...left) <= 1) k = Math.max(k, 0.85);
    } else {
      const v = [...this.scores.values()].sort((a, b) => b - a), lead = v[0] / this.goal;
      k = Math.max(k, Math.min(1, lead) * 0.75);
      // Szoros a vége: a két legjobb is közel van a célhoz
      if (v.length > 1 && v[1] / this.goal > 0.7 && lead > 0.8) k = Math.max(k, 0.9);
    }
    return Math.min(1, k);
  }

  /** A hang helye a képen (-1 bal, 1 jobb). */
  private pan(x: number) { return ((x / this.world.W) * 2 - 1) * 0.8; }

  /** Erős közelharci találat: rövid megakadás és villanás a találat helyén. */
  private heavyHit(q: Player, color: string, stop = 0.06, at?: Contact) {
    this.hitStop = Math.max(this.hitStop, stop);
    this.effects.push(new Impact(at?.x ?? q.x, at?.y ?? q.y - 0.6, color));
  }

  /** Kinyújtott kézzel, pengével melyik testrészt éri el (vállmagasságból, az (ax, ay) irányba). */
  private reach(p: Player, q: Player, ax: number, ay: number, len: number): Contact {
    const k = p.mods.scale, x = p.x, y = p.y - 0.7 * k;
    return contact(q, x, y, x + ax * len * k, y + ay * len * k);
  }
  /** Repülő tárgy, sugár melyik testrészt találta el (a becsapódás körüli útja alapján). */
  private along(q: Player, o: { x: number; y: number; vx: number; vy: number }): Contact {
    const v = Math.hypot(o.vx, o.vy) || 1, dx = o.vx / v, dy = o.vy / v;
    return contact(q, o.x - dx * 0.5, o.y - dy * 0.5, o.x + dx * 0.3, o.y + dy * 0.3);
  }
  /** Lendület: nekifutásból nagyobbat üt, hátrálva (vagy menekülő után) kisebbet. */
  private drive(p: Player, q: Player) { return 1 + 0.3 * Math.max(-0.5, Math.min(1, ((p.vx - q.vx) * p.facing) / P.RUN)); }

  /** Nyom a közeli felületen (égés, hó, repedés, golyó); egyszerre legfeljebb MARKS. */
  private mark(kind: MarkKind, x: number, y: number, size: number, reach?: number) {
    const m = Mark.on(this.world, kind, x, y, size, reach);
    if (!m) return;
    const old = this.effects.filter((e) => e instanceof Mark);
    if (old.length >= MARKS) this.effects.splice(this.effects.indexOf(old[0]), 1);
    this.effects.push(m);
  }

  private clashes = new Map<Player, { q: Player; t: number }>();
  /** Az előbb már összecsaptak-e (a másik ugyanabban a pillanatban indított ütése ne számítson újra). */
  private clashed(p: Player, q: Player) { const c = this.clashes.get(p); return !!c && c.q === q && this.time - c.t < 0.1; }
  /** Összecsapás: a két támadás kioltja egymást, mindketten hátrarepülnek, sebzés nincs. */
  private clash(p: Player, q: Player, color: string, v: number) {
    const dir = Math.sign(q.x - p.x) || p.facing, x = (p.x + q.x) / 2, y = (p.y + q.y) / 2 - 0.75;
    p.knockback(-dir * v, -3, 0.2); q.knockback(dir * v, -3, 0.2);
    this.clashes.set(p, { q, t: this.time }); this.clashes.set(q, { q: p, t: this.time });
    p.blocks++; q.blocks++;
    this.effects.push(new Clash(x, y, color), new Sparks(x, y, '#fff6c0', 16, 9, 0.35));
    this.hitStop = Math.max(this.hitStop, 0.08);
    this.addShake(0.35);
    for (const o of [p, q]) this.slotOf(o).src.rumble?.(0.8, 0.8, 160);
  }

  addShake(v: number) { this.shake = Math.min(1, Math.max(this.shake, v)); }

  /** Meccs vége vagy kilépés: a folyamatos hangok leállítása. */
  dispose() { for (const e of this.engines.values()) e?.stop(); this.engines.clear(); }

  private alivePositions() { return this.players.filter((s) => s.p.alive).map((s) => s.p); }

  step(dt: number) {
    if (this.hitStop > 0) { this.hitStop -= dt; return; }
    // Lassított felvételben minden lassabban megy (a valódi idő fogy)
    if (this.slow > 0) { this.slow = Math.max(0, this.slow - dt); dt *= SLOW.K; }
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const counting = this.countdown > 0, before = Math.ceil(this.countdown);
    this.countdown = Math.max(-10, this.countdown - dt);
    if (counting) {
      if (Math.ceil(this.countdown) !== before) {
        if (this.countdown <= 0) { sfx.go(); for (const s of this.players) s.src.rumble?.(0.4, 0.4, 150); }
        else sfx.count();
      }
      for (const { p } of this.players) p.update(NO_CONTROLS, this.world, dt);
    } else if (this.finished) {
      this.endDelay -= dt;
      // A győztesek helyben ugrálnak örömükben (csak a földön állók: így nem eshetnek le)
      if (!this.cheer) {
        this.cheer = new Set(this.players.filter((s) => this.result().winners.includes(s.name)).map((s) => s.p));
        if (![...this.cheer].some((p) => p.alive)) this.endDelay = Math.min(this.endDelay, NO_CHEER);   // nincs, aki táncoljon
      }
      for (const p of this.cheer) {
        if (!p.alive || (!p.grounded && p.vy >= 0 && !p.cheering)) continue;
        // A győztesek látványos táncot járnak, konfettivel (véletlenül); ha ketten egymás mellett vannak, közös tánc lesz belőle
        if (!p.cheering) {
          p.danceKind = SHOW[Math.floor(Math.random() * SHOW.length)]; p.danceT = 0;
          this.effects.push(new Confetti(p.x, p.y - 1, 40, 10, 2.8));
        }
        p.cheering = true;
        if (!p.duo) p.vx = 0;
        p.dance = 99;
        p.update(NO_CONTROLS, this.world, dt);
      }
      this.updateDuos(dt);
    } else {
      const sec = Math.ceil(this.timeLeft);
      this.timeLeft -= dt;
      if (sec <= 10 && Math.ceil(this.timeLeft) < sec && this.timeLeft > 0) sfx.tick();
      const z = this.zone;
      if (sec > FINALE && z) { sfx.siren(); this.addShake(0.4); }
      if (this.lava) {
        const was = this.lava.startsIn(this.time - dt - COUNTDOWN);
        this.lava.update(this.time - COUNTDOWN);
        if (was > 0 && this.lava.startsIn(this.time - COUNTDOWN) <= 0) { sfx.siren(); this.addShake(0.4); }
      }
      for (const s of this.players) {
        const { src, p } = s, gripped = p.gripping;
        p.update(this.freeze?.holds(p) ? this.freeze.hop(p, src) : src instanceof Bot && this.chairs?.sits(p) ? NO_CONTROLS : this.controls(src), this.world, dt);
        p.assisted = false;
        if (p.alive && p.weapon && !(src instanceof Bot)) this.assist(p);
        if (p.gripping && p.sliding) this.gripFx(p, dt, !gripped);
        if (p.steady >= RECOVER) p.lastHitBy = null;   // magához tért: a későbbi kiesése már a sajátja
        if (z && p.alive && (p.x < z[0] || p.x > z[1])) p.die();
        if (this.lava?.kills(p)) { p.die(); sfx.sizzle(this.pan(p.x)); }
        this.giveFixed(p);   // eldobni sem lehet
        if (p.bounced) { p.bounced.hitAt = this.time; sfx.spring(this.pan(p.x)); }
        else if (p.jumped) {
          (p.jumped === 2 ? sfx.wallJump : p.jumped === 4 ? sfx.airJump : sfx.jump)(this.pan(p.x));
          this.effects.push(p.jumped === 2 ? new Dust(p.x - p.facing * P.R, p.y - 0.4, 6, 2.5, 0, 1) : new Dust(p.x, p.y, p.jumped === 4 ? 8 : 4, p.jumped === 4 ? 3.2 : 2));
          // Dupla ugrás: a lába alól kis lökéshullám a saját színében
          if (p.jumped === 4) this.effects.push(new Sparks(p.x, p.y, p.color, 9, 4.5, 0.22, 0, -p.vx * 0.05, 1));
        }
        if (p.landed > 6) this.effects.push(new Dust(p.x, p.y, Math.round(4 + p.landed / 3), Math.min(5, p.landed / 3.5)));
        if (p.landed > 9) sfx.land(this.pan(p.x));
        if (p.tackled) { sfx.slide(this.pan(p.x)); this.effects.push(new Dust(p.x, p.y, 6, 3)); }
        if (p.danced && !this.demo) { sfx.taunt(this.pan(p.x)); this.effects.push(new FloatText(['♪', '♫ ♪', '😝', '🐔', '♫', '🤖', '🌀'][p.danceKind], p.x, p.y - 1.5, p.color)); }
        if (p.lostWeapon) this.weaponGone(p);
        if (p.tossed && !this.fixedWeapon) this.toss(p, p.tossed);
        if (p.slammed) this.slam(s, p.slammed === 2);
        // A halál bárhonnan jöhet (kiesés, lövés), ezért itt vesszük észre
        if (s.wasAlive && !p.alive) this.onDeath(s, dt);
        if (p.wantsRespawn) {
          this.spawn(p);
          sfx.respawn(this.pan(p.x));
          this.effects.push(new Ring(p.x, p.y - 0.5, p.color));
        }
        s.wasAlive = p.alive;
        if (this.kind === 'practice') this.updateLesson(s, dt);
      }
      this.updateDuos(dt);
      this.updateModes(dt);
      this.horde?.update(dt);
      this.clouds?.update(dt);
      this.updateEvent();
      for (const s of this.players) {
        // Kosárlabdában a labdás a lökés gombbal dob
        if (s.p.pushing) { if (this.hoops?.holder === s.p) this.hoops.throw(s.p); else if (this.paint?.carrier === s.p) this.paint.throw(s.p); else if (this.gifts?.giftOf(s.p)) this.gifts.throw(s.p); else if (!this.soccer?.kick(s.p)) this.push(s); }
        if (s.p.tackle > 0) this.tackle(s);
        if (s.p.firing) {
          this.fire(s, dt);
          const p = s.p;
          if (p.weapon && --p.ammo <= 0) { p.loseWeapon(); this.weaponGone(p); }
        }
      }
      this.updateShots(dt);
      this.updateCrates(dt);
      this.updateLegend(dt);
      // A lövésektől, ütésektől most meghaltak (még a vége-ellenőrzés előtt, hogy a döntő kiütés is számítson)
      for (const s of this.players) if (s.wasAlive && !s.p.alive) { this.onDeath(s, dt); s.wasAlive = false; }
      for (const { p } of this.players) {
        if (p.jolts !== (this.jolts.get(p) ?? 0) && p.alive && (Math.hypot(p.vx, p.vy) > HAT_V || (p.hitH ?? 0) > 0.8)) this.throwHat(p, dt);
        this.jolts.set(p, p.jolts);
      }
      // A kiütött robotok eltűnnek (a darabjaik maradnak)
      if (this.horde) this.players = this.players.filter((s) => !s.p.robot || s.p.alive);
      this.checkEnd();
      if (this.finished) {
        sfx.fanfare(); this.dispose();
        // A meccset eldöntő kiütés vagy pontszerzés (zászló, domb; nem az idő lejárta): lassított felvétel, fény a helyszínre
        const last = this.kills.at(-1), sc = this.lastScore;
        const spot = last && this.time - last.t < 0.1 ? { x: last.victim.x, y: last.victim.y - 0.5 }
          : sc && this.time - sc.t < 0.1 && this.timeLeft > 0 ? sc : null;
        if (spot && this.kind !== 'practice') {
          this.slow = SLOW.T;
          // A döntő jelenet mindig bekerül a visszajátszásba
          const pl = this.plays.at(-1);
          if (pl && this.time - pl.end < 0.1) pl.final = true;
          else this.plays.push({ ...modePlay(this, 'point', spot.x, spot.y, null), final: true });
          this.slowSpot = { x: Math.max(0, Math.min(this.world.W, spot.x)), y: Math.max(0, Math.min(this.world.H, spot.y)) };
          muffle(SLOW.T);
        }
      }
    }
    this.updateCrowns(dt);
    for (const d of this.debris) d.update(this.world, dt);
    this.debris = this.debris.filter((d) => !d.dead);
    this.effects = this.effects.filter((e) => e.update(dt));
    // A felugró felirat a nagy fej fölé kerül, az egyszerre, egy helyen felugrók pedig egymás fölé
    const texts = this.effects.filter((e) => e instanceof FloatText);
    texts.forEach((t, i) => {
      if (!t.fresh) return;
      const s = this.players.find(({ p }) => Math.abs(t.x - p.x) < 0.35 && t.y < p.y - 1.1 && t.y > p.y - 1.9);
      if (s) t.y -= 1.6 * faceUp(s.p.face);
      for (const o of texts.slice(0, i).reverse()) t.above(o);
    });
  }

  /** Falba kapaszkodás: szikra a kéznél (annál több, minél gyorsabban csúszik), por a talpnál. */
  private gripFx(p: Player, dt: number, start: boolean) {
    const fast = Math.min(1, Math.max(0, (p.vy - P.WALL_SLIDE) / 8)), x = p.x - p.wallDir * P.R, k = p.mods.scale;
    if (start && fast > 0.4) sfx.slide(this.pan(p.x));
    if (Math.random() < dt * (12 + 60 * fast)) this.effects.push(new Sparks(x, p.y - 0.95 * k, '#ffd27a', 2 + Math.round(3 * fast), 1.8 + 2 * fast, 0.3, 14, p.wallDir * 0.6, -0.7));
    if (Math.random() < dt * (7 + 25 * fast)) this.effects.push(new Dust(x, p.y - 0.15 * k, 2, 0.8, 0, 1));
  }

  /** A mikulássapka lerepül (ha van rajta; a korona alatt nem látszik, onnan nem repül). */
  private throwHat(p: Player, dt: number) {
    if (!isXmas() || !p.hat || p.crown || p.icy || p.robot) return;
    this.effects.push(new LostHat(p, this.world, p.vx * 0.5 + (Math.random() - 0.5) * 3, Math.min(0, p.vy) * 0.5 - 7, dt));
  }

  /** Közös tánc: ha ketten egymás mellett, egy szinten, egyszerre táncolnak; ha az egyik abbahagyja, a másik is. */
  private updateDuos(dt: number) {
    const ps = this.players.map((s) => s.p);
    for (const p of ps) {
      const q = p.duo;
      if (!q) continue;
      if (!p.alive || !q.alive || p.dance <= 0 || q.dance <= 0) { p.duo = q.duo = null; if (!p.cheering) p.dance = q.dance = 0; continue; }
      p.facing = Math.sign(q.x - p.x) || (ps.indexOf(p) < ps.indexOf(q) ? 1 : -1);
      // Csattanás a két tenyér között (páronként egyszer)
      if (p.danceKind === 7 && p.facing > 0) {
        const u = p.danceT % (DUO_T / 2), i = CLAPS.findIndex((c) => u >= c && u - dt < c);
        if (i >= 0) {
          this.effects.push(new Sparks((p.x + q.x) / 2, (p.y + q.y) / 2 - [0.95, 0.52, 1.1][i] * p.mods.scale, '#fff3c0', i === 2 ? 14 : 8, 4, 0.3, 6));
          sfx.land(this.pan(p.x));
        }
      }
    }
    const free = ps.filter((p) => p.alive && p.grounded && p.dance > 0 && !p.duo);
    for (const p of free) {
      const q = free.find((o) => o !== p && !o.duo && !p.duo && Math.abs(o.x - p.x) < DUO_NEAR && Math.abs(o.y - p.y) < 0.4 && this.floorBetween(p, o));
      if (!q) continue;
      p.duo = q; q.duo = p;
      p.danceKind = q.danceKind = Math.random() < 0.5 ? 7 : 8;
      p.danceT = q.danceT = 0;
      if (!p.cheering) p.dance = q.dance = DUO_T;
      this.effects.push(new FloatText(p.danceKind === 7 ? '✋' : '♫ ♫', (p.x + q.x) / 2, Math.min(p.y, q.y) - 1.7, '#ffffff'));
    }
  }

  /** Végig járható-e a talaj kettejük között (és kicsit mellettük), hogy a tánchoz beállva ne essenek le. */
  private floorBetween(p: Player, q: Player) {
    const mid = (p.x + q.x) / 2, y = (p.y + q.y) / 2, half = Math.max(0.4, Math.abs(p.x - q.x) / 2);
    for (let i = -4; i <= 4; i++) {
      const x = mid + (half * i) / 4;
      if (!this.world.segs.some((g) => g.walkable && x >= Math.min(g.ax, g.bx) && x <= Math.max(g.ax, g.bx) && Math.abs(World.yAt(g, x) - y) < 0.35)) return false;
    }
    return true;
  }

  /** A vezető csapat, vagy null. Döntetlennél marad az eddigi, ha ő is az élen áll. */
  private leadTeam(): number | null {
    if (this.coop || this.kind === 'practice') return null;
    const teams = [...this.contenders()].map(([t, ps]) => ({ t, v: this.usesLives ? ps.reduce((a, p) => a + Math.max(0, p.lives), 0) : Math.floor(this.scores.get(t) ?? 0) }));
    const top = Math.max(...teams.map((o) => o.v)), best = teams.filter((o) => o.v === top);
    if (top <= 0 || teams.length < 2) return null;
    return best.length === 1 ? best[0].t : best.some((o) => o.t === this.lead) ? this.lead : null;
  }

  /** Ki áll nagyon nyerésre, és mennyire (k 0..1): messze elhúzott a másodiktól, és már jól halad a cél felé. */
  get runaway(): { team: number; k: number } | null {
    const team = this.leadTeam();
    if (team === null) return null;
    const v = [...this.contenders()].map(([t, ps]) => this.usesLives ? ps.reduce((a, p) => a + Math.max(0, p.lives), 0) / (this.settings.lives * ps.length) : (this.scores.get(t) ?? 0) / this.goal).sort((a, b) => b - a);
    const k = Math.max(0, Math.min(1, (v[0] - v[1] - 0.15) / 0.35));
    return k > 0 ? { team, k } : null;
  }

  /** Korona a vezetőn (csapatban mindenkin); ha más veszi át a vezetést, átrepül hozzá. */
  private updateCrowns(dt: number) {
    const lead = this.leadTeam();
    if (lead !== this.lead) {
      this.lead = lead;
      const old = this.crowns, to = this.players.map((s) => s.p).filter((p) => p.team === lead);
      for (const c of old) { c.p.crown = false; if (c.k >= 1) { c.x = c.p.x; c.y = c.p.y - (1.15 + faceUp(c.p.face)) * c.p.mods.scale; } }
      this.crowns = to.map((p, i) => {
        const o = old[i], x = o ? o.x : p.x, y = o ? o.y : p.y - 3;   // új korona fentről ereszkedik a fejére
        return { p, x0: x, y0: y, x, y, k: 0 };
      });
    }
    for (const c of this.crowns) {
      if (c.k >= 1) continue;
      c.k = Math.min(1, c.k + dt / 0.7);
      const e = c.k * c.k * (3 - 2 * c.k), ty = c.p.y - (1.15 + faceUp(c.p.face)) * c.p.mods.scale;
      c.x = c.x0 + (c.p.x - c.x0) * e;
      c.y = c.y0 + (ty - c.y0) * e - Math.sin(Math.PI * c.k) * Math.min(2, Math.abs(c.p.x - c.x0) * 0.3);
      if (c.k >= 1) { c.p.crown = true; if (c.p.alive) this.effects.push(new Sparks(c.p.x, ty, '#ffd23b', 8, 3, 0.35, 8)); }
    }
  }

  private onDeath(s: Slot, dt: number) {
    const p = s.p;
    const boom = this.potato?.exploding === p;
    if (boom) this.potato!.exploding = null;
    this.paint?.lost(p);
    this.throwHat(p, dt);
    this.debris.push(new Debris(p, p.color, dt));
    s.src.rumble?.(1, 1, 350);
    s.src.sound?.('out');
    sfx.death(this.pan(p.x));
    this.addShake(0.35);
    p.deaths++;
    // Csapattárs vagy saját maga kiütéséért nem jár pont
    const k = p.lastHitBy && this.isEnemy(p.lastHitBy, p) && this.time - p.lastHitAt < CREDIT_TIME ? p.lastHitBy : null;
    if (k) k.kills++;
    if (k && this.kind === 'kills') { this.addScore(k.team, 1); this.slotOf(k).src.sound?.('point'); }
    for (const f of this.flags) {
      if (f.carrier !== p) continue;
      // Képből kiesve hazakerül, különben ott marad, ahol a vivője meghalt
      if (p.x < 0 || p.x > this.world.W || p.y - 0.5 > this.world.H) f.reset();
      else f.drop(p.x, p.y - 0.3);
    }
    const fell = p.hp > 0;
    const h = this.hits.get(p), ev: KillEvent = { t: this.time, victim: p, killer: k, how: k ? p.lastHitHow : null, fell, x: p.x, y: p.y, hit: h && (h.by === k || (!k && this.time - h.t < CREDIT_TIME && !fell)) ? h : undefined };
    this.hits.delete(p);
    this.kills.push(ev);
    // Ahol a kiütés nem számít (csillag, kosár, foci, festés, domb, zászló), ott nincs „+1”
    if (k && (this.kind === 'kills' || this.coop || (this.usesLives && !boom))) {
      const n = this.kills.filter((e) => e.killer === k && this.time - e.t < STREAK_TIME).length;
      this.effects.push(new FloatText(STREAK_TEXT[Math.min(n, STREAK_TEXT.length - 1)], k.x, k.y - 1.6 - 0.5 * (n - 1), k.color));
      if (n >= 2) sfx.streak(n, this.pan(k.x));
    }
    if (this.kind !== 'practice') {
      const play = boom ? this.potato!.play(p) : killPlay(this, ev);
      // Labdás, csillagos, festős játékban a gól az igazi jelenet: kiütés csak akkor kerül be, ha nagyon látványos
      if (GAMES[this.kind].skill && !this.usesLives) play.score *= play.funny ? 0.9 : 0.55;
      this.plays.push(play);
    }
    if (fell) {
      // Kiesés: fényes robbanás ott, ahol elhagyta a képet (vagy belépett a halálzónába)
      const ex = Math.max(0.2, Math.min(this.world.W - 0.2, p.x)), ey = Math.max(0.2, Math.min(this.world.H - 0.2, p.y - 0.5));
      this.effects.push(new Sparks(ex, ey, p.color, 30, 14, 0.7, 8), new Ring(ex, ey, p.color));
      this.addShake(0.6);
    }
    if (p.lives <= 0 && !p.robot) {
      p.outAt = this.time;
      if (this.contenders().size >= 2) sfx.out(this.pan(p.x));
      this.horde?.down(s);
    }
  }

  /** Találat rögzítése a kiütés jóváírásához. */
  private credit(target: Player, by: Player, how: HitHow, via?: object) {
    // Saját vagy csapattárs találata nem veszi el a friss ellenfél-találat jóváírását
    const prev = target.lastHitBy;
    if (!this.isEnemy(by, target) && prev && this.isEnemy(prev, target) && this.time - target.lastHitAt < CREDIT_TIME) return;
    target.lastHitBy = by; target.lastHitAt = this.time; target.lastHitHow = how; target.steady = 0;
    this.hits.set(target, { via, t: this.time, by, how, x: target.x, y: target.y, bx: by.x, by_: by.y, air: !by.grounded || by.slammed === 2, big: by.slammed === 2, dance: target.dance > 0 || !!target.duo, crown: target.crown });
  }

  /** Versenyzők: egyéniben a játékosok, csapatban a csapatok. */
  private contenders(): Map<number, Player[]> {
    const m = new Map<number, Player[]>();
    for (const { p } of this.players) m.set(p.team, [...(m.get(p.team) ?? []), p]);
    return m;
  }

  /** Király-zóna pontjai, zászlók felvétele, visszavitele és pontszerzés. */
  private updateModes(dt: number) {
    this.stars?.update();
    this.potato?.update(dt);
    this.hoops?.update(dt);
    this.soccer?.update(dt);
    this.paint?.update(dt);
    this.chairs?.update(dt);
    this.gifts?.update(dt);
    this.freeze?.update(dt);
    if (this.hill) {
      // Ha a láva elérte a zónát, odébb ugrik
      if (this.lava && this.hill.y > this.lava.y - 0.3) this.hill.move();
      const x = this.hill.x, held = this.hill.holder;
      this.hill.update(dt, this.players.map((s) => s.p));
      if (this.hill.x !== x) sfx.hillMove(this.pan(this.hill.x));
      else if (this.hill.holder !== null && this.hill.holder !== held) sfx.capture(this.pan(x));
      if (this.hill.holder !== null) {
        this.addScore(this.hill.holder, dt);
        this.lastScore = { t: this.time, x: this.hill.x, y: this.hill.y - 0.5 };
      }
    }
    for (const f of this.flags) {
      f.update(this.world, dt);
      if (this.lava && !f.carrier && !f.atHome && f.y > this.lava.y) f.reset();
      for (const { p, src } of this.players) {
        if (f.carrier || !f.touches(p) || (p === f.droppedBy && f.dropped > 0 && f.dropped < REGRAB)) continue;
        if (p.team !== f.team) {
          if (this.flags.some((o) => o.carrier === p)) continue;
          f.carrier = p;
          f.dropped = 0;
          sfx.pickup(this.pan(p.x));
          src.rumble?.(0.4, 0.6, 150);
          src.sound?.('pickup');
          this.effects.push(new FloatText('Zászló!', p.x, p.y - 1.6, f.color));
        } else if (!f.atHome) {
          f.reset();
          sfx.respawn(this.pan(p.x));
          this.effects.push(new FloatText('Visszahozva!', p.x, p.y - 1.6, f.color));
        }
      }
      const c = f.carrier, own = c && this.flags.find((o) => o.team === c.team);
      if (c && own?.atHome && own.touches(c)) {
        this.addScore(c.team, 1);
        this.plays.push(modePlay(this, 'flag', c.x, c.y - 0.5, c));
        this.lastScore = { t: this.time, x: c.x, y: c.y - 0.5 };
        f.reset();
        sfx.score(this.pan(c.x));
        this.addShake(0.5);
        this.effects.push(new FloatText('Pont!', c.x, c.y - 1.8, c.color), new Ring(c.x, c.y - 0.5, c.color));
        for (const s of this.players) if (s.p.team === c.team) { s.src.rumble?.(0.6, 0.6, 250); s.src.sound?.('point'); }
      }
    }
  }

  /** Gyakorlás: ha a játékos megcsinálta az aktuális feladatot, jön a következő. */
  private updateLesson(s: Slot, dt: number) {
    const { p } = s;
    if (!p.alive || s.lesson! >= this.lessons.length || (this.guide && s.lesson! > this.guide.at)) return;
    s.moved! += Math.abs(p.vx) * dt;
    if (p.weapon) s.hadWeapon = true;
    if (!this.lessons[s.lesson!].done(s)) return;
    s.lesson!++;
    s.hadWeapon = !!p.weapon;
    const last = s.lesson! >= this.lessons.length;
    this.effects.push(new FloatText(last ? 'Kész! ✓' : '✓', p.x, p.y - 1.5, p.color));
    if (last) sfx.score(this.pan(p.x)); else sfx.done(this.pan(p.x));
    s.src.rumble?.(0.2, 0.4, 90);
  }

  /** Vezetett gyakorlás: ha mindenki kész, rövid dicséret után jön a következő feladat. */
  private updateGuide(g: { at: number; since: number; okAt: number }) {
    if (g.at >= this.lessons.length) return;
    // Láda csak akkor jön, amikor már kell (addig ne kerüljön fegyver senkihez), de akkor rögtön
    if (this.lessons[g.at].id === 'crate') { if (this.nextPlane > GUIDE.HOLD) this.nextPlane = 0; } else if (this.lessons.findIndex((l) => l.id === 'crate') > g.at) this.nextPlane = 2 * GUIDE.HOLD;
    if (this.time - g.since > GUIDE.MAX) for (const s of this.players) s.lesson = Math.max(s.lesson!, g.at + 1);
    if (g.okAt === Infinity && this.players.every((s) => s.lesson! > g.at)) g.okAt = this.time;
    if (this.time > g.okAt + GUIDE.PRAISE && this.time > g.since + GUIDE.MIN) Object.assign(g, { at: g.at + 1, since: this.time, okAt: Infinity });
  }

  /** Pontos játékban: elérte-e valaki a célt. */
  private get goalMet() { return !this.freeze && [...this.scores.values()].some((v) => v >= this.goal); }

  private checkEnd() {
    if (this.horde) {
      if (this.horde.over) { this.finished = true; this.horde.saveBest(); }
      return;
    }
    if (this.kind === 'practice') {
      // Ha mindenki kész, kis szünet után vége
      if (this.guide && this.countdown <= 0) this.updateGuide(this.guide);
      if (this.players.every((s) => s.lesson! >= this.lessons.length)) this.practiceDoneAt = Math.min(this.practiceDoneAt, this.time);
      if (this.time - this.practiceDoneAt > 2.5) this.finished = true;
      return;
    }
    if (!this.usesLives) {
      // Székfoglalóban a megkezdett kört még végigjátsszák
      if (this.freeze ? this.freeze.over : this.goalMet || (this.timeLeft <= 0 && (!this.chairs || this.chairs.phase === 'done'))) this.finished = true;
      this.timeLeft = Math.max(0, this.timeLeft);
      return;
    }
    const groups = [...this.contenders().values()];
    const inGame = groups.filter((g) => g.some((p) => p.lives > 0)).length;
    // Gyakorlásnál (egy versenyző) akkor vége, ha ő is kiesett
    if (inGame <= (groups.length >= 2 ? 1 : 0) || this.timeLeft <= 0) {
      this.finished = true;
      this.timeLeft = Math.max(0, this.timeLeft);
    }
  }

  /** Helyezések: több élet (pontos játékban több pont), később esett ki, több kiütés. Csapatban összesítve. */
  result(): Result {
    if (this.horde) {
      const h = this.horde;
      const rows = this.humans.map(({ p, name }) => ({ name, color: p.color, kills: p.kills, deaths: p.deaths, score: h.revives.get(p) ?? 0, place: 1 }))
        .sort((a, b) => b.kills - a.kills);
      return { ...h.result(), rows, scoreLabel: 'Felélesztés', winners: h.won ? this.humans.map((s) => s.name) : [], coop: true };
    }
    const pts = (team: number) => Math.floor(this.scores.get(team) ?? 0);
    const key = (ps: Player[]) => [
      this.usesLives ? ps.reduce((a, p) => a + Math.max(0, p.lives), 0) : pts(ps[0].team),
      Math.max(...ps.map((p) => p.outAt)),
      ps.reduce((a, p) => a + p.kills, 0),
    ];
    const cmp = (a: number[], b: number[]) => b[0] - a[0] || (b[1] === a[1] ? 0 : b[1] > a[1] ? 1 : -1) || b[2] - a[2];
    const groups = [...this.contenders().entries()].map(([team, ps]) => ({ team, ps, key: key(ps) }));
    groups.sort((a, b) => cmp(a.key, b.key));
    const placeOf = new Map<number, number>();
    groups.forEach((g, i) => placeOf.set(g.team, i > 0 && cmp(groups[i - 1].key, g.key) === 0 ? placeOf.get(groups[i - 1].team)! : i + 1));

    const rows = this.players
      .map(({ p, name }) => ({ name, color: p.color, kills: p.kills, deaths: p.deaths, score: this.usesLives ? Math.max(0, p.lives) : pts(p.team), place: placeOf.get(p.team)! }))
      .sort((a, b) => a.place - b.place || b.kills - a.kills);

    let title: string, color = '#ffffff';
    const decided = groups.length >= 2 && cmp(groups[0].key, groups[1].key) !== 0;
    const winners = decided ? this.players.filter((s) => s.p.team === groups[0].team).map((s) => s.name) : [];
    if (this.kind === 'practice') { title = 'Ügyesek vagytok! Jöhet a játék'; winners.length = 0; }
    else if (groups.length < 2) title = 'Gyakorlás vége';
    else if (!decided) title = 'Döntetlen!';
    else if (this.teamPlay) { title = `A ${TEAM_NAMES[groups[0].team]} csapat nyert!`; color = COLORS[groups[0].team]; }
    else { const w = this.players.find((s) => s.p === groups[0].ps[0])!; title = `${w.name} nyert!`; color = w.p.color; }
    if (this.kind === 'practice') {
      for (const r of rows) r.score = this.players.find((s) => s.name === r.name)?.lesson ?? 0;
      return { title, color, rows, scoreLabel: 'Feladat', winners };
    }
    return { title, color, rows, scoreLabel: this.usesLives ? 'Élet' : this.paint ? 'Festék %' : this.soccer ? 'Gól' : 'Pont', winners };
  }

  /** Baráti tűz (lövés, ütés, becsúszás is); az ügyességi játékokban alapból nincs. */
  private get ff() { return !!(GAMES[this.kind].skill ? this.settings.ffSkill : this.settings.ff); }
  /** Sebezheti-e a támadó a célt. Baráti tűzzel a csapattársat és saját magát is. */
  canHit(attacker: Player, target: Player) { return this.ff && !this.coop ? true : attacker !== target && attacker.team !== target.team; }
  /** Közelharc (lökés, kard, becsúszás…): saját magát sosem. */
  private canStrike(attacker: Player, target: Player) { return attacker !== target && this.canHit(attacker, target); }
  /** Ellenfél-e (a pontokhoz és a botoknak): más csapat. */
  isEnemy(a: Player, b: Player) { return a.team !== b.team; }

  slotOf(p: Player) { return this.players.find((s) => s.p === p)!; }

  /** Kiket találhat el egy lövedék; a dobóját csak ha selfOk (már eltávolodott tőle). */
  private targetsFor(owner: Player, selfOk = false) {
    return this.players.map((s) => s.p).filter((q) => q.alive && q.invuln <= 0 && (q !== owner || selfOk) && this.canHit(owner, q));
  }

  /** Célzássegítés az embereknek (egy kézzel ugrani és célozni nehéz): ha a jobb kar nincs kitérítve, a fegyver magától a
   *  legközelebbi látható ellenfélre céloz arra, amerre a játékos néz; kitérített karnál csak az utolsó pár fokot igazítja. */
  private assist(p: Player) {
    const range = ASSIST[p.weapon!];
    if (!range) return;
    const sx = p.x, sy = p.y - 0.7 * p.mods.scale, tol = p.aiming ? 0.09 : 0.7, a0 = Math.atan2(p.aimY, p.aimX);
    let best: Player | null = null, bs = Infinity;
    for (const { p: q } of this.players) {
      if (!q.alive || q.invuln > 0 || !this.isEnemy(p, q)) continue;
      const dx = q.x - sx, dy = q.y - q.height * 0.55 - sy, d = Math.hypot(dx, dy), off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a0), Math.cos(Math.atan2(dy, dx) - a0)));
      if (d > range || off > tol || d + off * 4 >= bs || !clear(this.world, sx, sy, sx + dx, sy + dy)) continue;
      bs = d + off * 4; best = q;
    }
    if (!best) return;
    let dx = best.x - sx, dy = best.y - best.height * 0.55 - sy;
    // Kézzel célozva az marad a cél, ahova mutat (fej, láb), ha úgy is eltalálná; csak a mellé célzottat igazítja a törzsre
    const y = sy + (dx * p.aimY) / p.aimX;
    if (p.aiming && p.aimX * dx > 0 && y > best.y - best.height - faceUp(best.face) && y < best.y) dy = y - sy;
    if (p.weapon === 'snowball') dy -= 0.024 * dx * dx;
    // Ívben dobott fegyverrel csak akkor segít, ha nem céloz kézzel (a kar az ívet adja meg)
    const lob = LOB[p.weapon!];
    if (lob) { if (p.aiming) return; [dx, dy] = ballistic(dx, dy, ...lob); }
    const m = Math.hypot(dx, dy) || 1;
    p.aimX = dx / m; p.aimY = dy / m; p.assisted = true;
  }

  private fire(a: Slot, dt: number) {
    const p = a.p, sx = p.x, sy = p.y - 0.7 * p.mods.scale;
    let ax = p.aimX, ay = p.aimY;
    if (!(a.src instanceof Bot) && (p.weapon === 'pistol' || p.weapon === 'laser' || p.weapon === 'snowball' || p.weapon === 'shotgun' || p.weapon === 'boomerang')) {
      const off = (p.aiming ? SPREAD.HAND : SPREAD.AUTO) + (Math.abs(p.vx) > 2 || !p.grounded ? SPREAD.MOVE : 0) + SPREAD.HEAT * p.heat;
      const t = Math.atan2(ay, ax) + (Math.random() - Math.random()) * off;
      ax = Math.cos(t); ay = Math.sin(t);
      p.heat = Math.min(2, p.heat + 1);
    }
    switch (p.weapon) {
      case 'pistol':
        this.shots.push(new Shot('bullet', p, sx, sy, ax * 32, ay * 32));
        a.src.rumble?.(0, 0.25, 50);
        sfx.pistol(this.pan(p.x));
        this.muzzle(p);
        break;
      case 'shotgun': {
        const base = Math.atan2(ay, ax);
        for (let i = 0; i < 6; i++) {
          const ang = base + (Math.random() - 0.5) * 0.35, v = 26 + Math.random() * 4;
          this.shots.push(new Shot('pellet', p, sx, sy, Math.cos(ang) * v, Math.sin(ang) * v));
        }
        p.knockback(p.vx - ax * 6, p.vy - ay * 5, 0.12);   // visszarúgás
        a.src.rumble?.(0.8, 0.6, 120);
        sfx.shotgun(this.pan(p.x));
        if (p.ammo > 1) sfx.pump(this.pan(p.x));
        this.muzzle(p);
        this.addShake(0.3);
        break;
      }
      case 'snowball':
        this.shots.push(new Shot('snowball', p, sx, sy, ax * 17 + p.vx * 0.3, ay * 17 - 2));
        sfx.throw(this.pan(p.x));
        break;
      case 'grenade': {
        // Célzás nélkül előre-felfelé dob
        let gx = ax, gy = p.aiming || p.assisted ? ay : -0.6;
        const m = Math.hypot(gx, gy); gx /= m; gy /= m;
        this.grenades.push(new Grenade(p, sx, sy, gx * 12 + p.vx * 0.4, gy * 12 + p.vy * 0.2, dt));
        this.effects.push(new Casing(this.world, sx, sy, -p.facing * 2, -5, 0.09, '#d0d4dc'));   // a biztosító elpattan
        sfx.throw(this.pan(p.x));
        break;
      }
      case 'meteor': case 'storm': case 'hole': {
        // Jeladó: oda dobja, ahová céloz; ahol földet ér, ott indul a csapás
        let gx = ax, gy = p.aiming || p.assisted ? ay : -0.6;
        const m = Math.hypot(gx, gy); gx /= m; gy /= m;
        this.beacons.push(new Beacon(p, p.weapon, sx, sy, gx * 13 + p.vx * 0.4, gy * 13 + p.vy * 0.2));
        sfx.throw(this.pan(p.x));
        break;
      }
      case 'boomerang':
        this.booms.push(new Boomerang(p, sx + ax * 0.3, sy + ay * 0.3, ax * 15 + p.vx * 0.3, ay * 15));
        p.away = true;
        sfx.throw(this.pan(p.x));
        a.src.rumble?.(0, 0.2, 60);
        break;
      case 'hammer':
        sfx.whoosh(this.pan(p.x), 0.25);
        break;
      case 'banana': {
        // Maga mögé ejti (a futás irányával szemben)
        const back = -(Math.abs(p.vx) > 1 ? Math.sign(p.vx) : p.facing);
        this.peels.push(new Peel(p, p.x + back * 0.35, p.y - 0.35, back * 2.5 + p.vx * 0.2, -2, dt));
        sfx.throw(this.pan(p.x));
        break;
      }
      case 'hook':
      case 'grapple': {
        // Csáklya: egyenesen előre, mint a lövés; mászóhorog: célzás nélkül előre-felfelé (így mászni lehet vele)
        const climb = p.weapon === 'grapple';
        let hx = p.aiming ? ax : p.facing, hy = p.aiming ? ay : climb ? -1 : 0;
        const m = Math.hypot(hx, hy); hx /= m; hy /= m;
        this.hooks.push(new Hook(p, sx + hx * 0.3, sy + hy * 0.3, hx * HOOK.V, hy * HOOK.V, climb));
        p.away = true;
        sfx.throw(this.pan(p.x));
        break;
      }
      case 'glove':
        this.punch(a);
        break;
      case 'laser':
        this.laser(p, sx, sy, ax, ay);
        a.src.rumble?.(0.2, 0.5, 80);
        break;
      case 'sword':
        sfx.sword(this.pan(p.x));
        for (const b of this.players) {
          const q = b.p;
          if (!q.alive || !this.canStrike(p, q)) continue;
          const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
          if (d > SWORD.REACH || (d > 0.5 && (dx * ax + dy * ay) / d < 0.25)) continue;
          // Két egymás felé suhintó kard összecsendül
          if (this.clashed(p, q)) continue;
          if (q.weapon === 'sword' && q.swing > 0 && q.facing !== p.facing) { this.clash(p, q, '#cfe8ff', 6); sfx.clash(this.pan(p.x)); continue; }
          // Lecsapni készülő kalapácsba vág: kivédi a csapást (a nagy, levegőből jövőt nem)
          if (q.windup > 0 && q.facing !== p.facing) { q.windup = 0; this.clash(p, q, '#e4e8f4', 7); sfx.clash(this.pan(p.x)); continue; }
          if (q.invuln > 0) continue;
          p.swing = P.CONTACT;
          this.credit(q, p, 'sword');
          const at = this.reach(p, q, ax, ay, SWORD.REACH);
          if (q.hurt(SWORD.DMG, p.facing * SWORD.VX * this.drive(p, q), -SWORD.VY, 0.3, at)) this.heavyHit(q, '#cfe8ff', at.zone === 2 ? 0.08 : 0.05, at);
          sfx.swordHit(this.pan(q.x));
          this.effects.push(new Sparks(at.x, at.y, '#cfe8ff', 10, 6));
          b.src.rumble?.(1, 1, 300);
        }
        a.src.rumble?.(0.3, 0.3, 80);
        break;
    }
    // Hüvely: a lőfegyverből hátra-felfelé repül ki
    // Kirepülő hüvely
    if (p.weapon === 'pistol' || p.weapon === 'shotgun') {
      const big = p.weapon === 'shotgun';
      this.effects.push(new Casing(this.world, p.x + p.facing * 0.3, p.y - 0.8, -p.facing * (2 + Math.random() * 2), -5 - Math.random() * 2, big ? 0.12 : 0.08, big ? '#ff5a4a' : '#ffcf5a'));
    }
  }

  /** Kalapács lecsapása: közvetlen találat előtte, és lökéshullám a talajon, amitől a közelben állók elesnek. */
  private slam(a: Slot, big: boolean) {
    const p = a.p, f = p.facing, hx = big ? p.x : p.x + f * 0.75, r = big ? HAMMER.BIG_WAVE : HAMMER.WAVE;
    const wave = p.grounded;
    sfx.slam(this.pan(p.x), big);
    this.addShake(big ? 0.75 : 0.5);
    a.src.rumble?.(0.6, 0.8, 200);
    this.effects.push(new Dust(hx, p.y, big ? 16 : 10, big ? 6 : 4.5), new Sparks(hx, p.y - 0.05, '#e8e0c8', 8, 5, 0.3, 25, 0, -0.6));
    if (wave) { this.effects.push(new Shockwave(hx, p.y, r)); this.mark('crack', hx, p.y, big ? 1.5 : 0.8); }
    for (const b of this.players) {
      const q = b.p;
      if (!q.alive || q.invuln > 0 || !this.canStrike(p, q)) continue;
      const dx = q.x - hx, top = q.y - q.height;
      if (big) {
        // Levegőből lecsapva: alatta telibe talál, kijjebb a talaj menti lökéshullám egyre gyengébb; mindenkit kifelé repít
        const d = Math.abs(dx), hit = d < HAMMER.BIG_HIT && top < p.y + 0.1 && q.y > p.y - 1.4;
        if (!hit && (d > HAMMER.BIG_WAVE || Math.abs(q.y - p.y) > 0.9 || !clear(this.world, p.x, p.y - 0.4, q.x, q.y - 0.4))) continue;
        const k = hit ? 0 : (d - HAMMER.BIG_HIT / 2) / (HAMMER.BIG_WAVE - HAMMER.BIG_HIT / 2), dir = Math.sign(dx) || f;
        this.credit(q, p, 'hammer');
        if (q.hurt(hit ? HAMMER.DMG + 5 : Math.round(HAMMER.AREA - (HAMMER.AREA - HAMMER.AREA_MIN) * k), dir * HAMMER.VX * (1 - 0.4 * k), -HAMMER.VY * (1 - 0.3 * k), 0.4, hit ? { ...contact(q, p.x, p.y - 1.8 * p.mods.scale, p.x, p.y), flat: true } : { zone: 0, x: q.x, y: q.y, flat: true })) {
          sfx.swordHit(this.pan(q.x));
          this.heavyHit(q, '#e4e8f4', 0.07);
          this.effects.push(new Sparks(q.x, q.y - 0.5, q.color, 10, 7));
          b.src.rumble?.(1, 1, 300);
        }
        continue;
      }
      if (Math.abs(dx) < 0.6 && top < p.y + 0.1 && q.y > p.y - 1.4) {
        this.credit(q, p, 'hammer');
        const at = { ...contact(q, hx, p.y - 1.8 * p.mods.scale, hx, p.y), flat: true };   // fentről sújt le
        if (q.hurt(HAMMER.DMG, (Math.sign(q.x - p.x) || f) * HAMMER.VX, -HAMMER.VY, 0.4, at)) this.heavyHit(q, '#e4e8f4', 0.08, at);
        sfx.swordHit(this.pan(q.x));
        this.effects.push(new Sparks(q.x, q.y - 0.5, q.color, 10, 7));
        b.src.rumble?.(1, 1, 300);
      } else if (wave && q.grounded && Math.abs(q.y - p.y) < 0.5 && (q.x - p.x) * f > -0.2 && Math.abs(dx) < r && q.down <= 0
        && clear(this.world, p.x, p.y - 0.4, q.x, q.y - 0.4)) {
        this.credit(q, p, 'hammer');
        q.trip(Math.sign(q.x - p.x) || f);
        sfx.trip(this.pan(q.x));
        b.src.rumble?.(0.6, 0.5, 200);
      }
    }
    // A közeli gránátokat, elejtett fegyvereket és banánhéjakat is feldobja
    const near = (o: { x: number; y: number }) => Math.abs(o.x - hx) < r && Math.abs(o.y - p.y) < 0.6;
    for (const g of this.grenades) if (near(g)) g.bat(p, (g.x - hx) * 2, -9, 1 / 60);
    for (const o of [...this.tossed, ...this.peels]) if (near(o)) o.kick((o.x - hx) * 2, -8, 1 / 60);
  }

  /** △: a kézben lévő fegyvert eldobja; ha eltalál valakit, meglöki. */
  private toss(p: Player, kind: WeaponKind) {
    let dx = p.aiming ? p.aimX : p.facing, dy = p.aiming ? p.aimY : -0.15;
    const m = Math.hypot(dx, dy); dx /= m; dy /= m;
    this.tossed.push(new Tossed(kind, p, p.x + dx * 0.3, p.y - 0.75, dx * TOSS.V + p.vx * 0.3, dy * TOSS.V, 1 / 60, true));
    sfx.whoosh(this.pan(p.x), 0.35);
  }

  /** Torkolattűz a fegyver végén. */
  private muzzle(p: Player) {
    const sc = p.mods.scale, big = p.weapon === 'shotgun';
    this.effects.push(new Flash(p.x + p.aimX * (big ? 0.95 : 0.75) * sc, p.y - 0.7 * sc + p.aimY * (big ? 0.95 : 0.75) * sc, p.aimX, p.aimY, (big ? 0.65 : 0.45) * sc));
    this.effects.push(new Sparks(p.x + p.aimX * 0.9 * p.mods.scale, p.y - 0.7 * p.mods.scale + p.aimY * 0.9 * p.mods.scale, '#fff2b0', 5, 5, 0.12, 0, p.aimX * 0.6, p.aimY * 0.6));
    const reach = (big ? 1 : 0.75) * sc;
    this.effects.push(new Smoke(p.x + p.aimX * reach, p.y - 0.7 * sc + p.aimY * reach, big ? 5 : 2, big ? 1.5 : 0.5, big ? 0.13 : 0.07, big ? 0.7 : 0.4, p.aimX * (big ? 3 : 1), p.aimY * (big ? 3 : 1)));
  }

  /** Suhintó kard: a penge elé érő lövedéket visszaüti (a kardosé lesz), a gránátot, bumerángot, eldobott fegyvert elüti, a
   *  csáklya kötelét elvágja. A kilőtt bokszkesztyű ugyanezt tudja, de golyót, sörétet és kötelet nem fog. */
  private deflect(dt: number) {
    for (const { p } of this.players) {
      const sword = p.weapon === 'sword';
      if (!p.alive || !(sword || p.weapon === 'glove') || p.swing <= 0) continue;
      const cx = p.x, cy = p.y - 0.7, ax = sword ? p.aimX : p.facing, ay = sword ? p.aimY : -0.1;
      const inFront = (x: number, y: number) => {
        const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
        return d < (sword ? SWORD.REACH : GLOVE.REACH) && (d < 0.3 || (dx * ax + dy * ay) / d > (sword ? 0 : 0.5));
      };
      const ting = (x: number, y: number) => {
        p.blocks++;
        (sword ? sfx.clang : sfx.hit)(this.pan(x));
        this.effects.push(new Clash(x, y, sword ? '#cfe8ff' : '#ff5050', 0.5), new Sparks(x, y, '#fff6c0', 8, 6, 0.25, 20, ax * 0.6, ay * 0.6));
      };
      for (const sh of this.shots) {
        if (sh.dead || sh.owner === p || (!sword && sh.kind !== 'snowball') || !this.canHit(sh.owner, p) || !inFront(sh.x, sh.y)) continue;
        const v = Math.hypot(sh.vx, sh.vy);
        sh.owner = p; sh.age = 0; sh.vx = ax * v; sh.vy = ay * v; sh.life = Math.max(sh.life, 0.5);
        ting(sh.x, sh.y);
      }
      for (const g of this.grenades) {
        if (g.owner === p || !inFront(g.x, g.y)) continue;
        g.bat(p, ax * 13, ay * 13 - 4, dt);
        ting(g.x, g.y);
      }
      for (const b of this.booms) {
        if (b.owner === p || b.back || !inFront(b.x, b.y)) continue;
        b.turn(); b.vx = ax * 12; b.vy = ay * 12;
        ting(b.x, b.y);
      }
      for (const o of this.tossed) {
        if (!o.harmful || o.owner === p || !this.canHit(o.owner, p) || !inFront(o.x, o.y)) continue;
        o.bat(p, ax * TOSS.V, ay * TOSS.V - 1, dt);
        ting(o.x, o.y);
      }
      if (sword) for (const h of this.hooks) this.cutRope(h, p, cx, cy, inFront);
    }
  }

  /** Kard a csáklya vagy mászóhorog kötelén: elvágja; akit rántott, az kiszabadul, aki mászott, az leesik róla. */
  private cutRope(h: Hook, p: Player, cx: number, cy: number, inFront: (x: number, y: number) => boolean) {
    if (h.owner === p || h.state === 'back' || !(this.canHit(h.owner, p) || h.target === p)) return;
    const a = h.hand, c = closestSegSeg(cx, cy, cx, cy, a.x, a.y, h.x, h.y);
    // Akit épp ránt, annak a kötél a testéből indul: neki elég bármerre suhintania
    if (h.target !== p && !inFront(c.x2, c.y2)) return;
    const L = Math.hypot(h.x - a.x, h.y - a.y) || 1, k = h.target === p ? 0.85 : Math.hypot(c.x2 - a.x, c.y2 - a.y) / L;
    const x = a.x + (h.x - a.x) * k, y = a.y + (h.y - a.y) * k;
    if (h.target) { h.target.pull = null; h.target.vx *= 0.3; h.target = null; }
    if (h.state === 'stuck') h.owner.climb = null;
    this.effects.push(new CutRope(a.x, a.y, h.x, h.y, k), new Clash(x, y, '#cfe8ff', 0.6), new Sparks(x, y, '#c8a070', 8, 4, 0.4));
    sfx.cut(this.pan(x));
    h.dead = true;
  }

  /** Ami a levegőben találkozik: a golyó szétlövi a hógolyót és eltéríti a bumerángot, a hógolyó visszalöki a gránátot,
   *  két bumeráng összekoccan. Csak ellenfelek holmija között. */
  private midair(dt: number) {
    const foe = (a: Player, b: Player) => a !== b && this.isEnemy(a, b);
    const ting = (x: number, y: number) => { sfx.clang(this.pan(x)); this.effects.push(new Clash(x, y, '#ffc070', 0.5), new Sparks(x, y, '#fff6c0', 8, 6, 0.25)); };
    const splat = (sh: Shot) => { sh.dead = true; sfx.snowHit(this.pan(sh.x)); this.effects.push(new Sparks(sh.x, sh.y, '#ffffff', 14, 5)); };
    for (const sh of this.shots) {
      if (sh.dead) continue;
      const near = (x: number, y: number, r: number) => distPointSeg(x, y, sh.x, sh.y, sh.x - sh.vx * dt, sh.y - sh.vy * dt) < r;
      if (sh.soft) continue;
      if (sh.kind === 'snowball') {
        const g = this.grenades.find((g) => foe(g.owner, sh.owner) && near(g.x, g.y, 0.25));
        if (g) { g.bat(sh.owner, g.vx * 0.2 + sh.vx * 0.6, sh.vy * 0.6 - 3, dt); splat(sh); }
        continue;
      }
      for (const o of this.shots) if (!o.dead && o.kind === 'snowball' && foe(o.owner, sh.owner) && near(o.x, o.y, 0.22)) splat(o);
      const b = this.booms.find((b) => !b.back && foe(b.owner, sh.owner) && near(b.x, b.y, 0.32));
      if (b) { b.turn(); b.vx *= -0.6; b.vy = b.vy * -0.6 - 2; sh.dead = true; ting(b.x, b.y); }
    }
    for (const [i, b] of this.booms.entries()) for (const o of this.booms.slice(i + 1)) {
      if (b.back || o.back || !foe(b.owner, o.owner) || Math.hypot(b.x - o.x, b.y - o.y) > 0.55) continue;
      for (const q of [b, o]) { q.turn(); q.vx *= -0.8; q.vy = q.vy * -0.8 - 2; }
      ting((b.x + o.x) / 2, (b.y + o.y) / 2);
    }
  }

  /** Buborékpajzs: a felé tartó lövedéket visszaküldi, amerről jött (a pajzsosé lesz), a gránátot és a bumerángot ellöki. */
  private shieldDeflect(dt: number) {
    for (const { p } of this.players) {
      if (!p.alive || p.shield <= 0) continue;
      const cx = p.x, cy = shieldCY(p), R = shieldR(p);
      const reflect = (x: number, y: number, vx: number, vy: number) => {
        // A pálya következő lépésben a buborékba ér-e, és befelé tart-e
        if (distPointSeg(cx, cy, x, y, x + vx * dt, y + vy * dt) > R) return null;
        let nx = x - cx, ny = y - cy;
        const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
        if (vx * nx + vy * ny >= 0) return null;
        sfx.bounce(this.pan(x));
        this.effects.push(new Sparks(cx + nx * R, cy + ny * R, '#9fe8ff', 6, 4, 0.25));
        // Visszafelé, amerről jött (a lövő felé)
        return { vx: -vx, vy: -vy };
      };
      for (const sh of this.shots) {
        if (sh.dead || sh.owner === p || !this.canHit(sh.owner, p)) continue;
        const v = reflect(sh.x, sh.y, sh.vx, sh.vy);
        if (v) { sh.owner = p; sh.age = 0; sh.vx = v.vx; sh.vy = v.vy; sh.life = Math.max(sh.life, 0.5); }
      }
      for (const g of this.grenades) {
        if (g.owner === p) continue;
        const v = reflect(g.x, g.y, g.vx, g.vy);
        if (v) g.bat(p, v.vx, v.vy, dt);
      }
      for (const b of this.booms) if (b.owner !== p && !b.back && reflect(b.x, b.y, b.vx, b.vy)) b.turn();
    }
  }

  private updateShots(dt: number) {
    this.deflect(dt);
    this.shieldDeflect(dt);
    for (const sh of this.shots) {
      const q = sh.update(this.world, dt, this.targetsFor(sh.owner, sh.age > SELF_GRACE));
      if (!q) continue;
      if (!sh.soft) this.credit(q, sh.owner, sh.kind === 'bullet' ? 'pistol' : sh.kind === 'pellet' ? 'shotgun' : 'snowball', sh);
      const v = Math.hypot(sh.vx, sh.vy) || 1, dx = sh.vx / v, dy = sh.vy / v, at = this.along(q, sh);
      if (sh.kind === 'snowball') { sfx.snowHit(this.pan(sh.x)); this.effects.push(new Sparks(sh.x, sh.y, '#ffffff', 10, 4)); }
      else { sfx.hit(this.pan(sh.x)); this.effects.push(new Sparks(sh.x, sh.y, q.color, 5, 5, 0.3, 20, dx * 0.5, dy * 0.5), new Impact(sh.x, sh.y, q.color, 0.5)); }
      if (sh.kind === 'bullet') q.hurt(BULLET, dx * 5, dy * 5 - 2, 0.12, at);
      else if (sh.kind === 'pellet') q.hurt(PELLET * Math.max(0.15, Math.min(1, 1 - (sh.travelled - 1.5) / 3.5)), dx * 4.5, dy * 4.5 - 2, 0.15, at);
      else if (sh.soft) q.hurt(0, (Math.abs(dx) > 0.6 ? dx : (Math.sign(q.x - sh.x) || 1) * 0.6) * SOFT.VX, -SOFT.VY, SOFT.STUN, at);
      else {
        // Hógolyó: alig sebez (hógolyócsatában semennyit), inkább lök; minden találat jobban átfagyaszt, így egyre messzebbre repít
        const k = Math.min(2, 0.5 + 0.25 * q.frost);
        q.frost += 1;
        q.hurt(this.kind === 'snow' ? 0 : SNOW_DMG, dx * 9 * k, -4 * k, 0.35, at);
      }
      this.slotOf(q).src.rumble?.(0.5, 0.6, 120);
    }
    // Golyó és sörét a repülő gránátba: felrobbantja
    for (const sh of this.shots) {
      if (sh.dead || sh.kind === 'snowball') continue;
      const g = this.grenades.find((g) => distPointSeg(g.x, g.y, sh.x, sh.y, sh.x - sh.vx * dt, sh.y - sh.vy * dt) < 0.16);
      if (g) { g.fuse = 0; g.owner = sh.owner; sh.dead = true; }
    }
    this.midair(dt);
    for (const sh of this.shots) {
      if (!sh.hitWall) continue;
      if (sh.kind === 'snowball') { sfx.snowHit(this.pan(sh.x)); this.effects.push(new Sparks(sh.x, sh.y, '#ffffff', 8, 3)); this.mark('snow', sh.x, sh.y, 0.22); }
      else {
        this.mark('hit', sh.x, sh.y, 0.07);
        if (sh.kind === 'bullet' || Math.random() < 0.3) sfx.wallHit(this.pan(sh.x));
        this.effects.push(new Sparks(sh.x, sh.y, '#ffe6a0', 3, 4, 0.2));
      }
    }
    this.shots = this.shots.filter((s) => !s.dead);

    for (const g of this.grenades) {
      g.update(this.world, dt);
      if (g.bounced) sfx.bounce(this.pan(g.x));
      // Ellenfélbe csapódva azonnal robban (csapattársba és a dobójába nem: őket csak a robbanás sebzi)
      if (this.targetsFor(g.owner).filter((q) => this.isEnemy(g.owner, q)).some((q) => touch(q, g.x, g.y, g.x, g.y, 0.12))) g.fuse = 0;
      if (g.exploded) this.explode(g);
    }
    this.grenades = this.grenades.filter((g) => !g.exploded);

    for (const b of this.booms) {
      const was = b.back, t0 = b.t;
      for (const q of b.update(this.world, dt, this.targetsFor(b.owner))) {
        this.credit(q, b.owner, 'boomerang', b);
        const v = Math.hypot(b.vx, b.vy) || 1;
        q.hurt(BOOM_DMG, (b.vx / v) * 6, -3.5, 0.25, this.along(q, b));
        sfx.hit(this.pan(q.x));
        this.effects.push(new Sparks(b.x, b.y, '#ffa040', 8, 5));
        this.slotOf(q).src.rumble?.(0.6, 0.6, 150);
      }
      if (!was && b.back && b.t < 0.36) { sfx.wallHit(this.pan(b.x)); this.effects.push(new Sparks(b.x, b.y, '#ffa040', 5, 4, 0.2)); }
      if (Math.floor(b.t * 5) !== Math.floor(t0 * 5)) sfx.whoosh(this.pan(b.x), 0.15);
      if (!b.dead) continue;
      const o = b.owner;
      if (b.caught && o.weapon === 'boomerang' && o.away) { o.away = false; sfx.catch(this.pan(o.x)); }
      else {
        if (o.weapon === 'boomerang' && o.away) { o.weapon = null; o.away = false; }
        this.effects.push(new Sparks(b.x, b.y, '#ffa040', 8, 3, 0.4));
      }
    }
    this.booms = this.booms.filter((b) => !b.dead);

    for (const t of this.tossed) {
      const q = t.update(this.world, dt, this.targetsFor(t.owner));
      if (t.loot) { this.grabLoot(t); continue; }
      if (!q) continue;
      this.credit(q, t.owner, 'toss', t);
      q.hurt(TOSS.DMG, Math.sign(q.x - t.x || 1) * TOSS.VX, -TOSS.VY, 0.35, contact(q, t.x, t.y, q.x, t.y));
      sfx.hit(this.pan(q.x));
      this.effects.push(new Sparks(t.x, t.y, '#ffffff', 6, 5));
      this.slotOf(q).src.rumble?.(0.6, 0.5, 150);
    }
    this.tossed = this.tossed.filter((t) => !t.dead);

    // Banánhéj: aki rálép a földön, elcsúszik (a dobója az első fél másodpercben nem)
    for (const pe of this.peels) {
      pe.update(this.world, dt);
      if (this.lava && pe.y > this.lava.y) pe.used = true;
      for (const s of this.players) {
        const q = s.p;
        if (pe.used || !q.alive || !q.grounded || (q === pe.owner && pe.age < 0.6) || !pe.touches(q)) continue;
        if (q === pe.owner ? !this.ff : !this.canHit(pe.owner, q)) continue;   // baráti tűz nélkül csak az ellenfél csúszik el
        const dir = Math.abs(q.vx) > 0.5 ? Math.sign(q.vx) : q.facing;
        if (!q.trip(dir)) continue;
        q.vx = dir * 7; q.vy = -8;   // a lába kicsúszik alóla
        if (q !== pe.owner) this.credit(q, pe.owner, 'banana');
        else if (!q.robot) this.plays.push(modePlay(this, 'slip', q.x, q.y - 0.5, q));
        pe.used = true;
        sfx.trip(this.pan(q.x)); sfx.whoosh(this.pan(q.x), 0.3);
        this.effects.push(new FloatText('Hoppá!', q.x, q.y - 1.4, '#ffe14a'));
        s.src.rumble?.(0.7, 0.6, 250);
      }
    }
    this.peels = this.peels.filter((pe) => !pe.dead);

    // Csáklya: akit eltalál, azt a dobója felé rántja; mászóhorog: a dobóját húzza a beakadáshoz (mindkét húzást a Player intézi)
    for (const h of this.hooks) {
      const q = h.update(this.world, dt, this.targetsFor(h.owner));
      if (h.hitWall) { sfx.wallHit(this.pan(h.x)); this.effects.push(new Sparks(h.x, h.y, '#d8dce8', 5, 3, 0.2)); }
      if (q && !this.bounceOff(q, h.owner)) {
        const o = h.owner;
        this.credit(q, o, 'hook', h);
        if (q.hurt(YANK.DMG, 0, -YANK.UP, 0.3) && q.alive) q.pull = { by: o, t: P.PULL_T };
        else { h.state = 'back'; h.target = null; }
        sfx.hit(this.pan(q.x));
        this.effects.push(new Sparks(q.x, q.y - 0.6, '#d8dce8', 8, 5));
        this.slotOf(q).src.rumble?.(0.8, 0.6, 200);
      }
      if (h.dead && (h.owner.weapon === 'hook' || h.owner.weapon === 'grapple')) h.owner.away = false;
    }
    this.hooks = this.hooks.filter((h) => !h.dead);
  }

  private explode(g: Grenade) {
    this.effects.push(new Blast(g.x, g.y, BLAST_R));
    this.effects.push(new Sparks(g.x, g.y, '#ffb040', 24, 12, 0.6, 15), new Smoke(g.x, g.y - 0.2, 9, 5, 0.32, 1.3));
    this.mark('scorch', g.x, g.y, 0.9, 0.6);
    // A földön heverő fegyverek és banánhéjak szétrepülnek
    for (const o of [...this.tossed, ...this.peels]) {
      const dx = o.x - g.x, dy = o.y - g.y, d = Math.hypot(dx, dy) || 0.01;
      if (d < BLAST_R) o.kick((dx / d) * 9 * (1 - d / BLAST_R), -4 - 7 * (1 - d / BLAST_R), 1 / 60);
    }
    sfx.explosion(this.pan(g.x));
    this.addShake(1);
    for (const s of this.players) {
      const q = s.p;
      if (!q.alive) continue;
      const dx = q.x - g.x, dy = q.y - 0.5 - g.y, d = Math.hypot(dx, dy) || 0.01;
      const k = 1 - d / BLAST_R;
      if (k <= 0) continue;
      s.src.rumble?.(k, k, 250);
      if (q.invuln > 0 || !this.canHit(g.owner, q)) continue;
      this.credit(q, g.owner, 'grenade', g);
      q.hurt(30 + 110 * k, (dx / d) * (5 + 11 * k), (dy / d) * (5 + 11 * k) - 4 * k, 0.35);
    }
    // Láncreakció: a közeli gránátok is felrobbannak
    for (const o of this.grenades) if (o !== g && !o.exploded && Math.hypot(o.x - g.x, o.y - g.y) < BLAST_R * 0.8) o.fuse = Math.min(o.fuse, 0.08);
  }

  /** Két repülő között ennyi idő (a legrövidebb): több játékosnál sűrűbben. */
  get planeGap() { return PLANE_BASE * (2 / Math.max(2, this.humans.length)) ** 0.75; }
  private get maxCrates() { return Math.min(8, this.humans.length + 1); }

  private updateCrates(dt: number) {
    if (this.noCrates) return;
    if ((this.nextPlane -= dt) <= 0 && !this.planes.length && this.crates.length < this.maxCrates && this.world.segs.some((s) => s.walkable)) {
      const z = this.zone ?? [0, this.world.W];
      const unarmed = this.humans.filter((s) => s.p.alive && !s.p.weapon).length;
      const xs: number[] = [];
      for (let n = Math.min(Math.max(1, unarmed), this.maxCrates - this.crates.length), i = 0; xs.length < n && i < 40; i++) {
        const t = this.world.randomFloorPoint(), x = t.x;
        // a zónán kívülre, lávába és egymás mellé nem dob
        if (x > z[0] + 0.5 && x < z[1] - 0.5 && (!this.lava || t.y < this.lava.y - 2) && xs.every((o) => Math.abs(o - x) > 2)) xs.push(x);
      }
      if (!xs.length) xs.push((z[0] + z[1]) / 2);
      this.planes.push(new Plane(this.world, xs));
      this.nextPlane = this.planeGap * (1 + Math.random() * 0.5) * (this.zone ? 0.5 : 1);
    }
    for (const pl of this.planes) {
      this.crates.push(...pl.update(dt));
      if (!this.engines.has(pl)) this.engines.set(pl, engine('plane'));
      const edge = Math.min(pl.x + 3, this.world.W + 3 - pl.x);   // a kép szélén halkabb
      this.engines.get(pl)?.update(this.pan(pl.x), Math.max(0, Math.min(1, edge / 4)), pl.vx);
      if (pl.gone(this.world)) { this.engines.get(pl)?.stop(); this.engines.delete(pl); }
    }
    this.planes = this.planes.filter((pl) => !pl.gone(this.world));
    for (const c of this.crates) {
      const was = c.landed;
      c.update(this.world, dt);
      if (c.landed && !was) sfx.crateLand(this.pan(c.cx));
      if (this.lava && c.y > this.lava.y + 0.3) c.age = Infinity;
      for (const { src, p } of this.players) {
        if (!p.alive || p.robot || c.gone || Math.hypot(p.x - c.cx, p.y - 0.5 - c.cy) > 0.65) continue;
        // A gyakorló körben csak fegyver (a feladat fegyverfelvétel)
        const w = this.kind === 'practice' ? randomWeapon(p.weapon) : randomItem(p.weapon);
        if (w === 'shield') p.shield = P.SHIELD; else p.pickUp(w);
        c.age = Infinity;
        this.effects.push(new CrateBurst(c.cx, c.cy));
        this.effects.push(new FloatText(w === 'shield' ? 'Buborékpajzs' : WEAPONS[w].name, p.x, p.y - 1.3, p.color));
        sfx.pickup(this.pan(p.x));
        src.rumble?.(0.2, 0.5, 100);
        src.sound?.('pickup');
      }
    }
    this.crates = this.crates.filter((c) => !c.gone);
  }

  /** A fekete lyuk megjelenése és eltűnése (0..1). */
  private holeFade(pw: Power) {
    const t = this.time - pw.at;
    return Math.max(0, Math.min(1, t * 2, (LEGENDS.hole.dur - t) * 2));
  }

  /** Különleges szállítmány: a meccs vége felé helikopter hoz arany ládát; benne különleges fegyver, amit oda lehet dobni, ahová akarod. */
  private updateLegend(dt: number) {
    const W = this.world.W;
    // Az utolsó perc kezdetével ne egyszerre jöjjön (két üzenet és a helikopter egymáson)
    if (!this.heli && !(this.timeLeft < FINALE + 3 && this.timeLeft > FINALE - 4) && this.legendsLeft > 0 && !this.noCrates && this.kind !== 'practice' && this.time >= this.nextLegend
      && this.intensity >= (this.legendsLeft === LEGEND.COUNT ? LEGEND.FIRST : LEGEND.SECOND) && this.world.segs.some((s) => s.walkable)) {
      const z = this.zone ?? [0, W];
      let x = (z[0] + z[1]) / 2;
      for (let i = 0; i < 40; i++) {
        const t = this.world.randomFloorPoint();
        if (t.x > z[0] + 1.5 && t.x < z[1] - 1.5 && t.x > 1.5 && t.x < W - 1.5 && (!this.lava || t.y < this.lava.y - 2)) { x = t.x; break; }
      }
      this.heli = new Heli(this.world, x);
      this.legendsLeft--; this.nextLegend = this.time + LEGEND.GAP;
      this.legendBanner = { text: '🚁 Különleges szállítmány!', sub: 'Az arany ládában különleges fegyver van: szerezd meg!', at: this.time };
      sfx.siren();
    }
    const h = this.heli;
    if (h) {
      const hx = h.x;
      if (h.update(this.world, dt)) { sfx.crateLand(this.pan(h.crate.cx)); this.effects.push(new Dust(h.crate.cx, h.crate.y, 10, 4)); }
      if (!this.engines.has(h)) this.engines.set(h, engine('heli'));
      const edge = Math.min(h.x + 4, W + 4 - h.x);
      this.engines.get(h)?.update(this.pan(h.x), h.gone(this.world) ? 0 : Math.max(0, Math.min(1, edge / 4)), (h.x - hx) / dt);
      const c = h.crate;
      if (!c.taken && this.lava && c.y > this.lava.y + 0.3) c.taken = true;
      for (const s of this.players) {
        const p = s.p;
        if (c.taken || !p.alive || p.robot || Math.hypot(p.x - c.cx, p.y - 0.5 - c.cy) > 0.8) continue;
        // A kézben lévő fegyver helyére kerül; sokáig nála maradhat, és csak egyszer lehet eldobni
        c.taken = true;
        const kind = LEGEND_KINDS[Math.floor(Math.random() * LEGEND_KINDS.length)];
        p.pickUp(kind); p.weaponTime = LEGEND_HOLD;
        this.legendBanner = { text: `${s.name}: ${LEGENDS[kind].name}`, sub: 'Dobd oda, ahová akarod! (célzás: jobb kar)', at: this.time };
        this.effects.push(new Sparks(c.cx, c.cy, '#ffd75a', 24, 9, 0.6), new FloatText(WEAPONS[kind].name, p.x, p.y - 1.3, '#ffd75a'));
        sfx.fanfare();
        s.src.rumble?.(0.6, 1, 300);
      }
      if (c.taken && h.gone(this.world)) { this.engines.get(h)?.stop(); this.engines.delete(h); this.heli = null; }
    }

    // Eldobott jeladók: ahol földet érnek, ott indul a csapás
    for (const b of this.beacons) {
      const at = b.update(this.world, dt, this.targetsFor(b.owner));
      if (at) this.startPower(b.owner, b.kind, at.x, at.y);
    }
    this.beacons = this.beacons.filter((b) => !b.dead);

    for (const pw of this.powers) {
      const t = this.time - pw.at, dur = LEGENDS[pw.kind].dur;
      if (pw.kind === 'meteor' && t > 0.5 && t < dur) {
        const foes = this.targetsFor(pw.owner).filter((q) => q.alive);
        for (pw.acc += dt * METEOR.RATE; pw.acc >= 1; pw.acc--) {
          const big = ++pw.next % METEOR.BIG === 0, q = Math.random() < METEOR.AIMED ? foes[Math.floor(Math.random() * foes.length)] : undefined;
          const y = -1 - Math.random() * 2, vx = -3 - Math.random() * 3, vy = 14 + Math.random() * 4, fall = ((q?.y ?? this.world.H * 0.7) - y) / vy;
          const x = q ? q.x + q.vx * fall * 0.8 + (Math.random() * 2 - 1) * METEOR.ERR : Math.random() * W;
          this.meteors.push(new Meteor(pw.owner, x - vx * fall, y, vx, vy, big));
        }
        if (!pw.tick && t > dur - COMET.DUR) { pw.tick = 1; this.comets.push(new Comet(pw.owner, pw.x, pw.y)); sfx.comet(this.pan(pw.x)); }
      }
      if (pw.kind === 'storm' && t >= 0.3 + pw.next * STORM.EVERY && !pw.tick) {
        const foes = this.targetsFor(pw.owner).filter((q) => q.alive), i = pw.next++, bolt = (x: number, on?: Player) => this.bolts.push({ t: BOLT.WARN, x: Math.max(0.2, Math.min(W - 0.2, x)), owner: pw.owner, on });
        if (t >= dur - BOLT.WARN - STORM.EVERY) { pw.tick = 1; for (const q of foes) bolt(q.x, q); }
        else if (i === 0) bolt(pw.x);
        else if (!foes.length || i % STORM.STRAY === 0) bolt(Math.random() * W);
        else { const q = foes[i % foes.length]; bolt(q.x + (Math.random() - 0.5) * 3, q); }
      }
      if (pw.kind === 'hole' && t < dur) {
        const hy = pw.y - HOLE.LIFT, k = this.holeFade(pw), tick = (pw.tick -= dt) <= 0;
        if (tick) pw.tick = HOLE.TICK;
        for (const q of this.targetsFor(pw.owner)) {
          if (!q.alive) continue;
          const dx = pw.x - q.x, dy = hy - (q.y - 0.5), d = Math.hypot(dx, dy) || 0.01;
          if (d > HOLE.R) continue;
          const v = HOLE.V * k * (1 - d / HOLE.R) ** 0.5;
          q.drift.x = (dx / d) * v; q.drift.y = (dy / d) * v * 0.8;
          if (tick && d < HOLE.CORE) {
            this.credit(q, pw.owner, 'hole');
            q.hurt(HOLE.DMG, (Math.random() - 0.5) * 6, -3, 0.2);
            this.effects.push(new Sparks(q.x, q.y - 0.5, '#c080ff', 6, 5));
          }
        }
      }
      if (pw.kind === 'hole' && t >= dur) {
        // Összeomlik: a közelieket kifelé löki (sebzés nélkül)
        const hy = pw.y - HOLE.LIFT;
        this.effects.push(new Blast(pw.x, hy, 3), new Shockwave(pw.x, hy, 6));
        sfx.explosion(this.pan(pw.x)); this.addShake(0.8);
        for (const q of this.targetsFor(pw.owner)) {
          const dx = q.x - pw.x, dy = q.y - 0.5 - hy, d = Math.hypot(dx, dy) || 0.01;
          if (q.alive && d < 6) q.knockback((dx / d) * 9 * (1 - d / 6) + (Math.sign(dx) || 1) * 2, -5, 0.3);
        }
      }
    }
    this.powers = this.powers.filter((pw) => this.time - pw.at < LEGENDS[pw.kind].dur);
    for (const m of this.meteors) {
      const hit = m.update(this.world, dt, this.targetsFor(m.owner));
      if (hit) this.meteorBlast(m.owner, hit.x, hit.y, m.big);
    }
    this.meteors = this.meteors.filter((m) => !m.dead);
    this.comets = this.comets.filter((c) => { const hit = c.update(dt); if (hit) this.cometBlast(c); return !hit; });
    for (const b of this.bolts) {
      // Követi a célpontját, a legvégén pedig elé céloz: aki csak egyenesen fut, azt eltalálja
      if (b.on?.alive && b.t > BOLT.LOCK) {
        const to = b.on.x + b.on.vx * BOLT.LOCK * 0.8, v = 13 * dt;
        b.x = Math.max(0.2, Math.min(W - 0.2, b.x + Math.max(-v, Math.min(v, to - b.x))));
      }
      if ((b.t -= dt) <= 0) this.strike(b.owner, b.x);
    }
    this.bolts = this.bolts.filter((b) => b.t > 0);
  }

  /** A jeladó földet ért: ott indul a csapás. */
  private startPower(owner: Player, kind: LegendKind, x: number, y: number) {
    this.powers.push({ kind, owner, x, y, at: this.time, acc: 0, tick: 0, next: 0 });
    const name = this.players.find((s) => s.p === owner)?.name ?? '';
    this.legendBanner = { text: LEGENDS[kind].name, sub: `${LEGENDS[kind].hint} (${name} dobta)`, at: this.time };
    this.effects.push(new Ring(x, y - 0.3, LEGENDS[kind].color));
    sfx.siren();
    this.addShake(0.4);
  }

  /** Óriásmeteor: hatalmas robbanás, nem lehet elbújni előle, csak elfutni. */
  private cometBlast(c: Comet) {
    const { tx: x, ty: y } = c;
    this.effects.push(new Blast(x, y, COMET.R), new Blast(x, y, COMET.R * 0.6), new Shockwave(x, y, COMET.R * 1.6), new Shockwave(x, y, COMET.R), new Sparks(x, y, '#ffb040', 46, 17, 1, 14), new Sparks(x, y, '#ffffff', 16, 12, 0.6, 14), new Smoke(x, y - 0.4, 16, 6, 0.6, 1.8));
    this.mark('scorch', x, y, 1.8, 0.8);
    sfx.explosion(this.pan(x)); sfx.thunder(this.pan(x));
    this.addShake(1); this.hitStop = Math.max(this.hitStop, 0.08);
    this.blastHits(c.owner, x, y, COMET.R, 20, COMET.DMG - 20, 10);
  }

  private meteorBlast(owner: Player, x: number, y: number, big: boolean) {
    const r = big ? METEOR.BIG_R : METEOR.R;
    this.effects.push(new Blast(x, y, r), new Sparks(x, y, '#ff9040', big ? 20 : 8, big ? 12 : 9, 0.5, 15));
    if (big) { this.effects.push(new Shockwave(x, y, r * 1.3), new Smoke(x, y - 0.2, 6, 4, 0.35, 1.1)); sfx.explosion(this.pan(x)); } else sfx.meteor(this.pan(x));
    this.mark('scorch', x, y, big ? 1.1 : 0.7, 0.6);
    this.addShake(big ? 0.55 : 0.2);
    this.blastHits(owner, x, y, r, big ? 20 : 12, big ? 45 : 28, big ? 9 : 7);
  }

  /** Meteorrobbanás: r sugarú körben min + add (középen) sebzés, kifelé lök. */
  private blastHits(owner: Player, x: number, y: number, r: number, min: number, add: number, kick: number) {
    for (const s of this.players) {
      const q = s.p;
      if (!q.alive || q.invuln > 0 || !this.canHit(owner, q) || q === owner) continue;
      const dx = q.x - x, dy = q.y - 0.5 - y, d = Math.hypot(dx, dy) || 0.01, k = 1 - d / r;
      if (k <= 0) continue;
      this.credit(q, owner, 'meteor');
      q.hurt(min + add * k, (dx / d) * (4 + kick * k), (dy / d) * (4 + kick * k) - 3 * k, 0.3);
      s.src.rumble?.(k, k, 200);
    }
  }

  /** Villám x-nél: az első tömör vonalig csap le (alatta elbújva nem éri), és az eltaláltról átugrik a közelben állókra. */
  private strike(owner: Player, x: number) {
    const y = boltEnd(this.world, x), hit: Player[] = [];
    this.effects.push(new Lightning(x, y, this.time - this.flashAt > 0.7), new Sparks(x, y, '#bfe0ff', 16, 9, 0.4));
    if (this.time - this.flashAt > 0.7) this.flashAt = this.time;   // a teljes kép csak ritkán villan fel
    this.mark('scorch', x, y, 0.6, 0.6);
    sfx.thunder(this.pan(x));
    this.addShake(0.5);
    for (const s of this.players) {
      const q = s.p;
      if (!q.alive || q.invuln > 0 || !this.canHit(owner, q) || q === owner) continue;
      if (Math.abs(q.x - x) > BOLT.HALF || q.y - q.height > y + 0.05) continue;
      this.credit(q, owner, 'storm');
      q.hurt(BOLT.DMG, (Math.sign(q.x - x) || 1) * 4, -7, 0.4);
      hit.push(q);
      s.src.rumble?.(1, 1, 300);
    }
    const from = hit[0];
    if (!from) return;
    for (const s of this.players) {
      const q = s.p;
      if (hit.includes(q) || !q.alive || q.invuln > 0 || !this.canHit(owner, q) || q === owner || Math.hypot(q.x - from.x, q.y - from.y) > BOLT.CHAIN) continue;
      this.effects.push(new Arc(from.x, from.y - 0.6, q.x, q.y - 0.6), new Sparks(q.x, q.y - 0.6, '#bfe0ff', 8, 6, 0.3));
      this.credit(q, owner, 'storm');
      q.hurt(BOLT.CHAIN_DMG, (Math.sign(q.x - from.x) || 1) * 3, -4, 0.35);
      s.src.rumble?.(0.6, 0.8, 200);
    }
  }

  /** Káosz-események: indítás, közben (földrengés lökései), vége (a módosítók visszaállnak). */
  private updateEvent() {
    if (!this.settings.chaos.includes('events') || this.kind === 'practice') return;
    const ev = this.event;
    if (ev) {
      const t = this.time - ev.at;
      if (ev.kind === 'quake' && Math.floor(t) !== Math.floor(t - 1 / 60)) this.quake();
      if (t < EVENTS[ev.kind].dur) return;
      Object.assign(this.mods, this.baseMods);
      this.event = null;
    }
    if (this.time < this.nextEvent) return;
    this.nextEvent = this.time + EVENT_EVERY;
    // Ami már be van kapcsolva, vagy ebben a játékban nincs értelme (fegyver nélkül fegyvereső), az nem jöhet
    const kinds = (Object.keys(EVENTS) as EventKind[]).filter((k) =>
      !(k === 'moon' && this.baseMods.grav < 1) && !(k === 'ice' && this.baseMods.grip < 1)
      && !(k === 'rain' && this.noCrates));
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    this.event = { kind, at: this.time };
    sfx.siren();
    if (kind === 'moon') Object.assign(this.mods, MOON);
    else if (kind === 'ice') this.mods.grip = ICE_GRIP;
    else if (kind === 'quake') this.quake();
    else if (kind === 'rain') {
      // Ládák hullanak az égből, szétszórva
      for (let i = 0; i < 5; i++) this.crates.push(new Crate(this.world.W * (0.1 + 0.8 * (i + Math.random()) / 5), -0.5 - Math.random() * 2));
    }
  }

  /** Földrengés: a földön állók felugranak és megbillennek, a kép rázkódik. */
  private quake() {
    this.addShake(0.9);
    for (const s of this.players) {
      const p = s.p;
      if (!p.alive || !p.grounded) continue;
      p.knockback(p.vx + (Math.random() - 0.5) * 6, -6 - Math.random() * 3, 0.3);
      this.effects.push(new Dust(p.x, p.y, 6, 3));
      s.src.rumble?.(0.8, 0.8, 300);
    }
    sfx.slam(0, true);
  }

  /** Lassított felvétel: a kép elsötétül, csak a kiütés helye világos; az elején villanás. Nincs nagyítás (a vonalak a bútorokon maradnak). */
  private drawSlow(ctx: CanvasRenderingContext2D, ppu: number) {
    const W = ctx.canvas.width, H = ctx.canvas.height, since = SLOW.T - this.slow;
    const a = Math.min(1, since / 0.2, this.slow / 0.35), x = this.slowSpot.x * ppu, y = this.slowSpot.y * ppu;
    ctx.save();
    const g = ctx.createRadialGradient(x, y, ppu * 1.5, x, y, ppu * 5);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.65 * a})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (since < 0.15) { ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - since / 0.15)})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }

  /** Elfogyott vagy lejárt fegyver: kis füst a kézben. */
  private weaponGone(p: Player) {
    this.effects.push(new Sparks(p.x + p.facing * 0.3, p.y - 0.6, '#999999', 8, 3, 0.4));
    sfx.empty(this.pan(p.x));
    // Az üres fegyver kiesik a kezéből (a dobott fegyvereknél nincs mi)
    if (p.lost && p.lost !== 'grenade' && p.lost !== 'snowball')
      this.tossed.push(new Tossed(p.lost, p, p.x + p.facing * 0.35, p.y - 0.7, p.vx * 0.5 - p.facing * 1.5, -4, 1 / 60, false));
    p.lost = null;
  }

  /** Becsúszás: aki útban áll (és nem ugrott át rajta), elesik. */
  private tackle(a: Slot) {
    const p = a.p;
    for (const b of this.players) {
      const q = b.p;
      if (!this.canStrike(p, q) || !q.alive || q.invuln > 0 || q.down > 0 || p.tackleHits.has(q) || Math.abs(q.x - p.x) > TRIP.DX) continue;
      // A levegőből becsúszva a lába a másik törzsét, fejét is érheti: repülő rúgás
      const dy = q.y - p.y, kick = !p.grounded && q.tackle <= 0 && dy > TRIP.DY && dy < q.height + faceUp(q.face);
      if (Math.abs(dy) > TRIP.DY && !kick) continue;
      // Szemből egymásnak csúsznak: mindketten visszapattannak
      if (q.tackle > 0) {
        if (q.tackleDir !== p.tackleDir && !this.clashed(p, q)) { this.clash(p, q, '#ffffff', 5); p.tackle = q.tackle = 0; sfx.hit(this.pan(p.x)); }
        continue;
      }
      p.tackleHits.add(q);
      if (this.chairs?.holds(q, p.tackleDir)) continue;
      if ((kick || !q.grounded) && this.bounceOff(q, p)) { p.tackle = 0; continue; }
      if (kick || !q.grounded) this.hoops?.drop(q);   // a labdát a levegőben eltalálva is elejti (elgáncsolva magától)
      this.credit(q, p, 'slide');
      const v = Math.max(0.6, Math.min(1.3, Math.abs(p.vx) / 9));   // minél gyorsabban ér oda, annál nagyobbat
      if (kick) {
        const at = contact(q, p.x, p.y - 0.15, p.x + p.tackleDir * 0.8, p.y - 0.15);
        q.shove(p.tackleDir * PUSH.VX * v, -PUSH.VY, PUSH.STUN, at);
        if (!p.robot) this.disarm(q);   // mint a lökés
        this.heavyHit(q, p.color, 0.04, at);
        p.tackle = 0; p.vx *= 0.3; p.act('volley');   // kinyújtott lábbal talál be
        sfx.hit(this.pan(q.x));
      } else {
        // Állót, futót elgáncsol; a levegőben lévőnek csak a lábát kapja el: átfordul, de nem terül el
        if (q.grounded) q.trip(p.tackleDir, v);
        else q.shove(p.tackleDir * 3 * v + q.vx * 0.5, -5, 0.3, { zone: 0, x: q.x, y: q.y });
        sfx.trip(this.pan(q.x));
        this.effects.push(new Dust(q.x, q.y, 8, 3));
      }
      b.src.rumble?.(0.8, 0.6, 250);
      a.src.rumble?.(0, 0.4, 80);
    }
  }

  /** Lézersugár: egyenesen megy, a tömör vonalakról visszapattan; az első eltalált játékost sebzi.
   *  Pattanás után a lövőt is eltalálhatja (baráti tűzzel); a buborékpajzs visszafordítja. */
  private laser(p: Player, x: number, y: number, dx: number, dy: number) {
    const pts = [{ x, y }];
    let left = LASER.RANGE, shooter = p, skip: Player | null = p;
    for (let bounce = 0; bounce <= LASER.BOUNCES && left > 0; bounce++) {
      const ex = x + dx * left, ey = y + dy * left;
      let t = 1, nx = 0, ny = 0;
      for (const s of this.world.segs) {
        if (s.kind !== 'solid') continue;
        const u = crossT(x, y, ex, ey, s.ax, s.ay, s.bx, s.by);
        if (u !== null && u < t && u * left > 1e-3) { t = u; nx = s.nx; ny = s.ny; }
      }
      // Az első játékos a sugár útjában (a tükrözés utáni szakaszon a lövő is)
      let hit: Player | null = null, hd = t * left;
      for (const q of this.targetsFor(shooter, true)) {
        if (q === skip || (q === p && LASER.RANGE - left < LASER.SELF_MIN)) continue;
        const c = touch(q, x, y, x + dx * hd, y + dy * hd, 0.08);
        if (c) { hit = q; hd = Math.hypot(c.x - x, c.y - y); }
      }
      x += dx * hd; y += dy * hd; left -= hd;
      pts.push({ x, y });
      if (hit) {
        // Szembe suhintó kard tükörként veri vissza oda, ahová a kardos céloz
        if (hit.weapon === 'sword' && hit.swing > 0 && dx * hit.facing < 0) {
          dx = hit.aimX; dy = hit.aimY; shooter = skip = hit;
          sfx.clang(this.pan(x)); this.effects.push(new Clash(x, y, '#ff60ff', 0.6));
          continue;
        }
        if (hit.shield > 0) { dx = -dx; dy = -dy; shooter = skip = hit; sfx.bounce(this.pan(x)); continue; }
        this.credit(hit, shooter, 'laser');
        hit.hurt(LASER.DMG, dx * LASER.KB, dy * LASER.KB - 3, 0.25, this.along(hit, { x, y, vx: dx, vy: dy }));
        sfx.hit(this.pan(x));
        this.effects.push(new Sparks(x, y, hit.color, 10, 6, 0.3));
        this.slotOf(hit).src.rumble?.(0.8, 0.8, 200);
        break;
      }
      if (t >= 1) break;
      // Tükrözés a vonalon
      const dn = dx * nx + dy * ny;
      dx -= 2 * dn * nx; dy -= 2 * dn * ny;
      skip = null;
      this.effects.push(new Sparks(x, y, '#ff60ff', 5, 4, 0.2));
      this.mark('hit', x, y, 0.14);
    }
    this.effects.push(new Beam(pts, p.color));
    sfx.laser(this.pan(p.x));
    this.addShake(0.15);
  }

  /** Bokszkesztyű: rugós ütés előre; pajzsról visszapattan az ütőre. */
  private punch(a: Slot) {
    const p = a.p;
    sfx.push(this.pan(p.x));
    for (const b of this.players) {
      const q = b.p;
      if (!this.canStrike(p, q) || !q.alive || q.invuln > 0 || q.tackle > 0) continue;
      const dx = (q.x - p.x) * p.facing;
      // Két egymás felé kilőtt kesztyű összecsattan (messzebbről is, mint ameddig egy ütés elér: félúton találkoznak)
      const meet = q.weapon === 'glove' && q.swing > 0 && q.facing !== p.facing;
      if (dx < -0.2 || dx > (meet ? GLOVE.MEET : GLOVE.REACH) || Math.abs(q.y - p.y) > PUSH.HEIGHT || this.clashed(p, q)) continue;
      if (meet) { this.clash(p, q, '#ff5050', 9); sfx.trip(this.pan(p.x)); continue; }
      if (this.bounceOff(q, p)) continue;
      p.swing = P.CONTACT;
      this.credit(q, p, 'glove');
      const at = this.reach(p, q, p.facing, 0, GLOVE.REACH);
      if (q.hurt(GLOVE.DMG, p.facing * GLOVE.VX * (1 + 0.15 * q.frost) * this.drive(p, q), -GLOVE.VY, GLOVE.STUN, at)) this.heavyHit(q, '#ff5050', at.zone === 2 ? 0.1 : 0.07, at);
      sfx.hit(this.pan(q.x));
      this.addShake(0.3);
      this.effects.push(new Sparks(at.x, at.y, '#ff5050', 10, 7, 0.3));
      b.src.rumble?.(1, 0.8, 250);
      a.src.rumble?.(0.3, 0.5, 100);
    }
  }

  /** Lökés: a meglökött elejti a zászlót és a fegyvert; bárki felveheti (az ellenfél is), ő maga csak kicsit később. */
  private disarm(q: Player) {
    this.hoops?.drop(q); this.paint?.drop(q);
    for (const f of this.flags) {
      if (f.carrier !== q) continue;
      f.drop(q.x, q.y - 0.3, q);
      this.effects.push(new FloatText('Elejtette!', q.x, q.y - 1.6, f.color));
    }
    if (!q.weapon || q.away || this.fixedWeapon) return;
    // Helyben pattan fel és esik le: a lökő egy lépéssel elérheti, a meglökött visszafuthat érte
    const t = new Tossed(q.weapon, q, q.x, q.y - 0.7, 0, -6, 1 / 60, false);
    t.loot = { ammo: q.ammo, time: q.weaponTime, from: q };
    this.tossed.push(t);
    q.weapon = null; q.windup = 0; q.pound = false;
  }

  /** Elejtett fegyver felvétele: aki fegyvertelen és hozzáér. */
  private grabLoot(t: Tossed) {
    const l = t.loot!;
    if (this.lava && t.y > this.lava.y) { t.taken = true; return; }
    for (const { p, src } of this.players) {
      if (t.taken || !p.alive || p.robot || p.weapon || t.age < (p === l.from ? REGRAB : GRAB) || Math.abs(p.x - t.x) > 0.45 || t.y < p.y - p.height - 0.2 || t.y > p.y + 0.2) continue;
      p.pickUp(t.kind); p.ammo = l.ammo; p.weaponTime = Math.max(l.time, 5);
      t.taken = true;
      this.effects.push(new FloatText(p === l.from ? WEAPONS[t.kind].name : 'Ellopta!', p.x, p.y - 1.3, p.color));
      sfx.pickup(this.pan(p.x));
      src.rumble?.(0.2, 0.5, 100);
      src.sound?.('pickup');
    }
  }

  /** Buborékpajzs: a támadó pattan vissza róla (lökés, ütés). true, ha volt pajzs. */
  private bounceOff(q: Player, p: Player) {
    if (q.shield <= 0) return false;
    const dir = Math.sign(p.x - q.x) || -p.facing;
    p.knockback(dir * PUSH.VX, -PUSH.VY, PUSH.STUN);
    sfx.bounce(this.pan(q.x));
    this.effects.push(new Sparks((p.x + q.x) / 2, q.y - 0.6, '#9fe8ff', 8, 5, 0.3));
    return true;
  }

  private push(a: Slot) {
    const p = a.p;
    sfx.push(this.pan(p.x));
    let hit = false;
    for (const b of this.players) {
      const q = b.p;
      // Becsúszót nem lehet meglökni: alacsonyan van, a kéz fölötte megy el
      if (!this.canStrike(p, q) || !q.alive || q.invuln > 0 || q.tackle > 0) continue;
      const dx = (q.x - p.x) * p.facing;
      if (dx < -0.2 || dx > PUSH.REACH || Math.abs(q.y - p.y) > PUSH.HEIGHT || this.clashed(p, q)) continue;
      if (this.chairs?.holds(q, p.facing)) { hit = true; continue; }
      // Egyszerre lökik egymást: mindketten hátratántorodnak, senki nem ejt el semmit
      if (!p.robot && !q.robot && q.pushAnim > 0 && q.facing !== p.facing) { this.clash(p, q, '#ffffff', 6); sfx.hit(this.pan(p.x)); hit = true; continue; }
      if (this.bounceOff(q, p)) { hit = true; continue; }
      this.credit(q, p, 'push');
      const f = 1 + 0.15 * q.frost, v = this.drive(p, q);   // a fagyott játékost könnyebb lelökni; nekifutásból nagyobbat lök
      q.shove(p.facing * PUSH.VX * f * v, -PUSH.VY * f, PUSH.STUN, this.reach(p, q, p.facing, 0, PUSH.REACH));
      if (!p.robot) this.disarm(q);   // a robot lökése nem üti ki a fegyvert (csak a játékosoké)
      b.src.rumble?.(0.7, 0.5, 180);
      hit = true;
    }
    if (hit) a.src.rumble?.(0, 0.4, 80);
  }

  /** rec: ha van, a pályát és a játékot (a kijelzők nélkül) ebbe a képkockába fel is veszi a visszajátszáshoz. */
  draw(screen: CanvasRenderingContext2D, showSolid: boolean, rec?: { r: Recorder; f: Frame }) {
    const ppu = this.world.ppu, r = rec?.r, ctx = rec ? rec.r.begin(screen, rec.f, this.time) : screen;
    if (rec) {
      // Közelítve a kép már nem esik a valódi bútorokra, ezért a felvételen a vonalaik mindig látszanak
      drawWorld(screen, this.world, showSolid, this.time);
      rec.r.mark('world'); rec.r.hidden(true); drawWorld(ctx, this.world, true, this.time); rec.r.hidden(false);
      this.focus(rec.f);
      rec.r.mark('modes');
    } else drawWorld(ctx, this.world, showSolid, this.time);
    this.drawZone(ctx, ppu);
    this.stars?.draw(ctx, ppu, this.time);
    this.chairs?.draw(ctx, ppu, this.time);
    this.gifts?.draw(ctx, ppu, this.time);
    this.paint?.draw(ctx, ppu, this.time);
    this.hill?.draw(ctx, ppu, this.time, this.hill.holder === null ? null : this.teamColor(this.hill.holder));
    // A különleges csapások ege a játékosok mögött
    for (const pw of this.powers) if (pw.kind !== 'hole') (pw.kind === 'storm' ? drawStormSky : drawFireSky)(ctx, ppu, this.time, Math.max(0, Math.min(1, (this.time - pw.at) * 1.6, (LEGENDS[pw.kind].dur - this.time + pw.at) * 2)));
    r?.mark('shake');
    ctx.save();
    if (this.shake > 0) {
      const m = this.shake * this.shake * 0.25 * ppu;
      ctx.translate((Math.random() - 0.5) * 2 * m, (Math.random() - 0.5) * 2 * m);
    }
    r?.mark('things');
    for (const pw of this.powers) {
      if (pw.kind === 'hole') drawHole(ctx, ppu, pw.x, pw.y - HOLE.LIFT, HOLE.SIZE, this.time, this.holeFade(pw));
    }
    for (const c of this.crates) c.draw(ctx, ppu, this.time);
    for (const pl of this.planes) pl.draw(ctx, ppu, this.time);
    if (this.heli) {
      if (!this.heli.crate.taken) this.heli.crate.draw(ctx, ppu, this.time);
      if (!this.heli.gone(this.world)) this.heli.draw(ctx, ppu, this.time);
    }
    for (const d of this.debris) { r?.mark(d); d.draw(ctx, ppu); }
    for (const g of this.grenades) { r?.mark(g); g.draw(ctx, ppu, this.time); }
    for (const t of this.tossed) { r?.mark(t); t.draw(ctx, ppu); }
    for (const pe of this.peels) { r?.mark(pe); pe.draw(ctx, ppu); }
    for (const h of this.hooks) { r?.mark(h); h.draw(ctx, ppu); }
    r?.mark('clouds');
    this.clouds?.draw(ctx, ppu, this.time);
    r?.mark('goals');
    this.hoops?.drawBack(ctx, ppu, this.time);
    this.soccer?.drawBack(ctx, ppu, this.time);
    this.freeze?.drawBack(ctx, ppu, this.time);
    r?.mark('horde');
    this.horde?.draw(ctx, ppu, this.time);
    for (const { p } of this.players) { r?.mark(p); drawPlayer(ctx, p, ppu, this.time); }
    r?.mark('balls');
    this.potato?.draw(ctx, ppu, this.time);
    this.gifts?.drawHeld(ctx, ppu);
    this.chairs?.drawFront(ctx, ppu, this.time);
    this.freeze?.draw(ctx, ppu, this.time);
    this.paint?.drawTools(ctx, ppu);
    this.hoops?.draw(ctx, ppu, this.time);
    this.soccer?.draw(ctx, ppu, this.time);
    r?.mark('goalfront');
    this.hoops?.drawFront(ctx, ppu, this.time);
    this.soccer?.drawFront(ctx, ppu);
    for (const f of this.flags) f.draw(ctx, ppu, this.time);
    for (const sh of this.shots) { r?.mark(sh); sh.draw(ctx, ppu); }
    for (const b of this.booms) { r?.mark(b); b.draw(ctx, ppu); }
    for (const m of this.meteors) { r?.mark(m); m.draw(ctx, ppu); }
    for (const c of this.comets) c.draw(ctx, ppu, this.time);
    r?.mark('sky');
    for (const b of this.beacons) b.draw(ctx, ppu, this.time);
    for (const b of this.bolts) drawBoltWarning(ctx, ppu, b, boltEnd(this.world, b.x), this.time);
    this.lava?.draw(ctx, ppu, this.time);
    for (const e of this.effects) { r?.mark(e); e.draw(ctx, ppu); }
    r?.mark('crowns');
    for (const c of this.crowns) if (c.k < 1) crown(ctx, c.x * ppu, c.y * ppu, 0.14 * ppu, '#ffd23b');
    ctx.restore();
    if (this.demo) return;
    if (this.slow > 0) this.drawSlow(screen, ppu);
    this.drawHud(screen, ppu);
  }

  /** A kamerának: hol vannak most a játékosok, a labda és a lövedékek. */
  private focus(f: Frame) {
    for (const { p } of this.players) if (p.alive) { f.who.push(p); f.pos.push(p.x, p.y - p.height * 0.55); }
    const b = this.hoops?.ball ?? this.soccer?.ball;
    if (b) { f.who.push('ball'); f.pos.push(b.x, b.y); }
    // A lövedékek is: a jelenetekben azt követi, amelyik talált
    for (const list of [this.shots, this.grenades, this.booms, this.tossed, this.hooks]) for (const o of list) { f.who.push(o); f.pos.push(o.x, o.y); }
    for (const o of this.gifts?.list ?? []) if (o.thrown) { f.who.push(o); f.pos.push(o.x, o.y - 0.2); }
    if (this.paint?.flying) { f.who.push(this.paint.flying); f.pos.push(this.paint.flying.x, this.paint.flying.y); }
  }

  /** Halálzónák: piros sávok a két szélen, lüktető belső éllel. */
  private drawZone(ctx: CanvasRenderingContext2D, ppu: number) {
    const z = this.zone;
    if (!z || this.finished) return;
    const W = ctx.canvas.width, H = ctx.canvas.height, l = z[0] * ppu, r = z[1] * ppu;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 40, 40, 0.16)';
    // (a kép szélén túl is, mert a visszajátszás kamerája kilóghat)
    ctx.fillRect(-W, -H, W + l, 3 * H);
    ctx.fillRect(r, -H, 2 * W - r, 3 * H);
    strokeStyle(ctx, '#ff3030', ppu * 0.6, 0.6 + 0.4 * Math.sin(this.time * 8));
    ctx.beginPath();
    if (l > 0) { ctx.moveTo(l, -H); ctx.lineTo(l, 2 * H); }
    if (r < W) { ctx.moveTo(r, -H); ctx.lineTo(r, 2 * H); }
    ctx.stroke();
    ctx.restore();
  }

  /** HUD-animációhoz: mikor változott utoljára egy pont vagy élet (kulcs: csapat / játékos). */
  private hudSeen = new Map<unknown, { v: number; at: number }>();
  /** Mennyi ideje változott az érték (Infinity, ha még nem változott). */
  private sinceChange(key: unknown, v: number) {
    const h = this.hudSeen.get(key);
    if (!h) { this.hudSeen.set(key, { v, at: -Infinity }); return Infinity; }
    if (h.v !== v) { h.v = v; h.at = this.time; }
    return this.time - h.at;
  }

  /** Gyakorlás: a következő feladat a játékos feje fölött, mellette a haladás. */
  private drawLessons(ctx: CanvasRenderingContext2D, ppu: number) {
    if (this.countdown > 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(ppu * 0.27)}px system-ui, sans-serif`;
    const n = this.lessons.length, lineH = ppu * 0.36, placed: { x0: number; x1: number; y: number }[] = [];
    for (const s of this.players) {
      const { p } = s;
      if (!p.alive) continue;
      const done = s.lesson! >= n;
      // Vezetett gyakorláson a feladat felül látszik, itt csak a név, és hogy megvan-e
      const text = this.guide && !done ? s.name + (s.lesson! > this.guide.at ? ' ✓' : '') : done ? 'Kész! ✓' : `${s.lesson! + 1}/${n}  ${this.lessons[s.lesson!].text}`;
      const half = ctx.measureText(text).width / 2 + ppu * 0.1;
      const x = Math.max(half, Math.min(ctx.canvas.width - half, p.x * ppu));
      // Ha egy másik felirattal ütközne, fölé kerül
      let y = Math.max(ppu * 0.5, (p.y - 1.35 - faceUp(p.face)) * ppu);
      while (placed.some((b) => x - half < b.x1 && x + half > b.x0 && Math.abs(b.y - y) < lineH)) y -= lineH;
      placed.push({ x0: x - half, x1: x + half, y });
      ctx.globalAlpha = 0.85 + 0.15 * Math.sin(this.time * 4);
      ctx.fillStyle = done ? '#7dff5a' : p.color;
      ctx.shadowColor = '#000'; ctx.shadowBlur = ppu * 0.1;
      ctx.fillText(text, x, y);
    }
    if (this.practiceDoneAt < Infinity) {
      this.note(ctx, 'Mindenki kész!', '#7dff5a');
    }
    ctx.restore();
  }

  /** Élő állás a kép tetején csapatonként (egyéniben játékosonként): pont, csík a célig, a vezetőnél korona;
   *  dombnál jel, ki áll a zónában; zászlórablásnál a zászló állapota. */
  private drawBoard(ctx: CanvasRenderingContext2D, ppu: number, x0: number) {
    const teams = [...this.scores.keys()].sort((a, b) => a - b), colW = ppu * 2.2, y = ppu * 0.42;
    const vals = teams.map((t) => Math.floor(this.scores.get(t)!));
    const inZone = new Set(this.hill ? this.players.filter((s) => this.hill!.contains(s.p)).map((s) => s.p.team) : []);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    teams.forEach((t, i) => {
      const c = this.teamColor(t), cx = x0 + ppu * 0.8 + i * colW, v = vals[i];
      // Pontszerzéskor a szám felugrik
      const since = this.sinceChange(`score${t}`, v), pop = since < 1 ? 1 + 0.6 * Math.exp(-since * 7) : 1;
      ctx.globalAlpha = 1;
      ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = ppu * 0.15;
      ctx.font = `bold ${Math.round(ppu * 0.5)}px system-ui, sans-serif`;
      ctx.save(); ctx.translate(cx, y); ctx.scale(pop, pop); ctx.fillText(this.paint ? `${v}%` : String(v), 0, 0); ctx.restore();
      // Csík a célig
      const bw = colW * 0.7, by = y + ppu * 0.34, bh = ppu * 0.09, k = Math.min(1, v / (this.freeze ? Math.max(8, ...vals) : this.goal));
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.22; ctx.fillRect(cx - bw / 2, by, bw, bh);
      ctx.globalAlpha = 1; ctx.fillRect(cx - bw / 2, by, bw * k, bh);
      if (t === this.lead) crown(ctx, cx - ppu * 0.6, y, ppu * 0.17, '#ffd23b');
      if (inZone.has(t)) {
        // A zónában áll: lüktető zóna-jel (ha többen vannak benne, szürke-fehér)
        ctx.globalAlpha = 0.55 + 0.45 * Math.sin(this.time * 10);
        const zc = this.hill!.contested ? (Math.floor(this.time * 8) % 2 ? '#777777' : '#ffffff') : c;
        ctx.strokeStyle = zc; ctx.lineWidth = Math.max(2, ppu * 0.05); ctx.lineCap = 'round';
        const zx = cx + ppu * 0.62, zw = ppu * 0.17;
        ctx.beginPath(); ctx.moveTo(zx - zw, y - zw); ctx.lineTo(zx - zw, y + zw); ctx.lineTo(zx + zw, y + zw); ctx.lineTo(zx + zw, y - zw); ctx.stroke();
      }
      const f = this.flags.find((o) => o.team === t);
      if (f) this.flagIcon(ctx, f, cx + ppu * 0.62, y, ppu);
    });
    ctx.restore();
  }

  /** Zászló állapota a kijelzőn: otthon (áll), elvitték (villog, a vivő színével), leejtve (halvány, visszaszámlál). */
  private flagIcon(ctx: CanvasRenderingContext2D, f: Flag, x: number, y: number, ppu: number) {
    const h = ppu * 0.42, carried = !!f.carrier;
    ctx.save();
    ctx.globalAlpha = f.dropped ? 0.5 : carried ? 0.5 + 0.5 * Math.sin(this.time * 12) : 1;
    ctx.strokeStyle = ctx.fillStyle = f.color; ctx.lineWidth = Math.max(2, ppu * 0.045); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - h * 0.3, y + h / 2); ctx.lineTo(x - h * 0.3, y - h / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - h * 0.3, y - h / 2); ctx.lineTo(x + h * 0.45, y - h * 0.28); ctx.lineTo(x - h * 0.3, y - h * 0.05); ctx.closePath(); ctx.fill();
    if (carried) {
      // Ki viszi: kis kör a vivő színével
      ctx.globalAlpha = 1; ctx.strokeStyle = f.carrier!.color;
      ctx.beginPath(); ctx.arc(x + h * 0.25, y + h * 0.3, h * 0.17, 0, Math.PI * 2); ctx.stroke();
    } else if (f.dropped) {
      ctx.globalAlpha = 1; ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(ppu * 0.22)}px system-ui, sans-serif`;
      ctx.fillText(String(Math.ceil(FLAG_RETURN - f.dropped)), x + h * 0.3, y + h * 0.35);
    }
    ctx.restore();
  }

  /** Életek a bal felső sarokban (csapatonként csoportosítva), alattuk a kiütések száma. */
  private drawLives(ctx: CanvasRenderingContext2D, ppu: number, x0: number) {
    const lives = this.settings.lives;
    const r = ppu * 0.1, gap = r * 2.8, group = gap * lives + r * 2.5, y = ppu * 0.34;
    const order = this.humans.sort((a, b) => a.p.team - b.p.team);
    let x = x0 + r * 2;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(ppu * 0.2)}px system-ui, sans-serif`;
    order.forEach(({ p }, i) => {
      if (i > 0 && p.team !== order[i - 1].p.team) x += r * 3;
      const since = this.sinceChange(p, p.lives);
      for (let k = 0; k < lives; k++) {
        ctx.save();
        strokeStyle(ctx, p.color, ppu * 0.6, k < p.lives ? 0.9 : 0.15);
        ctx.beginPath();
        ctx.arc(x + k * gap, y, r, 0, Math.PI * 2);
        ctx.stroke();
        // Az épp elvesztett élet szétpattan
        if (k === p.lives && since < 0.6) {
          const q = since / 0.6;
          ctx.globalAlpha = 1 - q;
          ctx.lineWidth *= 1 - q * 0.6;
          ctx.beginPath(); ctx.arc(x + k * gap, y, r * (1 + q * 2.5), 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
      }
      if (p.kills) {
        const ks = this.sinceChange(`k${p.team}${p.color}`, p.kills);
        ctx.fillStyle = p.color; ctx.globalAlpha = ks < 0.8 ? 1 : 0.75;
        ctx.fillText(`${p.kills} KO`, x + ((lives - 1) * gap) / 2, y + r + ppu * 0.2);
      }
      x += group;
    });
    ctx.restore();
  }

  /** Hova kerül a következő közlemény (képkockánként felülről indul). */
  private noteY = 0;
  /** Közlemény a jobb felső sarokban, a menügomb mellett (a kép közepe a játéké); ha több van, egymás alá. t: mióta látszik, dur: meddig. */
  private note(ctx: CanvasRenderingContext2D, text: string, color: string, o: { sub?: string; t?: number; dur?: number; alpha?: number } = {}) {
    const vh = ctx.canvas.height / 100, x = ctx.canvas.width - 9 * vh, max = ctx.canvas.width * 0.45, t = o.t ?? 9, s = 4.6 * vh;
    ctx.save();
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.globalAlpha = o.alpha ?? Math.min(1, ((o.dur ?? Infinity) - t) * 2);
    ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = s * 0.3;
    ctx.font = `bold ${Math.round(s * (1 + 0.35 * Math.exp(-t * 8)))}px system-ui, sans-serif`;
    // Halvány sötét háttér, hogy a mögötte elrepülő gép mellett is olvasható legyen
    const wide = (t2: string, size: number) => { ctx.font = `bold ${Math.round(size)}px system-ui, sans-serif`; return Math.min(max, ctx.measureText(t2).width); };
    const font = ctx.font, w = Math.max(wide(text, s), o.sub ? wide(o.sub, s * 0.5) : 0) + s * 0.6;
    ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(x + s * 0.3 - w, this.noteY, w, s * (o.sub ? 1.85 : 1.2)); ctx.restore();
    ctx.font = font;
    ctx.fillText(text, x, this.noteY + s * 0.6, max);
    this.noteY += s * 1.25;
    if (o.sub) {
      ctx.fillStyle = '#f0f0f0'; ctx.shadowBlur = 0;
      ctx.font = `bold ${Math.round(s * 0.5)}px system-ui, sans-serif`;
      ctx.fillText(o.sub, x, this.noteY + s * 0.2, max);
      this.noteY += s * 0.75;
    }
    ctx.restore();
  }

  /** Állás, alatta az idő (az utolsó percben sárga, az utolsó 10 mp-ben piros és lüktet), a végén „Vége!”. */
  private drawHud(ctx: CanvasRenderingContext2D, ppu: number) {
    const W = ctx.canvas.width;
    this.noteY = ctx.canvas.height * 0.02;
    // Állás, idő és cél kicsiben a bal felső sarokban (a kép közepe a játéké)
    const hp = ppu * HUD_SCALE, x0 = ppu * 0.3;
    if (this.kind === 'practice') this.drawLessons(ctx, ppu);
    else if (!this.usesLives) this.drawBoard(ctx, hp, x0);
    else this.drawLives(ctx, hp, x0);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#bbb';
    const ty = hp * 1.3;
    const left = this.freeze?.left ?? this.timeLeft;   // Fagyos fogócskában a körből hátralévő idő
    if (left !== Infinity) {
      const t = Math.ceil(left), frac = left - Math.floor(left);
      const warn = t <= 10 && !this.finished && this.countdown <= 0, last = t <= FINALE && !this.finished && !this.freeze;
      const size = hp * (warn ? 0.75 + 0.4 * frac * frac : 0.62);
      ctx.font = `bold ${Math.round(size)}px system-ui, sans-serif`;
      ctx.fillStyle = warn ? '#ff4a4a' : last ? '#ffd23b' : '#e8e8e8';
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = warn ? hp * 0.3 : hp * 0.1;
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, x0, ty);
      ctx.textBaseline = 'alphabetic'; ctx.shadowBlur = 0;
      ctx.fillStyle = '#bbb';
    }
    if (this.horde) this.horde.drawHud(ctx, hp, x0, this.timeLeft !== Infinity ? ty + hp * 0.62 : ty);
    if (GAMES[this.kind].goal) {
      ctx.font = `${Math.round(hp * 0.3)}px system-ui, sans-serif`;
      ctx.fillText(this.freeze ? `${this.freeze.round + 1}/${this.freeze.rounds}. kör` : `cél: ${this.goal} ${GAMES[this.kind].goal!.unit}`, x0, left !== Infinity ? ty + hp * 0.55 : ty);
    }
    ctx.textAlign = 'center';
    const bp = ppu * BANNER_SCALE;
    // Visszaszámlálás középen (ilyenkor még áll a játék), utána minden üzenet a sarokban
    if (this.countdown <= 0 && this.countdown > -1) this.note(ctx, this.kind === 'practice' ? 'Hajrá!' : this.freeze ? 'Fussatok!' : 'Harc!', '#ffffff', { t: -this.countdown, dur: 1 });
    if (this.countdown > 0) {
      const n = Math.ceil(this.countdown), k = this.countdown - Math.floor(this.countdown);
      ctx.font = `bold ${Math.round(bp * (1.4 + k * 0.8))}px system-ui, sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = 0.4 + k * 0.6;
      ctx.shadowColor = '#fff'; ctx.shadowBlur = bp * 0.3;
      ctx.fillText(String(n), W / 2, ctx.canvas.height * 0.46);
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      // Melyik játék megy (Vegyesnél fontos), és röviden a szabály
      ctx.font = `${Math.round(bp * 0.32)}px system-ui, sans-serif`;
      // (keskeny képen több sorba törve)
      const lines = [''], again = !!this.freeze?.round, name = again ? `${this.freeze!.round + 1}/${this.freeze!.rounds}. kör` : GAMES[this.kind].name;   // új körnél a szabály már nem kell
      for (const word of again ? [] : GAMES[this.kind].desc.split(' ')) {
        const s = `${lines[lines.length - 1]} ${word}`.trim();
        if (ctx.measureText(s).width > W * 0.92) lines.push(word); else lines[lines.length - 1] = s;
      }
      const top = ctx.canvas.height * 0.2, under = top + bp * (0.7 + 0.4 * lines.length), title = `bold ${Math.round(bp * 0.8)}px system-ui, sans-serif`, small = ctx.font;
      // Sötét háttér, hogy a pálya vonalai ne menjenek át a szövegen
      const wide = Math.max(...lines.map((s) => ctx.measureText(s).width), (ctx.font = title, ctx.measureText(name).width)) / 2 + bp * 0.35;
      const tall = under - top + bp * ((this.lava ? 0.5 : 0) + (this.settings.chaos.length ? 0.5 : 0) + 0.65);
      ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(W / 2 - wide, top - bp * 0.85, wide * 2, tall);
      ctx.fillStyle = '#9fd3ff'; ctx.fillText(name, W / 2, top);
      ctx.font = small;
      lines.forEach((s, i) => ctx.fillText(s, W / 2, top + bp * (0.6 + 0.4 * i)));
      if (this.lava) { ctx.fillStyle = '#ff9a3c'; ctx.fillText(`🌋 Láva: ${lavaText(this.settings.lava)} kezd emelkedni`, W / 2, under); }
      if (this.settings.chaos.length) { ctx.fillStyle = '#ffe680'; ctx.fillText(`Káosz: ${this.settings.chaos.map((k) => CHAOS[k].name).join('  ')}`, W / 2, under + (this.lava ? bp * 0.5 : 0)); }
      if (this.freeze) {
        const c = this.freeze.catcher, text = `${this.slotOf(c).name} a fogó!`, y = ctx.canvas.height * 0.46 + bp * 1.1;
        ctx.font = title;
        const w = ctx.measureText(text).width / 2 + bp * 0.35;
        ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(W / 2 - w, y - bp * 0.8, w * 2, bp * 1.1);
        ctx.fillStyle = ctx.shadowColor = c.color; ctx.shadowBlur = bp * 0.2; ctx.fillText(text, W / 2, y); ctx.shadowBlur = 0;
      }
    }
    if (this.finished) {
      if (!this.readyForResults && this.slow <= 0) this.note(ctx, this.horde?.won ? 'Kitartottatok!' : !this.usesLives && this.goalMet ? `Cél elérve: ${this.goal} ${GAMES[this.kind].goal?.unit ?? ''}!` : this.timeLeft <= 0 ? 'Lejárt az idő!' : 'Vége!', '#ffffff');
    } else if (this.countdown <= 0) {
      const hb = this.horde?.banner, lb = this.legendBanner, ev = this.event, lavaIn = this.lava ? this.lava.startsIn(this.time - COUNTDOWN) : Infinity;
      if (hb && this.time - hb.at < 3) this.note(ctx, hb.text, hb.alarm ? ALARM : OURS, { sub: hb.sub, t: this.time - hb.at, dur: 3 });
      if (lb && this.time - lb.at < 3.5) this.note(ctx, lb.text, '#ffd75a', { sub: lb.sub, t: this.time - lb.at, dur: 3.5 });
      if (ev && this.time - ev.at < 2.5) this.note(ctx, EVENTS[ev.kind].name, '#ffe680', { t: this.time - ev.at, dur: 2.5 });
      // Láva: figyelmeztetés az indulás előtt és után
      if (lavaIn < 4 && lavaIn > -2.5) this.note(ctx, lavaIn > 0 ? `Jön a láva! ${Math.ceil(lavaIn)}` : 'Emelkedik a láva!', '#ff9a3c', { alpha: lavaIn > 0 ? 0.6 + 0.4 * Math.sin(this.time * 12) : Math.min(1, (lavaIn + 2.5) * 2) });
      const cl = this.clouds?.newest;
      if (cl && this.time - cl.at < CLOUD_NOTE) this.note(ctx, `${this.slotOf(cl.p).name} felhőre ült`, cl.p.color, { sub: 'Hógolyózhat tovább: ○ vagy R2', t: this.time - cl.at, dur: CLOUD_NOTE });
      const quiet = this.chairs?.stopped, fm = this.freeze?.message;
      if (quiet != null && quiet < 3) this.note(ctx, 'Megállt a zene! Ülj le!', '#ffe27a', { t: quiet, dur: 3 });
      if (fm) this.note(ctx, fm.text, '#a8e4ff', { t: this.time - fm.at, dur: 3 });
      if (this.zone && this.timeLeft > FINALE - 3) this.note(ctx, 'Utolsó perc! Szűkül a pálya!', '#ff5050', { t: FINALE - this.timeLeft, dur: 3 });
    }
    ctx.restore();
  }
}
