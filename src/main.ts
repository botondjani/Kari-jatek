import { Bot } from './bot';
import { Editor } from './editor';
import { Game } from './game';
import { gamepadSources } from './gamepad';
import { type InputSource, keyboardSources } from './input';
import { renderSVG } from 'uqr';
import { addWins, esc, type GameKind, Lobby, wins } from './lobby';
import { initLights, lightCount, lightsSupported, requestLights } from './lights';
import { Player } from './player';
import { drawFigure, IDLE } from './render';
import { PhoneHost } from './phonehost';
import { initAudio, isMuted, sfx, toggleMute } from './sfx';
import { isMusicOn, setMood, toggleMusic } from './music';
import { drawSnow, isXmas, toggleXmas } from './xmas';
import { Replay } from './replay';
import { World } from './world';
import { type Level, migrateCurrent, seedPresets, setLastLevelName } from './level';
import { LevelPicker } from './levels';
import { type MenuPress, Nav, Pad } from './menu';

const DT = 1 / 60;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const editor = new Editor(canvas);
const sources: InputSource[] = [...keyboardSources(), ...gamepadSources()];

/** Menü: játék → beállítások → játékosok → (csapatok) → pálya (→ szerkesztő) → meccs → eredmény. */
type Screen = 'lobby' | 'games' | 'setup' | 'teams' | 'levels' | 'edit' | 'match' | 'results';
const STEPS: Screen[] = ['games', 'setup', 'lobby', 'teams', 'levels'];
let screen: Screen = 'games';
migrateCurrent();
seedPresets();
let level: Level | null = null;
let game: Game | null = null;
let paused = false;
let showSolid = true;
const lobby = new Lobby(sources);
const picker = new LevelPicker(
  (name, l) => { level = l; setLastLevelName(name); startMatch(); },
  (name) => { editor.open(name); setScreen('edit'); },
  () => { editor.open(null); editor.generate(); setScreen('edit'); },
  () => (lobby.roster.length ? null : 'Még senki nem csatlakozott: a Játékosoknál (3.) nyomjatok X-et a kontrolleren!'));
const $ = (id: string) => document.getElementById(id)!;
/** Kijelölés képernyőnként; a játékleírás a kijelölt kártyát követi. */
const navs: Partial<Record<Screen, Nav>> = {
  lobby: new Nav($('lobby')), games: new Nav($('games'), (el) => lobby.describe(el.dataset.game)), setup: new Nav($('setup')),
  teams: new Nav($('teams')), levels: new Nav($('levels')), results: new Nav($('results')),
};
const pauseNav = new Nav($('pause'));
/** Hova kerül a kijelölés, amikor a képernyőre lépünk. */
const firstFocus: Partial<Record<Screen, () => HTMLElement | null>> = {
  lobby: () => $('lobbyStart'), games: () => document.querySelector<HTMLElement>('#gameGrid .active'), setup: () => $('setupNext'),
  teams: () => $('teamsNext'), levels: () => picker.initial(), results: () => $('rAgain'),
};
/** Lépések a menüben: tovább és vissza. */
const afterPlayers = () => setScreen(lobby.teams ? 'teams' : 'levels');
function afterTeams() {
  if (lobby.teamsProblem()) { sfx.blip(); return; }
  setScreen('levels');
}
function back() {
  const to: Partial<Record<Screen, Screen>> = { setup: 'games', lobby: 'setup', teams: 'lobby', levels: lobby.teams ? 'teams' : 'lobby', results: 'lobby' };
  if (to[screen]) setScreen(to[screen]!);
}
document.querySelectorAll<HTMLButtonElement>('[data-game]').forEach((b) => b.addEventListener('click', () => { lobby.pick(b.dataset.game as GameKind | 'mix'); setScreen('setup'); }));
editor.onDone = () => setScreen('levels');
editor.onBack = () => setScreen('levels');
// Telefonos kontrollerek: QR-kód a lobbiban, a csatlakozó telefon új bemenetforrás lesz
const phones = new PhoneHost(sources, () => { lobby.refresh(); showPhoneBox(); });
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
  document.body.classList.remove('paused');
  if (s !== 'match' && s !== 'results') { game?.dispose(); game = null; resize(); }
  if (s === 'games' || s === 'setup' || s === 'lobby' || s === 'teams') lobby.enter();
  if (s === 'levels') { picker.enter(); $('levelsGame').textContent = lobby.summary(); }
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

