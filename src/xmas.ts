/** Karácsonyi hangulat (a lobbiban kapcsolható): mikulássapka a figurákon, halk hóesés a háttérben. */
const LS = 'kari.xmas';
let on = localStorage.getItem(LS) === '1';
export const isXmas = () => on;
export function toggleXmas() { on = !on; localStorage.setItem(LS, on ? '1' : '0'); return on; }

/** Mikulássapka: (hx, hy) a fej közepe, r a sugara (pixel), dir a nézés iránya; a csúcsa hátrafelé konyul. */
export function drawHat(ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number, dir: number) {
  ctx.save();
  ctx.translate(hx, hy); ctx.scale(dir < 0 ? -r : r, r);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#e8262b';
  ctx.beginPath();
  ctx.moveTo(1.02, -0.45);
  ctx.bezierCurveTo(1.05, -1.5, 0.45, -2.15, -0.25, -2.1);
  ctx.bezierCurveTo(-1.05, -2.05, -1.55, -1.55, -1.6, -0.85);
  ctx.bezierCurveTo(-1.35, -1.3, -1.15, -1.45, -0.85, -1.4);   // a lelógó csücsök alatt
  ctx.quadraticCurveTo(-1.02, -1.05, -1.02, -0.45);
  ctx.closePath(); ctx.fill();
  // A visszahajló csücsök redője
  ctx.lineCap = 'round'; ctx.strokeStyle = '#b3161c'; ctx.lineWidth = 0.13;
  ctx.beginPath(); ctx.moveTo(-0.85, -1.4); ctx.quadraticCurveTo(-0.5, -1.45, -0.2, -1.7); ctx.stroke();
  // Íves szőrme a homlokon, bojt
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(-1.02, -0.38); ctx.quadraticCurveTo(0, -0.82, 1.02, -0.38); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(-1.62, -0.72, 0.33, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Hóesés a háttérben (W×H pixel, t másodperc); minden pehely saját sebességgel, lassan lengve esik. */
const FLAKES = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), v: 0.035 + Math.random() * 0.05, r: 0.5 + Math.random(), ph: Math.random() * 6 }));
export function drawSnow(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  const u = H / 1000;
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.4;
  ctx.beginPath();
  for (const f of FLAKES) {
    const y = ((f.y + t * f.v) % 1.05) * H - 0.02 * H;
    const x = ((f.x + 0.012 * Math.sin(t * 0.6 + f.ph)) % 1 + 1) % 1 * W;
    const r = (1.2 + f.r * 1.6) * u;
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}
