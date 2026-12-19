import { LEGENDS } from './legend';
import { drawHat, isXmas } from './xmas';
import { P, type Player, shieldCY, shieldR } from './player';
import type { WeaponKind } from './weapons';
import type { World } from './world';

export const ONEWAY_COLOR = '#3ee6ff';

export interface Pose {
  phase: number; speed: number;
  /** Nézési irány -1..1 (fordulás közben átmegy 0-n: egy pillanatra szemből látszik). */
  facing: number;
  /** 0..1 simított állapotok: levegőben, falon csúszik, lök, landolás utáni guggolás, találat utáni hátrarándulás. */
  air: number; slide: number; push: number; crouch: number; hurt: number;
  /** -1 emelkedik … 1 zuhan */
  fall: number;
  /** Idő a légzéshez. */
  t: number;
  /** Fegyvert tartó kar szöge (0 = le, π/2 = jobbra), ha van fegyver. */
  aimA: number | null;
  /** Az egész figura dőlése a talppont körül (becsúszás, elesés), radián, óramutató szerint. */
  tilt?: number;
  /** A fej sugara (alapból 0,11; óriásfejnél nagyobb). */
  headR?: number;
  /** Csúfolódó tánc (szemből): melyik (0 diszkó, 1 terpeszugrás, 2 csúfolódás) és mióta. */
  dance?: { kind: number; t: number };
}
export const IDLE: Pose = { phase: 0, speed: 0, facing: 1, air: 0, slide: 0, push: 0, crouch: 0, hurt: 0, fall: 0, t: 0, aimA: null };

export type Line = [number, number, number, number];
/** back: a hátsó végtagok (halványabban rajzolva); hand: a fegyvert tartó kéz. */
export interface Parts { lines: Line[]; back: boolean[]; head: { x: number; y: number; r: number }; hand: { x: number; y: number } }

type V = { x: number; y: number };
const THIGH = 0.235, SHIN = 0.235, UPPER = 0.19, FORE = 0.18;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixV = (a: V, b: V, k: number): V => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) });
const add = (a: V, x: number, y: number): V => ({ x: a.x + x, y: a.y + y });

/** Kétcsuklós végtag: a középső ízület (térd, könyök) a bend oldalára hajlik. Visszaadja az ízületet és a végpontot. */
function limb(root: V, target: V, a: number, b: number, bend: number): [V, V] {
  const dx = target.x - root.x, dy = target.y - root.y, base = Math.atan2(dy, dx);
  const d = Math.min(Math.hypot(dx, dy), a + b - 1e-4);
  const ang = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * Math.max(d, 1e-4)))));
  const j1 = { x: root.x + Math.cos(base + ang) * a, y: root.y + Math.sin(base + ang) * a };
  const j2 = { x: root.x + Math.cos(base - ang) * a, y: root.y + Math.sin(base - ang) * a };
  const j = (j1.x - j2.x) * bend >= 0 ? j1 : j2;
  const e = Math.atan2(target.y - j.y, target.x - j.x);
  return [j, { x: j.x + Math.cos(e) * b, y: j.y + Math.sin(e) * b }];
}

