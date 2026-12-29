import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createModule } from 'cadical-wasm';
import { analyze } from '../src/engine/analyze.ts';
import { GRIDS, type GridName, mod, pack, unpackX, unpackY } from '../src/engine/grid.ts';
import { checkRings } from '../src/engine/heesch.ts';
import { canonicalKey, enumerateFree, hasHoles, isConnected, makeShape, normalize } from '../src/engine/shape.ts';
import { checkTiling, findTiling } from '../src/engine/tiling.ts';
import { decode, encode } from '../src/ui/code.ts';
import { boardCells, cellAt, type Drawing, mirrored, place, placeOf, randomDrawing, refitted, repainted, rotated } from '../src/ui/drawing.ts';
import { EXAMPLES } from '../src/ui/examples.ts';
import { bounds, cellPolygon, outline, type Point, shiftToPage, toPath } from '../src/ui/geometry.ts';
import { known } from '../src/ui/known.ts';
import { arrowPairs } from '../src/ui/pairs.ts';
import { labelSpot, layFloor, tagSpot, tilesIn } from '../src/ui/scene.ts';
import { TEXTS } from '../src/ui/texts.ts';

const area = (loop: readonly (readonly [number, number])[]): number =>
  loop.reduce((s, [x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]; return s + (x * v - u * y) / 2; }, 0);

test('the results written next to the ready-made shapes match the engine', async () => {
  const mod = await createModule();
  for (const e of EXAMPLES) {
    const v = analyze(makeShape(GRIDS[e.grid], e.cells), mod);
    const got = v.kind === 'tiles' ? `g${v.tiling.tiles.length}` : v.kind === 'finite' ? (v.heesch.hc === v.heesch.hh ? `${v.heesch.hc}` : `${v.heesch.hc}/${v.heesch.hh}`) : '?';
    assert.equal(got, e.result, e.id);
  }
});

test('the stored results of the ready-made shapes pass the checks', () => {
  assert.deepEqual(Object.keys(known), EXAMPLES.map((e) => e.id));
  for (const e of EXAMPLES) {
    const shape = makeShape(GRIDS[e.grid], e.cells), k = known[e.id];
    assert.equal(k.kind === 'tiles' ? `g${k.tiling.tiles.length}` : `${k.rings.count}${k.loose ? `/${k.rings.count + 1}` : ''}`, e.result, e.id);
    assert.equal(k.kind === 'tiles' ? checkTiling(shape, k.tiling) : checkRings(shape, k.rings.tiles, k.rings.count, k.loose), null, e.id);
  }
});

test('the ready-made shapes are all different', () => {
  assert.equal(new Set(EXAMPLES.map((e) => e.grid + canonicalKey(GRIDS[e.grid], e.cells))).size, EXAMPLES.length);
});

test('the code used in links gives back every shape exactly', () => {
  for (const [grid, n] of [['omino', 6], ['hex', 5], ['iamond', 8]] as const) for (const cells of enumerateFree(GRIDS[grid], n)) {
    const code = encode(grid, cells), back = decode(`#${code}`);
    assert.deepEqual(back, { grid, cells: normalize(GRIDS[grid], cells) }, code);
  }
  for (const e of EXAMPLES) assert.deepEqual(decode(encode(e.grid, e.cells)), { grid: e.grid, cells: e.cells });
});

test('broken codes are rejected without an error', () => {
  for (const bad of ['', '#', '#s=', '#x=1', '#s=<b>', '#s=1.2.z', '#s=0', '#s=...', `#s=${'v'.repeat(500)}`, `#s=${'1.'.repeat(100)}1`, '#lang=en', 'javascript:alert(1)']) {
    assert.equal(decode(bad), null, bad);
  }
});

test('the area inside the outline equals the area of the cells', () => {
  for (const [name, n] of [['omino', 7], ['hex', 6], ['iamond', 9]] as const) for (const cells of enumerateFree(GRIDS[name], n)) {
    const one = Math.abs(area(cellPolygon(name, cells[0])));
    const loops = outline(GRIDS[name], cells);
    // Outer boundaries and holes run in opposite directions; the signed sum is the net area.
    assert.ok(Math.abs(Math.abs(loops.reduce((s, l) => s + area(l), 0)) - n * one) < 1e-9);
  }
});

