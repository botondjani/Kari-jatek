/**
 * Visszajátszás: meccs közben a kép utolsó pár másodpercét kicsinyítve egy nagy vásznon (atlasz) gyűjti,
 * és a döntő kiütés után lassítva lejátssza, mielőtt jön az eredménytábla.
 */
const FPS = 30;
/** Ennyi másodpercet őriz meg (körbe írva). */
const KEEP = 4;
const N = FPS * KEEP, TW = 640, COLS = 10;
/** A kiütés előtti rész ennyiszeres sebességgel megy (a lassított felvétel már eleve lassú). */
const PRE_RATE = 0.5;

export class Replay {
  private atlas: HTMLCanvasElement | null = null;
  private actx: CanvasRenderingContext2D | null = null;
  private th = 360;
  /** Minden helyhez: mikor (valódi idő, mp) készült a kép. */
  private times = new Float64Array(N);
  private next = 0;
  private count = 0;
  private last = -1;
  /** Lejátszás: a képek helyei időrendben, a kiütés ideje, és hol tart (képkockában). */
  private seq: number[] = [];
  private ko = 0;
  private pos = 0;

  get playing() { return this.seq.length > 0; }

  /** Új meccs: üres tár (a vászon méretéhez igazítva). */
  reset(w: number, h: number) {
    const th = Math.round((TW * h) / w);
    if (!this.atlas || th !== this.th) {
      this.th = th;
      this.atlas = document.createElement('canvas');
      this.atlas.width = TW * COLS; this.atlas.height = th * Math.ceil(N / COLS);
      this.actx = this.atlas.getContext('2d');
    }
    this.next = this.count = 0; this.last = -1; this.seq = [];
  }

  /** A most kirajzolt kép eltárolása (másodpercenként FPS-szer). */
  capture(src: HTMLCanvasElement, t: number) {
    if (!this.actx || t - this.last < 1 / FPS - 0.004) return;
    this.last = t;
    const i = this.next;
    this.actx.drawImage(src, 0, 0, src.width, src.height, (i % COLS) * TW, Math.floor(i / COLS) * this.th, TW, this.th);
    this.times[i] = t;
    this.next = (i + 1) % N; this.count = Math.min(N, this.count + 1);
  }

  /** Lejátszás indítása: a [from, to] időablak képei; ko a kiütés ideje. false, ha nincs elég kép. */
  start(from: number, to: number, ko: number) {
    const idx: number[] = [];
    for (let k = 0; k < this.count; k++) {
      const i = (this.next - this.count + k + N) % N;
      if (this.times[i] >= from && this.times[i] <= to) idx.push(i);
    }
    if (idx.length < FPS) return false;
    this.seq = idx; this.ko = ko; this.pos = 0;
    return true;
  }

  stop() { this.seq = []; }

  /** Továbblépés; true, ha vége. */
  update(dt: number) {
    if (!this.playing) return true;
    const t = this.times[this.seq[Math.floor(this.pos)]];
    this.pos += dt * FPS * (t < this.ko ? PRE_RATE : 1);
    if (this.pos >= this.seq.length - 1) { this.seq = []; return true; }
    return false;
  }

  /** A soron lévő kép teljes képernyőn (két szomszédos kép áttűnésével, hogy lassítva is folyamatos legyen). */
  draw(ctx: CanvasRenderingContext2D, time: number) {
    if (!this.playing || !this.atlas) return;
    const W = ctx.canvas.width, H = ctx.canvas.height, i = Math.floor(this.pos), k = this.pos - i;
    const tile = (n: number) => { const s = this.seq[Math.min(n, this.seq.length - 1)]; return [(s % COLS) * TW, Math.floor(s / COLS) * this.th] as const; };
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    const [ax, ay] = tile(i), [bx, by] = tile(i + 1);
    ctx.drawImage(this.atlas, ax, ay, TW, this.th, 0, 0, W, H);
    ctx.globalAlpha = k;
    ctx.drawImage(this.atlas, bx, by, TW, this.th, 0, 0, W, H);
    // Felirat: piros pötty és VISSZAJÁTSZÁS a bal felső sarokban, vékony keret
    ctx.globalAlpha = 1;
    const u = H / 100;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = u * 0.4;
    ctx.strokeRect(u * 1.5, u * 1.5, W - u * 3, H - u * 3);
    if (Math.floor(time * 2) % 2 === 0) { ctx.fillStyle = '#ff3030'; ctx.beginPath(); ctx.arc(u * 5, u * 6, u * 1.2, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(u * 3.6)}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText('VISSZAJÁTSZÁS', u * 8, u * 6.2);
    ctx.font = `${Math.round(u * 2.2)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.textAlign = 'right';
    ctx.fillText('OPTIONS / Enter: tovább', W - u * 4, H - u * 5);
    ctx.restore();
  }
}
