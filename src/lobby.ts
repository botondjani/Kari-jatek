import { type Controls, type InputSource, NO_CONTROLS } from './input';
import { sfx } from './sfx';

export type Mode = 'ffa' | 'team';
export type GameKind = 'practice' | 'survive' | 'kills' | 'koth' | 'ctf' | 'snow' | 'duel' | 'brawl' | 'horde' | 'flagdef' | 'zonedef' | 'stars' | 'potato' | 'hoops';
export type Diff = 'easy' | 'normal' | 'hard';
/** A robotok nehézsége (együttműködős játékokban). */
export const DIFFS: Record<Diff, string> = { easy: 'Könnyű', normal: 'Közepes', hard: 'Nehéz' };
const DIFF_KINDS = Object.keys(DIFFS) as Diff[];
export interface Settings {
  mode: Mode; game: GameKind; lives: number;
  /** Vegyes: minden kör más játék, véletlen sorrendben (a game akkor a soron következő). */
  mix?: boolean;
  /** perc, 0 = nincs időkorlát */ time: number;
  /** Láva: ennyi perc után kezd emelkedni (0: rögtön), -1: nincs. Bármelyik játékhoz (a gyakorláson kívül). */
  lava: number;
  /** Bekapcsolt káosz-kapcsolók. */
  chaos: ChaosKind[];
  /** Baráti tűz: a csapattársat és saját magát is eltalálhatja (lövés, robbanás). */
  ff: boolean;
  /** Pontos játékoknál a cél (kiütés, másodperc, zászló), játékonként megjegyezve. */
  goals: Partial<Record<GameKind, number>>;
  /** A robotok nehézsége (együttműködős játékokban). */
  diff: Diff;
}

/** A játékok: életes (utolsó túlélő) vagy pontos (goal: a cél lehetséges értékei). */
/** coop: együtt a robotok ellen (mindenki egy csapatban, egymást nem sebzik). */
export const GAMES: Record<GameKind, { name: string; desc: string; goal?: { values: number[]; def: number; unit: string }; coop?: true; skill?: true; ffaOnly?: true }> = {
  practice: { name: 'Gyakorlás', desc: 'Nem lehet kiesni. A figurád fölött a következő feladat: így megtanuljátok az irányítást.' },
  survive: { name: 'Utolsó túlélő', desc: 'Akinek utoljára marad élete, nyer. Az utolsó percben szűkül a pálya.' },
  kills: { name: 'Kiütésgyűjtés', desc: 'Végtelen élet: aki (vagy akinek a csapata) előbb eléri a kiütéscélt, nyer.', goal: { values: [5, 10, 15, 20, 30], def: 10, unit: 'kiütés' } },
  koth: { name: 'Király a dombon', desc: 'Állj egyedül a világító zónában: minden másodperc egy pont. A zóna időnként odébb ugrik.', goal: { values: [20, 30, 45, 60, 90], def: 30, unit: 'mp' } },
  ctf: { name: 'Zászlórablás', desc: 'Lopd el az ellenfél zászlaját, és vidd haza a sajátodhoz! Csak akkor számít, ha a tiéd otthon van.', goal: { values: [1, 2, 3, 5], def: 3, unit: 'zászló' } },
  snow: { name: 'Hógolyócsata', desc: 'Mindenkinél hógolyó, más fegyver nincs: lökd le a többieket a pályáról!' },
  duel: { name: 'Kardpárbaj', desc: 'Mindenkinél kard, ami nem törik el, láda nincs. Akinek utoljára marad élete, nyer.' },
  brawl: { name: 'Lökdösődés', desc: 'Nincs fegyver, csak lökés (○) és becsúszás (□): lökd le a többieket a pályáról!' },
  stars: { name: '⭐ Csillagvadászat', desc: 'Kapd el a csillagot! Aki elsőként megérinti, pontot kap, és máshol jelenik meg egy új (előtte felvillan a helye). Minden 5. arany: 3 pont. Fegyver nincs, lökni és becsúszni lehet.', goal: { values: [5, 10, 15, 20, 30], def: 10, unit: 'pont' }, skill: true },
  potato: { name: '🥔 Forró krumpli', desc: 'Akinél ketyeg a bomba, érintéssel adja tovább (és gyorsabban fut)! Akinél felrobban, életet veszít; a leesés itt nem számít. Aki utoljára marad, nyer.', skill: true, ffaOnly: true },
  hoops: { name: '🏀 Kosárlabda', desc: 'Kapd fel a labdát, és dobd a palánkba (○: dobás, jobb karral célozva, különben a palánk felé)! Kosár 1, zsákolás (felülről beleugrani) 2 pont. Meglökve vagy elgáncsolva elejted. Csapatban mindkét csapatnak saját palánkja van.', goal: { values: [3, 5, 7, 10, 15], def: 7, unit: 'pont' }, skill: true },
  horde: { name: '🤖 Hordák', desc: 'Együtt a robotok ellen! Hullámokban jönnek, egyre többen. Aki kiesett, azt a társa feléleszti, ha mellé áll. Meddig bírjátok?', coop: true },
  flagdef: { name: '🚩 Zászlóvédés', desc: 'Védjétek együtt a zászlót a robotoktól, amíg le nem jár az idő! A vivő lassabb: ha leütitek, leesik: érintsétek meg, és hazakerül. Ha háromszor elviszik a kapujukba, vesztettetek.', coop: true },
  zonedef: { name: '🛡️ Területvédés', desc: 'Tartsátok meg a világító zónát, amíg le nem jár az idő! Ha csak robot áll benne, nekik megy az idő: ha összesen 30 mp-ig az övék, vesztettetek.', coop: true },
};
export const GAME_KINDS = Object.keys(GAMES) as GameKind[];

