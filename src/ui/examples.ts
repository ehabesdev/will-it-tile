/**
 * Ready-made shapes. `result`: the number of tiles in the repeating group if the shape tiles ('g2'), otherwise
 * the number of rings ('2'; '3/4' if holes in the outer ring allow one more). Checked by test/ui.test.ts.
 * The shapes with many rings come from Craig S. Kaplan's data set: https://cs.uwaterloo.ca/~csk/heesch/
 */
import type { GridName } from '../engine/grid.ts';
import { GRIDS, pack } from '../engine/grid.ts';
import { normalize } from '../engine/shape.ts';

export interface Example { id: string; grid: GridName; cells: number[]; result: string }

const draw = (...rows: string[]): number[] => rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [pack(x, y)] : [])));
/** "x,y x,y ..." */
const at = (text: string): number[] => text.split(' ').map((p) => { const [x, y] = p.split(','); return pack(+x, +y); });
const make = (id: string, grid: GridName, cells: number[], result: string): Example => ({ id, grid, cells: normalize(GRIDS[grid], cells), result });

export const EXAMPLES: readonly Example[] = [
  make('duck', 'omino', draw('.##...', '###...', '.##..#', '.#####', '.####.'), 'g2'),
  make('castle', 'omino', draw('#.#.#', '#####', '.###.', '.###.', '#####'), 'g2'),
  make('square9', 'omino', draw('#..', '###', '..#', '.##', '.#.', '.#.'), 'g8'),
  make('triangle12', 'iamond', at('1,1 1,4 2,2 2,5 4,4 4,7 5,2 5,5 5,8 7,1 7,4 8,2'), 'g12'),
  make('arrow', 'omino', draw('..#..', '.###.', '#####', '..#..', '..#..'), '0'),
  make('heart', 'omino', draw('.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'), '1'),
  make('hex6', 'hex', at('0,2 1,1 2,0 3,0 4,0 4,1'), '2'),
  make('hex7', 'hex', at('0,2 1,2 2,1 2,2 2,3 3,0 4,0'), '3'),
  make('triangle10', 'iamond', at('2,8 4,4 4,7 5,5 7,4 7,7 8,2 8,5 10,1 11,2'), '3/4'),
  make('hex11', 'hex', at('0,2 0,4 1,2 1,4 2,1 2,3 3,0 3,1 3,2 3,3 4,0'), '4'),
];
