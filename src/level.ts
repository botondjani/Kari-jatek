import type { Vec } from './geom';
import { PRESETS } from './presets';

/** solid: tömör, oneway: átjárható platform, spring: ugródeszka (felülről érve felpattan, alulról átjárható). */
export type SegKind = 'solid' | 'oneway' | 'spring';

/** Szakasz a vetített kép arányában (0..1) megadott koordinátákkal. */
export interface Seg { a: Vec; b: Vec; kind: SegKind; /** Véletlen generált (nem valódi bútor): a játékban jól látszik. */ gen?: boolean }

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
/** A beépített pályák egyszer bekerülnek a mentettek közé (ha valaki törli, nem jönnek vissza). */
export function seedPresets() {
  let seen: string[] = [];
  try { seen = JSON.parse(localStorage.getItem(SEEDED) ?? '[]'); } catch { /* üres */ }
  for (const [name, l] of Object.entries(PRESETS)) {
    if (seen.includes(name)) continue;
    if (!listSaved().includes(name)) saveNamed(name, l);
    seen.push(name);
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
