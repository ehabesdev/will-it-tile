import { Cadical, type CadicalModule, type SolveStatus } from 'cadical-wasm';
import { mod, unpackX } from './grid.ts';
import { Neighbourhood, openAround, placeKey, type Placement } from './neighbourhood.ts';
import { findHoles, hasHoles, images, type Shape } from './shape.ts';

/** A tile in a patch of rings: level 0 is the middle tile, level k belongs to ring k. */
export interface CoronaTile extends Placement { readonly level: number }

export interface LevelStats {
  level: number; candidates: number; variables: number; clauses: number; solves: number; probes: number;
  buildMs: number; solveMs: number; probeMs: number;
  strict: SolveStatus | null; loose: SolveStatus | null; tiling: SolveStatus | null;
}

/**
 * Three different questions, three different rules about holes:
 *   strict  Hc: no holes in any ring.
 *   loose   Hh: holes are allowed in the outermost ring only.
 *   tiling  Could it be part of a tiling? Only holes that can never be filled are forbidden.
 */
type Mode = 'strict' | 'loose' | 'tiling';

export interface HeeschResult {
  /** If true, hc and hh are exact: the next ring was shown to be impossible. If not, they are lower bounds. */
  exact: boolean;
  /**
   * Proven not to tile the plane. `exact` alone does NOT show this: the definition of the Heesch number
   * forbids holes in the inner rings, while the rings of a shape that tiles may contain holes that are
   * filled later. (There is such a 9-omino; see test/engine.test.ts.)
   */
  nonTiler: boolean;
  /** The Heesch number when the outer ring must not have holes. */
  hc: number;
  /** The Heesch number when the outer ring may have holes. */
  hh: number;
  hcPatch: CoronaTile[];
  hhPatch: CoronaTile[];
  stats: LevelStats[];
}

/**
 * We ask hundreds of small questions in a row about the same formula. Skipping the general preparation
 * steps before each one, and first assuming every tile to be absent, halved the measured time.
 */
const SOLVER_OPTIONS = { lucky: 0, walk: 0, inprocessing: 0, phase: 0 } as const;

/** A thin wrapper around the solver that keeps track of variable numbers and helper encodings. */
class Cnf {
  readonly solver: Cadical;
  clauses = 0;
  variables = 0;

  constructor(mod: CadicalModule) { this.solver = new Cadical(mod, SOLVER_OPTIONS); }
  fresh(count = 1): number { const v = this.variables + 1; this.variables += count; return v; }
  add(lits: number[]): void { this.solver.addClause(lits); this.clauses++; }
  contradiction(): void { const v = this.fresh(); this.add([v]); this.add([-v]); }

  atMostOne(l: number[]): void {
    if (l.length <= 5) {
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) this.add([-l[i], -l[j]]);
      return;
    }
    // Product encoding: arrange the variables in a grid, then at most one per row and per column.
    const w = Math.ceil(Math.sqrt(l.length)), h = Math.ceil(l.length / w);
    const row = Array.from({ length: h }, () => this.fresh()), col = Array.from({ length: w }, () => this.fresh());
    l.forEach((v, i) => { this.add([-v, row[Math.floor(i / w)]]); this.add([-v, col[i % w]]); });
    this.atMostOne(row);
    this.atMostOne(col);
  }

  /** Output k (k < most) becomes true if at least k + 1 of the variables in `l` are true. */
  countUpTo(l: number[], most: number): number[] {
    let below: number[] = [];
    for (const v of l) {
      const here = Array.from({ length: Math.min(most, below.length + 1) }, () => this.fresh());
      this.add([-v, here[0]]);
      below.forEach((b, k) => { this.add([-b, here[k]]); if (k + 1 < here.length) this.add([-b, -v, here[k + 1]]); });
      below = here;
    }
    return below;
  }
}

