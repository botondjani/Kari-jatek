import { type Controls, type InputSource, NO_CONTROLS, okOf } from './input';
import { Bot } from './bot';
import { CUP_GAMES, CUP_ROUNDS } from './cup';
import { GamepadSource } from './gamepad';
import { sfx } from './sfx';

export type Mode = 'ffa' | 'team';
export type GameKind = 'practice' | 'survive' | 'kills' | 'koth' | 'ctf' | 'snow' | 'duel' | 'brawl' | 'horde' | 'flagdef' | 'zonedef' | 'stars' | 'potato' | 'hoops' | 'soccer' | 'paint' | 'chairs' | 'gifts' | 'freeze';
export type Diff = 'easy' | 'normal' | 'hard';
/** A robotok nehézsége (együttműködős játékokban). */
export const DIFFS: Record<Diff, string> = { easy: 'Könnyű', normal: 'Közepes', hard: 'Nehéz' };
const DIFF_KINDS = Object.keys(DIFFS) as Diff[];
export interface Settings {
  mode: Mode; game: GameKind; lives: number;
  /** Vegyes: minden kör más játék, véletlen sorrendben (a game akkor a soron következő). */
  mix?: boolean;
  /** Kari-kupa: több különböző kör összesített pontokkal (ilyenkor a mix is igaz), és hány kör. */
  cup?: boolean;
  cupRounds?: number;
  /** A kupából kihagyott játékok. */
  cupSkip?: GameKind[];
  /** A kupa döntőjének játéka. */
  cupFinal?: GameKind;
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
export const GAMES: Record<GameKind, { name: string; desc: string; icon?: string; goal?: { values: number[]; def: number; unit: string }; coop?: true; skill?: true; ffaOnly?: true; /** Csak két csapattal (foci, kosár). */ teamOnly?: true }> = {
  practice: { name: 'Gyakorlás', desc: 'Nem lehet kiesni. A figurád fölött a következő feladat: így megtanuljátok az irányítást.', icon: '🎓' },
  survive: { name: 'Utolsó túlélő', desc: 'Akinek utoljára marad élete, nyer. Az utolsó percben szűkül a pálya.', icon: '❤️' },
  kills: { name: 'Kiütésgyűjtés', desc: 'Végtelen élet: aki (vagy akinek a csapata) előbb eléri a kiütéscélt, nyer.', goal: { values: [5, 10, 15, 20, 30], def: 10, unit: 'kiütés' }, icon: '💥' },
  koth: { name: 'Király a dombon', desc: 'Állj egyedül a világító zónában: minden másodperc egy pont. A zóna időnként odébb ugrik.', goal: { values: [20, 30, 45, 60, 90], def: 30, unit: 'mp' }, icon: '👑' },
  ctf: { name: 'Zászlórablás', desc: 'Lopd el az ellenfél zászlaját, és vidd haza a sajátodhoz! Csak akkor számít, ha a tiéd otthon van.', goal: { values: [1, 2, 3, 5], def: 3, unit: 'zászló' }, icon: '🏁' },
  snow: { name: 'Hógolyócsata', desc: 'Mindenkinél hógolyó, más fegyver nincs: lökd le a többieket a pályáról! Akit többször eltalálnak, az átfázik, és lassabban fut.', icon: '❄️' },
  duel: { name: 'Kardpárbaj', desc: 'Mindenkinél kard, ami nem törik el, láda nincs. Akinek utoljára marad élete, nyer.', icon: '⚔️' },
  brawl: { name: 'Lökdösődés', desc: 'Nincs fegyver, csak lökés (○ vagy R2) és becsúszás (□): lökd le a többieket a pályáról!', icon: '🤜' },
  stars: { name: '⭐ Csillagvadászat', desc: 'Kapd el a csillagot! Aki elsőként megérinti, pontot kap, és máshol jelenik meg egy új (előtte felvillan a helye). Minden 5. arany: 3 pont. Fegyver nincs, lökni és becsúszni lehet.', goal: { values: [5, 10, 15, 20, 30], def: 10, unit: 'pont' }, skill: true },
  potato: { name: '🥔 Forró krumpli', desc: 'Akinél ketyeg a bomba, érintéssel adja tovább (és gyorsabban fut)! Akinél felrobban, életet veszít. Ha leesel vele, nálad marad, és közben is ketyeg. Aki utoljára marad, nyer.', skill: true, ffaOnly: true },
  hoops: { name: '🏀 Kosárlabda', desc: 'Kapd fel a labdát, és dobd az ellenfél kosarába (○ vagy R2: dobás a kosár felé)! Állva, közelről, szabadon pontos; futva, messziről vagy ha ott a védő, könnyen kimarad. Kosár 1, zsákolás (a gyűrűnél felugorva ○ vagy R2) 2 pont. Meglökve vagy elgáncsolva elejted. Mindig két csapat; a saját kosaradba dobni nem ér pontot.', goal: { values: [3, 5, 7, 10, 15], def: 7, unit: 'pont' }, skill: true, teamOnly: true },
  soccer: { name: '⚽ Foci', desc: 'Rúgd a labdát az ellenfél kapujába! A labda lepattan rólad (futva vezetheted, fejelhetsz), ○ vagy R2: rúgás a kapu felé (közelről, szabadon pontosabb). Lökni és becsúszni is lehet. Mindig két csapat.', goal: { values: [3, 5, 7, 10], def: 5, unit: 'gól' }, skill: true, teamOnly: true },
  paint: { name: '🎨 Festés', desc: 'Amerre futsz, a talaj a te színed lesz, falon csúszva a falat is fested; a másét átfestheted. A 🎨 festékbomba nagy kört fest körülötted. Aki leesik, annak egy foltja visszaszürkül. Az idő végén a legtöbb festék nyer.', skill: true },
  chairs: { name: '🪑 Székfoglaló', desc: 'Eggyel kevesebb szék van, mint játékos! Zene közben a székek is táncolnak; amikor elhallgat, ülj le gyorsan (csak állj rá). Aki hamarabb ül, több pontot kap, a trónus +2. Aki épp csak leült, még kitúrható (○ vagy R2)!', goal: { values: [10, 15, 20, 30, 45], def: 30, unit: 'pont' }, skill: true, ffaOnly: true },
  gifts: { name: '🎁 Ajándékgyűjtés', desc: 'A szánról ajándékok potyognak: vidd vagy dobd (○ vagy R2) őket a saját színű puttonyodba! Kicsi 1, nagy és ugráló 2, arany 3 pont. Lopni is lehet: állj meg üres kézzel más puttonyánál.', goal: { values: [20, 30, 45, 60, 90], def: 60, unit: 'pont' }, skill: true },
  freeze: { name: '🧊 Fagyos fogócska', desc: 'Körönként más a fogó: akit megérint, vagy jeges csapásával (○ vagy R2) elér, megfagy. A társai mellé állva olvasztják ki, közben ugrással odébb szökkenhet. Fagyasztás és kiolvasztás 1 pont, megúszni 2; ha mindenki megfagy, a fogónak ráadás.', goal: { values: [1, 2, 3], def: 1, unit: 'kör fejenként' }, skill: true, ffaOnly: true },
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
/** Időre megy, nem életre vagy célig (Festés): az időkorlát kötelező, mint a védekezős játékokban. */
const timedOnly = (s: Settings) => !s.mix && s.game === 'paint';
/** Körökben megy, nincs külön időkorlát. */
const roundOnly = (s: Settings) => !s.mix && s.game === 'freeze';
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
/** Volt-e már mentett beállítás (a „Mint legutóbb” gombhoz). */
const hadSettings = localStorage.getItem(SETTINGS_KEY) !== null;

/** slot: a szín (hely); who: ki ő a névsorban (PEOPLE), robotnál -1; pick: amíg nevet választ, melyiken áll (null: rögzítve). */
export interface Entry { src: InputSource; slot: number; who: number; pick: number | null; team: number; name: string; color: string }

/** HTML-be írt szöveg (pl. játékosnév) biztonságosan. */
export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A névsor; átírhatók, üresen ezek. Az első négyet szólítja a játék, és nekik saját színük van; a többi L1 / R1-gyel választható. */
const PEOPLE = ['Julcsi', 'Domi', 'Sári', 'Barni', 'Boti', 'Papa', 'Mama'];
/** Ők irányíthatják a menüt, ebben a sorrendben: Boti, Barni (a PEOPLE-ban). */
const CHIEFS = [4, 3];
const NAMES_KEY = 'kari.names2';
const names: string[] = (() => { try { const n = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '[]'); return Array.isArray(n) ? n : []; } catch { return []; } })();
export const nameOf = (who: number) => names[who]?.trim() || PEOPLE[who];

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
      if (s.goals?.gifts < 15) delete s.goals.gifts;   // régen darabra ment, most pontra
      if (s.goals?.freeze > 3) delete s.goals.freeze;   // régen pont volt a cél, most kör
      const chaos = Array.isArray(s.chaos) ? CHAOS_KINDS.filter((k) => s.chaos.includes(k)) : [];
      return { ...s, game: GAME_KINDS.includes(s.game) ? s.game : 'survive', goals: s.goals ?? {}, lava, chaos, ff: s.ff !== false, diff: DIFF_KINDS.includes(s.diff) ? s.diff : 'normal' };
    }
  } catch { /* alapértékek */ }
  return { mode: 'ffa', game: 'survive', lives: 3, time: 5, goals: {}, lava: -1, chaos: [], ff: true, diff: 'normal' };
}