export type ChaosKind = 'moon' | 'ice' | 'bighead' | 'tiny' | 'events';
/** Káosz-kapcsolók: bármelyik játékhoz, akár több is egyszerre. */
export const CHAOS: Record<ChaosKind, { name: string; desc: string }> = {
  moon: { name: '🌙 Hold', desc: 'Kis gravitáció: óriási ugrások, lassú esés' },
  ice: { name: '🧊 Jég', desc: 'Minden csúszik, nehéz megállni' },
  bighead: { name: '🎈 Óriásfej', desc: 'Hatalmas fej: könnyebb eltalálni' },
  tiny: { name: '🐭 Törpék', desc: 'Mindenki kicsi: nehezebb eltalálni' },
  events: { name: '🎲 Események', desc: 'Bő percenként valami történik: földrengés, fegyvereső, holdugrás, jégpálya' },
};
export const CHAOS_KINDS = Object.keys(CHAOS) as ChaosKind[];
/** A Vegyesben sorra kerülő játékok (a gyakorlás nem). */
const MIX_KINDS = GAME_KINDS.filter((k) => k !== 'practice' && !GAMES[k].coop);
/** Együttműködős játék megy-e (Vegyesben sosem). */
export const isCoop = (s: Settings) => !s.mix && !!GAMES[s.game].coop;
/** Védekezős játékban időkorlát nélkül nincs értelme: ilyenkor 3 perc. */
export const coopTime = (s: Settings) => s.time || 3;
/** A beállított cél (pontos játékoknál), különben Infinity. */
export function goalOf(s: Settings) {
  const g = GAMES[s.game].goal;
  return g ? s.goals[s.game] ?? g.def : Infinity;
}

export const COLORS = ['#ff3b3b', '#3b8bff', '#3bff6a', '#ffd23b'];
export const TEAM_NAMES = ['Piros', 'Kék', 'Zöld', 'Sárga'];
export const MAX_PLAYERS = 4;
const TIMES = [0, 3, 5, 7, 10];
export const LAVA_STEPS = [-1, 0, 1, 2, 3, 5];
/** A láva beállítása szövegesen. */
export const lavaText = (m: number) => m < 0 ? 'nincs' : m === 0 ? 'rögtön' : `${m} perc után`;
const SETTINGS_KEY = 'kari.settings';

export interface Entry { src: InputSource; slot: number; team: number; name: string; color: string }

