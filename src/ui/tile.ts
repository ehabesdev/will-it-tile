/** Drawing a glazed tile: shadow, rim, the darker glaze that gathers at the edge, the face, and light from the top left. */
import { GRIDS, type GridName, unpackX, unpackY } from '../engine/grid.ts';
import { carry, type Shape } from '../engine/shape.ts';
import { bounds, type Box, cellPolygon, fmt, litPath, middleOf, outline, type Point, shiftToPage, toPath } from './geometry.ts';

/** Half the joint between tiles, and the corner radius. */
const JOINT = 0.048, ROUND = 0.17;

export type Loops = readonly (readonly Point[])[];

export const shadow = (loops: Loops): string => `<path class="shadow" transform="translate(.03 .05)" d="${toPath(loops, ROUND, JOINT)}"/>`;

/** `eye`: a dot that always sits in the same spot of the tile; on flipped tiles it becomes a ring. */
export function face(loops: Loops, eye: Point | null = null, hollow = false): string {
  const layer = (name: string, by: number): string => `<path class="${name}" d="${toPath(loops, ROUND, JOINT + by)}"/>`;
  const dot = eye && `<circle class="${hollow ? 'eye-ring' : 'eye'}" cx="${fmt(eye[0])}" cy="${fmt(eye[1])}" r="${hollow ? 0.13 : 0.15}"/>`;
  return `${layer('rim', 0)}${layer('edge', 0.05)}${layer('body', 0.1)}<path class="shine" d="${litPath(loops, ROUND, JOINT + 0.085)}"/>${dot ?? ''}`;
}

/** Open or overlapping places: red, with a cross in every cell so that colour isn't the only sign. */
export function gapMarks(grid: GridName, cells: readonly number[]): string {
  if (!cells.length) return '';
  const cross = cells.map((c) => {
    const [x, y] = middleOf(cellPolygon(grid, c)), r = 0.17;
    return `M${fmt(x - r)} ${fmt(y - r)}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`;
  }).join('');
  return `<path class="gap" d="${toPath(outline(GRIDS[grid], cells), 0.12, 0.05)}"/><path class="cross" d="${cross}"/>`;
}

export const viewBox = (b: Box, margin = 0.1): string =>
  `viewBox="${fmt(b.x - margin)} ${fmt(b.y - margin)} ${fmt(b.w + 2 * margin)} ${fmt(b.h + 2 * margin)}"`;

/** What is needed to draw each orientation of the shape, without its shift. */
export interface Glazed {
  readonly loops: Loops;
  readonly box: Box;
  readonly middle: Point;
  readonly eye: Point;
  readonly mirrored: boolean;
  /** How the tile lies, which sets its colour in a tiling. */
  readonly stance: 'as-drawn' | 'turned' | 'flipped';
}

export function glaze(shape: Shape, eye: number): Glazed[] {
  const { grid, orientations } = shape;
  return orientations.map((o, i) => {
    const loops = outline(grid, o.cells), centres = o.cells.map((c) => middleOf(cellPolygon(grid.name, c)));
    return {
      loops, box: bounds(loops.flat()), middle: middleOf(centres),
      eye: middleOf(cellPolygon(grid.name, carry(shape, i, eye))),
      mirrored: o.mirrored, stance: o.mirrored ? 'flipped' : o.turn ? 'turned' : 'as-drawn',
    };
  });
}

/** What a shift amounts to on the page. */
export const offset = (shape: Shape, shift: number): Point => shiftToPage(shape.grid.name, unpackX(shift), unpackY(shift));

/** Every tile's glaze turns out a little different: a shade that depends on the position and never changes. */
export function tone(x: number, y: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return [1, 0.68, 0.36, 0.1][Math.floor((h - Math.floor(h)) * 4)];
}
