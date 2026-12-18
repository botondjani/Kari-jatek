import { approach, closestSegSeg } from './geom';
import type { Controls } from './input';
import { WEAPONS, type WeaponKind } from './weapons';

/** Mivel találták el: fegyver vagy lökés. */
export type HitHow = WeaponKind | 'push';
import { World, WALK_NY, type WSeg } from './world';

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
  WALL_SLIDE: 3.5,
  WALLJUMP_VX: 7.5,
  WALLJUMP_VY: 12.5,
  WALLJUMP_LOCK: 0.18,
  COYOTE: 0.1,
  BUFFER: 0.12,
  DROP: 0.25,
  SNAP: 0.3,
  RESPAWN: 1.2,
  INVULN: 3.0,
  /** Fagyás (hógolyótól): ennyi egységet enged fel másodpercenként. */
  FROST_DECAY: 0.25,
  LIVES: 3,
  PUSH_CD: 0.6,
  PUSH_ANIM: 0.15,
  HP: 100,
  HIT_FLASH: 0.1,
  SWING: 0.2,
};

export class Player {
  x = 0; y = 0; vx = 0; vy = 0;   // x,y = talppont
  grounded = false;
  groundOneway = false;
  /** Falérintés: a fal normáljának iránya (+1: bal oldali fal, -1: jobb oldali), 0 ha nincs. */
  wallDir = 0;
  /** Sebzés és lökés szorzója (könnyítésnél kisebb). */
  guard = 1;
  facing = 1;
  phase = 0;
  alive = false;
  lives: number;
  kills = 0;
  deaths = 0;
  /** Mikor esett ki végleg (játékidő); amíg játékban van, Infinity. */
  outAt = Infinity;
  /** Ki találta el utoljára és mikor (a kiütés jóváírásához). */
  lastHitBy: Player | null = null;
  lastHitAt = -Infinity;
  lastHitHow: HitHow | null = null;
  /** Újraéledés utáni sebezhetetlenség hátralévő ideje. */
  invuln = 0;
  /** Fagyás: minden hógolyótalálat növeli, és minél nagyobb, annál messzebbre repül a következő találattól vagy lökéstől. */
  frost = 0;
  pushAnim = 0;
  /** Hányszor lökték meg vagy találták el (a rajzolás ebből tudja, mikor ránduljon). */
  jolts = 0;
  /** A meccs vége után ünnepel (csak a rajzolás és az ugrálás használja). */
  cheering = false;
  /** Rejtett életerő: nincs kiírva, csak felvillanás jelzi a találatot. */
  hp: number = P.HP;
  hitFlash = 0;
  weapon: WeaponKind | null = null;
  /** Egységnyi célzási irány; ha nem céloz, a nézési irány. */
  aimX = 1; aimY = 0;
  aiming = false;
  /** Ebben a lépésben lő a fegyverrel. */
  firing = false;
  /** Ebben a lépésben ugrott: 1 talajról, 2 falról. */
  jumped = 0;
  /** Ebben a lépésben erről az ugródeszkáról pattant fel. */
  bounced: WSeg | null = null;
  private onSpring: WSeg | null = null;
  /** Ebben a lépésben ért földet ekkora sebességgel (0, ha nem). */
  landed = 0;
  swing = 0;
  private weaponCd = 0;
  private prevDrop = false;
  /** Ebben a lépésben lökött. */
  pushing = false;
  private pushCd = 0;
  private prevPush = false;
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
    this.lastHitBy = null;
    this.frost = 0;
  }

  /** Találat: lendület és sebzés. false, ha nem hatott (sebezhetetlen). */
  hurt(dmg: number, kx: number, ky: number, stun: number): boolean {
    if (!this.alive || this.invuln > 0) return false;
    this.knockback(kx * this.guard + this.vx * 0.3, ky * this.guard, stun);
    this.hitFlash = P.HIT_FLASH;
    this.hp -= dmg * this.guard;
    if (this.hp <= 0) this.die();
    return true;
  }

  pickUp(w: WeaponKind) { this.weapon = w; this.weaponCd = 0.15; }

  /** Lökés vagy találat: a lendület felülírja a mozgást, rövid ideig gyengébb az irányítás. */
  knockback(vx: number, vy: number, stun: number) {
    this.vx = vx; this.vy = vy;
    this.jolts++;
    this.lock = Math.max(this.lock, stun);
    this.grounded = false;
    this.canCut = false;
  }

  /** Épp átesik az átjárható platformon (lefelé + ugrás). */
  get dropping() { return this.drop > 0; }

  get sliding() { return !this.grounded && this.wallDir !== 0 && this.vy > 0; }

  update(c: Controls, w: World, dt: number) {
    this.pushing = false;
    this.firing = false;
    this.jumped = 0;
    this.landed = 0;
    this.bounced = null;
    if (!this.alive) {
      this.respawnTimer -= dt;
      return;
    }
    this.invuln = Math.max(0, this.invuln - dt);
    this.frost = Math.max(0, this.frost - dt * P.FROST_DECAY);
    this.pushAnim = Math.max(0, this.pushAnim - dt);
    this.pushCd = Math.max(0, this.pushCd - dt);
    if (c.push && !this.prevPush && this.pushCd <= 0) {
      this.pushing = true; this.pushCd = P.PUSH_CD; this.pushAnim = P.PUSH_ANIM;
    }
    this.prevPush = c.push;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.swing = Math.max(0, this.swing - dt);
    this.weaponCd = Math.max(0, this.weaponCd - dt);

    // Célzás: jobb kar; ha nincs kitérítve, a nézési irány
    this.aiming = c.aimX !== 0 || c.aimY !== 0;
    if (this.aiming) {
      this.aimX = c.aimX; this.aimY = c.aimY;
      if (Math.abs(c.aimX) > 0.2) this.facing = Math.sign(c.aimX);
    }
    if (c.drop && !this.prevDrop) this.weapon = null;
    this.prevDrop = c.drop;
    if (this.weapon && c.fire && this.weaponCd <= 0) {
      this.firing = true;
      this.weaponCd = WEAPONS[this.weapon].cooldown;
      if (this.weapon === 'sword') this.swing = P.SWING;
    }
    // Aki támad, elveszti az újraéledési védelmet
    if (this.firing || this.pushing) this.invuln = 0;
    const jumpPressed = c.jump && !this.prevJump;
    this.prevJump = c.jump;
    this.buffer = jumpPressed ? P.BUFFER : Math.max(0, this.buffer - dt);
    this.coyote = this.grounded ? P.COYOTE : Math.max(0, this.coyote - dt);
    if (!this.grounded && this.wallDir) { this.wallCoyote = P.COYOTE; this.lastWallDir = this.wallDir; }
    else this.wallCoyote = Math.max(0, this.wallCoyote - dt);
    this.lock = Math.max(0, this.lock - dt);
    this.drop = Math.max(0, this.drop - dt);

    // Vízszintes mozgás
    let acc = this.grounded ? (c.moveX ? P.ACC_GROUND : P.DEC_GROUND) : P.ACC_AIR;
    if (this.lock > 0) acc *= 0.25;
    this.vx = approach(this.vx, c.moveX * P.RUN, acc * dt);
    if (c.moveX && this.lock <= 0 && !this.aiming) this.facing = Math.sign(c.moveX);
    if (!this.aiming) { this.aimX = this.facing; this.aimY = 0; }

    // Gravitáció, falon csúszás
    this.vy = Math.min(this.vy + P.GRAVITY * dt, P.MAX_FALL);
    if (this.sliding && c.moveX * this.wallDir < 0) this.vy = Math.min(this.vy, P.WALL_SLIDE);

    // Ugrás
    let jumped = false;
    if (this.buffer > 0) {
      if (this.grounded && this.groundOneway && c.moveY > 0.5) {
        this.drop = P.DROP; this.buffer = 0; this.grounded = false;
      } else if (this.coyote > 0) {
        this.vy = -P.JUMP_V; jumped = true; this.jumped = 1;
      } else if (this.wallCoyote > 0) {
        this.vy = -P.WALLJUMP_VY;
        this.vx = this.lastWallDir * P.WALLJUMP_VX;
        this.facing = this.lastWallDir;
        this.lock = P.WALLJUMP_LOCK;
        jumped = true; this.jumped = 2;
      }
      if (jumped) { this.buffer = this.coyote = this.wallCoyote = 0; this.canCut = true; this.grounded = false; }
    }
    if (this.canCut && !c.jump && this.vy < 0) { this.vy *= P.JUMP_CUT; this.canCut = false; }
    if (this.vy >= 0) this.canCut = false;

    // Mozgatás részlépésekben, hogy gyorsan se essen át a vonalakon
    const wasGrounded = this.grounded, vyBefore = this.vy;
    this.grounded = false; this.groundOneway = false; this.wallDir = 0; this.onSpring = null;
    const steps = Math.max(1, Math.ceil((Math.max(Math.abs(this.vx), Math.abs(this.vy)) * dt) / (P.R * 0.5)));
    for (let i = 0; i < steps; i++) {
      const prevY = this.y;
      this.x += (this.vx * dt) / steps;
      this.y += (this.vy * dt) / steps;
      this.collide(w, prevY);
    }

    // Lejtőn lefelé és lépcsőn a talajhoz tapad
    if (wasGrounded && !this.grounded && !jumped && this.vy >= 0 && this.drop <= 0) {
      const sx = this.x, sy = this.y, svx = this.vx, svy = this.vy, swd = this.wallDir;
      this.y += P.SNAP;
      this.collide(w, sy);
      if (!this.grounded) { this.x = sx; this.y = sy; this.vx = svx; this.vy = svy; this.wallDir = swd; }
    }

    if (!wasGrounded && this.grounded) this.landed = vyBefore;
    // Ugródeszka: aki ráér, felpattan (a teljes magasságra, akár nyomja az ugrást, akár nem)
    if (this.grounded && this.onSpring) {
      this.vy = -P.SPRING_V;
      this.grounded = false; this.canCut = false;
      this.jumped = 3; this.bounced = this.onSpring;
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