/** Színkeverés fehérrel (a csapattársak árnyalatai). */
export function tint(hex: string, t: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const $ = (id: string) => document.getElementById(id)!;
/** Robot-játékosok: nevük A Pál utcai fiúkból (mindig véletlen, de két egyforma nincs), ügyességük nehézségenként. */
const BOT_NAMES = ['Nemecsek', 'Boka', 'Csónakos', 'Geréb', 'Áts Feri', 'Csele', 'Kolnay', 'Barabás', 'Weisz', 'Leszik', 'Richter', 'Szebenics', 'Wendauer', 'Pásztor'];
const BOT_SKILL: Record<Diff, number> = { easy: 0.35, normal: 0.6, hard: 0.85 };
const botOf = (e: Entry) => (e.src instanceof Bot ? e.src : null);
/** Telefonos játékos jele a kártyán; ha épp nincs kapcsolat, áthúzva. */
const phoneMark = (s: InputSource) => s.id.startsWith('phone-') ? `<span class="${s.connected === false ? 'ph lost' : 'ph'}">📱</span> ` : '';
/** A játék ikonja és neve külön (a kártyákon). */
export type Pick = GameKind | 'mix' | 'cup';
export function gameLabel(k: Pick): [string, string] {
  if (k === 'cup') return ['🏆', 'Kari-kupa'];
  if (k === 'mix') return ['🎲', 'Vegyes'];
  const g = GAMES[k], m = g.name.match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.*)$/u);
  return m ? [m[1], m[2]] : [g.icon ?? '', g.name];
}
const CUP_DESC = 'Több rövid játék egymás után. Minden körben pontot kaptok a helyezésért, az utolsó kör duplán számít. A végén dobogó és díjak!';
const MIX_DESC = 'Minden kör más játék, véletlen sorrendben (az együttműködősek nélkül). A célok a játékoknál beállítottak.';

