/**
 * Rajzfelvevő: a játék ezen át rajzol a vászonra, és közben minden rajzutasítást tömören feljegyez. Így egy
 * képkocka pár tíz kB (kép helyett), a visszajátszás bármekkora közelítésnél éles, és két kocka között a számok
 * átúsztatásával lassítva is folyamatos.
 */
type Ctx = CanvasRenderingContext2D;
const METHODS = ['beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo', 'rect', 'roundRect', 'fill', 'stroke',
  'fillRect', 'strokeRect', 'save', 'restore', 'translate', 'rotate', 'scale', 'clip', 'fillText', 'strokeText', 'setLineDash', 'drawImage'] as const;
/** Tulajdonságok: a számok a számtárba, a többi (szín, átmenet, betű…) az objektumtárba kerül. */
const NUM_PROPS = ['globalAlpha', 'lineWidth', 'shadowBlur', 'lineDashOffset'] as const;
const OBJ_PROPS = ['fillStyle', 'strokeStyle', 'shadowColor', 'lineCap', 'lineJoin', 'font', 'textAlign', 'textBaseline', 'imageSmoothingQuality'] as const;
const OPS: string[] = [...METHODS, ...NUM_PROPS, ...OBJ_PROPS];
const NUM0 = METHODS.length, OBJ0 = NUM0 + NUM_PROPS.length;
const op = (n: string) => OPS.indexOf(n);
const TEXT = op('fillText'), STROKED = op('strokeText'), DASH = op('setLineDash'), IMAGE = op('drawImage'), ROTATE = op('rotate'), ARC = op('arc'), ELLIPSE = op('ellipse'), BLUR = op('shadowBlur'), SCALE = op('scale'), TRANSLATE = op('translate');

/** Egy képkocka: utasítások (kód, számok száma), számok, objektumok; a részek (figurák, effektek) kezdete a párosításhoz. */
export class Frame {
  t = 0;
  ops = new Uint8Array(2048); nOps = 0;
  nums = new Float32Array(2048); nNums = 0;
  objs: unknown[] = [];
  marks: { key: unknown; op: number; num: number; obj: number }[] = [];
  /** Kit hol látni (a kamerának): játékosok és a 'ball'. */
  who: unknown[] = []; pos: number[] = [];
  /** Egy jelenet őrzi (nem írható felül). */
  kept = false;

  clear(t: number) { this.t = t; this.nOps = this.nNums = 0; this.objs = []; this.marks = []; this.who = []; this.pos = []; }
  at(key: unknown): [number, number] | null { const i = this.who.indexOf(key); return i < 0 ? null : [this.pos[2 * i], this.pos[2 * i + 1]]; }
}

export class Recorder {
  frame: Frame | null = null;
  private out!: Ctx;
  private screen!: Ctx;
  /** Ide megy a rajz, amit csak fel kell venni, de a képernyőn nem kell látszania. */
  private void = document.createElement('canvas').getContext('2d')!;

  begin(ctx: Ctx, frame: Frame, t: number): Ctx { this.out = this.screen = ctx; this.frame = frame; frame.clear(t); return this as unknown as Ctx; }
  /** Ezután csak felvesz (true), vagy a képernyőre is rajzol (false). */
  hidden(h: boolean) { this.out = h ? this.void : this.screen; }
  /** Új rész kezdete: a két képkocka azonos kulcsú részei úsznak át egymásba. */
  mark(key: unknown) { const f = this.frame!; f.marks.push({ key, op: f.nOps, num: f.nNums, obj: f.objs.length }); }

  get canvas() { return this.screen.canvas; }
  createLinearGradient(...a: [number, number, number, number]) { return this.out.createLinearGradient(...a); }
  createRadialGradient(...a: [number, number, number, number, number, number]) { return this.out.createRadialGradient(...a); }
  measureText(s: string) { return this.out.measureText(s); }

