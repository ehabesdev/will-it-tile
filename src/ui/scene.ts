/** The tiles to draw for what the engine found: the group, the copies inside the window, the places for numbers. */
import { type GridName, pack, unpackX, unpackY } from '../engine/grid.ts';
import type { Placement } from '../engine/neighbourhood.ts';
import type { Shape } from '../engine/shape.ts';
import type { Tiling } from '../engine/tiling.ts';
import { bounds, type Box, cellPolygon, type Point, shiftToPage } from './geometry.ts';

const pageShift = (grid: GridName, shift: number): Point => shiftToPage(grid, unpackX(shift), unpackY(shift));

/**
 * The dot product of two shifts on the page, up to a constant factor but as an integer. With fractions,
 * rounding errors would send the reduction into an endless loop at ratios of exactly one half.
 */
function dot(grid: GridName, a: number, b: number): number {
  const ax = unpackX(a), ay = unpackY(a), bx = unpackX(b), by = unpackY(b), plain = ax * bx + ay * by;
  return grid === 'omino' ? plain : 2 * plain + ax * by + ay * bx;
}

/** The box of each orientation on the page (without its shift). */
const orientationBoxes = (shape: Shape): Box[] =>
  shape.orientations.map((o) => bounds(o.cells.flatMap((c) => cellPolygon(shape.grid.name, c))));

/** A box around all the given tiles. */
export function boxOf(shape: Shape, tiles: Iterable<Placement>): Box {
  const boxes = orientationBoxes(shape);
  return bounds([...tiles].flatMap((t) => {
    const b = boxes[t.orientation], [dx, dy] = pageShift(shape.grid.name, t.shift);
    return [[b.x + dx, b.y + dy], [b.x + b.w + dx, b.y + b.h + dy]] as Point[];
  }));
}

/** A tiling ready for drawing: the two shortest repeat vectors and a compact group. */
export interface Floor {
  readonly periods: readonly [number, number];
  /** The first tile is a copy lying just as the shape was drawn, with shift 0. */
  readonly group: readonly Placement[];
}

export function layFloor(shape: Shape, tiling: Tiling): Floor {
  const { grid, orientations } = shape;
  // Lattice reduction: subtract multiples of the shorter vector from the longer one until that no longer helps.
  let [v, w] = tiling.periods.map(([x, y]) => pack(x, y));
  for (;;) {
    if (dot(grid.name, v, v) > dot(grid.name, w, w)) [v, w] = [w, v];
    const m = Math.round(dot(grid.name, v, w) / dot(grid.name, v, v));
    if (m === 0) break;
    w -= m * v;
  }

  const [first, ...rest] = [...tiling.tiles].sort((a, b) => a.orientation - b.orientation);
  const group: Placement[] = [{ orientation: first.orientation, shift: 0 }];
  const filled = new Set(orientations[first.orientation].cells);
  const boxes = orientationBoxes(shape);
  const middle = (b: Box): Point => [b.x + b.w / 2, b.y + b.h / 2];
  const [vx, vy] = pageShift(grid.name, v), [wx, wy] = pageShift(grid.name, w), det = vx * wy - vy * wx;
  while (rest.length) {
    // Of the equivalent places for each tile, take the one that shares the most edges with the group.
    const [mx, my] = middle(boxOf(shape, group));
    let best = { score: -Infinity, index: 0, shift: 0 };
    rest.forEach((t, index) => {
      const at = t.shift - first.shift, [cx, cy] = middle(boxes[t.orientation]), [sx, sy] = pageShift(grid.name, at);
      const ex = mx - cx - sx, ey = my - cy - sy;
      const i0 = Math.round((ex * wy - ey * wx) / det), j0 = Math.round((vx * ey - vy * ex) / det);
      for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) {
        const shift = at + i * v + j * w;
        let edges = 0;
        for (const c of orientations[t.orientation].cells) for (const d of grid.edge(c)) if (filled.has(c + shift + d)) edges++;
        const score = edges - 0.15 * Math.hypot(ex - i * vx - j * wx, ey - i * vy - j * wy);
        if (score > best.score) best = { score, index, shift };
      }
    });
    const [t] = rest.splice(best.index, 1);
    group.push({ orientation: t.orientation, shift: best.shift });
    for (const c of orientations[t.orientation].cells) filled.add(c + best.shift);
  }
  return { periods: [v, w], group };
}

