import { crc32 } from './crc';
import { REPORT_MS } from './padsound';

/**
 * PS4 kontroller fénycsík WebHID-n át. A Gamepad API nem mondja meg, melyik HID-eszköz
 * melyik gamepad, ezért az összerendelés a gombnyomás alapján történik: amelyik eszközön
 * ugyanabban a pillanatban nyomták le az X-et, mint a gamepaden, az tartozik hozzá.
 * Minden X-nyomásnál újra ellenőrzi, így egy elcsúszott párosítás (újracsatlakozás,
 * egyszerre nyomott gombok) a következő ugrásnál magától helyreáll.
 */
const SONY = 0x054c;
const DS4_PRODUCTS = [0x05c4, 0x09cc, 0x0ba0];

export interface LightOwner { active(): boolean }
export interface Ds4 { pressedAt: number; /** Merül az akkumulátora. */ low: boolean; owner: LightOwner | null; send(rgb: [number, number, number]): void; /** Hang a beépített hangszórón (csak Bluetoothon). */ play?(reports: Uint8Array[]): void }

/** Ennyi ms-on belül kell az X-nek a gamepaden és a HID-eszközön is lenyomódnia. */
export const MATCH_MS = 60;

const hid = (navigator as any).hid;
export const lightsSupported = !!hid;
const devices = new Map<any, Ds4>();
let onChange = () => {};

export function lightCount() { return devices.size; }
/** Azok a kontrollerek, amelyek hangot is tudnak adni. */
export const speakers = () => [...devices.values()].filter((d) => d.play);

async function add(d: any) {
  if (devices.has(d) || d.vendorId !== SONY || !DS4_PRODUCTS.includes(d.productId)) return;
  try { if (!d.opened) await d.open(); } catch { return; }
  const usb = d.collections.some((c: any) => c.outputReports?.some((r: any) => r.reportId === 0x05));
  let playing = false;
  const ds4: Ds4 = {
    pressedAt: -1e9,
    low: false,
    owner: null,
    send: (rgb) => (usb ? sendUsb(d, rgb) : sendBt(d, rgb, playing)).catch(() => {}),
    play: usb ? undefined : (reports) => {
      if (playing || !reports.length) return;
      playing = true;
      stream(d, reports).catch(() => {}).finally(() => { playing = false; });
    },
  };
  let cross = false;
  d.addEventListener('inputreport', (e: any) => {
    const v: DataView = e.data;
    const off = e.reportId === 0x11 ? 6 : 4;   // gombok bájtja; Bluetooth-on 2 bájttal később
    if (v.byteLength <= off) return;
    const c = (v.getUint8(off) & 0x20) !== 0;
    if (c && !cross) ds4.pressedAt = performance.now();
    cross = c;
    // Töltöttség: az alsó 4 bit 0–8, 0x10: kábelen van. A 2-es és 3-as közt ugrálva se villogjon; ami mindig 0-t mond (utángyártott), azt nem hisszük el
    if (e.reportId !== (usb ? 0x01 : 0x11) || v.byteLength <= off + 25) return;
    const st = v.getUint8(off + 25), n = st & 0x0f;
    ds4.low = !(st & 0x10) && (n === 1 || (ds4.low && n < 3));
  });
  devices.set(d, ds4);
  onChange();
}

export async function initLights(changed: () => void) {
  if (!hid) return;
  onChange = changed;
  for (const d of await hid.getDevices()) await add(d);
  hid.addEventListener('connect', (e: any) => add(e.device));
  hid.addEventListener('disconnect', (e: any) => {
    const ds4 = devices.get(e.device);
    if (ds4) ds4.owner = null;
    devices.delete(e.device);
    onChange();
  });
}

/** Engedélykérés (felhasználói kattintásból kell hívni). Kontrollerenként egyszer kell. */
export async function requestLights() {
  if (!hid) return;
  const ds = await hid.requestDevice({ filters: DS4_PRODUCTS.map((productId) => ({ vendorId: SONY, productId })) });
  for (const d of ds) await add(d);
}

/**
 * A gamepadhez tartozó eszköz egy `at` időpontú X-nyomás alapján. Csak akkor vált, ha pontosan
 * egy eszközön nyomták le az X-et ugyanakkor, és az nem egy másik, épp szintén X-et nyomó játékosé.
 */
export function claimPressed(me: LightOwner, current: Ds4 | null, at: number): Ds4 | null {
  const hits = [...devices.values()].filter((d) =>
    Math.abs(d.pressedAt - at) < MATCH_MS && (!d.owner || d.owner === me || !d.owner.active()));
  if (current && hits.includes(current) && current.owner === me) return current;
  if (hits.length !== 1) return current?.owner === me ? current : null;
  if (current?.owner === me) current.owner = null;
  hits[0].owner = me;
  return hits[0];
}

// Kimeneti riport: 0x02 jelző = csak a fénycsík változik, a rezgés nem.
function sendUsb(d: any, [r, g, b]: number[]) {
  const data = new Uint8Array(31);
  data[0] = 0x02; data[5] = r; data[6] = g; data[7] = b;
  return d.sendReport(0x05, data);
}

/** playing: épp hang megy rá, a riport ne állítsa át a hangbemenetet. */
function sendBt(d: any, [r, g, b]: number[], playing: boolean) {
  return send11(d, { 1: playing ? 0xa0 : 0, 2: 0x02, 7: r, 8: g, 9: b });
}

function send11(d: any, bytes: Record<number, number>) {
  const data = new Uint8Array(77);
  data[0] = 0xc0;
  for (const i in bytes) data[i] = bytes[i];
  new DataView(data.buffer).setUint32(73, crc32([0xa2, 0x11, ...data.subarray(0, 73)]), true);
  return d.sendReport(0x11, data);
}

/** Ennyivel (ms) a lejátszás előtt küldi a hangot, hogy egy-egy lassabb képkocka ne szakítsa meg. */
const AHEAD = 64;
async function stream(d: any, reports: Uint8Array[]) {
  // Csak a hangerő (0xb0: fülhallgató és hangszóró; ugyanaz, amit a Chrome a rezgéssel küld), a fény és a rezgés nem változik
  await send11(d, { 1: 0xa0, 2: 0xb0, 3: 0x04, 20: 0x43, 21: 0x43, 23: 0x4d, 24: 0x85 });
  let until = performance.now();   // eddig tart a már elküldött hang
  for (const r of reports) {
    const wait = until - AHEAD - performance.now();
    if (wait > 0) await new Promise((f) => setTimeout(f, wait));
    await d.sendReport(0x18, r);
    until = Math.max(until, performance.now()) + REPORT_MS;
  }
  await new Promise((f) => setTimeout(f, until - performance.now()));
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