/** A pálcikaember vonalai a talpponthoz képest, karaktermagasság egységben. */
export function figureParts(p: Pose): Parts {
  const f = p.facing, side = f >= 0 ? 1 : -1;
  const ground = 1 - p.air, run = p.speed * ground, rise = Math.max(0, -p.fall) * p.air;
  const breath = Math.sin(p.t * 2.6) * 0.01 * (1 - p.speed) * ground;
  const bob = run * 0.04 * Math.abs(Math.sin(p.phase));   // a lépés közepén a legalacsonyabb

  // Tánc: ütem (2 Hz); jack: a terpeszugrás fázisa (0 zárt, 1 nyitott)
  const dn = p.dance, beat = dn ? dn.t * Math.PI * 4 : 0, jack = Math.abs(Math.sin(beat / 2));
  const dSway = dn ? (dn.kind === 1 ? 0 : 0.06 * Math.sin(beat / 2)) : 0;
  const dBob = dn ? (dn.kind === 1 ? -0.12 * jack : 0.04 * Math.abs(Math.sin(beat))) : 0;
  const hip = { x: dSway, y: -0.455 + bob + dBob + p.crouch * 0.17 + p.push * 0.05 + breath * 0.5 };
  const lean = f * (0.08 * run + 0.15 * p.push + 0.07 * p.crouch) - f * 0.12 * p.hurt + (dn ? -dSway * 0.8 : 0);
  const neck = add(hip, lean, -0.33 + breath);
  const sh = mixV(hip, neck, 0.86);
  // A fej a törzs meghosszabbításában ül
  const tl = Math.hypot(neck.x - hip.x, neck.y - hip.y);
  const hr = p.headR ?? 0.11;
  const head = { x: neck.x + ((neck.x - hip.x) / tl) * (hr + 0.01), y: neck.y + ((neck.y - hip.y) / tl) * (hr + 0.01), r: hr };

  const lines: Line[] = [[hip.x, hip.y, neck.x, neck.y]], back: boolean[] = [false];
  const seg = (a: V, b: V, bk: boolean) => { lines.push([a.x, a.y, b.x, b.y]); back.push(bk); };

  // Lábak: talppont-célok, a térd magától hajlik
  [1, -1].forEach((sgn, i) => {
    const ph = p.phase + i * Math.PI;
    const stand = { x: sgn * 0.07 * (1 - Math.abs(f)) + f * sgn * 0.05, y: 0 };
    const stride = { x: -f * 0.28 * Math.cos(ph), y: -0.2 * Math.max(0, Math.sin(ph)) };
    let foot = mixV(stand, stride, p.speed);
    foot = mixV(foot, { x: f * (i ? -0.27 : 0.16), y: 0 }, p.push);
    const air = mixV(add(hip, f * (i ? -0.06 : 0.15), i ? 0.33 : 0.24), add(hip, f * (i ? -0.15 : 0.1), i ? 0.4 : 0.43), (p.fall + 1) / 2);
    foot = mixV(foot, air, p.air);
    foot = mixV(foot, add(hip, -f * (i ? 0.05 : 0.2), i ? 0.4 : 0.3), p.slide);
    if (dn) {
      // 0: az egyik láb ütemre dobbant; 1: terpesz-zár (ugrás közben a levegőben); 2: felváltva rogyasztott térd
      if (dn.kind === 1) foot = { x: sgn * (0.07 + 0.17 * jack), y: -0.1 * jack };
      else foot = { x: sgn * 0.12, y: dn.kind === 0 ? (i ? -0.08 * Math.max(0, Math.sin(beat)) : 0) : -0.05 * Math.max(0, Math.sin(beat + i * Math.PI)) };
    }
    const [knee, end] = limb(hip, foot, THIGH, SHIN, dn ? sgn : side);
    seg(hip, knee, i === 1); seg(knee, end, i === 1);
  });

  // Karok: kézpont-célok, a könyök hátra hajlik
  let hand: V = sh;
  [1, -1].forEach((sgn, i) => {
    const ph = p.phase + i * Math.PI;
    let h = { x: sh.x + sgn * 0.07 + f * 0.02 + Math.sin(p.t * 1.3 + i) * 0.01, y: sh.y + 0.35 };
    h = mixV(h, { x: sh.x + f * 0.24 * Math.cos(ph), y: sh.y + 0.27 - 0.1 * Math.abs(Math.cos(ph)) }, run);
    const air = mixV({ x: sh.x + f * 0.05 + sgn * 0.23, y: sh.y - 0.24 }, { x: sh.x + sgn * 0.3, y: sh.y - 0.05 }, (p.fall + 1) / 2);
    h = mixV(h, air, p.air);
    h = mixV(h, { x: sh.x - f * (i ? 0.3 : 0.22), y: sh.y + (i ? -0.04 : -0.24) }, p.slide);
    h = mixV(h, { x: sh.x + f * 0.37, y: sh.y + (i ? 0.06 : 0.01) }, p.push);
    h = mixV(h, { x: sh.x + f * 0.1 + sgn * 0.2, y: sh.y - 0.2 }, p.hurt * 0.8);
    if (dn) {
      if (dn.kind === 0) {
        // Diszkó: az egyik kéz ütemre fel-ki, majd le-keresztbe mutat, a másik a csípőn
        const k = Math.min(1, Math.max(0, Math.sin(beat / 2) * 2 + 0.5));
        h = i ? { x: sh.x - 0.17, y: sh.y + 0.24 } : mixV({ x: sh.x + 0.3, y: sh.y - 0.4 }, { x: sh.x - 0.14, y: sh.y + 0.32 }, k);
      } else if (dn.kind === 1) {
        // Terpeszugrás: zárt lábnál lent a kéz, nyitottnál a feje fölött
        h = mixV({ x: sh.x + sgn * 0.12, y: sh.y + 0.33 }, { x: sh.x + sgn * 0.2, y: sh.y - 0.4 }, jack);
      } else {
        // Csúfolódás: hüvelykujj a fülnél, ütemre integet („nyenyenye”)
        h = { x: head.x + sgn * (hr + 0.06) + 0.04 * Math.sin(beat * 2 + i * Math.PI), y: head.y - 0.02 + 0.03 * Math.cos(beat * 2) };
      }
    }
    if (i === 0 && p.aimA !== null) h = { x: sh.x + Math.sin(p.aimA) * 0.36, y: sh.y + Math.cos(p.aimA) * 0.36 };
    const [elbow, end] = limb(sh, h, UPPER, FORE, dn ? sgn : -side);   // táncolva (szemből) a könyök kifelé
    seg(sh, elbow, i === 1); seg(elbow, end, i === 1);
    if (i === 0) hand = end;
  });

  // Emelkedéskor kicsit megnyúlik
  const st = 1 + 0.07 * rise;
  for (const l of lines) { l[1] *= st; l[3] *= st; }
  return { lines, back, head: { ...head, y: head.y * st }, hand: { x: hand.x, y: hand.y * st } };
}