/** The tiles of the tiling that fall inside the window `view`. */
export function tilesIn(shape: Shape, { periods, group }: Floor, view: Box): Placement[] {
  const grid = shape.grid.name, boxes = orientationBoxes(shape);
  const [vx, vy] = pageShift(grid, periods[0]), [wx, wy] = pageShift(grid, periods[1]), det = vx * wy - vy * wx;
  const out: Placement[] = [];
  for (const t of group) {
    const b = boxes[t.orientation], [sx, sy] = pageShift(grid, t.shift);
    // The top left corner of a tile must lie in this range; the corners of the range are converted to lattice coordinates.
    const x0 = view.x - b.w - b.x - sx, x1 = view.x + view.w - b.x - sx, y0 = view.y - b.h - b.y - sy, y1 = view.y + view.h - b.y - sy;
    const r = bounds([[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [(x * wy - y * wx) / det, (vx * y - vy * x) / det] as Point));
    for (let i = Math.floor(r.x); i <= Math.ceil(r.x + r.w); i++) for (let j = Math.floor(r.y); j <= Math.ceil(r.y + r.h); j++) {
      const x = i * vx + j * wx, y = i * vy + j * wy;
      if (x > x0 && x < x1 && y > y0 && y < y1) out.push({ orientation: t.orientation, shift: t.shift + i * periods[0] + j * periods[1] });
    }
  }
  return out;
}

/** The best place for a number inside a tile: far from the edges and close to the middle. */
export function labelSpot(loop: readonly Point[]): Point {
  const { x: x0, y: y0, w, h } = bounds(loop), ox = x0 + w / 2, oy = y0 + h / 2;
  const sides = loop.map((q, i) => [loop[(i + loop.length - 1) % loop.length], q] as const);
  const distance = (x: number, y: number, [ax, ay]: Point, [bx, by]: Point): number => {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy);
  };
  let best = -Infinity, spot: Point = [ox, oy];
  for (let y = y0 + 0.2; y < y0 + h; y += 0.15) for (let x = x0 + 0.2; x < x0 + w; x += 0.15) {
    const crossings = sides.filter(([a, b]) => (a[1] > y) !== (b[1] > y) && x < ((a[0] - b[0]) * (y - b[1])) / (a[1] - b[1]) + b[0]).length;
    if (crossings % 2 === 0) continue;
    const score = 3 * Math.min(0.9, ...sides.map(([a, b]) => distance(x, y, a, b))) - 0.22 * Math.hypot(x - ox, y - oy);
    if (score > best) { best = score; spot = [x, y]; }
  }
  return spot;
}

/** The point referred to and the label's box. */
export interface Tag { readonly from: Point; readonly box: Box }

/**
 * The place nearest to one of the `marks` for a label of size `w` x `h`: a box that stays inside the window
 * and covers none of the `filled` points. If there is none, the box that covers the fewest; it goes a little
 * further away rather than cover `spare` points (all marked places, numbers). `corner`: the size of the
 * bottom right corner of the window, where the buttons are.
 */
export function tagSpot(marks: readonly Point[], filled: readonly Point[], w: number, h: number, view: Box, corner: Point = [0, 0], spare: readonly Point[] = marks): Tag | null {
  const reach = 0.62, right = view.x + view.w, bottom = view.y + view.h;
  // The label is low: with the points sorted from top to bottom, each box only needs those in its own strip.
  const rows = [...filled].sort((a, b) => a[1] - b[1]);
  const below = (y: number): number => {
    let low = 0, high = rows.length;
    while (low < high) { const mid = (low + high) >> 1; if (rows[mid][1] > y) high = mid; else low = mid + 1; }
    return low;
  };
  let least = Infinity, fallback: Tag | null = null;
  for (let away = 0.8; away < 16; away += 0.3) for (const from of marks) for (let a = 0; a < 16; a++) {
    // Starting at the top, then alternating to both sides.
    const turn = (a % 2 ? -1 : 1) * Math.ceil(a / 2) * (Math.PI / 8) - Math.PI / 2, dx = Math.cos(turn), dy = Math.sin(turn);
    // Keep the side of the box that faces the point exactly `away` from it.
    const far = away + Math.min(w / 2 / Math.max(Math.abs(dx), 1e-9), h / 2 / Math.max(Math.abs(dy), 1e-9));
    const box = { x: from[0] + dx * far - w / 2, y: from[1] + dy * far - h / 2, w, h };
    if (box.x < view.x || box.y < view.y || box.x + w > right || box.y + h > bottom || (box.x + w > right - corner[0] && box.y + h > bottom - corner[1])) continue;
    const covers = ([x, y]: Point): boolean => x > box.x - reach && x < box.x + w + reach && y > box.y - reach && y < box.y + h + reach;
    let covered = 0;
    for (let i = below(box.y - reach); i < rows.length && rows[i][1] < box.y + h + reach; i++) if (covers(rows[i])) covered++;
    if (!covered) return { from, box };
    if (2 * away > least || marks.some(covers)) continue;
    const cost = covered + 6 * spare.filter(covers).length + 2 * away;
    if (cost < least) { least = cost; fallback = { from, box }; }
  }
  return fallback;
}
