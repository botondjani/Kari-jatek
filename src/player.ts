import { approach, closestSegSeg } from './geom';
import type { Contact } from './body';
import type { Controls } from './input';
import { WEAPON_TIME, WEAPONS, type WeaponKind } from './weapons';

/** Mivel találták el: fegyver, lökés, becsúszás vagy eldobott fegyver. */
export type HitHow = WeaponKind | 'push' | 'slide' | 'toss';
import { World, WALK_NY, type WSeg } from './world';

/** Ennyi féle csúfolódó tánc van (a rajzolás tudja, melyik milyen). */
export const DANCES = 7;
/** Közös táncok (ketten egymás mellett): 7 pacsi, 8 kánkán; ekkora távolságra állnak be hozzá. */
export const DUO_GAP: Record<number, number> = { 7: 0.6, 8: 0.5 };
/** A közös tánc hossza (a pacsi-sor kétszer 1,5 mp), és a csattanások ideje egy soron belül. */
export const DUO_T = 3, CLAPS = [0.4, 0.8, 1.25];
/** Bemutatkozás az ajándékbontásnál: helyenként egy saját tánc (12 piruett, 13 léggitár, 14 hula csillagugrással, 15 kozáktánc),
 *  utána oldalra mutat a következőre. */
export const SOLO = 12, POINT = 16;
/** A győztesek táncai közvetlenül a meccs végén: a látványosak (a bemutatkozó táncok, amik ugrással zárnak, és a fejenpörgés). */
export const SHOW = [12, 13, 14, 15, 6];

/** Egyszeri mozdulatok (csak látvány): foci (a második sor a merészebb: keresztezett, sarkazás, skorpió, pörgő kapásrúgás, csukafejes),
 *  kosár, öröm (twirl: perdülés, salto: szaltó, back: hát mögötti dobás); mennyi ideig tartanak.
 *  Ajándék begyömöszölése, kirántása a puttonyból; lemaradt a székről: térdre rogy vagy toporzékol; dideregés; ijedtében szoborrá fagy. */
export const ACTS = {
  kick: 0.3, volley: 0.42, bicycle: 0.55, header: 0.35, shoot: 0.45, cheer: 0.7,
  stuff: 0.5, yank: 0.55, sulk: 1.7, stomp: 1.7, shiver: 0.9, startle: 9,
  rabona: 0.42, heel: 0.4, scorpion: 0.6, tornado: 0.5, dive: 0.5, twirl: 0.55, salto: 0.55, back: 0.45,
  dunk0: 1.12, dunk1: 1.14, dunk2: 1.24, dunk3: 1.32, dunk4: 1.28, dunk5: 1.34,
};
/** Zsákolásonként mennyi ideig repül a gyűrűig: egykezes, kétkezes, szélmalom, láb alatt átvett, 360 fokos, szaltós. */
export const DUNK_FLY = [0.42, 0.44, 0.54, 0.62, 0.58, 0.64];
/** A repülés ekkora részénél kezdi lecsapni a labdát (előtte a csúcson hátrafeszül); ilyen gyorsan leng a gyűrűn lógva. */
export const SLAM_AT = 0.84, SWING_W = 8.4;
export type Act = keyof typeof ACTS;
/** Öröm (csillag, gól): magasba emelt karok, perdülés vagy a levegőben szaltó. */
export const joy = (p: Player): Act => (Math.random() < 0.3 ? 'cheer' : !p.grounded && Math.random() < 0.6 ? 'salto' : 'twirl');

