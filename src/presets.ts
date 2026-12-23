import type { Level } from './level';

export interface Preset {
  name: string;
  /** Új változatnál a mentett példány frissül. */
  version: number;
  /** A korábbi változatok ujjlenyomata (levelSig): ilyen mentett példányt szó nélkül lecserél. */
  prev: number[];
  /** A felhasználó módosított (pl. behangolt) példányának frissítése helyben; null, ha nem lehet. */
  patch?: (had: Level) => Level | null;
  level: Level;
}

/** Ugródeszka a kályha és a vitrin közé, a padlóra (a két bútor belső oldalához mérve, így a behangolt pályán is jó helyre
 *  kerül). Ha már van a pályán ugródeszka, marad, ahogy van. */
function withSpring(l: Level): Level | null {
  if (l.segs.some((s) => s.kind === 'spring')) return l;
  const a = l.segs[5], b = l.segs[7];
  if (!a || !b || Math.abs(a.a.x - a.b.x) > 0.03 || Math.abs(b.a.x - b.b.x) > 0.03 || b.b.x - a.b.x < 0.08) return null;
  const x = (k: number) => a.b.x + (b.b.x - a.b.x) * k, y = Math.max(a.b.y, b.b.y) - 0.016;
  return { ...l, segs: [...l.segs, { a: { x: x(0.32), y }, b: { x: x(0.68), y }, kind: 'spring' }] };
}

/** A kosárpalánkok fix helye: a bal felső polcon és a jobb oldali valódi polcon. A behangolt pályán a legközelebbi vonal kapja. */
function withHoops(l: Level): Level {
  const segs = l.segs.map((s) => ({ ...s, hoop: undefined as number | undefined })), at = { bal: [0.02, 0.4, 0.2], jobb: [0.755, 0.45, 0.14] };
  for (const [x, y, k] of Object.values(at)) {
    const d = (s: Level['segs'][number]) => Math.hypot(Math.min(s.a.x, s.b.x) - x, s.a.y - y), best = segs.filter((s) => s.kind === 'oneway').sort((a, b) => d(a) - d(b))[0];
    if (best && d(best) < 0.07) best.hoop = k;
  }
  return { ...l, segs };
}

/**
 * Beépített pályák. A koordináták a vetített kép (a böngésző teljes képernyője) arányában (0..1) értendők.
 * Nappali: a meccs közben készült fotó alapján bemérve (kályha két dobozzal, vitrin teteje).
 * A gen: true vonalak nem valódi bútorok (lebegő polcok).
 */
export const PRESETS: Preset[] = [{
  name: 'Nappali – kályha és vitrin',
  version: 4,
  prev: [750215706, 2292896463],
  patch: (had) => { const l = withSpring(had); return l && withHoops(l); },
  level: withHoops(withSpring({ charSize: 0.08, spawns: [{"x": 0.235, "y": 0.548}, {"x": 0.54, "y": 0.656}, {"x": 0.4, "y": 0.94}, {"x": 0.87, "y": 0.45}], segs: [
      {"a": {"x": 0.072, "y": 0.94}, "b": {"x": 0.692, "y": 0.94}, "kind": "solid"},
      {"a": {"x": 0.072, "y": 0.94}, "b": {"x": 0.072, "y": 1}, "kind": "solid"},
      {"a": {"x": 0.692, "y": 0.94}, "b": {"x": 0.692, "y": 1}, "kind": "solid"},
      {"a": {"x": 0.143, "y": 0.548}, "b": {"x": 0.327, "y": 0.548}, "kind": "solid"},
      {"a": {"x": 0.143, "y": 0.548}, "b": {"x": 0.143, "y": 0.94}, "kind": "solid"},
      {"a": {"x": 0.327, "y": 0.548}, "b": {"x": 0.327, "y": 0.94}, "kind": "solid"},
      {"a": {"x": 0.468, "y": 0.656}, "b": {"x": 0.615, "y": 0.656}, "kind": "solid"},
      {"a": {"x": 0.468, "y": 0.656}, "b": {"x": 0.468, "y": 0.94}, "kind": "solid"},
      {"a": {"x": 0.615, "y": 0.656}, "b": {"x": 0.615, "y": 0.94}, "kind": "solid"},
      {"a": {"x": 0.755, "y": 0.45}, "b": {"x": 0.995, "y": 0.45}, "kind": "oneway"},
      {"a": {"x": 0, "y": 0.74}, "b": {"x": 0.09, "y": 0.74}, "kind": "oneway", "gen": true},
      {"a": {"x": 0.02, "y": 0.4}, "b": {"x": 0.12, "y": 0.4}, "kind": "oneway", "gen": true},
      {"a": {"x": 0.19, "y": 0.3}, "b": {"x": 0.3, "y": 0.3}, "kind": "oneway", "gen": true},
      {"a": {"x": 0.36, "y": 0.42}, "b": {"x": 0.45, "y": 0.42}, "kind": "oneway", "gen": true},
      {"a": {"x": 0.5, "y": 0.25}, "b": {"x": 0.61, "y": 0.25}, "kind": "oneway", "gen": true},
      {"a": {"x": 0.64, "y": 0.55}, "b": {"x": 0.73, "y": 0.55}, "kind": "oneway", "gen": true},
      {"a": {"x": 0.7, "y": 0.76}, "b": {"x": 0.79, "y": 0.76}, "kind": "oneway", "gen": true},
      {"a": {"x": 0.83, "y": 0.27}, "b": {"x": 0.95, "y": 0.27}, "kind": "oneway", "gen": true},
  ] })!),
}];
