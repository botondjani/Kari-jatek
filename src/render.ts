import { LEGENDS } from './legend';
import { drawFace, faceOf, faceUp } from './faces';
import { drawHat, isXmas } from './xmas';
import { type Act, ACTS, CLAPS, DUNK_FLY, SLAM_AT, SWING_W, DUO_T, P, type Player, POINT, shieldCY, shieldR } from './player';
import { type WeaponKind, WEAPONS } from './weapons';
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
  /** Csúfolódó tánc (szemből): melyik (0 diszkó, 1 terpeszugrás, 2 csúfolódás, 3 csirketánc, 4 floss, 5 robottánc, 6 fejenpörgés;
   *  ketten: 7 pacsi, 8 kánkán; győzelmi póz: 9 bicepsz, 10 meghajlás, 11 magasba emelt karok; bemutatkozás: 12 piruett,
   *  13 léggitár, 14 hula, 15 kozáktánc, 16 oldalra mutat) és mióta; side: merre van a párja, vagy merre mutat. */
  dance?: { kind: number; t: number; side?: number };
  /** 0..1: nyugodtan áll (kihúzza magát, kis terpesz, a karok lazán a teste mellett). */
  stand?: number;
  /** Jégkorona (Fagyos fogócska: ő a fogó). */
  icy?: boolean;
  /** Széken ül. */
  sit?: boolean;
  /** Hogyan ül (Player.sitKind). */
  sitKind?: number;
  /** Puttonyban kotorászik (mióta): a hasa a peremén, a felsőteste bent, a lába kapálózik. */
  dig?: number;
  /** Két kézzel dörzsöli a jeget. */
  rub?: boolean;
  /** Tétlenkedés: melyik (0 nyújtózik, 1 csípőre tett kézzel dobol a lábával, 2 nézelődik, 3 melegít: helyben rugózik), mennyire (0..1) és mióta. */
  idle?: { kind: number; k: number; t: number };
  /** Korona van a fején; lerepült a mikulássapkája. */
  crown?: boolean;
  noHat?: boolean;
  /** Kinek a fényképe a feje, ha van (faces.ts). */
  face?: string;
  /** Fejen pörög: a fényképes fej magasabb, ennyivel feljebb kell emelni, hogy ne a talajba lógjon. */
  raise?: boolean;
  /** Pörgés a test közepe körül (szaltó, forgó kardcsapás, hátralökött bukfenc), radián, óramutató szerint. */
  spin?: number;
  /** Találat: hol érte (0 láb, 1 törzs, 2 fej), merre löki, és mennyire tart még (0..1). */
  hit?: { zone: number; dir: number; k: number };
  /** Ugrás-változat: 0 csillag, 1 lépő, 2 nyílegyenes; mértéke 0..1. */
  leap?: { kind: number; k: number };
  /** Átmenet az előző mozdulatból: ennyivel tér még el minden pont (vonalanként 4 szám, fej, kéz). */
  off?: number[];
  /** 0..1: összegömbölyödik (térd a mellkashoz, kéz a térden), pl. szaltó közepén. */
  tuck?: number;
  /** 0..1: kapálózik (hátralökve repül). */
  flail?: number;
  /** Melyik lökés (0 kétkezes, 1 egyenes, 2 felütés, 3 rúgás): a push mértéke szerint. */
  punch?: number;
  /** Becsúszás: melyik (0 lábbal előre, 1 fejest, 2 térdcsúszás) és mennyire (0..1). */
  tackle?: { kind: number; k: number };
  /** Egyszeri mozdulat (rúgás, fejelés, dobás, zsákolás, öröm): hol tart (0..1) és mennyire érvényesül. */
  act?: { kind: Act; k: number; w: number };
  /** Amit a kezében tart: a fogás helye a talpponthoz képest (karaktermagasságban); two: két kézzel; other: a másik kezével. */
  carry?: { x: number; y: number; two: boolean; other?: boolean; rim?: boolean };
  /** A gyűrűn lóg: mióta (mp), és mennyire húzza fel magát (0..1). */
  grip?: { t: number; pull: number; lag?: number };
  /** Vízszintes gyorsulás -1..1: induláskor előredől, fékezéskor hátradől és kitámaszt. */
  acc?: number;
}
export const IDLE: Pose = { phase: 0, speed: 0, facing: 1, air: 0, slide: 0, push: 0, crouch: 0, hurt: 0, fall: 0, t: 0, aimA: null };

export type Line = [number, number, number, number];
/** back: a hátsó végtagok (halványabban rajzolva); hand: a fegyvert tartó kéz. */
export interface Parts { lines: Line[]; back: boolean[]; head: { x: number; y: number; r: number }; hand: { x: number; y: number } }

type V = { x: number; y: number };
/** Ülve a csípő magassága (a szék ülőkéje: chairs.ts). */
const SIT = 0.29;
const THIGH = 0.235, SHIN = 0.235, UPPER = 0.19, FORE = 0.18;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixV = (a: V, b: V, k: number): V => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) });
const add = (a: V, x: number, y: number): V => ({ x: a.x + x, y: a.y + y });

/** A pörgés középpontja a talpponttól felfelé (karaktermagasság egységben). */
const SPIN_C = 0.5;
/** A test közepe körüli pörgés a rajzon (x, y a talppont pixelben, s pixel/karaktermagasság). */
export function spinAbout(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, a: number) {
  const cy = y - SPIN_C * s;
  ctx.translate(x, cy); ctx.rotate(a); ctx.translate(-x, -cy);
}
/** Dőlés a csípő körül: a csípő magassága állva, és ahová dőlve süllyed (hogy fekve a test a talajon legyen). */
const HIP = 0.455;
export const hipAt = (a: number) => HIP - 0.28 * Math.min(1, Math.abs(a) / 1.15);
/** Egy (talpponthoz mért) pont helye a dőlés után, és vissza. */
export function leanPoint(x: number, y: number, a: number): [number, number] {
  const c = Math.cos(a), sn = Math.sin(a), yy = y + HIP;
  return [x * c - yy * sn, x * sn + yy * c - hipAt(a)];
}
export function unlean(x: number, y: number, a: number): [number, number] {
  const c = Math.cos(a), sn = Math.sin(a), yy = y + hipAt(a);
  return [x * c + yy * sn, -x * sn + yy * c - HIP];
}
/** Egy (talpponthoz mért) pont helye a pörgés után. */
export function spinPoint(x: number, y: number, a: number): [number, number] {
  const c = Math.cos(a), sn = Math.sin(a), yy = y + SPIN_C;
  return [x * c - yy * sn, x * sn + yy * c - SPIN_C];
}

/** Kétcsuklós végtag: a középső ízület (térd, könyök) az (nx, ny) irány oldalára hajlik. Ha a végtag épp arra mutat, az ízület
 *  folyamatosan fordul át a másik oldalra (mintha a tengelye körül csavarodna), nem ugrik. Visszaadja az ízületet és a végpontot. */
export function limb(root: V, target: V, a: number, b: number, nx: number, ny: number): [V, V] {
  const dx = target.x - root.x, dy = target.y - root.y, len = Math.max(1e-4, Math.hypot(dx, dy)), ux = dx / len, uy = dy / len;
  const d = Math.min(len, a + b - 1e-4), along = Math.max(-a, Math.min(a, (a * a + d * d - b * b) / (2 * Math.max(d, 1e-4))));
  const v = Math.max(-1, Math.min(1, (ux * ny - uy * nx) / 0.5)), h = Math.sqrt(a * a - along * along) * v * (1.5 - 0.5 * v * v);
  return [{ x: root.x + ux * along - uy * h, y: root.y + uy * along + ux * h }, { x: root.x + ux * d, y: root.y + uy * d }];
}

/** Ezek a táncok oldalnézetben látszanak (a többi szemből). */
const SIDE_DANCES = [7, 10];

