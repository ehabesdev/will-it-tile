/** Thumbnails of the ready-made shapes and the pictures in the explanations. All are drawn from real results of the engine. */
import { GRIDS, pack } from '../engine/grid.ts';
import { cellsOf, type Placement, placeKey } from '../engine/neighbourhood.ts';
import { makeShape, type Shape } from '../engine/shape.ts';
import type { Outcome } from '../messages.ts';
import { firstCell } from './drawing.ts';
import { type Example, EXAMPLES } from './examples.ts';
import { bounds, type Box, fmt, outline, type Point, toPath } from './geometry.ts';
import { known } from './known.ts';
import { arrowPairs } from './pairs.ts';
import { boxOf, layFloor, tilesIn } from './scene.ts';
import type { Texts } from './texts.ts';
import { face, gapMarks, glaze, type Glazed, offset, shadow, viewBox } from './tile.ts';

const example = (id: string): Example => EXAMPLES.find((e) => e.id === id)!;
const shapeOf = (e: Example): Shape => makeShape(GRIDS[e.grid], e.cells);
const glazed = (e: Example, shape: Shape): Glazed[] => glaze(shape, firstCell(e.grid, e.cells));

/** The known result of a ready-made shape, provided it is of the expected kind. */
function result<K extends Outcome['kind']>(id: string, kind: K): Extract<Outcome, { kind: K }> {
  const found = known[id];
  if (found.kind !== kind) throw new Error(`${id}: unexpected result`);
  return found as Extract<Outcome, { kind: K }>;
}

/** Just the shape itself. */
function silhouette(e: Example): string {
  const loops = outline(GRIDS[e.grid], e.cells);
  return `<svg class="ring-0" ${viewBox(bounds(loops.flat()))} aria-hidden="true">${face(loops)}</svg>`;
}

/** Thumbnail of a result: a filled piece of floor if the shape tiles, otherwise its full rings. */
export function thumbnail(e: Example): string {
  const shape = shapeOf(e), found = known[e.id], tiles = glazed(e, shape), RATIO = 1.8;
  const about = (b: Box, h: number): Box => ({ x: b.x + b.w / 2 - (h * RATIO) / 2, y: b.y + b.h / 2 - h / 2, w: h * RATIO, h });
  let view: Box, laid: { at: Placement; look: string }[];
  if (found.kind === 'tiles') {
    const floor = layFloor(shape, found.tiling), [mine] = floor.group;
    view = about(boxOf(shape, [mine]), 2.35 * Math.sqrt(shape.size));
    laid = tilesIn(shape, floor, view).map((at) => ({ at, look: tiles[at.orientation].stance + (placeKey(at.orientation, at.shift) === placeKey(mine.orientation, mine.shift) ? '' : ' faint') }));
  } else {
    const { count, tiles: all } = found.rings, full = all.filter((t) => t.level <= count), box = boxOf(shape, full);
    view = about(box, box.h + (count ? 0.6 : 4));
    laid = full.map((at) => ({ at, look: `ring-${at.level}` }));
  }
  const paths = new Map<string, string>();
  for (const { at, look } of laid) {
    const [dx, dy] = offset(shape, at.shift), loops = tiles[at.orientation].loops.map((l) => l.map(([x, y]): Point => [x + dx, y + dy]));
    paths.set(look, (paths.get(look) ?? '') + toPath(loops, 0, 0.04));
  }
  return `<svg class="thumb" ${viewBox(view, 0)} preserveAspectRatio="xMidYMid ${found.kind === 'tiles' ? 'slice' : 'meet'}" aria-hidden="true">${[...paths].map(([look, d]) => `<path class="flat ${look}" d="${d}"/>`).join('')}</svg>`;
}

const put = (g: Glazed, [x, y]: Point): string => `<g class="${g.stance}" transform="translate(${fmt(x)} ${fmt(y)})">${shadow(g.loops)}${face(g.loops, g.eye, g.mirrored)}</g>`;

