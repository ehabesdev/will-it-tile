/** How the page works: drawing → computation → answer and picture. */
import type { Attempt } from '../engine/analyze.ts';
import { GRIDS, type GridName } from '../engine/grid.ts';
import { cellsOf, openAround } from '../engine/neighbourhood.ts';
import { canonicalKey, findHoles, hasHoles, isConnected, makeShape, type Shape } from '../engine/shape.ts';
import type { Tiling } from '../engine/tiling.ts';
import type { Rings } from '../messages.ts';
import { Board } from './board.ts';
import { decode, encode, SITE } from './code.ts';
import { alike, type Drawing, mirrored, place, randomDrawing, refitted, repainted, rotated } from './drawing.ts';
import { EXAMPLES } from './examples.ts';
import { drawFigures, markLadder, thumbnail } from './figures.ts';
import { FloorView, phone, type Picture } from './floor.ts';
import { known } from './known.ts';
import { Memory } from './memory.ts';
import { Solver } from './solver.ts';
import { type Lang, TEXTS } from './texts.ts';
import { face, glaze, viewBox } from './tile.ts';

const FIRST_LIMIT_MS = 120_000, LONG_LIMIT_MS = 1_200_000;
/** How long to wait while painting, so as not to start a new computation for every cell. */
const SETTLE_MS = 120;
/** If the computation ends within this time, the screen doesn't flicker with "working it out". */
const GRACE_MS = 400;
/** The shape on the board when a grid is opened for the first time. */
const FIRST: Record<GridName, string> = { omino: 'duck', hex: 'hex7', iamond: 'triangle12' };

/** The tile in question. `eye`: the cell of its eye, in the position used by the engine (starting at zero). */
interface Asked { shape: Shape; eye: number }

type Status =
  | { kind: 'empty' }
  /** `touching`: the pieces touch each other only at corners. */
  | { kind: 'apart'; touching: boolean }
  /** `count`: the number of holes. */
  | { kind: 'hole'; count: number }
  /** `limit`: time allowed for the computation (ms). */
  | (Asked & { kind: 'working'; rings: Rings; attempt: Attempt; limit: number })
  | (Asked & { kind: 'open'; rings: Rings; why: 'stopped' | 'late' | 'rare'; limit: number })
  | (Asked & { kind: 'tiles'; tiling: Tiling })
  | (Asked & { kind: 'finite'; rings: Rings; loose: boolean })
  | { kind: 'error' };

const $ = <T extends Element = HTMLElement>(selector: string): T => document.querySelector<T>(selector)!;
const all = (selector: string): NodeListOf<HTMLElement> => document.querySelectorAll<HTMLElement>(selector);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** The answer for the new shape isn't there yet; the screen still shows the previous result. */
const pending = (): boolean => $('.tool').classList.contains('pending');
const example = (id: string): Drawing => { const e = EXAMPLES.find((x) => x.id === id)!; return place(e.grid, e.cells, phone.matches); };

const NO_RINGS: Rings = { count: 0, tiles: [{ orientation: 0, shift: 0, level: 0 }] };

let lang: Lang = 'tr', T = TEXTS[lang];
let drawing = example(FIRST.omino);
let status: Status = { kind: 'empty' };
/** The selected step above the floor. */
let step = 0;
/** If the visitor has only painted a few cells, leave the floor where they zoomed to. */
let keepView = false;
let startedAt = 0, settling = 0, grace = 0, ticking = 0;
const past: Drawing[] = [], future: Drawing[] = [];
/** The last drawing on each grid. */
const drafts: Partial<Record<GridName, Drawing>> = {};

const memory = new Memory();
for (const e of EXAMPLES) memory.put(makeShape(GRIDS[e.grid], e.cells), known[e.id]);

const solver = new Solver();
const floor = new FloorView($<SVGSVGElement>('#floor'));
const board = new Board($<SVGSVGElement>('#board'), {
  paint(cells, start) { change(repainted(drawing, cells), start, true); },
  visit(row, column, painted) { $('#cursor').textContent = T.cursor(row, column, painted); },
});

/* ---------- changing the drawing ---------- */

function change(next: Drawing, remember = true, painted = false): void {
  next = refitted(next, phone.matches);
  // Pressing the same ready-made shape twice must not waste an undo.
  if (remember && !alike(next, drawing)) { past.push(drawing); future.length = 0; }
  drawing = drafts[next.grid] = next;
  keepView = painted;
  $('#cursor').textContent = '';
  share();
  settle();
}

