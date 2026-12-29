/** Turns the engine's verdict into what the page shows. Both the worker and scripts/known.ts get their results here. */
import type { CadicalModule } from 'cadical-wasm';
import { analyze, type AnalyzeOptions, type Attempt } from './engine/analyze.ts';
import { checkPatch, checkRings, type HeeschResult } from './engine/heesch.ts';
import type { Shape } from './engine/shape.ts';
import { checkTiling } from './engine/tiling.ts';
import type { Answer, Rings } from './messages.ts';

const full = ({ hc, hcPatch }: HeeschResult): Rings => ({ count: hc, tiles: hcPatch });

/** Throws if the arrangement found does not pass a check that is independent of the search. */
export function answer(shape: Shape, mod: CadicalModule, limits: Pick<AnalyzeOptions, 'timeLimitMs' | 'polishMs'>, onProgress?: (attempt: Attempt, rings: Rings) => void): Answer {
  const v = analyze(shape, mod, { ...limits, onProgress: (attempt, soFar) => onProgress?.(attempt, full(soFar)) });
  let found: Answer, problem: string | null;
  if (v.kind === 'tiles') {
    found = { kind: v.kind, tiling: v.tiling };
    problem = checkTiling(shape, v.tiling);
  } else {
    const { hc, hh } = v.heesch, loose = hh > hc;
    found = v.kind === 'finite' ? { kind: v.kind, rings: { count: hc, tiles: v.tiles }, loose } : { kind: v.kind, rings: full(v.heesch) };
    problem = v.kind === 'finite' ? checkRings(shape, v.tiles, hc, loose) : hc ? checkPatch(shape, v.heesch.hcPatch, hc, false) : null;
  }
  if (problem) throw new Error(`The result failed its check: ${problem}`);
  return found;
}