/** The two rules and how it should be: a gap, an overlap, a perfect fit. */
function rules(T: Texts): string {
  const e = example('duck'), shape = shapeOf(e), { grid } = shape, tiles = glazed(e, shape), [a, b] = layFloor(shape, result(e.id, 'tiles').tiling).group;
  const [bx, by] = offset(shape, b.shift), away = Math.abs(bx) > Math.abs(by) ? pack(Math.sign(bx), 0) : pack(0, Math.sign(by));
  const first = new Set(cellsOf(shape, a)), moved = (by: number): Placement => ({ ...b, shift: b.shift + by });
  const apart = new Set(cellsOf(shape, moved(away))), box = boxOf(shape, [a, moved(away), moved(-away)]);
  const cases = [
    { text: T.figures.gap, at: moved(away), marks: cellsOf(shape, b).filter((c) => !apart.has(c) && grid.edge(c).some((d) => first.has(c + d))) },
    { text: T.figures.overlap, at: moved(-away), marks: cellsOf(shape, moved(-away)).filter((c) => first.has(c)) },
    { text: T.figures.fits, at: b, marks: [] },
  ];
  return cases.map(({ text, at, marks }) => `<figure><svg ${viewBox(box)} aria-hidden="true">${put(tiles[a.orientation], [0, 0])}${put(tiles[at.orientation], offset(shape, at.shift))}${gapMarks(grid.name, marks)}</svg><figcaption>${text}</figcaption></figure>`).join('');
}

/** The repeating pattern and its copies shifted in two directions. */
function sliding(T: Texts): string {
  const e = example('duck'), shape = shapeOf(e), { periods, group } = layFloor(shape, result(e.id, 'tiles').tiling), tiles = glazed(e, shape);
  // Two shifts, one to the right and one upwards.
  const vectors = periods.map((p) => ({ p, at: offset(shape, p) })).sort((a, b) => Math.abs(b.at[0]) - Math.abs(a.at[0]));
  const [right, up] = vectors.map(({ p, at }, i) => ((i ? at[1] > 0 : at[0] < 0) ? -p : p));
  const copies: Box[] = [];
  const lay = (shift: number): string => {
    copies.push(boxOf(shape, group.map((t) => ({ ...t, shift: t.shift + shift }))));
    return group.map((t) => put(tiles[t.orientation], offset(shape, t.shift + shift))).join('');
  };
  let others = '';
  for (let j = 0; j < 2; j++) for (let i = -2 + j; i <= 4 + j; i++) if (i || j) others += lay(i * right + j * up);
  const main = lay(0), box = copies[copies.length - 1], all = bounds(copies.flatMap((b): Point[] => [[b.x, b.y], [b.x + b.w, b.y + b.h]]));
  const border = toPath(outline(shape.grid, group.flatMap((t) => cellsOf(shape, t))), 0.2);
  const [mx, my] = [box.x + box.w / 2, box.y + box.h / 2];
  const arrows = [right, up].map((shift) => {
    const [x, y] = offset(shape, shift), l = Math.hypot(x, y), [dx, dy] = [x / l, y / l], at = (u: number, v: number): string => `${fmt(mx + dx * u - dy * v)} ${fmt(my + dy * u + dx * v)}`;
    return `<path d="M${at(1, 0)}L${at(l, 0)}M${at(l - 0.8, 0.6)}L${at(l, 0)}L${at(l - 0.8, -0.6)}"/>`;
  }).join('');
  return `<svg ${viewBox(all, 0.15)} role="img" aria-label="${T.figures.slideAlt}"><g class="faint">${others}</g>${main}
    <path class="halo" d="${border}" stroke-width=".5"/><path class="border" d="${border}" stroke-width=".22"/>
    <g class="arrow-halo">${arrows}</g><g class="arrow">${arrows}</g></svg><figcaption>${T.figures.slide}</figcaption>`;
}