class LevelProblem extends Cnf {
  readonly shape: Shape;
  readonly n: number;
  /** Number of rings that are completely closed; n - 1 if the outer ring may stay incomplete. */
  readonly full: number;
  readonly hood: Neighbourhood;
  readonly orient: number[] = [0];
  readonly shift: number[] = [0];
  /** The smallest ring a tile can be in. Candidate 0 is the centre itself. */
  readonly first: number[] = [0];
  private readonly ids = new Map<number, number>([[placeKey(0, 0), 0]]);
  /** Where each tile's variables start; s(t, k) = "tile t is there by ring k". */
  private readonly sBase: number[] = [0];
  /** Cell -> the tiles that can cover it. */
  private readonly coverers = new Map<number, number[]>();
  private readonly occBase = new Map<number, number>();
  private readonly occFirst = new Map<number, number>();
  private readonly centre: Set<number>;
  /** If true, the outer ring must not have holes whose area is no multiple of the tile's (they can never be filled). */
  private readonly deadVar: number;
  /** If true, the outer ring must not have any other holes either. */
  private readonly outerVar: number;
  /** If true, the inner rings must not have holes. */
  private readonly innerVar: number;
  private readonly knownHoles = new Set<string>();
  /** When the outer ring may stay incomplete: cell -> the variable "left open". */
  private readonly open = new Map<number, number>();

  constructor(n: number, hood: Neighbourhood, mod: CadicalModule, partial = false) {
    super(mod);
    this.shape = hood.shape;
    this.n = n;
    this.full = partial ? n - 1 : n;
    this.hood = hood;
    this.centre = new Set(this.shape.orientations[0].cells);
    this.deadVar = this.fresh();
    this.outerVar = this.fresh();
    this.innerVar = this.fresh();
    this.collect();
    this.encode();
  }

  get candidates(): number { return this.first.length - 1; }
  cellsOf(t: number): number[] { return this.shape.orientations[this.orient[t]].cells.map((c) => c + this.shift[t]); }

  private collect(): void {
    const { n, full, hood } = this;
    for (let level = 1; level <= n; level++) {
      // The neighbour condition gets weaker towards the outside, so every level looks at all earlier tiles again.
      for (let x = 0, end = this.first.length; x < end; x++) {
        const row = hood.at[this.orient[x]];
        for (let i = 0; i < row.length; i++) {
          if (hood.depth[i] < full - level + 1) continue;
          if (hood.depth[hood.reverse[i]] < full - level) continue;
          const o = row[i].orientation, shift = this.shift[x] + row[i].shift, key = placeKey(o, shift);
          if (this.ids.has(key)) continue;
          if (this.shape.orientations[o].cells.some((c) => this.centre.has(c + shift))) continue;
          this.ids.set(key, this.first.length);
          this.orient.push(o); this.shift.push(shift); this.first.push(level);
        }
      }
    }
  }

  /** A tile touching the centre is in ring 1 or not there at all, so one variable is enough. */
  private s(t: number, k: number): number { return this.first[t] === 1 ? this.sBase[t] : this.sBase[t] + k - this.first[t]; }
  /** "Cell c is filled by ring k"; 0 if no tile can cover it. */
  private occ(c: number, k: number): number {
    const f = this.occFirst.get(c);
    return f === undefined || k < f ? 0 : this.occBase.get(c)! + k - f;
  }

  private openVar(cell: number): number {
    let v = this.open.get(cell);
    if (!v) { v = this.fresh(); this.open.set(cell, v); this.solver.phase(-v); }
    return v;
  }

