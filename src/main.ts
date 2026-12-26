import { Bot } from './bot';
import { Cup, type SavedCup } from './cup';
import { Editor } from './editor';
import { Game } from './game';
import { gamepadSources } from './gamepad';
import { Intro, introSeen } from './intro';
import { type InputSource, keyboardSources } from './input';
import { renderSVG } from 'uqr';
import { addWins, esc, gameLabel, GAMES, Lobby, type Pick, wins } from './lobby';
import { initLights, lightCount, lightsSupported, requestLights, speakers } from './lights';
import { isPadSound, isRumble, loadPadSounds, padSoundOn, reportsOf, togglePadSound, toggleRumble } from './padsound';
import { Player } from './player';
import { drawFigure, Flow, IDLE } from './render';
import { PhoneHost } from './phonehost';
import { Podium } from './podium';
import { initAudio, isMuted, sfx, toggleMute } from './sfx';
import { isMusicOn, setMood, toggleMusic } from './music';
import { faceUp, hasFaces, isFaces, toggleFaces, unlockFaces } from './faces';
import { drawSnow, isXmas, toggleXmas } from './xmas';
import { isHighlights, Replay, toggleHighlights } from './replay';
import { portrait, WhoBox } from './who';
import { World } from './world';
import { lastLevelName, type Level, listSaved, loadNamed, migrateCurrent, seedPresets, setLastLevelName } from './level';
import { LevelPicker } from './levels';
import { type MenuPress, Nav, Pad } from './menu';
import { Teach } from './teach';

const DT = 1 / 60;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const editor = new Editor(canvas);
const sources: InputSource[] = [...keyboardSources(), ...gamepadSources()];

/** Menü: játék → szabályok → pálya (→ szerkesztő) → játékosok → meccs → eredmény. */
type Screen = 'lobby' | 'games' | 'setup' | 'levels' | 'edit' | 'match' | 'results' | 'cup' | 'podium' | 'intro';
const STEPS: Screen[] = ['games', 'setup', 'levels', 'lobby'];
let screen: Screen = 'games';
migrateCurrent();
seedPresets();
let level: Level | null = null;
let game: Game | null = null;
let paused = false;
/** Kari-kupa: a futó kupa; a végén a dobogó; az ajándékbontás. */
let cup: Cup | null = null;
let podium: Podium | null = null;
let intro: Intro | null = null;
/** Az ajándékbontás utáni első gyakorlás (utána a játékválasztó jön); a gyakorlás kis bemutatója. */
let first = false;
let teach: Teach | null = null;
/** Behangolás: pályaválasztás és szerkesztés után ide tér vissza. */
let tuning: Screen | null = null;
/** Meccs utáni gyors váltás: csak a játékot vagy a pályát választják, és rögtön indul (a többi marad, ahogy volt). */
let quick = false;
/** Mikor léptünk a képernyőre (a meccs végén nyomkodott gomb ne lépjen rögtön tovább). */
let enteredAt = 0;
const justEntered = () => performance.now() - enteredAt < 1200;
let showSolid = true;
const lobby = new Lobby(sources);
const picker = new LevelPicker(
  (name, l) => { if (tuning) { editor.open(name, true); setScreen('edit'); return; } level = l; setLastLevelName(name); if (quick || cup) launch(); else setScreen('lobby'); },
  (name) => { editor.open(name); setScreen('edit'); },
  () => { editor.open(null); editor.generate(); setScreen('edit'); });
