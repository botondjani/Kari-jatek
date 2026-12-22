import { distPointSeg, type Vec } from './geom';
import { deleteNamed, type Level, type SegKind, emptyLevel, listSaved, loadCurrent, loadNamed, parseLevel, saveCurrent, saveNamed } from './level';
import { generateLevel } from './generate';
import { type ReachProblem, reachProblems } from './reach';
import { drawFigure, drawSpring, IDLE, ONEWAY_COLOR, SPRING_COLOR } from './render';
import { WALK_NY, World } from './world';

type Tool = SegKind | 'spawn' | 'erase' | 'move' | 'fit';
type Hit = { kind: 'seg' | 'spawn'; index: number } | null;
/** Mozgatás: a megfogott pontok (a pálya saját pontjai), és hol voltak a fogás pillanatában. */
type Drag = { pts: Vec[]; orig: Vec[]; grab: Vec; end: boolean; anchor: Vec | null; moved: boolean; all?: boolean };

const SNAP_PX = 14;
/** Ennyi foknál közelebb a vízszinteshez/függőlegeshez a vonal magától beugrik (Alt: kikapcsolva). */
const AXIS_DEG = 7;
const ERASE_PX = 22;
const REACH_TEXT: Record<ReachProblem, string> = {
  unreachable: 'ide nem lehet feljutni',
  trapped: 'innen nem lehet visszajutni',
  isolated: 'ez a hely el van zárva',
};
/** Behangolás: a pálya a húzás előtt, és a már helyre húzott pontok (a pontok sorszáma és új helye). */
interface Fit { base: Level; pins: { i: number; to: Vec }[]; drag: number }
const points = (l: Level) => [...l.segs.flatMap((g) => [g.a, g.b]), ...l.spawns];