  private encode(): void {
    const { n, first } = this;
    for (let t = 1; t < first.length; t++) {
      this.sBase.push(this.fresh(first[t] === 1 ? 1 : n - first[t] + 1));
      for (const c of this.cellsOf(t)) {
        const l = this.coverers.get(c);
        if (l) l.push(t); else this.coverers.set(c, [t]);
      }
    }
    for (const [c, ts] of this.coverers) {
      const f = ts.reduce((m, t) => Math.min(m, first[t]), n);
      this.occFirst.set(c, f); this.occBase.set(c, this.fresh(n - f + 1));
    }

    // Ring 1 fills everything around the centre.
    for (const h of this.shape.orientations[0].halo) {
      const v = this.occ(h, 1), closed = v ? [v] : [];
      if (this.full === 0) closed.push(this.openVar(h));
      if (closed.length) this.add(closed); else this.contradiction();
    }

    for (let t = 1; t < first.length; t++) {
      const cells = this.cellsOf(t);
      const halo = this.shape.orientations[this.orient[t]].halo.map((h) => h + this.shift[t]);
      for (let k = first[t]; k <= n; k++) {
        const v = this.s(t, k);
        for (const c of cells) this.add([-v, this.occ(c, k)]);
        if (first[t] > 1) {
          if (k < n) this.add([-v, this.s(t, k + 1)]);
          // A tile in ring k must touch a tile from ring k-1 or further in.
          const touching = [-v];
          for (const h of halo) { const o = this.occ(h, k - 1); if (o) touching.push(o); }
          this.add(touching);
        }
        // Everything around a tile that is not in the outer ring must be filled by the next ring.
        if (k < n && (first[t] > 1 || k === 1)) for (const h of halo) {
          if (this.centre.has(h)) continue;
          const o = this.occ(h, k + 1), closed = o ? [-v, o] : [-v];
          if (k === this.full) closed.push(this.openVar(h));
          this.add(closed);
        }
      }
    }
    for (const [c, ts] of this.coverers) {
      for (let k = this.occFirst.get(c)!; k <= n; k++) {
        this.add([-this.occ(c, k), ...ts.filter((t) => first[t] <= k).map((t) => this.s(t, k))]);
      }
      this.atMostOne(ts.map((t) => this.s(t, n)));
    }
    this.forbidPairs();
    // Holes of a single cell are the most common; they are forbidden from the start.
    const { grid } = this.shape;
    const cell = this.coverers.keys().next().value as number | undefined;
    if (cell !== undefined) this.forbidHole([cell], n);
    if (cell !== undefined && grid.name === 'iamond') this.forbidHole([cell + grid.edge(cell)[0]], n);
  }

  /** Forbids pairs of neighbours known not to allow enough rings (logically redundant, but it speeds up the search). */
  private forbidPairs(): void {
    const { n, full, hood, first } = this;
    let budget = 400_000;
    for (let x = 0; x < first.length && budget > 0; x++) {
      const row = hood.at[this.orient[x]];
      for (let i = 0; i < row.length; i++) {
        const k = Math.min(full - 1, full - hood.depth[i] - 1);
        if (k < first[x]) continue;
        const y = this.ids.get(placeKey(row[i].orientation, this.shift[x] + row[i].shift));
        if (y === undefined) continue;
        if (x === 0) this.add([-this.s(y, n)]);
        else if (y === 0) this.add([-this.s(x, k)]);
        else this.add([-this.s(x, k), -this.s(y, n)]);
        budget--;
      }
    }
  }

  /**
   * Which neighbours of the centre really occur in a patch surrounded n times? The answer goes into
   * hood.depth. The rules about holes are off on purpose: the same bound will be used for tiles inside a
   * larger patch, and their own rings may contain holes.
   */
  probe(stats: LevelStats): void {
    const { hood, n, solver } = this;
    const open = new Map<number, number>();
    for (let t = 1; t < this.first.length && this.first[t] === 1; t++) {
      open.set(t, hood.index[0].get(placeKey(this.orient[t], this.shift[t]))!);
      solver.phase(this.s(t, 1));
    }
    const viable = new Set<number>();
    while (open.size) {
      const [t, i] = open.entries().next().value!;
      stats.probes++;
      const status = solver.solve({ assumptions: [-this.deadVar, -this.outerVar, -this.innerVar, this.s(t, 1)] });
      if (status === 'unknown') { for (const j of open.values()) viable.add(j); break; }
      if (status === 'unsatisfiable') { open.delete(t); this.add([-this.s(t, 1)]); continue; }
      const present = [...open.keys()].filter((u) => solver.value(this.s(u, 1)));
      for (const u of present) { viable.add(open.get(u)!); open.delete(u); solver.unphase(this.s(u, 1)); }
      viable.add(i);
      open.delete(t);
    }
    for (let i = 0; i < hood.depth.length; i++) if (!viable.has(i)) hood.depth[i] = Math.min(hood.depth[i], n - 1);
  }