const who = new WhoBox(sources, lobby);
lobby.onWho = (s) => who.ask(s);
const $ = (id: string) => document.getElementById(id)!;
/** Kijelölés képernyőnként; a játékleírás a kijelölt kártyát követi. */
const navs: Partial<Record<Screen, Nav>> = {
  lobby: new Nav($('lobby'), undefined, $('corner')), games: new Nav($('games'), (el) => lobby.describe(el.dataset.game), $('corner')), setup: new Nav($('setup'), undefined, $('corner')),
  levels: new Nav($('levels'), undefined, $('corner')), results: new Nav($('results'), undefined, $('corner')),
  cup: new Nav($('cup'), undefined, $('corner')), podium: new Nav($('podium'), undefined, $('corner')),
};
const pauseNav = new Nav($('pause'), undefined, $('corner'));
/** Hova kerül a kijelölés, amikor a képernyőre lépünk. */
const firstFocus: Partial<Record<Screen, () => HTMLElement | null>> = {
  lobby: () => $('lobbyStart'), games: () => document.querySelector<HTMLElement>('#gameGrid .active'), setup: () => $('setupNext'),
  levels: () => picker.initial(), results: () => $('rAgain'), cup: () => $('cupGo'), podium: () => $('podAgain'),
};
/** Indul a meccs (kupánál a kupa), ha indulhat; különben a Játékosoknál látszik, mi hiányzik. */
function launch() {
  lobby.fill();
  if (lobby.problem()) { if (screen === 'lobby') sfx.blip(); else setScreen('lobby'); return; }
  if (!level) { setScreen('levels'); return; }
  if (lobby.settings.cup) openCup(); else startMatch();
}
/** A legutóbbi pálya, ha még megvan. */
const lastLevel = () => loadNamed(lastLevelName() ?? '') ?? loadNamed(listSaved()[0] ?? '');
/** Mint legutóbb: ugyanaz a játék és pálya, csak a játékosok jönnek. */
function again() { level = lastLevel(); setScreen(level ? 'lobby' : 'levels'); }
/** Lépések a menüben: vissza. */
function back() {
  // Gyors váltásból a rendes menübe (a pályáról a játékokhoz)
  if (quick) { quick = false; setScreen('games'); return; }
  if (tuning && screen === 'levels') { setScreen(tuning); return; }
  const to: Partial<Record<Screen, Screen>> = { setup: 'games', levels: 'setup', lobby: 'levels', results: 'games', cup: 'lobby', podium: 'games' };
  if (to[screen]) setScreen(to[screen]!);
}
document.querySelectorAll<HTMLButtonElement>('[data-game]').forEach((b) => b.addEventListener('click', () => pickGame(b.dataset.game as Pick)));
/** Játék választása: rendesen jönnek a további lépések; gyors váltásnál rögtön indul, ha így indulhat. */
function pickGame(k: Pick) {
  dropCup(); lobby.pick(k);
  if (!quick) { setScreen('setup'); return; }
  launch();
}
/** Meccs után vagy közben: másik játék (ugyanazokkal, ugyanitt) vagy másik pálya (ugyanaz a játék). */
function switchTo(s: 'games' | 'levels') { quick = lobby.roster.length > 0 && !!level; if (s === 'games') dropCup(); setScreen(s); }
function toMenu() { quick = false; dropCup(); setScreen('games'); }
editor.onDone = (name) => { if (tuning && name) setLastLevelName(name); setScreen(tuning ?? 'levels'); };
editor.onBack = () => setScreen('levels');
// Telefonos kontrollerek: QR-kód a lobbiban, a csatlakozó telefon új bemenetforrás lesz
const phones = new PhoneHost(sources, () => { lobby.refresh(); showPhoneBox(); updatePads(); });
let qrFor = '';
function showPhoneBox() {
  if (phones.url !== qrFor && phones.peerId) {
    qrFor = phones.url;
    document.getElementById('qr')!.innerHTML = renderSVG(qrFor, { border: 2 });
  }
  const n = phones.phones.filter((p) => p.connected).length;
  document.getElementById('phoneBox')!.dataset.status = phones.status;
  document.getElementById('phoneTxt')!.textContent = phones.status === 'ready'
    ? `Telefonnal is lehet: olvasd be! (a laptoppal egy Wi-Fi-n)${n ? ` · ${n} telefon` : ''}`
    : phones.status === 'connecting' ? 'Telefonos kapcsolat előkészítése…' : 'Telefonhoz internet kell';
}
showPhoneBox();

function setScreen(s: Screen) {
  screen = s;
  document.body.dataset.screen = s;
  editor.enabled = s === 'edit';
  paused = false;
  replay.stop();
  document.body.classList.remove('paused', 'replay');
  if (s !== 'levels' && s !== 'edit') tuning = null;
  document.body.classList.toggle('tuning', !!tuning);
  if (s !== 'match') first = false;
  if (s !== 'games' && s !== 'levels' && s !== 'edit') quick = false;
  document.body.classList.toggle('quick', quick);
  $('gamesSub').textContent = quick ? `Másik játék: rögtön indul, ugyanazokkal, ugyanitt (${lastLevelName() ?? 'ezen a pályán'})` : 'Mit játsszunk?';
  lobby.plain = s === 'intro' || first;
  teach?.dispose(); teach = null;
  if (s !== 'match' && s !== 'results') { game?.dispose(); game = null; resize(); }
  podium?.dispose(); podium = null; intro?.dispose(); intro = null;
  if (s === 'podium') podium = new Podium(canvas, cup!);
  if (s === 'intro') intro = new Intro(canvas, sources, lobby);
  document.body.classList.toggle('wrapped', !!intro);
  enteredAt = performance.now();
  if (s === 'lobby') lobby.fill();
  if (s === 'intro' || s === 'cup' || s === 'games' || s === 'setup' || s === 'lobby') lobby.enter();
  if (s === 'levels') { picker.enter(!!tuning); $('levelsGame').textContent = tuning ? 'Utána a szerkesztőben a bútorok sarkaihoz húzhatod.' : lobby.summary(); }
  lobby.render();
  const nav = navs[s];
  if (nav) { nav.focus(null); nav.ensure(firstFocus[s]?.()); }
  pad.reset();
}