  /** Egy utasítás kódja és a számai. */
  put(code: number, a: ArrayLike<unknown>, from: number) {
    const f = this.frame!, n = a.length - from;
    if (f.nOps + 2 > f.ops.length) f.ops = grow(f.ops, new Uint8Array(f.ops.length * 2));
    if (f.nNums + n > f.nums.length) f.nums = grow(f.nums, new Float32Array(f.nums.length * 2));
    f.ops[f.nOps++] = code; f.ops[f.nOps++] = n;
    for (let i = from; i < a.length; i++) f.nums[f.nNums++] = a[i] as number;
  }
}
const grow = <T extends Uint8Array | Float32Array>(old: T, bigger: T) => { bigger.set(old); return bigger; };

const proto = Recorder.prototype as any;
METHODS.forEach((name, code) => {
  // A szöveg, a szaggatás és a kép első paramétere nem szám
  const obj = code === TEXT || code === STROKED || code === DASH || code === IMAGE;
  proto[name] = function (...a: unknown[]) {
    if (obj) this.frame.objs.push(a[0]);
    this.put(code, a, obj ? 1 : 0);
    this.out[name](...a);
  };
});
const NONE: number[] = [];
[...NUM_PROPS, ...OBJ_PROPS].forEach((name, i) => {
  const code = NUM0 + i, num = code < OBJ0;
  Object.defineProperty(proto, name, {
    get() { return this.out[name]; },
    set(v) { if (num) this.put(code, [v], 0); else { this.frame.objs.push(v); this.put(code, NONE, 0); } this.out[name] = v; },
  });
});

/** Ennél nagyobb ugrás (pixel) két kocka közt nem mozgás, hanem áthelyezés: nem úszik át. */
const JUMP = 150;
const args: number[] = [];

/** Az a és a b képkocka közti (k: 0..1) kép kirajzolása; zoom: a kamera nagyítása (a ragyogás nem nőne magától). */
export function playFrame(ctx: Ctx, a: Frame, b: Frame, k: number, zoom: number) {
  const c = ctx as any, A = a.nums, B = b.nums, O = a.ops;
  const other = new Map(b.marks.map((m, i) => [m.key, i]));
  a.marks.forEach((m, i) => {
    const end = a.marks[i + 1]?.op ?? a.nOps, j = other.get(m.key);
    let n = m.num, o = m.obj, d = 0, same = false;
    if (j !== undefined) {
      const mb = b.marks[j], endB = b.marks[j + 1]?.op ?? b.nOps;
      same = endB - mb.op === end - m.op;
      for (let q = m.op, r = mb.op; same && q < end; q++, r++) same = O[q] === b.ops[r];
      d = mb.num - m.num;
    }
    const shake = m.key === 'shake';
    for (let q = m.op; q < end; q += 2) {
      const code = O[q], cnt = O[q + 1];
      if (code >= OBJ0) { c[OPS[code]] = a.objs[o++]; continue; }
      args.length = cnt;
      for (let z = 0; z < cnt; z++, n++) {
        const v = A[n];
        if (!same) { args[z] = v; continue; }
        const dv = B[n + d] - v;
        // A körbeforduló szögek sem úsznak át
        const angle = code === ROTATE || (code === ARC && z > 2) || (code === ELLIPSE && z > 3);
        // (a tükrözés sem: a megforduló fej különben csíkká lapulna)
        args[z] = Math.abs(dv) > (angle ? 2 : JUMP) || (code === SCALE && v * (v + dv) < 0) ? v : v + dv * k;
      }
      if (code >= NUM0) { c[OPS[code]] = code === BLUR ? args[0] * zoom : args[0]; continue; }
      if (code === TEXT || code === STROKED || code === IMAGE) c[OPS[code]](a.objs[o++], ...args);
      else if (code === DASH) c.setLineDash(a.objs[o++]);
      // A képrázás közelről kisebb legyen
      else if (shake && code === TRANSLATE) c.translate(args[0] / zoom, args[1] / zoom);
      else c[OPS[code]](...args);
    }
  });
}
