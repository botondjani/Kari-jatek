import Peer, { type DataConnection } from 'peerjs';
import { type Controls, NO_CONTROLS } from './input';
import { packControls, PAD_SOUNDS, type PadSound, type ToHost, type ToPhone } from './phonelink';

/** Telefonos kontroller: a QR-kódból kapott játékhoz kapcsolódik, és küldi a gombokat. */
const hostId = decodeURIComponent(location.hash.slice(1));
const $ = (id: string) => document.getElementById(id)!;
const setStatus = (t: string, ok = false) => { $('status').textContent = t; document.body.classList.toggle('off', !ok); };

let myId = localStorage.getItem('kari.phoneId');
if (!myId) { myId = Math.random().toString(36).slice(2, 10); localStorage.setItem('kari.phoneId', myId); }

const c: Controls = { ...NO_CONTROLS };
let vib = true;
let peer: Peer | null = null, conn: DataConnection | null = null, lastSent = '', retry = 0;

function send(force = false) {
  if (!conn?.open) return;
  const m = packControls(c), k = m.join();
  if (!force && k === lastSent) return;
  lastSent = k;
  conn.send({ t: 'c', c: m } satisfies ToHost);
}
setInterval(() => send(true), 250);   // életjel: ha egy üzenet elveszne, a játék akkor is a mostani állapotot kapja

function later(fn: () => void, ms: number) { clearTimeout(retry); retry = window.setTimeout(fn, ms); }

function connect() {
  if (!hostId) { setStatus('Olvasd be a QR-kódot a játék lobbijából!'); return; }
  if (!peer || peer.destroyed) {
    peer = new Peer();
    peer.on('open', () => connect());
    peer.on('disconnected', () => later(connect, 2000));
    peer.on('error', (err) => {
      setStatus(err.type === 'peer-unavailable' ? 'A játék nem érhető el. Fut a laptopon?' : 'Nincs kapcsolat, újrapróbálom…');
      later(connect, 2500);
    });
    setStatus('Kapcsolódás…');
    return;
  }
  if (peer.disconnected) { peer.reconnect(); return; }   // sikerülés után az 'open' újra ide hív
  if (!peer.open) return;
  conn?.close();
  const cn = peer.connect(hostId);
  conn = cn;
  // Ha a közvetlen kapcsolat nem jön létre (pl. a telefon mobilneten van), ne ragadjon „Kapcsolódás…”-on
  setTimeout(() => {
    if (conn !== cn || cn.open) return;
    conn = null; cn.close();
    setStatus('Nem jön létre a kapcsolat. A telefon ugyanarra a Wi-Fi-re csatlakozzon, mint a laptop (mobilnetről nem megy). Újrapróbálom…');
    later(connect, 3000);
  }, 12000);
  cn.on('open', () => { cn.send({ t: 'hi', id: myId! } satisfies ToHost); setStatus('Csatlakozva: nyomd meg az Ugrást!', true); send(true); });
  cn.on('data', (raw) => {
    const m = raw as ToPhone;
    if (m.t === 'col') {
      document.documentElement.style.setProperty('--c', m.color);
      $('who').textContent = m.name;
      vib = m.vib;
      setStatus('Csatlakozva', true);
    } else if (m.t === 'vib') navigator.vibrate?.(Math.min(300, m.ms));
    else if (m.t === 'snd') play(m.n);
    else if (m.t === 'full') { setStatus('Megtelt: már 4 telefon csatlakozott.'); cn.close(); }
  });
  cn.on('close', () => { if (conn === cn) { setStatus('Lecsatlakozott, újrakapcsolódás…'); later(connect, 1500); } });
}
connect();

// ---- Érintés ----
type Key = 'jump' | 'slide' | 'fire' | 'drop' | 'start' | 'back' | 'taunt';
const stick = $('stick'), base = $('stickBase'), knob = $('stickKnob');
const R = () => base.clientWidth / 2;
let stickId: number | null = null, ox = 0, oy = 0;