  /** Forbids a hole of this form in ring k, in every position and orientation. */
  private forbidHole(hole: readonly number[], k: number): void {
    const { grid, size } = this.shape;
    const guard = k < this.n ? this.innerVar : hole.length % size ? this.deadVar : this.outerVar;
    for (const im of images(grid, hole)) {
      const id = `${k}:${im.join()}`;
      if (this.knownHoles.has(id)) continue;
      this.knownHoles.add(id);
      const inside = new Set(im), rim = new Set<number>();
      for (const c of im) for (const d of grid.edge(c)) if (!inside.has(c + d)) rim.add(c + d);
      const anchor = [...rim][0];
      const anchors = [...this.coverers.keys(), ...this.centre];
      for (const a of anchors) {
        const d = a - anchor;
        if (grid.step !== 1 && mod(unpackX(d), grid.step) !== 0) continue;
        if (im.some((c) => this.centre.has(c + d))) continue;
        const lits: number[] = [-guard];
        let possible = true;
        for (const r of rim) {
          if (this.centre.has(r + d)) continue;
          const o = this.occ(r + d, k);
          if (!o) { possible = false; break; }
          lits.push(-o);
        }
        if (!possible) continue;
        for (const c of im) { const o = this.occ(c + d, k); if (o) lits.push(o); }
        this.add(lits);
      }
    }
  }

  private read(): CoronaTile[] {
    const out: CoronaTile[] = [{ orientation: 0, shift: 0, level: 0 }];
    for (let t = 1; t < this.first.length; t++) {
      if (!this.solver.value(this.s(t, this.n))) continue;
      let k = this.first[t];
      while (!this.solver.value(this.s(t, k))) k++;
      out.push({ orientation: this.orient[t], shift: this.shift[t], level: k });
    }
    return out;
  }

  /**
   * Solves; if the patch found has a forbidden hole, forbids holes of that form and repeats. If there is no
   * solution, `alsoRulesOut` has the other questions this settles: the conflict used no rule that they lack.
   */
  solve(mode: Mode, stats: Pick<LevelStats, 'solves'>, extra: readonly number[] = []): { status: SolveStatus; patch: CoronaTile[]; alsoRulesOut: Mode[] } {
    const { n, solver, deadVar, outerVar, innerVar } = this;
    const rules: Record<Mode, number[]> = {
      strict: [deadVar, outerVar, innerVar],
      loose: [-deadVar, -outerVar, innerVar],
      tiling: [deadVar, -outerVar, -innerVar],
    };
    for (;;) {
      stats.solves++;
      const status = solver.solve({ assumptions: [...rules[mode], ...extra] });
      if (status !== 'satisfiable') {
        const used = status === 'unsatisfiable' ? rules[mode].filter((l) => l > 0 && solver.failed(l)) : null;
        const alsoRulesOut = used ? (Object.keys(rules) as Mode[]).filter((m) => used.every((l) => rules[m].includes(l))) : [];
        return { status, patch: [], alsoRulesOut };
      }
      const patch = this.read();
      const bad: [number[], number][] = [];
      if (mode !== 'tiling') for (let k = 1; k < n; k++) for (const h of findHoles(this.shape.grid, coveredCells(this.shape, patch, k))) bad.push([h, k]);
      if (mode !== 'loose') for (const h of findHoles(this.shape.grid, coveredCells(this.shape, patch, n))) {
        if (mode === 'strict' || h.length % this.shape.size) bad.push([h, n]);
      }
      if (bad.length === 0) return { status, patch, alsoRulesOut: [] };
      for (const [h, k] of bad) this.forbidHole(h, k);
    }
  }

