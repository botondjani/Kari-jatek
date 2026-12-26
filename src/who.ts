import { type Controls, dirOf, type InputSource, NO_CONTROLS, okOf } from './input';
import { faceUp } from './faces';
import { COLORS, esc, HUE_NAMES, HUES, type Lobby, nameOf, PEOPLE } from './lobby';
import { drawFigure, IDLE } from './render';
import { sfx } from './sfx';

const box = document.getElementById('who')!;
/** Ennyi tétlenség után bezárul, hogy egy letett kontroller ne tartsa fel a többieket (ezredmásodperc). */
const IDLE_MS = 20000;
/** Az utolsó csempe: „Csak nézem” (kilép; ha senki sem játszik, csak a robotok). */
const QUIT = PEOPLE.length;
const isKb = (s: InputSource) => s.id.startsWith('kb');
/** A kontroller jele: a sorszáma, telefonnál és billentyűzetnél ikon. */
const mark = (s: InputSource) => s.id.startsWith('gp') ? `🎮 ${+s.id.slice(2) + 1}` : isKb(s) ? '⌨' : '📱';

/** Egy figura egy kis vásznon (választócsempe, játékoskártya); dance: hanyadik táncot járja, különben áll. */
export function portrait(cv: HTMLCanvasElement, name: string, color: string, t: number, dance = -1, robot = false) {
  const dpr = devicePixelRatio || 1, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr), c = cv.getContext('2d')!;
  if (!W || !H) return;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  c.clearRect(0, 0, W, H);
  const s = H * (faceUp(name) ? 0.56 : 0.66);
  drawFigure(c, W / 2, H * 0.94, s, color, { ...IDLE, t, face: name, facing: dance < 0 ? 1 : 0, ...(dance < 0 ? {} : { dance: { kind: dance, t, side: 1 } }) }, 1, true, robot);
}

/**
 * „Ki használja ezt a kontrollert?” – mint a konzolokon: az új (vagy újra bekapcsolt) kontroller első X-ére kiválasztja,
 * ki van nála és milyen színű (▲ ▼, a szabadokból), és az övé marad, amíg ki nem kapcsol. Egyszerre többen is választhatnak, mindenki a saját jelével.
 */
export class WhoBox {
  private at = new Map<InputSource, { i: number; t: number; hue?: number }>();
  private prev = new Map<InputSource, Controls>();
  private html = '';
  /** Csak a lekapcsolódott játékosok helyére lehet ülni (meccs vagy kupa közben). */
  private only = false;
  constructor(private sources: InputSource[], private lobby: Lobby) {}

  get open() { return this.at.size > 0; }
  close() { this.at.clear(); this.render(); }

  /** Kinyitás ennek a kontrollernek; ha nincs kit választania, nem nyílik ki. */
  ask(s: InputSource) {
    const l = this.lobby, now = l.entryOf(s)?.who, order = [now, l.lost[0]?.who, l.lastWho(s), ...PEOPLE.keys()], i = order.find((w) => w !== undefined && this.free(s, w));
    if (i === undefined || (now === undefined && l.full && !l.lost.length)) { sfx.blip(); return; }
    this.at.set(s, { i, t: performance.now() });
    s.rumble?.(0.3, 0.3, 100);
    sfx.blip();
  }

  private free(s: InputSource, w: number) {
    if (w === QUIT) return !this.only;
    const e = this.lobby.roster.find((x) => x.who === w);
    return e ? e.src === s && !e.lost || (e.lost && s.id.startsWith('gp')) : !this.only;
  }
  private turn(s: InputSource, d: number) {
    const k = this.at.get(s)!;
    k.hue = undefined;
    for (let n = 0; n <= QUIT; n++) { k.i = (k.i + d + QUIT + 1) % (QUIT + 1); if (this.free(s, k.i)) return; }
    this.at.delete(s);
  }

