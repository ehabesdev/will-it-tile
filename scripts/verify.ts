/**
 * The big test. Generates every free shape without holes in the given sizes, has the engine classify them
 * without any prior knowledge, and compares the results with Kaplan's:
 *   - a shape said to tile must not be on a list, and its tiling must pass an independent check,
 *   - a shape said not to tile must have the same Hc and Hh, and its rings must pass the check.
 *
 *   node scripts/fetch-kaplan.ts       downloads the data for the comparison
 *   node scripts/verify.ts             sizes with complete published lists (13,217 shapes)
 *   node scripts/verify.ts --wide      the next sizes, where there are only lists of the shapes with
 *                                      Hh >= 2 and the totals in the paper
 *   node scripts/verify.ts --wide 2    the number at the end is how many jobs run at once; without it, all
 *                                      but two of the processor's threads are used
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { createModule } from 'cadical-wasm';
import { analyze } from '../src/engine/analyze.ts';
import { GRIDS, type GridName } from '../src/engine/grid.ts';
import { checkPatch, checkRings } from '../src/engine/heesch.ts';
import { canonicalKey, enumerateFree, hasHoles, makeShape } from '../src/engine/shape.ts';
import { checkTiling } from '../src/engine/tiling.ts';
import { readKaplan } from './kaplan.ts';

interface Group {
  grid: GridName; size: number;
  /** File with the list; `atLeast`: the smallest Hh that puts a shape on it. */
  file: string | null; atLeast: number;
  /** Rows of the tables in the paper: the number of shapes with Hc and Hh = 0, 1, 2, ... */
  hc?: number[]; hh?: number[];
}
const full = (grid: GridName, from: number, to: number, listed: number[]): Group[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i).map((size) => ({
    grid, size, atLeast: 0, file: listed.includes(size) ? `data/kaplan/${String(size).padStart(2, '0')}${grid}_0up.txt` : null,
  }));
const GROUPS: Group[] = process.argv.includes('--wide') ? [
  { grid: 'omino', size: 11, atLeast: 2, file: 'data/kaplan-hard/11omino_2up.txt', hc: [5807, 3628, 39], hh: [2820, 6544, 109, 1] },
  { grid: 'hex', size: 9, atLeast: 2, file: 'data/kaplan-hard/09hex_2up.txt', hc: [825, 1822, 67, 3], hh: [434, 2091, 185, 7] },
  { grid: 'iamond', size: 13, atLeast: 2, file: 'data/kaplan-hard/13iamond_2up.txt', hc: [4360, 1884, 24, 2], hh: [2639, 3598, 51, 2] },
] : [...full('omino', 1, 10, [7, 8, 9, 10]), ...full('hex', 1, 8, [6, 7, 8]), ...full('iamond', 1, 12, [7, 9, 10, 11, 12])];

interface Job { id: number; grid: GridName; cells: number[] }
interface Answer { id: number; kind: string; hc: number; hh: number; copies: number; error: string | null; ms: number }