test('cells that touch only at a corner are drawn separately', () => {
  const loops = (name: GridName, cells: readonly number[]): number => outline(GRIDS[name], cells).length, square = (v: number[][]): number[] => v.map(([x, y]) => pack(x, y));
  assert.equal(loops('omino', square([[0, 0], [1, 1]])), 2);
  assert.equal(loops('omino', square([[1, 0], [0, 1]])), 2);
  assert.equal(loops('omino', square([[1, 0], [0, 1], [2, 1], [1, 2]])), 4);
  // A ring whose two ends meet at a corner is a single line; in a closed ring the hole is a line of its own.
  const open = square([[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2]]);
  assert.equal(loops('omino', open), 1);
  assert.equal(loops('omino', [...open, pack(2, 2)]), 2);
  // Every other one of the six triangles around a corner.
  const [at] = cellPolygon('iamond', cellAt('iamond', 6, 4)), around = boardCells('iamond', { columns: 12, rows: 8 })
    .filter((c) => cellPolygon('iamond', c).some(([x, y]) => Math.hypot(x - at[0], y - at[1]) < 1e-9));
  assert.equal(around.length, 6);
  assert.equal(loops('iamond', around.filter((c) => mod(unpackX(c), 3) === 1)), 3);
});

test('the SVG path is closed and made of numbers', () => {
  const p = toPath(outline(GRIDS.omino, [pack(0, 0), pack(1, 0)]), 0.1);
  assert.match(p, /^M[-\d. LQ]+Z$/);
  assert.equal(toPath(outline(GRIDS.omino, [pack(0, 0), pack(1, 0)])), 'M2 0L2 1L0 1L0 0Z');
  assert.equal(toPath(outline(GRIDS.omino, [pack(0, 0), pack(1, 0)]), 0, 0.1), 'M1.9 0.1L1.9 0.9L0.1 0.9L0.1 0.1Z');
});

test('moving inwards: the outer boundary shrinks, the hole grows', () => {
  const ring = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]].map(([x, y]) => pack(x, y));
  const corners = [...toPath(outline(GRIDS.omino, ring), 0, 0.1).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => `${m[1]},${m[2]}`).sort();
  assert.deepEqual(corners, ['0.1,0.1', '0.1,2.9', '0.9,0.9', '0.9,2.1', '2.1,0.9', '2.1,2.1', '2.9,0.1', '2.9,2.9']);
});

test('the window on the floor: every cell is covered exactly once, the group is in one piece', () => {
  const shapes = [
    ...EXAMPLES.filter((e) => e.result.startsWith('g')).map((e) => ({ name: e.grid, cells: e.cells, copies: +e.result.slice(1) })),
    ...(['omino', 'hex', 'iamond'] as const).flatMap((name) => enumerateFree(GRIDS[name], 5).flatMap((cells) => [1, 2, 4].map((copies) => ({ name, cells, copies })))),
  ];
  const view = { x: -7.3, y: 3.1, w: 19, h: 13 };
  let checked = 0;
  for (const { name, cells, copies } of shapes) {
    const grid = GRIDS[name], shape = makeShape(grid, cells), { tiling } = findTiling(shape, copies);
    if (!tiling) continue;
    checked++;
    const floor = layFloor(shape, tiling), seen = new Map<number, number>();
    assert.equal(floor.group.length, copies);
    assert.ok(isConnected(grid, floor.group.flatMap((t) => shape.orientations[t.orientation].cells.map((c) => c + t.shift))), `${name} ${cells}`);
    for (const t of tilesIn(shape, floor, view)) for (const c of shape.orientations[t.orientation].cells) seen.set(c + t.shift, (seen.get(c + t.shift) ?? 0) + 1);
    for (let x = -90; x < 90; x++) for (let y = -60; y < 60; y++) if (grid.isCell(x, y)) {
      const b = bounds(cellPolygon(name, pack(x, y)));
      if (b.x > view.x && b.y > view.y && b.x + b.w < view.x + view.w && b.y + b.h < view.y + view.h) assert.equal(seen.get(pack(x, y)), 1, `${name} ${cells} (${x},${y})`);
    }
  }
  assert.ok(checked > 40, `${checked}`);
});

