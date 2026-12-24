import { type Controls, type InputSource, NO_CONTROLS, okOf } from './input';
import { sfx } from './sfx';

/**
 * Menü-kijelölés: a [data-nav] elemek között a kijelölés irány szerint (a képen legközelebbire) lép.
 * A [data-adj] elemen (beállítás-sor) a ◀ ▶ nem lép, hanem 'adjust' eseményt küld (detail: −1 / +1).
 */
export class Nav {
  el: HTMLElement | null = null;
  /** Ide kerül a kijelölés, ha a kijelölt elem eltűnik (pl. + Robot, ha betelt a létszám). */
  private home: HTMLElement | null = null;
  /** extra: a közös beállítás-sáv, felfelé lépve az is elérhető. */
  constructor(private root: HTMLElement, private onFocus?: (el: HTMLElement) => void, private extra?: HTMLElement) {
    // Egérrel rámutatva is oda kerül a kijelölés (a leírás is követi); csak valódi mozgásra,
    // hogy képernyőváltáskor az álló egér alatti gomb ne vegye el
    root.addEventListener('mousemove', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (t && t !== this.el && root.contains(t)) this.focus(t, false);
    });
  }

  items() { return [this.root, this.extra].flatMap((r) => (r ? [...r.querySelectorAll<HTMLElement>('[data-nav]')] : [])).filter((e) => e.offsetParent !== null); }

  focus(el: HTMLElement | null, scroll = true) {
    this.el?.classList.remove('focus');
    this.el = el;
    if (!el) return;
    el.classList.add('focus');
    if (scroll) el.scrollIntoView({ block: 'nearest' });
    this.onFocus?.(el);
  }

  /** Ha nincs (látható) kijelölés: a (legutóbb) megadottra, különben az elsőre. */
  ensure(pref = this.home) {
    this.home = pref;
    // Újrarajzolt elem (data-key): a kijelölés az új példányra kerül
    const key = this.el?.dataset.key;
    if (key && !this.el!.isConnected) this.focus(this.root.querySelector<HTMLElement>(`[data-key="${key}"]`), false);
    const items = this.items();
    if (!this.el || !items.includes(this.el)) this.focus(pref && items.includes(pref) ? pref : items[0] ?? null);
  }

  move(dx: number, dy: number) {
    this.ensure();
    const cur = this.el;
    if (!cur) return;
    if (dx && cur.dataset.adj !== undefined) { cur.dispatchEvent(new CustomEvent('adjust', { detail: dx })); sfx.blip(); return; }
    const r = cur.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    let best: HTMLElement | null = null, bs = Infinity;
    for (const e of this.items()) {
      if (e === cur) continue;
      const q = e.getBoundingClientRect();
      // Az irányban mért távolság (élek között) és az oldalirányú eltérés (középpontok között)
      const along = dx ? (dx > 0 ? q.left - r.right : r.left - q.right) : (dy > 0 ? q.top - r.bottom : r.top - q.bottom);
      const cx = q.left + q.width / 2, cy = q.top + q.height / 2;
      if ((dx ? (cx - x) * dx : (cy - y) * dy) <= 1 || along < -Math.min(r.width, r.height) / 2) continue;
      // Oldalra csak az egy sorban lévőkre (a sor végéről nem ugrik át másik sorba)
      if (dx && (q.bottom <= r.top || q.top >= r.bottom)) continue;
      const side = dx ? Math.abs(cy - y) : Math.abs(cx - x);
      // A legközelebbi sor/oszlop az első, azon belül a legkevésbé eltérő
      const sc = Math.max(0, along) * 3 + side;
      if (sc < bs) { bs = sc; best = e; }
    }
    if (best) { this.focus(best); sfx.blip(); }
  }

  /** X / Enter: a kijelölt elem (beállítás-soron: érték előre). */
  activate() {
    this.ensure();
    const el = this.el;
    if (!el) return;
    if (el.dataset.adj !== undefined) { el.dispatchEvent(new CustomEvent('adjust', { detail: 1 })); sfx.blip(); } else (el.querySelector<HTMLElement>('[data-ok]') ?? el).click();
  }
}

/** anyStart: bárki megnyomta az OPTIONS-t (szünet); a többi attól, akinél az irányítás van (by: ha most nyomott valamit). */
export interface MenuPress { dx: number; dy: number; ok: boolean; back: boolean; start: boolean; anyStart: boolean; edit: boolean; by: InputSource | null }

/**
 * A kontrollerek menügombjai: csak a lenyomás pillanata számít; nyomva tartott irány ismétel.
 * Bárki lépkedhet, de egyszerre csak egyvalaki: akié az utolsó gombnyomás, HOLD ideig másé nem számít (ne kavarjanak bele egymásnak).
 * A prev minden forrásra frissül, így aki épp most kapott irányítást, annak a régi lenyomása nem számít.
 */
const HOLD = 500;
const dirOf = (c: Controls): [number, number] => (Math.abs(c.moveX) > 0.5 ? [Math.sign(c.moveX), 0] : c.up ? [0, -1] : c.moveY > 0 ? [0, 1] : [0, 0]);
export class Pad {
  private holder: InputSource | null = null;
  private heldAt = -HOLD;
  private prev = new Map<InputSource, Controls>();
  private dir = '';
  private next = 0;
  constructor(private sources: InputSource[]) {}

  reset() { for (const s of this.sources) this.prev.set(s, s.read()); this.dir = ''; }

  /** own: akinek a ◀ ▶, a ○ és a △ most a saját dolga, nem a menüé (csapatváltás, kilépés a Játékosoknál). */
  read(allowed: (s: InputSource) => boolean, own: (s: InputSource) => boolean): MenuPress {
    const m: MenuPress = { dx: 0, dy: 0, ok: false, back: false, start: false, anyStart: false, edit: false, by: null }, now = performance.now();
    let dx = 0, dy = 0;
    if (this.holder && !allowed(this.holder)) this.holder = null;   // aki most nem lépkedhet, az mást se tartson fel
    for (const s of this.sources) {
      let c = s.read();
      const p = this.prev.get(s) ?? NO_CONTROLS;
      this.prev.set(s, c);
      if (own(s)) c = { ...c, moveX: 0, back: false, drop: false };
      if (c.start && !p.start) m.anyStart = true;
      if (!allowed(s)) continue;
      const d = dirOf(c), q = dirOf(p), start = c.start && !p.start;
      if (start || (okOf(c) && !okOf(p)) || (c.back && !p.back) || (c.drop && !p.drop) || ((d[0] || d[1]) && (d[0] !== q[0] || d[1] !== q[1]))) {
        if (this.holder && s !== this.holder && !start && now - this.heldAt < HOLD) continue;
        this.holder = m.by = s; this.heldAt = now;
      }
      if (s !== this.holder) continue;
      if (okOf(c) && !okOf(p)) m.ok = true;
      if (c.back && !p.back) m.back = true;
      if (c.start && !p.start) m.start = true;
      if (c.drop && !p.drop) m.edit = true;
      [dx, dy] = d;
    }
    const dir = dx || dy ? `${dx},${dy}` : '';
    if (dir && (dir !== this.dir || now >= this.next)) {
      m.dx = dx; m.dy = dy;
      this.next = now + (dir !== this.dir ? 450 : 160);
    }
    this.dir = dir;
    return m;
  }
}