/**
 * A vászon belső felbontása az ablakhoz igazodik. Meccs közben nem: a pálya a kezdéskori méretre épült,
 * ezért ilyenkor a böngésző nyújtja rá a képet a teljes ablakra (így a vonalak ugyanoda esnek, mint
 * menüből indítva), és a következő körtől épül az új méretre.
 */
function resize() {
  if (game) return;
  const dpr = devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

/** Visszajátszás a meccs végén: a legjobb jelenetek és a döntő pillanat. */
const replay = new Replay();

function startMatch() {
  lobby.fill();
  if (!first && lobby.problem()) { setScreen('lobby'); return; }   // pl. az eredménynél mindenki kikapcsolta a kontrollerét
  game?.dispose(); game = null;
  resize();
  const world = new World(level!, canvas.width, canvas.height);
  game = first ? new Game(world, { ...lobby.settings, game: 'practice', mode: 'ffa', mix: false, cup: false, chaos: [] }, lobby.roster) : cup ? new Game(world, cup.settings(lobby.settings), cup.roster(lobby.roster)) : new Game(world, { ...lobby.settings, game: lobby.nextGame() }, lobby.roster);
  if (first) game.guide = { at: 0, since: 0, okAt: Infinity };
  for (const e of lobby.roster) if (e.src instanceof Bot) e.src.attach(game);
  setScreen('match');
  replay.reset(game);
}

/** Ajándékbontás után rögtön gyakorlás a behangolt (legutóbbi) pályán. */
function startPractice() {
  level = lastLevel();
  if (!lobby.roster.length || !level) { setScreen('games'); return; }
  dropCup(); first = true;
  startMatch();
}

/** A kupa állása minden kör után mentve: újratöltés (F5) után ugyanonnan folytatható, ha megint a Kari-kupát indítják. */
const CUP_KEY = 'kari.cup', CUP_KEEP = 2 * 3600e3;
function savedCup() {
  try {
    const c: SavedCup = JSON.parse(localStorage.getItem(CUP_KEY)!);
    return Date.now() - c.at < CUP_KEEP && c.rounds === lobby.cupRounds ? new Cup(c.rounds, c) : null;
  } catch { return null; }
}
/** Abbahagyták a kupát (a mentett csak akkor vész el, ha épp ez ment). */
function dropCup() { if (cup) localStorage.removeItem(CUP_KEY); cup = null; }

/** A kupa állása és a következő kör (új kupánál az első). */
function openCup() {
  if (!cup || cup.over || cup.rounds !== lobby.cupRounds) cup = savedCup() ?? new Cup(lobby.cupRounds);
  cup.plan(lobby.cupSkip, lobby.cupFinal);
  cup.enroll(lobby.roster);
  if (!cup.done.length) dancers = [];
  const c = cup, last = c.done.at(-1), top = Math.max(1, ...c.members.map((m) => m.total)), g = GAMES[c.kind];
  $('cupTitle').textContent = last ? last.title : '🏆 Kari-kupa';
  $('cupTitle').style.color = last ? last.color : '#ffd23b';
  $('cupTrack').innerHTML = c.track().map((t, i) => `<div class="${t.state}"><span class="ic">${t.icon}</span>${t.name}${i === c.rounds - 1 ? ' <b>2×</b>' : ''}</div>`).join('');
  $('cupRows').innerHTML = last ? c.standings.map((m) => `<div class="crow" style="--c:${m.color}"><span class="pl">${c.placeOf(m)}.</span><span class="nm">${esc(m.name)}</span>`
    + `<span class="bar"><i style="width:${(m.total / top) * 100}%"></i></span><span class="plus">+${m.last}</span><span class="tot">${m.total}</span></div>`).join('')
    : '<div class="rule">Helyezésenként 5, 3, 2, 1 pont jár, a döntő duplán számít.</div>';
  const teams = c.teams?.map((t, i) => `<span style="color:${i ? '#3b8bff' : '#ff3b3b'}">${t.map((m) => esc(m.name)).join(' + ')}</span>`).join(' – ');
  $('cupNext').innerHTML = `<h2>${c.double ? 'Döntő, dupla pontért' : `${c.round + 1}. kör`}: ${gameLabel(c.kind).join(' ')}</h2>${teams ? `<div class="teams">${teams}</div>` : ''}<p>${g.desc}</p>`;
  $('cupGo').textContent = `${c.double ? 'Döntő' : `${c.round + 1}. kör`} ▶`;
  setScreen('cup');
}

/** Kupa vége: dobogó és díjak. */
function openPodium() {
  const c = cup!, first = c.standings.filter((m) => c.placeOf(m) === 1), awards = c.awards();
  $('podiumTitle').textContent = `🏆 ${first.map((m) => m.name).join(' és ')} nyerte a Kari-kupát!`;
  $('podiumTitle').style.color = first.length > 1 ? '#ffd23b' : first[0].color;
  $('awards').innerHTML = c.standings.map((m, i, all) => { const a = awards.get(m.slot)!, next = all[i + 1], byFinal = next?.total === m.total && m.last > next.last; return `<div class="award" style="--c:${m.color};animation-delay:${0.3 + i * 0.5}s"><span class="ic">${a.icon}</span><b>${esc(m.name)}</b><span class="ti">${a.title}</span><small>${a.text}</small><small class="pts">${m.total} pont${byFinal ? ', jobb döntő' : ''}</small></div>`; }).join('');
  $('podium').classList.remove('ready');
  setScreen('podium');
}

/** Az eredmények mellett táncoló győztesek (csapatnál mind, ugyanazt a táncot), és mióta. */
let dancers: { name: string; color: string; flow: Flow }[] = [], dancedAt = 0, dancedT = 0;
/** Egymás után ezeket táncolják (magasba emelt karokkal kezdik), és mennyi ideig egyet (mp). */
const WIN_DANCES = [11, 0, 14, 4, 13, 1, 15, 3, 12, 5, 9], WIN_T = 2.4;

function drawDancers() {
  const cv = document.querySelector<HTMLCanvasElement>(`#${screen} .winners`);
  if (!cv) return;
  cv.hidden = !dancers.length;
  if (cv.hidden) return;
  // Egy-két figura a táblázattal egymagas, többen kisebbek (hogy mellé férjenek)
  const vh = dancers.length > 2 ? 24 : 32, H = Math.round((innerHeight * vh * devicePixelRatio) / 100), s = H * (dancers.some((d) => faceUp(d.name)) ? 0.42 : 0.52), gap = s * 1.02, W = Math.round(gap * dancers.length + s * 0.3), t = performance.now() / 1000 - dancedAt, c = cv.getContext('2d')!;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.height = `${vh}vh`; }
  c.clearRect(0, 0, W, H);
  dancers.forEach((d, i) => {
    const x = W / 2 + (i - (dancers.length - 1) / 2) * gap, y = H * 0.87;
    c.save();
    c.globalAlpha = 0.3; c.fillStyle = d.color;
    c.beginPath(); c.ellipse(x, y + 0.03 * s, 0.4 * s, 0.07 * s, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    const kind = WIN_DANCES[Math.floor(t / WIN_T) % WIN_DANCES.length];
    drawFigure(c, x, y, s, d.color, d.flow.step({ ...IDLE, t, facing: 0, crown: true, face: d.name, dance: { kind, t: t % WIN_T, side: 1 } }, `${kind}`, t - dancedT));
    if (dancers.length < 2) return;
    c.fillStyle = d.color; c.textAlign = 'center'; c.font = `bold ${Math.round(Math.min(0.17, 1.6 / d.name.length) * s)}px system-ui, sans-serif`;
    c.fillText(d.name, x, H * 0.985);
  });
  dancedT = t;
}

function showResults() {
  const r = game!.result();
  dancers = r.rows.filter((x) => r.winners.includes(x.name) || game!.kind === 'practice').map(({ name, color }) => ({ name, color, flow: new Flow() }));
  dancedAt = performance.now() / 1000; dancedT = 0;
  if (first) { setScreen('games'); return; }
  addWins(r.winners);
  if (cup) {
    cup.finish(game!);
    if (cup.over) { localStorage.removeItem(CUP_KEY); openPodium(); } else { localStorage.setItem(CUP_KEY, JSON.stringify(cup.save())); openCup(); }
    return;
  }
  const title = document.getElementById('resultTitle')!;
  title.textContent = r.title;
  title.style.color = r.color;
  document.getElementById('resultSub')!.textContent = r.sub ?? '';
  document.getElementById('results')!.classList.toggle('coop', !!r.coop);   // együtt játszottak: nincs helyezés
  document.getElementById('results')!.classList.toggle('skill', !!GAMES[game!.kind].skill);   // itt a kiütés nem számít
  document.getElementById('resultRows')!.innerHTML = r.rows.map((x) =>
    `<tr><td>${x.place}.</td><td style="color:${x.color}">${esc(x.name)}</td><td>${x.kills}</td><td>${x.deaths}</td><td>${x.score}</td><td class="wins">${wins[x.name] ?? 0}</td></tr>`).join('');
  document.getElementById('resultScoreHead')!.textContent = r.scoreLabel;
  setScreen('results');
}

function togglePause() {
  paused = !paused;
  sfx.pause(paused);
  document.body.classList.toggle('paused', paused);
  if (paused) { updateLinesBtn(); pad.reset(); pauseNav.focus(null); pauseNav.ensure($('pResume')); }
}

// Menü meccs közben (⚙, Esc, OPTIONS): folytatás, újrakezdés, pályaváltás, lobbi, beállítások
const click = (id: string, fn: () => void) => {
  const b = document.getElementById(id)!;
  b.onclick = () => { b.blur(); fn(); };
};
click('menuBtn', () => { if (screen === 'match' && !paused) togglePause(); });
click('pResume', () => { if (paused) togglePause(); });
click('pRestart', () => startMatch());
click('pLevels', () => switchTo('levels'));
click('pGames', () => switchTo('games'));
click('pMenu', toMenu);
// Eredmény után
click('rAgain', () => { if (screen === 'results') startMatch(); });
click('rLevels', () => switchTo('levels'));
click('rGames', () => switchTo('games'));
click('rMenu', toMenu);
// Kupa, ajándékbontás
click('cupGo', () => { if (screen === 'cup') startMatch(); });
click('cupLevel', () => setScreen('levels'));
click('cupPlayers', () => setScreen('lobby'));
click('podAgain', () => { if (podium?.ready) { cup = null; openCup(); } });
click('podGames', () => { if (podium?.ready) switchTo('games'); });
click('podMenu', () => { if (podium?.ready) toMenu(); });
click('gift', () => setScreen('intro'));
const tune = () => { tuning = screen; setScreen('levels'); };
click('tune', tune);
click('introTune', tune);
addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button')) intro?.poke(); });
// Menülépések
click('lobbyStart', launch);
click('lobbyBack', back);
click('lobbyQuick', again);
click('setupNext', () => setScreen('levels'));
click('levelsBack', back);
// Felső sáv: a korábbi lépésekre vissza lehet ugrani
document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
  b.onclick = () => { b.blur(); const to = b.dataset.step as Screen; if (STEPS.indexOf(to) < STEPS.indexOf(screen)) setScreen(to); };
});
const updateLinesBtn = () => { document.getElementById('pLines')!.textContent = showSolid ? 'Látszik' : 'Rejtve'; };
click('pLines', () => { showSolid = !showSolid; updateLinesBtn(); });

