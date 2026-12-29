/** From cells to the screen: corners, outlines and SVG paths. */
import { type Grid, type GridName, unpackX, unpackY } from '../engine/grid.ts';

export type Point = readonly [number, number];

/**
 * Corners of a cell, relative to its centre. They are kept as integers, so that shared edges match
 * without rounding errors. The corners of a hexagon fall on thirds of a unit, which is why all its
 * coordinates are multiplied by 3.
 */
const CORNERS: Record<GridName, (x: number, y: number) => Point[]> = {
  omino: (x, y) => [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]],
  hex: (x, y) => ([[1, 1], [-1, 2], [-2, 1], [-1, -1], [1, -2], [2, -1]] as const).map(([a, b]) => [3 * x + a, 3 * y + b]),
  iamond: (x, y) => {
    const s = (((x % 3) + 3) % 3) === 1 ? 1 : -1;
    return ([[-1, 2], [-1, -1], [2, -1]] as const).map(([a, b]) => [x + s * a, y + s * b]);
  },
};

const SQRT3_2 = Math.sqrt(3) / 2;
/** Converts corner coordinates to the page; in all three grids a cell has an area of about 1 square unit. */
const SCALE: Record<GridName, number> = { omino: 1, hex: 1.075 / 3, iamond: 1.52 / 3 };

function toPage(grid: GridName, u: number, v: number): Point {
  const s = SCALE[grid];
  return grid === 'omino' ? [u, v] : [(u + v / 2) * s, v * SQRT3_2 * s];
}

/** What a shift in cell coordinates amounts to on the page. */
export function shiftToPage(grid: GridName, dx: number, dy: number): Point {
  return grid === 'hex' ? toPage(grid, 3 * dx, 3 * dy) : toPage(grid, dx, dy);
}

export const cellPolygon = (grid: GridName, cell: number): Point[] =>
  CORNERS[grid](unpackX(cell), unpackY(cell)).map(([u, v]) => toPage(grid, u, v));

export const middleOf = (p: readonly Point[]): Point =>
  [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

/**
 * The boundary of a set of cells, as closed polygons in page coordinates. Cells that touch only at a
 * corner don't count as joined: at that corner, each piece keeps its own boundary.
 */
export function outline(grid: Grid, cells: Iterable<number>): Point[][] {
  const edges = new Map<string, Point[]>();
  const key = (p: Point): string => `${p[0]},${p[1]}`;
  for (const c of cells) {
    const p = CORNERS[grid.name](unpackX(c), unpackY(c));
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], back = edges.get(key(b));
      const j = back ? back.findIndex((q) => key(q) === key(a)) : -1;
      if (j >= 0) { back!.splice(j, 1); return; } // shared by two cells: not on the boundary
      const out = edges.get(key(a));
      if (out) out.push(b); else edges.set(key(a), [b]);
    });
  }
  /** The turn to the right when coming from a to b and going on to c. Filled cells are always on the right, so the sharpest right turn stays on the same piece. */
  const turn = (a: Point, b: Point, c: Point): number => {
    const [px, py] = toPage(grid.name, b[0] - a[0], b[1] - a[1]), [qx, qy] = toPage(grid.name, c[0] - b[0], c[1] - b[1]);
    return Math.atan2(px * qy - py * qx, px * qx + py * qy);
  };
  const loops: Point[][] = [];
  for (const [start, outs] of edges) while (outs.length) {
    const first = outs[0], loop: Point[] = [];
    let from = start.split(',').map(Number) as unknown as Point, to = first;
    do {
      loop.push(to);
      const ways = edges.get(key(to))!, turns = ways.map((c) => turn(from, to, c));
      from = to;
      [to] = ways.splice(turns.indexOf(Math.max(...turns)), 1);
    } while (to !== first);
    // Corners in the middle of a straight line are not needed.
    const n = loop.length;
    const corners = loop.filter((q, i) => {
      const p = loop[(i + n - 1) % n], r = loop[(i + 1) % n];
      return (q[0] - p[0]) * (r[1] - q[1]) !== (q[1] - p[1]) * (r[0] - q[0]);
    });
    loops.push(corners.map(([u, v]) => toPage(grid.name, u, v)));
  }
  return loops;
}

export const fmt = (n: number): string => String(Math.round(n * 1000) / 1000);

/**
 * Moves a closed polygon inwards (outwards if negative) by `by`; `dir` holds the directions of its edges.
 * `outline` returns outer boundaries clockwise on the screen and holes the other way round; both move the right way.
 */
function inset(loop: readonly Point[], by: number): { at: Point[]; dir: Point[] } {
  const n = loop.length;
  const dir = loop.map((a, i): Point => {
    const b = loop[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  const at = loop.map((b, i): Point => {
    const p = dir[(i + n - 1) % n], q = dir[i], k = by / (1 + p[0] * q[0] + p[1] * q[1]);
    return [b[0] - (p[1] + q[1]) * k, b[1] + (p[0] + q[0]) * k];
  });
  return { at, dir };
}

/** Turns closed polygons into an SVG path, moved inwards by `by` and with corners rounded by `radius`. */
export function toPath(loops: readonly (readonly Point[])[], radius = 0, by = 0): string {
  return loops.map((loop) => {
    const { at, dir } = inset(loop, by), n = at.length;
    return at.map((b, i) => {
      if (!radius) return `${i ? 'L' : 'M'}${fmt(b[0])} ${fmt(b[1])}`;
      const a = at[(i + n - 1) % n], c = at[(i + 1) % n], p = dir[(i + n - 1) % n], q = dir[i];
      const t = Math.min(radius, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
      return `${i ? 'L' : 'M'}${fmt(b[0] - p[0] * t)} ${fmt(b[1] - p[1] * t)}Q${fmt(b[0])} ${fmt(b[1])} ${fmt(b[0] + q[0] * t)} ${fmt(b[1] + q[1] * t)}`;
    }).join('') + 'Z';
  }).join('');
}

/** Light comes from the top left: an open path along the edges that face it, on the boundary moved inwards by `by`. */
export function litPath(loops: readonly (readonly Point[])[], radius: number, by: number): string {
  return loops.map((loop) => {
    const { at, dir } = inset(loop, by), n = at.length;
    const lit = dir.map(([x, y]) => 0.89 * x - 0.45 * y > 0.35);
    const along = (i: number, k: number, t: number): string => {
      const q = dir[k % n], b = at[i % n];
      return `${fmt(b[0] + q[0] * t)} ${fmt(b[1] + q[1] * t)}`;
    };
    let d = '';
    for (let i = 0; i < n; i++) {
      if (!lit[i] || lit[(i + n - 1) % n]) continue;
      d += `M${along(i, i, radius)}`;
      let k = i;
      for (; lit[(k + 1) % n]; k++) {
        const c = at[(k + 1) % n];
        d += `L${along(k + 1, k, -radius)}Q${fmt(c[0])} ${fmt(c[1])} ${along(k + 1, k + 1, radius)}`;
      }
      d += `L${along(k + 1, k, -radius)}`;
    }
    return d;
  }).join('');
}

export interface Box { x: number; y: number; w: number; h: number }

export function bounds(points: Iterable<Point>): Box {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
