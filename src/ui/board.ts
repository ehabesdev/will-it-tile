/** The drawing board: cells are painted and erased with the mouse, a finger or the keyboard. */
import { GRIDS, type GridName } from '../engine/grid.ts';
import { boardCells, type Drawing, place } from './drawing.ts';
import { bounds, cellPolygon, fmt, middleOf, outline, type Point, toPath } from './geometry.ts';
import { face, gapMarks, shadow } from './tile.ts';

export interface BoardEvents {
  /** `start`: the first cell of a new stroke. */
  paint(cells: ReadonlySet<number>, start: boolean): void;
  /** The keyboard cursor moved to a cell or changed it. */
  visit(row: number, column: number, painted: boolean): void;
}

const cellPath = (grid: GridName, cell: number): string => toPath([cellPolygon(grid, cell)]);

/** Thin lines between painted cells that lie side by side. */
function seams(grid: GridName, cells: ReadonlySet<number>): string {
  const lines = new Set<string>(), seen = new Set<string>();
  for (const c of cells) {
    const p = cellPolygon(grid, c);
    p.forEach((a, i) => {
      const line = [a, p[(i + 1) % p.length]].map(([x, y]) => `${fmt(x)} ${fmt(y)}`).sort().join('L');
      if (seen.has(line)) lines.add(`M${line}`);
      seen.add(line);
    });
  }
  return [...lines].join('');
}

export class Board {
  private drawing: Drawing = place('omino', []);
  private cells: { cell: number; middle: Point }[] = [];
  /** The cell of the keyboard cursor (its index in `cells`). */
  private cursor = 0;
  /** The stroke in progress: whether it paints or erases, and where it was last. */
  private stroke: { pointer: number; fill: boolean; at: Point } | null = null;
  private readonly svg: SVGSVGElement;
  private readonly events: BoardEvents;

  constructor(svg: SVGSVGElement, events: BoardEvents) {
    this.svg = svg;
    this.events = events;
    svg.addEventListener('pointerdown', (e) => this.begin(e));
    svg.addEventListener('pointermove', (e) => this.follow(e));
    for (const end of ['pointerup', 'pointercancel'] as const) svg.addEventListener(end, (e) => { if (e.pointerId === this.stroke?.pointer) this.stroke = null; });
    svg.addEventListener('keydown', (e) => this.key(e));
    // Firefox doesn't count it as :focus-visible when the keys are used after a mouse click.
    for (const other of ['pointerdown', 'blur'] as const) svg.addEventListener(other, () => svg.classList.remove('keyed'));
  }

  /** `gaps`: empty cells inside the shape (holes), which get marked. */
  show(drawing: Drawing, gaps: readonly number[] = []): void {
    const { grid, cells, size, eye } = drawing, was = this.drawing;
    if (!this.cells.length || was.grid !== grid || was.size.columns !== size.columns || was.size.rows !== size.rows) {
      this.cells = boardCells(grid, size).map((cell) => ({ cell, middle: middleOf(cellPolygon(grid, cell)) }));
      this.cursor = Math.floor(size.rows / 2) * size.columns + Math.floor(size.columns / 2);
    }
    this.drawing = drawing;
    const b = bounds(this.cells.flatMap((c) => cellPolygon(grid, c.cell))), m = 0.06;
    this.svg.setAttribute('viewBox', [b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m].map(fmt).join(' '));
    let piece = '';
    if (cells.size) {
      const loops = outline(GRIDS[grid], cells);
      piece = `<g class="ring-0">${shadow(loops)}${face(loops, middleOf(cellPolygon(grid, eye)))}<path class="seams" d="${seams(grid, cells)}"/></g>`;
    }
    const here = cellPath(grid, this.cells[this.cursor].cell);
    this.svg.innerHTML = `<g class="cells">${this.cells.map(({ cell }) => `<path d="${cellPath(grid, cell)}"/>`).join('')}</g><g class="piece">${piece}${gapMarks(grid, gaps)}</g><path class="cursor under" d="${here}"/><path class="cursor" d="${here}"/>`;
  }

  private point(e: PointerEvent): Point {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM()!.inverse());
    return [p.x, p.y];
  }

  /** The cell a point lies in: in all three grids, the one with the nearest centre. */
  private hit([x, y]: Point): number {
    let best = -1, near = 0.8;
    this.cells.forEach(({ middle }, i) => {
      const d = Math.hypot(middle[0] - x, middle[1] - y);
      if (d < near) { near = d; best = i; }
    });
    return best;
  }

  private begin(e: PointerEvent): void {
    if (e.button !== 0 || this.stroke) return;
    const at = this.point(e), i = this.hit(at);
    if (i < 0) return;
    this.svg.setPointerCapture(e.pointerId);
    this.cursor = i;
    this.stroke = { pointer: e.pointerId, fill: !this.drawing.cells.has(this.cells[i].cell), at };
    this.fill([i], this.stroke.fill, true);
  }

  private follow(e: PointerEvent): void {
    const { stroke } = this;
    if (e.pointerId !== stroke?.pointer) return;
    // Don't skip the cells in between when the pointer moves fast.
    const to = this.point(e), [x, y] = stroke.at, steps = Math.ceil(Math.hypot(to[0] - x, to[1] - y) / 0.3);
    const passed = Array.from({ length: steps }, (_, k) => this.hit([x + ((to[0] - x) * (k + 1)) / steps, y + ((to[1] - y) * (k + 1)) / steps]));
    stroke.at = to;
    this.fill(passed.filter((i) => i >= 0), stroke.fill, false);
  }

  private fill(indexes: number[], on: boolean, start: boolean): void {
    const cells = new Set(this.drawing.cells);
    for (const i of indexes) if (on) cells.add(this.cells[i].cell); else cells.delete(this.cells[i].cell);
    if (cells.size !== this.drawing.cells.size) this.events.paint(cells, start);
  }

  private key(e: KeyboardEvent): void {
    const { columns, rows } = this.drawing.size, column = this.cursor % columns, row = Math.floor(this.cursor / columns);
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Point>)[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey || !(step || e.key === ' ' || e.key === 'Enter')) return;
    e.preventDefault();
    // Holding the space bar down must not paint and erase the cell over and over.
    if (e.repeat && !step) return;
    this.svg.classList.add('keyed');
    if (step) {
      const c = Math.min(columns - 1, Math.max(0, column + step[0])), r = Math.min(rows - 1, Math.max(0, row + step[1]));
      this.cursor = r * columns + c;
      for (const c of this.svg.querySelectorAll('.cursor')) c.setAttribute('d', cellPath(this.drawing.grid, this.cells[this.cursor].cell));
    } else {
      this.fill([this.cursor], !this.drawing.cells.has(this.cells[this.cursor].cell), true);
    }
    this.events.visit(Math.floor(this.cursor / columns) + 1, (this.cursor % columns) + 1, this.drawing.cells.has(this.cells[this.cursor].cell));
  }
}
