/** Saját fejek: kivágott fényképek a figurák fején. A játék nyilvános, ezért a képek titkosítva vannak mellette (public/fejek.bin);
 *  a kulcs a cím végén van (#…), vagy a menüben írható be. Egyszer kell: utána ennek a böngészőnek a tárából jönnek.
 *  A fej a névhez tartozik (átnevezve lekerül). */
interface FaceData {
  /** A kép (data URL), és egy karaktermagasság hány képpont rajta. */
  src: string; unit: number;
  /** Az áll helye; a sapkának, koronának megfelelő kör (képpontban). */
  chin: [number, number]; top: [x: number, y: number, r: number];
}
interface Face extends FaceData { img: HTMLImageElement; sprites: Map<string, HTMLCanvasElement> }
const LS = 'kari.faces', LS_ON = 'kari.facesOn';
/** A körvonal és a ragyogás vastagsága (karaktermagasságban); az alap fejsugár, amihez a képek készültek. */
const EDGE = 0.022, GLOW = 0.07, HEAD_R = 0.11;
/** Ennyivel magasabb a fényképes fejű figura (a fölötte lévő feliratokhoz). */
const UP = 0.4;

const key = (name: string) => name.trim().toLocaleLowerCase('hu');
const parse = (text: string | null): Map<string, Face> => {
  const out = new Map<string, Face>();
  if (!text) return out;
  for (const [name, f] of Object.entries(JSON.parse(text) as Record<string, FaceData>)) {
    if (!f.src.startsWith('data:image/') || ![f.unit, ...f.chin, ...f.top].every(Number.isFinite)) throw new Error('hibás fej');
    const img = new Image();
    img.src = f.src;
    out.set(key(name), { ...f, img, sprites: new Map() });
  }
  return out;
};
let faces = (() => { try { return parse(localStorage.getItem(LS)); } catch { return new Map<string, Face>(); } })();
let on = localStorage.getItem(LS_ON) !== '0';

/** Akik a fényképük nélkül, rajzolt fejjel játszanak (név szerint). */
const LS_PLAIN = 'kari.facesPlain';
const plain = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(LS_PLAIN) ?? '[]'); } catch { return []; } })());
/** Van-e választása: a fejek be vannak kapcsolva, és neki van képe. */
export const canFace = (name: string) => isFaces() && faces.has(key(name));
export function flipFace(name: string) {
  const k = key(name);
  if (!plain.delete(k)) plain.add(k);
  localStorage.setItem(LS_PLAIN, JSON.stringify([...plain]));
}

export const hasFaces = () => faces.size > 0;
export const isFaces = () => on && hasFaces();
export function toggleFaces() { on = !on; localStorage.setItem(LS_ON, on ? '1' : '0'); }
/** A fejek kibontása a kulccsal (só 16, iv 12 bájt, utána AES-GCM); rossz kulcsnál kivételt dob, és marad, ami volt. */
export async function unlockFaces(code: string) {
  const data = new Uint8Array(await (await fetch('fejek.bin')).arrayBuffer()), c = crypto.subtle;
  const pass = await c.importKey('raw', new TextEncoder().encode(code.toLowerCase().replace(/[^a-z0-9]/g, '')), 'PBKDF2', false, ['deriveKey']);
  const k = await c.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: data.slice(0, 16), iterations: 600000 }, pass, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const text = new TextDecoder().decode(await c.decrypt({ name: 'AES-GCM', iv: data.slice(16, 28) }, k, data.slice(28)));
  if (text === localStorage.getItem(LS)) return;
  faces = parse(text);
  localStorage.setItem(LS, text);
  if (!on) toggleFaces();
}

/** A névhez tartozó fej, ha van és be van kapcsolva. */
export function faceOf(name: string | undefined): Face | null {
  if (!on || !name || !faces.size || plain.has(key(name))) return null;
  const f = faces.get(key(name));
  return f?.img.complete && f.img.naturalWidth ? f : null;
}
export const faceUp = (name: string | undefined) => (faceOf(name) ? UP : 0);

/** A kép színes körvonallal és ragyogással, színenként egyszer elkészítve (a shadowBlur minden képkockán drága lenne). */
function sprite(f: Face, color: string) {
  let c = f.sprites.get(color);
  if (c) return c;
  const { img, unit } = f, pad = Math.ceil((EDGE + GLOW * 1.5) * unit), w = img.naturalWidth, h = img.naturalHeight;
  const canvas = () => { const q = document.createElement('canvas'); q.width = w + 2 * pad; q.height = h + 2 * pad; return q; };
  const edge = canvas(), e = edge.getContext('2d')!;
  for (let i = 0; i < 32; i++) e.drawImage(img, pad + Math.cos(i * Math.PI / 16) * EDGE * unit, pad + Math.sin(i * Math.PI / 16) * EDGE * unit);
  e.globalCompositeOperation = 'source-in'; e.fillStyle = color; e.fillRect(0, 0, edge.width, edge.height);
  c = canvas();
  const x = c.getContext('2d')!;
  x.shadowColor = color; x.shadowBlur = GLOW * unit; x.drawImage(edge, 0, 0);
  x.shadowBlur = 0; x.drawImage(img, pad, pad);
  f.sprites.set(color, c);
  // Ha a videokártya meccs közben újraindul, a kész képek kiürülnek: ilyenkor a következő képkockán újra elkészül
  for (const e of ['contextlost', 'contextrestored']) c.addEventListener(e, () => f.sprites.delete(color));
  return c;
}

/** A fej a pálcikafej (hx, hy, r) helyén, az álla a nyakon, dir felé nézve. Visszaadja a sapka vagy korona alatti kört. */
export function drawFace(ctx: CanvasRenderingContext2D, f: Face, color: string, hx: number, hy: number, r: number, dir: number) {
  const c = sprite(f, color), k = r / HEAD_R / f.unit, d = dir < 0 ? -1 : 1, pad = (c.width - f.img.naturalWidth) / 2, y = hy + r;
  ctx.save();
  ctx.translate(hx, y); ctx.scale(d, 1);
  ctx.shadowBlur = 0; ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(c, -(f.chin[0] + pad) * k, -(f.chin[1] + pad) * k, c.width * k, c.height * k);
  ctx.restore();
  return { x: hx + d * (f.top[0] - f.chin[0]) * k, y: y + (f.top[1] - f.chin[1]) * k, r: f.top[2] * k };
}