/**
 * Kontrollerek a menükben: egyedül a ★ irányít (az elsőként csatlakozott). A szünetet is ő kéri. A Játékosoknál mindenki a saját kártyáját állítja.
 * A billentyűzet a nyilakkal, Enterrel és Esc-kel mindig lépked (lent).
 */
const pad = new Pad(sources);
/** Mióta kész mindenki a Játékosoknál (mp). */
let readyT = 0;
/** Hol lehet új kontrollerrel belépni. */
const canJoin = () => STEPS.includes(screen) || screen === 'results' || screen === 'cup' || (screen === 'match' && paused);
const move = (nav: Nav | undefined, m: MenuPress) => { if (m.dx || m.dy) nav?.move(m.dx, m.dy); };

function step(dt: number) {
  const live = screen === 'match' && !paused && !replay.playing, keep = screen === 'match' || screen === 'intro' || !!cup;
  if (lobby.watch(keep) && live && game && !game.finished) togglePause();
  const was = who.open;
  if (who.step(canJoin(), keep && screen !== 'lobby', screen === 'lobby', screen !== 'levels')) return;
  if (was) { pad.reset(); lobby.sync(); }   // a választás gombja a menüben már ne számítson
  const m = pad.read(lobby.leader), nav = navs[screen];
  switch (screen) {
    case 'lobby': {
      const act = lobby.update();
      if (act === 'back') { back(); return; }
      readyT = lobby.allReady && !lobby.problem() ? readyT + dt : 0;
      if (act === 'start' || readyT > 0.8) { readyT = 0; launch(); }
      return;
    }
    case 'games':
      move(nav, m);
      if (quick && m.back) back(); else if (m.start && lobby.hasLast && !quick) again(); else if (m.ok || m.start) nav!.activate();
      return;
    case 'levels':
      move(nav, m);
      if (m.back) back(); else if (m.ok || m.start) nav!.activate(); else if (m.edit) picker.edit(nav!.el);
      return;
    case 'setup':
      move(nav, m);
      if (m.back) back(); else if (m.start) setScreen('levels'); else if (m.ok) nav!.activate();
      return;
    case 'results':
      move(nav, m);
      if (m.start) startMatch(); else if (m.back) toMenu(); else if (m.ok) nav!.activate();
      return;
    case 'cup':
      if (justEntered()) return;
      move(nav, m);
      if (m.start) startMatch(); else if (m.ok) nav!.activate();
      return;
    case 'podium':
      podium!.update(dt);
      if (!podium!.ready) return;
      $('podium').classList.add('ready');
      move(nav, m);
      if (m.ok) nav!.activate();
      return;
    case 'intro':
      if (intro!.update(dt)) startPractice(); else document.body.classList.toggle('wrapped', intro!.wrapped);
      return;
    case 'match':
      if (!game) return;
      if (replay.playing) {
        if (m.ok) replay.next();
        if (m.start || m.back || replay.update(dt)) showResults();
        return;
      }
      if (paused) {
        move(pauseNav, m);
        if (m.start || m.back) togglePause(); else if (m.ok) pauseNav.activate();
        return;
      }
      if (m.start) { togglePause(); return; }
      game.step(dt);
      cup?.watch(game, dt);
      if (game.kind === 'practice') (teach ??= new Teach()).update(game);
      if (game.readyForResults) { if (replay.start()) document.body.classList.add('replay'); else showResults(); }
  }
}