/** Visszajátszás a döntő kiütésről; koAt: mikor kezdődött a lassított felvétel (valódi idő, mp), -1: még nem. */
const replay = new Replay();
let koAt = -1;
/** A kiütés előtt és után ennyi másodpercet játszik vissza (utána a lassított felvétel tartama). */
const REPLAY_BEFORE = 2, REPLAY_AFTER = 1.5;

function startMatch() {
  game?.dispose(); game = null;
  resize();
  replay.reset(canvas.width, canvas.height); koAt = -1;
  game = new Game(new World(level!, canvas.width, canvas.height), { ...lobby.settings, game: lobby.nextGame() }, lobby.roster);
  for (const e of lobby.roster) if (e.src instanceof Bot) e.src.attach(game);
  setScreen('match');
}

function showResults() {
  const r = game!.result();
  addWins(r.winners);
  const title = document.getElementById('resultTitle')!;
  title.textContent = r.title;
  title.style.color = r.color;
  document.getElementById('resultSub')!.textContent = r.sub ?? '';
  document.getElementById('results')!.classList.toggle('coop', !!r.coop);   // együtt játszottak: nincs helyezés
  document.getElementById('resultRows')!.innerHTML = r.rows.map((x) =>
    `<tr><td>${x.place}.</td><td style="color:${x.color}">${esc(x.name)}</td><td>${x.kills}</td><td>${x.deaths}</td><td>${x.score}</td><td class="wins">${wins[x.name] ?? 0}</td></tr>`).join('');
  document.getElementById('resultScoreHead')!.textContent = r.scoreLabel;
  setScreen('results');
}

function togglePause() {
  paused = !paused;
  sfx.pause(paused);
  document.body.classList.toggle('paused', paused);
  if (paused) { updateLinesBtn(); pauseNav.focus(null); pauseNav.ensure($('pResume')); }
}

// Menü meccs közben (⚙, Esc, OPTIONS): folytatás, újrakezdés, pályaváltás, lobbi, beállítások
const click = (id: string, fn: () => void) => {
  const b = document.getElementById(id)!;
  b.onclick = () => { b.blur(); fn(); };
};
click('menuBtn', () => { if (screen === 'match' && !paused) togglePause(); });
click('pResume', () => { if (paused) togglePause(); });
click('pRestart', () => startMatch());
click('pLevels', () => setScreen('levels'));
click('pGames', () => setScreen('games'));
click('pLobby', () => setScreen('lobby'));
// Eredmény után
click('rAgain', () => { if (screen === 'results') startMatch(); });
click('rLevels', () => setScreen('levels'));
click('rGames', () => setScreen('games'));
click('rLobby', () => setScreen('lobby'));
// Menülépések
click('lobbyStart', afterPlayers);
click('lobbyBack', back);
click('lobbyQuick', () => setScreen('lobby'));
click('setupNext', () => setScreen('lobby'));
click('teamsNext', afterTeams);
click('levelsBack', back);
// Felső sáv: a korábbi lépésekre vissza lehet ugrani
document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
  b.onclick = () => { b.blur(); const to = b.dataset.step as Screen; if (STEPS.indexOf(to) < STEPS.indexOf(screen)) setScreen(to); };
});
const updateLinesBtn = () => { document.getElementById('pLines')!.textContent = showSolid ? 'Látszik' : 'Rejtve'; };
click('pLines', () => { showSolid = !showSolid; updateLinesBtn(); });

/**
 * Kontrollerek a menükben: csak az 1. játékos (★) lépked (ha senki sincs, bárki); a szünetet bárki kérheti.
 * A billentyűzet a nyilakkal, Enterrel és Esc-kel lépked (lent).
 */
