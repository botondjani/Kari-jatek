import { type Controls, dirOf, type InputSource, NO_CONTROLS, okOf } from './input';
import { Bot } from './bot';
import { CUP_GAMES, CUP_ROUNDS } from './cup';
import { GamepadSource } from './gamepad';
import { canFace, faceOf, flipFace } from './faces';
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
  /** A robot-játékosok ügyessége. */
  botDiff?: Diff;
  /** A kupából kihagyott játékok. */
  cupSkip?: GameKind[];
  /** A kupa döntőjének játéka. */
  cupFinal?: GameKind;
  /** perc, 0 = nincs időkorlát */ time: number;
  /** Láva: ennyi perc után kezd emelkedni (0: rögtön), -1: nincs. Bármelyik játékhoz (a gyakorláson kívül). */
  lava: number;
  /** Bekapcsolt káosz-kapcsolók. */
  chaos: ChaosKind[];
  /** Baráti tűz: a csapattársat és saját magát is eltalálhatja (lövés, robbanás, ütés, becsúszás); az ügyességi játékokban (foci, kosár…) külön. */
  ff: boolean;
  ffSkill?: boolean;
  /** Életes játékban a kiesettek felhőről hógolyózhatnak (alapból igen). */
  clouds?: boolean;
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
  stars: { name: '⭐ Csillagvadászat', desc: 'Kapd el a csillagot! Aki elsőként megérinti, pontot kap, és máshol jelenik meg egy új (előtte felvillan a helye). Minden 5. arany: 3 pont. Fegyver nincs, lökni és becsúszni lehet.', goal: { values: [5, 10, 15, 20, 30], def: 15, unit: 'pont' }, skill: true },
  potato: { name: '🥔 Forró krumpli', desc: 'Akinél ketyeg a bomba, érintéssel adja tovább (és gyorsabban fut)! Akinél felrobban vagy aki leesik, életet veszít. Aki utoljára marad, nyer.', skill: true, ffaOnly: true },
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
/** Melyik baráti tűz kapcsolót állítja a menü (Vegyesben a fegyveresét; az ügyességi körökben ott is a magáé számít). */
const ffKey = (s: Settings) => (!s.mix && GAMES[s.game].skill ? 'ffSkill' : 'ff');
/** A beállított cél (pontos játékoknál), különben Infinity. */
export function goalOf(s: Settings) {
  const g = GAMES[s.game].goal;
  return g ? s.goals[s.game] ?? g.def : Infinity;
}

export const COLORS = ['#ff3b3b', '#3b8bff', '#3bff6a', '#ffd23b'];
export const TEAM_NAMES = ['Piros', 'Kék', 'Zöld', 'Sárga'];
/** Amiből a játékosok választhatnak: a négy alapszín (ezek a csapatszínek is) és az extrák. */
export const HUES = [...COLORS, '#ff8a1f', '#a968ff', '#ff6ad5', '#1fd9c4', '#ccf51a', '#e0157a', '#ffb59c', '#5048ff'];
export const HUE_NAMES = [...TEAM_NAMES, 'Narancs', 'Lila', 'Rózsaszín', 'Türkiz', 'Lime', 'Málna', 'Barack', 'Indigó'];
const HUES_KEY = 'kari.hues';
export const MAX_PLAYERS = 4;
const TIMES = [0, 3, 5, 7, 10];
export const LAVA_STEPS = [-1, 0, 1, 2, 3, 5];
/** A láva beállítása szövegesen. */
export const lavaText = (m: number) => m < 0 ? 'nincs' : m === 0 ? 'rögtön' : `${m} perc után`;
const SETTINGS_KEY = 'kari.settings';
/** Volt-e már mentett beállítás (a „Mint legutóbb” gombhoz). */
const hadSettings = localStorage.getItem(SETTINGS_KEY) !== null;

/**
 * slot: a szín (hely); who: ki ő a névsorban (PEOPLE), robotnál -1; order: hányadikként jött (a legelső irányít).
 * hue: a saját színe (HUES); a color ez, vagy csapatban a csapat árnyalata.
 * lost: meccs közben lekapcsolódott a kontrollere, a helye megvan; ready, row: a Játékosoknál kész van-e, és a kártyája melyik során áll.
 */
