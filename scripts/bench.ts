/** Times single shapes ring by ring: node scripts/bench.ts <kaplan file> [count] [min Hc] [max rings] [time limit, s] */
import { createModule } from 'cadical-wasm';
import { heesch } from '../src/engine/heesch.ts';
import { makeShape } from '../src/engine/shape.ts';
import { readKaplan } from './kaplan.ts';

const [file, count = '5', minHc = '0', maxLevel = '6', limit = '60'] = process.argv.slice(2);
const mod = await createModule();
for (const r of readKaplan(file).filter((r) => r.hc >= +minHc).slice(0, +count)) {
  const t = performance.now();
  const h = heesch(makeShape(r.grid, r.cells), mod, { maxLevel: +maxLevel, deadline: Date.now() + +limit * 1000 });
  console.log(`${r.file} expected ${r.hc}/${r.hh} found ${h.hc}/${h.hh} ${h.exact ? 'exact' : 'lower bound'}, non-tiler: ${h.nonTiler}  ${Math.round(performance.now() - t)} ms`);
  for (const s of h.stats) console.log(`   n=${s.level} candidates=${s.candidates} variables=${s.variables} clauses=${s.clauses} solves=${s.solves} build=${Math.round(s.buildMs)}ms search=${Math.round(s.solveMs)}ms probes=${s.probes}/${Math.round(s.probeMs)}ms ${s.strict}/${s.loose}/${s.tiling}`);
}