const pad = new Pad(sources);
// A Játékosoknál üresen az X csatlakozás, nem lépkedés
const menuAllowed = (s: InputSource) => { const l = lobby.leader; return l ? s === l : screen !== 'lobby' && !s.id.startsWith('kb'); };
const move = (nav: Nav | undefined, m: MenuPress) => { if (m.dx || m.dy) nav?.move(m.dx, m.dy); };

function step(dt: number) {
  const m = pad.read(menuAllowed), nav = navs[screen];
  switch (screen) {
    case 'lobby':
      lobby.updateJoin();
      move(nav, m);
      if (m.start) afterPlayers(); else if (m.ok) nav!.activate();
      return;
    case 'games':
      lobby.autoJoin();
      move(nav, m);
      if (m.start && lobby.hasLast) setScreen('lobby'); else if (m.ok || m.start) nav!.activate();
      return;
    case 'levels':
      move(nav, m);
      if (m.back) back(); else if (m.ok || m.start) nav!.activate(); else if (m.edit) picker.edit(nav!.el);
      return;
    case 'setup':
      lobby.autoJoin();
      move(nav, m);
      if (m.back) back(); else if (m.start) setScreen('lobby'); else if (m.ok) nav!.activate();
      return;
    case 'teams':
      lobby.updateTeams();   // itt mindenki (a ★ is) a saját csapatát váltja ◀ ▶-tel
      if (m.back) back(); else if (m.ok || m.start) afterTeams();
      return;
    case 'results':
      move(nav, m);
      if (m.start) startMatch(); else if (m.alt) setScreen('levels'); else if (m.back) setScreen('lobby'); else if (m.ok) nav!.activate();
      return;
    case 'match':
      if (!game) return;
      if (replay.playing) {
        if (m.anyStart || m.back || replay.update(dt)) { replay.stop(); showResults(); }
        return;
      }
      if (paused) {
        move(pauseNav, m);
        if (m.anyStart || m.back) togglePause(); else if (m.ok) pauseNav.activate();
        return;
      }
      if (m.anyStart) { togglePause(); return; }
      game.step(dt);
      if (game.slow > 0 && koAt < 0) koAt = performance.now() / 1000;
      if (game.readyForResults && !(koAt >= 0 && replay.start(koAt - REPLAY_BEFORE, koAt + REPLAY_AFTER, koAt))) showResults();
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
const updateLightsBtn = () => { lightsBtn.textContent = `Kontroller fények (${lightCount()})`; };
if (lightsSupported) {
  initLights(updateLightsBtn).then(updateLightsBtn);
  lightsBtn.onclick = () => requestLights().catch(() => {}).then(updateLightsBtn);
} else lightsBtn.hidden = true;

initAudio();
const muteBtns = [document.getElementById('mute')!, document.getElementById('pMute')!];
const updateMuteBtn = (m: boolean) => { for (const b of muteBtns) b.textContent = m ? 'Ki' : 'Be'; };
updateMuteBtn(isMuted());
for (const b of muteBtns) b.onclick = () => { b.blur(); updateMuteBtn(toggleMute()); };
const musicBtns = [document.getElementById('music')!, document.getElementById('pMusic')!];
const updateMusicBtn = () => { for (const b of musicBtns) b.textContent = isMusicOn() ? 'Be' : 'Ki'; };
updateMusicBtn();
for (const b of musicBtns) b.onclick = () => { b.blur(); toggleMusic(); updateMusicBtn(); };
const xmasBtn = document.getElementById('xmas')!, title = $('hello');
const updateXmas = () => { xmasBtn.textContent = isXmas() ? 'Be' : 'Ki'; title.textContent = isXmas() ? '🎄 Boldog karácsonyt! 🎄' : 'Kari-játék'; };
updateXmas();
xmasBtn.onclick = () => { xmasBtn.blur(); toggleXmas(); updateXmas(); };

document.querySelectorAll<HTMLButtonElement>('[data-act="fullscreen"]').forEach((b) => { b.onclick = () => { b.blur(); fullscreen(); }; });
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  // A menükben (és szünetben) a nyilak a kijelölést mozgatják, az Enter kiválaszt
  // (a nyilakat a billentyűzetes játékos kezelője már lefoglalja, azért itt nem nézzük a defaultPrevented-et)
  const nav = screen === 'match' ? (paused ? pauseNav : undefined) : navs[screen];
  if (nav && ARROWS[e.code]) { nav.move(...ARROWS[e.code]); return; }
  if (e.defaultPrevented) return;
  if (e.code === 'KeyF' && screen !== 'match') fullscreen();
  else if (e.code === 'Enter') {
    if (screen === 'edit') editor.done();
    else if (screen === 'teams') afterTeams();
    else if (nav) nav.activate();
  } else if (e.code === 'Escape') {
    if (screen === 'edit') editor.done();
    else if (screen === 'match') togglePause();
    else back();
  } else if (e.code === 'KeyL' && screen === 'results') setScreen('levels');
  else if (e.code === 'KeyP' && screen === 'match') togglePause();
  else if (e.code === 'KeyM') updateMuteBtn(toggleMute());
  else if (e.code === 'KeyN') { toggleMusic(); updateMusicBtn(); }
  else if (e.code === 'KeyL' && game) { showSolid = !showSolid; updateLinesBtn(); }
});