export function strokeStyle(ctx: CanvasRenderingContext2D, color: string, s: number, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, 0.075 * s);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 0.18 * s;
}

/** Pálcikaember rajzolása. (x, y) a talppont eszközpixelben, s = pixel/karaktermagasság. */
export function drawFigure(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, pose: Pose, alpha = 1, glow = true) {
  const { lines, back, head } = figureParts(pose);
  ctx.save();
  if (pose.tilt) {
    // A csípő körül dől, és közben a csípő lesüllyed, hogy a test a talajon feküdjön
    const hip = 0.455, low = hip - 0.28 * Math.min(1, Math.abs(pose.tilt) / 1.15);
    ctx.translate(x, y - low * s); ctx.rotate(pose.tilt); ctx.translate(-x, -(y - hip * s));
  }
  for (const isBack of [true, false]) {
    strokeStyle(ctx, color, s, alpha * (isBack ? 0.55 : 1));
    if (!glow) ctx.shadowBlur = 0;
    ctx.beginPath();
    lines.forEach(([x1, y1, x2, y2], i) => {
      if (back[i] !== isBack) return;
      ctx.moveTo(x + x1 * s, y + y1 * s); ctx.lineTo(x + x2 * s, y + y2 * s);
    });
    if (!isBack) {
      const hx = x + head.x * s, hy = y + head.y * s;
      ctx.moveTo(hx + head.r * s, hy); ctx.arc(hx, hy, head.r * s, 0, Math.PI * 2);
    }
    ctx.stroke();
  }
  if (glow && isXmas()) { ctx.globalAlpha = alpha; drawHat(ctx, x + head.x * s, y + head.y * s, head.r * s, pose.facing); }
  ctx.restore();
}

const easeOut = (k: number) => 1 - (1 - k) * (1 - k);

/** A fegyvert tartó kar szöge (0 = le, π/2 = jobbra). Kard: suhintás fentről lefelé; kalapács: felemelés a feje fölé, majd
 *  lecsapás előre a földre; lőfegyver: lövés után felrándul. */