/** Mozgási állandók. Egység = karaktermagasság, idő = másodperc. */
export const P = {
  R: 0.2,          // test sugara (kapszula)
  H: 1.0,          // magasság
  RUN: 6.5,
  ACC_GROUND: 60,
  DEC_GROUND: 50,
  ACC_AIR: 32,
  GRAVITY: 38,
  JUMP_V: 13,      // ~2,2 karaktermagasság
  SPRING_V: 19,    // ugródeszka: ~4,75 karaktermagasság
  JUMP_CUT: 0.45,  // korán elengedett ugrás
  MAX_FALL: 18,
  /** Falba kapaszkodva (a fal felé nyomva a kart) erre a sebességre fékeződik, ekkora lassulással. */
  WALL_SLIDE: 1.8,
  WALL_BRAKE: 160,
  WALLJUMP_VX: 7.5,
  WALLJUMP_VY: 12.5,
  WALLJUMP_LOCK: 0.18,
  /** Dupla ugrás (a levegőben még egy, kisebb): ~1,4 karaktermagasság. */
  AIRJUMP_V: 10.5,
  COYOTE: 0.1,
  BUFFER: 0.12,
  POP: 0.3,
  DROP: 0.1,       // ennyi ideig nem áll meg átjárható platformon (épp átér rajta, az alatta lévőn már megáll)
  DROP_V: 8,       // átesés kezdősebessége lefelé
  SNAP: 0.3,
  RESPAWN: 1.2,
  INVULN: 3.0,
  /** Fagyás (hógolyótól): ennyi egységet enged fel másodpercenként. */
  FROST_DECAY: 0.25,
  /** A második hógolyótól ennyivel lassul (találatonként), legfeljebb ennyire. */
  FROST_SLOW: 0.15, FROST_MIN: 0.6,
  LIVES: 3,
  PUSH_CD: 0.6,
  PUSH_ANIM: 0.15,
  HP: 100,
  HIT_FLASH: 0.1,
  SWING: 0.2,
  /** Ha a kard, kesztyű talál, a mozdulat innen folytatódik: a penge az ütés pillanatában már a célnál van. */
  CONTACT: 0.14,
  /** Becsúszás: kezdősebesség, hossz, újratöltés; közben alacsony (a lövés és a lökés fölötte elmegy). */
  SLIDE_V: 11,
  SLIDE_T: 0.42,
  SLIDE_CD: 0.9,
  SLIDE_FRICTION: 12,
  LOW_H: 0.5,
  /** Elgáncsolva ennyi ideig fekszik. */
  DOWN_T: 0.9,
  /** Futás közben lábon találva ennyi ideig fekszik; a levegőben ennyiszer messzebb repül minden találattól. */
  STUMBLE_T: 0.5,
  AIR_KNOCK: 1.2,
  /** Kalapács: felemelés ideje a lecsapás előtt; levegőben lefelé csap (ekkora sebességgel zuhan). */
  WINDUP: 0.22,
  POUND_V: 20,
  /** Csúfolódó tánc hossza (közben nem irányít, és bárki eltalálhatja). */
  DANCE: 1.5,
  /** Buborékpajzs ideje; közben nem sebezhető, a lövedékek és lökések visszapattannak róla. */
  SHIELD: 10,
  /** Csáklya: ekkora sebességgel húzza oda, legfeljebb ennyi ideig. */
  PULL_V: 14,
  PULL_T: 0.9,
  CLIMB_V: 22,
  CLIMB_T: 0.7,
};

/** Káosz-módosítók (a meccs egészére, egy közös objektum): gravitáció, ugrás, tapadás, méret, fej. */
export interface Mods {
  grav: number; jump: number;
  /** Talajon a gyorsulás és fékezés szorzója (jégen kicsi). */
  grip: number;
  /** A figura mérete (törpék). */
  scale: number;
  /** Óriásfej: ennyivel magasabb a test (a fej fölötte nagyobb), világegységben. */
  head: number;
}
export const NO_MODS: Mods = { grav: 1, jump: 1, grip: 1, scale: 1, head: 0 };

/** A sebzés szorzója testrészenként: láb, törzs, fej. */
const ZONE_DMG = [0.7, 1, 1.5];
/** Buborékpajzs: az álló testhez méretezve, hogy becsúszáskor, eleséskor se zsugorodjon. */
const standH = (p: Player) => (P.H + p.mods.head) * p.mods.scale;
export const shieldR = (p: Player) => standH(p) / 2 + 0.3 * p.mods.scale;
export const shieldCY = (p: Player) => p.y - standH(p) / 2;