/** Lobbi: a csatlakozott játékosok kis figurái futnak és ugrálnak a kép alján. */
function drawRunners() {
  const W = canvas.width, H = canvas.height, s = H * 0.055, t = performance.now() / 1000;
  const colors = lobby.roster.length ? lobby.roster.map((e) => e.color) : ['#555'];
  colors.forEach((c, i) => {
    const speed = 0.075 + i * 0.012;
    const x = (((t * speed + i * 0.29) % 1.2) - 0.1) * W;
    const jt = (t + i * 0.9) % 2.6, air = jt < 0.55, k = jt / 0.55;
    const h = air ? 4 * k * (1 - k) * 1.5 : 0;
    drawFigure(ctx, x, H * 0.985 - h * s, s, c, {
      ...IDLE, t, speed: 1, phase: t * 13 + i, air: air ? 1 : 0, fall: air ? k * 2 - 1 : 0,
      crouch: !air && jt < 0.7 ? 1 - (jt - 0.55) / 0.15 : 0,
    }, lobby.roster.length ? 0.85 : 0.4);
  });
}

function draw() {
  if (screen === 'edit') { editor.draw(ctx); return; }
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (isXmas()) drawSnow(ctx, canvas.width, canvas.height, performance.now() / 1000);
  if (STEPS.includes(screen)) { lobby.render(); navs[screen]?.ensure(); }
  if (screen === 'lobby') drawRunners();
  if (replay.playing) replay.draw(ctx, performance.now() / 1000);
  else if (game) game.draw(ctx, showSolid);
}

/** Melyik zene szóljon: lobbiban nyugodt, meccsen pörgős (az utolsó percben gyorsabb), visszaszámláláskor csend. */
function currentMood() {
  if (screen !== 'match') return 'lobby';   // menük, szerkesztő, eredmény
  if (!game) return 'off';
  if (paused) return 'pause';
  if (game.countdown > 0 || game.finished) return 'off';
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
  const dt = (t - last) / 1000;
  watchFps(dt);
  acc += Math.min(0.1, dt);
  last = t;
  let stepped = false;
  while (acc >= DT) { step(DT); acc -= DT; stepped = true; }
  setMood(currentMood(), game?.intensity ?? 0);
  // 60-nál gyorsabb kijelzőn nincs mit újrarajzolni, ha nem lépett a játék
  if (stepped) {
    draw();
    // A kép eltárolása a visszajátszáshoz (a lassított felvétel végéig)
    if (screen === 'match' && game && !paused && !replay.playing && (koAt < 0 || t / 1000 < koAt + REPLAY_AFTER)) replay.capture(canvas, t / 1000);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Automatikus tesztekhez
(window as any).kari = { editor, lobby, Player, World, Game, get game() { return game; }, get screen() { return screen; }, get lowFx() { return lowFx; } };
setScreen('games');

// Offline működés (csak a kész, élesített változatban)
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => {});