function travel(from: Drawing[], to: Drawing[]): void {
  const next = from.pop();
  if (!next) return;
  to.push(drawing);
  change(next, false);
}

/** Writes the drawing into the address bar. */
function share(): void {
  const hash = drawing.cells.size ? `#${encode(drawing.grid, drawing.cells)}` : '';
  // Some browsers don't allow a page opened from disk to change its address; it then stays as it is.
  try { history.replaceState(null, '', hash || location.pathname + location.search); } catch { /* doesn't matter */ }
}

/** Finds the answer for the drawing: known ones at once, the rest from the worker. */
function settle(limit = FIRST_LIMIT_MS, wait = SETTLE_MS): void {
  solver.stop();
  clearTimeout(settling);
  clearTimeout(grace);
  const { cells } = drawing, grid = GRIDS[drawing.grid];
  if (cells.size === 0) return become({ kind: 'empty' });
  if (!isConnected(grid, [...cells])) return become({ kind: 'apart', touching: isConnected({ ...grid, edge: grid.touch }, [...cells]) });
  if (hasHoles(grid, cells)) return become({ kind: 'hole', count: findHoles(grid, cells).length });
  const shape = makeShape(grid, cells), found = memory.get(shape);
  const asked: Asked = { shape, eye: drawing.eye - Math.min(...cells) + shape.orientations[0].cells[0] };
  if (found) return become({ ...asked, ...found });

  drawBoard();
  $('.tool').classList.add('pending');
  let working: Status & { kind: 'working' } = { ...asked, kind: 'working', rings: NO_RINGS, attempt: { what: 'ring', level: 1 }, limit }, visible = false;
  settling = window.setTimeout(() => {
    startedAt = Date.now();
    grace = window.setTimeout(() => { visible = true; become(working); }, GRACE_MS);
    solver.ask({ grid: grid.name, cells: [...shape.orientations[0].cells], timeLimitMs: limit }, (reply) => {
      if (reply.kind === 'progress') {
        const more = reply.rings.count > working.rings.count;
        working = { ...working, rings: reply.rings, attempt: reply.attempt };
        if (visible) { if (more) become(working); else { status = working; words(); } }
        return;
      }
      clearTimeout(grace);
      if (reply.kind === 'error') { console.error(reply.message); return become({ kind: 'error' }); }
      if (reply.kind === 'undecided') return become({ ...asked, kind: 'open', rings: reply.rings, why: reply.ms >= limit ? 'late' : 'rare', limit });
      const outcome = reply.kind === 'tiles' ? { kind: reply.kind, tiling: reply.tiling } : { kind: reply.kind, rings: reply.rings, loose: reply.loose };
      memory.put(shape, outcome);
      become({ ...asked, ...outcome });
    });
  }, wait);
}

function stop(): void {
  if (status.kind !== 'working') return;
  solver.stop();
  become({ ...status, kind: 'open', why: 'stopped' });
}

function become(next: Status): void {
  // When the same result is written again (new language, progress), keep the step the visitor chose.
  const again = next === status, progress = !again && status.kind === 'working' && next.kind === 'working' && status.shape === next.shape, same = again || progress;
  const chosen = same && step < steps().length - 1;
  status = next;
  if (!chosen) step = steps().length - 1;
  $('.tool').classList.remove('pending');
  clearInterval(ticking);
  if (next.kind === 'working') ticking = window.setInterval(words, 1000);
  drawBoard();
  views();
  words();
  floor.show(picture(), keepView || same);
  // Screen readers only hear the result, not every step of the computation.
  const { title, reason } = verdict();
  if (!progress) $('#said').textContent = next.kind === 'working' ? title : `${title} ${reason}`;
  markLadder(next.kind === 'finite' ? next.rings.count : null);
  const key = drawing.cells.size ? drawing.grid + canonicalKey(GRIDS[drawing.grid], [...drawing.cells]) : '';
  for (const b of all('.shelf button')) b.setAttribute('aria-pressed', String(b.dataset.key === key));
}

/* ---------- what is shown ---------- */

/** The steps of the picture on the floor. `brief`: the short name on phones. `look`: the colour of the small tile in front of the name. */
function steps(): { text: string; brief: string; look: string }[] {
  const S = T.steps, shape = { text: S.shape, brief: S.brief.shape, look: 'ring-0' };
  if (status.kind === 'tiles') {
    const n = status.tiling.tiles.length;
    return [shape, ...(n > 1 ? [{ text: S.pattern(n), brief: S.brief.pattern, look: 'pattern' }] : []), { text: S.floor, brief: S.brief.floor, look: 'whole' }];
  }
  if (!('rings' in status)) return [];
  const { count } = status.rings, rings = Array.from({ length: count }, (_, i) => ({ text: S.ring(i + 1), brief: '', look: `ring-${i + 1}` }));
  if (status.kind !== 'finite') return [shape, ...rings];
  const last = (status.loose ? S.loose : S.open)(count + 1);
  return [shape, ...rings, { text: last, brief: last, look: 'fail' }];
}