function armAngle(p: Player): number | null {
  if (!p.weapon || p.away || p.tackle > 0 || p.down > 0 || p.dance > 0) return null;
  const a = Math.atan2(p.aimX, p.aimY), f = p.facing;
  switch (p.weapon) {
    case 'sword': {
      const k = 1 - p.swing / P.SWING;
      return p.swing > 0 ? a + f * (1.3 - 2.5 * k) : a + f * 0.5;
    }
    case 'hammer': {
      // over: a feje fölött hátul; a szög előre-felfelé nő (nem lefelé, hátra fordul át)
      const rest = f * 0.85, over = f * (Math.PI + 0.45), strike = f * 0.55;
      if (p.pound) return over;
      if (p.windup > 0) {
        const k = 1 - p.windup / P.WINDUP;
        return k < 0.7 ? mix(rest, over, easeOut(k / 0.7)) : mix(over, strike, (k - 0.7) / 0.3);
      }
      return p.swing > 0 ? mix(rest, strike, p.swing / P.SWING) : rest;
    }
    case 'pistol': return a + f * p.kick * 0.35;
    case 'shotgun': return a + f * p.kick * 0.6;
    default: return a;
  }
}

/** A kalapács nyelének iránya: nyugalomban a vállán pihen (feje hátul fent), felemeléskor onnan lendül a feje fölé,
 *  lecsapás után visszakerül a vállára. Egyébként a karral egy irányba áll. */
function hammerAngle(p: Player, arm: number): number {
  const shoulder = p.facing * (Math.PI + 1.05), over = p.facing * (Math.PI + 0.45), strike = p.facing * 0.55;
  if (p.pound) return arm;
  if (p.windup > 0) {
    const k = 1 - p.windup / P.WINDUP;
    return k < 0.7 ? mix(shoulder, over, easeOut(k / 0.7)) : arm;
  }
  return p.swing > 0 ? mix(shoulder, strike, p.swing / P.SWING) : shoulder;
}

/** Rajzoláshoz simított mozgásállapot játékosonként (a játék logikáját nem befolyásolja). */
interface Anim {
  t: number; face: number; air: number; fall: number; slide: number; push: number; crouch: number; hurt: number; tilt: number;
  /** Újraéledés: 1-ről fogy 0-ra. */
  spawn: number;
  alive: boolean; grounded: boolean; vy: number; jolts: number;
  /** Utóképek gyors repüléskor. */
  ghosts: { x: number; y: number; pose: Pose }[];
}
const anims = new WeakMap<Player, Anim>();
const SPAWN_ANIM = 0.5;

function animOf(p: Player): Anim {
  let a = anims.get(p);
  if (!a) {
    a = { t: -1, face: p.facing, air: 0, fall: 0, slide: 0, push: 0, crouch: 0, hurt: 0, tilt: 0, spawn: 0, alive: p.alive, grounded: p.grounded, vy: 0, jolts: p.jolts, ghosts: [] };
    anims.set(p, a);
  }
  return a;
}

