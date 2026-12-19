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
export interface Ds4 { pressedAt: number; owner: LightOwner | null; send(rgb: [number, number, number]): void }

/** Ennyi ms-on belül kell az X-nek a gamepaden és a HID-eszközön is lenyomódnia. */
export const MATCH_MS = 60;

const hid = (navigator as any).hid;
export const lightsSupported = !!hid;
const devices = new Map<any, Ds4>();
let onChange = () => {};

export function lightCount() { return devices.size; }

async function add(d: any) {
  if (devices.has(d) || d.vendorId !== SONY || !DS4_PRODUCTS.includes(d.productId)) return;
  try { if (!d.opened) await d.open(); } catch { return; }
  const usb = d.collections.some((c: any) => c.outputReports?.some((r: any) => r.reportId === 0x05));
  const ds4: Ds4 = {
    pressedAt: -1e9,
    owner: null,
    send: (rgb) => (usb ? sendUsb(d, rgb) : sendBt(d, rgb)).catch(() => {}),
  };
  let cross = false;
  d.addEventListener('inputreport', (e: any) => {
    const v: DataView = e.data;
    const off = e.reportId === 0x11 ? 6 : 4;   // gombok bájtja; Bluetooth-on 2 bájttal később
    if (v.byteLength <= off) return;
    const c = (v.getUint8(off) & 0x20) !== 0;
    if (c && !cross) ds4.pressedAt = performance.now();
    cross = c;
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

function sendBt(d: any, [r, g, b]: number[]) {
  const data = new Uint8Array(77);
  data[0] = 0xc0; data[2] = 0x02; data[7] = r; data[8] = g; data[9] = b;
  const crc = crc32([0xa2, 0x11, ...data.subarray(0, 73)]);
  new DataView(data.buffer).setUint32(73, crc, true);
  return d.sendReport(0x11, data);
}

let table: Uint32Array | null = null;
function crc32(bytes: number[]): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