test('the repeat vectors are as short as possible; ratios of exactly one half cause no endless loop', () => {
  const shapes = ['h=2.3.7.2', 'h=c.6.3.1', 'h=8.c.u.f.4', 'h=8.8.c.7', 'h=8.c.6.3', 's=7.7', 's=6.7.61.u1.u', 't=r1.v.c'].map((c) => decode(c)!);
  for (const { grid, cells } of shapes) for (const copies of [1, 2]) {
    const shape = makeShape(GRIDS[grid], cells), { tiling } = findTiling(shape, copies);
    if (!tiling) continue;
    const [v, w] = layFloor(shape, tiling).periods.map((p) => shiftToPage(grid, unpackX(p), unpackY(p))), size = (x: number, y: number): number => Math.hypot(x, y);
    const longest = Math.max(size(...v), size(...w)) - 1e-9;
    assert.ok(size(v[0] + w[0], v[1] + w[1]) >= longest && size(v[0] - w[0], v[1] - w[1]) >= longest, encode(grid, cells));
  }
});

test('the place for the number is inside the tile', () => {
  for (const e of EXAMPLES) {
    const [x, y] = labelSpot(outline(GRIDS[e.grid], e.cells)[0]);
    assert.ok(e.cells.some((c) => {
      const p = cellPolygon(e.grid, c), side = p.map(([ax, ay], i) => { const [bx, by] = p[(i + 1) % p.length]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax); });
      return side.every((v) => v >= -1e-9) || side.every((v) => v <= 1e-9);
    }), e.id);
  }
});

test('the label: stays in the window, covers no cells if there is room and no marked places if there is not', () => {
  const view = { x: 0, y: 0, w: 20, h: 14 }, [w, h] = [6, 1.2];
  const under = (t: { box: typeof view }, [x, y]: Point): boolean => x > t.box.x && x < t.box.x + w && y > t.box.y && y < t.box.y + h;
  const block = (x0: number, x1: number, y0: number, y1: number): Point[] =>
    Array.from({ length: (x1 - x0) * (y1 - y0) }, (_, i) => [x0 + (i % (x1 - x0)) + 0.5, y0 + Math.floor(i / (x1 - x0)) + 0.5]);
  for (const [filled, free] of [[block(6, 14, 4, 11), true], [block(0, 20, 0, 14), false]] as const) for (const mark of filled) {
    const tag = tagSpot([mark], filled, w, h, view);
    assert.ok(tag && tag.box.x > 0 && tag.box.y > 0 && tag.box.x + w < view.w && tag.box.y + h < view.h, `${mark}`);
    assert.equal(tag.from, mark);
    assert.ok(!under(tag, mark) && (!free || !filled.some((p) => under(tag, p))), `${mark}`);
  }
  assert.equal(tagSpot([[1, 1]], [], w, h, { x: 0, y: 0, w: 5, h: 3 }), null);

  // No free space. With all the red places given as `spare`, the label goes a little further away rather than cover them.
  const all = block(0, 20, 0, 14), red = block(6, 14, 4, 11);
  for (const mark of [red[27], red[28], red[36]]) {
    const near = tagSpot([mark], all, w, h, view), far = tagSpot([mark], all, w, h, view, [0, 0], red);
    assert.ok(near && red.some((p) => under(near, p)), `${mark}`);
    assert.ok(far && !red.some((p) => under(far, p)) && far.box.x > 0 && far.box.y > 0 && far.box.x + w < view.w && far.box.y + h < view.h, `${mark}`);
  }
});