/** HTML-be írt szöveg (pl. játékosnév) biztonságosan. */
export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A játékosok neve színenként (helyenként); üresen „1. játékos”. */
const NAMES_KEY = 'kari.names';
const names: string[] = (() => { try { const n = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '[]'); return Array.isArray(n) ? n : []; } catch { return []; } })();
export const nameOf = (slot: number) => names[slot]?.trim() || `${slot + 1}. játékos`;

/** Esti összesítés: ki hányszor nyert (a böngészőfül bezárásáig megmarad). */
const WINS_KEY = 'kari.wins';
export const wins: Record<string, number> = (() => { try { return JSON.parse(sessionStorage.getItem(WINS_KEY) ?? '{}'); } catch { return {}; } })();
export function addWins(names: string[]) {
  for (const n of names) wins[n] = (wins[n] ?? 0) + 1;
  sessionStorage.setItem(WINS_KEY, JSON.stringify(wins));
}

function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '');
    if ((s.mode === 'ffa' || s.mode === 'team') && s.lives >= 1 && s.lives <= 9 && TIMES.includes(s.time)) {
      // A régi külön „Láva” játék: utolsó túlélő rögtön induló lávával
      const lava = s.game === 'lava' ? 0 : LAVA_STEPS.includes(s.lava) ? s.lava : -1;
      const chaos = Array.isArray(s.chaos) ? CHAOS_KINDS.filter((k) => s.chaos.includes(k)) : [];
      return { ...s, game: GAME_KINDS.includes(s.game) ? s.game : 'survive', goals: s.goals ?? {}, lava, chaos, ff: s.ff !== false, diff: DIFF_KINDS.includes(s.diff) ? s.diff : 'normal' };
    }
  } catch { /* alapértékek */ }
  return { mode: 'ffa', game: 'survive', lives: 3, time: 5, goals: {}, lava: -1, chaos: [], ff: true, diff: 'normal' };
}

