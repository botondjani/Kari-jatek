import type { Vec } from './geom';
import type { Level, SegKind } from './level';
import { crossT } from './pointphys';

/** Ennél laposabb vonalon lehet állni (35°). */
export const WALK_NY = Math.cos((35 * Math.PI) / 180);

export interface WSeg {
  ax: number; ay: number; bx: number; by: number;
  kind: SegKind;
  /** Egységnyi normál, felfelé (ny <= 0) mutat. */
  nx: number; ny: number;
  walkable: boolean;
  /** Generált (nem valódi bútor): a játékban jól látszó vonallal rajzoljuk. */
  virtual: boolean;
  /** Ugródeszkánál: mikor pattant fel róla valaki utoljára (játékidő, csak a rajzoláshoz). */
  hitAt?: number;
  /** Kosárlabda-palánk, gyűrű, focikapu: nem a pálya vonala, a Hoops, illetve a Soccer rajzolja. */
  hoop?: boolean;
  /** Kosárlabdában itt állhat palánk, a hosszának ennyied részénél, és a gyűrű ilyen magasan; fociban itt állhat kapu. */
  hoopAt?: number; hoopH?: number; goalAt?: number;
}

/**
 * Játéktér. Egység = karaktermagasság, így minden mozgás a karakterhez arányos,
 * akármilyen messze van a projektor.
 */
export class World {
  readonly W: number;
  readonly H: number;
  /** Eszközpixel / egység. */
  readonly ppu: number;
  segs: WSeg[];
  readonly spawns: Vec[];

  constructor(level: Level, pxW: number, pxH: number) {
    this.ppu = level.charSize * pxH;
    this.W = pxW / this.ppu;
    this.H = pxH / this.ppu;
    this.segs = level.segs.map((s) => {
      const ax = s.a.x * this.W, ay = s.a.y * this.H, bx = s.b.x * this.W, by = s.b.y * this.H;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      let nx = (by - ay) / len, ny = -(bx - ax) / len;
      if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
      return { ax, ay, bx, by, kind: s.kind, nx, ny, walkable: s.kind !== 'spring' && -ny >= WALK_NY, virtual: !!s.gen, hoopAt: s.hoop, hoopH: s.hoopH, goalAt: s.goal };
    });
    this.spawns = level.spawns.map((p) => ({ x: p.x * this.W, y: p.y * this.H }));
  }

  /** A nyitófilm pályája: itt dupla ugrás nélkül közlekednek (a jelenetek ehhez vannak időzítve). */
  film = false;

  /** Másolat saját vonallistával (a palánkok csak abban a meccsben legyenek a pálya részei). */
  clone(): World { return Object.assign(Object.create(World.prototype), this, { segs: [...this.segs] }); }

  /** A szakasz y-ja az adott x-nél (x a szakasz végpontjaihoz szorítva). */
  static yAt(s: WSeg, x: number): number {
    const dx = s.bx - s.ax;
    if (Math.abs(dx) < 1e-9) return Math.min(s.ay, s.by);
    const t = Math.max(0, Math.min(1, (x - s.ax) / dx));
    return s.ay + t * (s.by - s.ay);
  }

  /** Kezdőpont, lehetőleg távol a megadott pontoktól (a többi játékostól). */
  spawnPoint(avoid: Vec[] = []): Vec {
    const cands = this.spawns.length ? this.spawns.map((p) => ({ ...p })) : Array.from({ length: 8 }, () => this.randomFloorPoint());
    let best = cands[0], bestD = -1;
    for (const c of cands) {
      const d = Math.min(Infinity, ...avoid.map((a) => Math.hypot(a.x - c.x, a.y - c.y))) + Math.random() * 0.5;
      if (d > bestD) { bestD = d; best = c; }
    }
    return best;
  }

  /** Véletlen pont járható vonalon, lehetőleg felülről nyitott helyen (ne bútor belsejében). */
  randomFloorPoint(): Vec {
    const floors = this.segs.filter((s) => s.walkable);
    if (!floors.length) return { x: this.W / 2, y: 1 };
    let p: Vec = { x: 0, y: 0 };
    for (let i = 0; i < 20; i++) {
      const s = floors[Math.floor(Math.random() * floors.length)];
      const t = 0.3 + Math.random() * 0.4;
      p = { x: s.ax + (s.bx - s.ax) * t, y: s.ay + (s.by - s.ay) * t - 0.05 };
      if (!this.segs.some((o) => o.kind === 'solid' && crossT(p.x, p.y - 0.1, p.x, -1, o.ax, o.ay, o.bx, o.by) !== null)) break;
    }
    return p;
  }
}
