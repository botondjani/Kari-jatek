import { type Controls, type InputSource, NO_CONTROLS } from './input';
import { isRumble, padSoundOn, reportsOf } from './padsound';
import type { PadSound } from './phonelink';
import { claimPressed, type Ds4, hexToRgb, MATCH_MS } from './lights';

const DEAD = 0.25;
const AIM_DEAD = 0.35;
// Standard elrendezés (PS4): 0 X, 1 ○, 2 □, 3 △, 4 L1, 5 R1, 6 L2, 7 R2, 9 Options, 12–15 D-pad fel/le/bal/jobb
const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, options: 9, up: 12, down: 13, left: 14, right: 15 };

/** PS4 kontroller a Gamepad API-n át; rezgés is, fénycsík a lights modulon át. */
export class GamepadSource implements InputSource {
  private light: Ds4 | null = null;
  private rgb: [number, number, number] | null = null;
  private crossAt = -1e9;
  private wasCross = false;

  constructor(private index: number) {}
  get id() { return `gp${this.index}`; }
  get connected() { return !!this.pad(); }
  get low() { return this.light?.owner === this && this.light.low; }
  /** A lekapcsolt kontroller más sorszámon jött vissza: innentől azt olvassa (a másik forrás meg a régit). */
  swap(o: GamepadSource) { [this.index, o.index] = [o.index, this.index]; }

  private pad() { return navigator.getGamepads()[this.index] ?? null; }

  read(): Controls {
    const p = this.pad();
    if (!p) return NO_CONTROLS;
    const btn = (i: number) => !!p.buttons[i]?.pressed;
    const ax = (v: number) => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - DEAD) / 0.45));
    let moveX = ax(p.axes[0] ?? 0);
    if (btn(B.left)) moveX = -1;
    if (btn(B.right)) moveX = 1;
    // Lefelé: csak ha a kar inkább lefelé áll, mint oldalra (futás közben ne essen át véletlenül)
    const moveY = btn(B.down) || (p.axes[1] ?? 0) > Math.max(0.5, Math.abs(p.axes[0] ?? 0)) ? 1 : 0;
    const cross = btn(B.cross);
    if (cross && !this.wasCross) this.crossAt = performance.now();
    this.wasCross = cross;
    // A HID-riport a gamepad előtt vagy után is beérhet: a nyomás után még pár képkockán át próbálkozik
    if (performance.now() - this.crossAt < MATCH_MS) this.linkLight();
    let aimX = p.axes[2] ?? 0, aimY = p.axes[3] ?? 0;
    const m = Math.hypot(aimX, aimY);
    if (m < AIM_DEAD) aimX = aimY = 0; else { aimX /= m; aimY /= m; }
    return {
      moveX, moveY, aimX, aimY,
      // Ugrás és becsúszás a vállgombokon is: így a jobb hüvelykujj közben végig a célzó karon maradhat
      jump: btn(B.cross) || btn(B.l2), ok: btn(B.cross), slide: btn(B.square) || btn(B.r1),
      fire: btn(B.r2) || btn(B.circle), drop: btn(B.triangle),
      start: btn(B.options), back: btn(B.circle), taunt: btn(B.l1),
      up: btn(B.up) || -(p.axes[1] ?? 0) > Math.max(0.5, Math.abs(p.axes[0] ?? 0)),
    };
  }

  active() { return !!this.pad()?.buttons[B.cross]?.pressed; }

  rumble(strong: number, weak: number, ms: number) {
    if (!isRumble()) return;
    const act = (this.pad() as any)?.vibrationActuator;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {});
    // Ha a böngésző rezgésriportja felülírná a fénycsíkot, visszaállítjuk
    if (this.light) { setTimeout(() => this.sendLight(), 30); setTimeout(() => this.sendLight(), ms + 40); }
  }

  sound(name: PadSound) { if (padSoundOn() && this.light?.owner === this) this.light.play?.(reportsOf(name)); }

  setColor(color: string) {
    this.rgb = hexToRgb(color);
    this.linkLight();
    this.sendLight();
  }

  private linkLight() {
    if (!this.rgb) return;
    const d = claimPressed(this, this.light, this.crossAt);
    if (d === this.light) return;
    this.light = d;
    this.sendLight();
  }

  private sendLight() {
    if (this.light?.owner !== this) this.light = null;   // másik gamepad vette át, vagy lecsatlakozott
    if (this.light && this.rgb) this.light.send(this.rgb);
  }
}

export const gamepadSources = () => [0, 1, 2, 3].map((i) => new GamepadSource(i));