/** A pálcikaember vonalai a talpponthoz képest, karaktermagasság egységben. */
export function figureParts(p: Pose): Parts {
  const f = p.facing, side = f >= 0 ? 1 : -1;
  const ground = 1 - p.air, run = p.speed * ground, rise = Math.max(0, -p.fall) * p.air;
  const acc = (p.acc ?? 0) * ground, brake = Math.max(0, -acc * side) * Math.min(1, p.speed * 1.6 + 0.15);
  const breath = Math.sin(p.t * 2.6) * 0.01 * (1 - p.speed) * ground;
  const bob = run * 0.04 * Math.abs(Math.sin(p.phase));   // a lépés közepén a legalacsonyabb

  // Tánc: ütem (2 Hz); jack: a terpeszugrás fázisa (0 zárt, 1 nyitott)
  const dn = p.dance, dk = dn ? dn.kind : -1, beat = dn ? dn.t * Math.PI * 4 : 0, jack = Math.abs(Math.sin(beat / 2));
  const front = !!dn && !SIDE_DANCES.includes(dk);
  // Robottánc: másodpercenként 4 szaggatott mozdulat
  const step = dk === 5 ? Math.floor(dn!.t * 4) : 0;
  // Pacsi: a három csattanás (magas, mély, felugrós dupla) közelsége 0..1
  const clap = (i: number) => { const d = Math.max(0, 1 - Math.abs(dn!.t % (DUO_T / 2) - CLAPS[i]) / 0.2); return d * d * (3 - 2 * d); };
  const [hi, lo, dbl] = dk === 7 ? [clap(0), clap(1), clap(2)] : [0, 0, 0];
  // Kánkán: ütemenként másik láb rúg; meghajlás: lassan le, vissza
  const kickN = dk === 8 ? Math.floor(dn!.t * 2.5) : 0, kick = dk === 8 ? Math.sin((dn!.t * 2.5 - kickN) * Math.PI) : 0;
  const bow = dk === 10 ? Math.min(1, Math.max(0, 1.4 * Math.sin(dn!.t * 2.6 - 0.3))) : 0, hop = Math.abs(Math.sin(beat * 0.75));
  // Bemutatkozó táncok: a végén (up) piruettnél és kitárt karoknál „tádá”, a hulánál és a kozáknál nagy ugrás
  const dt = dn?.t ?? 0, tada = dk === 12 && (dt < 0.35 || dt > 1.85), turn = dk === 12 && !tada ? Math.cos((dt - 0.35) * Math.PI * 4) : 1;
  const up = dk === 14 || dk === 15 ? Math.sin(Math.PI * Math.min(1, Math.max(0, (dt - 1.75) / 0.6))) : 0;
  const hula = Math.max(-1, Math.min(1, 2.5 * Math.sin(dt * Math.PI * 1.7))), kz = Math.sin(dt * Math.PI * 3.4), pt = dk === 16 ? dn!.side ?? 1 : 0;
  const id = p.idle, ik = id ? id.k : 0, st0 = p.stand ?? 0, turned = Math.max(-1, Math.min(1, f * 1.5));
  // Állva lassan egyik lábáról a másikra nehezedik; nyújtózva oldalra hajol; melegítve rugózik; nézelődve forgatja a fejét
  const shift = st0 * 0.014 * Math.sin(p.t * 1.1), bend = id?.kind === 0 ? 0.07 * ik * Math.sin(id.t * 2.6) : 0;
  const bounce = id?.kind === 3 ? 0.05 * ik * Math.abs(Math.sin(id.t * 7)) : 0, look = id?.kind === 2 ? ik * Math.sin(id.t * 2.6) : 0;
  const dSway = dk === 0 ? 0.06 * Math.sin(beat / 2) : dk === 2 ? 0.05 * Math.sin(beat * 2) : dk === 4 ? -0.09 * Math.sin(beat * 1.2)
    : dk === 13 ? 0.04 * Math.sin(beat / 2) : dk === 14 ? -0.1 * hula * (1 - up) : pt ? -0.03 * pt + 0.015 * Math.sin(beat * 0.6) : 0;
  const dBob = dk === 1 ? -0.12 * jack : dk === 3 ? 0.07 * Math.abs(Math.sin(beat)) : dk === 5 ? 0.03 * (step % 2)
    : dk === 7 ? -0.16 * dbl + 0.05 * lo : dk === 8 ? 0.03 * (1 - kick) : dk === 9 ? 0.05 + 0.03 * Math.sin(beat) : dk === 10 ? 0 : dk === 11 ? -0.12 * hop
    : dk === 12 ? (tada ? 0.02 : -0.02) : dk === 13 ? 0.05 + 0.03 * Math.abs(Math.sin(beat)) : dk === 14 ? 0.06 - 0.45 * up : dk === 15 ? 0.19 - 0.02 * Math.abs(kz) - 0.6 * up
    : pt ? 0.02 + 0.03 * Math.abs(Math.sin(beat * 0.6)) : dk >= 0 ? 0.04 * Math.abs(Math.sin(beat)) : 0;
  // Fej: csirke bólogat, robot rángatja, csúfolódva billeg
  const headD = dk === 3 ? { x: 0.05 * Math.sin(beat * 2), y: -0.02 * Math.abs(Math.cos(beat * 2)) } : dk === 5 ? { x: 0.035 * ((step % 3) - 1), y: 0 }
    : dk === 2 ? { x: 0.04 * Math.sin(beat * 2), y: 0 } : dk === 13 ? { x: 0.03, y: 0.05 * Math.abs(Math.sin(beat)) } : pt ? { x: 0.03 * pt, y: 0 } : { x: 0, y: 0 };
  const pk = p.punch ?? 0, tk = p.tackle ? p.tackle.k : 0, tkind = p.tackle ? p.tackle.kind : -1;
  const hip = { x: dSway + shift, y: -0.455 + bob + dBob + bounce + p.crouch * 0.17 + 0.05 * Math.abs(acc) + p.push * [0.05, 0.04, -0.06, 0][pk] + breath * 0.5 };
  // Széken ülve a csípő az ülőkén, a sípcsont függőleges, a kezek a térden
  if (p.sit) { hip.x = -f * 0.08; hip.y = -SIT + breath; }
  const sk = p.sit ? p.sitKind ?? 0 : -1, dig = p.dig;
  if (dig !== undefined) { hip.x = f * 0.1; hip.y = -0.97 + 0.03 * Math.sin(dig * 19); }
  const aw = p.act?.w ?? 0, ak = p.act?.kind, at = p.act ? p.act.k * ACTS[p.act.kind] : 0;
  if (ak === 'sulk') hip.y += 0.2 * aw;   // térdre rogy
  else if (ak === 'stuff') hip.y += 0.06 * aw * Math.abs(Math.sin(at * 22));
  else if (ak === 'shiver') { hip.x += 0.018 * aw * Math.sin(at * 75); hip.y += 0.05 * aw; }
  else if (ak === 'startle') hip.y += 0.05 * aw;
  // Találat: törzsön a csípője hátralökődik (összecsuklik), lábon a lába kiszalad, fejen a feje hátracsuklik
  const ht = p.hit, hk = ht ? ht.dir * ht.k : 0;
  if (ht) { hip.x += hk * [0.03, 0.16, 0.02][ht.zone]; hip.y += ht.k * [0.07, 0.03, 0][ht.zone]; headD.x += hk * [-0.03, -0.06, 0.08][ht.zone]; headD.y += ht.k * [0.02, 0.04, 0.03][ht.zone]; }
  const shotHop = p.act?.kind === 'shoot' && p.air < 0.5 ? 0.15 * Math.sin(Math.PI * Math.min(1, p.act.k / 0.75)) : 0;
  const tuck = p.tuck ?? 0, flail = (p.flail ?? 0) * (ht ? 1 - ht.k : 1), act = p.act;
  const lean = 0.13 * acc + f * (0.1 * run + [0.15, 0.12, -0.05, -0.14][pk] * p.push + 0.07 * p.crouch + 0.14 * tuck) + (p.hit ? p.hit.dir * p.hit.k * [-0.17, -0.2, 0.2][p.hit.zone] : -f * 0.12 * p.hurt) + (dn ? -dSway * 0.8 : 0) + bend - shift + 0.02 * look;
  // Meghajláskor a törzs a csípőből előredől
  const neck = dig !== undefined ? add(hip, f * (0.2 + 0.05 * Math.sin(dig * 11)), 0.26)
    : sk === 1 ? add(hip, -f * 0.11, -0.31 + breath) : sk === 2 ? add(hip, f * 0.17, -0.27 + breath)
    : ak === 'sulk' ? add(hip, f * (0.13 * aw + lean), -0.33 + 0.05 * aw) : ak === 'yank' ? add(hip, -f * 0.12 * aw + lean, -0.32)
    : bow ? add(hip, f * 0.33 * Math.sin(1.35 * bow), -0.33 * Math.cos(1.35 * bow)) : add(hip, lean, -0.33 + breath);
  const sh = mixV(hip, neck, 0.86);
  // A fej a törzs meghosszabbításában ül
  const tl = Math.hypot(neck.x - hip.x, neck.y - hip.y);
  const hr = p.headR ?? 0.11;
  const head = { x: neck.x + ((neck.x - hip.x) / tl) * (hr + 0.01) + headD.x + 0.045 * look, y: neck.y + ((neck.y - hip.y) / tl) * (hr + 0.01) + headD.y, r: hr };

  // Zsákolásnál: hol tart a repülés (1: a gyűrűnél), a lecsapás, és mióta lóg
  const du = act ? dunkU(act.kind, act.k) : 0, slam = Math.max(0, (du - SLAM_AT) / (1 - SLAM_AT)), hang = p.grip?.t ?? 0;
  // Kosárra dobás a földről: kis felugrással
  if (shotHop) hip.y -= shotHop;

  const lines: Line[] = [[hip.x, hip.y, neck.x, neck.y]], back: boolean[] = [false];
  const seg = (a: V, b: V, bk: boolean) => { lines.push([a.x, a.y, b.x, b.y]); back.push(bk); };

  // Lábak: talppont-célok, a térd magától hajlik
  [1, -1].forEach((sgn, i) => {
    const ph = p.phase + i * Math.PI;
    const stand = mixV({ x: sgn * 0.07 * (1 - Math.abs(f)) + f * sgn * 0.05, y: 0 }, { x: f * sgn * 0.095, y: 0 }, st0);
    const stride = { x: -f * 0.28 * Math.cos(ph), y: -0.2 * Math.max(0, Math.sin(ph)) };
    let foot = mixV(stand, stride, p.speed);
    if (brake) foot = mixV(foot, { x: f * (i ? -0.1 : 0.3), y: 0 }, brake * 0.8);   // fékezéskor az első lábával kitámaszt
    // Rúgásnál az első láb csípőmagasságban előre, a többi lökésnél kitámasztott terpesz
    foot = mixV(foot, pk === 3 ? (i ? { x: -f * 0.06, y: 0 } : add(hip, f * 0.45, 0.12)) : { x: f * (i ? -0.27 : 0.16), y: 0 }, p.push);
    const air = mixV(add(hip, f * (i ? -0.06 : 0.15), i ? 0.33 : 0.24), add(hip, f * (i ? -0.15 : 0.1), i ? 0.4 : 0.43), (p.fall + 1) / 2);
    foot = mixV(foot, air, p.air);
    // Összegömbölyödve a térd a mellkashoz húzva
    if (tuck) foot = mixV(foot, add(hip, f * (i ? 0.05 : 0.15), i ? 0.2 : 0.14), tuck);
    foot = mixV(foot, add(hip, -f * (i ? 0.05 : 0.2), i ? 0.4 : 0.3), p.slide);
    // Kapálózás: szétálló, rugdalózó lábak
    if (flail) foot = mixV(foot, add(hip, sgn * 0.17 + 0.07 * Math.sin(p.t * 21 + i * 2), 0.34 + 0.05 * Math.cos(p.t * 17 + i)), flail);
    // Becsúszás (dőlés előtti testhelyzetben): fejesnél a láb nyújtva, térdcsúszásnál a sípcsont hátul a földön
    if (tkind === 1) foot = mixV(foot, i ? add(hip, -f * 0.22, 0.3) : { x: f * 0.02, y: 0.02 }, tk);   // a hátsó láb felrúgva
    else if (tkind === 2) foot = mixV(foot, add(hip, -f * (i ? 0.34 : 0.3), i ? -0.02 : 0.03), tk);
    else if (tkind === 0 && i) foot = mixV(foot, add(hip, f * 0.12, 0.3), tk);   // a hátsó láb behajlítva
    if (act) {
      const swing = Math.max(0, (act.k - 0.3) / 0.7);
      const t = act.kind === 'kick' ? (i ? { x: -f * 0.05, y: 0 } : mixV(add(hip, f * 0.44, 0.06), { x: f * 0.16, y: 0 }, swing))
        : act.kind === 'volley' ? (i ? add(hip, -f * 0.1, 0.4) : add(hip, f * 0.45, 0.08 + 0.2 * swing))
        : act.kind === 'bicycle' ? add(hip, f * ((act.k < 0.4) === !i ? 0.06 : 0.24), (act.k < 0.4) === !i ? 0.46 : 0.18)   // ollózó lábak
        : act.kind === 'header' ? (p.air > 0.5 ? add(hip, -f * (i ? 0.24 : 0.1), i ? 0.3 : 0.4) : foot)
        // Merész rúgások: a hátsó láb a támaszkodó mögött keresztben; sarkazás (háttal a kapunak); skorpió: hátrahajló sarkak; körbe lendülő láb
        : act.kind === 'rabona' ? (i ? mixV({ x: f * 0.36, y: -0.16 }, { x: f * 0.2, y: -0.02 }, swing) : { x: -f * 0.02, y: 0 })
        : act.kind === 'heel' ? (i ? mixV(add(hip, -f * 0.42, 0.14), { x: -f * 0.12, y: 0 }, swing) : { x: f * 0.04, y: 0 })
        : act.kind === 'scorpion' ? add(hip, -f * (i ? 0.36 : 0.3), i ? 0.02 : 0.12)
        : act.kind === 'tornado' ? (i ? add(hip, -f * 0.08, 0.38) : add(hip, f * 0.46, 0.02 + 0.3 * swing))
        : act.kind === 'dive' ? add(hip, -f * (i ? 0.2 : 0.06), i ? 0.36 : 0.45)
        : act.kind === 'twirl' ? (p.air > 0.5 ? add(hip, i ? -f * 0.12 : f * 0.1, i ? 0.24 : 0.44) : foot)
        : act.kind === 'salto' ? add(hip, f * (i ? 0.1 : 0.17), i ? 0.2 : 0.15)
        // Láb alatt átvett: az első láb a magasban, alatta megy át a labda, aztán terpesz; 360: behúzott térd; szaltós: gombóc, a végén kinyúlik
        : act.kind.startsWith('dunk') ? dunkFoot(+act.kind[4], i, du, slam, hang, hip, f, p.grip?.pull ?? 0, p.grip?.lag)
        : act.kind === 'stuff' ? { x: f * (i ? -0.22 : 0.14), y: 0 }
        : act.kind === 'sulk' ? add(hip, -f * (i ? 0.22 : 0.08), i ? 0.24 : 0.25)
        : act.kind === 'stomp' ? { x: sgn * 0.1, y: -0.16 * Math.max(0, Math.sin(at * 19 + i * Math.PI)) }
        : act.kind === 'startle' ? (i ? { x: -f * 0.1, y: 0 } : { x: f * 0.2, y: -0.2 })
        : ['yank', 'shiver'].includes(act.kind) ? foot
        : act.kind === 'shoot' && shotHop ? { x: foot.x * 0.6, y: foot.y - shotHop * 0.95 } : foot;
      foot = mixV(foot, t, act.w);
    }
    if (p.leap) foot = mixV(foot, p.leap.kind === 0 ? add(hip, sgn * 0.3, 0.3) : p.leap.kind === 1 ? add(hip, f * (i ? -0.36 : 0.34), i ? 0.24 : 0.2) : add(hip, -f * (i ? 0.07 : 0.02), 0.45), p.leap.k);
    if (ht) foot = mixV(foot, ht.zone === 0 ? { x: hip.x + ht.dir * (i ? 0.2 : 0.3), y: hip.y + 0.35 } : ht.zone === 1 ? add(hip, -ht.dir * (i ? 0.02 : 0.14), 0.42) : foot, ht.k * 0.85);
    // Az első lábfej ütemre dobol
    if (id?.kind === 1 && !i) foot = mixV(foot, { x: f * 0.15, y: -0.03 * Math.max(0, Math.sin(id.t * 12)) }, ik);
    if (dn) {
      // 0: az egyik láb ütemre dobbant; 1: terpesz-zár; 2: felváltva rogyasztott térd; 3: csirke: kifelé álló térd, toporog;
      // 4: floss: helyben; 5: robot: szaggatott lépés; 6: fejenpörgés: a lábak (fejjel lefelé) ollóznak
      if (dk === 1) foot = { x: sgn * (0.07 + 0.17 * jack), y: -0.1 * jack };
      else if (dk === 3) foot = { x: sgn * 0.17, y: -0.06 * Math.max(0, Math.sin(beat + i * Math.PI)) };
      else if (dk === 4) foot = { x: sgn * 0.09, y: 0 };
      else if (dk === 5) foot = { x: sgn * (0.1 + 0.05 * ((step + i) % 2)), y: (step + i) % 4 === 0 ? -0.07 : 0 };
      else if (dk === 6) foot = { x: 0.26 * Math.sin(beat * 0.75 + i * Math.PI), y: 0.02 - 0.04 * Math.cos(beat * 0.75) };
      else if (dk === 7) foot = { x: f * sgn * 0.09, y: -0.16 * dbl };
      else if (dk === 8) foot = kickN % 2 === i ? mixV({ x: sgn * 0.07, y: 0 }, add(hip, sgn * 0.4, -0.02), kick) : { x: sgn * 0.05, y: 0 };
      else if (dk === 9) foot = { x: sgn * 0.17, y: 0 };
      else if (dk === 10) foot = { x: f * sgn * 0.07, y: 0 };
      else if (dk === 11) foot = { x: sgn * 0.13, y: -0.12 * hop };
      // Piruett: egyik lábujjhegyen, a másik lábfej a térdnél; léggitár: széles terpesz; hula és kozák: a végén csillagugrás
      else if (dk === 12) foot = !i ? { x: 0.02, y: 0 } : tada ? { x: -0.26, y: -0.02 } : { x: hip.x, y: hip.y + 0.25 };
      else if (dk === 13) foot = { x: sgn * 0.2, y: !i && dt > 1.2 ? -0.08 * Math.max(0, Math.sin(beat)) : 0 };
      else if (dk === 14) foot = mixV({ x: sgn * 0.12, y: -0.04 * Math.max(0, Math.sin(beat + i * Math.PI)) }, add(hip, sgn * 0.33, 0.24), up);
      else if (dk === 15) foot = mixV(mixV({ x: sgn * 0.05, y: 0 }, { x: sgn * 0.46, y: -0.1 }, Math.max(0, sgn * kz)), add(hip, sgn * 0.36, 0.14), up);
      else if (dk === 16) foot = { x: sgn * 0.13, y: -0.035 * Math.max(0, Math.sin(beat * 0.6 + i * Math.PI)) };
      else foot = { x: sgn * 0.12, y: dk === 0 ? (i ? -0.08 * Math.max(0, Math.sin(beat)) : 0) : -0.05 * Math.max(0, Math.sin(beat + i * Math.PI)) };
    }
    if (p.sit) foot = sk === 1 ? { x: f * (i ? 0.3 : 0.36), y: i ? 0 : -0.1 + 0.02 * Math.sin(p.t * 5) } : sk === 3 && !i ? { x: f * 0.3, y: -0.15 + 0.02 * Math.sin(p.t * 6) } : { x: f * (i ? 0.13 : 0.2), y: 0 };
    if (dig !== undefined) foot = add(hip, -f * (0.3 + 0.1 * Math.sin(dig * 17 + i * Math.PI)), 0.02 - 0.24 * Math.sin(dig * 17 + i * Math.PI));   // kalimpál
    const [knee, end] = limb(hip, foot, THIGH, SHIN, front ? sgn : mix(turned * 0.95, sgn * turned, st0), front ? 0 : -0.3 * (1 - st0));
    seg(hip, knee, i === 1); seg(knee, end, i === 1);
  });

  // Karok: kézpont-célok, a könyök hátra hajlik
  let hand: V = sh;
  const big = faceUp(p.face) > 0;
  [1, -1].forEach((sgn, i) => {
    const ph = p.phase + i * Math.PI;
    let h = { x: sh.x + sgn * 0.07 + f * 0.02 + Math.sin(p.t * 1.3 + i) * 0.01, y: sh.y + 0.35 };
    h = mixV(h, { x: sh.x + f * sgn * 0.13 + shift, y: sh.y + 0.325 }, st0);
    h = mixV(h, { x: sh.x + f * 0.24 * Math.cos(ph), y: sh.y + 0.27 - 0.1 * Math.abs(Math.cos(ph)) }, run);
    const air = mixV({ x: sh.x + f * 0.05 + sgn * 0.23, y: sh.y - 0.24 }, { x: sh.x + sgn * 0.3, y: sh.y - 0.05 }, (p.fall + 1) / 2);
    h = mixV(h, air, p.air);
    if (tuck) h = mixV(h, { x: sh.x + f * (i ? 0.17 : 0.23), y: sh.y + (i ? 0.31 : 0.26) }, tuck);
    h = mixV(h, { x: sh.x - f * (i ? 0.3 : 0.22), y: sh.y + (i ? -0.04 : -0.24) }, p.slide);
    // Lökés: kétkezes, egyenes (a másik kéz fedez), felütés, rúgás (a karok egyensúlyoznak)
    const punchH = [
      { x: sh.x + f * (i ? 0.33 : 0.38), y: sh.y + (i ? 0.15 : 0) },
      i ? { x: sh.x + f * 0.13, y: sh.y - 0.01 } : { x: sh.x + f * 0.43, y: sh.y + 0.03 },
      i ? { x: sh.x - f * 0.12, y: sh.y + 0.25 } : { x: sh.x + f * 0.22, y: sh.y - 0.37 },
      i ? { x: sh.x + f * 0.26, y: sh.y + 0.08 } : { x: sh.x - f * 0.24, y: sh.y + 0.12 },
    ][pk];
    h = mixV(h, punchH, p.push);
    // Becsúszás: lábbal előre a karok fent; fejest előrenyújtva (a feje fölött); térdcsúszásnál győzelmi V
    if (tkind === 0) h = mixV(h, { x: sh.x + f * (i ? 0.05 : 0.2), y: sh.y - 0.3 }, tk);
    else if (tkind === 1) h = mixV(h, { x: sh.x + f * (i ? 0.26 : 0.14), y: sh.y - (i ? 0.26 : 0.4) }, tk);
    else if (tkind === 2) h = mixV(h, { x: sh.x + f * (i ? -0.18 : 0.2), y: sh.y - 0.36 }, tk);
    // Találatnál a karok: lábon előre kapálva egyensúlyoz, törzsön a hasához kap, fejen felcsapódnak
    if (ht) h = mixV(h, ht.zone === 0 ? { x: sh.x - ht.dir * (i ? 0.2 : 0.32), y: sh.y + (i ? -0.12 : 0.06) } : ht.zone === 1 ? { x: hip.x - ht.dir * (i ? 0.1 : 0.17), y: hip.y - (i ? 0.02 : 0.14) } : { x: sh.x - ht.dir * 0.08 + sgn * 0.2, y: sh.y - 0.2 }, ht.k * 0.85);
    else h = mixV(h, { x: sh.x + f * 0.1 + sgn * 0.2, y: sh.y - 0.2 }, p.hurt * 0.8);
    if (p.leap) h = mixV(h, p.leap.kind === 0 ? { x: sh.x + sgn * 0.3, y: sh.y - 0.2 } : p.leap.kind === 1 ? { x: sh.x + f * (i ? 0.27 : -0.27), y: sh.y - (i ? 0.12 : -0.05) } : { x: sh.x + f * (i ? 0.02 : 0.1), y: sh.y - 0.36 }, p.leap.k);
    // Kapálózás: a karok fent, összevissza hadonásznak
    if (flail) h = mixV(h, { x: sh.x + sgn * 0.26 + 0.08 * Math.sin(p.t * 24 + i * 2.1), y: sh.y - 0.22 + 0.1 * Math.cos(p.t * 19 + i) }, flail);
    if (id) {
      const t = id.kind === 0 ? { x: sh.x + f * sgn * 0.27, y: sh.y - 0.25 }   // nyújtózik: két kar ferdén a magasba
        : id.kind === 1 ? { x: hip.x + f * sgn * 0.08, y: hip.y - 0.03 }   // csípőre tett kéz
        : id.kind === 3 ? { x: sh.x + f * sgn * 0.2, y: sh.y + 0.03 + 0.02 * Math.sin(id.t * 14 + i * Math.PI) }   // ököl a mellkasa előtt
        : h;
      h = mixV(h, t, ik);
    }
    if (dn) {
      if (dk === 7) {
        // Pacsi: magasan az egyik kéz, aztán mélyen, végül felugorva mindkettő; közben hátralendít
        h = mixV({ x: sh.x + f * (i ? -0.1 : 0.14), y: sh.y + (i ? 0.24 : 0.18) }, i ? { x: sh.x - f * 0.24, y: sh.y + 0.1 } : { x: f * 0.3, y: -0.95 }, hi);
        h = mixV(h, i ? { x: sh.x - f * 0.22, y: sh.y - 0.12 } : { x: f * 0.3, y: -0.52 }, lo);
        h = mixV(h, { x: f * 0.3, y: -1.1 + i * 0.07 }, dbl);
      } else if (dk === 8) {
        // Kánkán: az egyik kar a párja vállán, a másik a magasban integet
        h = sgn === (dn.side ?? 1) ? { x: sh.x + sgn * 0.4, y: sh.y - 0.02 } : { x: sh.x + sgn * (0.2 + 0.05 * Math.sin(beat * 1.25)), y: sh.y - 0.32 };
      } else if (dk === 9) {
        // Bicepsz: két behajlított kar, ütemre feszít
        h = { x: sh.x + sgn * (0.19 - 0.05 * Math.max(0, Math.sin(beat))), y: sh.y - 0.17 };
      } else if (dk === 10) {
        // Meghajlás: egyik kéz a hasán, a másik hátul; felegyenesedve széttárja
        h = mixV({ x: sh.x + sgn * f * 0.33, y: sh.y - 0.12 }, i ? { x: sh.x - f * 0.22, y: sh.y - 0.22 } : { x: hip.x + f * 0.12, y: hip.y - 0.05 }, bow);
      } else if (dk === 11) {
        // Győzelem: ökölbe szorított kezek a magasban
        h = { x: sh.x + sgn * 0.23, y: sh.y - 0.3 - 0.06 * hop };
      } else if (dk === 0) {
        // Diszkó: az egyik kéz ütemre fel-ki, majd le-keresztbe mutat, a másik a csípőn
        const k = Math.min(1, Math.max(0, Math.sin(beat / 2) * 2 + 0.5));
        h = i ? { x: sh.x - 0.17, y: sh.y + 0.24 } : mixV({ x: sh.x + 0.3, y: sh.y - 0.4 }, { x: sh.x - 0.14, y: sh.y + 0.32 }, k);
      } else if (dk === 1) {
        // Terpeszugrás: zárt lábnál lent a kéz, nyitottnál a feje fölött
        h = mixV({ x: sh.x + sgn * 0.12, y: sh.y + 0.33 }, { x: sh.x + sgn * 0.2, y: sh.y - 0.4 }, jack);
      } else if (dk === 2) {
        // Csúfolódás: hüvelykujj a fülnél, ütemre integet („nyenyenye”)
        h = { x: head.x + sgn * (hr + 0.06) + 0.04 * Math.sin(beat * 2 + i * Math.PI), y: head.y - 0.02 + 0.03 * Math.cos(beat * 2) };
      } else if (dk === 3) {
        // Csirketánc: kéz a hónaljban, a könyök szárnyként csapkod
        const fl = (Math.sin(beat * 2) + 1) / 2;
        h = { x: sh.x + sgn * (0.08 + 0.06 * fl), y: sh.y + 0.13 - 0.1 * fl };
      } else if (dk === 4) {
        // Floss: nyújtott karok lent, a csípővel ellentétesen lengenek
        const sw = Math.sin(beat * 1.2);
        h = { x: sh.x + 0.3 * sw + sgn * 0.05, y: sh.y + 0.3 - 0.06 * Math.abs(sw) };
      } else if (dk === 5) {
        // Robottánc: derékszögű könyök, karonként más-más állás, ütemre átkattan
        const st = [{ x: 0.2, y: -0.17 }, { x: 0.36, y: 0 }, { x: 0.2, y: 0.2 }, { x: 0.12, y: -0.3 }][(step * (i ? 3 : 1) + i) % 4];
        h = { x: sh.x + sgn * st.x, y: sh.y + st.y };
      } else if (dk === 12) {
        // Piruett: a kezek a feje fölött összeérnek; előtte, utána széttárja
        h = tada ? { x: sh.x + sgn * 0.34, y: sh.y - 0.12 } : { x: sh.x + sgn * 0.06, y: sh.y - 0.37 };
      } else if (dk === 13) {
        // Léggitár: az egyik kéz a nyakon csúszkál, a másik penget, közben egyszer nagy szélmalomkört ír le
        const mill = dt > 1.15 && dt < 1.75 ? (dt - 1.15) / 0.6 : 0;
        h = i ? (mill ? { x: sh.x - 0.36 * Math.sin(mill * Math.PI * 2), y: sh.y + 0.36 * Math.cos(mill * Math.PI * 2) } : { x: hip.x - 0.02, y: hip.y - 0.08 + 0.08 * Math.sin(beat * 2) })
          : { x: sh.x + 0.33 - 0.05 * Math.sin(beat / 2), y: sh.y - 0.02 + 0.03 * Math.sin(beat / 2) };
      } else if (dk === 14) {
        // Hula: mindkét kéz ugyanarra az oldalra hullámzik; a végén a magasba
        h = mixV({ x: sh.x + hula * (sgn * hula > 0 ? 0.35 : 0.2) , y: sh.y + 0.04 + 0.05 * Math.sin(beat * 1.5 + i * 1.5) }, { x: sh.x + sgn * 0.26, y: sh.y - 0.29 }, up);
      } else if (dk === 15) {
        // Kozáktánc: összefont karok; a végén a magasba
        h = mixV({ x: sh.x - sgn * 0.12, y: sh.y + 0.12 + i * 0.04 }, { x: sh.x + sgn * 0.26, y: sh.y - 0.29 }, up);
      } else if (dk === 16) {
        // Mutat: az egyik kar oldalra nyújtva, ütemre bök, a másik csípőn
        h = sgn === pt ? { x: sh.x + pt * (0.345 + 0.025 * Math.sin(beat * 0.6)), y: sh.y - 0.03 } : { x: hip.x - pt * 0.09, y: hip.y - 0.03 };
      } else {
        // Fejenpörgés: a kezek a fej mellett a földön (fejjel lefelé)
        h = { x: head.x + sgn * 0.2, y: head.y - hr * 0.5 };
      }
    }
    if (act) {
      const t = act.kind === 'kick' ? { x: sh.x + f * (i ? 0.26 : -0.24), y: sh.y + (i ? 0.08 : 0.12) }
        : act.kind === 'volley' ? { x: sh.x + (i ? 0.3 : -0.3), y: sh.y - 0.1 }
        : act.kind === 'bicycle' ? { x: sh.x + sgn * 0.3, y: sh.y + 0.02 }
        : act.kind === 'header' ? { x: sh.x - f * (i ? 0.32 : 0.2), y: sh.y + (i ? 0.04 : 0.2) }
        // Dobás: a csuklója a labda után hajlik előre, a segítő kéz elmarad
        : act.kind === 'shoot' ? (i ? { x: sh.x + f * (0.06 + 0.1 * act.k), y: sh.y - 0.33 + 0.3 * act.k } : { x: sh.x + f * (0.1 + 0.2 * act.k), y: sh.y - 0.36 + 0.14 * act.k })
        : act.kind === 'rabona' || act.kind === 'heel' ? { x: sh.x + f * (i ? -0.3 : 0.28), y: sh.y - (i ? 0.1 : 0.02) }
        : act.kind === 'scorpion' ? { x: sh.x + f * (i ? 0.2 : 0.3), y: sh.y - 0.1 + i * 0.25 }
        : act.kind === 'tornado' ? { x: sh.x + sgn * 0.32, y: sh.y - 0.06 }
        : act.kind === 'dive' ? { x: sh.x - f * (i ? 0.3 : 0.26), y: sh.y + (i ? 0.14 : 0.26) }
        : act.kind === 'twirl' ? { x: sh.x + sgn * 0.12, y: sh.y - 0.35 }
        : act.kind === 'salto' ? { x: sh.x + f * (i ? 0.17 : 0.23), y: sh.y + (i ? 0.31 : 0.26) }
        : act.kind === 'back' ? (i ? { x: sh.x + f * 0.24, y: sh.y - 0.06 } : { x: sh.x - f * (0.14 + 0.2 * act.k), y: sh.y + 0.26 - 0.2 * act.k })
        : act.kind === 'dunk3' && !i ? (p.carry?.other ? { x: sh.x + f * 0.3, y: sh.y - 0.05 } : h)
        : act.kind === 'stuff' ? { x: sh.x + f * 0.28, y: sh.y + 0.06 + 0.13 * Math.abs(Math.sin(at * 22)) + i * 0.03 }   // lefelé gyömöszöli
        : act.kind === 'yank' ? { x: sh.x + f * 0.12, y: sh.y - 0.3 }
        : act.kind === 'sulk' ? { x: head.x + f * (i ? 0.02 : 0.08), y: head.y + 0.05 }   // arcát a kezébe temeti
        : act.kind === 'stomp' ? { x: sh.x + sgn * 0.17, y: sh.y - 0.16 + 0.12 * Math.sin(at * 19 + i * Math.PI) }   // rázza az öklét
        : act.kind === 'shiver' ? { x: sh.x - sgn * 0.1 + 0.02 * Math.sin(at * 60 + i), y: sh.y + 0.13 }   // átöleli magát
        : act.kind === 'startle' ? { x: sh.x + sgn * 0.27, y: sh.y - 0.23 }
        : act.kind === 'cheer' ? { x: sh.x + sgn * 0.22, y: sh.y - 0.3 - 0.04 * Math.sin(act.k * 25) }
        : i ? { x: sh.x + f * (-0.3 + 0.12 * slam), y: sh.y + 0.02 + 0.22 * slam - 0.3 * Math.min(1, hang * 4) } : h;   // zsákolásnál a szabad kéz egyensúlyoz, lecsapáskor lelendül, lógva kitárja
      h = mixV(h, t, act.w);
    }
    // A magasba emelt kar a fényképes fej mellett látszódjon, ne mögötte
    if (big && h.y < sh.y && act?.kind !== 'sulk') h = mixV(h, { x: sh.x + (Math.abs(h.x - sh.x) > 0.13 ? Math.sign(h.x - sh.x) : sgn) * 0.29, y: Math.max(h.y, sh.y - 0.24) }, Math.min(1, (sh.y - h.y) / 0.15));
    if (p.sit && p.push < 0.05) h = sk === 1 ? { x: head.x - f * (0.09 + i * 0.03), y: head.y + 0.03 } : sk === 2 && !i ? { x: head.x + f * 0.06, y: head.y + hr } : sk === 3 && !i ? { x: sh.x + f * (0.2 + 0.05 * Math.sin(p.t * 7)), y: sh.y - 0.28 } : { x: hip.x + f * (i ? 0.17 : 0.24), y: hip.y - 0.05 };
    if (dig !== undefined) h = add(sh, f * (0.05 + 0.08 * Math.sin(dig * 23 + i * 2)), 0.3);
    if (p.rub) h = { x: sh.x + f * 0.31, y: sh.y + 0.08 + 0.13 * Math.sin(p.t * 26 + i * Math.PI) };
    // A kézben tartott tárgy két oldalán (a feje fölött alulról) fogja
    if (p.carry && (i === (p.carry.other ? 1 : 0) || p.carry.two)) {
      const c = p.carry, high = c.y < -1.05;
      h = c.rim ? { x: c.x + f * (i && c.two ? -0.07 : 0), y: c.y } : !c.two ? { x: c.x, y: c.y } : high ? { x: c.x + f * (i ? -0.15 : 0.13), y: c.y + 0.1 } : { x: c.x + f * (i ? -0.02 : 0.06), y: c.y + (i ? -0.15 : 0.16) };
    }
    if (i === 0 && p.aimA !== null) h = { x: sh.x + Math.sin(p.aimA) * 0.36, y: sh.y + Math.cos(p.aimA) * 0.36 };
    const [elbow, end] = limb(sh, h, UPPER, FORE, front ? sgn * 0.95 : mix(-turned * 0.6, sgn * turned * (id?.kind === 3 ? 1 - 2 * ik : 1), st0), front ? 0.3 : 0.8 * (1 - st0));   // táncolva és állva a könyök kifelé (ököllel lefelé)
    seg(sh, elbow, i === 1); seg(elbow, end, i === 1);
    if (i === 0) hand = end;
  });

  // Emelkedéskor kicsit megnyúlik
  const st = 1 + 0.07 * rise;
  for (const l of lines) { l[0] *= turn; l[2] *= turn; l[1] *= st; l[3] *= st; }   // a piruett a szélesség változásából látszik
  const o = p.off, n = lines.length * 4;
  if (o) lines.forEach((l, i) => { for (let j = 0; j < 4; j++) l[j] += o[i * 4 + j]; });
  return { lines, back, head: { ...head, x: head.x + (o ? o[n] : 0), y: head.y * st + (o ? o[n + 1] : 0) }, hand: { x: hand.x + (o ? o[n + 2] : 0), y: hand.y * st + (o ? o[n + 3] : 0) } };
}