test('the arrow: there are 10 ways to fill each side of its stem, and copies overlap in all 100 pairs', () => {
  const { shape, left, right } = arrowPairs(EXAMPLES.find((e) => e.id === 'arrow')!.cells), [{ cells: arrow }] = shape.orientations;
  const key = (way: readonly { orientation: number; shift: number }[]): string => way.map((t) => `${t.orientation}:${t.shift}`).sort().join(' ');
  // The same list from scratch, by brute force: of all positions that don't overlap the arrow, single tiles covering both squares and disjoint pairs.
  const all = shape.orientations.flatMap((o, orientation) => Array.from({ length: 17 * 17 }, (_, i) => pack((i % 17) - 8, Math.floor(i / 17) - 8))
    .map((shift) => ({ orientation, shift, cells: o.cells.map((c) => c + shift) }))).filter((t) => !t.cells.some((c) => arrow.includes(c)));
  const stem = arrow.filter((c) => unpackY(c) >= 3);
  assert.equal(stem.length, 2);
  for (const [ways, dx] of [[left, -1], [right, 1]] as const) {
    const [a, b] = stem.map((c) => c + pack(dx, 0)), expected = new Set<string>();
    for (const p of all) if (p.cells.includes(a)) {
      if (p.cells.includes(b)) expected.add(key([p]));
      else for (const q of all) if (q.cells.includes(b) && !q.cells.some((c) => p.cells.includes(c))) expected.add(key([p, q]));
    }
    assert.equal(ways.length, 10);
    assert.deepEqual(new Set(ways.map(key)), expected);
  }
  const cells = (way: readonly { orientation: number; shift: number }[]): number[] => way.flatMap((t) => shape.orientations[t.orientation].cells.map((c) => c + t.shift));
  for (const l of left) for (const r of right) {
    // If the same copy filled both sides, that would not count as an overlap.
    assert.ok(!l.some((p) => r.some((q) => p.orientation === q.orientation && p.shift === q.shift)));
    const taken = new Set(cells(l));
    assert.ok(cells(r).some((c) => taken.has(c)));
  }
});

const NAMES: GridName[] = ['omino', 'hex', 'iamond'];

test('the board: every cell is on the grid, its place is found again, the rows line up', () => {
  for (const grid of NAMES) for (const compact of [false, true]) {
    const { size } = place(grid, [], compact), cells = boardCells(grid, size);
    assert.equal(new Set(cells).size, size.columns * size.rows);
    cells.forEach((c, i) => {
      assert.ok(GRIDS[grid].isCell(Math.floor((c + 2048) / 4096), c - Math.floor((c + 2048) / 4096) * 4096));
      assert.deepEqual(placeOf(grid, c), { column: i % size.columns, row: Math.floor(i / size.columns) });
    });
    const box = bounds(cells.flatMap((c) => cellPolygon(grid, c)));
    // The boards of the three grids must fit the same frame.
    const [w, h] = compact ? [10.4, 7.9] : [14, 10.1];
    assert.ok(Math.abs(box.w - w) < 0.6 && Math.abs(box.h - h) < 0.6, `${grid} ${box.w}x${box.h}`);
    assert.equal(cellAt(grid, 0, 0), cells[0]);
  }
});

test('rotating and flipping: stays on the board, keeps the shape, comes back to the start', () => {
  for (const e of EXAMPLES) {
    const start = place(e.grid, e.cells), key = canonicalKey(GRIDS[e.grid], e.cells);
    const sorted = (cells: ReadonlySet<number>): number[] => normalize(GRIDS[e.grid], cells);
    let d = start;
    for (let i = 0; i < (e.grid === 'omino' ? 4 : 6); i++) {
      d = rotated(d);
      assert.equal(canonicalKey(GRIDS[e.grid], [...d.cells]), key);
      const board = new Set(boardCells(e.grid, d.size));
      assert.ok([...d.cells].every((c) => board.has(c)), `${e.id} leaves the board`);
    }
    assert.deepEqual([sorted(d.cells), d.eye], [sorted(start.cells), start.eye]);
    assert.ok(d.cells.has(d.eye) && rotated(d).cells.has(rotated(d).eye) && mirrored(d).cells.has(mirrored(d).eye));
    const flipped = mirrored(start);
    assert.equal(canonicalKey(GRIDS[e.grid], [...flipped.cells]), key);
    assert.deepEqual(sorted(mirrored(flipped).cells), sorted(start.cells));
  }
});