async function fullscreen() {
  if (document.fullscreenElement) { await document.exitFullscreen(); return; }
  // Ha van második kijelző (projektor), azon nyílik meg. Chrome egyszer engedélyt kér hozzá.
  try {
    const getScreens = (window as any).getScreenDetails;
    if (getScreens) {
      const d = await getScreens.call(window);
      const other = d.screens.find((s: any) => s !== d.currentScreen);
      if (other) { await document.documentElement.requestFullscreen({ screen: other } as FullscreenOptions); return; }
    }
  } catch { /* nincs engedély vagy nincs második kijelző */ }
  await document.documentElement.requestFullscreen().catch(() => {});
}

// Kontroller fénycsík (WebHID)
const lightsBtn = document.getElementById('lights') as HTMLButtonElement;
const updateLightsBtn = () => { lightsBtn.textContent = `Kontroller fények (${lightCount()})`; updatePads(); };
if (lightsSupported) {
  initLights(updateLightsBtn).then(updateLightsBtn);
  lightsBtn.onclick = () => requestLights().catch(() => {}).then(updateLightsBtn);
} else lightsBtn.hidden = true;

// Kontrollerek rezgése és hangja. Bekapcsoláskor mindegyik rezzen, illetve megszólal: rögtön kiderül, melyik tudja
function updatePads() {
  $('rumble').textContent = isRumble() ? 'Be' : 'Ki';
  $('padSound').textContent = isPadSound() ? `Be (${speakers().length + phones.phones.filter((p) => p.connected).length})` : 'Ki';
}
updatePads();
click('rumble', () => {
  if (toggleRumble()) for (const s of sources) s.rumble?.(0.6, 0.6, 250);
  for (const p of phones.phones) p.hello();
  updatePads();
});
if (isPadSound()) loadPadSounds();
click('padSound', async () => {
  const on = togglePadSound();
  updatePads();
  if (!on) return;
  if (lightsSupported && !lightCount()) await requestLights().catch(() => {});   // a hangszóróhoz ugyanaz az engedély kell, mint a fényekhez
  await loadPadSounds();
  updatePads();
  if (!padSoundOn()) return;
  for (const d of speakers()) d.play!(reportsOf('point'));
  for (const p of phones.phones) p.sound('point');
});

