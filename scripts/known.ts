/**
 * Writes the results of the ready-made shapes to src/ui/known.json: node scripts/known.ts
 *
 * They are computed in advance so that they appear without a wait. The picture of the last, incomplete
 * ring gets fuller the more time it is given, so this is separate from the build and takes its time. Run
 * it again when the shapes or the engine change; test/ui.test.ts checks the file.
 */
import { writeFile } from 'node:fs/promises';
import { createModule } from 'cadical-wasm';
import { answer } from '../src/answer.ts';
import { GRIDS } from '../src/engine/grid.ts';
import { openAround } from '../src/engine/neighbourhood.ts';
import { makeShape } from '../src/engine/shape.ts';
import { EXAMPLES } from '../src/ui/examples.ts';

const mod = await createModule(), lines: string[] = [];
for (const { id, grid, cells } of EXAMPLES) {
  const start = Date.now(), shape = makeShape(GRIDS[grid], cells), found = answer(shape, mod, { polishMs: 120_000 });
  if (found.kind === 'undecided') throw new Error(`${id}: undecided`);
  lines.push(`${JSON.stringify(id)}: ${JSON.stringify(found)}`);
  const open = found.kind === 'finite' && !found.loose ? `, open cells ${openAround(shape, found.rings.tiles.filter((t) => t.level <= found.rings.count), found.rings.tiles).length}` : '';
  console.log(`${id}: ${found.kind}${open} (${Math.round((Date.now() - start) / 1000)} s)`);
}
await writeFile(new URL('../src/ui/known.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
