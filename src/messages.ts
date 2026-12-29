/** Messages between the page and the worker. */
import type { Attempt } from './engine/analyze.ts';
import type { GridName } from './engine/grid.ts';
import type { CoronaTile } from './engine/heesch.ts';
import type { Tiling } from './engine/tiling.ts';

export interface Question { id: number; grid: GridName; cells: number[]; timeLimitMs: number }

/** The shape (level 0) and the rings around it; `count` is the number of full ones. */
export interface Rings { count: number; tiles: CoronaTile[] }

/** A final result. */
export type Outcome =
  | { kind: 'tiles'; tiling: Tiling }
  /** `rings.tiles` has one extra ring here: one that can't be completed or, if `loose`, only closes with holes in it. */
  | { kind: 'finite'; rings: Rings; loose: boolean };

export type Answer = Outcome | { kind: 'undecided'; rings: Rings };

export type Reply = { id: number } & (
  | { kind: 'progress'; attempt: Attempt; rings: Rings }
  | (Answer & { ms: number })
  | { kind: 'error'; message: string }
);