export class Player {
  x = 0; y = 0; vx = 0; vy = 0;   // x,y = talppont
  grounded = false;
  groundOneway = false;
  /** Falérintés: a fal normáljának iránya (+1: bal oldali fal, -1: jobb oldali), 0 ha nincs. */
  wallDir = 0;
  /** Van-e még levegőben ugrása (földet vagy falat érve újra lesz). */
  airJump = true;
  facing = 1;
  phase = 0;
  alive = false;
  lives: number;
  kills = 0;
  deaths = 0;
  /** Mikor esett ki végleg (játékidő); amíg játékban van, Infinity. */
  outAt = Infinity;
  /** Gépi ellenfél (Hordák): más a feje, nem vesz fel ládát. */
  robot = false;
  /** Futási sebesség szorzója (a zászlót vivő robot lassabb). */
  speed = 1;
  /** Ki találta el utoljára és mikor (a kiütés jóváírásához). */
  lastHitBy: Player | null = null;
  lastHitAt = -Infinity;
  lastHitHow: HitHow | null = null;
  /** Mennyi ideje áll stabilan a földön (nem kábult): a találat után ennyi idővel már magához tért. */
  steady = 0;
  /** Újraéledés utáni sebezhetetlenség hátralévő ideje. */
  invuln = 0;
  /** Fagyás: minden hógolyótalálat növeli, és minél nagyobb, annál messzebbre repül a következő találattól vagy lökéstől. */
  frost = 0;
  /** Fagyos fogócska: jégbe fagyva (a mozdulata is megáll); ő a fogó (jégkorona van rajta). */
  iced = false; icy = false;
  pushAnim = 0;
  /** Hányszor lökték meg vagy találták el (a rajzolás ebből tudja, mikor ránduljon). */
  jolts = 0;
  /** Az utolsó lökés, találat: hol érte (0 talp … 1 fejtető; null: az egész testét), és merre löki (−1, 1). */
  hitH: number | null = null;
  hitDir = 1;
  /** Merre pördül tőle (a súlypontja fölött érte: a lökés irányába, alatta: ellenkezőleg), és a levegőben érte-e. */
  hitSpin = 1;
  hitAir = false;
  /** Hányszor ugrott, és az utolsó milyen volt (1 talajról, 2 falról, 3 ugródeszkáról): a rajzolás ebből indítja a szaltót. */
  jumps = 0;
  jumpKind = 0;
  /** Hány ütést, lövést védett ki (összecsapás, hárítás): a kupa díjaihoz. */
  blocks = 0;
  /** A meccs vége után ünnepel (csak a rajzolás és az ugrálás használja). */
  cheering = false;
  /** Rejtett életerő: nincs kiírva, csak felvillanás jelzi a találatot. */
  hp: number = P.HP;
  hitFlash = 0;
  weapon: WeaponKind | null = null;
  /** A fegyverben maradt lövések, és meddig tart még (utána eltűnik). */
  ammo = 0;
  weaponTime = 0;
  /** Felvétel után: a fegyver egy pillanatra nagyobb (felugrik a kézbe). */
  pop = 0;
  /** Ebben a lépésben fogyott el vagy járt le a fegyvere. */
  lostWeapon = false;
  /** Becsúszás: hátralévő idő és irány; kiket gáncsolt már el ebben a csúszásban. */
  tackle = 0;
  tackleDir = 1;
  tackleHits = new Set<Player>();
  /** Ebben a lépésben kezdett becsúszni. */
  tackled = false;
  private tackleCd = 0;
  private prevSlide = false;
  /** Elgáncsolva fekszik: hátralévő idő és melyik irányba esett. */
  down = 0;
  downDir = 1;
  /** Lövés utáni visszarúgás a karban (1-ről fogy 0-ra). */
  kick = 0;
  /** A bumeráng repül (nincs a kézben). */
  away = false;
  /** Kalapács: hátralévő felemelési idő; pound: levegőből lecsap, földet éréskor csattan. */
  windup = 0;
  pound = false;
  /** Ebben a lépésben csapott le a kalapáccsal: 1 állva, 2 levegőből (nagyobb lökéshullám). */
  slammed = 0;
  /** Ebben a lépésben dobta el (△) ezt a fegyvert. */
  tossed: WeaponKind | null = null;
  /** Ebben a lépésben elfogyott vagy lejárt fegyver (az eldobás animációjához). */
  lost: WeaponKind | null = null;
  mods: Mods = NO_MODS;
  /** Csúfolódó tánc: hátralévő idő, eltelt idő, melyik a 3 közül (véletlen). */
  dance = 0;
  danceT = 0;
  danceKind = 0;
  /** Akivel épp közösen táncol (a Game párosítja őket). */
  duo: Player | null = null;
  /** Rajta van-e a mikulássapka (erős ütéstől lerepül), és viseli-e a vezető koronáját: csak látvány. */
  hat = true;
  crown = false;
  /** Kinek a fényképe a feje (a neve), ha van. */
  face = '';
  /** A tánc kezdetén már nyomta a kart: addig nem szakítja meg vele, amíg el nem engedi. */
  private danceHeld = false;
  /** Egyszeri mozdulat: melyik, mióta (ha letelt, null), és hányadik (a rajzolás ebből veszi észre az újat). */
  doing: Act | null = null;
  doingT = 0;
  /** Amit a kezében tart (labda, bomba, ecset): a fogás helye a talpponthoz képest; two: két kézzel; other: a másik kezével. */
  carry: { x: number; y: number; two: boolean; other?: boolean; /** Állva pattogtat: rogyaszt. */ low?: boolean; /** Ennyire hajol le érte, rogyaszt a súlya alatt (0..1). */ dip?: number; /** A gyűrűt fogja. */ rim?: boolean } | null = null;
  /** Széken ül (Székfoglaló). */
  sitting = false;
  /** Hogyan ül: 0 kéz a térden, 1 hátradől, tarkóra tett kézzel, 2 könyököl (gondolkodó), 3 integet, mint egy király. */
  sitKind = 0;
  /** A más puttonyában kotorászik: mióta (mp). */
  dig: number | null = null;
  /** A jeget dörzsöli egy megfagyott társán. */
  rub = false;
  /** A gyűrűn lóg: mióta, és mennyire húzza fel magát (0..1); a rajzhoz. */
  grip: { t: number; pull: number; /** Mennyire lendül előre a lába a testéhez képest. */ lag?: number } | null = null;
  /** Zsákolásnál a test dőlése (radián), egyébként null. */
  lean: number | null = null;
  /** Ebben a lépésben kezdett táncolni. */
  danced = false;
  private prevTaunt = false;
  /** Buborékpajzs hátralévő ideje. */
  shield = 0;
  /** Csáklya húzza ide (a test közepét); t: meddig még. */
  /** Csáklyával ránt valaki: vízszintesen felé húz (a gravitáció hat, így szakadékba is eshet). */
  pull: { by: Player; t: number } | null = null;
  /** Mászóhorog: egyenesen a beakadás felé húzza a dobóját. */
  climb: { x: number; y: number; t: number } | null = null;
  /** Külső sodrás (fekete lyuk): ebben a lépésben ennyivel mozdul még; a Game minden lépés előtt beállítja. */
  drift = { x: 0, y: 0 };
  /** Egységnyi célzási irány; ha nem céloz, a nézési irány. */
  aimX = 1; aimY = 0;
  aiming = false;
  /** Magától céloz egy ellenfélre (a jobb kar nincs kitérítve). */
  assisted = false;
  /** Ebben a lépésben lő a fegyverrel. */
  firing = false;
  /** Hányszor lőtt, dobott vagy csapott (a rajz ebből veszi észre). */
  shots = 0;
  /** Ebben a lépésben ugrott: 1 talajról, 2 falról. */
  jumped = 0;
  /** Ebben a lépésben erről az ugródeszkáról pattant fel. */
  bounced: WSeg | null = null;
  private onSpring: WSeg | null = null;
  /** Ebben a lépésben ért földet ekkora sebességgel (0, ha nem). */
  landed = 0;
  swing = 0;
  private weaponCd = 0;
  /** Gyors egymásutánban leadott lövések (0–2): ennyivel jobban szór a fegyver; kb. egy másodperc alatt megnyugszik. */
  heat = 0;
  private prevDrop = false;
  /** Ebben a lépésben lökött. */
  pushing = false;
  private pushCd = 0;
  private prevFire = false;
  private respawnTimer = 0;
  private coyote = 0;
  private wallCoyote = 0;
  private lastWallDir = 0;
  private buffer = 0;
  private lock = 0;
  private drop = 0;
  private canCut = false;
  private prevJump = false;

