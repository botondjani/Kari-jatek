/**
 * PS4 kontroller fénycsík WebHID-n át. A Gamepad API nem mondja meg, melyik HID-eszköz
 * melyik gamepad, ezért az összerendelés a gombnyomás alapján történik: amelyik eszközön
 * épp le van nyomva az X, az tartozik ahhoz a gamepadhez, amelyiken most X-et nyomtak.
 */
const SONY = 0x054c;
const DS4_PRODUCTS = [0x05c4, 0x09cc, 0x0ba0];

export interface Ds4 { cross: boolean; claimed: boolean; send(rgb: [number, number, number]): void }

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
    cross: false,
    claimed: false,
    send: (rgb) => (usb ? sendUsb(d, rgb) : sendBt(d, rgb)).catch(() => {}),
  };
  d.addEventListener('inputreport', (e: any) => {
    const v: DataView = e.data;
    const off = e.reportId === 0x11 ? 6 : 4;   // gombok bájtja; Bluetooth-on 2 bájttal később
    if (v.byteLength > off) ds4.cross = (v.getUint8(off) & 0x20) !== 0;
  });
  devices.set(d, ds4);
  onChange();
}

export async function initLights(changed: () => void) {
  if (!hid) return;
  onChange = changed;
  for (const d of await hid.getDevices()) await add(d);
  hid.addEventListener('connect', (e: any) => add(e.device));
  hid.addEventListener('disconnect', (e: any) => { devices.delete(e.device); onChange(); });
}

/** Engedélykérés (felhasználói kattintásból kell hívni). Kontrollerenként egyszer kell. */
export async function requestLights() {
  if (!hid) return;
  const ds = await hid.requestDevice({ filters: DS4_PRODUCTS.map((productId) => ({ vendorId: SONY, productId })) });
  for (const d of ds) await add(d);
}

/** Az a még szabad eszköz, amelyiken most le van nyomva az X. */
export function claimPressed(): Ds4 | null {
  for (const d of devices.values()) if (d.cross && !d.claimed) { d.claimed = true; return d; }
  return null;
}

export function releaseAll() { for (const d of devices.values()) d.claimed = false; }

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