if (!isMainThread) {
  const mod = await createModule();
  parentPort!.on('message', (job: Job) => {
    const t = performance.now(), shape = makeShape(GRIDS[job.grid], job.cells), v = analyze(shape, mod, { polishMs: 30 });
    const a: Answer = { id: job.id, kind: v.kind, hc: -1, hh: -1, copies: 0, error: null, ms: performance.now() - t };
    if (v.kind === 'tiles') { a.copies = v.tiling.tiles.length; a.error = checkTiling(shape, v.tiling); }
    else {
      const h = v.heesch;
      a.hc = h.hc; a.hh = h.hh;
      a.error = (h.hc ? checkPatch(shape, h.hcPatch, h.hc, false) : null) ?? (h.hh ? checkPatch(shape, h.hhPatch, h.hh, true) : null);
      if (v.kind === 'finite') a.error ??= checkRings(shape, v.tiles, h.hc, h.hh > h.hc);
    }
    parentPort!.postMessage(a);
  });
} else {
  const expected = new Map<string, { hc: number; hh: number }>();
  const jobs: (Job & { key: string; group: number })[] = [];
  GROUPS.forEach((g, group) => {
    const grid = GRIDS[g.grid];
    if (g.file) for (const r of readKaplan(g.file)) expected.set(`${g.grid}:${canonicalKey(grid, r.cells)}`, r);
    for (const cells of enumerateFree(grid, g.size)) if (!hasHoles(grid, cells)) {
      jobs.push({ id: jobs.length, grid: g.grid, cells, group, key: `${g.grid}:${canonicalKey(grid, cells)}` });
    }
  });
  console.log(`${jobs.length} shapes; Kaplan's lists have the Heesch numbers of ${expected.size}`);

  const rows = GROUPS.map(() => ({ total: 0, tiles: 0, 'does not tile': 0, undecided: 0, wrong: 0 }));
  const tally = GROUPS.map(() => ({ hc: [] as number[], hh: [] as number[] }));
  const times: { ms: number; key: string; a: Answer }[] = [], copies = new Map<number, number>();
  let next = 0, done = 0, wrong = 0, matched = 0;
  const start = performance.now(), threads = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a))) || Math.max(1, availableParallelism() - 2);
  await Promise.all(Array.from({ length: threads }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) });
    const give = (): void => { if (next < jobs.length) { const { id, grid, cells } = jobs[next++]; w.postMessage({ id, grid, cells }); } else { void w.terminate(); resolve(); } };
    w.on('error', reject);
    w.on('message', (a: Answer) => {
      const job = jobs[a.id], g = GROUPS[job.group], ref = expected.get(job.key), row = rows[job.group];
      row.total++; row[a.kind === 'finite' ? 'does not tile' : a.kind as 'tiles' | 'undecided']++;
      let ok = !a.error && a.kind !== 'undecided';
      if (a.kind === 'tiles') { copies.set(a.copies, (copies.get(a.copies) ?? 0) + 1); ok &&= !ref; }
      if (a.kind === 'finite') {
        for (const k of ['hc', 'hh'] as const) tally[job.group][k][a[k]] = (tally[job.group][k][a[k]] ?? 0) + 1;
        ok &&= ref ? ref.hc === a.hc && ref.hh === a.hh : a.hh < g.atLeast;
      }
      if (ref && ok) matched++;
      if (!ok) { row.wrong++; wrong++; console.log('MISMATCH', job.key, 'expected', ref ? `${ref.hc}/${ref.hh}` : 'not listed', 'found', a.kind, a.hc, a.hh, a.error ?? ''); }
      times.push({ ms: a.ms, key: job.key, a });
      if (++done % 2000 === 0) console.log(`  ${done}/${jobs.length} (${Math.round((performance.now() - start) / 1000)} s)`);
      give();
    });
    give();
  })));
  console.table(Object.fromEntries(GROUPS.map((g, i) => [`${g.grid} ${g.size}`, rows[i]])));
  GROUPS.forEach((g, i) => { for (const k of ['hc', 'hh'] as const) if (g[k]) {
    const mine = Array.from({ length: Math.max(g[k].length, tally[i][k].length) }, (_, n) => tally[i][k][n] ?? 0), same = mine.join() === g[k].join();
    console.log(`${g.grid} ${g.size} ${k === 'hc' ? 'Hc' : 'Hh'} counts: ${mine.join(' ')}${same ? '  = paper' : `  ≠ paper: ${g[k].join(' ')} (sum ${g[k].reduce((a, b) => a + b)})`}`);
  } });
  times.sort((a, b) => a.ms - b.ms);
  const q = (p: number): number => Math.round(times[Math.min(times.length - 1, Math.floor(p * times.length))].ms);
  console.log(`time (ms): median ${q(0.5)}, 90% ${q(0.9)}, 99% ${q(0.99)}, longest ${q(1)}; total ${Math.round((performance.now() - start) / 1000)} s, ${threads} threads`);
  for (const t of times.slice(-6).reverse()) console.log(`  ${Math.round(t.ms)} ms  ${t.key}  ${t.a.kind} ${t.a.hc}/${t.a.hh} tiles=${t.a.copies}`);
  console.log('tiles per tiling:', Object.fromEntries([...copies].sort((a, b) => a[0] - b[0])));
  console.log(`identical to the lists: ${matched}/${expected.size}; mismatches: ${wrong}`);
  process.exit(wrong || matched !== expected.size ? 1 : 0);
}