/**
 * A menü adatai és felülete: játékosok (X: csatlakozás, ○: kilépés), játékválasztó, beállítások, csapatok.
 * A lépkedést (kijelölés, tovább, vissza) a main.ts végzi; itt a játékosonkénti gombok vannak.
 */
export class Lobby {
  settings = loadSettings();
  roster: Entry[] = [];
  /** Van-e mihez képest „Mint legutóbb”. */
  hasLast = hadSettings;
  private prev = new Map<InputSource, Controls>();
  private dirty = true;
  /** Már kirajzolt kártyák: csak az újonnan csatlakozó kártyája ugrik be. */
  private shown = new Set<number>();
  /** Melyik játékos nevét írják épp (kártya helyén szövegmező). */
  private editing: number | null = null;
  /** A további beállítások le vannak-e nyitva. */
  private more = false;

  constructor(private sources: InputSource[]) {
    // Játékválasztó: kártyák csoportokban
    const card = (k: Pick) => { const [ic, nm] = gameLabel(k); return `<button class="gcard" data-game="${k}" data-nav><span class="ic">${ic}</span><span class="nm">${nm}</span></button>`; };
    const group = (title: string, cls: string, ks: Pick[]) => `<div class="ggroup ${cls}"><h3>${title}</h3><div class="gcards">${ks.map(card).join('')}</div></div>`;
    $('gameGrid').innerHTML = group('Egymás ellen', 'vs', GAME_KINDS.filter((k) => !GAMES[k].coop && !GAMES[k].skill))
      + group('Ügyesség', 'skill', GAME_KINDS.filter((k) => GAMES[k].skill))
      + `<div class="grow">${group('Együtt a robotok ellen', 'coop', GAME_KINDS.filter((k) => GAMES[k].coop))}${group('Több játék egymás után', 'many', ['mix', 'cup'])}</div>`;
    // Beállítás-sorok: ◀ ▶ (kontroller) vagy − + (egér)
    const row = (id: string, fn: (d: number) => void) => {
      const r = $(id);
      r.addEventListener('adjust', (e) => fn((e as CustomEvent).detail));
      r.querySelector<HTMLElement>('.dn')?.addEventListener('click', () => fn(-1));
      r.querySelector<HTMLElement>('.up')?.addEventListener('click', () => fn(1));
    };
    const step = <T,>(vs: T[], cur: T, d: number) => vs[Math.max(0, Math.min(vs.length - 1, Math.max(0, vs.indexOf(cur)) + d))];
    row('modeRow', () => { this.settings.mode = this.settings.mode === 'ffa' ? 'team' : 'ffa'; this.changed(); });
    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
      b.addEventListener('click', (e) => { e.stopPropagation(); this.settings.mode = b.dataset.mode as Mode; this.changed(); }));
    row('goalRow', (d) => { const g = GAMES[this.settings.game].goal!; this.settings.goals[this.settings.game] = step(g.values, goalOf(this.settings), d); this.changed(); });
    row('cupRow', (d) => { this.settings.cupRounds = step(CUP_ROUNDS, this.cupRounds, d); this.changed(); });
    row('finalRow', (d) => { this.settings.cupFinal = step(CUP_GAMES, this.cupFinal, d); this.changed(); });
    $('cupGames').innerHTML = CUP_GAMES.map((k) => `<button data-cupgame="${k}" data-nav title="${GAMES[k].desc}">${gameLabel(k).join(' ')}</button>`).join(' ');
    document.querySelectorAll<HTMLButtonElement>('[data-cupgame]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.cupgame as GameKind, c = this.cupSkip;
      if (!c.includes(k) && this.cupPool.length === 1) { sfx.blip(); return; }   // egynek maradnia kell
      this.settings.cupSkip = c.includes(k) ? c.filter((x) => x !== k) : [...c, k];
      this.changed();
    }));
    row('livesRow', (d) => { this.settings.lives = Math.max(1, Math.min(9, this.settings.lives + d)); this.changed(); });
    row('diffRow', (d) => { this.settings.diff = step(DIFF_KINDS, this.settings.diff, d); this.changed(); });
    row('timeRow', (d) => { this.settings.time = step(TIMES, this.settings.time, d); this.changed(); });
    row('lavaRow', (d) => { this.settings.lava = step(LAVA_STEPS, this.settings.lava, d); this.changed(); });
    row('ffRow', () => { this.settings.ff = !this.settings.ff; this.changed(); });
    $('ffRow').addEventListener('click', () => { this.settings.ff = !this.settings.ff; this.changed(); });
    $('moreRow').addEventListener('click', () => { this.more = !this.more; this.dirty = true; });
    $('chaos').innerHTML = CHAOS_KINDS.map((k) => `<button data-chaos="${k}" data-nav title="${CHAOS[k].desc}">${CHAOS[k].name}</button>`).join(' ');
    document.querySelectorAll<HTMLButtonElement>('[data-chaos]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.chaos as ChaosKind, c = this.settings.chaos;
      this.settings.chaos = c.includes(k) ? c.filter((x) => x !== k) : [...c, k];
      this.changed();
    }));
    // Kártya: kattintásra név beírása, × gombbal kirúgás
    const roster = $('roster');
    roster.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement, slot = t.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      const e = this.roster.find((x) => String(x.slot) === slot);
      if (!e) return;
      if (t.closest('.kick')) { this.leave(e); return; }
      if (t.closest('.swap')) { this.switchTeam(e, 1); return; }
      // Robot kártyája: kattintásra a következő nehézség
      if (botOf(e)) { this.botDiff(e, 1); return; }
      if (t.closest('.who')) { this.reopen(e); return; }
      if (this.editing === e.slot || e.pick !== null) return;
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
      const e = this.roster.find((x) => x.slot === slot && !botOf(x));
      if (e) { names[e.who] = inp.value.trim(); e.name = nameOf(e.who); }
      localStorage.setItem(NAMES_KEY, JSON.stringify(names));
      this.recolor();   // a telefon is megkapja az új nevet
    });
    $('recall').addEventListener('click', () => this.recall());
    $('addBot').addEventListener('click', () => this.addBot());
    $('delBot').addEventListener('click', () => { const e = [...this.roster].reverse().find((x) => botOf(x)); if (e) this.leave(e); });
    document.querySelectorAll('.overlay button').forEach((b) => b.addEventListener('click', () => (b as HTMLElement).blur()));
  }

  /** Aki egyedül irányít (★): Boti, ha nincs köztük, akkor Barni; ha ő sincs, senki. */
  get leader() { return this.chief((e) => e.pick === null); }
  private chief(ok: (e: Entry) => boolean) { return CHIEFS.map((w) => this.roster.find((e) => e.who === w && ok(e))).find((e) => e)?.src ?? null; }
  /** Mint a leader, de az is számít, aki épp újraválaszt, és újratöltés után, amíg senki sem csatlakozott vissza, a megjegyzett kontrollerük. */
  get driver() { return this.humans ? this.chief(() => true) : CHIEFS.map((w) => this.sources.find((s) => this.seats[s.id] === w)).find((s) => s) ?? null; }
  /** Még senki sem csatlakozott, és nincs megjegyzett irányító sem. */
  get nobody() { return !this.humans && !this.driver; }
  private get humans() { return this.roster.some((e) => !botOf(e)); }

  /** Robot nehézsége (a menüben felvett robot-játékosoké). */
  private botDiffs = new Map<Bot, Diff>();
  private botId = 0;

  /** Robot-játékos a következő szabad helyre (Közepes). */
  private addBot() {
    if (this.roster.length >= MAX_PLAYERS) { sfx.blip(); return; }
    const bot = new Bot(`bot${this.botId++}`, BOT_SKILL.normal);
    this.botDiffs.set(bot, 'normal');
    this.join(bot);
  }

  private botDiff(e: Entry, d: number) {
    const bot = botOf(e)!, k = DIFF_KINDS[(DIFF_KINDS.indexOf(this.botDiffs.get(bot)!) + d + 3) % 3];
    this.botDiffs.set(bot, k);
    bot.setSkill(BOT_SKILL[k]);
    this.dirty = true;
    sfx.blip();
  }

  private changed() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    this.hasLast = true;
    this.recolor();
  }

  /** A játékválasztón: ezt választották. */
  pick(k: Pick) {
    this.settings.cup = k === 'cup';
    this.settings.mix = k === 'mix' || k === 'cup';
    if (k !== 'mix' && k !== 'cup') this.settings.game = k;
    this.more = false;
    this.changed();
  }

  /** Belépéskor: az előző lenyomásokat elfelejti, hogy egy nyomva tartott gomb ne számítson. */
  enter() {
    this.prev.clear();
    for (const s of this.sources) this.prev.set(s, s.read());
    this.shown.clear();
    this.recolor();
  }

  /**
   * Játékosok lépés. X: belép, és nevet választ: ◀ ▶ a szabad nevek közt, X: rögzíti, ○: mégsem játszik.
   * Rögzített névnél csak a ○ nyitja újra a választást (a ★-nál vissza, a main.ts-ben), csapatban a ◀ ▶ (a ★-nál csak ha starSides) vagy △ a másik csapatba visz.
   */
  updateJoin(starSides: boolean) {
    const lead = this.leader;
    for (const src of this.sources) {
      const c = src.read(), p = this.prev.get(src) ?? NO_CONTROLS;
      this.prev.set(src, c);
      const entry = this.roster.find((e) => e.src === src), to = (x: Controls) => Math.round(x.moveX), side = to(c) === to(p) ? 0 : to(c), back = c.back && !p.back;
      if (!entry) {
        if (!src.active() || okOf(p)) continue;
        // Tele van: az utolsó robot átadja a helyét
        const bot = this.roster.length >= MAX_PLAYERS ? [...this.roster].reverse().find((e) => botOf(e)) : undefined;
        if (bot) this.leave(bot);
        if (this.roster.length < MAX_PLAYERS) this.join(src);
      } else if (entry.pick !== null) {
        if (okOf(c) && !okOf(p)) this.confirm(entry);
        else if (back) this.leave(entry);
        else if (side) { this.turn(entry, side); this.recolor(); sfx.blip(); }
      }
      else if (back && src !== lead) this.reopen(entry);
      else if (this.teams && c.drop && !p.drop) this.switchTeam(entry, 1);
      else if (this.teams && side && !src.id.startsWith('kb') && (src !== lead || starSides)) { if (entry.team + side >= 0 && entry.team + side < this.teamCount) this.switchTeam(entry, side); }
    }
  }

  /** Akik még nem rögzítették a nevüket (amíg van ilyen, nem indul meccs). */
  get choosing() { return this.roster.filter((e) => e.pick !== null); }
  /** Szól nekik, hogy rájuk várunk. */
  nudge() { for (const e of this.choosing) e.src.rumble?.(0.6, 0.6, 250); sfx.blip(); }

  /** Névválasztás újra. */
  private reopen(e: Entry) { e.pick = e.who; this.recolor(); sfx.leave(); }
  /** A következő szabad név; a már rögzítetteket átlépi. */
  private turn(e: Entry, d: number) {
    do e.pick = (e.pick! + d + PEOPLE.length) % PEOPLE.length; while (this.roster.some((x) => x.pick === null && x.who === e.pick));
    e.name = nameOf(e.pick);
  }
  /** A kiválasztott név rögzítése; aki még épp ugyanezen áll, a következő szabadra lép. */
  private confirm(e: Entry) {
    e.who = e.pick!;
    e.pick = null;
    for (const x of this.choosing) {
      if (x.who === e.who) x.who = -1;
      if (x.pick === e.who) this.turn(x, 1);
    }
    if (e.who < MAX_PLAYERS) this.seat(e, e.who);
    this.roster.sort((a, b) => a.slot - b.slot);
    this.recolor();
    e.src.rumble?.(0.3, 0.3, 120);
    sfx.join(e.slot);
  }

  private on = new Set<InputSource>();
  /** Akik egyszerre voltak lekapcsolva másokkal: visszatérve nem tudni, melyik kontroller kié. */
  private unsure = new Set<Entry>();
  /** Összekeveredhettek a kontrollerek: vissza kell menni a Játékosokhoz. */
  mixed = false;
  /** Minden lépésben: a böngésző a visszakapcsolódó kontrollernek az első szabad sorszámot adja, nem a régit. */
  watch() {
    const off = () => this.roster.filter((e) => e.src instanceof GamepadSource && !e.src.connected), gone = off();
    if (gone.length > 1) for (const e of gone) this.unsure.add(e);
    for (const s of this.sources) {
      if (!(s instanceof GamepadSource) || s.connected === this.on.has(s)) continue;
      this.dirty = true;
      if (!s.connected) { this.on.delete(s); continue; }
      let e = this.roster.find((x) => x.src === s);
      if (!e && (e = off()[0])) {
        // Játékos nélküli sorszámon jött vissza: az övé
        const src = e.src as GamepadSource;
        src.swap(s);
        this.on.add(src);
        this.seats = {};
        this.recolor();
      } else this.on.add(s);
      if (e && this.unsure.delete(e) && e.pick === null) { e.pick = e.who; this.mixed = true; }
    }
  }

  /** Ajándékbontás és az utána jövő gyakorlás: mindenki a saját színében, csapatok nélkül. */
  plain = false;
  /** Csatlakozás a következő szabad névhez, rögtön rögzítve (az ajándékbontásnál szólítva). */
  claim(src: InputSource) { if (this.roster.length < MAX_PLAYERS) this.join(src, true); }
  /** Üres névsor (az ajándékbontás előtt). */
  clear() { this.roster = []; this.seats = {}; this.botDiffs.clear(); this.recolor(); }
  /** Melyik kontrolleren ki volt: az oldal újratöltése után X-re mindenkinek a saját nevét ajánlja fel, bármilyen sorrendben nyomják.
   *  Csak a lap bezárásáig él (sessionStorage), mert a böngésző újraindítása után más sorszámot kaphatnak a kontrollerek. */
  private seats: Record<string, number> = (() => { try { return JSON.parse(sessionStorage.getItem('kari.seats') ?? '{}'); } catch { return {}; } })();
  /** Névsor elölről: a játékosok kilépnek (a robotok maradnak), és újra csatlakoznak. */
  private recall() { this.roster = this.roster.filter((e) => botOf(e)); this.seats = {}; this.recolor(); sfx.leave(); }

  /** Leülteti a helyére; aki ott volt, az övét kapja. */
  private seat(e: Entry, slot: number) {
    const o = this.roster.find((x) => x !== e && x.slot === slot);
    if (o) o.slot = e.slot;
    e.slot = slot;
  }
  /** A felajánlott név: a testvérek közül az első, aki még nincs itt. */
  private get next() { return [0, 1, 2, 3].find((i) => !this.roster.some((e) => (e.pick ?? e.who) === i))!; }

  private switchTeam(e: Entry, d: number) {
    const n = this.teamCount;
    e.team = (e.team + d + n) % n;
    this.recolor();
    sfx.blip();
  }

  private join(src: InputSource, sure = src instanceof Bot) {
    // Csapatmódban a kevesebb tagú csapatba (piros vagy kék) kerül
    const count = (t: number) => this.roster.filter((e) => e.team === t).length;
    const team = count(1) < count(0) ? 1 : 0;
    const slot = [0, 1, 2, 3].find((i) => !this.roster.some((e) => e.slot === i))!, bot = src instanceof Bot, was = this.seats[src.id], who = bot ? -1 : was !== undefined && !this.roster.some((e) => (e.pick ?? e.who) === was) ? was : this.next;
    const e: Entry = { src, slot, who: sure ? who : -1, pick: sure ? null : who, team, name: bot ? this.botName() : nameOf(who), color: COLORS[slot] };
    this.roster.push(e);
    if (sure && !bot && who < MAX_PLAYERS) this.seat(e, who);
    this.roster.sort((a, b) => a.slot - b.slot);
    this.recolor();
    src.rumble?.(0.3, 0.3, 120);
    sfx.join(e.slot);
  }

  private botName() {
    const free = BOT_NAMES.map((n) => `🤖 ${n}`).filter((n) => !this.roster.some((e) => e.name === n));
    return free[Math.floor(Math.random() * free.length)];
  }

  private leave(e: Entry) {
    this.roster = this.roster.filter((x) => x !== e);
    delete this.seats[e.src.id];
    if (botOf(e)) this.botDiffs.delete(botOf(e)!);
    this.recolor();
    sfx.leave();
  }

  /** Csapatokra oszlanak-e (együttműködős játékban mindenki egy csapat). */
  get teams() { const s = this.settings; return !this.plain && !s.cup && (s.mode === 'team' || this.teamOnly) && !isCoop(s) && !(!s.mix && GAMES[s.game].ffaOnly); }
  get cupRounds() { return this.settings.cupRounds ?? CUP_ROUNDS[1]; }
  get cupSkip() { const c = this.settings.cupSkip ?? []; return CUP_GAMES.filter((k) => c.includes(k)); }
  get cupFinal() { const k = this.settings.cupFinal; return k && CUP_GAMES.includes(k) ? k : CUP_GAMES[0]; }
  /** A döntő előtti körök lehetséges játékai. */
  private get cupPool() { return CUP_GAMES.filter((k) => k !== this.cupFinal && !this.cupSkip.includes(k)); }
  /** Csak két csapattal játszható játék (Foci). */
  private get teamOnly() { return !this.settings.mix && !!GAMES[this.settings.game].teamOnly; }
  /** Hány csapat közül lehet választani. */
  private get teamCount() { return this.teamOnly ? 2 : 4; }

  /** A robot-játékosok kiegyenlítik a csapatokat: mindig a legkisebb csapatba kerülnek. */
  private balanceBots() {
    const humans = this.roster.filter((e) => !botOf(e));
    for (const e of humans) e.team %= this.teamCount;
    const teams = [...new Set([0, 1, ...humans.map((e) => e.team)])].sort((a, b) => a - b), n = teams.map((t) => humans.filter((e) => e.team === t).length);
    for (const e of this.roster) {
      if (!botOf(e)) continue;
      const i = n.indexOf(Math.min(...n));
      e.team = teams[i]; n[i]++;
    }
  }

  /** Indulhat-e így a csapatos meccs; ha nem, miért. */
  teamsProblem() {
    if (!this.teams || this.roster.length < 2) return null;
    return new Set(this.roster.map((e) => e.team)).size < 2 ? 'Legalább két csapat kell!' : null;
  }

  /** Színek: egyéniben saját szín, csapatban a csapat színének árnyalatai. A fénycsík is ezt kapja. */
  private recolor() {
    this.balanceBots();
    const seen = [0, 0, 0, 0];
    for (const e of this.roster) {
      e.color = !this.teams ? COLORS[e.slot] : tint(COLORS[e.team], [0, 0.4, 0.65, 0.8][seen[e.team]++]);
      e.src.setColor?.(e.color, e.name);
    }
    for (const e of this.roster) if (!botOf(e) && e.pick === null) this.seats[e.src.id] = e.who;
    sessionStorage.setItem('kari.seats', JSON.stringify(this.seats));
    this.dirty = true;
  }

  private bag: GameKind[] = [];
  /** A következő kör játéka: Vegyesnél keverve, minden játék sorra kerül, mielőtt ismétlődne. */
  nextGame(): GameKind {
    if (!this.settings.mix) return this.settings.game;
    if (!this.bag.length) {
      // Csapatban a csak egyéni játékok kimaradnak
      // Foci csak csapatban, pontosan két csapattal
      const two = this.settings.mode === 'team' && new Set(this.roster.map((e) => e.team)).size === 2;
      this.bag = MIX_KINDS.filter((k) => !(GAMES[k].ffaOnly && this.settings.mode === 'team') && !(GAMES[k].teamOnly && !two)).sort(() => Math.random() - 0.5);
      if (this.bag[this.bag.length - 1] === this.lastGame) this.bag.unshift(this.bag.pop()!);
    }
    return (this.lastGame = this.bag.pop()!);
  }
  private lastGame: GameKind | null = null;

  /** Külső változás (pl. telefon csatlakozott/lecsatlakozott): újrarajzolás. */
  refresh() { this.dirty = true; }

  /** A választott játék és beállításai röviden (játékosszám nélkül). */
  private brief() {
    const s = this.settings, goal = s.mix ? undefined : GAMES[s.game].goal, practice = !s.mix && s.game === 'practice';
    const coop = isCoop(s);
    if (s.cup) return ['🏆 Kari-kupa', `${this.cupRounds} kör`, this.cupPool.length < CUP_GAMES.length - 1 ? `${this.cupPool.length || 1} kiválasztott játékból` : 'mindig más játék', `döntő: ${gameLabel(this.cupFinal).join(' ')}`];
    const parts = [s.mix ? '🎲 Vegyes' : gameLabel(s.game).join(' '), coop ? `${DIFFS[s.diff].toLowerCase()} robotok` : this.teams ? 'csapatban' : 'mindenki mindenki ellen'];
    if (goal) parts.push(`cél: ${goalOf(s)} ${goal.unit}`); else if (!practice && !timedOnly(s)) parts.push(`${s.lives} élet`);
    if (!practice && !roundOnly(s) && !(coop && s.game === 'horde')) parts.push(coop || timedOnly(s) ? `${coopTime(s)} perc` : s.time ? `${s.time} perc` : 'nincs időkorlát');
    if (!practice && s.lava >= 0) parts.push(`🌋 láva ${lavaText(s.lava)}`);
    if (s.chaos.length) parts.push(s.chaos.map((k) => CHAOS[k].name).join(' '));
    return parts;
  }

  /** A pályaválasztó fölé. */
  summary() { return [...this.brief(), `${this.roster.length} játékos`].join(' · '); }

  /** A választott (vagy egérrel/kijelöléssel mutatott) játék leírása. */
  describe(k: string | undefined) {
    $('gameDesc').textContent = k === 'cup' ? CUP_DESC : k === 'mix' ? MIX_DESC : k && k in GAMES ? GAMES[k as GameKind].desc : '';
  }

  /** A menük felülete (HTML, a kivetített képen). */
  render() {
    if (!this.dirty) return;
    this.dirty = false;
    const s = this.settings, coop = isCoop(s), practice = !s.mix && s.game === 'practice';
    // Játékosok
    $('lobbyQuick').hidden = !this.hasLast;
    $('quickSum').textContent = this.brief().slice(0, 3).join(' · ');
    $('lobbyGame').textContent = this.brief().join(' · ');
    document.querySelectorAll<HTMLButtonElement>('[data-game]').forEach((b) => b.classList.toggle('active', b.dataset.game === (s.cup ? 'cup' : s.mix ? 'mix' : s.game)));
    // Beállítások
    $('setupTitle').textContent = s.cup ? '🏆 Kari-kupa' : s.mix ? '🎲 Vegyes' : gameLabel(s.game).join(' ');
    $('setupDesc').textContent = s.cup ? CUP_DESC : s.mix ? MIX_DESC : GAMES[s.game].desc;
    document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === s.mode));
    const goal = s.mix ? undefined : GAMES[s.game].goal;
    $('cupRow').hidden = !s.cup;
    $('cupRounds').textContent = `${this.cupRounds} kör`;
    $('cupGamesRow').hidden = $('finalRow').hidden = $('cupInfo').hidden = !s.cup;
    $('cupFinal').textContent = gameLabel(this.cupFinal).join(' ');
    document.querySelectorAll<HTMLButtonElement>('[data-cupgame]').forEach((b) => { const k = b.dataset.cupgame as GameKind; b.hidden = k === this.cupFinal; b.classList.toggle('active', !this.cupSkip.includes(k)); });
    $('cupInfo').textContent = `A döntő előtti köröket a kékek közül sorsolja a játék.${this.cupPool.length < this.cupRounds - 1 ? ' Kevesebb a játék, mint a kör: lesz, ami ismétlődik.' : ''}`;
    $('modeRow').hidden = coop || !!s.cup || (!s.mix && (!!GAMES[s.game].ffaOnly || !!GAMES[s.game].teamOnly));
    $('goalRow').hidden = !goal;
    if (goal) $('goal').textContent = `${goalOf(s)} ${goal.unit}`;
    $('livesRow').hidden = !!goal || !!s.cup || practice || timedOnly(s);
    $('lives').textContent = String(s.lives);
    $('diffRow').hidden = !coop;
    $('diff').textContent = DIFFS[s.diff];
    const timed = coop || timedOnly(s);
    $('moreRow').hidden = !!s.cup;
    $('timeRow').hidden = practice || !!s.cup || roundOnly(s) || (coop && s.game === 'horde');
    $('time').textContent = timed ? `${coopTime(s)} perc` : s.time ? `${s.time} perc` : 'nincs';
    $('lavaRow').hidden = practice;
    $('lava').textContent = lavaText(s.lava);
    $('lava').classList.toggle('on', s.lava >= 0);
    $('ffRow').hidden = coop || (!s.mix && !!GAMES[s.game].skill);   // fegyver nélkül nincs mit beállítani
    $('ff').textContent = s.ff ? 'Bárkit, magadat is' : 'Csak az ellenfelet';
    document.querySelectorAll<HTMLButtonElement>('[data-chaos]').forEach((b) => b.classList.toggle('active', s.chaos.includes(b.dataset.chaos as ChaosKind)));
    $('moreBox').hidden = !this.more || !!s.cup;
    $('moreArrow').textContent = this.more ? '▴' : '▾';
    $('setupNext').textContent = 'Tovább: játékosok ▶';
    // Kártyák; csapatban csapatonként egy oszlop
    const roster = $('roster');
    // Névírás közben nem rajzoljuk újra (elveszne a beírt szöveg); utána igen
    if (this.editing !== null && roster.contains(document.activeElement) && roster.querySelector('input.nameEdit')) { this.dirty = true; return; }
    const lead = this.leader;
    const card = (e: Entry) => (botOf(e)
      ? `<div class="card bot${this.shown.has(e.slot) ? '' : ' join'}" data-slot="${e.slot}" style="--c:${e.color}" data-nav data-key="bot${e.slot}" title="Kattints: nehézség">${esc(e.name)} <small>${DIFFS[this.botDiffs.get(botOf(e)!)!]}</small>`
      : `<div class="card${this.shown.has(e.slot) ? '' : ' join'}${e.pick !== null ? ' pick' : ''}" data-slot="${e.slot}" style="--c:${e.pick === null ? e.color : COLORS[e.pick] ?? '#ddd'}"${e.src === lead ? ' data-nav data-key="me"' : ''} title="Kattints a név beírásához">`)
      + (botOf(e) ? '' : this.editing === e.slot
        ? `<input class="nameEdit" maxlength="12" placeholder="${PEOPLE[e.who]}" value="${esc(names[e.who] ?? '')}">`
        : e.pick !== null ? `${phoneMark(e.src)}◀ ${esc(e.name)} ▶<small>X: én vagyok</small>`
        : `${this.teams ? '<button class="swap" title="◀ ▶ vagy △: másik csapat">⇄</button> ' : ''}${e.src === lead ? '<span class="lead" title="Ő irányít">★</span> ' : ''}${phoneMark(e.src)}${esc(e.name)}${wins[e.name] ? ` <span class="wins">🏆${wins[e.name]}</span>` : ''}`
          + (e.src.connected === false && !phoneMark(e.src) ? '<small>nincs kapcsolat (PS gomb)</small>' : `<button class="who" data-ok>${e.src === lead ? 'a kártyán X' : '○'}: másik név</button>`))
      + '<button class="kick" title="Kirúgás">×</button></div>';
    $('recall').hidden = !this.humans;
    $('addBot').hidden = this.roster.length >= MAX_PLAYERS;
    $('delBot').hidden = !this.roster.some((e) => botOf(e));
    const used = this.teamOnly ? 1 : Math.max(1, ...this.roster.map((e) => e.team));
    roster.classList.toggle('cols', this.teams);
    roster.innerHTML = (!this.teams ? this.roster.map(card).join('') : Array.from({ length: Math.min(4, used + 1) }, (_, t) =>
      `<div class="col"><h3 style="color:${COLORS[t]}">${TEAM_NAMES[t]} csapat</h3>${this.roster.filter((e) => e.team === t).map(card).join('')}</div>`).join(''))
      + (this.roster.length >= MAX_PLAYERS ? '' : `<div class="empty" style="--c:#ddd">Nyomj X-et!</div>`);
    const wait = this.choosing.map((e) => e.name);
    $('teamsMsg').textContent = wait.length ? `Még választ: ${wait.join(', ')}` : this.teamsProblem() ?? (lead || !this.humans ? '' : `${CHIEFS.map(nameOf).join(' vagy ')} irányít: még egyikük sincs itt`);
    this.shown = new Set(this.roster.map((e) => e.slot));
    $('lobbyHint').textContent = wait.length
      ? 'Válaszd ki, ki vagy! ◀ ▶: lapozás a szabad nevek közt · X: én vagyok · ○: mégsem játszom'
      : this.humans
        ? `${this.teams ? '◀ ▶: másik csapat (a robotok kiegyenlítenek) · ' : ''}★: ő irányít (${this.teams ? '▲ ▼' : '◀ ▶'}, X, ○ vissza, OPTIONS tovább) · robot kártyáján X: nehézség`
        : 'X: belépés, aztán válaszd ki, ki vagy · Enter / kattintás: tovább játékosok nélkül (pl. pályát rajzolni)';
  }
}
