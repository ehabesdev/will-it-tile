/** A "no" that can be followed by hand: every way to fill the two sides of the arrow's stem. */
import { GRIDS, pack, unpackY } from '../engine/grid.ts';
import { cellsOf, Neighbourhood, type Placement } from '../engine/neighbourhood.ts';
import { makeShape, type Shape } from '../engine/shape.ts';

/** Every way to cover the two given cells next to the shape with copies that overlap neither it nor each other. */
function waysToFill(shape: Shape, [a, b]: readonly [number, number]): Placement[][] {
  const near = new Neighbourhood(shape).at[0].map((place) => ({ place, cells: new Set(cellsOf(shape, place)) }));
  const both = near.filter((p) => p.cells.has(a) && p.cells.has(b)).map((p) => [p.place]);
  const onlyA = near.filter((p) => p.cells.has(a) && !p.cells.has(b)), onlyB = near.filter((p) => p.cells.has(b) && !p.cells.has(a));
  return [...both, ...onlyA.flatMap((p) => onlyB.filter((q) => ![...q.cells].some((c) => p.cells.has(c))).map((q) => [p.place, q.place]))];
}

/** All pairs for the arrow: each way to fill the left side of the stem with each way to fill the right side. */
export function arrowPairs(arrow: readonly number[]): { shape: Shape; left: Placement[][]; right: Placement[][] } {
  const shape = makeShape(GRIDS.omino, arrow), [upper, lower] = shape.orientations[0].cells.filter((c) => unpackY(c) >= 3);
  const side = (dx: number): Placement[][] => waysToFill(shape, [upper + pack(dx, 0), lower + pack(dx, 0)]);
  return { shape, left: side(-1), right: side(1) };
}
