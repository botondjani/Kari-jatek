import type { Vec } from './geom';
import { PRESETS } from './presets';

/** solid: tömör, oneway: átjárható platform, spring: ugródeszka (felülről érve felpattan, alulról átjárható). */
export type SegKind = 'solid' | 'oneway' | 'spring';

/** Szakasz a vetített kép arányában (0..1) megadott koordinátákkal. */
export interface Seg { a: Vec; b: Vec; kind: SegKind; /** Véletlen generált (nem valódi bútor): a játékban jól látszik. */ gen?: boolean; /** Kosárlabdában itt állhat palánk (0: a bal, 1: a jobb végén), és a gyűrű ilyen magasan van fölötte. */ hoop?: number; hoopH?: number; /** Fociban itt állhat kapu (a közepe). */ goal?: number }

export interface Level {
  segs: Seg[];
  spawns: Vec[];
  /** Karakter magassága a képmagasság arányában. */
  charSize: number;
}

const CURRENT = 'kari.current';
const SAVED = 'kari.levels';

export const emptyLevel = (): Level => ({ segs: [], spawns: [], charSize: 0.08 });

export function parseLevel(json: string): Level {
  const d = JSON.parse(json);
  const num = (v: unknown) => typeof v === 'number' && isFinite(v);
  const vec = (v: any) => v && num(v.x) && num(v.y);
  if (!d || !Array.isArray(d.segs) || !Array.isArray(d.spawns) || !num(d.charSize)) throw new Error('Hibás pályafájl');
  for (const s of d.segs) if (!vec(s.a) || !vec(s.b) || !['solid', 'oneway', 'spring'].includes(s.kind)) throw new Error('Hibás vonal');
  for (const p of d.spawns) if (!vec(p)) throw new Error('Hibás kezdőpont');
  return { segs: d.segs, spawns: d.spawns, charSize: d.charSize };
}

export function loadCurrent(): Level {
  try { const s = localStorage.getItem(CURRENT); if (s) return parseLevel(s); } catch { /* üres pálya */ }
  return emptyLevel();
}

export const saveCurrent = (l: Level) => localStorage.setItem(CURRENT, JSON.stringify(l));

function savedMap(): Record<string, Level> {
  try { return JSON.parse(localStorage.getItem(SAVED) ?? '{}'); } catch { return {}; }
}

export const listSaved = () => Object.keys(savedMap()).sort((a, b) => a.localeCompare(b, 'hu'));

export function saveNamed(name: string, l: Level) {
  const m = savedMap();
  m[name] = l;
  localStorage.setItem(SAVED, JSON.stringify(m));
}

const SEEDED = 'kari.presets';
/** Pálya ujjlenyomata (a beépített pályák frissítéséhez: változtatott-e rajta a felhasználó). */
export function levelSig(l: Level): number {
  const v = (p: Vec) => ({ x: p.x, y: p.y });
  const json = JSON.stringify({ segs: l.segs.map((g) => ({ a: v(g.a), b: v(g.b), kind: g.kind, gen: g.gen })), spawns: l.spawns.map(v), charSize: l.charSize });
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = (h * 33 + json.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * A beépített pályák bekerülnek a mentettek közé. Ha valaki törli, nem jönnek vissza.
 * Új változatnál a mentett példány frissül; ha a felhasználó átszerkesztette, az ő változata „(régi)” néven megmarad.
 */
export function seedPresets() {
  let seen: string[] = [];
  try { seen = JSON.parse(localStorage.getItem(SEEDED) ?? '[]'); } catch { /* üres */ }
  for (const p of PRESETS) {
    const key = `${p.name}@${p.version}`;
    if (seen.includes(key)) continue;
    seen.push(key);
    const known = seen.some((k) => k !== key && (k === p.name || k.startsWith(`${p.name}@`)));
    const had = loadNamed(p.name);
    if (!known) { if (!had) saveNamed(p.name, p.level); continue; }   // első alkalom (azonos nevű saját pályát nem ír felül)
    if (!had) continue;                                                // törölte: nem jön vissza
    const mine = !p.prev.includes(levelSig(had)), patched = mine ? p.patch?.(had) : null;
    if (mine && !patched) saveNamed(`${p.name} (régi)`, had);
    saveNamed(p.name, patched ?? p.level);
  }
  localStorage.setItem(SEEDED, JSON.stringify(seen));
}

export function loadNamed(name: string): Level | null {
  const l = savedMap()[name];
  return l ? parseLevel(JSON.stringify(l)) : null;
}

export function deleteNamed(name: string) {
  const m = savedMap();
  delete m[name];
  localStorage.setItem(SAVED, JSON.stringify(m));
}

const LAST = 'kari.lastLevel';
export const lastLevelName = () => localStorage.getItem(LAST);
export const setLastLevelName = (n: string) => localStorage.setItem(LAST, n);

/** Régebbi változatból: a szerkesztőben hagyott, el nem mentett pálya se vesszen el. */
export function migrateCurrent() {
  const cur = loadCurrent();
  if (!cur.segs.length) return;
  const json = JSON.stringify(cur), m = savedMap();
  if (Object.values(m).some((l) => JSON.stringify(l) === json)) return;
  let name = 'Nappali', i = 2;
  while (m[name]) name = `Nappali ${i++}`;
  saveNamed(name, cur);
  if (!lastLevelName()) setLastLevelName(name);
}
