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

/** Ugródeszka a padlón, a kályha falától a gödör közepéig (a kályha és a vitrin belső oldalához mérve, így a behangolt pályán is jó
 *  helyre kerül). A korábbi változatban a kettő közt középen volt: azt áthelyezi. */
function withSpring(l: Level): Level | null {
  const a = l.segs[5], b = l.segs[7];
  if (!a || !b || Math.abs(a.a.x - a.b.x) > 0.03 || Math.abs(b.a.x - b.b.x) > 0.03 || b.b.x - a.b.x < 0.08) return null;
  const x = (k: number) => a.b.x + (b.b.x - a.b.x) * k, y = Math.max(a.b.y, b.b.y) - 0.016;
  const here = (s: Level['segs'][number]) => s.kind === 'spring' && Math.min(s.a.x, s.b.x) > x(-0.05) && Math.max(s.a.x, s.b.x) < x(1.05) && Math.abs(s.a.y - y) < 0.05;
  return { ...l, segs: [...l.segs.filter((s) => !here(s)), { a: { x: x(0), y }, b: { x: x(0.5), y }, kind: 'spring' }] };
}

/** A palánkok és a kapuk lehetséges helyei: a vonal (bal vége, magassága), hozzá képest hol (0: a bal, 1: a jobb vége), és a gyűrű
 *  milyen magasan van fölötte. A gyűrűk magasan lógnak: balra a kályha mellett és fölött, jobbra a széles polc két vége fölött.
 *  A kapuk a két széles bútoron állnak, előttük hely a nekifutásra. Oldalanként meccsenként véletlenül választ közülük a játék. A behangolt pályán a legközelebbi vonal kapja. */
const HOOPS = [[0.143, 0.548, -0.42, 3], [0.02, 0.4, 1.56, 1.1], [0.755, 0.45, 0.78, 3], [0.83, 0.27, -0.19, 0.75]];
const GOALS = [[0.02, 0.4, 0.31], [0.143, 0.548, 0.2], [0.755, 0.45, 0.65]];
function withSpots(l: Level): Level {
  const segs = l.segs.map((s) => ({ ...s, hoop: undefined as number | undefined, hoopH: undefined as number | undefined, goal: undefined as number | undefined }));
  const near = (x: number, y: number) => {
    const d = (s: Level['segs'][number]) => Math.hypot(Math.min(s.a.x, s.b.x) - x, s.a.y - y), best = segs.filter((s) => s.kind !== 'spring' && Math.abs(s.a.y - s.b.y) < 0.03).sort((a, b) => d(a) - d(b))[0];
    return best && d(best) < 0.07 ? best : null;
  };
  for (const [x, y, k, h] of HOOPS) { const s = near(x, y); if (s) { s.hoop = k; s.hoopH = h; } }
  for (const [x, y, k] of GOALS) { const s = near(x, y); if (s) s.goal = k; }
  return { ...l, segs };
}

/**
 * Beépített pályák. A koordináták a vetített kép (a böngésző teljes képernyője) arányában (0..1) értendők.
 * Nappali: a meccs közben készült fotó alapján bemérve (kályha két dobozzal, vitrin teteje).
 * A gen: true vonalak nem valódi bútorok (lebegő polcok).
 */
export const PRESETS: Preset[] = [{
  name: 'Nappali – kályha és vitrin',
  version: 8,
  prev: [750215706, 2292896463],
  patch: (had) => { const l = withSpring(had); return l && withSpots(l); },
  level: withSpots(withSpring({ charSize: 0.08, spawns: [{"x": 0.235, "y": 0.548}, {"x": 0.54, "y": 0.656}, {"x": 0.4, "y": 0.94}, {"x": 0.87, "y": 0.45}], segs: [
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
