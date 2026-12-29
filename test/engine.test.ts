import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createModule } from 'cadical-wasm';
import { analyze } from '../src/engine/analyze.ts';
import { GRIDS, pack, type GridName } from '../src/engine/grid.ts';
import { checkPatch, checkRings, heesch } from '../src/engine/heesch.ts';
import { enumerateFree, hasHoles, makeShape, type Shape } from '../src/engine/shape.ts';
import { checkTiling, findTiling } from '../src/engine/tiling.ts';

const mod = await createModule();

/** A shape from a picture: '#' is filled. */
const draw = (grid: GridName, rows: string[]): Shape =>
  makeShape(GRIDS[grid], rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [pack(x, y)] : []))));

test('the numbers of free shapes match the known sequences', () => {
  const count = (g: GridName, max: number): number[] => Array.from({ length: max }, (_, i) => enumerateFree(GRIDS[g], i + 1).length);
  assert.deepEqual(count('omino', 8), [1, 1, 2, 5, 12, 35, 108, 369]); // OEIS A000105
  assert.deepEqual(count('hex', 6), [1, 1, 3, 7, 22, 82]); // OEIS A000228
  assert.deepEqual(count('iamond', 8), [1, 1, 1, 3, 4, 12, 24, 66]); // OEIS A000577
});

test('every shape of up to 6 squares tiles the plane', () => {
  for (let n = 1; n <= 6; n++) for (const cells of enumerateFree(GRIDS.omino, n)) {
    if (hasHoles(GRIDS.omino, cells)) continue;
    const shape = makeShape(GRIDS.omino, cells), v = analyze(shape, mod);
    assert.equal(v.kind, 'tiles');
    if (v.kind === 'tiles') assert.equal(checkTiling(shape, v.tiling), null);
  }
});

test('a 9-omino that runs out of rings without holes, yet tiles, is not called a non-tiler', () => {
  const shape = draw('omino', ['#..', '###', '..#', '.##', '.#.', '.#.']);
  const h = heesch(shape, mod, { maxLevel: 5 });
  assert.deepEqual([h.exact, h.hc, h.hh, h.nonTiler], [true, 3, 3, false]);
  const v = analyze(shape, mod);
  assert.equal(v.kind, 'tiles');
  if (v.kind === 'tiles') { assert.equal(v.tiling.tiles.length, 8); assert.equal(checkTiling(shape, v.tiling), null); }
});

test('a shape with a hole does not tile', () => {
  const v = analyze(draw('omino', ['###', '#.#', '##.']), mod);
  assert.ok(v.kind === 'finite' && v.heesch.hc === 0 && v.heesch.hh === 0);
});

test('the picture of a shape that does not tile: full rings and a last one that cannot be completed', () => {
  const seen = [0, 0, 0];
  for (const [grid, n, step] of [['omino', 9, 14], ['hex', 7, 5], ['iamond', 10, 4]] as const) enumerateFree(GRIDS[grid], n).forEach((cells, i) => {
    if (i % step || hasHoles(GRIDS[grid], cells)) return;
    const shape = makeShape(GRIDS[grid], cells), v = analyze(shape, mod, { maxLevel: 3, maxCopies: 2, polishMs: 20 });
    if (v.kind !== 'finite') return;
    const { hc, hh } = v.heesch;
    assert.equal(checkRings(shape, v.tiles, hc, hh > hc), null);
    assert.equal(Math.max(...v.tiles.map((t) => t.level)), hc + 1);
    seen[hc]++;
  });
  assert.ok(seen[0] > 10 && seen[1] > 3, JSON.stringify(seen));
});

test('a 6-hex with Hc = 2: its rings pass the independent check', () => {
  // Kaplan's data set, 06hex_0up.txt, first shape.
  const cells = [[-2, 2], [-1, 1], [0, 0], [1, 0], [2, 0], [2, 1]].map(([x, y]) => pack(x, y));
  const shape = makeShape(GRIDS.hex, cells), v = analyze(shape, mod);
  assert.ok(v.kind === 'finite');
  assert.deepEqual([v.heesch.hc, v.heesch.hh], [2, 2]);
  assert.equal(checkPatch(shape, v.heesch.hcPatch, 2, false), null);
});

test('the checkers catch broken results', () => {
  const cells = [[-2, 2], [-1, 1], [0, 0], [1, 0], [2, 0], [2, 1]].map(([x, y]) => pack(x, y));
  const shape = makeShape(GRIDS.hex, cells), { hcPatch } = heesch(shape, mod);
  const inner = hcPatch.findIndex((t) => t.level === 1);
  assert.notEqual(checkPatch(shape, hcPatch.filter((_, i) => i !== inner), 2, false), null, 'missing tile');
  assert.notEqual(checkPatch(shape, [...hcPatch, hcPatch[inner]], 2, false), null, 'overlapping tile');
  assert.notEqual(checkPatch(shape, hcPatch.map((t, i) => (i === inner ? { ...t, level: 2 } : t)), 2, false), null, 'wrong ring');
  assert.notEqual(checkPatch(shape, hcPatch, 3, false), null, 'too many rings claimed');

  const square = draw('omino', ['##', '##']), centre = { orientation: 0, shift: 0, level: 0 };
  const around = (...at: [number, number][]) => checkRings(square, [centre, ...at.map(([x, y]) => ({ orientation: 0, shift: pack(x, y), level: 1 }))], 0, false);
  assert.equal(around([2, 0], [0, 2]), null);
  assert.notEqual(around([1, 0]), null, 'a copy on top of the shape');
  assert.notEqual(around([4, 0]), null, 'a copy that does not touch the shape');
  assert.notEqual(around([-2, -2], [0, -2], [2, -2], [-2, 0], [2, 0], [-2, 2], [0, 2], [2, 2]), null, 'a ring that is in fact complete');

  const l = draw('omino', ['#.', '#.', '##']), { tiling } = findTiling(l, 2);
  assert.ok(tiling);
  assert.equal(checkTiling(l, tiling), null);
  assert.notEqual(checkTiling(l, { ...tiling, tiles: [tiling.tiles[0], tiling.tiles[0]] }), null, 'the same tile twice');
  assert.notEqual(checkTiling(l, { ...tiling, tiles: tiling.tiles.slice(1) }), null, 'missing tile');
});
