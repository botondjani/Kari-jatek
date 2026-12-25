import type { PadSound } from './phonelink';

/** Egy játékos pillanatnyi irányítása. Később a gamepad és a telefon is ezt adja. */
export interface Controls {
  moveX: number; moveY: number;
  /** Célzás iránya; (0, 0), ha nem céloz (ilyenkor a nézési irányba lő). */
  aimX: number; aimY: number;
  /** fire: fegyverrel lövés, fegyver nélkül lökés; slide: becsúszás. */
  jump: boolean; slide: boolean; fire: boolean; drop: boolean;
  /** Menügombok: Options (indítás, szünet) és ○ (vissza, kilépés). */
  start: boolean; back: boolean;
  /** Csúfolódó tánc (L1). */
  taunt: boolean;
  /** X a menükben, ha az ugrás más gombon is van (kontrolleren az L2: nyomva tartva ne nyelje el az X-et). */
  ok?: boolean;
  /** Felfelé (csak a menükben: kijelölés mozgatása). */
  up?: boolean;
}

export const NO_CONTROLS: Controls = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, jump: false, slide: false, fire: false, drop: false, start: false, back: false, taunt: false };

/** Kiválasztás, csatlakozás a menükben. */
export const okOf = (c: Controls) => c.ok ?? c.jump;

/** Merre nyomja (vízszintes vagy függőleges, egyszerre csak az egyik). */
export const dirOf = (c: Controls): [number, number] => (Math.abs(c.moveX) > 0.5 ? [Math.sign(c.moveX), 0] : c.up ? [0, -1] : c.moveY > 0 ? [0, 1] : [0, 0]);

export interface InputSource {
  readonly id: string;
  read(): Controls;
  /** Nyom-e éppen valamit (csatlakozáshoz). */
  active(): boolean;
  /** Rezgés, 0..1 erősséggel. */
  rumble?(strong: number, weak: number, ms: number): void;
  /** Rövid hang a játékos saját kontrollerén. */
  sound?(name: PadSound): void;
  /** A játékos színe (pl. a kontroller fénycsíkjához) és neve (a telefon kiírja). */
  setColor?(color: string, name?: string): void;
  /** Kontrollernél, telefonnál: él-e a kapcsolat. */
  readonly connected?: boolean;
  /** Merül a kontroller. */
  readonly low?: boolean;
}

const down = new Set<string>();
addEventListener('keydown', (e) => {
  // Szövegmezőbe (pl. játékosnév) gépelés nem irányít
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  down.add(e.code);
  if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => down.clear());

interface KeyMap { left: string[]; right: string[]; down: string[]; jump: string[]; slide: string[]; fire: string[]; drop: string[]; taunt: string[] }

export class KeyboardSource implements InputSource {
  constructor(readonly id: string, private map: KeyMap) {}
  private any = (codes: string[]) => codes.some((c) => down.has(c));
  read(): Controls {
    return {
      moveX: (this.any(this.map.right) ? 1 : 0) - (this.any(this.map.left) ? 1 : 0),
      moveY: this.any(this.map.down) ? 1 : 0,
      jump: this.any(this.map.jump),
      slide: this.any(this.map.slide),
      fire: this.any(this.map.fire),
      drop: this.any(this.map.drop),
      taunt: this.any(this.map.taunt),
      aimX: 0, aimY: 0,
      start: false, back: false,   // billentyűzeten az Enter/Esc a menügomb (main.ts)
    };
  }
  /** Csatlakozás: az ugrás gombbal (a nyilak a menüben lépkednek). */
  active() { return this.any(this.map.jump); }
}

export const keyboardSources = (): InputSource[] => [
  new KeyboardSource('kb1', { left: ['KeyA'], right: ['KeyD'], down: ['KeyS'], jump: ['KeyW', 'Space'], slide: ['KeyE'], fire: ['KeyF'], drop: ['KeyQ'], taunt: ['KeyR'] }),
  new KeyboardSource('kb2', { left: ['ArrowLeft'], right: ['ArrowRight'], down: ['ArrowDown'], jump: ['ArrowUp'], slide: ['Period'], fire: ['Slash'], drop: ['Comma'], taunt: ['Semicolon'] }),
];
