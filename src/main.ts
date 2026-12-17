import { Editor } from './editor';
import { Game } from './game';
import { gamepadSources } from './gamepad';
import { keyboardSources } from './input';
import { initLights, lightCount, lightsSupported, releaseAll, requestLights } from './lights';
import { Player } from './player';
import { World } from './world';

const DT = 1 / 60;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const editor = new Editor(canvas);
const sources = [...keyboardSources(), ...gamepadSources()];

let game: Game | null = null;
let showSolid = true;

function resize() {
  const dpr = devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  if (game) startPlay();
}
addEventListener('resize', resize);
resize();

function startPlay() {
  editor.enabled = false;
  document.body.classList.add('playing');
  releaseAll();
  game = new Game(new World(editor.level, canvas.width, canvas.height));
}

function stopPlay() {
  editor.enabled = true;
  document.body.classList.remove('playing');
  game = null;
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

document.getElementById('play')!.onclick = startPlay;
document.getElementById('fullscreen')!.onclick = fullscreen;
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (!game && e.code === 'KeyF') fullscreen();
  else if (!game && e.code === 'Enter') startPlay();
  else if (game && e.code === 'Escape') stopPlay();
  else if (game && e.code === 'KeyL') showSolid = !showSolid;
});

function draw() {
  if (!game) { editor.draw(ctx); return; }
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  game.draw(ctx, showSolid);
}

let last = performance.now(), acc = 0;
function frame(t: number) {
  acc += Math.min(0.1, (t - last) / 1000);
  last = t;
  while (acc >= DT) { game?.step(DT, sources); acc -= DT; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Automatikus tesztekhez
(window as any).kari = { editor, Player, World, Game, get game() { return game; } };