/** Folyékony átmenet: ha a mozdulat (key) hirtelen másikra vált, a figura onnan és azzal a lendülettel folytatja, ahogy épp
 *  mozgott, és az eltérés rugózva simul el (a végtagok nem állnak meg egy pillanatra a mozdulatok közt). */
export class Flow {
  private key = '';
  /** Az utoljára látott és a valódi póz pontjai (az utolsó szám a pörgés), a látott pontok sebessége, és az eltérés a sebességével. */
  private shown: number[] | null = null;
  private raw: number[] = [];
  private speed: number[] = [];
  private off: number[] | null = null;
  private vel: number[] = [];
  private fresh = false;
  private w = 4 / FLOW_T;

  /** Minden rajzolási lépésben egyszer; visszaadja a kiegészített pózt. jump: hirtelen helyváltoztatás (újraéledés), nincs mit simítani. */
  step(pose: Pose, key: string, dt: number, jump = false, dur = FLOW_T): Pose {
    const { lines, head, hand } = figureParts(pose), raw = [...lines.flat(), head.x, head.y, hand.x, hand.y, pose.spin ?? 0], n = raw.length - 1;
    const old = this.shown;
    dt = Math.max(dt, 1e-3);
    if (jump || old?.length !== raw.length) { this.shown = raw; this.speed = raw.map(() => 0); this.off = null; }
    else {
      if (key !== this.key) {
        this.off = old.map((v, i) => v - raw[i]);
        this.off[n] = Math.atan2(Math.sin(this.off[n]), Math.cos(this.off[n]));
        this.vel = [...this.speed]; this.w = 4 / dur; this.fresh = true;
      } else if (this.off && this.fresh) {
        // Az új mozdulat saját sebessége már nem eltérés
        this.vel = this.vel.map((v, i) => v - Math.max(-FLOW_V, Math.min(FLOW_V, (raw[i] - this.raw[i]) / dt)));
        this.fresh = false;
      }
      if (this.off) {
        const { off, vel, w } = this, e = Math.exp(-w * dt);
        let most = 0;
        for (let i = 0; i <= n; i++) { const c = vel[i] + w * off[i]; off[i] = (off[i] + c * dt) * e; vel[i] = (vel[i] - w * c * dt) * e; most = Math.max(most, Math.abs(off[i])); }
        if (most < 0.002 && !this.fresh) this.off = null;
      }
      const off = this.off;
      this.shown = off ? raw.map((v, i) => v + off[i]) : raw;
      this.speed = this.shown.map((v, i) => Math.max(-FLOW_V, Math.min(FLOW_V, (v - old[i]) / dt)));
      this.speed[n] = 0;   // a pörgés lendületét az eltérés nem viszi tovább
    }
    this.key = key; this.raw = raw;
    return { ...pose, off: this.off ? this.off.slice(0, n) : undefined, spin: this.shown[n] };
  }
}
/** Ennyi idő alatt simul át egyik mozdulat a másikba (mp); labdával a kézben és dobásnál gyorsabban, hogy a keze ne maradjon le a
 *  labdától. A továbbvitt lendület legnagyobb sebessége. */