export interface Entry { src: InputSource; slot: number; who: number; team: number; name: string; color: string; hue?: number; order: number; lost: boolean; ready: boolean; row: Row }
/** A játékoskártya sorai. */
type Row = 'who' | 'face' | 'color' | 'team' | 'ready';

/** HTML-be írt szöveg (pl. játékosnév) biztonságosan. */
export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A névsor; átírhatók, üresen ezek. Az első négyet szólítja a játék az ajándékbontásnál, és nekik saját színük van. */
export const PEOPLE = ['Julcsi', 'Domi', 'Sári', 'Barni', 'Boti', 'Papa', 'Mama'];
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
/** Ennyi ideig várunk egy eltűnt telefonra, mielőtt megállna a meccs (ms). */
const PHONE_WAIT = 2500;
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
 * A menü adatai és felülete: játékválasztó, beállítások, játékosok (kártyánként: arc, csapat, kész).
 * A lépkedést (kijelölés, tovább, vissza) a main.ts végzi; azt, hogy melyik kontrollernél ki van, a who.ts kérdezi meg.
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
    const flipFf = () => { const s = this.settings, k = ffKey(s); s[k] = !s[k]; this.changed(); };
    for (const id of ['ffRow', 'teamFfRow']) { row(id, flipFf); $(id).addEventListener('click', flipFf); }
    const flipClouds = () => { this.settings.clouds = this.settings.clouds === false; this.changed(); };
    row('cloudRow', flipClouds); $('cloudRow').addEventListener('click', flipClouds);
    $('moreRow').addEventListener('click', () => { this.more = !this.more; this.dirty = true; });
    $('chaos').innerHTML = CHAOS_KINDS.map((k) => `<button data-chaos="${k}" data-nav title="${CHAOS[k].desc}">${CHAOS[k].name}</button>`).join(' ');
    document.querySelectorAll<HTMLButtonElement>('[data-chaos]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.chaos as ChaosKind, c = this.settings.chaos;
      this.settings.chaos = c.includes(k) ? c.filter((x) => x !== k) : [...c, k];
      this.changed();
    }));
    // Kártya egérrel: a sorok, a névre kattintva név beírása, × gombbal kirúgás
    const roster = $('roster');
    roster.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement, slot = t.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      const e = this.roster.find((x) => String(x.slot) === slot), row = t.closest<HTMLElement>('[data-row]')?.dataset.row as Row | undefined;
      if (!e) return;
      if (t.closest('.kick')) { this.leave(e); return; }
      if (row) { e.row = row; this.act(e, 1); return; }
      if (!t.closest('.nm') || botOf(e) || this.editing === e.slot) return;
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
    row('botsRow', (d) => { const last = [...this.roster].reverse().find((x) => botOf(x)); if (d > 0) this.addBot(); else if (last) this.leave(last); else sfx.blip(); });
    row('botDiffRow', (d) => this.setBotDiff(step(DIFF_KINDS, this.botDiff, d)));
    document.querySelectorAll('.overlay button').forEach((b) => b.addEventListener('click', () => (b as HTMLElement).blur()));
  }

  private get humans() { return this.roster.filter((e) => !botOf(e)); }
  /** Akinek él a kontrollere. */
  private get here() { return this.humans.filter((e) => !e.lost && e.src.connected !== false); }
  /** Akik csak néznek („Csak nézem”): nem játszanak, de ha más nincs, ők irányítják a menüt. */
  readonly watchers = new Set<InputSource>();
  /** Aki egyedül irányít (★): az elsőként csatlakozott kontroller (ha épp ki van kapcsolva, a következő); ha csak robotok játszanak, az első néző. */
  get leader() {
    return this.here.filter((e) => !e.src.id.startsWith('kb')).sort((a, b) => a.order - b.order)[0]?.src
      ?? [...this.watchers].find((s) => s.connected !== false && !s.id.startsWith('kb')) ?? null;
  }
  /** Kié ez a kontroller. */
  entryOf(src: InputSource) { return this.roster.find((e) => e.src === src && !e.lost); }
  get lost() { return this.roster.filter((e) => e.lost); }
  /** Akinek a telefonja épp nem érhető el, illetve akinek merül a kontrollere. */
  get away() { return this.humans.filter((e) => !e.lost && e.src.connected === false); }
  get low() { return this.humans.filter((e) => e.src.low); }
  get full() { return this.humans.length >= MAX_PLAYERS; }

  /** A robot-játékosok ügyessége. */
  private get botDiff() { return this.settings.botDiff ?? 'normal'; }
  private botId = 0;
  /** Robot-játékos a következő szabad helyre. */
  private addBot() {
    if (this.roster.length >= MAX_PLAYERS) { sfx.blip(); return; }
    this.join(new Bot(`bot${this.botId++}`, BOT_SKILL[this.botDiff]));
  }

  /** □ a Játékosoknál: eggyel több robot; ha már nincs több hely, elölről (nézőknek kettőtől). */
  private cycleBots() {
    if (this.full) { sfx.blip(); return; }
    if (this.roster.length < MAX_PLAYERS) { this.addBot(); return; }
    const min = this.humans.length ? this.humans.length : 2;
    while (this.roster.length > min) this.leave([...this.roster].reverse().find((e) => botOf(e))!);
  }
  private setBotDiff(d: Diff) { this.settings.botDiff = d; for (const e of this.roster) botOf(e)?.setSkill(BOT_SKILL[d]); this.changed(); }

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

  /** Belépéskor: senki sincs kész, és egy nyomva tartott gomb ne számítson. */
  enter() {
    for (const e of this.humans) { e.ready = false; e.row = 'ready'; }
    this.shown.clear();
    this.sync();
    this.recolor();
  }
  sync() { for (const s of this.sources) this.prev.set(s, s.read()); }

  /** A kártya sorai ennek a játékosnak. */
  private rows(e: Entry): Row[] { return ['who', ...(canFace(e.name) ? ['face' as const] : []), this.teams ? 'team' : 'color', 'ready']; }
  /** „Másik játékos”: a who.ts kérdezi meg. */
  onWho = (_: InputSource) => {};
  /** A kijelölt sor művelete. */
  private act(e: Entry, d: number) {
    if (e.row === 'who') this.onWho(e.src);
    else if (e.row === 'face') { flipFace(e.name); sfx.blip(); }
    else if (e.row === 'color') { this.wishes[e.who] = this.nextHue(e.src, e.who, e.hue!, d); this.recolor(); sfx.blip(); }
    else if (e.row === 'team') this.switchTeam(e, d);
    else { e.ready = !e.ready; if (e.ready) { e.src.rumble?.(0.4, 0.4, 150); sfx.join(e.slot); } else sfx.blip(); }
    this.dirty = true;
  }

  /** Játékosok lépés: mindenki a saját kártyáján (▲ ▼: sor, ◀ ▶ / X: állít, X: kész, ○: mégse). A ★-nál a ○ vissza, az OPTIONS rögtön indít. */
  update(): 'back' | 'start' | null {
    const lead = this.leader;
    let out: 'back' | 'start' | null = null;
    for (const src of this.sources) {
      const c = src.read(), p = this.prev.get(src) ?? NO_CONTROLS, e = this.entryOf(src);
      this.prev.set(src, c);
      // A ★ a robotokat is állítja: □ eggyel több, L1 az ügyességük
      if (src === lead && c.slide && !p.slide) this.cycleBots();
      if (src === lead && c.taunt && !p.taunt && this.roster.some((x) => botOf(x))) { this.setBotDiff(DIFF_KINDS[(DIFF_KINDS.indexOf(this.botDiff) + 1) % DIFF_KINDS.length]); sfx.blip(); }
      if (!e) {
        // Csak robotok játszanak: a néző X-re (vagy OPTIONS-re) indít
        if (src === lead) { if ((c.start && !p.start) || (okOf(c) && !okOf(p))) out = 'start'; else if (c.back && !p.back) out = 'back'; }
        continue;
      }
      const ok = okOf(c) && !okOf(p), was = dirOf(p), [x, y] = dirOf(c), dx = x === was[0] ? 0 : x, dy = y === was[1] ? 0 : y, rows = this.rows(e);
      if (!rows.includes(e.row)) e.row = 'ready';
      if (c.start && !p.start && src === lead) out = 'start';
      else if (c.back && !p.back) { if (e.ready) { e.row = 'ready'; this.act(e, 0); } else if (src === lead) out = 'back'; }
      else if (e.ready) { if (ok && src.id.startsWith('kb')) this.act(e, 0); }   // billentyűzeten nincs ○
      else if (dy) { e.row = rows[(rows.indexOf(e.row) + dy + rows.length) % rows.length]; this.dirty = true; sfx.blip(); }
      else if (ok || (dx && e.row !== 'ready' && e.row !== 'who')) this.act(e, dx || 1);
    }
    return out;
  }
  /** Mindenki kész-e (akinek ki van kapcsolva a kontrollere, arra nem várunk). */
  get allReady() { return this.here.length > 0 && this.here.every((e) => e.ready); }

  private on = new Set<InputSource>();
  /** Mióta nincs meg egy telefon (Infinity: már szóltunk). Kis türelem: legtöbbször magától visszatalál. */
  private offAt = new Map<InputSource, number>();
  private lowWas = '';
  /**
   * Minden lépésben: ki- és bekapcsolt kontrollerek. A menükben a kikapcsolt kontroller játékosa kilép; keep: meccs vagy kupa közben
   * megmarad a helye. Ha csak egy hiányzik, a visszatérő az övé (a böngésző más sorszámot is adhat neki); ha több, a who.ts kérdezi meg.
   * Visszaadja, lekapcsolódott-e most valaki.
   */
  watch(keep: boolean) {
    let gone = false;
    for (const s of this.sources) {
      if (!(s instanceof GamepadSource) || s.connected === this.on.has(s)) continue;
      this.dirty = true;
      const e = this.entryOf(s);
      if (!s.connected) { this.on.delete(s); if (e) e.lost = gone = true; continue; }
      this.on.add(s);
      if (keep && !e && this.lost.length === 1) this.rebind(this.lost[0], s);
    }
    for (const { src } of this.humans) {
      if (!src.id.startsWith('phone-')) continue;
      const at = this.offAt.get(src), now = performance.now();
      if (src.connected) this.offAt.delete(src);
      else if (at === undefined) this.offAt.set(src, now);
      else if (now - at > PHONE_WAIT) { this.offAt.set(src, Infinity); gone = true; }
    }
    const low = this.low.map((e) => e.name).join();
    if (low !== this.lowWas) { this.lowWas = low; this.dirty = true; }
    if (!keep && this.lost.length) { this.roster = this.roster.filter((e) => !e.lost); this.recolor(); sfx.leave(); }
    return gone;
  }
  /** A lekapcsolódott játékos ezzel a kontrollerrel folytatja. */
  private rebind(e: Entry, s: GamepadSource) {
    const src = e.src as GamepadSource;
    if (src !== s) { src.swap(s); this.on.add(src); if (!s.connected) this.on.delete(s); }
    e.lost = false;
    this.recolor();
    src.rumble?.(0.3, 0.3, 120);
    sfx.join(e.slot);
  }

  /** Ajándékbontás és az utána jövő gyakorlás: mindenki a saját színében, csapatok nélkül. */
  plain = false;
  /** Csatlakozás a következő szabad névhez (az ajándékbontásnál szólítva). */
  claim(src: InputSource) { if (!this.full) this.join(src, this.next); }
  /** Üres névsor (az ajándékbontás előtt). */
  clear() { this.roster = []; this.watchers.clear(); this.seats = {}; this.rank.clear(); this.recolor(); }
  /** Melyik kontrolleren ki volt utoljára: visszakapcsolva, újratöltés után őt ajánlja fel.
   *  Csak a lap bezárásáig él (sessionStorage), mert a böngésző újraindítása után más sorszámot kaphatnak a kontrollerek. */
  private seats: Record<string, number> = (() => { try { return JSON.parse(sessionStorage.getItem('kari.seats') ?? '{}'); } catch { return {}; } })();
  lastWho(src: InputSource): number | undefined { return this.seats[src.id]; }
  /** Ki hányadikként jött: visszakapcsolva is ugyanott áll a sorban. */
  private rank = new Map<number, number>();
  private seq = 0;

  /** Ezzel a kontrollerrel ő játszik. */
  bind(src: InputSource, who: number, hue?: number) {
    this.watchers.delete(src);
    if (hue !== undefined && !this.held(src, who, hue)) this.wishes[who] = hue;
    const cur = this.entryOf(src), lost = this.lost.find((e) => e.who === who);
    if (lost && src instanceof GamepadSource) { if (cur) this.leave(cur); this.rebind(lost, src); return; }
    if (!cur) { this.join(src, who); return; }
    if (cur.who === who) return;
    this.rank.delete(cur.who); this.rank.set(who, cur.order);
    cur.who = who; cur.name = nameOf(who); cur.row = 'ready';
    if (who < MAX_PLAYERS) this.seat(cur, who);
    this.roster.sort((a, b) => a.slot - b.slot);
    this.recolor();
    sfx.join(cur.slot);
  }
  /** „Csak nézem”: kilép, és nem kérdezzük újra, amíg △-et nem nyom. */
  sitOut(src: InputSource) { const e = this.entryOf(src); if (e) this.leave(e); this.watchers.add(src); this.dirty = true; }
  /** Csak néznek, és robot sincs elég: négy robot játszik. */
  fill() { if (this.showOnly && this.roster.length < 2 && !this.problem()) while (this.roster.length < MAX_PLAYERS) this.addBot(); }
  private get showOnly() { return !this.humans.length && this.watchers.size > 0; }

  /** Leülteti a helyére; aki ott volt, az övét kapja. */
  private seat(e: Entry, slot: number) {
    const o = this.roster.find((x) => x !== e && x.slot === slot);
    if (o) o.slot = e.slot;
    e.slot = slot;
  }
  /** A felajánlott név: a testvérek közül az első, aki még nincs itt. */
  private get next() { return [0, 1, 2, 3].find((i) => !this.roster.some((e) => e.who === i))!; }

  private switchTeam(e: Entry, d: number) {
    const n = this.teamCount;
    e.team = (e.team + d + n) % n;
    this.recolor();
    sfx.blip();
  }

  private join(src: InputSource, who = src instanceof Bot ? -1 : this.next) {
    // Tele van: az utolsó robot átadja a helyét
    if (this.roster.length >= MAX_PLAYERS) this.leave([...this.roster].reverse().find((e) => botOf(e))!);
    // Csapatmódban a kevesebb tagú csapatba (piros vagy kék) kerül
    const count = (t: number) => this.roster.filter((e) => e.team === t).length, bot = src instanceof Bot, order = this.rank.get(who) ?? ++this.seq;
    const slot = [0, 1, 2, 3].find((i) => !this.roster.some((e) => e.slot === i))!;
    const e: Entry = { src, slot, who, team: count(1) < count(0) ? 1 : 0, name: bot ? this.botName() : nameOf(who), color: COLORS[slot], order, lost: false, ready: bot, row: 'ready' };
    this.roster.push(e);
    if (!bot) { this.rank.set(who, order); if (who < MAX_PLAYERS) this.seat(e, who); }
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
    this.rank.delete(e.who);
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

  /** Miért nem indulhat így a meccs (null: indulhat). */
  problem() {
    if (!this.humans.length && !this.settings.mix && this.settings.game === 'practice' && (this.roster.length || this.watchers.size)) return 'A gyakorláshoz játékos kell!';
    if (this.showOnly && this.roster.length < 2) return null;   // négy robot játszik majd (fill)
    if (!this.roster.length) return 'Még senki sincs itt: nyomjatok X-et a kontrolleren, vagy adjatok hozzá robotot!';
    if (this.settings.cup && this.roster.length < 2) return 'A kupához legalább két játékos kell (robot is lehet: □)!';
    return this.teams && this.roster.length > 1 && new Set(this.roster.map((e) => e.team)).size < 2 ? 'Legalább két csapat kell!' : null;
  }

  /** Ki melyik színt választotta (megmarad); aki nem választott, annak a testvéreknél a saját színe, másnál az első szabad. */
  private wishes: Record<number, number> = (() => { try { return JSON.parse(localStorage.getItem(HUES_KEY) ?? '{}') ?? {}; } catch { return {}; } })();
  private wish(who: number): number | undefined { const h = this.wishes[who]; return HUES[h] ? h : who >= 0 && who < MAX_PLAYERS ? who : undefined; }
  /** Más játékosé-e már ez a szín (a robotok átadják). */
  held(src: InputSource, who: number, h: number) { return this.humans.some((e) => e.src !== src && e.who !== who && e.hue === h); }
  /** A következő szabad szín. */
  nextHue(src: InputSource, who: number, h: number, d: number) {
    do h = (h + d + HUES.length) % HUES.length; while (this.held(src, who, h));
    return h;
  }
  /** Milyen színű lesz, ha ezzel a kontrollerrel ő játszik. */
  hueFor(src: InputSource, who: number) {
    const w = this.wish(who), soft = this.humans.find((e) => e.src !== src && e.who !== who && e.hue === w && this.wish(e.who) !== w);
    return w !== undefined && (soft || !this.held(src, who, w)) ? w : this.entryOf(src)?.hue ?? this.nextHue(src, who, -1, 1);
  }
  /** Mindenkinek más szín: a választott (aki előbb jött, azé), különben ami eddig volt, különben az első szabad. */
  private dye() {
    const all = [...this.humans.sort((a, b) => a.order - b.order), ...this.roster.filter(botOf)], got = new Map<Entry, number>();
    const free = (h: number) => ![...got.values()].includes(h), take = (e: Entry, h?: number) => { if (h !== undefined && !got.has(e) && free(h)) got.set(e, h); };
    for (const e of all) take(e, this.wish(e.who));
    for (const e of all) take(e, e.hue);
    for (const e of all) { take(e, HUES.findIndex((_, h) => free(h))); e.hue = got.get(e); }
    localStorage.setItem(HUES_KEY, JSON.stringify(this.wishes));
  }

  /** Színek: egyéniben saját szín, csapatban a csapat színének árnyalatai. A fénycsík is ezt kapja. */
  private recolor() {
    this.balanceBots();
    this.dye();
    const seen = [0, 0, 0, 0];
    for (const e of this.roster) {
      e.color = this.plain ? COLORS[e.slot] : !this.teams ? HUES[e.hue!] : tint(COLORS[e.team], [0, 0.4, 0.65, 0.8][seen[e.team]++]);
      e.src.setColor?.(e.color, e.name);
    }
    for (const e of this.roster) if (!botOf(e) && !e.lost) this.seats[e.src.id] = e.who;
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

  /** Kontrollersáv a menük alján. */
  strip() {
    const lead = this.leader, fresh = this.sources.some((s) => s instanceof GamepadSource && s.connected && !this.entryOf(s) && !this.watchers.has(s)) && !this.full;
    return this.humans.map((e) => `<span style="--c:${HUES[e.hue!]}"${e.lost ? ' class="off"' : ''}>${e.src === lead ? '★ ' : ''}${esc(e.name)}${e.src.low ? ' · 🔋 merül' : ''}</span>`).join('')
      + (this.showOnly ? '<span class="new">👀 Csak nézem · △: beszállok</span>' : '')
      + (fresh || (!this.humans.length && !this.watchers.size) ? `<span class="new">🎮 ${fresh ? 'Új kontroller: nyomj X-et!' : 'Kapcsolj be egy kontrollert, és nyomj X-et!'}</span>` : '');
  }

  /** A pályaválasztó fölé. */
  summary() { return this.brief().join(' · '); }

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
    $('teamFfRow').hidden = !this.teams;
    $('teamFf').textContent = s[ffKey(s)] ? 'Be: a társadat is éri' : 'Ki: a társadat nem éri';
    $('ffRow').hidden = this.teams || coop || (!s.mix && !!GAMES[s.game].skill);   // fegyver nélkül nincs mit beállítani
    $('cloudRow').hidden = !!goal || coop || practice || timedOnly(s);
    $('clouds').textContent = s.clouds === false ? 'Csak néz' : 'Felhőről hógolyózik';
    $('ff').textContent = s.ff ? 'Bárkit, magadat is' : 'Csak az ellenfelet';
    document.querySelectorAll<HTMLButtonElement>('[data-chaos]').forEach((b) => b.classList.toggle('active', s.chaos.includes(b.dataset.chaos as ChaosKind)));
    $('moreBox').hidden = !this.more || !!s.cup;
    $('moreArrow').textContent = this.more ? '▴' : '▾';
    $('setupNext').textContent = 'Tovább: pálya ▶';
    const bots = this.roster.length - this.humans.length;
    $('bots').textContent = String(bots);
    $('botDiffRow').hidden = !bots;
    $('botDiff').textContent = DIFFS[this.botDiff];
    // Játékoskártyák
    const roster = $('roster');
    // Névírás közben nem rajzoljuk újra (elveszne a beírt szöveg); utána igen
    if (this.editing !== null && roster.contains(document.activeElement) && roster.querySelector('input.nameEdit')) { this.dirty = true; return; }
    const lead = this.leader;
    const line = (e: Entry, r: Row, label: string, val: string) => `<div class="prow${e.row === r && !e.ready ? ' on' : ''}" data-row="${r}"><span>${label}</span><b>${val}</b></div>`;
    const card = (e: Entry) => `<div class="pcard${this.shown.has(e.slot) ? '' : ' join'}${e.ready ? ' ready' : ''}${botOf(e) ? ' bot' : ''}" data-slot="${e.slot}" style="--c:${e.color}"><button class="kick" title="Kirúgás">×</button><canvas></canvas>`
      + `<div class="nm" title="Kattints a név beírásához">${this.editing === e.slot ? `<input class="nameEdit" maxlength="12" placeholder="${PEOPLE[e.who]}" value="${esc(names[e.who] ?? '')}">`
        : `${e.src === lead ? '<span class="lead" title="Ő irányít">★</span> ' : ''}${phoneMark(e.src)}${esc(e.name)}${wins[e.name] ? ` <span class="wins">🏆${wins[e.name]}</span>` : ''}`}</div>`
      + (botOf(e) ? `<div class="note">robot · ${DIFFS[this.botDiff].toLowerCase()}</div>` + (this.teams ? `<div class="note" style="color:${COLORS[e.team]}">${TEAM_NAMES[e.team]} csapat</div>` : '')
        : e.lost ? '<div class="note">Kikapcsolt a kontrollere</div>'
        : (e.src.low ? '<div class="note low">🔋 Merül a kontroller</div>' : '') + line(e, 'who', 'Játékos', 'csere…')
          + (canFace(e.name) ? line(e, 'face', 'Fej', `◀ ${faceOf(e.name) ? 'fénykép' : 'rajzolt'} ▶`) : '')
          + (this.teams ? line(e, 'team', 'Csapat', `<i style="color:${COLORS[e.team]}">◀ ${TEAM_NAMES[e.team]} ▶</i>`) : line(e, 'color', 'Szín', `<i style="color:${e.color}">◀ ${HUE_NAMES[e.hue!]} ▶</i>`))
          + `<div class="prow go${e.row === 'ready' && !e.ready ? ' on' : ''}" data-row="ready">${e.ready ? '✓ KÉSZ' : 'X: kész vagyok'}</div>`)
      + '</div>';
    roster.innerHTML = this.roster.map(card).join('') + (this.roster.length >= MAX_PLAYERS ? '' : '<div class="pcard empty"><span>🎮</span>Játszol te is?<br>Nyomj X-et!</div>');
    const wait = this.here.filter((e) => !e.ready).map((e) => e.name), bad = this.problem();
    const show = this.humans.length ? null : `${this.roster.length < 2 ? 'Négy robot játszik' : 'Csak a robotok játszanak'}${this.watchers.size ? ' · X: indulás · △: beszállok' : ''}`;
    $('teamsMsg').textContent = bad ?? show ?? (wait.length ? `Még nem kész: ${wait.join(', ')}` : 'Indulunk!');
    $('teamsMsg').classList.toggle('bad', !!bad);
    this.shown = new Set(this.roster.map((e) => e.slot));
  }
}
