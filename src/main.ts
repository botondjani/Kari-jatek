import { Editor } from './editor';
import { type InputSource, keyboardSources } from './input';
import { Player } from './player';
import { drawPlayer, drawWorld } from './render';
import { World } from './world';

const COLORS = ['#ff3b3b', '#3b8bff', '#3bff6a', '#ffd23b'];
const DT = 1 / 60;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const editor = new Editor(canvas);
const sources = keyboardSources();

let mode: 'edit' | 'play' = 'edit';
let world: World | null = null;
let players: { src: InputSource; p: Player }[] = [];
let showSolid = true;

function resize() {
  const dpr = devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  if (world) world = new World(editor.level, canvas.width, canvas.height);
}
addEventListener('resize', resize);
resize();

function join(src: InputSource) {
  const p = new Player(COLORS[players.length % COLORS.length]);
  p.spawn(world!);
  players.push({ src, p });
}

function startPlay() {
  mode = 'play';
  editor.enabled = false;
  document.body.classList.add('playing');
  world = new World(editor.level, canvas.width, canvas.height);
  players = [];
  join(sources[0]);
}

function stopPlay() {
  mode = 'edit';
  editor.enabled = true;
  document.body.classList.remove('playing');
  world = null;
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

document.getElementById('play')!.onclick = startPlay;
document.getElementById('fullscreen')!.onclick = fullscreen;
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.code === 'KeyF') fullscreen();
  else if (mode === 'edit' && e.code === 'Enter') startPlay();
  else if (mode === 'play' && e.code === 'Escape') stopPlay();
  else if (mode === 'play' && e.code === 'KeyL') showSolid = !showSolid;
});

function step(dt: number) {
  if (mode !== 'play' || !world) return;
  for (const s of sources) if (!players.some((pl) => pl.src === s) && s.active() && players.length < 4) join(s);
  for (const { src, p } of players) p.update(src.read(), world, dt);
}

function draw() {
  if (mode === 'edit' || !world) { editor.draw(ctx); return; }
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawWorld(ctx, world, showSolid);
  for (const { p } of players) drawPlayer(ctx, p, world.ppu);
}

let last = performance.now(), acc = 0;
function frame(t: number) {
  acc += Math.min(0.1, (t - last) / 1000);
  last = t;
  while (acc >= DT) { step(DT); acc -= DT; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Teszteléshez
(window as any).kari = { editor, Player, World, get players() { return players; }, get world() { return world; } };