const FLOW_T = 0.2, FLOW_BALL = 0.07, FLOW_V = 7;

export function strokeStyle(ctx: CanvasRenderingContext2D, color: string, s: number, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, 0.075 * s);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 0.18 * s;
}

/** Pálcikaember rajzolása. (x, y) a talppont eszközpixelben, s = pixel/karaktermagasság. */
export function drawFigure(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, pose: Pose, alpha = 1, glow = true, robot = false, flash?: number) {
  const { lines, back, head } = figureParts(pose);
  ctx.save();
  if (pose.tilt) {
    // A csípő körül dől, és közben a csípő lesüllyed, hogy a test a talajon feküdjön
    ctx.translate(x, y - hipAt(pose.tilt) * s); ctx.rotate(pose.tilt); ctx.translate(-x, -(y - HIP * s));
  }
  const face = glow && !robot ? faceOf(pose.face) : null;
  if (pose.raise && face) ctx.translate(0, -0.25 * (1 - Math.cos(pose.spin ?? 0)) * s);
  if (pose.spin) spinAbout(ctx, x, y, s, pose.spin);
  // A sapka, korona köre: a pálcikafej, vagy a fényképes fej teteje
  let top = { x: x + head.x * s, y: y + head.y * s, r: head.r * s };
  for (const pass of flash === undefined ? [0, 1] : [0, 1, 2]) {
    // 2: az eltalált testrész fehéren, a többi fölött (a vonalak: törzs, 4 láb, karok)
    const isBack = pass === 0, lit = pass === 2;
    strokeStyle(ctx, lit ? '#ffffff' : color, s, alpha * (isBack ? 0.55 : 1));
    if (!glow) ctx.shadowBlur = 0;
    ctx.beginPath();
    lines.forEach(([x1, y1, x2, y2], i) => {
      if (lit ? flash !== (i > 0 && i < 5 ? 0 : 1) : back[i] !== isBack) return;
      ctx.moveTo(x + x1 * s, y + y1 * s); ctx.lineTo(x + x2 * s, y + y2 * s);
    });
    if (!isBack && (!lit || flash === 2)) {
      const hx = x + head.x * s, hy = y + head.y * s, r = head.r * s;
      if (robot) {
        // Robot: szögletes fej antennával és résszemmel
        ctx.rect(hx - r, hy - r * 0.9, r * 2, r * 1.8);
        ctx.moveTo(hx, hy - r * 0.9); ctx.lineTo(hx, hy - r * 1.6);
        ctx.moveTo(hx + r * 0.35, hy - r * 1.6); ctx.arc(hx, hy - r * 1.6, r * 0.35, 0, Math.PI * 2);
        ctx.moveTo(hx - r * 0.5 + pose.facing * r * 0.2, hy - r * 0.1); ctx.lineTo(hx + r * 0.5 + pose.facing * r * 0.2, hy - r * 0.1);
      } else if (!face) { ctx.moveTo(hx + r, hy); ctx.arc(hx, hy, r, 0, Math.PI * 2); }
    }
    ctx.stroke();
  }
  if (face) { ctx.globalAlpha = alpha; top = drawFace(ctx, face, flash === 2 ? '#ffffff' : color, top.x, top.y, top.r, pose.facing); }
  if (pose.icy) { ctx.globalAlpha = alpha; iceCrown(ctx, top.x, top.y, top.r, s); }
  else if (pose.crown) { ctx.globalAlpha = alpha; crown(ctx, top.x, top.y - top.r - 0.07 * s, 0.13 * s, '#ffd23b'); }
  else if (glow && !robot && !pose.noHat && isXmas()) { ctx.globalAlpha = alpha; const k = face ? 0.12 : 0; drawHat(ctx, top.x, top.y + 1.5 * k * top.r, top.r * (1 + k), pose.facing); }   // a fényképes fejen szélesebb, és a homlokba húzva
  ctx.restore();
}

