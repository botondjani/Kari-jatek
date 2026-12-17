import type { Level, Seg } from '../src/level';

const s = (x0: number, y0: number, x1: number, y1: number, kind: Seg['kind'] = 'solid'): Seg => ({ a: { x: x0, y: y0 }, b: { x: x1, y: y1 }, kind });
const o = (x0: number, y: number, x1: number) => s(x0, y, x1, y, 'oneway');
const box = (x0: number, y0: number, x1: number, y1: number) => [s(x0, y0, x1, y0), s(x0, y0, x0, y1), s(x1, y0, x1, y1)];

/** Jellegzetes nappali-elrendezések (koordináták a kép arányában, y lefelé). */
export const LEVELS: Record<string, Level> = {
  // Komód, TV-szekrény, polcok, képkeret; nincs padló
  sziget: { charSize: 0.08, spawns: [], segs: [
    ...box(0.06, 0.78, 0.38, 1.05), ...box(0.56, 0.84, 0.93, 1.05),
    o(0.3, 0.55, 0.6), o(0.7, 0.47, 0.86), s(0.12, 0.38, 0.25, 0.38),
  ] },
  // Teljes padló, kanapé, polcok: csak oldalt lehet kiesni
  padlo: { charSize: 0.08, spawns: [], segs: [
    s(0.03, 0.96, 0.97, 0.96), ...box(0.12, 0.8, 0.42, 0.96), o(0.5, 0.62, 0.72), o(0.2, 0.45, 0.4), o(0.62, 0.36, 0.85), s(0.8, 0.7, 0.94, 0.7),
  ] },
  // Sok kis polc, középen asztal
  polcok: { charSize: 0.08, spawns: [], segs: [
    ...box(0.35, 0.8, 0.65, 1.05), o(0.05, 0.7, 0.22), o(0.78, 0.7, 0.95), o(0.15, 0.5, 0.32), o(0.68, 0.5, 0.85), o(0.42, 0.42, 0.58), o(0.02, 0.32, 0.14), o(0.86, 0.32, 0.98),
  ] },
  // Két szekrény szakadékkal, magas híd
  szakadek: { charSize: 0.08, spawns: [], segs: [
    ...box(0.05, 0.8, 0.42, 1.05), ...box(0.58, 0.8, 0.95, 1.05), o(0.33, 0.52, 0.67), s(0.1, 0.5, 0.2, 0.5), s(0.8, 0.5, 0.9, 0.5),
  ] },
};
