/**
 * Final results. Nothing is computed again when a shape is rotated or flipped: the old result goes through
 * the same transformation. This way the picture turns together with the shape.
 */
import { pack, unpackX, unpackY } from '../engine/grid.ts';
import type { Placement } from '../engine/neighbourhood.ts';
import { canonicalKey, normalize, type Shape, transform } from '../engine/shape.ts';
import type { Outcome } from '../messages.ts';

type Vec = readonly [number, number];

/** The basis of the lattice spanned by two vectors, in the form [a, 0], [b, d] with a, d > 0. */
function standardPeriods(v: Vec, w: Vec): [Vec, Vec] {
  while (v[1] !== 0) {
    const k = Math.trunc(w[1] / v[1]);
    [v, w] = [[w[0] - k * v[0], w[1] - k * v[1]], v];
  }
  const sign = (u: Vec, i: 0 | 1): Vec => (u[i] < 0 ? [-u[0], -u[1]] : u), a = Math.abs(v[0]), [b, d] = sign(w, 1);
  return [[a, 0], [((b % a) + a) % a, d]];
}

/** Carries the result found for `from` over to `to`, a rotated or flipped copy of it. */
function adapt(outcome: Outcome, from: Shape, to: Shape): Outcome {
  const { grid } = from, home = to.orientations[0].cells.join();
  const m = grid.matrices.find((k) => normalize(grid, from.orientations[0].cells.map((c) => transform(k, c))).join() === home);
  if (!m) throw new Error('The shapes are not the same');
  const index = new Map(to.orientations.map((o, i) => [o.cells.join(), i]));
  const lowest = (cells: number[]): number => cells.reduce((a, b) => Math.min(a, b));
  const origin = lowest(from.orientations[0].cells.map((c) => transform(m, c))) - to.orientations[0].cells[0];
  const tile = <T extends Placement>(t: T): T => {
    const cells = from.orientations[t.orientation].cells.map((c) => transform(m, c + t.shift)), at = normalize(grid, cells);
    return { ...t, orientation: index.get(at.join())!, shift: lowest(cells) - at[0] - origin };
  };
  const move = ([x, y]: Vec): Vec => { const c = transform(m, pack(x, y)); return [unpackX(c), unpackY(c)]; };
  if (outcome.kind === 'tiles') {
    const { periods, tiles } = outcome.tiling;
    return { kind: 'tiles', tiling: { periods: standardPeriods(move(periods[0]), move(periods[1])), tiles: tiles.map(tile) } };
  }
  const { rings, loose } = outcome;
  return { kind: 'finite', rings: { count: rings.count, tiles: rings.tiles.map(tile) }, loose };
}

export class Memory {
  private readonly known = new Map<string, { shape: Shape; outcome: Outcome }>();

  private key({ grid, orientations }: Shape): string { return grid.name + canonicalKey(grid, orientations[0].cells); }

  put(shape: Shape, outcome: Outcome): void { this.known.set(this.key(shape), { shape, outcome }); }

  get(shape: Shape): Outcome | null {
    const found = this.known.get(this.key(shape));
    return found ? adapt(found.outcome, found.shape, shape) : null;
  }
}
