import { deleteNamed, lastLevelName, type Level, listSaved, loadNamed } from './level';
import { esc } from './lobby';
import { ONEWAY_COLOR, SPRING_COLOR } from './render';
import { sfx } from './sfx';

const $ = (id: string) => document.getElementById(id)!;
const KIND_COLOR = { solid: '#ffffff', oneway: ONEWAY_COLOR, spring: SPRING_COLOR } as const;

/**
 * Pályaválasztó: a mentett pályák kis előnézettel. Bármelyik pálya bármelyik játékhoz jó.
 * A kártyák [data-nav] elemek: a kijelölést a main.ts mozgatja, X / kattintás indít.
 */
export class LevelPicker {
  private names: string[] = [];
  private tuning = false;
  private sel = 0;

  constructor(
    private onPlay: (name: string, level: Level) => void,
    private onEdit: (name: string | null) => void,
    /** Új véletlen pálya a szerkesztőben. */
    private onGenerate: () => void,
    /** Indulhat-e a meccs; ha nem, az ok (kiírjuk). */
    private canPlay: () => string | null,
  ) {
    $('levelGrid').addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement, card = t.closest<HTMLElement>('[data-i]');
      if (!card) return;
      const i = +card.dataset.i!, name = this.names[i];
      if (name === undefined) { this.extra(i); return; }   // + Új pálya / 🎲
      if (t.closest('.edit')) this.onEdit(name);
      else if (t.closest('.del')) {
        if (confirm(`Biztosan törlöd a(z) „${name}” pályát?`)) { deleteNamed(name); this.enter(); }
      } else { this.sel = i; this.play(); }
    });
  }

  /** Behangoláshoz választunk (nem játékhoz): a kattintás a szerkesztőt nyitja. */
  enter(tuning = false) {
    this.tuning = tuning;
    $('levelsTitle').textContent = tuning ? '🎯 Melyik pályát hangoljuk be?' : 'Melyik pályán?';
    this.names = listSaved();
    const last = lastLevelName();
    this.sel = Math.max(0, last ? this.names.indexOf(last) : 0);
    this.render();
  }

  /** A legutóbb játszott pálya kártyája (ide kerül először a kijelölés). */
  initial() { return document.querySelector<HTMLElement>(`#levelGrid [data-i="${this.sel}"]`); }

  /** △: a kijelölt pálya szerkesztése. */
  edit(el: HTMLElement | null) {
    const name = this.names[+(el?.dataset.i ?? -1)];
    if (name !== undefined) this.onEdit(name);
  }

  /** Az utolsó két kártya: üres új pálya, vagy véletlen pálya. */
  private extra(i: number) { if (i === this.names.length) this.onEdit(null); else this.onGenerate(); }

  /** A kiválasztott pálya indítása (az utolsó két kártyán: szerkesztő). */
  private play() {
    const name = this.names[this.sel];
    if (name === undefined) { this.extra(this.sel); return; }
    const why = this.canPlay();
    if (why) { $('levelsMsg').textContent = why; sfx.blip(); return; }
    const l = loadNamed(name);
    if (l) this.onPlay(name, l);
  }

  private render() {
    const grid = $('levelGrid');
    $('levelsMsg').textContent = '';
    grid.innerHTML = this.names.map((n, i) =>
      `<div class="lv" data-i="${i}" data-nav><canvas width="320" height="180"></canvas><div class="nm">${esc(n)}</div>`
      + '<button class="edit" title="Szerkesztés">✎</button><button class="del" title="Törlés">🗑</button></div>').join('')
      + `<div class="lv new" data-i="${this.names.length}" data-nav><div class="plus">+</div><div class="nm">Új pálya</div></div>`
      + `<div class="lv new" data-i="${this.names.length + 1}" data-nav><div class="plus">🎲</div><div class="nm">Véletlen pálya</div></div>`;
    grid.querySelectorAll('canvas').forEach((cv, i) => {
      const l = loadNamed(this.names[i]);
      if (l) drawThumb(cv, l);
    });
    $('levelsHint').textContent = this.tuning ? '◀ ▶ ▲ ▼: választás · X vagy kattintás: behangolás · ○ vagy Esc: vissza' : this.names.length
      ? '◀ ▶ ▲ ▼: választás · X vagy kattintás: indítás · △ vagy ✎: szerkesztés · ○ vagy Esc: vissza'
      : 'Még nincs pálya: rajzolj egyet a falon lévő bútorokra, vagy kérj egy véletlent (🎲)!';
  }
}

/** Kis előnézet a pályáról. */
function drawThumb(cv: HTMLCanvasElement, l: Level) {
  const c = cv.getContext('2d')!, W = cv.width, H = cv.height;
  c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  c.lineCap = 'round'; c.lineWidth = 3;
  for (const s of l.segs) {
    c.strokeStyle = KIND_COLOR[s.kind];
    c.beginPath(); c.moveTo(s.a.x * W, s.a.y * H); c.lineTo(s.b.x * W, s.b.y * H); c.stroke();
  }
  c.fillStyle = '#3ddc84';
  for (const p of l.spawns) { c.beginPath(); c.arc(p.x * W, p.y * H - 6, 4, 0, Math.PI * 2); c.fill(); }
}
