/**
 * Short text form of a shape, used in the links that share it. Example: "h=4.6.3".
 * The letter names the grid; the rest says, row by row, which columns are filled: every character
 * (0-9, a-v) stands for five columns from left to right, written as a binary number.
 */
import { GRIDS, type GridName, mod, pack, unpackX, unpackY } from '../engine/grid.ts';
import { normalize } from '../engine/shape.ts';

/** Address of the published site. Links copied from a page opened from disk point here too. */
export const SITE = 'https://ehabesdev.github.io/will-it-tile/';

const LETTER: Record<GridName, string> = { omino: 's', hex: 'h', iamond: 't' };
const MAX_ROWS = 64, MAX_COLUMNS = 120;

export function encode(grid: GridName, cells: Iterable<number>): string {
  const rows: number[][] = [];
  for (const c of normalize(GRIDS[grid], cells)) {
    const x = unpackX(c), y = unpackY(c);
    const [col, row] = grid === 'iamond' ? [2 * Math.floor(x / 3) + mod(x, 3) - 1, Math.floor(y / 3)] : [x, y];
    while (rows.length <= row) rows.push([]);
    const digits = rows[row], k = Math.floor(col / 5);
    while (digits.length <= k) digits.push(0);
    digits[k] |= 1 << (col % 5);
  }
  return `${LETTER[grid]}=${rows.map((r) => r.map((d) => d.toString(32)).join('')).join('.')}`;
}

/** Returns null if the text is broken or far too large. */
export function decode(text: string): { grid: GridName; cells: number[] } | null {
  const m = /^#?([sht])=([0-9a-v.]+)$/.exec(text);
  if (!m) return null;
  const grid = (Object.keys(LETTER) as GridName[]).find((g) => LETTER[g] === m[1])!;
  const rows = m[2].split('.');
  if (rows.length > MAX_ROWS || rows.some((r) => r.length * 5 > MAX_COLUMNS)) return null;
  const cells: number[] = [];
  rows.forEach((r, row) => [...r].forEach((ch, k) => {
    const d = parseInt(ch, 32);
    for (let b = 0; b < 5; b++) if (d & (1 << b)) {
      const col = 5 * k + b;
      cells.push(grid === 'iamond' ? pack(3 * (col >> 1) + (col & 1) + 1, 3 * row + (col & 1) + 1) : pack(col, row));
    }
  }));
  return cells.length ? { grid, cells: normalize(GRIDS[grid], cells) } : null;
}