const capture = (el: HTMLElement, id: number) => { try { el.setPointerCapture(id); } catch { /* már nem aktív érintés */ } };
const place = (el: HTMLElement, x: number, y: number) => { el.style.left = `${x}px`; el.style.top = `${y}px`; };
function stickReset() {
  stickId = null; c.moveX = 0; c.moveY = 0; c.up = false;
  const r = stick.getBoundingClientRect();
  place(base, r.width / 2, r.height / 2); place(knob, r.width / 2, r.height / 2);
  send();
}
stick.addEventListener('pointerdown', (e) => {
  capture(stick, e.pointerId);
  stickId = e.pointerId;
  const r = stick.getBoundingClientRect();
  ox = e.clientX - r.left; oy = e.clientY - r.top;   // ahol a hüvelykujj leér, ott a joystick közepe
  place(base, ox, oy); place(knob, ox, oy);
});
stick.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stickId) return;
  const r = stick.getBoundingClientRect(), rad = R();
  let dx = e.clientX - r.left - ox, dy = e.clientY - r.top - oy;
  const d = Math.hypot(dx, dy);
  if (d > rad) { dx *= rad / d; dy *= rad / d; }
  place(knob, ox + dx, oy + dy);
  const vx = dx / rad;
  c.moveX = Math.abs(vx) < 0.2 ? 0 : Math.sign(vx) * Math.min(1, (Math.abs(vx) - 0.2) / 0.55);
  c.moveY = dy / rad > 0.55 && dy > Math.abs(dx) ? 1 : 0;
  c.up = -dy / rad > 0.55 && -dy > Math.abs(dx);
  send();
});
for (const ev of ['pointerup', 'pointercancel'] as const) stick.addEventListener(ev, (e) => { if (e.pointerId === stickId) stickReset(); });

document.querySelectorAll<HTMLElement>('[data-key]').forEach((b) => {
  const key = b.dataset.key as Key;
  let sx = 0, sy = 0;
  b.addEventListener('pointerdown', (e) => {
    capture(b, e.pointerId);
    sx = e.clientX; sy = e.clientY;
    c[key] = true; b.classList.add('on');
    if (vib) navigator.vibrate?.(8);
    send();
  });
  b.addEventListener('pointermove', (e) => {
    if (key !== 'fire' || !c.fire) return;
    // A lövés gombját elhúzva célzás abba az irányba
    const dx = e.clientX - sx, dy = e.clientY - sy, d = Math.hypot(dx, dy);
    if (d > innerHeight * 0.04) { c.aimX = dx / d; c.aimY = dy / d; } else { c.aimX = c.aimY = 0; }
    send();
  });
  const up = () => { c[key] = false; b.classList.remove('on'); if (key === 'fire') c.aimX = c.aimY = 0; send(); };
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('resize', stickReset);
stickReset();

// Hangok: a böngésző csak érintés után enged hangot, addigra le is tölti őket
let ac: AudioContext | null = null;
const buffers: Partial<Record<PadSound, AudioBuffer>> = {};
function play(n: PadSound) {
  if (!ac || !buffers[n]) return;
  const s = ac.createBufferSource();
  s.buffer = buffers[n]!;
  s.connect(ac.destination);
  s.start();
}
addEventListener('pointerdown', () => {
  if (!ac) {
    const ctx = ac = new AudioContext();
    for (const n of Object.keys(PAD_SOUNDS) as PadSound[])
      fetch(`./sfx/${PAD_SOUNDS[n]}.ogg`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((b) => { buffers[n] = b; }).catch(() => {});
  }
  if (ac.state !== 'running') ac.resume();
}, true);

// Első érintéskor teljes képernyő, fekvő tájolás, és a képernyő ne aludjon el
let wake: { release(): Promise<void> } | null = null;
async function keepAwake() { try { wake = await (navigator as any).wakeLock?.request('screen'); } catch { /* nem támogatott */ } }
addEventListener('pointerdown', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => (screen.orientation as any)?.lock?.('landscape')).catch(() => {});
  if (!wake) keepAwake();
}, { once: false, capture: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wake = null; keepAwake(); } });