  constructor(readonly color: string, lives: number = P.LIVES, readonly team = 0) { this.lives = lives; }

  get wantsRespawn() { return !this.alive && this.lives > 0 && this.respawnTimer <= 0; }

  spawn(w: World, avoid: { x: number; y: number }[] = []) {
    const p = w.spawnPoint(avoid);
    this.x = p.x; this.y = p.y; this.vx = this.vy = 0;
    this.alive = true; this.grounded = false; this.wallDir = 0;
    this.invuln = P.INVULN;
    this.hp = P.HP;
    this.weapon = null;
    this.away = this.pound = false;
    this.windup = this.kick = 0;
    this.tackle = this.down = 0;
    this.lastHitBy = null;
    this.frost = 0; this.airJump = true; this.doing = null; this.carry = null; this.lean = this.grip = null;
    this.shield = 0; this.pull = this.climb = null; this.dance = 0; this.sitting = this.iced = this.rub = false; this.dig = null;
    this.hat = true;
  }

  /** Mozdulat indítása (a fontosabbat, pl. rúgást, az öröm nem szakítja félbe). */
  act(a: Act) { if ((a === 'cheer' || a === 'twirl' || a === 'salto') && this.doing && this.doing !== 'shoot') return; this.doing = a; this.doingT = 0; }
  stopAct() { this.doing = null; }

  /** A lába még (vagy az előbb még) a talajon volt: ki tud támasztani egy lökést. */
  private get footed() { return this.grounded || this.coyote > 0; }

  /** Találat: lendület és sebzés; hit: hol érte (null: az egész testét, pl. robbanás). Fejen jobban fáj és jobban megkábul,
   *  lábon kevésbé, de futás közben elesik tőle. false, ha nem hatott (sebezhetetlen). */
  hurt(dmg: number, kx: number, ky: number, stun: number, hit: Contact | null = null): boolean {
    if (!this.alive || this.invuln > 0 || this.shield > 0) return false;
    const z = hit?.zone, f = z === 0 ? 0.6 : z === 2 ? 0.85 : 1, run = this.vx, footed = this.footed;
    this.shove(kx * f + run * 0.3, ky * f, stun * (z === 0 ? 0.7 : z === 2 ? 1.4 : 1), hit, Math.sign(kx) || undefined);
    this.hitFlash = P.HIT_FLASH;
    this.hp -= z === undefined || hit!.flat ? dmg : dmg * ZONE_DMG[z];
    if (this.hp <= 0) this.die();
    else if (z === 0 && footed && Math.abs(run) > 4 && dmg >= 15 && this.tackle <= 0 && this.down <= 0) {
      this.down = P.STUMBLE_T; this.downDir = -Math.sign(run); this.windup = 0; this.pound = false;   // előre bukik
    }
    return true;
  }