initAudio();
const updateMuteBtn = (m: boolean) => { $('mute').textContent = m ? 'Ki' : 'Be'; };
updateMuteBtn(isMuted());
click('mute', () => updateMuteBtn(toggleMute()));
const updateMusicBtn = () => { $('music').textContent = isMusicOn() ? 'Be' : 'Ki'; };
updateMusicBtn();
click('music', () => { toggleMusic(); updateMusicBtn(); });
const xmasBtn = document.getElementById('xmas')!, title = $('hello');
const updateXmas = () => { xmasBtn.textContent = isXmas() ? 'Be' : 'Ki'; title.textContent = isXmas() ? '🎄 Boldog karácsonyt! 🎄' : 'Kari-játék'; };
updateXmas();
xmasBtn.onclick = () => { xmasBtn.blur(); toggleXmas(); updateXmas(); };
// Fejek: a kulcs a cím végén jön (#…), vagy a gombra kattintva írható be; egyszer kell, utána a böngésző megjegyzi
const facesBtn = $('faces');
const updateFaces = () => { facesBtn.textContent = isFaces() ? 'Be' : hasFaces() ? 'Ki' : 'Kód…'; };
updateFaces();
const unlock = (code: string) => unlockFaces(code).then(updateFaces, () => { if (!hasFaces()) facesBtn.textContent = 'Rossz kód'; });
facesBtn.onclick = () => {
  facesBtn.blur();
  if (hasFaces()) { toggleFaces(); updateFaces(); return; }
  const code = prompt('A fejek kódja:');
  if (code) unlock(code);
};
const hashCode = () => { if (location.hash.length > 1) unlock(location.hash); };
hashCode();
addEventListener('hashchange', hashCode);
const updateHl = () => { $('highlights').textContent = isHighlights() ? 'Be' : 'Ki'; };
updateHl();
click('highlights', () => { toggleHighlights(); updateHl(); });

