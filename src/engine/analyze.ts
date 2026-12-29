import type { CadicalModule } from 'cadical-wasm';
import { type CoronaTile, HeeschSearch, type HeeschResult, unfinished } from './heesch.ts';
import type { Shape } from './shape.ts';
import { type Tiling, TilingSearch } from './tiling.ts';

export type Verdict =
  /** Tiles the plane; `tiling` is the proof. */
  | { kind: 'tiles'; tiling: Tiling }
  /**
   * Proven not to tile; the Heesch numbers are exact. `tiles` shows one more ring after the hc full
   * ones: filled as far as possible but not completed or, if hh > hc, completed except for holes.
   */
  | { kind: 'finite'; heesch: HeeschResult; tiles: CoronaTile[] }
  /** No decision within the limits. Unless `heesch.exact`, the numbers are only lower bounds. */
  | { kind: 'undecided'; heesch: HeeschResult };

/** What is being tried right now. */
export type Attempt = { what: 'tiling'; copies: number } | { what: 'ring'; level: number };

export interface AnalyzeOptions {
  /** The largest number of rings to try. */
  maxLevel?: number;
  /** The largest number of tiles per fundamental domain to try when looking for a tiling. */
  maxCopies?: number;
  timeLimitMs?: number;
  /** Time for improving the picture of the last, incomplete ring. Default: as long as the search took, but at most 1 s. */
  polishMs?: number;
  /** Called before every new attempt with what has been found so far. */
  onProgress?: (attempt: Attempt, soFar: HeeschResult) => void;
}

/**
 * Up to how many tiles per group to look for a tiling, after each number of rings. Cheap attempts come
 * first: most shapes that tile do so with 1 or 2 tiles, and most of the others fail within two rings.
 */
const COPIES_AFTER_LEVEL = [2, 2, 8, 12, 16, 20, 24];

export function analyze(shape: Shape, mod: CadicalModule, options: AnalyzeOptions = {}): Verdict {
  const { maxLevel = 6, maxCopies = 24, timeLimitMs = Infinity, onProgress } = options;
  const start = Date.now(), deadline = start + timeLimitMs;
  const search = new HeeschSearch(shape, mod), { result, hood } = search;
  search.deadline = deadline;
  let copies = 0;
  try {
    for (;;) {
      if (result.nonTiler) {
        const { hc, hh, hcPatch, hhPatch } = result, { polishMs = Math.min(1000, Math.max(250, Date.now() - start)) } = options;
        return { kind: 'finite', heesch: result, tiles: hh > hc ? hhPatch : unfinished(hood, hcPatch, mod, polishMs) };
      }
      const limit = Math.min(maxCopies, search.level >= maxLevel ? maxCopies : COPIES_AFTER_LEVEL[search.level] ?? maxCopies);
      if (copies < limit) {
        const floor = new TilingSearch(hood); // every ring rules out more neighbours
        while (copies < limit && Date.now() < deadline) {
          copies++;
          onProgress?.({ what: 'tiling', copies }, result);
          const { tiling } = floor.find(copies, { deadline });
          if (tiling) return { kind: 'tiles', tiling };
        }
      }
      if (search.level >= maxLevel || Date.now() >= deadline) return { kind: 'undecided', heesch: result };
      onProgress?.({ what: 'ring', level: search.level + 1 }, result);
      if (!search.step()) return { kind: 'undecided', heesch: result };
    }
  } finally {
    search.dispose();
  }
}