  /** Lökés egy adott testrészen; a levegőben nincs mibe megkapaszkodnia: messzebb repül. */
  shove(vx: number, vy: number, stun: number, hit: Contact | null, dir?: number) {
    const air = this.footed ? 1 : P.AIR_KNOCK, d = dir ?? (Math.sign(vx) || -this.facing), onHead = this.dance > 0 && this.danceKind === 6 && this.grounded;
    this.knockback(vx * air, vy, stun, hit && [0.2, 0.6, 0.9][hit.zone], d);
    if (onHead) { this.down = P.STUMBLE_T; this.downDir = d; }   // fejenpörgés közben: eldől
    if (hit) this.hitSpin = hit.y < this.y - this.height / 2 ? d : -d;
  }

  pickUp(w: WeaponKind) {
    this.weapon = w; this.weaponCd = 0.15; this.ammo = WEAPONS[w].ammo; this.weaponTime = WEAPON_TIME; this.pop = P.POP;
    this.away = this.pound = false; this.windup = 0;
  }

  /** A fegyver elvesztése (elfogyott, lejárt): az eldobás animációjához megjegyzi. */
  loseWeapon() {
    if (!this.away) this.lost = this.weapon;
    this.weapon = null; this.lostWeapon = true;
    this.away = this.pound = false; this.windup = 0;
  }

  /** Testmagasság a találatokhoz: becsúszva és fekve alacsony. */
  get height() { return ((this.tackle > 0 || this.down > 0 ? P.LOW_H : P.H) + this.mods.head) * this.mods.scale; }

  /** Épp becsúszik felé (vagy már alatta van): ez gáncs, nem érintés. */
  slidesAt(q: Player) { return this.tackle > 0 && (q.x - this.x) * this.tackleDir > -0.4; }

  /** Elgáncsolták: elesik, rövid ideig fekszik. false, ha nem hatott. */
  trip(dir: number, k = 1): boolean {
    if (!this.alive || this.invuln > 0 || this.down > 0 || this.shield > 0) return false;
    this.dance = 0;
    this.knockback(dir * 3.5 * k, -5, 0);
    this.down = P.DOWN_T; this.downDir = dir; this.tackle = 0; this.windup = 0; this.pound = false;
    return true;
  }

  /** A falba kapaszkodik (lefelé csúszva a fal felé nyomja a kart). */
  gripping = false;

  /** Lökés vagy találat: a lendület felülírja a mozgást, rövid ideig gyengébb az irányítás. */
  knockback(vx: number, vy: number, stun: number, h: number | null = null, dir = Math.sign(vx) || -this.facing) {
    this.vx = vx; this.vy = vy;
    this.jolts++;
    this.hitH = h; this.hitDir = dir;
    this.hitSpin = h !== null && h < 0.36 ? -dir : dir; this.hitAir = !this.footed;
    this.lock = Math.max(this.lock, stun);
    this.pull = this.climb = null;
    this.dance = 0;
    this.grounded = false;
    this.canCut = false;
  }

  /** Épp átesik az átjárható platformon (lefelé + ugrás). */
  get dropping() { return this.drop > 0; }

  /** Falon csúszik (lecsapás vagy mászóhorog közben nem: olyankor elsuhan a fal mellett). */
  get sliding() { return !this.grounded && !this.pound && !this.climb && this.wallDir !== 0 && this.vy > 0; }