document.querySelectorAll<HTMLButtonElement>('[data-act="fullscreen"]').forEach((b) => { b.onclick = () => { b.blur(); fullscreen(); }; });
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  // A menükben (és szünetben) a nyilak a kijelölést mozgatják, az Enter kiválaszt
  // (a nyilakat a billentyűzetes játékos kezelője már lefoglalja, azért itt nem nézzük a defaultPrevented-et)
  if (replay.playing && ['Enter', 'Escape', 'KeyP'].includes(e.code)) { showResults(); return; }
  const nav = who.open ? undefined : screen === 'match' ? (paused ? pauseNav : undefined) : navs[screen];
  if (nav && ARROWS[e.code]) { nav.move(...ARROWS[e.code]); return; }
  if (e.defaultPrevented) return;
  if (who.open) { if (e.code === 'Escape') who.close(); return; }
  if (intro && !e.repeat && e.code === 'Enter') { intro.poke(); return; }
  if (intro && e.code === 'Escape') { setScreen('games'); return; }
  if (e.code === 'KeyF' && screen !== 'match') fullscreen();
  else if (e.code === 'Enter') {
    if (screen === 'cup' && justEntered()) return;
    if (screen === 'edit') editor.done();
    else if (nav) nav.activate();
  } else if (e.code === 'Escape') {
    if (screen === 'edit') editor.done();
    else if (screen === 'match') togglePause();
    else back();
  } else if (e.code === 'KeyP' && screen === 'match') togglePause();
  else if (e.code === 'KeyM') updateMuteBtn(toggleMute());
  else if (e.code === 'KeyN') { toggleMusic(); updateMusicBtn(); }
  else if (e.code === 'KeyL' && game) { showSolid = !showSolid; updateLinesBtn(); }
});

/** Játékosok: a kártyákon a figurák; aki kész, táncol. */
function drawCards() {
  const t = performance.now() / 1000;
  document.querySelectorAll<HTMLCanvasElement>('#roster [data-slot] canvas').forEach((cv) => {
    const e = lobby.roster.find((x) => String(x.slot) === cv.parentElement!.dataset.slot);
    if (e) portrait(cv, e.name, e.color, t, e.ready && e.who >= 0 ? [0, 4, 1, 3][e.slot] : -1);
  });
}