/** Lineáris egyenletrendszer (Gauss-kiküszöbölés); a mátrix utolsó oszlopa a jobb oldal. */
function solve(M: number[][]) {
  const n = M.length;
  for (let c = 0; c < n; c++) {
    let k = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[k][c])) k = r;
    [M[c], M[k]] = [M[k], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
const FIT_RIDGE = 0.01;

/**
 * A pálya úgy igazítva, hogy a megfogott pontok pontosan a helyükre kerüljenek: először eltolás, nagyítás és forgatás
 * (ennyit változik, ha odébb áll a vetítő), aztán perspektíva, végül a maradék eltérés a közeli pontok szerint.
 */
export function fitLevel(base: Level, pins: { i: number; to: Vec }[], W: number, H: number): Level {
  const l = parseLevel(JSON.stringify(base)), pts = points(l), n = pins.length;
  const src = pins.map((p) => ({ x: pts[p.i].x * W, y: pts[p.i].y * H })), dst = pins.map((p) => ({ x: p.to.x * W, y: p.to.y * H }));
  const mid = (ps: Vec[]) => ({ x: ps.reduce((a, p) => a + p.x, 0) / n, y: ps.reduce((a, p) => a + p.y, 0) / n }), cs = mid(src), cd = mid(dst);
  let a = 1, b = 0, sxx = 0, sxy = 0, syy = 0, dot = 0, cross = 0;
  src.forEach((s, i) => {
    const x = s.x - cs.x, y = s.y - cs.y, u = dst[i].x - cd.x, v = dst[i].y - cd.y;
    sxx += x * x; sxy += x * y; syy += y * y; dot += x * u + y * v; cross += x * v - y * u;
  });
  // Közeli pontokból a méretet nem lehet jól becsülni: olyankor csak eltolás
  const sum = sxx + syy, far = sum > (0.08 * W) ** 2;
  if (far) { a = dot / sum; b = cross / sum; }
  const sim = (p: Vec) => { const x = p.x - cs.x, y = p.y - cs.y; return { x: cd.x + a * x - b * y, y: cd.y + b * x + a * y }; };
  // Dőlés: a ferdén álló vetítő torzítása (perspektíva), a maradék eltérésre illesztve. A fék (FIT_RIDGE) miatt
  // kevés vagy egy vonalba eső pontnál se szalad el.
  const R = Math.sqrt(sum / n) || 1, nx = (p: Vec) => (p.x - cd.x) / R, ny = (p: Vec) => (p.y - cd.y) / R;
  const M = Array.from({ length: 8 }, (_, r) => Array.from({ length: 9 }, (_, c) => (r === c ? FIT_RIDGE : 0)));
  if (far && n > 2) src.forEach((s, i) => {
    const q = sim(s), x = nx(q), y = ny(q), u = nx(dst[i]), v = ny(dst[i]);
    for (const row of [[x, y, 1, 0, 0, 0, -x * u, -y * u, u - x], [0, 0, 0, x, y, 1, -x * v, -y * v, v - y]])
      for (let r = 0; r < 8; r++) for (let c = 0; c < 9; c++) M[r][c] += row[r] * row[c];
  });
  const m = solve(M);
  const aff = (p: Vec) => {
    const q = sim(p), x = nx(q), y = ny(q), w = Math.max(0.3, 1 + m[6] * x + m[7] * y);
    return { x: cd.x + (R * (x + m[0] * x + m[1] * y + m[2])) / w, y: cd.y + (R * (y + m[3] * x + m[4] * y + m[5])) / w };
  };
  const rest = src.map((s, i) => { const q = aff(s); return { x: dst[i].x - q.x, y: dst[i].y - q.y }; });
  for (const p of pts) {
    const o = { x: p.x * W, y: p.y * H }, q = aff(o);
    let wx = 0, wy = 0, ws = 0;
    src.forEach((s, i) => { const w = 1 / ((s.x - o.x) ** 2 + (s.y - o.y) ** 2 + 1e-6); wx += w * rest[i].x; wy += w * rest[i].y; ws += w; });
    p.x = (q.x + wx / ws) / W; p.y = (q.y + wy / ws) / H;
  }
  for (const g of l.segs) if (g.kind === 'spring') g.a.y = g.b.y = (g.a.y + g.b.y) / 2;   // az ugródeszka vízszintes marad
  l.charSize = Math.min(0.3, Math.max(0.02, l.charSize * Math.hypot(a, b)));
  return l;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Pályaszerkesztő: egérrel, közvetlenül a kivetített képen. Minden változás azonnal mentődik (piszkozatként). */
export class Editor {
  level: Level = loadCurrent();
  enabled = true;
  /** A szerkesztett pálya mentett neve (új pályánál null). */
  private name: string | null = null;
  /** „Kész”: mentés után ide megy tovább. */
  onDone: (name: string) => void = () => {};
  /** „Vissza”: mentés nélkül ide megy. */
  onBack: () => void = () => {};
  /** A pálya megnyitáskor (a Vissza ehhez hasonlítva kérdez rá az elvetésre). */
  private opened = '';
  private tool: Tool = 'solid';
  private pending: Vec | null = null;
  private mouse: Vec | null = null;
  private shift = false;
  private alt = false;
  private undoStack: string[] = [];
  private drag: Drag | null = null;
  private fit: Fit | null = null;
  /** Pálya-ellenőrzés: a pálya minden változása után kis késéssel újraszámolva. */
  private reach: Map<number, ReachProblem> | null = null;
  private reachKey = '';
  private reachAt = 0;

  constructor(private canvas: HTMLCanvasElement) {
    canvas.addEventListener('mousemove', (e) => {
      this.mouse = this.norm(e); this.shift = e.shiftKey; this.alt = e.altKey;
      if (this.drag) this.dragTo();
      if (this.fit && this.fit.drag >= 0) { this.fit.pins[this.fit.drag].to = this.mouse; this.level = fitLevel(this.fit.base, this.fit.pins, innerWidth, innerHeight); }
    });
    addEventListener('mouseup', () => this.endDrag());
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

  /** A kurzor helye igazítással: meglévő végpontra, vagy pontosan vízszintesre/függőlegesre. */
  private snapped(): { p: Vec; snappedEnd: boolean; axis: 'h' | 'v' | null } | null {
    if (!this.mouse) return null;
    let best = SNAP_PX, end: Vec | null = null;
    for (const s of this.level.segs) for (const e of [s.a, s.b]) {
      const d = this.pxDist(e, this.mouse);
      if (d < best) { best = d; end = e; }
    }
    const p = end ? { ...end } : { ...this.mouse };
    if (!this.pending) return { p, snappedEnd: !!end, axis: null };
    const dx = (p.x - this.pending.x) * innerWidth, dy = (p.y - this.pending.y) * innerHeight;
    const deg = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
    const exact = (a: number, b: number) => Math.abs(a - b) < 0.5;
    if (exact(dy, 0) && dx) return { p, snappedEnd: !!end, axis: 'h' };
    if (exact(dx, 0) && dy) return { p, snappedEnd: !!end, axis: 'v' };
    // Ugródeszka mindig vízszintes
    if (this.tool === 'spring') { p.y = this.pending.y; return { p, snappedEnd: false, axis: 'h' }; }
    if (end && !this.shift) return { p, snappedEnd: true, axis: null };
    // Shift: mindig tengelyre; különben csak ha közel van hozzá (Alt kikapcsolja)
    const h = this.shift ? Math.abs(dx) >= Math.abs(dy) : !this.alt && deg < AXIS_DEG;
    const v = this.shift ? !h : !this.alt && deg > 90 - AXIS_DEG;
    if (h) { p.y = this.pending.y; return { p, snappedEnd: false, axis: 'h' }; }
    if (v) { p.x = this.pending.x; return { p, snappedEnd: false, axis: 'v' }; }
    return { p, snappedEnd: false, axis: null };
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

  // ---- mozgatás ----
  /** A kurzor alatti végpont (a vele egybeeső végpontokkal együtt), vonal vagy kezdőpont; üres helyen az egész pálya. */
  private grabAt(all = false): Drag | null {
    if (!this.mouse) return null;
    const ends = this.level.segs.flatMap((s) => [s.a, s.b]);
    let best = SNAP_PX, end: Vec | null = null;
    for (const e of ends) { const d = this.pxDist(e, this.mouse); if (d < best) { best = d; end = e; } }
    const with_ = (ps: Vec[]) => ends.filter((e) => ps.some((p) => this.pxDist(e, p) < 1));
    const mk = (pts: Vec[], isEnd: boolean, anchor: Vec | null = null): Drag =>
      ({ pts, orig: pts.map((p) => ({ ...p })), grab: { ...(isEnd ? pts[0] : this.mouse!) }, end: isEnd, anchor, moved: false });
    if (end) {
      const pts = with_([end]);
      // Egyetlen vonal vége: a másik vége a vízszintes/függőleges igazítás alapja
      const own = this.level.segs.filter((s) => pts.includes(s.a) || pts.includes(s.b));
      return mk([end, ...pts.filter((p) => p !== end)], true, own.length === 1 ? (pts.includes(own[0].a) ? own[0].b : own[0].a) : null);
    }
    const h = this.hitTest();
    if (!h) return all ? { ...mk([...ends, ...this.level.spawns], false), all } : null;
    if (h.kind === 'spawn') return mk([this.level.spawns[h.index]], false);
    const g = this.level.segs[h.index];
    return mk(with_([g.a, g.b]), false);   // a hozzá kapcsolódó vonalak vége is vele megy
  }

  private dragTo() {
    const d = this.drag!, m = this.mouse!;
    let tx = m.x, ty = m.y;
    if (d.end) {
      // Végpont: beugrik egy másik végpontra, vagy (Alt nélkül) vízszintesre/függőlegesre
      let best = SNAP_PX, snap: Vec | null = null;
      for (const g of this.level.segs) for (const e of [g.a, g.b]) {
        if (d.pts.includes(e)) continue;
        const dist = this.pxDist(e, m);
        if (dist < best) { best = dist; snap = e; }
      }
      if (snap) { tx = snap.x; ty = snap.y; } else if (d.anchor && !this.alt) {
        const dx = (tx - d.anchor.x) * innerWidth, dy = (ty - d.anchor.y) * innerHeight;
        const deg = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
        if (this.shift ? Math.abs(dx) >= Math.abs(dy) : deg < AXIS_DEG) ty = d.anchor.y;
        else if (this.shift || deg > 90 - AXIS_DEG) tx = d.anchor.x;
      }
    }
    // Egy elem a pálya szélén belül marad (az egész pálya eltolásánál nincs korlát)
    const xs = d.orig.map((p) => p.x), ys = d.orig.map((p) => p.y);
    let dx = tx - d.grab.x, dy = ty - d.grab.y;
    if (!d.all) {
      dx = Math.min(1 - Math.max(...xs), Math.max(-Math.min(...xs), dx));
      dy = Math.min(1 - Math.max(...ys), Math.max(-Math.min(...ys), dy));
    }
    if (!d.moved) {
      if (this.pxDist({ x: d.grab.x + dx, y: d.grab.y + dy }, d.grab) < 3) return;
      d.moved = true;
      this.undoStack.push(JSON.stringify(this.level));   // az egész húzás egy visszavonási lépés
      if (this.undoStack.length > 200) this.undoStack.shift();
    }
    d.pts.forEach((p, i) => { p.x = d.orig[i].x + dx; p.y = d.orig[i].y + dy; });
    // Ugródeszka vízszintes marad: a másik vége követi magasságban
    for (const g of this.level.segs) if (g.kind === 'spring') {
      if (d.pts.includes(g.a) && !d.pts.includes(g.b)) g.b.y = g.a.y;
      else if (d.pts.includes(g.b) && !d.pts.includes(g.a)) g.a.y = g.b.y;
    }
  }

  /** Behangolás: a kurzorhoz legközelebbi pont sorszáma, vagy -1. */
  private fitAt() {
    let best = SNAP_PX * 2, at = -1;
    if (this.mouse) points(this.level).forEach((p, i) => { const d = this.pxDist(p, this.mouse!); if (d < best) { best = d; at = i; } });
    return at;
  }

  private grabFit() {
    const i = this.fitAt();
    if (i < 0) return;
    this.undoStack.push(JSON.stringify(this.level));
    this.fit ??= { base: parseLevel(JSON.stringify(this.level)), pins: [], drag: -1 };
    // Ugyanoda eső pontok (két vonal közös sarka) egy pontnak számítanak
    const all = points(this.fit.base), k = this.fit.pins.findIndex((p) => this.pxDist(all[p.i], all[i]) < 1);
    this.fit.drag = k >= 0 ? k : this.fit.pins.push({ i, to: { ...points(this.level)[i] } }) - 1;
  }

  private endDrag() {
    if (this.fit && this.fit.drag >= 0) { this.fit.drag = -1; saveCurrent(this.level); }
    if (!this.drag) return;
    if (this.drag.moved) saveCurrent(this.level);
    this.drag = null;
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
    this.fit = null;
    this.pending = null;
    this.drag = null;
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
      case 'move': this.drag = this.grabAt(true); break;
      case 'fit': this.grabFit(); break;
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
    this.change(() => { this.level.charSize = Math.min(0.3, Math.max(0.02, this.level.charSize * f)); if (this.fit) this.fit.base.charSize *= f; });
  }

  private onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'Shift') this.shift = true;
    const tools: Record<string, Tool> = { Digit1: 'solid', Digit2: 'oneway', Digit3: 'spawn', Digit4: 'erase', Digit5: 'spring', Digit6: 'move', Digit7: 'fit' };
    if (tools[e.code]) this.setTool(tools[e.code]);
    else if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); this.undo(); }
    else if (e.code === 'Escape' && this.pending) { this.pending = null; e.preventDefault(); }   // a félkész vonalat dobja el, nem lép ki
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.resize(1 / 1.08);
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.resize(1.08);
    else if (e.code === 'KeyH') document.body.classList.toggle('hidePanel');
    else if (e.code === 'KeyG') this.generate();
    else if (this.tool === 'move' && e.code.startsWith('Arrow')) {
      // Nyilak: az egész pálya finom eltolása (1 képpont, Shift: 10)
      e.preventDefault();
      const px = e.shiftKey ? 10 : 1;
      const dx = e.code === 'ArrowLeft' ? -px : e.code === 'ArrowRight' ? px : 0, dy = e.code === 'ArrowUp' ? -px : e.code === 'ArrowDown' ? px : 0;
      this.change(() => {
        for (const p of [...this.level.segs.flatMap((g) => [g.a, g.b]), ...this.level.spawns]) { p.x += dx / innerWidth; p.y += dy / innerHeight; }
      });
    }
  }

  private setTool(t: Tool) {
    this.tool = t;
    this.pending = null;
    this.endDrag();
    this.fit = null;
    document.body.classList.toggle('fitting', t === 'fit');
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  }

  /** Véletlen platformok a kézzel rajzolt vonalak köré (az előző generáltakat lecseréli). */
  generate() {
    this.pending = null;
    this.change(() => { this.level = generateLevel(this.level, innerWidth / innerHeight); });
  }

  /** Mentett pálya megnyitása, vagy új (üres) pálya. */
  open(name: string | null, fit = false) {
    this.setTool(fit ? 'fit' : 'solid');
    const l = name ? loadNamed(name) : null;
    this.name = l ? name : null;
    this.level = l ?? { ...emptyLevel(), charSize: this.level.charSize };
    this.undoStack = [];
    this.pending = null;
    this.drag = null;
    saveCurrent(this.level);
    this.opened = JSON.stringify(this.level);
    $<HTMLInputElement>('levelName').value = this.name ?? '';
  }

  /** Vissza mentés nélkül; ha változott a pálya, előbb rákérdez. */
  back() {
    if (JSON.stringify(this.level) !== this.opened && !confirm('Mentés nélkül lépsz ki? A változtatások elvesznek.')) return;
    this.onBack();
  }

  /** Mentés a beírt néven (átnevezésnél a régi név törlődik), majd tovább. Üres pályát nem ment. */
  done() {
    const input = $<HTMLInputElement>('levelName');
    if (!this.level.segs.length) { this.onDone(this.name ?? ''); return; }
    let name = input.value.trim();
    if (!name) {
      const all = listSaved();
      let i = all.length + 1;
      while (all.includes(`Pálya ${i}`)) i++;
      name = prompt('Mi legyen a pálya neve?', `Pálya ${i}`)?.trim() ?? '';
      if (!name) return;
    }
    if (name !== this.name && listSaved().includes(name) && !confirm(`Már van „${name}” nevű pálya. Felülírjam?`)) return;
    saveNamed(name, this.level);
    if (this.name && this.name !== name) deleteNamed(this.name);
    this.name = name;
    input.value = name;
    this.onDone(name);
  }

  private wireToolbar() {
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) =>
      b.addEventListener('click', () => this.setTool(b.dataset.tool as Tool)));
    $('sizeDown').onclick = () => this.resize(1 / 1.08);
    $('sizeUp').onclick = () => this.resize(1.08);
    $('undo').onclick = () => this.undo();
    $('generate').onclick = () => this.generate();
    $('clear').onclick = () => {
      if (confirm('Biztosan törlöd a teljes pályát?')) this.change(() => { this.level = { ...emptyLevel(), charSize: this.level.charSize }; });
    };
    $('done').onclick = () => this.done();
    $('editBack').onclick = () => this.back();
    $('levelName').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.done(); });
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
        if (!$<HTMLInputElement>('levelName').value.trim()) $<HTMLInputElement>('levelName').value = f.name.replace(/\.json$/i, '');
      } catch (err) { alert(`Nem sikerült betölteni: ${(err as Error).message}`); }
    };
    // Gombnyomás után ne a gombon maradjon a fókusz (Szóköz/Enter ne kattintsa újra)
    document.querySelectorAll('#toolbar button').forEach((b) => b.addEventListener('click', () => (b as HTMLElement).blur()));
  }

  private checkReach(cw: number, ch: number) {
    const key = `${cw}x${ch}:${JSON.stringify(this.level)}`;
    if (key !== this.reachKey) { this.reachKey = key; this.reach = null; this.reachAt = performance.now() + 300; return; }
    if (!this.reach && performance.now() >= this.reachAt) this.reach = reachProblems(new World(this.level, cw, ch));
  }

  /** Piros jelzés azokon a platformokon, amelyek nem kapcsolódnak a pálya fő részéhez. */
  private drawReach(ctx: CanvasRenderingContext2D, cw: number, ch: number, dpr: number) {
    if (!this.reach) return;
    ctx.font = `bold ${Math.round(14 * dpr)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (const [i, why] of this.reach) {
      const g = this.level.segs[i];
      ctx.strokeStyle = ctx.fillStyle = '#ff3030';
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 14 * dpr;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(g.a.x * cw, g.a.y * ch); ctx.lineTo(g.b.x * cw, g.b.y * ch); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillText(`⚠ ${REACH_TEXT[why]}`, ((g.a.x + g.b.x) / 2) * cw, Math.min(g.a.y, g.b.y) * ch + 26 * dpr);
    }
    const walk = this.level.segs.filter((g) => Math.abs(g.b.x - g.a.x) * cw / (Math.hypot((g.b.x - g.a.x) * cw, (g.b.y - g.a.y) * ch) || 1) >= WALK_NY).length;
    if (walk >= 2) {
      ctx.textAlign = 'left';
      ctx.fillStyle = this.reach.size ? '#ff6060' : '#7dff5a';
      ctx.fillText(this.reach.size
        ? '⚠ Nem minden platform érhető el. Segíthet egy köztes polc, vagy a nagyobb karakter (+), mert az nagyobbat ugrik.'
        : '✓ Minden platform elérhető', 12 * dpr, ch - 14 * dpr);
    }
    ctx.textAlign = 'start';
  }

  // ---- rajzolás ----
  draw(ctx: CanvasRenderingContext2D) {
    const cw = this.canvas.width, ch = this.canvas.height, dpr = cw / innerWidth;
    const X = (v: Vec) => [v.x * cw, v.y * ch] as const;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);
    const eraseHi = this.tool === 'erase' ? this.hitTest() : null;
    // Mozgatás: a megfogható (vagy épp húzott) pontok sárgán
    const moveHi = this.tool === 'move' ? (this.drag ?? this.grabAt())?.pts ?? null : null;
    this.checkReach(cw, ch);
    this.drawReach(ctx, cw, ch, dpr);

    ctx.lineCap = 'round';
    this.level.segs.forEach((s, i) => {
      const dx = (s.b.x - s.a.x) * cw, dy = (s.b.y - s.a.y) * ch;
      const walkable = Math.abs(dx) / (Math.hypot(dx, dy) || 1) >= WALK_NY;
      if (s.kind === 'spring' && !(eraseHi?.kind === 'seg' && eraseHi.index === i)) {
        drawSpring(ctx, ...X(s.a), ...X(s.b), this.level.charSize * ch);
        return;
      }
      const color = eraseHi?.kind === 'seg' && eraseHi.index === i ? '#ff3030'
        : s.kind === 'oneway' ? ONEWAY_COLOR : walkable ? '#ffffff' : '#ff9b2f';
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = 3 * dpr;
      ctx.setLineDash(s.kind === 'oneway' ? [10 * dpr, 7 * dpr] : []);
      ctx.beginPath(); ctx.moveTo(...X(s.a)); ctx.lineTo(...X(s.b)); ctx.stroke();
      for (const e of [s.a, s.b]) { ctx.beginPath(); ctx.arc(...X(e), 4 * dpr, 0, Math.PI * 2); ctx.fill(); }
    });
    ctx.setLineDash([]);
    if (moveHi) {
      ctx.fillStyle = ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = 6 * dpr;
      for (const g of this.level.segs) if (moveHi.includes(g.a) && moveHi.includes(g.b)) {
        ctx.beginPath(); ctx.moveTo(...X(g.a)); ctx.lineTo(...X(g.b)); ctx.stroke();
      }
      for (const p of moveHi) { ctx.beginPath(); ctx.arc(...X(p), 7 * dpr, 0, Math.PI * 2); ctx.fill(); }
    }

    const s = this.level.charSize * ch;
    const idle = IDLE;
    this.level.spawns.forEach((p, i) => {
      const hi = eraseHi?.kind === 'spawn' && eraseHi.index === i;
      drawFigure(ctx, p.x * cw, p.y * ch, s, hi ? '#ff3030' : '#3bff6a', idle, 0.8);
    });

    if (this.tool === 'fit') {
      // A már helyre húzott pontok zöld karikával, a megfogható sárgával
      const all = points(this.level), at = this.fit && this.fit.drag >= 0 ? this.fit.pins[this.fit.drag].i : this.fitAt();
      const ring = (p: Vec, c: string, r: number) => { ctx.strokeStyle = c; ctx.lineWidth = 3 * dpr; ctx.beginPath(); ctx.arc(...X(p), r * dpr, 0, Math.PI * 2); ctx.stroke(); };
      for (const p of this.fit?.pins ?? []) ring(all[p.i], '#7dff5a', 11);
      if (at >= 0) ring(all[at], '#ffd400', 16);
    }
    const sp = this.snapped();
    if (!sp) return;
    if (this.tool === 'move' || this.tool === 'fit') {
      const [mx, my] = X(this.mouse!), r = 9 * dpr;
      ctx.strokeStyle = '#ffd400';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.moveTo(mx - r, my); ctx.lineTo(mx + r, my); ctx.moveTo(mx, my - r); ctx.lineTo(mx, my + r); ctx.stroke();
      return;
    }
    const toolColor = this.tool === 'oneway' ? ONEWAY_COLOR : this.tool === 'spring' ? SPRING_COLOR : this.tool === 'erase' ? '#ff3030' : '#ffffff';
    if (this.pending) {
      const [ax, ay] = X(this.pending), [bx, by] = X(sp.p);
      if (sp.axis) {
        // Pontosan vízszintes/függőleges: zöld segédvonal a kép széléig és felirat
        ctx.strokeStyle = '#7dff5a';
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1 * dpr;
        ctx.beginPath();
        if (sp.axis === 'h') { ctx.moveTo(0, ay); ctx.lineTo(cw, ay); } else { ctx.moveTo(ax, 0); ctx.lineTo(ax, ch); }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = sp.axis ? '#7dff5a' : toolColor;
      ctx.globalAlpha = sp.axis ? 1 : 0.7;
      ctx.lineWidth = (sp.axis ? 4 : 3) * dpr;
      ctx.setLineDash(this.tool === 'oneway' ? [10 * dpr, 7 * dpr] : sp.axis ? [] : [4 * dpr, 4 * dpr]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (this.tool === 'spring') drawSpring(ctx, ax, ay, bx, by, s);
      const deg = Math.round((Math.atan2(Math.abs(by - ay), Math.abs(bx - ax)) * 180) / Math.PI);
      const label = sp.axis === 'h' ? 'vízszintes ✓' : sp.axis === 'v' ? 'függőleges ✓' : `${deg}°${deg > 35 ? ' – fal, nem lehet rajta állni' : ''}`;
      ctx.font = `bold ${Math.round(15 * dpr)}px system-ui, sans-serif`;
      ctx.fillStyle = sp.axis ? '#7dff5a' : '#ccc';
      ctx.fillText(label, bx + 14 * dpr, by - 12 * dpr);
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