/** The empty cells inside the drawing. While a new drawing waits for its answer, `status` still describes the old one, so these always come from the drawing. */
const gaps = (): number[] => (status.kind === 'hole' ? findHoles(GRIDS[drawing.grid], drawing.cells).flat() : []);

function picture(): Picture {
  const { grid } = drawing;
  switch (status.kind) {
    case 'empty': case 'error': return { kind: 'bare', grid };
    case 'apart': return { kind: 'alone', grid, cells: [...drawing.cells], gaps: [], tag: '' };
    case 'hole': return { kind: 'alone', grid, cells: [...drawing.cells], gaps: gaps(), tag: T.tags.hole };
    case 'tiles': {
      const { shape, eye, tiling } = status, last = step === steps().length - 1;
      return { kind: 'tiling', shape, eye, tiling, show: last ? 'floor' : step ? 'pattern' : 'shape' };
    }
    default: {
      const { shape, eye, rings: { count, tiles } } = status, loose = status.kind === 'finite' && status.loose;
      const open = status.kind !== 'finite' ? [] : loose
        ? findHoles(shape.grid, new Set(tiles.flatMap((t) => cellsOf(shape, t)))).flat()
        : openAround(shape, tiles.filter((t) => t.level <= count), tiles);
      return { kind: 'rings', shape, eye, tiles, count, shown: step, trying: status.kind === 'working', gaps: open, tag: loose ? T.tags.loose : T.tags.open };
    }
  }
}

function drawBoard(): void {
  board.show(drawing, gaps());
  const empty = drawing.cells.size === 0;
  for (const r of document.querySelectorAll<HTMLInputElement>('[name=grid]')) r.checked = r.value === drawing.grid;
  $('#hint').textContent = T.hint(drawing.grid);
  // With `disabled`, a button would drop the keyboard focus as soon as it has done its job.
  const off = { undo: !past.length, redo: !future.length, rotate: empty, flip: empty, clear: empty };
  for (const [name, value] of Object.entries(off)) $(`[data-do=${name}]`).setAttribute('aria-disabled', String(value));
}

/** The text on the button next to the answer; empty if there is nothing to do. */
function offer(): string {
  if (status.kind === 'working') return T.working.stop;
  if (status.kind !== 'open' || status.why === 'rare') return '';
  return status.why === 'stopped' ? T.open.again : status.limit < LONG_LIMIT_MS ? T.open.more : '';
}

function verdict(): { title: string; reason: string } {
  switch (status.kind) {
    case 'empty': return T.empty(drawing.grid);
    case 'apart': return T.apart(drawing.grid, status.touching);
    case 'error': return T.error;
    case 'hole': return { title: T.no.title, reason: T.no.hole(status.count) };
    case 'tiles': return { title: T.yes.title, reason: T.yes.reason(status.tiling.tiles.length) };
    case 'finite': return { title: T.no.title, reason: (status.loose ? T.no.loose : T.no.open)(status.rings.count) };
    case 'working': {
      const { attempt: a, rings: { count } } = status;
      return { title: T.working.title, reason: a.what === 'tiling' ? T.working.tiling(count, a.copies) : a.level > count + 1 ? T.working.last(count) : T.working.ring(count) };
    }
    case 'open': {
      const { rings: { count }, why, limit } = status;
      return { title: why === 'stopped' ? T.open.stopped : T.open.late, reason: why === 'rare' ? T.open.rare(count) : T.open.reason(count, why === 'late' ? limit / 60_000 : 0) };
    }
  }
}

