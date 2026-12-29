/** The shapes with the highest Heesch numbers in data/kaplan-hard: node scripts/hard.ts [count per file] [time limit, s] */
import { createModule } from 'cadical-wasm';
import { checkPatch, heesch } from '../src/engine/heesch.ts';
import { makeShape } from '../src/engine/shape.ts';
import { kaplanFiles, readKaplan } from './kaplan.ts';

const [count = '3', limit = '60'] = process.argv.slice(2), DIR = 'data/kaplan-hard';
const mod = await createModule();
let good = 0, late = 0, bad = 0;
for (const f of kaplanFiles(DIR)) {
  const refs = readKaplan(`${DIR}/${f}`).sort((a, b) => b.hc - a.hc || b.hh - a.hh).slice(0, +count);
  for (const r of refs) {
    const shape = makeShape(r.grid, r.cells), t = performance.now();
    const h = heesch(shape, mod, { maxLevel: 7, deadline: Date.now() + +limit * 1000 });
    const err = (h.hc ? checkPatch(shape, h.hcPatch, h.hc, false) : null) ?? (h.hh ? checkPatch(shape, h.hhPatch, h.hh, true) : null);
    const same = h.hc === r.hc && h.hh === r.hh;
    const verdict = err ? `ERROR ${err}` : h.exact ? (same ? 'match' : 'MISMATCH') : h.hc <= r.hc && h.hh <= r.hh ? 'out of time' : 'MISMATCH';
    if (verdict === 'match') good++; else if (verdict === 'out of time') late++; else bad++;
    const slow = h.stats.map((s) => `n${s.level}:${Math.round(s.buildMs + s.solveMs)}+${Math.round(s.probeMs)}`).join(' ');
    console.log(`${f.padEnd(18)} expected ${r.hc}/${r.hh} found ${h.hc}/${h.hh} ${verdict.padEnd(11)} non-tiler=${h.nonTiler} ${((performance.now() - t) / 1000).toFixed(1)} s  [${slow}]`);
  }
}
console.log(`matches ${good}, out of time ${late}, mismatches ${bad}`);
