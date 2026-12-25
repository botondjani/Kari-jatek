import type { Controls } from './input';

/** A telefon és a játék közti üzenetek (PeerJS adatcsatornán, JSON). */
export type ToHost =
  | { t: 'hi'; id: string }                        // csatlakozás: a telefon állandó azonosítója
  | { t: 'c'; c: [number, number, number, number, number] };   // irányítás: moveX, moveY, aimX, aimY, gombok
export type ToPhone =
  | { t: 'col'; color: string; name: string; vib: boolean }   // a játékos színe és neve; rezeghet-e a gombnyomásra
  | { t: 'vib'; ms: number }                        // rezgés
  | { t: 'snd'; n: PadSound }                       // hang
  | { t: 'full' };                                  // nincs több hely

/** A kontrollerek hangjai, és a játék melyik hangfájljából valók (public/sfx). */
export const PAD_SOUNDS = { pickup: 'pickup-1', point: 'star-1', out: 'out-1', bomb: 'siren-1', ice: 'freeze-1' };
export type PadSound = keyof typeof PAD_SOUNDS;

const BITS = ['jump', 'slide', 'fire', 'drop', 'start', 'back', 'taunt', 'up'] as const;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function packControls(c: Controls): [number, number, number, number, number] {
  return [r2(c.moveX), r2(c.moveY), r2(c.aimX), r2(c.aimY), BITS.reduce((a, k, i) => a | (c[k] ? 1 << i : 0), 0)];
}

export function unpackControls([moveX, moveY, aimX, aimY, b]: number[]): Controls {
  const bit = (i: number) => (b & (1 << i)) !== 0;
  return { moveX, moveY, aimX, aimY, jump: bit(0), slide: bit(1), fire: bit(2), drop: bit(3), start: bit(4), back: bit(5), taunt: bit(6), up: bit(7) };
}

/** A játék peer-azonosítója a PeerJS közvetítőn (a QR-kódban ez van). */
export const PEER_PREFIX = 'kari-jatek-';
