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

/** A menügombok attól, aki irányít; any: bármelyik kontroller X-e vagy OPTIONS-a. */
export interface MenuPress { dx: number; dy: number; ok: boolean; back: boolean; start: boolean; edit: boolean; any: boolean }

/**
 * A kontrollerek menügombjai: csak a lenyomás pillanata számít; nyomva tartott irány ismétel.
 * A prev minden forrásra frissül, így aki épp most kapott irányítást, annak a régi lenyomása nem számít.
 */
export class Pad {
  private prev = new Map<InputSource, Controls>();
  private dir = '';
  private next = 0;
  constructor(private sources: InputSource[]) {}

  reset() { for (const s of this.sources) this.prev.set(s, s.read()); this.dir = ''; }

  /** chief: egyedül ő irányít; sides: a ◀ ▶ most is a menüé (csapatban lehet a saját kártyájáé). */
  read(chief: InputSource | null, sides: boolean): MenuPress {
    const m: MenuPress = { dx: 0, dy: 0, ok: false, back: false, start: false, edit: false, any: false }, now = performance.now();
    let dx = 0, dy = 0;
    for (const s of this.sources) {
      if (s.id.startsWith('kb')) continue;   // a billentyűzet a nyilakkal, Enterrel és Esc-kel lépked (main.ts)
      const c = s.read(), p = this.prev.get(s) ?? NO_CONTROLS, ok = okOf(c) && !okOf(p), start = c.start && !p.start;
      this.prev.set(s, c);
      if (ok || start) m.any = true;
      if (s !== chief) continue;
      m.ok = ok; m.start = start;
      m.back = c.back && !p.back;
      m.edit = c.drop && !p.drop;
      if (sides && Math.abs(c.moveX) > 0.5) dx = Math.sign(c.moveX);
      else if (c.up) dy = -1;
      else if (c.moveY > 0) dy = 1;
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