function words(): void {
  const { title, reason } = verdict(), button = offer(), run = $('#run'), tool = $('.tool').classList;
  const set = (selector: string, text: string): void => { const e = $(selector); if (e.textContent !== text) e.textContent = text; };
  set('#title', title);
  set('#reason', reason);
  $('#why').hidden = status.kind !== 'finite';
  const bare = status.kind === 'empty' || status.kind === 'error';
  $('#floor').setAttribute('aria-label', T.floor(bare ? '' : steps()[step]?.text ?? T.steps.shape));
  if (!button && run.contains(document.activeElement)) focusSteps();
  run.hidden = !button;
  set('#run button', button);
  set('#elapsed', status.kind === 'working' ? T.working.elapsed(Math.round((Date.now() - startedAt) / 1000)) : '');
  if (status.kind === 'working') {
    const { attempt: a, rings: { count } } = status, ring = a.what === 'ring' && a.level === count + 1;
    set('#trying', ring ? T.steps.trying(count + 1) : a.what === 'ring' ? T.steps.last : T.steps.seeking);
    tool.toggle('no-ring', !ring);
  }
  tool.toggle('bare-floor', bare);
  tool.toggle('no-result', !['tiles', 'finite', 'hole'].includes(status.kind));
  fitSteps();
}

/** The steps above the floor (also the colour key for the rings) and, for a tiling, the orientations of the tiles. */
function views(): void {
  const list = steps(), html = list.map(({ text, brief, look }, i) => {
    const digit = /[1-9]$/.exec(look) ?? '';
    return `<label title="${text}"><input type="radio" name="step" value="${i}" aria-label="${text}"${i === step ? ' checked' : ''}><i class="swatch ${look}">${digit}</i><span>${text}</span>${brief && `<span class="brief">${brief}</span>`}</label>`;
  }).join('');
  const trying = status.kind === 'working' ? '<p><i class="swatch trying"></i><b id="trying"></b></p>' : '';
  const tabs = $('#steps'), focused = tabs.contains(document.activeElement);
  tabs.innerHTML = list.length ? `<legend class="unseen">${T.steps.label}</legend>${html}${trying}` : '';
  if (focused) focusSteps();

  let poses = '';
  if (status.kind === 'tiles') {
    const { shape, eye, tiling } = status, tiles = glaze(shape, eye), used = tiling.tiles.map((t) => tiles[t.orientation]);
    const half = tiling.tiles.every((t) => { const o = shape.orientations[t.orientation]; return o.mirrored || !o.turn || 4 * o.turn === shape.grid.matrices.length; });
    if (new Set(used.map((u) => u.stance)).size > 1) for (const stance of ['as-drawn', 'turned', 'flipped'] as const) {
      const t = used.find((u) => u.stance === stance);
      if (t) poses += `<span><svg ${viewBox(t.box)} class="${stance}" aria-hidden="true">${face(t.loops, t.eye, t.mirrored)}</svg>${T.poses[stance === 'turned' && half ? 'half' : stance]}</span>`;
    }
  }
  $('#poses').innerHTML = poses;
}

/** When the focused button disappears or is left far below, the keyboard goes on from the result or, without one, from the board. */
const focusSteps = (): void => ($('#steps :checked') ?? $('#board')).focus({ preventScroll: true });

/** If the steps don't fit side by side, only the selected one shows its name; if that doesn't fit either, it is scrolled into view. */
function fitSteps(): void {
  const e = $('#steps'), chosen = e.querySelector(':checked')?.parentElement;
  e.classList.remove('tight');
  e.classList.toggle('tight', e.scrollWidth > e.clientWidth);
  if (chosen) e.scrollLeft = chosen.offsetLeft + (chosen.offsetWidth - e.clientWidth) / 2;
}
new ResizeObserver(fitSteps).observe($('.view'));

/* ---------- ready-made shapes ---------- */

function shelf(): void {
  for (const [id, covers] of [['#covers', true], ['#fails', false]] as const) {
    $(id).innerHTML = EXAMPLES.filter((e) => e.result.startsWith('g') === covers).map((e) => {
      const n = parseInt(e.result.replace('g', ''), 10);
      return `<button type="button" data-example="${e.id}" data-key="${e.grid}${canonicalKey(GRIDS[e.grid], e.cells)}" aria-pressed="false">${thumbnail(e)}<b>${T.names[e.id]}</b><small>${covers ? T.result.pattern(n) : T.result.rings(n)}</small></button>`;
    }).join('');
  }
}

/* ---------- saving and sharing ---------- */