/** A shape growing ring by ring. */
function growing(T: Texts): string {
  const e = example('hex7'), shape = shapeOf(e), { count, tiles: all } = result(e.id, 'finite').rings, tiles = glazed(e, shape);
  return Array.from({ length: count + 1 }, (_, level) => {
    const shown = all.filter((t) => t.level <= level), box = boxOf(shape, shown);
    return `<svg ${viewBox(box, 0.05)} style="width:calc(var(--unit) * ${fmt(box.w)})" role="img" aria-label="${T.figures.growing(level)}">${shown.map((t) => {
      const g = tiles[t.orientation], [x, y] = offset(shape, t.shift);
      return `<g class="ring-${t.level}" transform="translate(${fmt(x)} ${fmt(y)})">${face(g.loops, level && !t.level ? g.eye : null)}</g>`;
    }).join('')}</svg><span aria-hidden="true">${T.figures.growing(level)}</span>`;
  }).join('');
}

/** Steps from 0 up to the record; each ready-made shape stands on the step it reaches. */
function ladder(T: Texts): string {
  const steps = Array.from({ length: 8 }, (_, n) => {
    const here = EXAMPLES.filter((e) => { const k = known[e.id]; return k.kind === 'finite' && k.rings.count === n; });
    const note = n === 6 ? T.figures.recordYear : n === 7 ? T.figures.nobody : '';
    return `<div>${here.map((e) => `<button type="button" data-example="${e.id}" title="${T.names[e.id]}" aria-label="${T.names[e.id]}">${silhouette(e)}</button>`).join('')}${note && `<span>${note}</span>`}<b class="${n === 7 ? 'unknown' : `ring-${n}`}">${n === 7 ? '7?' : n}</b><i data-count="${n}" hidden>${T.figures.here}</i></div>`;
  });
  return `<div class="ladder">${steps.join('')}</div><figcaption>${T.figures.record}</figcaption>`;
}

/** Marks where the drawn shape stands on the steps; null if unknown. */
export function markLadder(count: number | null): void {
  for (const i of document.querySelectorAll<HTMLElement>('[data-count]')) i.hidden = i.dataset.count !== String(count);
}

function everyPair(T: Texts): { figure: string; text: string } {
  const { shape, left, right } = arrowPairs(example('arrow').cells), { grid } = shape, GAP = 1;
  const own = toPath(outline(grid, shape.orientations[0].cells), 0.14, 0.06);
  const piece = (t: Placement): string => toPath(outline(grid, cellsOf(shape, t)), 0.14, 0.06);
  const box = boxOf(shape, [...left, ...right].flat()), all = { w: right.length * (box.w + GAP) - GAP, h: left.length * (box.h + GAP) - GAP };
  const pairs = left.flatMap((l, row) => right.map((r, column) => {
    const taken = new Set(l.flatMap((t) => cellsOf(shape, t))), clash = r.flatMap((t) => cellsOf(shape, t)).filter((c) => taken.has(c));
    return `<svg x="${fmt(column * (box.w + GAP))}" y="${fmt(row * (box.h + GAP))}" width="${fmt(box.w)}" height="${fmt(box.h)}" ${viewBox(box, 0)}><path class="tried" d="${[...l, ...r].map(piece).join('')}"/><path class="own" d="${own}"/><path class="clash" d="${toPath(outline(grid, clash), 0.14, 0.02)}"/></svg>`;
  })).join('');
  return {
    text: T.figures.pairsText(left.length, right.length),
    figure: `<svg viewBox="0 0 ${fmt(all.w)} ${fmt(all.h)}" role="img" aria-label="${T.figures.pairsAlt(left.length * right.length)}">${pairs}</svg><figcaption>${T.figures.pairs}</figcaption>`,
  };
}

export function drawFigures(T: Texts): void {
  const fill = (id: string, html: string): void => { document.getElementById(id)!.innerHTML = html; }, pairs = everyPair(T);
  fill('rules', rules(T));
  fill('figure-slide', sliding(T));
  fill('figure-rings', growing(T));
  fill('figure-record', ladder(T));
  fill('figure-sure', pairs.figure);
  fill('pairs-text', pairs.text);
  fill('solver-text', T.figures.solver);
}