  update(c: Controls, w: World, dt: number) {
    this.pushing = false;
    this.firing = false;
    this.tackled = false;
    this.lostWeapon = false;
    this.slammed = 0;
    this.tossed = this.lost = null;
    this.danced = false;
    this.jumped = 0;
    this.landed = 0;
    this.bounced = null;
    this.gripping = false;
    if (this.doing && (this.doingT += dt) > ACTS[this.doing]) this.doing = null;
    if (!this.alive) {
      this.respawnTimer -= dt;
      return;
    }
    // Tánc (L1): a földön, ha épp nem csinál mást; a 3 tánc közül véletlenül jön egy
    const busyNow = this.tackle > 0 || this.down > 0 || this.windup > 0 || this.pound || !!this.pull || !!this.climb;
    if (c.taunt && !this.prevTaunt && this.grounded && !busyNow && this.dance <= 0) {
      this.dance = P.DANCE; this.danceT = 0; this.danceKind = Math.floor(Math.random() * DANCES); this.danced = true;
      this.danceHeld = Math.abs(c.moveX) > 0.3;
    }
    this.prevTaunt = c.taunt;
    // Bármi más gomb vagy a kar elmozdítása félbeszakítja a táncot (és a mozdulat rögtön végre is hajtódik)
    if (this.dance > 0 && !this.cheering) {
      if (Math.abs(c.moveX) < 0.3) this.danceHeld = false;
      if ((c.jump && !this.prevJump) || (c.fire && !this.prevFire) || (c.slide && !this.prevSlide) || (c.drop && !this.prevDrop)
        || (Math.abs(c.moveX) > 0.5 && !this.danceHeld)) this.dance = 0;
    }
    if (this.dance > 0) {
      this.dance = Math.max(0, this.dance - dt); this.danceT += dt;
      // Közös tánchoz beállnak egymás mellé
      const dx = this.duo ? this.duo.x - this.x : 0, off = this.duo ? Math.abs(dx) - DUO_GAP[this.danceKind] * this.mods.scale : 0;
      const moveX = Math.abs(off) > 0.03 ? Math.sign(dx) * Math.max(-0.35, Math.min(0.35, off * 2)) : 0;
      c = { ...c, moveX, moveY: 0, jump: false, fire: false, slide: false, drop: false };
    }
    // Elgáncsolva vagy csáklyán: nem irányít (karddal viszont elvághatja a kötelet)
    if (this.pull) c = { ...c, moveX: 0, moveY: 0, jump: false, fire: c.fire && this.weapon === 'sword', slide: false, drop: false };
    if (this.down > 0) {
      this.down = Math.max(0, this.down - dt);
      c = { ...c, moveX: 0, moveY: 0, jump: false, fire: false, slide: false, drop: false };
    }
    this.invuln = Math.max(0, this.invuln - dt);
    this.frost = Math.max(0, this.frost - dt * P.FROST_DECAY);
    this.shield = Math.max(0, this.shield - dt);
    this.pushAnim = Math.max(0, this.pushAnim - dt);
    this.pushCd = Math.max(0, this.pushCd - dt);
    this.tackleCd = Math.max(0, this.tackleCd - dt);
    const busy = this.tackle > 0 || this.down > 0 || this.windup > 0 || this.pound;
    // Fegyver nélkül a „lövés” gomb lök
    if (!this.weapon && !busy && c.fire && !this.prevFire && this.pushCd <= 0) {
      this.pushing = true; this.pushCd = P.PUSH_CD; this.pushAnim = P.PUSH_ANIM;
    }
    this.prevFire = c.fire;
    // Becsúszás: a földön és a levegőben is
    if (c.slide && !this.prevSlide && !busy && this.tackleCd <= 0) {
      this.tackleDir = c.moveX ? Math.sign(c.moveX) : this.facing;
      this.facing = this.tackleDir;
      this.vx = this.tackleDir * Math.max(P.SLIDE_V, Math.abs(this.vx));
      this.tackle = P.SLIDE_T; this.tackleCd = P.SLIDE_CD; this.tackled = true;
      this.tackleHits.clear();
    }
    this.prevSlide = c.slide;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.pop = Math.max(0, this.pop - dt);
    this.swing = Math.max(0, this.swing - dt);
    this.kick = Math.max(0, this.kick - dt * 7);
    this.weaponCd = Math.max(0, this.weaponCd - dt);
    this.heat = Math.max(0, this.heat - dt * 1.2);

    // Célzás: jobb kar; ha nincs kitérítve, a nézési irány
    this.aiming = c.aimX !== 0 || c.aimY !== 0;
    if (this.aiming) {
      this.aimX = c.aimX; this.aimY = c.aimY;
      if (Math.abs(c.aimX) > 0.2) this.facing = Math.sign(c.aimX);
    }
    if (c.drop && !this.prevDrop && this.weapon) {
      if (!this.away) this.tossed = this.weapon;
      this.weapon = null; this.away = this.pound = false; this.windup = 0;
    }
    this.prevDrop = c.drop;
    if (this.weapon && (this.weaponTime -= dt) <= 0) this.loseWeapon();
    // Kalapács: felemelés után lecsap
    if (this.windup > 0 && (this.windup -= dt) <= 0) { this.windup = 0; this.slammed = 1; this.swing = P.SWING; }
    if (this.weapon && !busy && !this.away && c.fire && this.weaponCd <= 0) {
      this.firing = true; this.shots++;
      this.weaponCd = WEAPONS[this.weapon].cooldown;
      if (this.weapon === 'sword' || this.weapon === 'glove') this.swing = P.SWING;
      if (this.weapon === 'pistol' || this.weapon === 'shotgun' || this.weapon === 'laser') this.kick = 1;
      if (this.weapon === 'hammer') {
        if (this.grounded) this.windup = P.WINDUP;
        else { this.pound = true; this.vy = Math.max(this.vy, P.POUND_V); this.canCut = false; }
      }
    }
    // Aki támad, elveszti az újraéledési védelmet
    if (this.firing || this.pushing || this.tackled) this.invuln = 0;
    const jumpPressed = c.jump && !this.prevJump;
    this.prevJump = c.jump;
    // Becsúszás félbehagyása: ugrás (a földön fel is ugrik) vagy hátrafelé nyomva
    if (this.tackle > 0 && !this.tackled && (jumpPressed || c.moveX * this.tackleDir < -0.5)) {
      this.tackle = 0; this.vx = Math.max(-P.RUN, Math.min(P.RUN, this.vx)) * (jumpPressed ? 1 : 0.3);
    }
    this.buffer = jumpPressed ? P.BUFFER : Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? P.COYOTE : Math.max(0, this.coyote - dt);
    if (!this.grounded && this.wallDir) { this.wallCoyote = P.COYOTE; this.lastWallDir = this.wallDir; }
    else this.wallCoyote = Math.max(0, this.wallCoyote - dt);
    this.lock = Math.max(0, this.lock - dt);
    this.drop = Math.max(0, this.drop - dt);
    this.steady = this.grounded && this.lock <= 0 ? this.steady + dt : 0;

    // Vízszintes mozgás; becsúszás és kalapácsemelés közben csak lassul
    const m = this.mods;
    if (this.tackle > 0 || this.windup > 0) {
      this.tackle = Math.max(0, this.tackle - dt);
      this.vx = approach(this.vx, 0, (this.windup > 0 ? P.DEC_GROUND : P.SLIDE_FRICTION) * m.grip * dt);
    } else {
      let acc = this.grounded ? (c.moveX ? P.ACC_GROUND : P.DEC_GROUND) * m.grip : P.ACC_AIR;
      if (this.lock > 0 || this.pound) acc *= 0.25;
      if (this.down > 0) acc = this.grounded ? P.DEC_GROUND * 0.5 * m.grip : 0;
      if (this.iced) acc = this.grounded ? 7 * m.grip : 1;   // a jégtömb messzire siklik
      this.vx = approach(this.vx, c.moveX * P.RUN * this.speed * Math.max(P.FROST_MIN, 1 - P.FROST_SLOW * Math.max(0, this.frost - 1)), acc * dt);
      if (c.moveX && this.lock <= 0 && !this.aiming) this.facing = Math.sign(c.moveX);
    }
    if (!this.aiming) { this.aimX = this.facing; this.aimY = 0; }

    // Gravitáció, falon csúszás (lecsapáskor gyorsabban zuhan)
    this.vy = Math.min(this.vy + P.GRAVITY * m.grav * dt, this.pound ? P.POUND_V : P.MAX_FALL * Math.sqrt(m.grav));
    // Kapaszkodás: nem azonnal áll meg, hanem fékeződik (addig szikrázik)
    this.gripping = this.sliding && c.moveX * this.wallDir < 0;
    if (this.gripping && this.vy > P.WALL_SLIDE) this.vy = Math.max(P.WALL_SLIDE, this.vy - P.WALL_BRAKE * dt);
    // Csáklya: a rántó felé húzza; odaérve (vagy ha letelt, vagy a rántó meghalt) elengedi
    if (this.pull) {
      const by = this.pull.by, dx = by.x - this.x;
      if (Math.abs(dx) < 0.9 || !by.alive || (this.pull.t -= dt) <= 0) { this.pull = null; this.vx *= 0.3; }
      else this.vx = Math.sign(dx) * P.PULL_V;
    }
    // Mászóhorog: egyenesen a beakadás felé húzza; odaérve (vagy ha letelt) elengedi, a lendület egy része megmarad
    if (this.climb) {
      const dx = this.climb.x - this.x, dy = this.climb.y - (this.y - 0.5), d = Math.hypot(dx, dy);
      if (d < 0.6 || (this.climb.t -= dt) <= 0) { this.climb = null; this.vx *= 0.6; this.vy *= 0.6; }
      else { this.vx = (dx / d) * P.CLIMB_V; this.vy = (dy / d) * P.CLIMB_V; this.canCut = false; }
    }

    // Átesés az átjárható platformon: elég lefelé nyomni
    if (this.grounded && this.groundOneway && c.moveY > 0.5 && !this.pound && this.windup <= 0) {
      this.drop = P.DROP; this.buffer = 0; this.grounded = false; this.vy = P.DROP_V;   // lendülettel le, ne lassan csússzon
    }
    // Ugrás
    let jumped = false;
    if (this.buffer > 0 && !this.pound && this.windup <= 0) {
      if (this.coyote > 0) {
        this.vy = -P.JUMP_V * m.jump; jumped = true; this.jumped = 1;
      } else if (this.wallCoyote > 0) {
        this.vy = -P.WALLJUMP_VY * m.jump;
        this.vx = this.lastWallDir * P.WALLJUMP_VX;
        this.facing = this.lastWallDir;
        this.lock = P.WALLJUMP_LOCK;
        jumped = true; this.jumped = 2;
      } else if (this.airJump && this.vy > -P.AIRJUMP_V * m.jump && this.lock <= 0 && this.down <= 0 && !this.pull && !this.climb && (this.buffer <= dt || !this.nearFooting(w))) {
        // Dupla ugrás (gyorsabb emelkedést, pl. ugródeszka után, nem fékez le); ha épp földet vagy falat ér, inkább az előre megnyomott rendes ugrás (falugrás) jön
        this.vy = -P.AIRJUMP_V * m.jump; jumped = true; this.jumped = 4; this.airJump = false;
        if (c.moveX) { if (this.vx * Math.sign(c.moveX) < P.RUN * 0.7) this.vx = c.moveX * P.RUN * 0.7 * this.speed; this.facing = Math.sign(c.moveX); }
      }
      if (jumped) { this.jumps++; this.jumpKind = this.jumped; this.buffer = this.coyote = this.wallCoyote = 0; this.canCut = true; this.grounded = false; this.tackle = 0; }
    }
    if (this.canCut && !c.jump && this.vy < 0) { this.vy *= P.JUMP_CUT; this.canCut = false; }
    if (this.vy >= 0) this.canCut = false;

    // Mozgatás részlépésekben, hogy gyorsan se essen át a vonalakon
    const wasGrounded = this.grounded, vyBefore = this.vy;
    this.grounded = false; this.groundOneway = false; this.wallDir = 0; this.onSpring = null;
    const mx = this.vx + this.drift.x, my = this.vy + this.drift.y;
    this.drift.x = this.drift.y = 0;
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(mx), Math.abs(my)) * dt) / (P.R * 0.5)));
    for (let i = 0; i < steps; i++) {
      const prevY = this.y;
      this.x += (mx * dt) / steps;
      this.y += (my * dt) / steps;
      this.collide(w, prevY);
    }

    // Lejtőn lefelé és lépcsőn a talajhoz tapad
    if (wasGrounded && !this.grounded && !jumped && this.vy >= 0 && this.drop <= 0) {
      const sx = this.x, sy = this.y, svx = this.vx, svy = this.vy, swd = this.wallDir;
      this.y += P.SNAP;
      this.collide(w, sy);
      if (!this.grounded) { this.x = sx; this.y = sy; this.vx = svx; this.vy = svy; this.wallDir = swd; }
    }

    if (this.grounded || this.wallDir) this.airJump = true;
    if (!wasGrounded && this.grounded) this.landed = vyBefore;
    if (this.pound && this.grounded) { this.pound = false; this.slammed = 2; this.swing = P.SWING; }
    // Ugródeszka: aki ráér, felpattan (a teljes magasságra, akár nyomja az ugrást, akár nem)
    if (this.grounded && this.onSpring) {
      this.vy = -P.SPRING_V * this.mods.jump;
      this.grounded = false; this.canCut = false;
      this.jumped = 3; this.bounced = this.onSpring; this.jumps++; this.jumpKind = 3;
    }
    if (this.sliding) this.facing = this.wallDir;
    if (this.grounded) this.phase += Math.abs(this.vx) * dt * 2.2;

    // Kiesés a kép oldalán vagy alján; a teteje nyitott
    if (this.x < 0 || this.x > w.W || this.y - P.H * 0.5 > w.H) this.die();
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.lives--;
    this.respawnTimer = P.RESPAWN;
  }

  /** Mindjárt földet vagy falat ér (az előre megnyomott ugrás arra vár). */
  private nearFooting(w: World) {
    const ahead = Math.sign(this.vx) * (P.R + 0.3);
    return w.segs.some((s) => (this.vy > 0 && s.walkable && closestSegSeg(this.x, this.y, this.x, this.y + 0.2 + this.vy * 0.06, s.ax, s.ay, s.bx, s.by).d2 < 1e-6)
      || (s.kind === 'solid' && !s.walkable && ahead !== 0 && closestSegSeg(this.x, this.y - 0.5, this.x + ahead, this.y - 0.5, s.ax, s.ay, s.bx, s.by).d2 < 1e-6));
  }

  private collide(w: World, prevY: number) {
    for (let iter = 0; iter < 3; iter++) {
      let hit = false;
      for (const s of w.segs) {
        if (s.kind !== 'solid') {
          if (this.drop > 0 || this.vy < 0) continue;
          if (prevY > World.yAt(s, this.x) + 0.05) continue;
        }
        const r = closestSegSeg(this.x, this.y - P.H + P.R, this.x, this.y - P.R, s.ax, s.ay, s.bx, s.by);
        if (r.d2 >= P.R * P.R) continue;
        const d = Math.sqrt(r.d2);
        let nx: number, ny: number;
        if (d > 1e-6) { nx = (r.x1 - r.x2) / d; ny = (r.y1 - r.y2) / d; }
        else {
          nx = s.nx; ny = s.ny;
          if ((this.x - s.ax) * nx + (prevY - P.H / 2 - s.ay) * ny < 0) { nx = -nx; ny = -ny; }
        }
        if (s.kind !== 'solid' && ny > -0.5) continue;
        const pen = P.R - d;
        if (-ny >= WALK_NY) {
          // Talaj: függőlegesen tolja ki, hogy lejtőn ne csússzon
          this.y -= pen / -ny;
          if (this.vy > 0) this.vy = 0;
          this.grounded = true;
          this.groundOneway = s.kind === 'oneway';
          if (s.kind === 'spring') this.onSpring = s;
        } else {
          this.x += nx * pen;
          this.y += ny * pen;
          const dot = this.vx * nx + this.vy * ny;
          if (dot < 0) { this.vx -= dot * nx; this.vy -= dot * ny; }
          if (!s.walkable && Math.abs(nx) > 0.5) this.wallDir = Math.sign(nx);
        }
        hit = true;
      }
      if (!hit) break;
    }
  }
}
