import type { Vec } from './geom';
import type { Level, SegKind } from './level';

/** Ennél laposabb vonalon lehet állni (35°). */
export const WALK_NY = Math.cos((35 * Math.PI) / 180);

export interface WSeg {
  ax: number; ay: number; bx: number; by: number;
  kind: SegKind;
  /** Egységnyi normál, felfelé (ny <= 0) mutat. */
  nx: number; ny: number;
  walkable: boolean;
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
  readonly segs: WSeg[];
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
      return { ax, ay, bx, by, kind: s.kind, nx, ny, walkable: -ny >= WALK_NY };
    });
    this.spawns = level.spawns.map((p) => ({ x: p.x * this.W, y: p.y * this.H }));
  }

  /** A szakasz y-ja az adott x-nél (x a szakasz végpontjaihoz szorítva). */
  static yAt(s: WSeg, x: number): number {
    const dx = s.bx - s.ax;
    if (Math.abs(dx) < 1e-9) return Math.min(s.ay, s.by);
    const t = Math.max(0, Math.min(1, (x - s.ax) / dx));
    return s.ay + t * (s.by - s.ay);
  }

  spawnPoint(): Vec {
    if (this.spawns.length) {
      const p = this.spawns[Math.floor(Math.random() * this.spawns.length)];
      return { x: p.x, y: p.y };
    }
    const floors = this.segs.filter((s) => s.walkable);
    if (!floors.length) return { x: this.W / 2, y: 1 };
    const s = floors[Math.floor(Math.random() * floors.length)];
    const t = 0.3 + Math.random() * 0.4;
    return { x: s.ax + (s.bx - s.ax) * t, y: s.ay + (s.by - s.ay) * t - 0.05 };
  }
}