  /**
   * Of the patches with an incomplete outer ring, the one that leaves as few cells open as possible. First
   * the space around the `seed` patch is filled, then the inner rings may change as well. This is about a
   * picture, not a proof, so when time runs out the best patch so far is returned.
   */
  leastOpen(seed: readonly CoronaTile[], ms: number): CoronaTile[] {
    const { shape, solver, full, open } = this, stats = { solves: 0 };
    const inside = seed.filter((t) => t.level).map((t) => this.s(this.ids.get(placeKey(t.orientation, t.shift))!, t.level));
    const openCells = (patch: readonly CoronaTile[]): number[] => openAround(shape, patch.filter((t) => t.level <= full), patch);
    const gaps = openCells(seed), start = Date.now(), stages = [
      { held: inside, cells: gaps.map((c) => open.get(c)!), until: start + 0.4 * ms },
      { held: [], cells: [...open.values()], until: start + ms },
    ];
    let best = seed, left = gaps.length;
    // Assuming every tile to be present fills most of the surroundings in the very first solution.
    for (let t = 1; t < this.first.length; t++) solver.phase(this.s(t, this.n));
    for (const { held, cells, until } of stages) {
      const count = this.countUpTo(cells, left);
      // The first solution has no time limit, so that the surroundings are never left bare.
      solver.setTerminate(() => best !== seed && Date.now() > until);
      while (left > 1) {
        const { status, patch } = this.solve('loose', stats, [...held, -count[left - 1]]);
        if (status !== 'satisfiable') break;
        best = patch;
        left = openCells(best).length;
      }
    }
    return [...best];
  }
}

/** The cells covered by the first `upTo` rings. */
export function coveredCells(shape: Shape, patch: readonly CoronaTile[], upTo: number): Set<number> {
  const out = new Set<number>();
  for (const t of patch) if (t.level <= upTo) for (const c of shape.orientations[t.orientation].cells) out.add(c + t.shift);
  return out;
}

/**
 * Checks a patch of rings independently of the SAT solver, by geometry alone.
 * Returns null if all is well, otherwise a description of the problem.
 */
export function checkPatch(shape: Shape, patch: readonly CoronaTile[], levels: number, allowOuterHoles: boolean): string | null {
  const owner = new Map<number, number>();
  for (let i = 0; i < patch.length; i++) for (const c of shape.orientations[patch[i].orientation].cells) {
    if (owner.has(c + patch[i].shift)) return 'tiles overlap';
    owner.set(c + patch[i].shift, i);
  }
  const level = new Array<number>(patch.length).fill(-1);
  const centre = patch.findIndex((t) => t.level === 0);
  level[centre] = 0;
  const queue = [centre];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    for (const h of shape.orientations[patch[i].orientation].halo) {
      const j = owner.get(h + patch[i].shift);
      if (j === undefined) { if (level[i] < levels) return `open edge in ring ${level[i]}`; continue; }
      if (level[j] < 0) { level[j] = level[i] + 1; queue.push(j); }
    }
  }
  for (let i = 0; i < patch.length; i++) if (level[i] !== patch[i].level) return 'wrong ring number';
  if (Math.max(...level) !== levels) return 'wrong number of rings';
  for (let k = 0; k <= (allowOuterHoles ? levels - 1 : levels); k++) {
    if (findHoles(shape.grid, coveredCells(shape, patch, k)).length) return `hole in ring ${k}`;
  }
  return null;
}

/**
 * Looks for the Heesch numbers and for proof that the shape does not tile the plane. Each `step` tries
 * one more ring; other work, such as the search for a tiling, can be done in between. If the shape tiles
 * the plane, `result.nonTiler` never becomes true.
 */
export class HeeschSearch {
  readonly shape: Shape;
  readonly hood: Neighbourhood;
  readonly result: HeeschResult;
  /** The largest ring tried so far. */
  level = 0;
  /** The latest moment to stop, in terms of Date.now(). */
  deadline = Infinity;
  private readonly mod: CadicalModule;
  /** The solver of the last ring; the bounds on neighbours are taken from it only if another ring is needed. */
  private last: LevelProblem | null = null;

  constructor(shape: Shape, mod: CadicalModule) {
    const alone: CoronaTile[] = [{ orientation: 0, shift: 0, level: 0 }];
    this.shape = shape;
    this.mod = mod;
    this.result = { exact: false, nonTiler: false, hc: 0, hh: 0, hcPatch: alone, hhPatch: alone, stats: [] };
    this.hood = new Neighbourhood(shape);
    // A shape with a hole can't tile: the copy that fills the hole, together with that copy's own hole,
    // would have to fit inside it, but a copy with its hole is larger than the hole.
    if (hasHoles(shape.grid, shape.orientations[0].cells)) this.result.exact = this.result.nonTiler = true;
  }