test('rotation is clockwise on the screen, flipping is horizontal', () => {
  for (const grid of NAMES) {
    const cells = new Set([cellAt(grid, 3, 3), cellAt(grid, 4, 3), cellAt(grid, 5, 3), cellAt(grid, 5, 4)]);
    const middle = (c: Iterable<number>): [number, number] => { const p = [...c].flatMap((x) => cellPolygon(grid, x)); return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]; };
    // The arrow from the middle of the shape to its first cell must turn along with the shape.
    const arrow = (s: ReadonlySet<number>): [number, number] => { const m = middle(s), first = middle([[...s][0]]); return [first[0] - m[0], first[1] - m[1]]; };
    const a = arrow(cells), b = arrow(rotated(place(grid, cells)).cells), turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
    assert.ok(Math.abs(turn - (grid === 'omino' ? Math.PI / 2 : Math.PI / 3)) < 1e-9, `${grid} ${turn}`);
    const c = arrow(mirrored(place(grid, cells)).cells);
    assert.ok(Math.abs(c[0] + a[0]) < 1e-9 && Math.abs(c[1] - a[1]) < 1e-9, grid);
  }
});

test('random shapes are on the board, in one piece and without holes', () => {
  let seed = 1;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const grid of NAMES) for (let i = 0; i < 200; i++) {
    const compact = i % 2 === 1, { cells } = randomDrawing(grid, compact, random), board = new Set(boardCells(grid, place(grid, [], compact).size));
    assert.ok([...cells].every((c) => board.has(c)));
    assert.ok(isConnected(GRIDS[grid], [...cells]) && !hasHoles(GRIDS[grid], cells));
  }
});

test('the board grows for a large shape but not while painting, and the eye stays unless it is erased', () => {
  const wide = place('omino', Array.from({ length: 20 }, (_, x) => pack(x, 0)));
  assert.deepEqual(wide.size, { columns: 22, rows: 10 });
  const d = place('omino', [pack(0, 0), pack(1, 0)]), all = new Set(boardCells('omino', d.size)), full = repainted(d, all);
  assert.deepEqual([full.size, full.eye], [d.size, d.eye]);
  const rest = new Set([...d.cells].filter((c) => c !== d.eye));
  assert.ok(rest.has(repainted(d, rest).eye));
});

test('the drawing and its eye stay the same when the board changes size', () => {
  for (const e of EXAMPLES) {
    const wide = rotated(place(e.grid, e.cells)), narrow = refitted(wide, true), board = new Set(boardCells(e.grid, narrow.size));
    const shape = (d: Drawing): number[] => normalize(GRIDS[e.grid], d.cells), eye = (d: Drawing): number => d.eye - Math.min(...d.cells);
    assert.deepEqual([shape(narrow), eye(narrow)], [shape(wide), eye(wide)]);
    assert.ok([...narrow.cells].every((c) => board.has(c)), e.id);
    assert.deepEqual(refitted(narrow, false), wide);
  }
});

test('the texts: "a" and "an" in English, long times in minutes, singular and plural', () => {
  const { tr, en } = TEXTS, start = (n: number): string => /(An?) \d+-tile/.exec(en.yes.reason(n))![1];
  assert.deepEqual([2, 4, 8, 10, 11, 12, 16, 18, 20, 24].map(start), ['A', 'A', 'An', 'A', 'An', 'A', 'A', 'An', 'A', 'A']);
  assert.deepEqual([0, 1, 59, 60, 756].map(tr.working.elapsed), ['0 saniye geçti', '1 saniye geçti', '59 saniye geçti', '1 dk 0 sn geçti', '12 dk 36 sn geçti']);
  assert.deepEqual([0, 1, 59, 60, 756].map(en.working.elapsed), ['0 seconds so far', '1 second so far', '59 seconds so far', '1 min 0 s so far', '12 min 36 s so far']);
  // One hole or several; never "at least 0 rings" when there is no ring.
  assert.match(tr.no.hole(1), /^İçinde bir delik var\. O deliğe /);
  assert.match(tr.no.hole(2), /^İçinde 2\u00a0delik var\. Bu deliklere /);
  assert.match(en.no.hole(1), /^It has a hole in it\./);
  assert.match(en.no.hole(2), /^It has 2\u00a0holes in it\./);
  for (const t of [tr, en]) assert.doesNotMatch(t.open.rare(0), /0/);
});
