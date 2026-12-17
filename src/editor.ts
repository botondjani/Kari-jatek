import { distPointSeg, type Vec } from './geom';
import { type Level, type SegKind, emptyLevel, listSaved, loadCurrent, loadNamed, parseLevel, saveCurrent, saveNamed } from './level';
import { drawFigure, ONEWAY_COLOR } from './render';
import { WALK_NY } from './world';

type Tool = SegKind | 'spawn' | 'erase';
type Hit = { kind: 'seg' | 'spawn'; index: number } | null;

const SNAP_PX = 14;
const ERASE_PX = 22;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Pályaszerkesztő: egérrel, közvetlenül a kivetített képen. Minden változás azonnal mentődik. */
export class Editor {
  level: Level = loadCurrent();
  enabled = true;
  private tool: Tool = 'solid';
  private pending: Vec | null = null;
  private mouse: Vec | null = null;
  private shift = false;
  private undoStack: string[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    canvas.addEventListener('mousemove', (e) => { this.mouse = this.norm(e); this.shift = e.shiftKey; });
    canvas.addEventListener('mouseleave', () => { this.mouse = null; });
    canvas.addEventListener('mousedown', (e) => this.enabled && this.onMouseDown(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => this.enabled && this.onKey(e));
    addEventListener('keyup', (e) => { if (e.key === 'Shift') this.shift = false; });
    this.wireToolbar();
    this.setTool('solid');
  }

  // ---- koordináták ----
  private norm(e: MouseEvent): Vec { return { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; }
  private pxDist(a: Vec, b: Vec) { return Math.hypot((a.x - b.x) * innerWidth, (a.y - b.y) * innerHeight); }

  private snapped(): { p: Vec; snappedEnd: boolean } | null {
    if (!this.mouse) return null;
    let best = SNAP_PX, end: Vec | null = null;
    for (const s of this.level.segs) for (const e of [s.a, s.b]) {
      const d = this.pxDist(e, this.mouse);
      if (d < best) { best = d; end = e; }
    }
    if (end) return { p: { ...end }, snappedEnd: true };
    const p = { ...this.mouse };
    if (this.pending && this.shift) {
      const dx = (p.x - this.pending.x) * innerWidth, dy = (p.y - this.pending.y) * innerHeight;
      if (Math.abs(dx) >= Math.abs(dy)) p.y = this.pending.y; else p.x = this.pending.x;
    }
    return { p, snappedEnd: false };
  }

  private hitTest(): Hit {
    if (!this.mouse) return null;
    const m = this.mouse, W = innerWidth, H = innerHeight;
    let best = ERASE_PX, hit: Hit = null;
    this.level.spawns.forEach((p, i) => {
      const d = this.pxDist(p, m);
      if (d < best) { best = d; hit = { kind: 'spawn', index: i }; }
    });
    this.level.segs.forEach((s, i) => {
      const d = distPointSeg(m.x * W, m.y * H, s.a.x * W, s.a.y * H, s.b.x * W, s.b.y * H);
      if (d < best) { best = d; hit = { kind: 'seg', index: i }; }
    });
    return hit;
  }

  // ---- módosítás ----
  private change(fn: () => void) {
    this.undoStack.push(JSON.stringify(this.level));
    if (this.undoStack.length > 200) this.undoStack.shift();
    fn();
    saveCurrent(this.level);
  }

  private undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.level = parseLevel(s);
    this.pending = null;
    saveCurrent(this.level);
  }

  private erase(): boolean {
    const h = this.hitTest();
    if (!h) return false;
    this.change(() => {
      if (h.kind === 'seg') this.level.segs.splice(h.index, 1);
      else this.level.spawns.splice(h.index, 1);
    });
    return true;
  }

  private onMouseDown(e: MouseEvent) {
    this.mouse = this.norm(e);
    this.shift = e.shiftKey;
    if (e.button === 2) {
      if (this.pending) this.pending = null; else this.erase();
      return;
    }
    if (e.button !== 0) return;
    const sp = this.snapped();
    if (!sp) return;
    const p = sp.p;
    switch (this.tool) {
      case 'erase': this.erase(); break;
      case 'spawn': this.change(() => this.level.spawns.push(p)); break;
      default:
        if (!this.pending) { this.pending = p; break; }
        if (this.pxDist(this.pending, p) > 5) {
          const a = this.pending, kind = this.tool;
          this.change(() => this.level.segs.push({ a, b: p, kind }));
        }
        this.pending = null;
    }
  }

  private resize(f: number) {
    this.change(() => { this.level.charSize = Math.min(0.3, Math.max(0.02, this.level.charSize * f)); });
  }

  private onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'Shift') this.shift = true;
    const tools: Record<string, Tool> = { Digit1: 'solid', Digit2: 'oneway', Digit3: 'spawn', Digit4: 'erase' };
    if (tools[e.code]) this.setTool(tools[e.code]);
    else if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.undo(); }
    else if (e.code === 'Escape') this.pending = null;
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.resize(1 / 1.08);
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.resize(1.08);
    else if (e.code === 'KeyH') document.body.classList.toggle('hidePanel');
  }

  private setTool(t: Tool) {
    this.tool = t;
    this.pending = null;
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  }

  private refreshList() {
    const sel = $<HTMLSelectElement>('levelList');
    sel.replaceChildren(...listSaved().map((n) => new Option(n, n)));
  }

  private wireToolbar() {
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) =>
      b.addEventListener('click', () => this.setTool(b.dataset.tool as Tool)));
    $('sizeDown').onclick = () => this.resize(1 / 1.08);
    $('sizeUp').onclick = () => this.resize(1.08);
    $('undo').onclick = () => this.undo();
    $('clear').onclick = () => {
      if (confirm('Biztosan törlöd a teljes pályát?')) this.change(() => { this.level = { ...emptyLevel(), charSize: this.level.charSize }; });
    };
    $('save').onclick = () => {
      const name = $<HTMLInputElement>('levelName').value.trim();
      if (!name) { alert('Adj nevet a pályának!'); return; }
      saveNamed(name, this.level);
      this.refreshList();
      $<HTMLSelectElement>('levelList').value = name;
    };
    $('load').onclick = () => {
      const name = $<HTMLSelectElement>('levelList').value;
      const l = name ? loadNamed(name) : null;
      if (!l) return;
      this.change(() => { this.level = l; });
      $<HTMLInputElement>('levelName').value = name;
    };
    $('export').onclick = () => {
      const name = $<HTMLInputElement>('levelName').value.trim() || 'palya';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(this.level, null, 1)], { type: 'application/json' }));
      a.download = `${name}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    const file = $<HTMLInputElement>('importFile');
    $('import').onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      try {
        const l = parseLevel(await f.text());
        this.change(() => { this.level = l; });
        $<HTMLInputElement>('levelName').value = f.name.replace(/\.json$/i, '');
      } catch (err) { alert(`Nem sikerült betölteni: ${(err as Error).message}`); }
    };
    // Gombnyomás után ne a gombon maradjon a fókusz (Szóköz/Enter ne kattintsa újra)
    document.querySelectorAll('#toolbar button').forEach((b) => b.addEventListener('click', () => (b as HTMLElement).blur()));
    this.refreshList();
  }

  // ---- rajzolás ----
  draw(ctx: CanvasRenderingContext2D) {
    const cw = this.canvas.width, ch = this.canvas.height, dpr = cw / innerWidth;
    const X = (v: Vec) => [v.x * cw, v.y * ch] as const;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);
    const eraseHi = this.tool === 'erase' ? this.hitTest() : null;

    ctx.lineCap = 'round';
    this.level.segs.forEach((s, i) => {
      const dx = (s.b.x - s.a.x) * cw, dy = (s.b.y - s.a.y) * ch;
      const walkable = Math.abs(dx) / (Math.hypot(dx, dy) || 1) >= WALK_NY;
      const color = eraseHi?.kind === 'seg' && eraseHi.index === i ? '#ff3030'
        : s.kind === 'oneway' ? ONEWAY_COLOR : walkable ? '#ffffff' : '#ff9b2f';
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = 3 * dpr;
      ctx.setLineDash(s.kind === 'oneway' ? [10 * dpr, 7 * dpr] : []);
      ctx.beginPath(); ctx.moveTo(...X(s.a)); ctx.lineTo(...X(s.b)); ctx.stroke();
      for (const e of [s.a, s.b]) { ctx.beginPath(); ctx.arc(...X(e), 4 * dpr, 0, Math.PI * 2); ctx.fill(); }
    });
    ctx.setLineDash([]);

    const s = this.level.charSize * ch;
    const idle = { phase: 0, speed: 0, air: false, slide: false, facing: 1 };
    this.level.spawns.forEach((p, i) => {
      const hi = eraseHi?.kind === 'spawn' && eraseHi.index === i;
      drawFigure(ctx, p.x * cw, p.y * ch, s, hi ? '#ff3030' : '#3bff6a', idle, 0.8);
    });

    const sp = this.snapped();
    if (!sp) return;
    const toolColor = this.tool === 'oneway' ? ONEWAY_COLOR : this.tool === 'erase' ? '#ff3030' : '#ffffff';
    if (this.pending) {
      ctx.strokeStyle = toolColor;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 3 * dpr;
      ctx.setLineDash(this.tool === 'oneway' ? [10 * dpr, 7 * dpr] : [4 * dpr, 4 * dpr]);
      ctx.beginPath(); ctx.moveTo(...X(this.pending)); ctx.lineTo(...X(sp.p)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    if (sp.snappedEnd) {
      ctx.strokeStyle = '#ffff00';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(...X(sp.p), SNAP_PX * dpr * 0.7, 0, Math.PI * 2); ctx.stroke();
    }
    // Méretminta a kurzornál: ehhez igazítsd a karakterméretet a valódi bútorokhoz
    if (this.tool !== 'erase') drawFigure(ctx, sp.p.x * cw, sp.p.y * ch, s, this.tool === 'spawn' ? '#3bff6a' : '#ffffff', idle, 0.35);
    ctx.strokeStyle = toolColor;
    ctx.lineWidth = 1.5 * dpr;
    const [mx, my] = X(sp.p), r = 7 * dpr;
    ctx.beginPath(); ctx.moveTo(mx - r, my); ctx.lineTo(mx + r, my); ctx.moveTo(mx, my - r); ctx.lineTo(mx, my + r); ctx.stroke();
  }
}
