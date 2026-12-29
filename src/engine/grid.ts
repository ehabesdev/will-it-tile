/**
 * Grids. Every cell is a single integer: pack(x, y) = x * 4096 + y. This representation is additive:
 * a translation is just an addition.
 *
 * The triangle grid uses Kaplan's sparse hexagonal representation (arXiv:2105.09438), with one
 * difference: the origin is at a vertex. That makes all 12 symmetries purely linear. Triangles
 * pointing up are in the residue class (1,1) mod 3, those pointing down in (2,2).
 */
export type GridName = 'omino' | 'hex' | 'iamond';

export const BASE = 4096;
const HALF = BASE / 2;

export const pack = (x: number, y: number): number => x * BASE + y;
export const unpackX = (c: number): number => Math.floor((c + HALF) / BASE);
export const unpackY = (c: number): number => c - unpackX(c) * BASE;
export const mod = (a: number, m: number): number => ((a % m) + m) % m;

export type Matrix = readonly [number, number, number, number];

export interface Grid {
  readonly name: GridName;
  /** The rotations and reflections of the grid. */
  readonly matrices: readonly Matrix[];
  /** The allowed translations are the lattice step * Z². */
  readonly step: number;
  /** Number of grid cells per unit of translation. */
  readonly cellsPerUnit: number;
  isCell(x: number, y: number): boolean;
  /** Offsets of the neighbours that share an edge. */
  edge(cell: number): readonly number[];
  /** Offsets of all neighbours that share at least one point. */
  touch(cell: number): readonly number[];
}

const packAll = (v: readonly (readonly [number, number])[]): number[] => v.map(([x, y]) => pack(x, y));

const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
];

function dihedral(rotation: Matrix, reflection: Matrix, order: number): Matrix[] {
  const out: Matrix[] = [];
  let r: Matrix = [1, 0, 0, 1];
  for (let i = 0; i < order; i++) {
    out.push(r, mul(r, reflection));
    r = mul(rotation, r);
  }
  return out;
}

const SQ_EDGE = packAll([[1, 0], [0, 1], [-1, 0], [0, -1]]);
const SQ_TOUCH = [...SQ_EDGE, ...packAll([[1, 1], [-1, 1], [-1, -1], [1, -1]])];
const HEX_EDGE = packAll([[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]);

const TRI_SAME: [number, number][] = [[3, 0], [0, 3], [-3, 3], [-3, 0], [0, -3], [3, -3]];
const UP_EDGE = packAll([[1, 1], [-2, 1], [1, -2]]);
const UP_TOUCH = [...UP_EDGE, ...packAll([...TRI_SAME, [-2, 4], [-2, -2], [4, -2]])];
const DOWN_EDGE = UP_EDGE.map((d) => -d);
const DOWN_TOUCH = UP_TOUCH.map((d) => -d);
const isUp = (cell: number): boolean => mod(unpackX(cell), 3) === 1;

const HEX_MATRICES = dihedral([0, -1, 1, 1], [0, 1, 1, 0], 6);

export const GRIDS: Record<GridName, Grid> = {
  omino: {
    name: 'omino',
    matrices: dihedral([0, -1, 1, 0], [0, 1, 1, 0], 4),
    step: 1,
    cellsPerUnit: 1,
    isCell: () => true,
    edge: () => SQ_EDGE,
    touch: () => SQ_TOUCH,
  },
  hex: {
    name: 'hex',
    matrices: HEX_MATRICES,
    step: 1,
    cellsPerUnit: 1,
    isCell: () => true,
    edge: () => HEX_EDGE,
    touch: () => HEX_EDGE,
  },
  iamond: {
    name: 'iamond',
    matrices: HEX_MATRICES,
    step: 3,
    cellsPerUnit: 2,
    isCell: (x, y) => { const m = mod(x, 3); return m !== 0 && m === mod(y, 3); },
    edge: (c) => (isUp(c) ? UP_EDGE : DOWN_EDGE),
    touch: (c) => (isUp(c) ? UP_TOUCH : DOWN_TOUCH),
  },
};
