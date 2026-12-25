import Peer, { type DataConnection } from 'peerjs';
import { type Controls, type InputSource, NO_CONTROLS } from './input';
import { isRumble, padSoundOn } from './padsound';
import { type PadSound, PEER_PREFIX, type ToHost, type ToPhone, unpackControls } from './phonelink';

/** Egy telefon mint bemenetforrás. Lecsatlakozás után megmarad: ha ugyanaz a telefon visszajön, ugyanaz a játékos. */
export class PhoneSource implements InputSource {
  private c: Controls = NO_CONTROLS;
  private color = '';
  name = '';
  conn: DataConnection | null = null;
  constructor(readonly id: string) {}
  get connected() { return !!this.conn; }
  read() { return this.conn ? this.c : NO_CONTROLS; }
  active() { return this.read().jump; }
  set(c: Controls) { this.c = c; }
  send(m: ToPhone) { if (this.conn?.open) this.conn.send(m); }
  rumble(_s: number, _w: number, ms: number) { if (isRumble()) this.send({ t: 'vib', ms }); }
  sound(n: PadSound) { if (padSoundOn()) this.send({ t: 'snd', n }); }
  setColor(color: string, name = this.name) { this.color = color; this.name = name; this.hello(); }
  /** Szín és név (újra)küldése, pl. visszacsatlakozáskor. */
  hello() { if (this.color) this.send({ t: 'col', color: this.color, name: this.name, vib: isRumble() }); }
}

export type PhoneStatus = 'connecting' | 'ready' | 'offline';

/**
 * Telefonos csatlakozás: a játék egy PeerJS-azonosítót kér a nyilvános közvetítőtől,
 * a telefon ezen át talál ide, utána közvetlen (WebRTC) a kapcsolat.
 */
export class PhoneHost {
  status: PhoneStatus = 'connecting';
  peerId = '';
  private peer: Peer | null = null;
  private retry = 0;

  constructor(private sources: InputSource[], private onChange: () => void, private maxPhones = 4) { this.start(); }

  /** A telefon ezt a címet nyitja meg (QR-kód). */
  get url() {
    return `${location.origin}${location.pathname.replace(/[^/]*$/, '')}phone.html#${this.peerId}`;
  }

  get phones() { return this.sources.filter((s): s is PhoneSource => s instanceof PhoneSource); }

  private start() {
    clearTimeout(this.retry);
    this.peer?.destroy();
    // Ugyanazt az azonosítót használja újratöltés után is, így a telefonok vissza tudnak találni
    let id = localStorage.getItem('kari.peer');
    if (!id) { id = PEER_PREFIX + Math.random().toString(36).slice(2, 8); localStorage.setItem('kari.peer', id); }
    this.peerId = id;
    this.set('connecting');
    const peer = new Peer(id);
    this.peer = peer;
    const live = () => this.peer === peer && !peer.destroyed;   // egy lecserélt peer késői eseményei nem számítanak
    peer.on('open', () => this.set('ready'));
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('disconnected', () => {
      if (!live()) return;
      this.set('connecting');
      this.later(() => { if (live()) peer.reconnect(); }, 2000);
    });
    peer.on('error', (err) => {
      if (!live() && err.type !== 'unavailable-id') return;
      // Foglalt azonosító (pl. másik fülön fut a játék): újat kér
      if (err.type === 'unavailable-id') localStorage.removeItem('kari.peer');
      if (['peer-unavailable', 'webrtc'].includes(err.type)) return;   // egy-egy telefon hibája
      this.set('offline');
      this.later(() => this.start(), 5000);
    });
  }

  private later(fn: () => void, ms: number) { clearTimeout(this.retry); this.retry = window.setTimeout(fn, ms); }
  private set(s: PhoneStatus) { if (this.status !== s) { this.status = s; this.onChange(); } }

  private accept(conn: DataConnection) {
    let src: PhoneSource | null = null;
    conn.on('data', (raw) => {
      const m = raw as ToHost;
      if (m.t === 'hi') {
        src = this.phones.find((p) => p.id === `phone-${m.id}`) ?? null;
        if (!src) {
          if (this.phones.length >= this.maxPhones) { conn.send({ t: 'full' } satisfies ToPhone); return; }
          src = new PhoneSource(`phone-${m.id}`);
          this.sources.push(src);
        }
        src.conn?.close();
        src.conn = conn;
        src.set(NO_CONTROLS);
        src.hello();
        this.onChange();
      } else if (m.t === 'c' && src?.conn === conn) src.set(unpackControls(m.c));
    });
    conn.on('close', () => { if (src?.conn === conn) { src.conn = null; this.onChange(); } });
  }
}
