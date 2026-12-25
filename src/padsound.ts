import { crc32 } from './crc';
import { PAD_SOUNDS, type PadSound } from './phonelink';
import { isMuted } from './sfx';

/**
 * A kontrollerek rezgése és hangja: egy-egy központi kapcsoló. A PS4-kontroller hangszórója Bluetoothon
 * SBC-re tömörített hangot vár, ezért a hangok előre átalakítva vannak meg (public/pad); a telefon az eredetit játssza.
 */
let rumble = localStorage.getItem('kari.rumble') !== '0';
let sound = localStorage.getItem('kari.padSound') === '1';
export const isRumble = () => rumble;
export const isPadSound = () => sound;
export function toggleRumble() { rumble = !rumble; localStorage.setItem('kari.rumble', rumble ? '1' : '0'); return rumble; }
export function togglePadSound() { sound = !sound; localStorage.setItem('kari.padSound', sound ? '1' : '0'); return sound; }
/** A „Hang” kikapcsolása a kontrollereket is elnémítja. */
export const padSoundOn = () => sound && !isMuted();

/** 32 kHz, 16 blokk, 8 sáv, 224 kbit/s: egy SBC-keret 112 bájt = 4 ms; egy riportba négy fér. */
const FRAME = 112, PER = 4;
export const REPORT_MS = PER * 4;
const ready: Partial<Record<PadSound, Uint8Array[]>> = {};
/** A hang kész HID-riportjai (0x18); üres, amíg nincs letöltve. */
export const reportsOf = (n: PadSound) => ready[n] ?? [];

export async function loadPadSounds() {
  await Promise.all((Object.keys(PAD_SOUNDS) as PadSound[]).filter((n) => !ready[n]).map(async (n) => {
    try {
      const res = await fetch(`./pad/${n}.sbc`);
      if (res.ok) ready[n] = pack(new Uint8Array(await res.arrayBuffer()));
    } catch { /* hiányzó hang: csend */ }
  }));
}

function pack(sbc: Uint8Array) {
  const out: Uint8Array[] = [];
  for (let f = 0; f * FRAME < sbc.length; f += PER) {
    const d = new Uint8Array(525);
    // 0xa0: a gombok riportjai közben is jönnek (a 0xa2 elnémítaná őket); utána a keretek sorszáma; 0x02: beépített hangszóró
    d.set([0x48, 0xa0, f & 255, f >> 8, 0x02]);
    d.set(sbc.subarray(f * FRAME, (f + PER) * FRAME), 5);
    new DataView(d.buffer).setUint32(521, crc32([0xa2, 0x18, ...d.subarray(0, 521)]), true);
    out.push(d);
  }
  return out;
}
