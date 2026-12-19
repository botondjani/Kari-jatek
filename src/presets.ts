import type { Level } from './level';

/**
 * Beépített pályák. A koordináták a teljes vetített kép arányában (0..1) értendők,
 * a nappaliról készült fotó alapján (kályha két dobozzal, vitrin, bal oldali szekrény, ruhaszárító, kép).
 * A gen: true vonalak nem valódi bútorok (padló a kép alján, lebegő polcok).
 */
export const PRESETS: Record<string, Level> = {
  'Nappali – kályha és vitrin': { charSize: 0.08, spawns: [{"x": 0.3796, "y": 0.4513}, {"x": 0.5414, "y": 0.5077}, {"x": 0.753, "y": 0.8308}, {"x": 0.8152, "y": 0.427}], segs: [
    {"a": {"x": 0.2993, "y": 0.6604}, "b": {"x": 0.6142, "y": 0.6604}, "kind": "solid"},
    {"a": {"x": 0.2993, "y": 0.6604}, "b": {"x": 0.2993, "y": 0.9558}, "kind": "solid"},
    {"a": {"x": 0.6142, "y": 0.6604}, "b": {"x": 0.6142, "y": 0.9558}, "kind": "solid"},
    {"a": {"x": 0.3342, "y": 0.4513}, "b": {"x": 0.4337, "y": 0.4513}, "kind": "solid"},
    {"a": {"x": 0.3342, "y": 0.4513}, "b": {"x": 0.3342, "y": 0.6604}, "kind": "solid"},
    {"a": {"x": 0.4337, "y": 0.4513}, "b": {"x": 0.4337, "y": 0.6604}, "kind": "solid"},
    {"a": {"x": 0.504, "y": 0.5077}, "b": {"x": 0.5787, "y": 0.5077}, "kind": "solid"},
    {"a": {"x": 0.504, "y": 0.5077}, "b": {"x": 0.504, "y": 0.6604}, "kind": "solid"},
    {"a": {"x": 0.5787, "y": 0.5077}, "b": {"x": 0.5787, "y": 0.6604}, "kind": "solid"},
    {"a": {"x": 0.6714, "y": 0.427}, "b": {"x": 0.9596, "y": 0.427}, "kind": "oneway"},
    {"a": {"x": 0.6689, "y": 0.8308}, "b": {"x": 0.9521, "y": 0.8308}, "kind": "oneway"},
    {"a": {"x": 0.0044, "y": 0.3883}, "b": {"x": 0.1599, "y": 0.3883}, "kind": "oneway"},
    {"a": {"x": 0.0062, "y": 0.6095}, "b": {"x": 0.1307, "y": 0.6095}, "kind": "oneway"},
    {"a": {"x": 0.7673, "y": 0.2489}, "b": {"x": 0.8955, "y": 0.2489}, "kind": "oneway"},
    {"a": {"x": 0.02, "y": 0.956}, "b": {"x": 0.98, "y": 0.956}, "kind": "solid", "gen": true},
    {"a": {"x": 0.17, "y": 0.51}, "b": {"x": 0.25, "y": 0.51}, "kind": "oneway", "gen": true},
    {"a": {"x": 0.05, "y": 0.2}, "b": {"x": 0.14, "y": 0.2}, "kind": "oneway", "gen": true},
    {"a": {"x": 0.25, "y": 0.27}, "b": {"x": 0.34, "y": 0.27}, "kind": "oneway", "gen": true},
    {"a": {"x": 0.43, "y": 0.3}, "b": {"x": 0.51, "y": 0.3}, "kind": "oneway", "gen": true},
    {"a": {"x": 0.59, "y": 0.56}, "b": {"x": 0.655, "y": 0.56}, "kind": "oneway", "gen": true},
    {"a": {"x": 0.6, "y": 0.22}, "b": {"x": 0.68, "y": 0.22}, "kind": "oneway", "gen": true},
  ] },
};
