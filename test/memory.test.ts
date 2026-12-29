import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createModule } from 'cadical-wasm';
import { analyze } from '../src/engine/analyze.ts';
import { GRIDS } from '../src/engine/grid.ts';
import { checkRings } from '../src/engine/heesch.ts';
import { carry, enumerateFree, hasHoles, makeShape, transform } from '../src/engine/shape.ts';
import { checkTiling } from '../src/engine/tiling.ts';
import type { Outcome } from '../src/messages.ts';
import { Memory } from '../src/ui/memory.ts';

const mod = await createModule();

test('cells are carried correctly from one orientation to another', () => {
  for (const [name, n] of [['omino', 6], ['hex', 4], ['iamond', 7]] as const) for (const cells of enumerateFree(GRIDS[name], n)) {
    const shape = makeShape(GRIDS[name], cells);
    shape.orientations.forEach((o, i) => {
      assert.deepEqual(shape.orientations[0].cells.map((c) => carry(shape, i, c)).sort((a, b) => a - b), o.cells);
    });
  }
});

test('a remembered result holds for every rotation and reflection of the shape', () => {
  const seen = { tiles: 0, stuck: 0, rings: 0 };
  for (const [name, n, step] of [['omino', 7, 3], ['omino', 9, 40], ['hex', 6, 2], ['hex', 7, 12], ['iamond', 9, 4], ['iamond', 10, 11]] as const) {
    const grid = GRIDS[name];
    enumerateFree(grid, n).forEach((cells, i) => {
      if (i % step || hasHoles(grid, cells)) return;
      const shape = makeShape(grid, cells), v = analyze(shape, mod, { maxLevel: 3, maxCopies: 6, polishMs: 20 });
      if (v.kind === 'undecided') return;
      const outcome: Outcome = v.kind === 'tiles' ? v : { kind: 'finite', rings: { count: v.heesch.hc, tiles: v.tiles }, loose: v.heesch.hh > v.heesch.hc };
      const memory = new Memory();
      memory.put(shape, outcome);
      for (const m of grid.matrices) {
        const other = makeShape(grid, cells.map((c) => transform(m, c))), found = memory.get(other);
        assert.ok(found);
        if (found.kind === 'tiles') { assert.equal(checkTiling(other, found.tiling), null); seen.tiles++; continue; }
        assert.equal(checkRings(other, found.rings.tiles, found.rings.count, found.loose), null);
        seen[found.rings.count ? 'rings' : 'stuck']++;
      }
    });
  }
  assert.ok(seen.tiles > 100 && seen.rings > 50 && seen.stuck > 50, JSON.stringify(seen));
});

test('an unknown shape is not in the memory', () => {
  assert.equal(new Memory().get(makeShape(GRIDS.hex, [0, 1])), null);
});