/** Jégkorona: a fejből kinövő kristályok (a bal lapjuk világos, a jobb sötétebb). */
function iceCrown(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, s: number) {
  ctx.save();
  ctx.translate(x, y); ctx.shadowColor = '#6cc4f5';
  for (const [k, len, lean] of [[-0.9, 0.17, -0.05], [0.9, 0.17, 0.05], [-0.47, 0.23, -0.03], [0.47, 0.23, 0.03], [0, 0.32, 0]]) {
    const w = 0.034 * s, X = k * r * 1.05, b = -r * Math.sqrt(1 - 0.75 * k * k) + 0.02 * s, tip = b - len * s, m = b - len * 0.62 * s, T = X + lean * s;
    ctx.shadowBlur = 0.1 * s;
    ctx.fillStyle = '#f4fcff'; ctx.beginPath(); ctx.moveTo(X - w, b); ctx.lineTo(X - w + lean * 0.6 * s, m); ctx.lineTo(T, tip); ctx.lineTo(X, b); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#62bdf2'; ctx.beginPath(); ctx.moveTo(X + w, b); ctx.lineTo(X + w + lean * 0.6 * s, m); ctx.lineTo(T, tip); ctx.lineTo(X, b); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/** Kis korona (a vezető fején és a pontja mellett). */
export function crown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.fillStyle = ctx.shadowColor = color; ctx.shadowBlur = s * 0.8;
  ctx.beginPath();
  ctx.moveTo(x - s, y + s * 0.6); ctx.lineTo(x + s, y + s * 0.6); ctx.lineTo(x + s, y - s * 0.5);
  ctx.lineTo(x + s * 0.5, y); ctx.lineTo(x, y - s * 0.8); ctx.lineTo(x - s * 0.5, y); ctx.lineTo(x - s, y - s * 0.5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

const easeOut = (k: number) => 1 - (1 - k) * (1 - k);

/** A fegyvert tartó kar szöge (0 = le, π/2 = jobbra). Kard: suhintás fentről lefelé; kalapács: felemelés a feje fölé, majd
 *  lecsapás előre a földre; lőfegyver: lövés után felrándul. */
function armAngle(p: Player, an: Anim): number | null {
  if (!p.weapon || p.tackle > 0 || p.down > 0 || p.dance > 0) return null;
  const f = p.facing, aim = Math.atan2(p.aimX, p.aimY);
  // Dobás: a kar hátulról, a feje fölül lendül a célzás irányába (a bumeráng és a csáklya után üres kézzel)
  const thrown = an.shotT < THROW_T && THROWN.includes(p.weapon) ? f * 1.9 * (1 - easeOut(an.shotT / THROW_T)) : 0;
  if (p.away) return thrown ? aim + thrown : null;
  // Célzás nélkül a fegyver súlya kicsit leng: futva ütemre, esve felfelé
  const a = aim + thrown + (p.aiming || p.swing > 0 ? 0 : f * an.sway);
  switch (p.weapon) {
    case 'sword': return p.swing > 0 ? a + f * cutAngle(an.cut, 1 - p.swing / P.SWING) : a + f * SWORD_REST + an.settle;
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
    case 'pistol': case 'laser': return a + f * p.kick * 0.35;
    case 'shotgun': return a + f * p.kick * 0.6;
    default: return a;
  }
}

const SWORD_REST = 0.5, THROW_T = 0.2;
const THROWN: WeaponKind[] = ['grenade', 'snowball', 'boomerang', 'hook', 'grapple', 'meteor', 'storm', 'hole'];

/** Kardvágások, sorban váltakoznak: fentről le, lentről fel, szúrás; 3: visszapattan. A célzástól mért szög a mozdulat k (0..1) részénél. */
function cutAngle(cut: number, k: number) {
  const e = easeOut(k);
  return cut === 0 ? 1.4 - 2.6 * e : cut === 1 ? -1.3 + 2.7 * e : cut === 3 ? 0.1 + 1.6 * e : 0.9 * Math.max(0, 1 - k / 0.3);
}

/** Trükk várakozás közben: a pisztolyt, kardot, bumerángot megpörgeti, a kalapácsot pörögve, a gránátot és hógolyót feldobja
 *  és elkapja. Felvételkor is fordul egyet a kézben. */
function trickOf(p: Player, a: Anim, idle: Pose['idle']): { spin: number; lift: number } {
  if (p.pop > 0 && p.swing <= 0 && p.windup <= 0 && a.shotT > P.POP) return { spin: -p.facing * Math.PI * 2 * (p.pop / P.POP) ** 2, lift: 0 };
  if (!idle) return { spin: 0, lift: 0 };
  const u = Math.min(1, Math.max(0, (idle.t - 0.4) / 1.4)), half = (u * 2) % 1;
  const turn = (n: number) => p.facing * Math.PI * 2 * n * easeInOut(u);
  switch (p.weapon) {
    case 'pistol': case 'boomerang': return { spin: turn(3), lift: 0 };
    case 'sword': case 'laser': case 'hook': case 'grapple': return { spin: turn(2), lift: 0 };
    case 'hammer': case 'shotgun': return { spin: turn(1), lift: 2.4 * u * (1 - u) };
    case 'glove': return { spin: 0, lift: 0 };
    default: return { spin: turn(1), lift: 1.6 * half * (1 - half) };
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
  /** Vízszintes gyorsulás (-1..1) és a sebesség az előző lépésben; a földet érés lendülete, ami még a térdét hajlítja. */
  acc: number; vx: number; land: number; faceV: number;
  alive: boolean; grounded: boolean; vy: number; jolts: number;
  /** Utóképek gyors repüléskor. */
  ghosts: { x: number; y: number; pose: Pose }[];
  /** Pörgés: a mostani szög; szaltó vagy forgó kardcsapás (kind), mennyit fordul (to), mióta (ft) és meddig (dur). */
  /** Folyékony átmenet a mozdulatok közt; pose: a legutóbb kirajzolt póz. */
  flow: Flow; pose: Pose | null; moves: number;
  /** Ugrás-változat (szaltó helyett): 0 csillag, 1 lépő, 2 nyílegyenes, 3 perdülés, 4 felhúzott térd; mióta és meddig (mp). */
  leap: number; leapT: number; leapDur: number;
  spin: number; kind: '' | 'flip' | 'slash'; to: number; ft: number; dur: number;
  /** Hátralökve: még ennyi ideig bukfencezik (pörög a repülés irányába), illetve kapálózik. */
  tumble: number; rate: number; flailT: number; flail: number; tuck: number;
  jumps: number; swing: number;
  /** Lökés- és becsúszás-változat (mindig másik jön, mint előző), a becsúszás mértéke, és az előző értékek az indulás észleléséhez. */
  punch: number; slideKind: number; tk: number; pushPrev: number; tacklePrev: number;
  /** Fegyver: melyik kardvágás jön, mióta tart (a nyoma is), honnan áll vissza a kar; mióta lőtt vagy dobott; lengés. */
  cut: number; cutT: number; settle: number; shotT: number; shots: number; sway: number;
  /** Mióta nem csinál semmit, és melyik tétlenkedés jön. */
  idleT: number; idleKind: number;
  /** 0..1: nyugodtan áll. */
  stand: number;
}
const anims = new WeakMap<Player, Anim>();
export const SPAWN_ANIM = 0.5;

function animOf(p: Player): Anim {
  let a = anims.get(p);
  if (!a) {
    a = {
      t: -1, face: p.facing, air: 0, fall: 0, slide: 0, push: 0, crouch: 0, hurt: 0, tilt: 0, spawn: 0, acc: 0, vx: p.vx, land: 0, faceV: 0, alive: p.alive, grounded: p.grounded, vy: 0, jolts: p.jolts, ghosts: [],
      flow: new Flow(), pose: null, moves: 0, leap: 0, leapT: 9, leapDur: 1,
      spin: 0, kind: '', to: 0, ft: 0, dur: 1, tumble: 0, rate: 0, flailT: 0, flail: 0, tuck: 0, jumps: p.jumps, swing: p.swing,
      punch: 0, slideKind: 0, tk: 0, pushPrev: 0, tacklePrev: 0, idleT: 0, idleKind: 0, stand: 0,
      cut: 0, cutT: 9, settle: 0, shotT: 9, shots: p.shots, sway: 0,
    };
    anims.set(p, a);
  }
  return a;
}

/** Egy rajzolási lépés: az állapotok a játékos felé közelítenek, az események (landolás, találat, újraéledés) elindítanak egy-egy mozdulatot. */
function animate(p: Player, time: number): Anim {
  const a = animOf(p);
  const dt = a.t < 0 ? 0 : Math.min(0.05, Math.max(0, time - a.t));
  a.t = time;
  const born = p.alive && !a.alive;
  if (p.alive && !a.alive) { a.spawn = 1; a.leapT = 9; a.pose = null; a.face = p.facing; a.ghosts = []; a.crouch = a.land = a.acc = a.faceV = a.hurt = a.tilt = 0; a.spin = a.tumble = a.flailT = a.flail = a.tuck = 0; a.kind = ''; }
  a.alive = p.alive;
  if (!p.alive || dt === 0) return a;
  if (p.iced && a.pose && a.spawn <= 0 && !p.cheering && (p.doing !== 'startle' || p.doingT > 0.14)) return a;   // jégbe fagyva a mozdulata is megáll
  const ease = (cur: number, to: number, rate: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
  if (p.grounded && !a.grounded) a.land = Math.max(a.land, Math.min(1, (a.vy - 3) / 14) * 1.25);
  a.acc = ease(a.acc, p.grounded && !p.doing && a.hurt <= 0 && p.tackle <= 0 && p.down <= 0 ? Math.max(-1, Math.min(1, (p.vx - a.vx) / dt / 45)) : 0, 11);
  a.vx = p.vx;
  const jolted = p.jolts !== a.jolts;
  if (jolted) {
    a.jolts = p.jolts; a.hurt = 1;
    // Erős ütéstől bukfencezve repül, gyengébbtől (lökés) csak kapálózik
    const v = Math.hypot(p.vx, p.vy);
    a.flailT = v > 7 ? 0.9 : 0.35;
    // A pörgés iránya és sebessége a lökésből jön, és akkor is megmarad, ha falnak csapódik
    // Lábon eltalálva a feje bukik előre (a lába szalad ki), fejen hátra; törzsön csak nagy ütéstől pördül meg
    const h = p.hitH, low = h !== null && h < LEG, mid = h !== null && !low && h < HEAD;
    a.leapT = 9;
    // (a levegőben gyengébbtől is, mert nem tud kitámasztani)
    if (v > (mid ? 13 : 10) - (p.hitAir ? 4 : 0) && p.tackle <= 0 && p.down <= 0) { a.tumble = 1.1; a.kind = ''; a.rate = p.hitSpin * Math.min(13, 4 + v * 0.55); }
  }
  // Ugrás: ugródeszkáról szaltó (állva hátra, futva előre, néha dupla), falról gyors előreszaltó
  if (p.jumps !== a.jumps) {
    a.jumps = p.jumps;
    const dir = Math.sign(p.vx) || p.facing;
    const flip = Math.random() < [0, 0, 0.25, 0.4, 0.25][p.jumpKind];
    a.leapT = 9;
    if (p.jumpKind === 3 && flip) {
      const n = Math.random() < 0.3 ? 2 : 1;
      startSpin(a, 'flip', (Math.abs(p.vx) < 2.5 ? -p.facing : dir) * n * Math.PI * 2, n === 2 ? 0.95 : 0.72);
    } else if (p.jumpKind === 2 && flip) startSpin(a, 'flip', dir * Math.PI * 2, 0.42);
    // Dupla ugrás: gyors szaltó előre, néha hátra (labdával a kezében egyenesen száll)
    else if (p.jumpKind === 4 && flip && !p.carry) startSpin(a, 'flip', (Math.random() < 0.3 ? -dir : dir) * Math.PI * 2, 0.36);
    else if (p.jumpKind > 1 && !p.carry) {
      // Többnyire szaltó nélkül: csillag, lépő, nyílegyenes, perdülés vagy felhúzott térd (mindig más, mint legutóbb)
      a.leap = other(a.leap, 5); a.leapT = 0; a.leapDur = p.jumpKind === 3 ? 0.75 : 0.45;
    }
  }
  // Kardcsapás: a levegőben körbeforduló pörgő vágás, a földön kitörés előre (a kesztyűs ütésnél is)
  a.cutT += dt; a.shotT += dt;
  a.settle = ease(a.settle, 0, 12);
  if (p.weapon === 'sword' && a.swing > 0 && p.swing <= 0) a.settle = p.facing * (cutAngle(a.cut, 1) - SWORD_REST);
  if (p.shots !== a.shots) { a.shots = p.shots; a.shotT = 0; }
  a.sway = ease(a.sway, Math.max(-0.12, Math.min(0.18, p.vy * 0.015)) * a.air + 0.06 * Math.sin(p.phase * 2) * Math.min(1, Math.abs(p.vx) / 6) * (1 - a.air), 18);
  if ((p.weapon === 'sword' || p.weapon === 'glove') && p.swing > a.swing + 1e-6) {
    // Egymás utáni csapásnál a következő vágás jön, szünet után elölről; a levegőben mindig az első
    a.cut = p.weapon !== 'sword' || !p.grounded || a.cutT > 1.1 ? 0 : (a.cut + 1) % 3;
    a.cutT = P.SWING - p.swing;   // ha talált, már a célnál jár
    if (p.weapon === 'sword' && !p.grounded && a.tumble <= 0 && !jolted) { startSpin(a, 'slash', p.facing * Math.PI * 2, 0.32); a.ft = a.cutT; }
    else if (p.grounded) { a.push = 1; a.punch = p.weapon === 'glove' ? 1 + Math.round(Math.random()) : 0; }
  }
  // Suhintás közben meglökték (összecsendült egy másik karddal): a penge visszapattan
  if (jolted && p.weapon === 'sword' && p.swing > 0) { a.cut = 3; a.kind = ''; }
  a.swing = p.swing;
  // Új lökés vagy becsúszás: mindig más mozdulat jön, mint legutóbb
  if (p.pushAnim > a.pushPrev + 1e-6) a.punch = other(a.punch, 4);
  if (p.tackle > a.tacklePrev + 1e-6) a.slideKind = p.grounded ? other(a.slideKind, 3) : 0;   // a levegőben lábbal előre (repülő rúgás)
  a.pushPrev = p.pushAnim; a.tacklePrev = p.tackle;
  a.tk = ease(a.tk, p.tackle > 0 ? 1 : 0, 22);
  a.grounded = p.grounded; a.vy = p.vy;
  // Tétlenkedés: IDLE.WAIT után, IDLE.CYCLE-onként más
  const still = p.grounded && Math.abs(p.vx) < 0.2 && p.dance <= 0 && p.tackle <= 0 && p.down <= 0 && p.windup <= 0 && p.swing <= 0
    && p.pushAnim <= 0 && p.kick <= 0 && !p.doing && !p.aiming && a.hurt <= 0 && !p.sitting && p.dig === null && !p.rub && p.frost < 1.3;
  a.stand = ease(a.stand, still ? 1 : 0, still ? 9 : 24);
  if (!still || p.carry) a.idleT = 0;
  else {
    const n = Math.floor((a.idleT - IDLING.WAIT) / IDLING.CYCLE);
    a.idleT += dt;
    if (Math.floor((a.idleT - IDLING.WAIT) / IDLING.CYCLE) > n) a.idleKind = other(a.idleKind, 4);
  }
  // Táncolva szemből látszik (néhány kivétellel)
  const doK = p.doing ? p.doingT / ACTS[p.doing] : 0;
  if (p.doing === 'heel' && doK < 0.8) a.face = -p.facing;   // háttal áll a labdának
  else if (p.doing && TWIRL.includes(p.doing)) a.face = p.facing * Math.cos(Math.PI * 2 * twirlE(p.doing, doK));   // körbefordul a tengelye körül
  else if (a.leap === 3 && a.leapT < a.leapDur) a.face = p.facing * Math.cos(Math.PI * 2 * easeInOut(a.leapT / a.leapDur));
  else {
    // Fordulás: lágyan indul és áll meg
    const to = p.dance > 0 && !SIDE_DANCES.includes(p.danceKind) ? 0 : p.facing, w = 26, off = a.face - to, c = a.faceV + w * off, e = Math.exp(-w * dt);
    a.face = to + (off + c * dt) * e; a.faceV = (a.faceV - w * c * dt) * e;
  }
  a.air = ease(a.air, p.grounded ? 0 : 1, 16);
  a.fall = ease(a.fall, Math.max(-1, Math.min(1, p.vy / 9)), 9);
  a.slide = ease(a.slide, p.gripping ? 1 : p.sliding ? 0.5 : 0, 16);   // kapaszkodva teljesen a falhoz simul
  // Becsúszáskor hátradől (lábbal előre), elgáncsolva a lába kifut alóla és a hátára esik
  // (lábbal előre hátradől, fejesnél előre vetődik, térdcsúszásnál kicsit hátradől)
  a.tilt = ease(a.tilt, p.tackle > 0 ? p.tackleDir * [-1.15, 1.3, -0.8][a.slideKind] : p.down > 0 ? -p.downDir * 1.45 : 0, p.down > 0 ? 14 : 20);
  a.push = Math.max(p.pushAnim / P.PUSH_ANIM, a.push - dt * 4.5);
  if (p.doing) {
    // Rúgás, fejelés, zsákolás: a lökés mozdulata helyett; a test hátradől, fejelésnél előrecsap
    const k = p.doingT / ACTS[p.doing], f = p.facing;
    a.push = 0;
    a.tilt = ease(a.tilt, p.doing === 'kick' ? -f * 0.22 * (1 - k) : p.doing === 'volley' ? -f * 0.8 * (1 - k * k) : p.doing === 'header' ? (k < 0.3 ? -f * 0.3 : f * 0.55 * (1 - k)) 
      : p.doing === 'rabona' ? -f * 0.35 * (1 - k) : p.doing === 'heel' ? -f * 0.4 * (1 - k) : p.doing === 'tornado' ? -f * 0.5 * (1 - k) : p.doing === 'dive' ? f * 1.25 * (1 - k * k)
      : 0, 30);
  }
  if (p.lean !== null) a.tilt = p.lean;
  spinStep(a, p, dt, ease);
  a.leapT += dt;
  if (p.grounded || p.sliding) a.leapT = Math.max(a.leapT, a.leapDur);
  if (a.leap === 4) a.tuck = Math.max(a.tuck, 0.85 * leapK(a));
  a.crouch = p.carry?.low ? ease(a.crouch, 0.5, 12) : p.carry?.dip ? ease(a.crouch, p.carry.dip, 30) : ease(a.crouch, a.land, 30);
  a.land = Math.max(0, a.land - dt * 4.5);   // állva pattogtatva rogyaszt
  a.hurt = Math.max(0, a.hurt - dt * 2.4);
  a.spawn = Math.max(0, a.spawn - dt / SPAWN_ANIM);
  // Mozdulatváltásnál az előző pózból simul át az újba
  if (p.doing && p.doingT <= dt * 1.5) a.moves++;
  const act = p.doing;
  a.pose = null;
  a.pose = a.flow.step(poseOf(p), [act ? act + a.moves + (act === 'dunk3' ? dunkU(act, p.doingT / ACTS[act]) > 0.52 : '') : '', p.dance > 0 ? p.danceKind : '', a.idleT > IDLING.WAIT ? a.idleKind : '', a.kind, a.leapT < a.leapDur ? a.leap : '', a.jolts,
    a.punch, p.tackle > 0 ? a.slideKind : '', p.down > 0, p.gripping, a.tumble > 0, armAngle(p, a) === null, !!p.carry, p.carry?.two, p.carry?.other, p.sitting && p.sitKind, p.dig !== null, p.rub].join(), dt, born, act === 'shoot' || (p.carry && !act) ? FLOW_BALL : FLOW_T);
  if (Math.abs(p.vx) > 7.6) a.ghosts.push({ x: p.x, y: p.y, pose: poseOf(p) });
  else a.ghosts.shift();
  if (a.ghosts.length > 6) a.ghosts.shift();
  return a;
}

/** Zsákolásnál hol tart a repülés (1: a gyűrűnél) a mozdulat k részénél. */
const dunkU = (kind: Act, k: number) => (kind.startsWith('dunk') ? Math.min(1, (k * ACTS[kind]) / DUNK_FLY[+kind[4]]) : 0);
/** Ezeknél a figura egyszer körbefordul a függőleges tengelye körül; a fordulat állása 0..1. */
const TWIRL: Act[] = ['twirl', 'tornado', 'dunk4'];
const twirlE = (kind: Act, k: number) => (kind === 'dunk4' ? easeInOut(Math.min(1, dunkU(kind, k) / 0.85)) : easeOut(Math.min(1, k / 0.8)));

const actPose = (kind: Act, k: number) => ({ kind, k, w: Math.max(0, Math.min(1, k / 0.08, (1 - k) / (kind.startsWith('dunk') ? 0.08 : 0.3))) });

/** Zsákoló lába: elrugaszkodás, a csúcson hátrahúzott sarkak, lecsapáskor előrerúg, aztán a gyűrűn lógva leng (húzásnál felrántja a térdét). */
function dunkFoot(kind: number, i: number, du: number, slam: number, hang: number, hip: V, f: number, pull: number, whip?: number): V {
  const go = kind === 3 ? (i ? [-0.2, 0.41] : du < 0.52 ? [0.4, -0.02] : [0.2, 0.26])   // az első láb a magasban, alatta megy át a labda
    : kind === 5 ? (i ? [0.1, 0.2] : [0.17, 0.15])   // gombóc
    : kind === 4 ? (i ? [-0.24, 0.24] : [0.12, 0.36]) : kind === 1 ? (i ? [0.02, 0.3] : [0.2, 0.18]) : i ? [-0.22, 0.4] : [0.24, 0.17];
  const arch = kind === 1 ? (i ? [-0.22, 0.2] : [-0.12, 0.27]) : i ? [-0.3, 0.25] : [-0.1, 0.4], c = easeInOut(Math.max(0, Math.min(1, (du / SLAM_AT - 0.45) / 0.55)));
  const free = 0.26 * Math.cos(SWING_W * hang) * Math.exp(-1.4 * hang), lag = whip === undefined ? free : mix(free, whip, Math.min(1, hang / 0.12)), end = i ? [lag * 0.6 - 0.04, 0.42] : [lag + 0.04, kind === 1 ? 0.4 - 0.2 * Math.sin(Math.PI * Math.min(1, hang / 0.5)) : 0.36];
  return add(hip, f * mix(mix(mix(go[0], arch[0], c), end[0], slam), i ? 0.02 : 0.1, pull), mix(mix(mix(go[1], arch[1], c), end[1], slam), i ? 0.26 : 0.2, pull));
}

/** Tétlenkedés: ennyi idő után kezdi, ennyi időnként jön új, és abból ennyi ideig tart. */
const IDLING = { WAIT: 5, CYCLE: 6, ON: 2.6 };
function idleOf(a: Anim): Pose['idle'] {
  const t = (a.idleT - IDLING.WAIT) % IDLING.CYCLE;
  if (a.idleT < IDLING.WAIT || t > IDLING.ON) return undefined;
  return { kind: a.idleKind, k: Math.min(1, t / 0.3, (IDLING.ON - t) / 0.3), t };
}

/** Az ugrás-változat mértéke: gyorsan felveszi, a végén elengedi. */
const leapK = (a: Anim) => (a.leapT < a.leapDur ? Math.sin(Math.PI * Math.min(1, a.leapT / a.leapDur)) ** 0.7 : 0);
/** Eddig láb, ettől fej a találat (a testmagasság arányában). */
const LEG = 0.36, HEAD = 0.78;

/** Véletlen változat 0..n-1 közül, de nem ugyanaz, mint az előző. */
const other = (prev: number, n: number) => (prev + 1 + Math.floor(Math.random() * (n - 1))) % n;

function startSpin(a: Anim, kind: 'flip' | 'slash', to: number, dur: number) {
  a.kind = kind; a.to = to; a.ft = 0; a.dur = dur; a.tumble = 0; a.spin = 0;
}

/** A szaltós zsákolás fordulata a repülés u részénél. */
export const saltoE = (u: number) => easeInOut(Math.min(1, u / 0.8));
export const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

/** A pörgés egy lépése: szaltó vagy vágás a megadott ív szerint; bukfenc a repülés irányába; a végén (vagy ha
 *  közben földet ér) a legközelebbi egész fordulatra áll vissza. */
function spinStep(a: Anim, p: Player, dt: number, ease: (cur: number, to: number, rate: number) => number) {
  a.flailT = Math.max(0, a.flailT - dt);
  a.tuck = 0;
  if (p.doing === 'bicycle') {
    // Ollózás: hanyatt vetődik, aztán végigfordul talpra
    const k = Math.min(1, p.doingT / ACTS.bicycle), e = k < 0.12 ? (k / 0.12) * 0.33 : 0.33 + 0.67 * easeInOut((k - 0.12) / 0.88);
    a.kind = ''; a.tumble = 0; a.spin = -p.facing * Math.PI * 2 * e;
  } else if (p.doing === 'scorpion' || p.doing === 'salto' || p.doing === 'dunk5') {
    // Előre végigfordul: skorpiónál rögtön félig (a sarkak a labdánál), a szaltós zsákolásnál a gyűrű előtt ér körbe
    const k = Math.min(1, p.doingT / ACTS[p.doing]);
    const e = p.doing === 'scorpion' ? (k < 0.14 ? (k / 0.14) * 0.3 : 0.3 + 0.7 * easeInOut((k - 0.14) / 0.86)) : p.doing === 'salto' ? easeInOut(k) : saltoE(dunkU('dunk5', k));
    a.kind = ''; a.tumble = 0; a.spin = e < 1 ? p.facing * Math.PI * 2 * e : 0;
  } else if (p.dance > 0 && p.danceKind === 6) {
    // Fejenpörgés: fejre áll (a tánc végén a legközelebbi egész fordulattal talpra pattan)
    a.kind = ''; a.tumble = 0;
    a.spin = ease(a.spin, Math.PI, 12);
  } else if (a.kind) {
    a.ft += dt;
    const k = Math.min(1, a.ft / a.dur);
    a.spin = a.to * easeInOut(k);
    if (a.kind === 'flip') a.tuck = Math.sin(Math.PI * k);
    if (k >= 1) { a.spin = 0; a.kind = ''; }
    else if (p.grounded && a.ft > 0.06) a.kind = '';   // korábban ért földet: visszaáll
  } else if (a.tumble > 0 && p.alive && (!p.grounded || a.tumble > 1)) {   // az első pillanatban még a földön lehet
    a.tumble -= dt;
    a.spin += dt * a.rate * Math.min(1, a.tumble + 0.3);
  } else {
    a.tumble = 0;
    const to = Math.round(a.spin / (Math.PI * 2)) * Math.PI * 2;
    a.spin = Math.abs(a.spin - to) < 0.03 ? 0 : ease(a.spin, to, 16);
    // Sima ugrás csúcsán kicsit felhúzza a térdét
    if (!p.grounded && !p.sliding) a.tuck = 0.35 * a.air * Math.max(0, 1 - Math.abs(a.fall) * 1.6);
  }
  if (a.spin && !a.kind && a.tumble <= 0 && Math.abs(a.spin) > Math.PI * 2) a.spin %= Math.PI * 2;
  a.flail = ease(a.flail, a.flailT > 0 && !p.grounded ? 1 : 0, 14);
}

export function poseOf(p: Player): Pose {
  const a = animOf(p);
  if (a.pose) return a.pose;
  return {
    phase: p.phase,
    speed: p.tackle > 0 || p.down > 0 ? 0 : Math.min(1, Math.abs(p.vx) / 6.5),   // csúszva/fekve nem fut a lába
    facing: a.face, air: a.air, fall: a.fall, slide: a.slide, push: a.push, crouch: a.crouch, hurt: a.hurt,
    t: Math.max(0, a.t),
    aimA: armAngle(p, a),
    tilt: a.tilt,
    headR: 0.11 + p.mods.head / 2,
    dance: p.dance > 0 ? { kind: p.danceKind, t: p.danceT, side: p.duo || p.danceKind === POINT ? p.facing : 1 } : undefined,
    stand: a.stand, idle: idleOf(a), crown: p.crown && p.dig === null, icy: p.icy, noHat: !p.hat, face: p.face, raise: p.danceKind === 6 && !p.doing && !a.kind && a.tumble <= 0,
    spin: a.spin, tuck: a.tuck, flail: a.flail,
    hit: a.hurt > 0 && p.hitH !== null ? { zone: p.hitH < LEG ? 0 : p.hitH < HEAD ? 1 : 2, dir: p.hitDir, k: Math.min(1, a.hurt * 1.3) } : undefined,
    leap: a.leap < 3 && a.leapT < a.leapDur ? { kind: a.leap, k: leapK(a) } : undefined,
    punch: a.punch, tackle: a.tk > 0.01 ? { kind: a.slideKind, k: a.tk } : undefined,
    act: p.doing ? actPose(p.doing, p.doingT / ACTS[p.doing]) : undefined,
    carry: p.carry && p.dance <= 0 && p.down <= 0 ? { x: p.carry.x / p.mods.scale, y: p.carry.y / p.mods.scale, two: p.carry.two, other: p.carry.other, rim: p.carry.rim } : undefined,
    grip: p.grip ?? undefined, acc: a.acc, sit: p.sitting && p.dance <= 0, sitKind: p.sitKind, dig: p.dig ?? undefined, rub: p.rub,
  };
}

/** Fegyver rajzolása: (hx, hy) a fogás helye pixelben, (dx, dy) egységnyi irány, f: melyik oldalra néz (a markolat lefelé lóg).
 *  act: a mozgó rész állása (pisztoly szánja és a sörétes pumpája hátul: 1; lézer: mennyire töltött). */
export function drawWeapon(ctx: CanvasRenderingContext2D, kind: WeaponKind, hx: number, hy: number, dx: number, dy: number, f: number, s: number, act = kind === 'laser' ? 1 : 0) {
  const nx = -dy * f, ny = dx * f;   // merőleges, „lefelé”
  // Helyi koordináták: a = előre (a cső iránya), n = merőlegesen lefelé; egység = karaktermagasság
  const X = (a: number, n: number) => hx + (dx * a + nx * n) * s, Y = (a: number, n: number) => hy + (dy * a + ny * n) * s;
  const line = (a: number, an: number, b: number, bn: number, w: number, color: string) => {
    ctx.strokeStyle = color; ctx.shadowColor = color; ctx.lineWidth = Math.max(1.5, w * s);
    ctx.beginPath(); ctx.moveTo(X(a, an), Y(a, an)); ctx.lineTo(X(b, bn), Y(b, bn)); ctx.stroke();
  };
  const poly = (color: string, ...pts: [number, number][]) => {
    ctx.fillStyle = ctx.shadowColor = color;
    ctx.beginPath();
    for (const [a, n] of pts) ctx.lineTo(X(a, n), Y(a, n));
    ctx.closePath(); ctx.fill();
  };
  const rect = (a0: number, a1: number, n0: number, n1: number, color: string) => poly(color, [a0, n0], [a1, n0], [a1, n1], [a0, n1]);
  const dot = (a: number, n: number, r: number, color: string) => {
    ctx.fillStyle = ctx.shadowColor = color;
    ctx.beginPath(); ctx.arc(X(a, n), Y(a, n), Math.max(1, r * s), 0, Math.PI * 2); ctx.fill();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.shadowBlur = 0.12 * s;
  switch (kind) {
    case 'pistol':
      poly('#6a707c', [-0.03, 0.02], [0.06, 0.02], [0.03, 0.16], [-0.06, 0.15]);   // markolat
      line(0.05, 0.04, 0.1, 0.07, 0.025, '#8a909c');                               // elsütő
      line(0.02, -0.005, 0.27, -0.005, 0.03, '#8a909c');                            // cső (a hátracsapódó szán alól látszik ki)
      rect(-0.05 - 0.1 * act, 0.27 - 0.1 * act, -0.045, 0.03, '#d4d8e2');           // szán
      line(-0.02 - 0.1 * act, -0.01, 0.2 - 0.1 * act, -0.01, 0.02, '#9aa0ac');      // recék
      rect(0.25 - 0.1 * act, 0.29 - 0.1 * act, -0.035, 0.02, '#ffffff');            // csőtorkolat
      break;
    case 'shotgun':
      poly('#8a5a30', [-0.3, 0.03], [-0.05, -0.03], [-0.03, 0.05], [-0.28, 0.12]);   // tus
      rect(-0.06, 0.1, -0.045, 0.05, '#5c626e');                                     // tok
      line(0.1, -0.025, 0.55, -0.025, 0.035, '#c4c8d2');                             // két cső
      line(0.1, 0.012, 0.53, 0.012, 0.035, '#a8acb8');
      rect(0.2 - 0.12 * act, 0.36 - 0.12 * act, 0.02, 0.075, '#a86e3c');             // pumpa
      line(0.24 - 0.12 * act, 0.047, 0.32 - 0.12 * act, 0.047, 0.015, '#6a4424');
      break;
    case 'sword':
      line(-0.1, 0, 0.04, 0, 0.05, '#7a4a28');                                       // markolat
      dot(-0.12, 0, 0.035, '#e8c860');                                               // gomb
      line(0.05, -0.12, 0.05, 0.12, 0.045, '#e8c860');                               // keresztvas
      poly('#dfeeff', [0.06, -0.035], [0.72, -0.03], [0.87, 0], [0.72, 0.03], [0.06, 0.035]);   // penge
      line(0.1, 0, 0.66, 0, 0.018, '#9fc0e8');                                       // vércsatorna
      break;
    case 'hammer':
      line(-0.08, 0, 0.6, 0, 0.055, '#b07a48');                                      // nyél
      for (const a of [-0.05, 0.01, 0.07]) line(a, -0.035, a + 0.03, 0.035, 0.018, '#5a3a20');   // markolat-tekercs
      rect(0.5, 0.7, -0.14, 0.2, '#a4a9b9');                                         // fej
      rect(0.5, 0.7, 0.15, 0.21, '#e4e8f4');                                         // ütőfelület
      line(0.5, -0.14, 0.5, 0.2, 0.02, '#7a7f8f'); line(0.7, -0.14, 0.7, 0.2, 0.02, '#7a7f8f');
      break;
    case 'boomerang': {
      ctx.strokeStyle = ctx.shadowColor = '#ff9a30'; ctx.lineWidth = Math.max(2, 0.08 * s);
      ctx.beginPath(); ctx.moveTo(X(0.24, -0.17), Y(0.24, -0.17)); ctx.quadraticCurveTo(X(0.02, -0.08), Y(0.02, -0.08), X(0, 0), Y(0, 0));
      ctx.quadraticCurveTo(X(0.02, 0.08), Y(0.02, 0.08), X(0.24, 0.15), Y(0.24, 0.15)); ctx.stroke();
      ctx.strokeStyle = '#ffe2b0'; ctx.lineWidth = Math.max(1, 0.02 * s);
      ctx.beginPath(); ctx.moveTo(X(0.18, -0.13), Y(0.18, -0.13)); ctx.lineTo(X(0.1, -0.07), Y(0.1, -0.07));
      ctx.moveTo(X(0.18, 0.11), Y(0.18, 0.11)); ctx.lineTo(X(0.1, 0.06), Y(0.1, 0.06)); ctx.stroke();
      break;
    }
    case 'banana':
      // Középen vastag, a két vége felé elkeskenyedő félhold, barna szárral
      ctx.fillStyle = ctx.shadowColor = '#ffe14a';
      ctx.beginPath(); ctx.moveTo(X(-0.02, -0.01), Y(-0.02, -0.01));
      ctx.quadraticCurveTo(X(0.13, 0.08), Y(0.13, 0.08), X(0.27, -0.07), Y(0.27, -0.07));
      ctx.lineTo(X(0.3, -0.05), Y(0.3, -0.05));
      ctx.quadraticCurveTo(X(0.15, 0.24), Y(0.15, 0.24), X(-0.04, 0.03), Y(-0.04, 0.03)); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#d9a920'; ctx.shadowBlur = 0; ctx.lineWidth = Math.max(1, 0.014 * s);
      ctx.beginPath(); ctx.moveTo(X(0.01, 0.035), Y(0.01, 0.035)); ctx.quadraticCurveTo(X(0.15, 0.155), Y(0.15, 0.155), X(0.265, -0.03), Y(0.265, -0.03)); ctx.stroke();
      line(0.285, -0.06, 0.31, -0.1, 0.035, '#7a5a24'); dot(-0.03, 0.01, 0.018, '#7a5a24');
      break;
    case 'laser': {
      poly('#6a707c', [-0.02, 0.03], [0.06, 0.03], [0.03, 0.15], [-0.05, 0.14]);   // markolat
      poly('#4a2f78', [-0.08, -0.05], [0.26, -0.045], [0.3, 0], [0.26, 0.045], [-0.08, 0.045]);   // test
      const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 90);
      [0.02, 0.1, 0.18].forEach((a, i) => dot(a, 0, 0.022, act * 3.2 > i + 1 ? '#ff60ff' : '#6a4a80'));   // tekercsek: lövés után sorban gyulladnak ki
      ctx.globalAlpha *= pulse; dot(0.33, 0, 0.015 + 0.025 * act, '#ffb0ff'); ctx.globalAlpha /= pulse;   // sugárzó csúcs
      break;
    }
    case 'hook':
    case 'grapple': {
      // Csáklya: ezüst, kampós; mászóhorog: arany, három ágú, kötéltekerccsel
      const c = kind === 'grapple' ? '#ffcf5a' : '#d8dce8';
      if (kind === 'grapple') { ctx.strokeStyle = ctx.shadowColor = '#c89a5a'; ctx.lineWidth = Math.max(1, 0.02 * s); ctx.beginPath(); ctx.arc(X(-0.02, 0.06), Y(-0.02, 0.06), 0.06 * s, 0, Math.PI * 2); ctx.stroke(); }
      line(-0.05, 0, 0.3, 0, 0.045, c);
      ctx.strokeStyle = ctx.shadowColor = c; ctx.lineWidth = Math.max(1.5, 0.04 * s);
      ctx.beginPath(); ctx.moveTo(X(0.3, 0), Y(0.3, 0)); ctx.quadraticCurveTo(X(0.3, -0.13), Y(0.3, -0.13), X(0.19, -0.11), Y(0.19, -0.11)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(X(0.3, 0), Y(0.3, 0)); ctx.quadraticCurveTo(X(0.3, 0.13), Y(0.3, 0.13), X(0.19, 0.11), Y(0.19, 0.11)); ctx.stroke();
      if (kind === 'grapple') line(0.3, 0, 0.4, 0, 0.04, c);
      break;
    }
    case 'glove':
      rect(-0.07, -0.01, -0.07, 0.07, '#f4f4f4');                                    // mandzsetta
      ctx.fillStyle = ctx.shadowColor = '#ff3838';
      ctx.beginPath(); ctx.ellipse(X(0.09, 0), Y(0.09, 0), 0.12 * s, 0.1 * s, Math.atan2(dy, dx), 0, Math.PI * 2); ctx.fill();
      dot(0.04, -0.085, 0.045, '#e02828');                                           // hüvelykujj
      ctx.globalAlpha *= 0.6; dot(0.12, -0.04, 0.03, '#ffb0b0'); ctx.globalAlpha /= 0.6;   // csillanás
      break;
    case 'grenade':
      dot(0, 0, 0.085, '#7fb04a');
      line(-0.06, 0, 0.06, 0, 0.012, '#4a7028'); line(0, -0.06, 0, 0.06, 0.012, '#4a7028');   // bordázat
      rect(-0.03, 0.03, -0.11, -0.075, '#9aa0ac');                                   // gyújtó
      ctx.strokeStyle = ctx.shadowColor = '#d0d4dc'; ctx.lineWidth = Math.max(1, 0.015 * s);
      ctx.beginPath(); ctx.arc(X(0.06, -0.11), Y(0.06, -0.11), 0.03 * s, 0, Math.PI * 2); ctx.stroke();   // biztosítószeg
      break;
    case 'snowball':
      dot(0, 0, 0.085, '#ffffff');
      ctx.globalAlpha *= 0.5; dot(0.02, 0.03, 0.05, '#bfe0ff'); ctx.globalAlpha /= 0.5;
      break;
    case 'meteor': case 'storm': case 'hole':
      ctx.fillStyle = ctx.shadowColor = LEGENDS[kind].color; ctx.shadowBlur = 0.3 * s;
      if (kind === 'meteor') {
        // Izzó kő, hátrafelé csapó láng
        poly(LEGENDS.meteor.color, [0.02, -0.13], [-0.13, -0.12], [-0.1, -0.06], [-0.26, -0.03], [-0.13, 0.02], [-0.2, 0.1], [0.02, 0.13]);
        ctx.shadowBlur = 0;
        dot(0.03, 0, 0.125, '#ffd27a'); dot(0.035, 0, 0.105, '#8a4a34'); dot(0.07, -0.04, 0.03, '#5a2c20'); dot(0.0, 0.045, 0.022, '#5a2c20'); dot(0.0, -0.05, 0.016, '#5a2c20');
      } else if (kind === 'storm') {
        // Villám a gömbben (mindig függőlegesen áll)
        ctx.globalAlpha *= 0.55; dot(0, 0, 0.14, LEGENDS.storm.color); ctx.globalAlpha /= 0.55;
        ctx.shadowBlur = 0; ctx.fillStyle = '#ffffff'; ctx.beginPath();
        for (const [x, y] of [[0.03, -0.13], [-0.07, 0.02], [-0.005, 0.02], [-0.03, 0.13], [0.075, -0.03], [0.01, -0.03]]) ctx.lineTo(hx + x * s, hy + y * s);
        ctx.closePath(); ctx.fill();
      } else {
        // Fekete mag, körülötte örvénylő karok
        dot(0, 0, 0.13, LEGENDS.hole.color); ctx.shadowBlur = 0; dot(0, 0, 0.085, '#0a0412');
        ctx.strokeStyle = '#f0dcff'; ctx.lineWidth = Math.max(1, 0.018 * s);
        const t = performance.now() / 260;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(hx, hy, 0.107 * s, t + i * 2.1, t + i * 2.1 + 1.1); ctx.stroke(); }
      }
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
  // Találatkor az a testrész villan fehéren, amelyiket érte (robbanásnál az egész test)
  const color = p.hitFlash > 0 && p.hitH === null ? '#ffffff' : p.color;
  const pose = p.iced && a.pose && !p.cheering ? { ...a.pose, spin: 0, tilt: 0 } : poseOf(p);
  const X = p.x * ppu, Y = p.y * ppu;

  // Utóképek: elrepüléskor halványuló másolatok
  a.ghosts.forEach((g, i) => drawFigure(ctx, g.x * ppu, g.y * ppu, sc, p.color, g.pose, 0.08 + 0.3 * (i / a.ghosts.length), false));

  ctx.save();
  if (a.spawn > 0) {
    // Újraéledés: fénysugár, és a figura fentről lefelé „kirajzolódik”
    const k = 1 - a.spawn, tall = 1.25 + 1.4 * faceUp(p.face), top = Y - tall * ppu, edge = top + (tall + 0.05) * ppu * Math.min(1, k * 1.25);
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
  drawFigure(ctx, X, Y, sc, color, pose, alpha, true, p.robot, p.hitFlash > 0 && p.hitH !== null ? (p.hitH < LEG ? 0 : p.hitH < HEAD ? 1 : 2) : undefined);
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
    for (let i = 0; i < p.ammo; i++) { ctx.beginPath(); ctx.arc(x0 + i * gap, Y - (1.3 + p.mods.head + faceUp(p.face)) * sc, 0.032 * ppu, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  if (!p.weapon || p.away || pose.aimA === null) return;

  // Fegyver a kézben
  const hand = figureParts(pose).hand;
  const hx = X + hand.x * sc, hy = Y + hand.y * sc;
  const wa = p.weapon === 'hammer' ? hammerAngle(p, pose.aimA) : pose.aimA;
  const dx = Math.sin(wa), dy = Math.cos(wa), trick = trickOf(p, a, pose.idle);
  ctx.save();
  // Forgó kardcsapás: a penge hegye kört ír le a test körül (a pörgés előtti, álló képen rajzolva)
  if (a.kind === 'slash' && p.weapon === 'sword') {
    const k = Math.min(1, a.ft / a.dur), tx = hand.x + dx * 0.95, ty = hand.y + dy * 0.95 + SPIN_C;
    const at = Math.atan2(tx, ty) - pose.spin!, back = Math.sign(a.to) * Math.min(2.6, 0.4 + k * 6);
    crescent(ctx, X, Y - SPIN_C * sc, Math.hypot(tx, ty) * sc, at + back, at, '#8cc4ff', 0.6 * (1 - k * 0.6) * alpha, 0.42 * sc);
    crescent(ctx, X, Y - SPIN_C * sc, Math.hypot(tx, ty) * sc, at + back * 0.7, at, '#ffffff', 0.75 * (1 - k * 0.6) * alpha, 0.17 * sc);
  }
  if (pose.spin) spinAbout(ctx, X, Y, sc, pose.spin);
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
  } else {
    // Felvételkor felugrik: kicsit nagyobb, és fehéren felvillan körülötte
    const k = p.pop / P.POP, wt = wa + trick.spin, since = a.shotT / WEAPONS[p.weapon].cooldown;
    // Mozgó részek: a pisztoly szánja, a sörétes pumpája (lövés után hátra, előre), a lézer töltése
    const act = p.weapon === 'pistol' ? p.kick : p.weapon === 'shotgun' ? Math.max(0, 1 - Math.abs(since - 0.55) / 0.18) : Math.min(1, since);
    // A következő gránát, hógolyó, banán a dobás után „nő bele” a kezébe
    const grow = p.weapon === 'grenade' || p.weapon === 'snowball' || p.weapon === 'banana' ? Math.min(1, a.shotT / 0.25) : 1;
    drawWeapon(ctx, p.weapon, hx, hy - trick.lift * sc, Math.sin(wt), Math.cos(wt), p.facing, sc * (1 + 0.6 * k * k) * grow, act);
    if (k > 0) {
      ctx.save(); ctx.globalAlpha *= k; ctx.strokeStyle = ctx.shadowColor = '#ffffff'; ctx.lineWidth = Math.max(1.5, 0.03 * ppu);
      ctx.beginPath(); ctx.arc(hx, hy, (0.15 + 0.35 * (1 - k)) * ppu, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
  }
  const base = ctx.globalAlpha;
  // Kardvágás: a penge útján elkeskenyedő félhold (a csapás után még kicsit látszik), szúrásnál fénycsík a hegy előtt
  if (p.weapon === 'sword' && a.cutT < CUT_TRAIL && a.kind !== 'slash') {
    const k = Math.min(1, a.cutT / P.SWING), aim = Math.atan2(p.aimX, p.aimY), al = base * (1 - a.cutT / CUT_TRAIL);
    const cx = X + (hand.x - dx * 0.36) * sc, cy = Y + (hand.y - dy * 0.36) * sc, r = 1.22 * sc;
    if (a.cut < 2) {
      const from = aim + p.facing * cutAngle(a.cut, Math.max(0, k - 0.45)), to = aim + p.facing * cutAngle(a.cut, k);
      crescent(ctx, cx, cy, r, from, to, '#8cc4ff', al * 0.55, 0.5 * sc);
      crescent(ctx, cx, cy, r, from + (to - from) * 0.3, to, '#ffffff', al * 0.8, 0.2 * sc);
    } else if (a.cut === 2 && k > 0.25) {
      const sx = Math.sin(aim), sy = Math.cos(aim), L = r * (1 + 0.3 * k);
      ctx.fillStyle = ctx.shadowColor = '#cfe8ff'; ctx.globalAlpha = al * 0.9;
      ctx.beginPath(); ctx.moveTo(cx + sx * L, cy + sy * L);
      ctx.lineTo(cx + sx * r * 0.6 + sy * 0.12 * sc, cy + sy * r * 0.6 - sx * 0.12 * sc);
      ctx.lineTo(cx + sx * r * 0.2, cy + sy * r * 0.2);
      ctx.lineTo(cx + sx * r * 0.6 - sy * 0.12 * sc, cy + sy * r * 0.6 + sx * 0.12 * sc);
      ctx.closePath(); ctx.fill();
    }
  }
  // Kalapács: lecsapáskor ív a fej útján
  if (p.weapon === 'hammer' && p.windup > 0 && p.windup < P.WINDUP * 0.3) {
    crescent(ctx, X + (hand.x - dx * 0.36) * sc, Y + (hand.y - dy * 0.36) * sc, 1.08 * sc, p.facing * (Math.PI + 0.45), pose.aimA, '#dfe4f4', base * 0.6, 0.42 * sc);
  }
  // Célzópontok, ha a jobb karral céloz (lőfegyvernél és dobásnál)
  if (p.aiming && !pose.spin && p.weapon !== 'sword' && p.weapon !== 'hammer' && p.weapon !== 'glove' && p.weapon !== 'banana') {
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

const CUT_TRAIL = 0.3;
/** Félhold alakú csapásnyom: a from szögnél hegyes, a to szögnél (a pengénél) a legszélesebb. */
function crescent(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, from: number, to: number, color: string, alpha: number, width: number) {
  const N = 12, at = (i: number, w: number) => { const t = from + (to - from) * (i / N), q = r - w * Math.sin(((i / N) * Math.PI) / 2); ctx.lineTo(cx + Math.sin(t) * q, cy + Math.cos(t) * q); };
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha); ctx.fillStyle = color; ctx.shadowBlur = 0;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) at(i, 0);
  for (let i = N; i >= 0; i--) at(i, width);
  ctx.closePath(); ctx.fill();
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
    if (g.hoop) continue;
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