  /** Egy lépés. ok: most lehet-e belépni; kb: a billentyűzet is beléphet-e; back: a néző △-re beszállhat-e.
   *  Igaz, amíg nyitva van (a menü addig áll). */
  step(ok: boolean, only: boolean, kb: boolean, back: boolean) {
    this.only = only;
    const now = performance.now();
    for (const s of this.sources) {
      const c = s.read(), p = this.prev.get(s) ?? NO_CONTROLS, k = this.at.get(s), x = okOf(c) && !okOf(p);
      this.prev.set(s, c);
      if (!k) { if (ok && (this.lobby.watchers.has(s) ? back && c.drop && !p.drop : x && !this.lobby.entryOf(s)) && (kb || !isKb(s))) this.ask(s); continue; }
      const [dx, dy] = dirOf(c), was = dirOf(p), d = dx === was[0] ? 0 : dx, v = dy === was[1] ? 0 : dy;
      if (x) {
        this.at.delete(s);
        if (k.i === QUIT) this.lobby.sitOut(s); else this.lobby.bind(s, k.i, k.hue);
        // Aki ugyanezen a néven állt, a következő szabadra lép
        for (const [o, q] of this.at) if (!this.lobby.entryOf(o) && this.lobby.full && !this.lobby.lost.length) this.at.delete(o); else if (!this.free(o, q.i)) this.turn(o, 1);
      } else if (!ok || (c.back && !p.back) || s.connected === false || now - k.t > IDLE_MS) this.at.delete(s);
      else if (d) { this.turn(s, d); k.t = now; sfx.blip(); }
      else if (v && k.i !== QUIT) { k.hue = this.lobby.nextHue(s, k.i, this.hue(s), v); k.t = now; sfx.blip(); }
    }
    this.render();
    return this.open;
  }

  /** A kijelölt játékos színe (ha a választottat közben más elvitte, egy másik). */
  private hue(s: InputSource) { const k = this.at.get(s)!, l = this.lobby; return k.hue !== undefined && !l.held(s, k.i, k.hue) ? k.hue : l.hueFor(s, k.i); }
  /** Egy csempe színe: aki épp rajta áll, annak a választása, különben az eddigi. */
  private color(w: number) {
    const s = [...this.at].find(([, k]) => k.i === w)?.[0], h = s ? this.hue(s) : this.lobby.roster.find((e) => e.who === w)?.hue;
    return w === QUIT ? '#ddd' : h !== undefined ? HUES[h] : COLORS[w] ?? '#ddd';
  }

  private render() {
    const on = [...this.at], l = this.lobby;
    const tile = (w: number) => {
      const here = on.filter(([, k]) => k.i === w), e = l.roster.find((x) => x.who === w), taken = w !== QUIT && !on.some(([s]) => this.free(s, w));
      return `<div class="tile${here.length ? ' sel' : ''}${taken ? ' taken' : ''}" style="--c:${this.color(w)}">${w === QUIT ? '<span class="quit">👀</span><b>Csak nézem</b>' : `<canvas data-who="${w}"></canvas><b>${esc(nameOf(w))}</b>`}`
        + `<small>${here.length ? here.map(([s]) => mark(s)).join(' ') : e && taken ? 'már játszik' : ''}</small>${here.length && w !== QUIT ? `<i>▲ ${HUE_NAMES[this.hue(here[0][0])]} ▼</i>` : ''}</div>`;
    };
    const html = !on.length ? '' : `<div class="panel"><h2>${on.length > 1 ? 'Ki melyik kontrollert használja?' : l.entryOf(on[0][0]) ? 'Ki játsszon ezzel a kontrollerrel?' : 'Ki használja ezt a kontrollert?'}</h2>`
      + `<div class="tiles">${[...PEOPLE.keys()].map(tile).join('')}${this.only ? '' : tile(QUIT)}</div><div class="hint">◀ ▶: ki vagy · ▲ ▼: szín · X: ez vagyok én · ○: mégse</div></div>`;
    if (html === this.html) return;
    this.html = box.innerHTML = html;
    box.hidden = !on.length;
  }

  draw(t: number) {
    if (this.open) box.querySelectorAll<HTMLCanvasElement>('[data-who]').forEach((cv) => { const w = +cv.dataset.who!; portrait(cv, nameOf(w), this.color(w), t, cv.parentElement!.classList.contains('sel') ? 0 : -1); });
  }
}
