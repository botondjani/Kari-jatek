import type { Controls, InputSource } from './input';
import { claimPressed, type Ds4, hexToRgb } from './lights';

const DEAD = 0.25;
// Standard elrendezés (PS4): 0 X, 1 ○, 2 □, 3 △, 9 Options, 12–15 D-pad fel/le/bal/jobb
const B = { cross: 0, square: 2, down: 13, left: 14, right: 15 };

/** PS4 kontroller a Gamepad API-n át; rezgés is, fénycsík a lights modulon át. */
export class GamepadSource implements InputSource {
  readonly id: string;
  private light: Ds4 | null = null;
  private rgb: [number, number, number] | null = null;

  constructor(private index: number) { this.id = `gp${index}`; }

  private pad() { return navigator.getGamepads()[this.index] ?? null; }

  read(): Controls {
    const p = this.pad();
    if (!p) return { moveX: 0, moveY: 0, jump: false, push: false };
    const btn = (i: number) => !!p.buttons[i]?.pressed;
    const ax = (v: number) => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - DEAD) / 0.45));
    let moveX = ax(p.axes[0] ?? 0);
    if (btn(B.left)) moveX = -1;
    if (btn(B.right)) moveX = 1;
    const moveY = btn(B.down) || (p.axes[1] ?? 0) > 0.5 ? 1 : 0;
    if (this.rgb && !this.light && btn(B.cross)) this.linkLight();
    return { moveX, moveY, jump: btn(B.cross), push: btn(B.square) };
  }

  active() { return !!this.pad()?.buttons[B.cross]?.pressed; }

  rumble(strong: number, weak: number, ms: number) {
    const act = (this.pad() as any)?.vibrationActuator;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {});
    // Ha a böngésző rezgésriportja felülírná a fénycsíkot, visszaállítjuk
    if (this.light) { setTimeout(() => this.sendLight(), 30); setTimeout(() => this.sendLight(), ms + 40); }
  }

  setColor(color: string) {
    this.rgb = hexToRgb(color);
    this.linkLight();
  }

  private linkLight() {
    this.light ??= claimPressed();
    this.sendLight();
  }

  private sendLight() { if (this.light && this.rgb) this.light.send(this.rgb); }
}

export const gamepadSources = () => [0, 1, 2, 3].map((i) => new GamepadSource(i));