  /** Tries one more ring. Returns false if time ran out before there was an answer. */
  step(): boolean {
    const { result, hood, mod } = this;
    if (result.nonTiler) return true;
    if (this.last) {
      const stats = result.stats[result.stats.length - 1], t = performance.now();
      this.last.probe(stats);
      stats.probeMs = performance.now() - t;
      this.dispose();
    }
    const n = ++this.level, t0 = performance.now();
    const problem = this.last = new LevelProblem(n, hood, mod);
    if (this.deadline < Infinity) problem.solver.setTerminate(() => Date.now() > this.deadline);
    const t1 = performance.now();
    const stats: LevelStats = {
      level: n, candidates: problem.candidates, variables: problem.variables, clauses: problem.clauses,
      solves: 0, probes: 0, buildMs: t1 - t0, solveMs: 0, probeMs: 0, strict: null, loose: null, tiling: null,
    };
    result.stats.push(stats);
    const ask = (mode: Mode): boolean => {
      const { status, patch, alsoRulesOut } = problem.solve(mode, stats);
      stats[mode] = status;
      for (const m of alsoRulesOut) stats[m] = 'unsatisfiable';
      if (status === 'satisfiable' && mode === 'strict') { result.hc = result.hh = n; result.hcPatch = result.hhPatch = patch; }
      if (status === 'satisfiable' && mode === 'loose') { result.hh = n; result.hhPatch = patch; }
      return status !== 'unknown';
    };
    const run = (): boolean => {
      if (!result.exact) {
        if (!ask('strict')) return false;
        if (stats.strict === 'unsatisfiable') {
          if (!stats.loose && !ask('loose')) return false;
          result.exact = true;
        }
      }
      if (result.exact) {
        if (!stats.tiling && !ask('tiling')) return false;
        result.nonTiler = stats.tiling === 'unsatisfiable';
      }
      return true;
    };
    const answered = run();
    stats.solveMs = performance.now() - t1;
    return answered;
  }

  dispose(): void {
    this.last?.solver.dispose();
    this.last = null;
  }
}

/** Computes the Heesch numbers in one go, up to `maxLevel` rings. */
export function heesch(shape: Shape, mod: CadicalModule, options: { maxLevel?: number; deadline?: number } = {}): HeeschResult {
  const { maxLevel = 5, deadline = Infinity } = options;
  const search = new HeeschSearch(shape, mod);
  search.deadline = deadline;
  try {
    while (!search.result.nonTiler && search.level < maxLevel && search.step());
    return search.result;
  } finally {
    search.dispose();
  }
}

/** Checks the incomplete ring independently of the search that found it; null if all is well. */
function checkAround(shape: Shape, patch: readonly Placement[], extra: readonly Placement[]): string | null {
  const filled = new Set<number>(), around = new Set(openAround(shape, patch));
  for (const t of patch) for (const c of shape.orientations[t.orientation].cells) filled.add(c + t.shift);
  for (const t of extra) {
    const cells = shape.orientations[t.orientation].cells.map((c) => c + t.shift);
    if (cells.some((c) => filled.has(c))) return 'tiles overlap in the incomplete ring';
    if (!cells.some((c) => around.has(c))) return 'a tile in the incomplete ring does not touch the patch';
    for (const c of cells) filled.add(c);
  }
  return openAround(shape, patch, extra).length ? null : 'the ring said to be impossible is complete';
}

/** The full rings, and around them as much of the impossible next ring as fits. */
export function unfinished(hood: Neighbourhood, hcPatch: readonly CoronaTile[], mod: CadicalModule, ms: number): CoronaTile[] {
  const problem = new LevelProblem(1 + Math.max(...hcPatch.map((t) => t.level)), hood, mod, true);
  try { return problem.leastOpen(hcPatch, ms); } finally { problem.solver.dispose(); }
}

/** Checks the picture of a final result: `hc` full rings, then one that is incomplete or (`loose`) has holes. */
export function checkRings(shape: Shape, tiles: readonly CoronaTile[], hc: number, loose: boolean): string | null {
  const inner = tiles.filter((t) => t.level <= hc), outer = tiles.filter((t) => t.level > hc);
  return (hc ? checkPatch(shape, inner, hc, false) : null) ?? (loose ? checkPatch(shape, tiles, hc + 1, true) : checkAround(shape, inner, outer));
}