/** Színkeverés fehérrel (a csapattársak árnyalatai). */
function tint(hex: string, t: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const $ = (id: string) => document.getElementById(id)!;
/** Telefonos játékos jele a kártyán; ha épp nincs kapcsolat, áthúzva. */
const phoneMark = (s: InputSource) => s.id.startsWith('phone-') ? `<span class="${s.connected === false ? 'ph lost' : 'ph'}">📱</span> ` : '';

/**
 * Lobbi: X-szel csatlakozás, ◀ ▶ csapatváltás, ○ kilépés, Options indítás.
 * A beállításokat (mód, életek, idő) a laptopon egérrel lehet állítani.
 */
export class Lobby {
  settings = loadSettings();
  roster: Entry[] = [];
  private prev = new Map<InputSource, Controls>();
  private message = '';
  private dirty = true;
  /** Már kirajzolt kártyák: csak az újonnan csatlakozó kártyája ugrik be. */
  private shown = new Set<number>();
  /** Melyik játékos nevét írják épp (kártya helyén szövegmező). */
  private editing: number | null = null;

  constructor(private sources: InputSource[], private onStart: () => void) {
    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => { this.settings.mode = b.dataset.mode as Mode; this.changed(); }));
    const btn = (k: GameKind) => `<button data-game="${k}">${GAMES[k].name}</button>`;
    $('games').innerHTML = GAME_KINDS.filter((k) => !GAMES[k].coop && !GAMES[k].skill).map(btn).join('') + '<button data-game="mix">🎲 Vegyes</button>'
      + '<span class="coopLbl">Ügyesség:</span>' + GAME_KINDS.filter((k) => GAMES[k].skill).map(btn).join('')
      + '<span class="coopLbl">Együtt:</span>' + GAME_KINDS.filter((k) => GAMES[k].coop).map(btn).join('');
    document.querySelectorAll<HTMLButtonElement>('[data-game]').forEach((b) => b.addEventListener('click', () => {
      this.settings.mix = b.dataset.game === 'mix';
      if (!this.settings.mix) this.settings.game = b.dataset.game as GameKind;
      this.changed();
    }));
    // Kártya: kattintásra név beírása, × gombbal kirúgás
    const roster = $('roster');
    roster.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement, slot = t.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      const e = this.roster.find((x) => String(x.slot) === slot);
      if (!e) return;
      if (t.closest('.kick')) { this.leave(e); return; }
      if (this.editing === e.slot) return;
      this.editing = e.slot;
      this.dirty = true;
      this.render();
      const inp = roster.querySelector<HTMLInputElement>('input.nameEdit');
      inp?.focus(); inp?.select();
    });
    roster.addEventListener('keydown', (ev) => {
      if (!(ev.target instanceof HTMLInputElement)) return;
      if (ev.key === 'Enter') ev.target.blur();
      else if (ev.key === 'Escape') { this.editing = null; this.dirty = true; ev.stopPropagation(); }
    });
    roster.addEventListener('focusout', (ev) => {
      const inp = ev.target;
      if (!(inp instanceof HTMLInputElement) || this.editing === null) return;
      const slot = this.editing;
      this.editing = null;
      names[slot] = inp.value.trim();
      localStorage.setItem(NAMES_KEY, JSON.stringify(names));
      for (const e of this.roster) if (e.slot === slot) e.name = nameOf(slot);
      this.recolor();   // a telefon is megkapja az új nevet
    });
    const stepGoal = (d: number) => {
      const g = GAMES[this.settings.game].goal!, vs = g.values, i = vs.indexOf(goalOf(this.settings));
      this.settings.goals[this.settings.game] = vs[Math.max(0, Math.min(vs.length - 1, (i < 0 ? vs.indexOf(g.def) : i) + d))];
      this.changed();
    };
    $('goalDown').onclick = () => stepGoal(-1);
    $('goalUp').onclick = () => stepGoal(1);
    $('livesDown').onclick = () => { this.settings.lives = Math.max(1, this.settings.lives - 1); this.changed(); };
    $('livesUp').onclick = () => { this.settings.lives = Math.min(9, this.settings.lives + 1); this.changed(); };
    const stepTime = (d: number) => {
      const i = TIMES.indexOf(this.settings.time);
      this.settings.time = TIMES[Math.max(0, Math.min(TIMES.length - 1, i + d))];
      this.changed();
    };
    $('timeDown').onclick = () => stepTime(-1);
    $('timeUp').onclick = () => stepTime(1);
    const stepLava = (d: number) => {
      const i = LAVA_STEPS.indexOf(this.settings.lava);
      this.settings.lava = LAVA_STEPS[Math.max(0, Math.min(LAVA_STEPS.length - 1, i + d))];
      this.changed();
    };
    $('chaos').innerHTML = CHAOS_KINDS.map((k) => `<button data-chaos="${k}" title="${CHAOS[k].desc}">${CHAOS[k].name}</button>`).join(' ');
    document.querySelectorAll<HTMLButtonElement>('[data-chaos]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.chaos as ChaosKind, c = this.settings.chaos;
      this.settings.chaos = c.includes(k) ? c.filter((x) => x !== k) : [...c, k];
      this.changed();
    }));
    $('ff').onclick = () => { this.settings.ff = !this.settings.ff; this.changed(); };
    $('lavaDown').onclick = () => stepLava(-1);
    $('lavaUp').onclick = () => stepLava(1);
    const stepDiff = (d: number) => {
      const i = DIFF_KINDS.indexOf(this.settings.diff);
      this.settings.diff = DIFF_KINDS[Math.max(0, Math.min(DIFF_KINDS.length - 1, i + d))];
      this.changed();
    };
    $('diffDown').onclick = () => stepDiff(-1);
    $('diffUp').onclick = () => stepDiff(1);
    $('lobbyStart').onclick = () => this.tryStart();
    document.querySelectorAll('#lobby button').forEach((b) => b.addEventListener('click', () => (b as HTMLElement).blur()));
  }

  private changed() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    this.recolor();
  }

  /** Belépéskor: az előző lenyomásokat elfelejti, hogy egy nyomva tartott gomb ne indítson azonnal. */
  enter() {
    this.prev.clear();
    for (const s of this.sources) this.prev.set(s, s.read());
    this.message = '';
    this.shown.clear();
    this.recolor();
  }

  update() {
    for (const src of this.sources) {
      const c = src.read(), p = this.prev.get(src) ?? NO_CONTROLS;
      this.prev.set(src, c);
      const entry = this.roster.find((e) => e.src === src);
      if (!entry) {
        if (src.active() && !p.jump && this.roster.length < MAX_PLAYERS) this.join(src);
        else if (c.start && !p.start) { this.tryStart(); return; }
        continue;
      }
      if (c.back && !p.back) { this.leave(entry); continue; }
      if (c.start && !p.start) { this.tryStart(); return; }
      if (this.teams && c.moveX !== 0 && p.moveX === 0) {
        entry.team = (entry.team + Math.sign(c.moveX) + 4) % 4;
        this.recolor();
        sfx.blip();
      }
    }
  }

  private join(src: InputSource) {
    const used = new Set(this.roster.map((e) => e.slot));
    const slot = [0, 1, 2, 3].find((i) => !used.has(i))!;
    // Csapatmódban a kevesebb tagú csapatba (piros vagy kék) kerül
    const count = (t: number) => this.roster.filter((e) => e.team === t).length;
    const team = count(1) < count(0) ? 1 : 0;
    this.roster.push({ src, slot, team, name: nameOf(slot), color: COLORS[slot] });
    this.roster.sort((a, b) => a.slot - b.slot);
    this.recolor();
    src.rumble?.(0.3, 0.3, 120);
    sfx.join(slot);
  }

  private leave(e: Entry) {
    this.roster = this.roster.filter((x) => x !== e);
    this.recolor();
    sfx.leave();
  }

  /** Csapatokra oszlanak-e (együttműködős játékban mindenki egy csapat). */
  private get teams() { const s = this.settings; return s.mode === 'team' && !isCoop(s) && !(!s.mix && GAMES[s.game].ffaOnly); }

  /** Színek: egyéniben saját szín, csapatban a csapat színének árnyalatai. A fénycsík is ezt kapja. */
  private recolor() {
    this.message = '';
    const seen = [0, 0, 0, 0];
    for (const e of this.roster) {
      e.color = !this.teams ? COLORS[e.slot] : tint(COLORS[e.team], [0, 0.4, 0.65, 0.8][seen[e.team]++]);
      e.src.setColor?.(e.color, e.name);
    }
    this.dirty = true;
  }

  private bag: GameKind[] = [];
  /** A következő kör játéka: Vegyesnél keverve, minden játék sorra kerül, mielőtt ismétlődne. */
  nextGame(): GameKind {
    if (!this.settings.mix) return this.settings.game;
    if (!this.bag.length) {
      // Csapatban a csak egyéni játékok kimaradnak
      this.bag = MIX_KINDS.filter((k) => !(GAMES[k].ffaOnly && this.settings.mode === 'team')).sort(() => Math.random() - 0.5);
      if (this.bag[this.bag.length - 1] === this.lastGame) this.bag.unshift(this.bag.pop()!);
    }
    return (this.lastGame = this.bag.pop()!);
  }
  private lastGame: GameKind | null = null;

  tryStart() {
    const teams = new Set(this.roster.map((e) => e.team));
    // Játékosok nélkül is tovább lehet menni (pl. pályát rajzolni); a meccshez a pályaválasztó kéri őket
    if (this.teams && this.roster.length > 1 && teams.size < 2) this.message = 'Legalább két csapat kell!';
    else { this.onStart(); return; }
    this.dirty = true;
    sfx.blip();
  }

  /** Külső változás (pl. telefon csatlakozott/lecsatlakozott): újrarajzolás. */
  refresh() { this.dirty = true; }

  /** A választott játék röviden (a pályaválasztó fölé). */
  summary() {
    const s = this.settings, goal = s.mix ? undefined : GAMES[s.game].goal, practice = !s.mix && s.game === 'practice';
    const coop = isCoop(s);
    const parts = [s.mix ? '🎲 Vegyes' : GAMES[s.game].name, coop ? `${DIFFS[s.diff].toLowerCase()} robotok` : this.teams ? 'csapatban' : 'mindenki mindenki ellen'];
    if (goal) parts.push(`cél: ${goalOf(s)} ${goal.unit}`); else if (!practice) parts.push(`${s.lives} élet`);
    if (!practice && !(coop && s.game === 'horde')) parts.push(coop ? `${coopTime(s)} perc` : s.time ? `${s.time} perc` : 'nincs időkorlát');
    if (!practice && s.lava >= 0) parts.push(`🌋 láva ${lavaText(s.lava)}`);
    if (s.chaos.length) parts.push(s.chaos.map((k) => CHAOS[k].name).join(' '));
    parts.push(`${this.roster.length} játékos`);
    return parts.join(' · ');
  }

  /** A lobbi felülete (HTML, a kivetített képen). */
  render() {
    if (!this.dirty) return;
    this.dirty = false;
    const s = this.settings;
    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === s.mode));
    document.querySelectorAll<HTMLButtonElement>('[data-game]').forEach((b) => b.classList.toggle('active', b.dataset.game === (s.mix ? 'mix' : s.game)));
    $('gameDesc').textContent = s.mix ? 'Minden kör más játék, véletlen sorrendben. A célok a játékoknál beállítottak.' : GAMES[s.game].desc;
    const goal = s.mix ? undefined : GAMES[s.game].goal, coop = isCoop(s);
    $('livesRow').hidden = !!goal || (!s.mix && s.game === 'practice');
    $('goalRow').hidden = !goal;
    if (goal) $('goal').textContent = `${goalOf(s)} ${goal.unit}`;
    $('lives').textContent = String(s.lives);
    $('time').textContent = coop ? `${coopTime(s)} perc` : s.time ? `${s.time} perc` : 'nincs';
    $('lavaRow').hidden = !s.mix && s.game === 'practice';
    $('modeRow').hidden = coop || (!s.mix && !!GAMES[s.game].ffaOnly);
    $('ffRow').hidden = coop || (!s.mix && !!GAMES[s.game].skill);   // fegyver nélkül nincs mit beállítani
    $('diffRow').hidden = !coop;
    $('diff').textContent = DIFFS[s.diff];
    $('timeRow').hidden = coop && s.game === 'horde';
    $('lava').textContent = lavaText(s.lava);
    $('lava').classList.toggle('on', s.lava >= 0);
    $('ff').textContent = s.ff ? 'Bárkit, magadat is' : 'Csak az ellenfelet';
    document.querySelectorAll<HTMLButtonElement>('[data-chaos]').forEach((b) => b.classList.toggle('active', s.chaos.includes(b.dataset.chaos as ChaosKind)));
    $('lobbyMsg').textContent = this.message;
    const roster = $('roster');
    // Névírás közben nem rajzoljuk újra (elveszne a beírt szöveg); utána igen
    if (this.editing !== null && roster.contains(document.activeElement) && roster.querySelector('input.nameEdit')) { this.dirty = true; return; }
    const card = (e: Entry) => `<div class="card${this.shown.has(e.slot) ? '' : ' join'}" data-slot="${e.slot}" style="--c:${e.color}" title="Kattints a név beírásához">`
      + (this.editing === e.slot
        ? `<input class="nameEdit" maxlength="12" placeholder="${e.slot + 1}. játékos" value="${esc(names[e.slot] ?? '')}">`
        : `${phoneMark(e.src)}${esc(e.name)}${wins[e.name] ? ` <span class="wins">🏆${wins[e.name]}</span>` : ''}`)
      + '<button class="kick" title="Kirúgás">×</button></div>';
    if (!this.teams) {
      roster.innerHTML = `<div class="col">${this.roster.map(card).join('') || '<div class="empty">Nyomj X-et a csatlakozáshoz!</div>'}</div>`;
    } else {
      const used = Math.max(1, ...this.roster.map((e) => e.team));
      roster.innerHTML = Array.from({ length: used + 1 }, (_, t) =>
        `<div class="col"><h3 style="color:${COLORS[t]}">${TEAM_NAMES[t]} csapat</h3>${this.roster.filter((e) => e.team === t).map(card).join('')}</div>`).join('');
    }
    this.shown = new Set(this.roster.map((e) => e.slot));
    $('lobbyHint').textContent = this.teams
      ? 'X: csatlakozás · ◀ ▶: csapatváltás · ○: kilépés · kattintás a kártyára: név · ×: kirúgás · OPTIONS vagy Enter: indítás'
      : 'X: csatlakozás · ○: kilépés · kattintás a kártyára: név · ×: kirúgás · OPTIONS vagy Enter: indítás';
  }
}