/** Alul, a menükben: kinél van kontroller, és mi a dolga annak, akinél új van; szünetben a lekapcsolódottak. */
let padsHtml = '', lostTxt = '';
function showPads() {
  const html = !canJoin() || screen === 'lobby' || screen === 'match' ? '' : lobby.strip();
  if (html !== padsHtml) $('pads').innerHTML = padsHtml = html;
  const names = (l: { name: string }[]) => l.map((e) => e.name).join(', '), lost = names(lobby.lost), away = names(lobby.away), low = names(lobby.low);
  const txt = [lost && `🎮 Kikapcsolt: ${lost}. Kapcsold be a kontrollert (PS gomb), és nyomj rajta X-et!`,
    away && `📱 Nem érhető el a telefon: ${away}. Ha a képernyője él, magától visszatalál.`, low && `🔋 Merül a kontroller: ${low}. Tedd töltőre!`].filter(Boolean).join('\n');
  if (txt !== lostTxt) $('pauseMsg').textContent = lostTxt = txt;
}

function draw() {
  if (screen === 'edit') { editor.draw(ctx); return; }
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (isXmas()) drawSnow(ctx, canvas.width, canvas.height, performance.now() / 1000);
  if (STEPS.includes(screen)) { lobby.render(); navs[screen]?.ensure(); }
  if (screen === 'lobby') drawCards();
  who.draw(performance.now() / 1000);
  showPads();
  if (screen === 'results' || screen === 'cup') drawDancers();
  podium?.draw(ctx);
  intro?.draw(ctx, performance.now() / 1000);
  if (replay.playing) replay.render(ctx, performance.now() / 1000);
  else if (game) { replay.draw(ctx, game, showSolid); teach?.draw(ctx, game); }
}

/** Melyik zene szóljon: lobbiban nyugodt, meccsen pörgős (az utolsó percben gyorsabb), visszaszámláláskor csend. */
function currentMood() {
  if (intro) return intro.mood;
  if (screen === 'podium') return podium?.mood ?? 'ceremony';
  if (screen !== 'match') return 'lobby';   // menük, szerkesztő, eredmény
  if (!game) return 'off';
  if (paused) return 'pause';
  if (replay.playing) return 'replay';
  if ((game.countdown > 0 && !game.freeze?.round) || game.finished) return 'off';   // a Fagyos fogócska körei közt szól tovább
  if (game.chairs?.quiet) return 'hush';
  return 'match';
}

/** Ha meccs közben tartósan 45 FPS alá esik, kikapcsoljuk a ragyogást (shadowBlur: a legdrágább rajzolás). */
let slowT = 0, slowN = 0, lowFx = false;
function watchFps(dt: number) {
  if (lowFx || screen !== 'match' || dt > 0.25) return;
  slowT += dt; slowN++;
  if (slowT < 2) return;
  if (slowT / slowN > 1 / 45) {
    lowFx = true;
    Object.defineProperty(ctx, 'shadowBlur', { get: () => 0, set: () => {} });
  }
  slowT = slowN = 0;
}

let last = performance.now(), acc = 0;
function frame(t: number) {
  // Legelöl: egy rajzolási hiba ne állítsa meg a játékot
  requestAnimationFrame(frame);
  const dt = (t - last) / 1000;
  watchFps(dt);
  acc += Math.min(0.1, dt);
  last = t;
  let stepped = false;
  while (acc >= DT) { step(DT); acc -= DT; stepped = true; }
  setMood(currentMood(), Math.min(game?.chairs ? 0.55 : 1, game?.intensity ?? 0));   // Székfoglalóban a végjáték-zene nem indul (elhallgatna közben)
  // 60-nál gyorsabb kijelzőn nincs mit újrarajzolni, ha nem lépett a játék
  if (stepped) draw();
}
requestAnimationFrame(frame);

// Automatikus tesztekhez
(window as any).kari = { editor, lobby, who, Player, World, Game, replay, get game() { return game; }, get screen() { return screen; }, get cup() { return cup; }, get intro() { return intro; }, get podium() { return podium; }, get lowFx() { return lowFx; } };
setScreen(introSeen() ? 'games' : 'intro');

// Kontrollerrel játszva a gép tétlennek hiheti magát: ne aludjon el a kép. Amikor a lap a háttérbe kerül, a böngésző elengedi
const keepAwake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', keepAwake);
keepAwake();

// Offline működés (csak a kész, élesített változatban)
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => {});