function save(blob: Blob, extension: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tile-${encode(drawing.grid, drawing.cells).replace('=', '-').slice(0, 40)}.${extension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

async function savePicture(kind: 'svg' | 'png'): Promise<void> {
  const { svg, width, height } = floor.standalone(), blob = new Blob([svg], { type: 'image/svg+xml' });
  if (kind === 'svg') return save(blob, 'svg');
  const url = URL.createObjectURL(blob), img = new Image(), canvas = document.createElement('canvas'), scale = 2;
  img.src = url;
  await img.decode();
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  canvas.toBlob((b) => { if (b) save(b, 'png'); });
}

async function copyLink(label: HTMLElement): Promise<void> {
  const base = /^https?:$/.test(location.protocol) ? location.href.split('#')[0] : SITE, link = `${base}#${encode(drawing.grid, drawing.cells)}`;
  try { await navigator.clipboard.writeText(link); } catch {
    const t = document.createElement('textarea');
    t.value = link;
    document.body.append(t);
    t.select();
    const copied = document.execCommand('copy');
    t.remove();
    if (!copied) { prompt(T.page.link, link); return; }
  }
  label.textContent = $('#said').textContent = T.copied;
  setTimeout(() => {
    label.textContent = T.page.link;
    if ($('#said').textContent === T.copied) $('#said').textContent = '';
  }, 1800);
}

/* ---------- language ---------- */

function speak(next: Lang): void {
  lang = next;
  T = TEXTS[lang];
  document.documentElement.lang = lang;
  $('#cursor').textContent = '';
  const text = (key: string | undefined): string => T.page[key as keyof typeof T.page];
  for (const e of all('[data-t]')) e.textContent = text(e.dataset.t);
  for (const e of all('[data-label]')) {
    e.setAttribute('aria-label', text(e.dataset.label));
    if (e.tagName === 'BUTTON') e.title = text(e.dataset.label);
  }
  for (const r of document.querySelectorAll<HTMLInputElement>('[name=lang]')) r.checked = r.value === lang;
  shelf();
  drawFigures(T);
}

function firstLanguage(): Lang {
  try { const saved = localStorage.getItem('will-it-tile-lang'); if (saved === 'tr' || saved === 'en') return saved; } catch { /* storage is off */ }
  return navigator.languages.some((l) => l.startsWith('tr')) ? 'tr' : 'en';
}

/* ---------- events ---------- */

const ACTIONS: Record<string, (button: HTMLElement) => void> = {
  undo: () => travel(past, future),
  redo: () => travel(future, past),
  rotate: () => change(rotated(drawing)),
  flip: () => change(mirrored(drawing)),
  clear: () => change(place(drawing.grid, [], phone.matches)),
  random: () => change(randomDrawing(drawing.grid, phone.matches)),
  run: () => { if (pending()) return; if (status.kind === 'working') stop(); else settle(LONG_LIMIT_MS, 0); },
  svg: () => void savePicture('svg'),
  png: () => void savePicture('png'),
  link: (b) => void copyLink(b.querySelector('span')!),
};

document.addEventListener('click', (e) => {
  const target = e.target as Element, b = target.closest<HTMLElement>('[data-do], [data-example], [data-zoom]');
  const within = target.closest('a[href^="#"]');
  if (within) {
    // The address bar holds the code of the drawing; a link within the page must not erase it.
    e.preventDefault();
    const to = $(within.getAttribute('href')!);
    to.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
    to.focus({ preventScroll: true });
  }
  if (!b || b.getAttribute('aria-disabled') === 'true') return;
  const { do: action, example: id, zoom } = b.dataset;
  if (action) ACTIONS[action](b);
  if (id) {
    change(example(id));
    // If the visitor has scrolled down to the ready-made shapes, go back to where the answer appears.
    if ($('.answer').getBoundingClientRect().top < 0) {
      scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
      focusSteps();
    }
  }
  if (zoom === 'fit') floor.fit(); else if (zoom) floor.zoom(zoom === 'in' ? 1.3 : 1 / 1.3);
});

document.addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  if (input.name === 'grid') change(drafts[input.value as GridName] ?? example(FIRST[input.value as GridName]));
  if (input.name === 'lang') {
    try { localStorage.setItem('will-it-tile-lang', input.value); } catch { /* storage is off */ }
    speak(input.value as Lang);
    if (pending()) drawBoard(); else become(status);
  }
  if (input.name === 'step') {
    step = +input.value;
    words();
    floor.show(picture(), true);
  }
});

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  e.preventDefault();
  if (key === 'y' || e.shiftKey) travel(future, past); else travel(past, future);
});

phone.addEventListener('change', () => { drawing = refitted(drawing, phone.matches); drawBoard(); });

function fromAddress(): Drawing | null {
  const found = decode(location.hash);
  return found && place(found.grid, found.cells, phone.matches);
}
addEventListener('hashchange', () => {
  // Going back to an address without a code brings back the shape that this address opens with.
  const next = fromAddress() ?? (location.hash ? null : example(FIRST.omino));
  if (next) change(next);
});

speak(firstLanguage());
drawing = fromAddress() ?? drawing;
drafts[drawing.grid] = drawing;
settle();