/** Egy rajzolási lépés: az állapotok a játékos felé közelítenek, az események (landolás, találat, újraéledés) elindítanak egy-egy mozdulatot. */
function animate(p: Player, time: number): Anim {
  const a = animOf(p);
  const dt = a.t < 0 ? 0 : Math.min(0.05, Math.max(0, time - a.t));
  a.t = time;
  if (p.alive && !a.alive) { a.spawn = 1; a.face = p.facing; a.ghosts = []; a.crouch = a.hurt = a.tilt = 0; }
  a.alive = p.alive;
  if (!p.alive || dt === 0) return a;
  const ease = (cur: number, to: number, rate: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
  if (p.grounded && !a.grounded) a.crouch = Math.max(a.crouch, Math.min(1, (a.vy - 3) / 14));
  if (p.jolts !== a.jolts) { a.jolts = p.jolts; a.hurt = 1; }
  a.grounded = p.grounded; a.vy = p.vy;
  a.face = ease(a.face, p.dance > 0 ? 0 : p.facing, 24);   // táncolva szemből látszik
  a.air = ease(a.air, p.grounded ? 0 : 1, 16);
  a.fall = ease(a.fall, Math.max(-1, Math.min(1, p.vy / 9)), 9);
  a.slide = ease(a.slide, p.sliding ? 1 : 0, 16);
  // Becsúszáskor hátradől (lábbal előre), elgáncsolva a lába kifut alóla és a hátára esik
  a.tilt = ease(a.tilt, p.tackle > 0 ? -p.tackleDir * 1.15 : p.down > 0 ? -p.downDir * 1.45 : 0, p.down > 0 ? 14 : 20);
  a.push = Math.max(p.pushAnim / P.PUSH_ANIM, a.push - dt * 4.5);
  a.crouch = Math.max(0, a.crouch - dt * 4.5);
  a.hurt = Math.max(0, a.hurt - dt * 3.2);
  a.spawn = Math.max(0, a.spawn - dt / SPAWN_ANIM);
  if (Math.abs(p.vx) > 7.6) a.ghosts.push({ x: p.x, y: p.y, pose: poseOf(p) });
  else a.ghosts.shift();
  if (a.ghosts.length > 6) a.ghosts.shift();
  return a;
}

export function poseOf(p: Player): Pose {
  const a = animOf(p);
  return {
    phase: p.phase,
    speed: p.tackle > 0 || p.down > 0 ? 0 : Math.min(1, Math.abs(p.vx) / 6.5),   // csúszva/fekve nem fut a lába
    facing: a.face, air: a.air, fall: a.fall, slide: a.slide, push: a.push, crouch: a.crouch, hurt: a.hurt,
    t: Math.max(0, a.t),
    aimA: armAngle(p),
    tilt: a.tilt,
    headR: 0.11 + p.mods.head / 2,
    dance: p.dance > 0 ? { kind: p.danceKind, t: p.danceT } : undefined,
  };
}

/** Fegyver rajzolása: (hx, hy) a fogás helye pixelben, (dx, dy) egységnyi irány, f: melyik oldalra néz (a markolat lefelé lóg). */
export function drawWeapon(ctx: CanvasRenderingContext2D, kind: WeaponKind, hx: number, hy: number, dx: number, dy: number, f: number, s: number) {
  const nx = -dy * f, ny = dx * f;   // merőleges, „lefelé”
  const line = (a: number, an: number, b: number, bn: number, w: number, color: string) => {
    ctx.strokeStyle = color; ctx.shadowColor = color; ctx.lineWidth = Math.max(1.5, w * s);
    ctx.beginPath();
    ctx.moveTo(hx + (dx * a + nx * an) * s, hy + (dy * a + ny * an) * s);
    ctx.lineTo(hx + (dx * b + nx * bn) * s, hy + (dy * b + ny * bn) * s);
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.shadowBlur = 0.12 * s;
  switch (kind) {
    case 'pistol':
      line(0, 0.1, 0, 0, 0.06, '#a8a8a8');            // markolat
      line(-0.03, 0, 0.26, 0, 0.07, '#d0d0d0');       // cső
      break;
    case 'shotgun':
      line(-0.24, 0.07, -0.02, 0, 0.09, '#a07040');  // tus
      line(-0.02, 0, 0.52, 0, 0.075, '#c8a070');
      line(0.12, 0.05, 0.3, 0.05, 0.05, '#8a6a48');  // előagy
      break;
    case 'sword':
      line(-0.08, 0, 0.05, 0, 0.06, '#a07040');      // markolat
      line(0.05, -0.11, 0.05, 0.11, 0.05, '#e0c060'); // keresztvas
      line(0.05, 0, 0.82, 0, 0.05, '#cfe8ff');       // penge
      break;
    case 'hammer':
      line(-0.08, 0, 0.62, 0, 0.055, '#c8a070');     // nyél
      line(0.6, -0.12, 0.6, 0.18, 0.16, '#b8bccc');  // fej
      break;
    case 'boomerang':
      line(0, 0, 0.2, -0.16, 0.07, '#ffa040');
      line(0, 0, 0.2, 0.14, 0.07, '#ffa040');
      break;
    case 'banana':
      ctx.strokeStyle = ctx.shadowColor = '#ffe14a'; ctx.lineWidth = Math.max(2, 0.07 * s);
      ctx.beginPath();
      ctx.moveTo(hx + nx * 0.04 * s, hy + ny * 0.04 * s);
      ctx.quadraticCurveTo(hx + (dx * 0.14 + nx * 0.1) * s, hy + (dy * 0.14 + ny * 0.1) * s, hx + (dx * 0.26 - nx * 0.02) * s, hy + (dy * 0.26 - ny * 0.02) * s);
      ctx.stroke();
      break;
    case 'laser':
      line(0, 0.1, 0, 0, 0.06, '#a8a8a8');
      line(-0.05, 0, 0.32, 0, 0.09, '#5a3a8a');
      line(0.32, 0, 0.4, 0, 0.05, '#ff60ff');
      break;
    case 'hook':
    case 'grapple': {
      // A mászóhorog arany, három ágú
      const c = kind === 'grapple' ? '#ffcf5a' : '#d8dce8';
      line(-0.05, 0, 0.3, 0, 0.045, c);
      line(0.3, 0, 0.2, -0.1, 0.04, c);
      line(0.3, 0, 0.2, 0.1, 0.04, c);
      if (kind === 'grapple') line(0.3, 0, 0.38, 0, 0.04, c);
      break;
    }
    case 'glove':
      ctx.fillStyle = ctx.shadowColor = '#ff4040';
      ctx.beginPath(); ctx.arc(hx + dx * 0.08 * s, hy + dy * 0.08 * s, 0.11 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(hx - dx * 0.03 * s, hy - dy * 0.03 * s, 0.045 * s, 0, Math.PI * 2); ctx.fill();
      break;
    case 'grenade': case 'snowball':
      ctx.fillStyle = ctx.shadowColor = kind === 'grenade' ? '#9fd36b' : '#ffffff';
      ctx.beginPath(); ctx.arc(hx, hy, 0.08 * s, 0, Math.PI * 2); ctx.fill();
      break;
    case 'meteor': case 'storm': case 'hole':
      ctx.fillStyle = ctx.shadowColor = LEGENDS[kind].color; ctx.shadowBlur = 0.3 * s;
      ctx.beginPath(); ctx.arc(hx, hy, 0.12 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(hx, hy, 0.05 * s, 0, Math.PI * 2); ctx.fill();
      break;
  }
}

/** Ennyi lövés felett nem mutatjuk a maradékot (csak kevés lövésnél érdekes). */
const PIPS_MAX = 12;

export function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, ppu: number, time: number) {
  const a = animate(p, time);
  // A figura mérete (törpéknél kisebb); a talppont marad
  const sc = ppu * p.mods.scale;
  if (!p.alive) return;
  const blink = p.invuln > 0 && a.spawn <= 0 && Math.floor(time * 12) % 2 === 0;
  const alpha = blink ? 0.3 : 1;
  const color = p.hitFlash > 0 ? '#ffffff' : p.color;
  const pose = poseOf(p);
  const X = p.x * ppu, Y = p.y * ppu;

  // Utóképek: elrepüléskor halványuló másolatok
  a.ghosts.forEach((g, i) => drawFigure(ctx, g.x * ppu, g.y * ppu, sc, p.color, g.pose, 0.08 + 0.3 * (i / a.ghosts.length), false));

  ctx.save();
  if (a.spawn > 0) {
    // Újraéledés: fénysugár, és a figura fentről lefelé „kirajzolódik”
    const k = 1 - a.spawn, top = Y - 1.25 * ppu, edge = top + 1.3 * ppu * Math.min(1, k * 1.25);
    const g = ctx.createLinearGradient(0, Y - 4 * ppu, 0, Y);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, p.color);
    ctx.globalAlpha = 0.35 * a.spawn;
    ctx.fillStyle = g;
    ctx.fillRect(X - 0.28 * ppu * a.spawn, Y - 4 * ppu, 0.56 * ppu * a.spawn, 4 * ppu);
    ctx.globalAlpha = 1;
    strokeStyle(ctx, '#ffffff', ppu, a.spawn);
    ctx.beginPath(); ctx.moveTo(X - 0.3 * ppu, edge); ctx.lineTo(X + 0.3 * ppu, edge); ctx.stroke();
    ctx.beginPath(); ctx.rect(X - 2 * ppu, top - ppu, 4 * ppu, edge - top + ppu); ctx.clip();
  }
  drawFigure(ctx, X, Y, sc, color, pose, alpha);
  // Fagyás: jégkék réteg, annál erősebb, minél többször találta el hógolyó
  if (p.frost > 0.1) drawFigure(ctx, X, Y, sc, '#bfe8ff', pose, Math.min(0.75, p.frost * 0.18) * alpha);
  ctx.restore();
  if (p.shield > 0) drawBubble(ctx, p, ppu, time);

  // Maradék lövések pöttyökkel a fej fölött
  if (p.weapon && p.ammo <= PIPS_MAX) {
    ctx.save();
    ctx.fillStyle = p.color;
    ctx.globalAlpha = 0.75 * alpha;
    const gap = 0.1 * ppu, x0 = X - ((p.ammo - 1) * gap) / 2;
    for (let i = 0; i < p.ammo; i++) { ctx.beginPath(); ctx.arc(x0 + i * gap, Y - (1.3 + p.mods.head) * sc, 0.032 * ppu, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  if (!p.weapon || pose.aimA === null) return;

  // Fegyver a kézben
  const hand = figureParts(pose).hand;
  const hx = X + hand.x * sc, hy = Y + hand.y * sc;
  const wa = p.weapon === 'hammer' ? hammerAngle(p, pose.aimA) : pose.aimA;
  const dx = Math.sin(wa), dy = Math.cos(wa);
  ctx.save();
  // Az utolsó 3 másodpercben villog: mindjárt eltűnik
  const expiring = p.weaponTime < 3 && Math.floor(time * 8) % 2 === 0;
  ctx.globalAlpha = alpha * (a.spawn > 0 ? 1 - a.spawn : 1) * (expiring ? 0.25 : 1);
  if (p.weapon === 'glove' && p.swing > 0) {
    // Rugós ütés: a kesztyű kilő, mögötte cikcakk rugó
    const ext = Math.sin((1 - p.swing / P.SWING) * Math.PI) * 0.8 * sc, n = 7;
    ctx.strokeStyle = ctx.shadowColor = '#d8dce8'; ctx.lineWidth = Math.max(1.5, 0.025 * sc);
    ctx.beginPath(); ctx.moveTo(hx, hy);
    for (let i = 1; i <= n; i++) {
      const t = (i / n) * ext, side = i === n ? 0 : (i % 2 ? 1 : -1) * 0.06 * sc;
      ctx.lineTo(hx + dx * t - dy * side, hy + dy * t + dx * side);
    }
    ctx.stroke();
    drawWeapon(ctx, 'glove', hx + dx * ext, hy + dy * ext, dx, dy, p.facing, sc * 1.25);
  } else drawWeapon(ctx, p.weapon, hx, hy, dx, dy, p.facing, sc);
  const base = ctx.globalAlpha;
  // Kardsuhintás: halványuló ív a penge útján
  if (p.weapon === 'sword' && p.swing > 0) {
    const k = 1 - p.swing / P.SWING, from = Math.atan2(p.aimX, p.aimY) + p.facing * 1.3;
    arc(ctx, X + (hand.x - dx * 0.36) * sc, Y + (hand.y - dy * 0.36) * sc, (0.36 + 0.65) * sc, from, pose.aimA, '#cfe8ff', base * 0.45 * (1 - k), 0.14 * ppu);
  }
  // Kalapács: lecsapáskor ív a fej útján
  if (p.weapon === 'hammer' && p.windup > 0 && p.windup < P.WINDUP * 0.3) {
    arc(ctx, X + (hand.x - dx * 0.36) * sc, Y + (hand.y - dy * 0.36) * sc, (0.36 + 0.6) * sc, p.facing * (Math.PI + 0.45), pose.aimA, '#b8bccc', base * 0.5, 0.18 * ppu);
  }
  // Célzópontok, ha a jobb karral céloz (lőfegyvernél és dobásnál)
  if (p.aiming && p.weapon !== 'sword' && p.weapon !== 'hammer' && p.weapon !== 'glove' && p.weapon !== 'banana') {
    ctx.shadowBlur = 0;
    ctx.fillStyle = p.color;
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.5 - i * 0.12;
      const d = 0.6 + i * 0.45;
      ctx.beginPath(); ctx.arc(hx + p.aimX * d * ppu, hy + p.aimY * d * ppu, 0.045 * ppu, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/** Buborékpajzs: szivárványosan csillogó kör a test körül; lejárta előtt villog. */
function drawBubble(ctx: CanvasRenderingContext2D, p: Player, ppu: number, time: number) {
  if (p.shield < 1.5 && Math.floor(time * 10) % 2 === 0) return;
  const cx = p.x * ppu, cy = shieldCY(p) * ppu, r = shieldR(p) * ppu * (1 + Math.sin(time * 5) * 0.03);
  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r);
  g.addColorStop(0, 'rgba(120,220,255,0)'); g.addColorStop(1, 'rgba(120,220,255,0.22)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ctx.shadowColor = '#9fe8ff'; ctx.shadowBlur = 0.2 * ppu; ctx.lineWidth = Math.max(1.5, 0.03 * ppu);
  ctx.globalAlpha = 0.8;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Vándorló csillanás
  ctx.strokeStyle = ctx.shadowColor = '#ffffff'; ctx.lineWidth = Math.max(2, 0.05 * ppu);
  const a = time * 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.82, a, a + 0.6); ctx.stroke();
  ctx.restore();
}

/** Halványuló ív (suhintás nyoma) a (cx, cy) körül, a from szögtől a to szögig. */
function arc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, from: number, to: number, color: string, alpha: number, width: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, width); ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) {
    const t = from + (to - from) * (i / 10), px = cx + Math.sin(t) * r, py = cy + Math.cos(t) * r;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

export const SPRING_COLOR = '#ffb020';

/** Ugródeszka: a vonal a teteje, alatta rugó. Felpattanáskor a teteje megugrik és visszarezeg. */
export function drawSpring(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, s: number, since = Infinity) {
  const k = since < 0.4 ? since / 0.4 : 1, ext = Math.sin(k * Math.PI * 2.5) * (1 - k) * 0.16;
  const h = 0.22, lift = ext * s, w = Math.hypot(bx - ax, by - ay), n = Math.max(3, Math.round(w / (0.22 * s)));
  ctx.save();
  strokeStyle(ctx, SPRING_COLOR, s, 0.95);
  ctx.lineWidth = Math.max(1.5, 0.035 * s);
  ctx.beginPath();
  for (let i = 0; i <= n * 2; i++) {
    const t = 0.08 + 0.84 * (i / (n * 2)), x = ax + (bx - ax) * t, y = ay + (by - ay) * t - lift;
    const yy = y + (i % 2 ? h * s + lift : 0.04 * s);
    if (i) ctx.lineTo(x, yy); else ctx.moveTo(x, yy);
  }
  ctx.stroke();
  ctx.lineWidth = Math.max(2.5, 0.07 * s);
  ctx.beginPath(); ctx.moveTo(ax, ay - lift); ctx.lineTo(bx, by - lift); ctx.stroke();
  ctx.globalAlpha = 0.5;
  ctx.beginPath(); ctx.moveTo(ax, ay + h * s); ctx.lineTo(bx, by + h * s); ctx.stroke();
  ctx.restore();
}

/** Pálya a játékban: a tömör vonal halványan (a valódi bútor látszik; a generált padló erősen), az átjárható szaggatottan. */
export function drawWorld(ctx: CanvasRenderingContext2D, w: World, showSolid: boolean, time = 0) {
  const s = w.ppu;
  ctx.save();
  ctx.lineCap = 'round';
  for (const g of w.segs) {
    if (g.kind === 'spring') { drawSpring(ctx, g.ax * s, g.ay * s, g.bx * s, g.by * s, s, time - (g.hitAt ?? -Infinity)); continue; }
    if (g.kind === 'solid' && !showSolid && !g.virtual) continue;
    ctx.beginPath();
    ctx.moveTo(g.ax * s, g.ay * s);
    ctx.lineTo(g.bx * s, g.by * s);
    if (g.kind === 'oneway') {
      ctx.strokeStyle = ONEWAY_COLOR;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(2, 0.05 * s);
      ctx.setLineDash([0.18 * s, 0.14 * s]);
    } else {
      ctx.strokeStyle = '#fff';
      ctx.globalAlpha = g.virtual ? 0.75 : 0.18;
      ctx.lineWidth = Math.max(1, 0.03 * s);
      ctx.setLineDash([]);
    }
    ctx.stroke();
  }
  ctx.restore();
}
