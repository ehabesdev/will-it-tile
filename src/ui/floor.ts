/** The floor: a picture of the arrangement found by the engine that can be zoomed and dragged. */
import { GRIDS, type GridName, pack } from '../engine/grid.ts';
import type { CoronaTile } from '../engine/heesch.ts';
import { cellsOf, type Placement, placeKey } from '../engine/neighbourhood.ts';
import type { Shape } from '../engine/shape.ts';
import type { Tiling } from '../engine/tiling.ts';
import { bounds, type Box, cellPolygon, fmt, middleOf, outline, type Point, shiftToPage, toPath } from './geometry.ts';
import { boxOf, type Floor, labelSpot, layFloor, type Tag, tagSpot, tilesIn } from './scene.ts';
import { face, gapMarks, glaze, type Glazed, offset, shadow, tone } from './tile.ts';

export type Picture =
  /** An empty floor. */
  | { kind: 'bare'; grid: GridName }
  /** Only the drawn cells: a shape in pieces or with holes. */
  | { kind: 'alone'; grid: GridName; cells: readonly number[]; gaps: readonly number[]; tag: string }
  | { kind: 'tiling'; shape: Shape; eye: number; tiling: Tiling; show: 'shape' | 'pattern' | 'floor' }
  /** There are `count` full rings, shown up to ring `shown`. `gaps`: the open places in the last ring, which can't be completed. */
  | { kind: 'rings'; shape: Shape; eye: number; tiles: readonly CoronaTile[]; count: number; shown: number; trying: boolean; gaps: readonly number[]; tag: string };

/** A tile to draw. `wait`: when it appears after the picture changes (0-1). */
interface Laid { at: Placement; look: string; eye: boolean; wait: number }

/** The expensive part of preparing a picture; not repeated while dragging or zooming. */
interface Scene { readonly tiles: readonly Glazed[]; readonly floor: Floor | null; readonly box: Box }

interface View { u: number; x: number; y: number; w: number; h: number }

const NOTHING: Box = { x: 0, y: 0, w: 0, h: 0 };
/** Font size and height of the label (pixels). */
const TAG_FONT = 15, TAG_HEIGHT = 32;
const between = (low: number, v: number, high: number): number => Math.min(high, Math.max(low, v));

/** The repeating pattern of grid lines. */
function guide(name: GridName): { w: number; h: number; d: string } {
  const grid = GRIDS[name], s = grid.step;
  const w = shiftToPage(name, s, 0)[0], h = (name === 'omino' ? shiftToPage(name, 0, 1) : shiftToPage(name, -s, 2 * s))[1];
  const lines = new Set<string>();
  for (let x = -7; x <= 7; x++) for (let y = -4; y <= 10; y++) {
    if (!grid.isCell(x, y)) continue;
    const p = cellPolygon(name, pack(x, y)), b = bounds(p);
    if (b.x > w || b.y > h || b.x + b.w < 0 || b.y + b.h < 0) continue;
    p.forEach((q, i) => lines.add(`M${[q, p[(i + 1) % p.length]].map(([u, v]) => `${fmt(u)} ${fmt(v)}`).sort().join('L')}`));
  }
  return { w, h, d: [...lines].join('') };
}

// The same conditions as in style.css.
/** A narrow or low screen: the board has fewer cells and the picture a smaller margin. */
export const phone = matchMedia('(max-width: 699px), (max-height: 480px)');
/** Two columns: the legend for the orientations lies on the floor, at the bottom left, instead of below it. */
const beside = matchMedia('(min-width: 700px), (min-width: 560px) and (max-height: 480px)');
/** Space left for that legend below the pattern (pixels). */
const POSES_HEIGHT = 36;

export class FloorView {
  private picture: Picture = { kind: 'bare', grid: 'omino' };
  private scene: Scene = { tiles: [], floor: null, box: NOTHING };
  private view: View = { u: 1, x: 0, y: 0, w: 0, h: 0 };
  private zoomed = 1;
  private pan: Point = [0, 0];
  /** The shift of the highlighted pattern. */
  private home = 0;
  /** The tiles drawn last; only new ones are animated. */
  private drawn = new Set<string>();
  /** Where the label goes, with the scale it was computed for; it sticks to the picture while dragging. */
  private tag: { u: number; spot: Tag | null } = { u: 0, spot: null };
  /** Where the number goes in each orientation. Expensive to compute, so it is kept for as long as the shape stays the same. */
  private spots = new WeakMap<Shape, Point[]>();
  private readonly svg: SVGSVGElement;

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    new ResizeObserver(() => {
      if (this.view.w === svg.clientWidth && this.view.h === svg.clientHeight) return;
      // The window has changed: the label's old place may now be outside.
      this.tag.u = 0;
      this.draw();
    }).observe(svg);
    this.listen();
  }

  show(picture: Picture, keepView = false): void {
    // A tiling goes on everywhere, the others are in one place: on a dragged floor, going from one to the other could leave the picture out of sight.
    if (!keepView || picture.kind !== this.picture.kind) this.reset();
    this.picture = picture;
    this.scene = this.prepare(picture);
    // The old pattern's shift may not be a repeat of the new tiling; keeping it would make tiles overlap.
    this.home = 0;
    this.draw(true, true);
  }

  fit(): void { this.reset(); this.draw(true); }

  private reset(): void { this.zoomed = 1; this.pan = [0, 0]; }

  zoom(factor: number, at?: Point): void {
    const next = between(0.2, this.zoomed * factor, 8), k = next / this.zoomed;
    const { w, h } = this.view, [cx, cy] = at ? [at[0] - w / 2, at[1] - (h - this.foot()) / 2] : [0, 0];
    this.zoomed = next;
    this.pan = [cx + (this.pan[0] - cx) * k, cy + (this.pan[1] - cy) * k];
    this.draw();
  }

  private listen(): void {
    const { svg } = this, fingers = new Map<number, Point>();
    const inside = (x: number, y: number): Point => { const r = svg.getBoundingClientRect(); return [x - r.left, y - r.top]; };
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.picture.kind === 'bare' || fingers.size > 1) return;
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      svg.setPointerCapture(e.pointerId);
      svg.classList.add('grabbed');
    });
    svg.addEventListener('pointermove', (e) => {
      const from = fingers.get(e.pointerId), other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      if (!from) return;
      const to: Point = [e.clientX, e.clientY], dx = to[0] - from[0], dy = to[1] - from[1];
      fingers.set(e.pointerId, to);
      if (other) {
        const apart = (p: Point): number => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1]));
        this.pan = [this.pan[0] + dx / 2, this.pan[1] + dy / 2];
        this.zoom(apart(to) / apart(from), inside((to[0] + other[0]) / 2, (to[1] + other[1]) / 2));
      } else {
        // On touch screens, moving one finger vertically scrolls the page (touch-action: pan-y).
        this.pan = [this.pan[0] + dx, this.pan[1] + (e.pointerType === 'touch' ? 0 : dy)];
        this.draw();
      }
    });
    for (const end of ['pointerup', 'pointercancel'] as const) svg.addEventListener(end, (e) => {
      fingers.delete(e.pointerId);
      if (!fingers.size) svg.classList.remove('grabbed');
    });
    // Pinching on a touchpad also arrives with ctrlKey; the plain wheel scrolls the page.
    svg.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      this.zoom(Math.exp(-e.deltaY / 300), inside(e.clientX, e.clientY));
    }, { passive: false });
  }

  private prepare(p: Picture): Scene {
    if (p.kind === 'bare') return { tiles: [], floor: null, box: NOTHING };
    if (p.kind === 'alone') return { tiles: [], floor: null, box: bounds(p.cells.flatMap((c) => cellPolygon(p.grid, c))) };
    const tiles = glaze(p.shape, p.eye), floor = p.kind === 'tiling' ? layFloor(p.shape, p.tiling) : null;
    const b = boxOf(p.shape, p.kind === 'tiling' ? floor!.group : p.tiles), m = p.kind === 'rings' && p.trying ? 1.6 : 0;
    return { tiles, floor, box: { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m } };
  }

  /** Space left for the legend of the orientations below the pattern (pixels). */
  private foot(): number { return this.picture.kind === 'tiling' && beside.matches ? POSES_HEIGHT : 0; }

  private look(): View {
    const { picture: p, scene: { box }, zoomed, pan } = this, w = this.svg.clientWidth, h = this.svg.clientHeight, wide = !phone.matches, free = h - this.foot();
    const room = (m: number): number => Math.min((w - 2 * m) / box.w, (free - 2 * m) / box.h);
    let u = wide ? 34 : 26;
    if (p.kind === 'tiling') u = Math.min((wide ? between(86, w * 0.11, 112) : Math.min(86, w * 0.19)) / Math.sqrt(p.shape.size), room(wide ? 34 : 16));
    else if (p.kind === 'rings') u = Math.min(room(p.gaps.length ? (wide ? 40 : 34) : wide ? 22 : 12), wide ? 56 : 40);
    else if (p.kind === 'alone') u = Math.min(room(wide ? 60 : 40), wide ? 56 : 40);
    u *= zoomed;
    return { u, w, h, x: w / 2 + pan[0] - (box.x + box.w / 2) * u, y: free / 2 + pan[1] - (box.y + box.h / 2) * u };
  }

  /** The window in page coordinates. */
  private window(): Box {
    const { u, x, y, w, h } = this.view;
    return { x: -x / u, y: -y / u, w: w / u, h: h / u };
  }

  /** The repeat of box `b` that is nearest to the middle. */
  private nearest(shape: Shape, floor: Floor, b: Box): number {
    const w = this.window(), [v, q] = floor.periods, [vx, vy] = offset(shape, v), [qx, qy] = offset(shape, q), det = vx * qy - vy * qx;
    const cx = w.x + w.w / 2 - b.x - b.w / 2, cy = w.y + (w.h - this.foot() / this.view.u) / 2 - b.y - b.h / 2;
    return Math.round((cx * qy - cy * qx) / det) * v + Math.round((vx * cy - vy * cx) / det) * q;
  }

  /** Is the highlighted pattern inside the window? */
  private inside(shape: Shape): boolean {
    const w = this.window(), b = this.scene.box, [x, y] = offset(shape, this.home);
    return b.x + x > w.x && b.y + y > w.y && b.x + x + b.w < w.x + w.w && b.y + y + b.h < w.y + w.h;
  }

  /** The tiles in the picture, in drawing order. */
  private laid(p: Picture, arriving: boolean): Laid[] {
    if (p.kind === 'rings') {
      const first = Math.min(...p.tiles.filter((t) => t.level <= p.shown && !this.drawn.has(`ring-${t.level}:${placeKey(t.orientation, t.shift)}`)).map((t) => t.level));
      return p.tiles.filter((t) => t.level <= p.shown).map((t) => ({ at: t, look: `ring-${t.level}`, eye: t.level === 0, wait: 0.3 * (t.level - first) }));
    }
    if (p.kind !== 'tiling') return [];
    const { shape } = p, { tiles } = this.scene, floor = this.scene.floor!, v = this.view, far = Math.hypot(v.w, v.h);
    // While dragging, a single tile stays under the finger, but the highlighted pattern hands over to one of its repeats once it leaves the window.
    if (arriving || (p.show !== 'shape' && !this.inside(shape))) this.home = this.nearest(shape, floor, p.show === 'shape' ? boxOf(shape, floor.group.slice(0, 1)) : this.scene.box);
    const group = floor.group.map((t) => ({ ...t, shift: t.shift + this.home })), own = new Set(group.map((t) => placeKey(t.orientation, t.shift)));
    const lay = (at: Placement, faint = false): Laid => {
      const [dx, dy] = offset(shape, at.shift), [x, y] = tiles[at.orientation].middle;
      // The tiles are laid starting from the top left corner.
      return { at, look: `${tiles[at.orientation].stance}${faint ? ' faint' : ''}`, eye: true, wait: between(0, Math.hypot((x + dx) * v.u + v.x, (y + dy) * v.u + v.y) / far, 1) };
    };
    if (p.show === 'shape') return [lay(group[0])];
    const rest = tilesIn(shape, floor, this.window()).filter((t) => !own.has(placeKey(t.orientation, t.shift)));
    return [...rest.map((t) => lay(t, p.show === 'pattern')), ...group.map((t) => lay(t))];
  }

  /** `arriving`: the picture is being laid out anew; otherwise it is only dragged or zoomed. */
  private draw(arriving = false, animate = false): void {
    if (arriving) this.tag.u = 0;
    const p = this.picture, v = this.view = this.look();
    if (!v.w || !v.h) return;
    const px = (n: number): string => fmt(n / v.u), at = `translate(${fmt(v.x)} ${fmt(v.y)}) scale(${fmt(v.u)})`;
    const { tiles, floor } = this.scene, before = this.drawn, laid = this.laid(p, arriving);
    let defs = tiles.map((t, i) => `<g id="tile-${i}">${shadow(t.loops)}${face(t.loops)}</g><g id="eyed-${i}">${shadow(t.loops)}${face(t.loops, t.eye, t.mirrored)}</g>`).join('');
    let under = '', over = '';
    this.drawn = new Set();
    const body = p.kind === 'bare' || p.kind === 'alone' ? '' : laid.map(({ at: t, look, eye, wait }) => {
      const [dx, dy] = offset(p.shape, t.shift), [mx, my] = tiles[t.orientation].middle, key = `${look}:${placeKey(t.orientation, t.shift)}`;
      const fresh = animate && !before.has(key);
      this.drawn.add(key);
      return `<use href="#${eye ? 'eyed' : 'tile'}-${t.orientation}" x="${fmt(dx)}" y="${fmt(dy)}" class="${fresh ? 'laying ' : ''}${look}" style="--tone:${tone(mx + dx, my + dy)}${fresh ? `;--wait:${Math.round(300 * wait)}ms` : ''}"/>`;
    }).join('');

    if (p.kind === 'alone') {
      const loops = outline(GRIDS[p.grid], p.cells);
      over = `<g class="ring-0">${shadow(loops)}${face(loops)}</g>${this.marks(p.grid, p.tag, p.gaps, p.cells)}`;
    } else if (p.kind === 'tiling' && p.show === 'pattern') {
      const d = toPath(outline(p.shape.grid, floor!.group.flatMap((t) => cellsOf(p.shape, t))), 0.2), [hx, hy] = offset(p.shape, this.home);
      over = `<g transform="translate(${fmt(hx)} ${fmt(hy)})"><path class="halo" d="${d}" stroke-width="${px(9)}"/><path class="border" d="${d}" stroke-width="${px(4)}"/></g>`;
    } else if (p.kind === 'rings') {
      const cells = laid.flatMap((t) => cellsOf(p.shape, t.at)), { grid } = p.shape;
      if (p.trying && p.shown === p.count) {
        const d = toPath(outline(grid, cells), 0.2), all = 'x="-200" y="-200" width="400" height="400"';
        defs += `<mask id="band" maskUnits="userSpaceOnUse" ${all}><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="4.2" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/></mask>`;
        under = `<g class="breathing"><rect mask="url(#band)" ${all} fill="url(#guide-strong)"/></g>`;
      }
      const numbers = this.ringNumbers(p.shape, p.tiles, p.count, p.shown);
      over = p.shown > p.count ? `<g${animate ? ' class="late"' : ''}>${this.marks(grid.name, p.tag, p.gaps, cells, numbers.taken)}</g>${numbers.svg}` : numbers.svg;
    }

    const name = p.kind === 'bare' || p.kind === 'alone' ? p.grid : p.shape.grid.name, g = guide(name), w = this.window(), looks = ['faint', 'strong'];
    defs += looks.map((k) => `<pattern id="guide-${k}" width="${fmt(g.w)}" height="${fmt(g.h)}" patternUnits="userSpaceOnUse"><path class="guide-${k}" d="${g.d}" stroke-width="${px(1)}"/></pattern>`).join('');
    this.svg.setAttribute('viewBox', `0 0 ${v.w} ${v.h}`);
    this.svg.innerHTML = `<defs>${defs}</defs><g transform="${at}"><rect x="${fmt(w.x)}" y="${fmt(w.y)}" width="${fmt(w.w)}" height="${fmt(w.h)}" fill="url(#guide-faint)"/>${under}</g><g class="picture" transform="${at}">${body}${over}</g>`;
  }

  /** The red places, and a label that points at one of them from outside the tiles. `taken`: other points the label must not cover. */
  private marks(grid: GridName, text: string, marked: readonly number[], filled: readonly number[], taken: readonly Point[] = []): string {
    if (!marked.length) return '';
    const { u } = this.view, middle = (c: number): Point => middleOf(cellPolygon(grid, c)), w = (text.length * TAG_FONT * 0.53 + 22) / u, h = TAG_HEIGHT / u;
    if (this.tag.u !== u) {
      const red = marked.map(middle), few = red.length > 10 ? red.filter((_, i) => i % Math.ceil(red.length / 10) === 0) : red;
      const seen = this.window(), m = 8 / u, view = { x: seen.x + m, y: seen.y + m, w: seen.w - 2 * m, h: seen.h - 2 * m };
      this.tag = { u, spot: tagSpot(few, [...filled.map(middle), ...red, ...taken], w, h, view, [150 / u, 56 / u], [...red, ...taken]) };
    }
    const { spot } = this.tag, red = gapMarks(grid, marked);
    if (!spot) return red;
    const { from: [x, y], box: b } = spot, cx = b.x + b.w / 2, cy = b.y + b.h / 2, n = (v: number): string => fmt(v / u);
    const line = `M${fmt(x)} ${fmt(y)}L${fmt(cx)} ${fmt(cy)}`;
    return `<path class="halo" d="${line}" stroke-width="${n(6)}"/><path class="lead" d="${line}" stroke-width="${n(2.5)}"/><circle class="pin" cx="${fmt(x)}" cy="${fmt(y)}" r="${n(4.5)}"/>${red}`
      + `<g class="tag"><rect class="plate" x="${fmt(b.x)}" y="${fmt(b.y)}" width="${fmt(b.w)}" height="${fmt(b.h)}" rx="${n(6)}" stroke-width="${n(1.5)}"/><text x="${fmt(cx)}" y="${fmt(cy + 0.5 / u)}" font-size="${n(TAG_FONT)}">${text}</text></g>`;
  }

  /** Ring numbers, lined up from the inside out in the direction that keeps them furthest apart. `taken`: the places the numbers cover. */
  private ringNumbers(shape: Shape, tiles: readonly CoronaTile[], count: number, shown: number): { svg: string; taken: Point[] } {
    let spots = this.spots.get(shape);
    if (!spots) this.spots.set(shape, spots = this.scene.tiles.map((t) => labelSpot(t.loops[0])));
    const spot = (t: Placement): Point => { const [dx, dy] = offset(shape, t.shift), [x, y] = spots[t.orientation]; return [x + dx, y + dy]; };
    // On small tiles a number would be unreadable; a badge of fixed size goes on top instead.
    const { u } = this.view, small = u < 17, size = small ? 14 / u : between(0.82, 17 / u, 1.08), clear = small ? 23 / u : 1.2, radius = 10.5 / u;
    const centre = spot({ orientation: 0, shift: 0 }), own = shape.orientations[0].cells.map((c) => middleOf(cellPolygon(shape.grid.name, c)));
    /** The cells of the visitor's own tile that the badge would hide. */
    const hidden = ([x, y]: Point): number => (small ? own.filter((p) => Math.hypot(p[0] - x, p[1] - y) < radius + 0.4).length : 0);
    const rings = Array.from({ length: count }, (_, i) => tiles.filter((t) => t.level === i + 1).map((t) => { const at = spot(t); return { at, cost: 1.5 * hidden(at) }; }));
    let best = -Infinity, row: Point[] = [];
    for (let a = -90; a <= 90; a += 6) {
      const dx = Math.cos((a * Math.PI) / 180), dy = Math.sin((a * Math.PI) / 180);
      const line: Point[] = [];
      let far = 0;
      for (const ring of rings) {
        let near = Infinity, at = centre;
        for (const { at: q, cost } of ring) {
          const x = q[0] - centre[0], y = q[1] - centre[1], off = Math.abs(x * dy - y * dx) + (x * dx + y * dy < 0 ? 99 : 0) + cost;
          if (off < near && !line.some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < clear)) { near = off; at = q; }
        }
        far = Math.max(far, near);
        line.push(at);
      }
      // How far out they get; the numbers must not go back.
      const along = [centre, ...line].map(([x, y]) => x * dx + y * dy), apart = Math.min(...line.map((_, i) => along[i + 1] - along[i]));
      const score = Math.min(apart, 3.4) - 0.8 * far;
      if (score > best) { best = score; row = line; }
    }
    const seen = row.slice(0, shown), rim = small ? Math.max(0, radius - 0.3) : 0;
    const svg = seen.map(([x, y], i) => `<g class="ring-number ring-${i + 1}">${small ? `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(radius)}" stroke-width="${fmt(1.5 / u)}"/>` : ''}<text x="${fmt(x)}" y="${fmt(y + 0.03)}" font-size="${fmt(size)}">${i + 1}</text></g>`).join('');
    // A badge can stick out of its tile; the label should stay away from its rim as well as its middle.
    const around = rim ? Array.from({ length: 8 }, (_, i): Point => [rim * Math.cos((i * Math.PI) / 4), rim * Math.sin((i * Math.PI) / 4)]) : [];
    return { svg, taken: seen.flatMap(([x, y]): Point[] => [[x, y], ...around.map(([dx, dy]): Point => [x + dx, y + dy])]) };
  }

  /** The visible picture as an SVG that works on its own, with its colours written into it. */
  standalone(): { svg: string; width: number; height: number } {
    const { w: width, h: height } = this.view, NS = 'http://www.w3.org/2000/svg';
    const holder = document.createElement('div');
    holder.style.cssText = 'position:absolute;visibility:hidden';
    holder.innerHTML = `<svg xmlns="${NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect class="ground" width="${width}" height="${height}"/>${this.svg.querySelector('.picture')!.outerHTML}</svg>`;
    document.body.append(holder);
    for (const use of holder.querySelectorAll('use')) {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', use.getAttribute('class')!);
      g.setAttribute('style', use.getAttribute('style')!);
      g.setAttribute('transform', `translate(${use.getAttribute('x')} ${use.getAttribute('y')})`);
      g.innerHTML = this.svg.querySelector(use.getAttribute('href')!)!.innerHTML;
      use.replaceWith(g);
    }
    // Read everything first, then write; otherwise every write forces the styles to be computed again.
    const looks = [...holder.querySelectorAll('rect, path, circle, text')].map((e) => {
      const c = getComputedStyle(e), look: Record<string, string> = { fill: c.fill, stroke: c.stroke };
      if (c.fillOpacity !== '1') look['fill-opacity'] = c.fillOpacity;
      if (c.stroke !== 'none') Object.assign(look, { 'stroke-width': c.strokeWidth, 'stroke-linejoin': c.strokeLinejoin, 'stroke-linecap': c.strokeLinecap });
      if (e.tagName === 'text') Object.assign(look, { 'font-family': 'sans-serif', 'font-weight': c.fontWeight, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      return [e, look] as const;
    });
    const faint = [...holder.querySelectorAll('.faint')].map((e) => [e, { opacity: getComputedStyle(e).getPropertyValue('--faint') }] as const);
    for (const [e, look] of [...looks, ...faint]) for (const [k, value] of Object.entries(look)) e.setAttribute(k, value);
    for (const e of holder.querySelectorAll('[class]')) { e.removeAttribute('class'); e.removeAttribute('style'); }
    const svg = holder.innerHTML;
    holder.remove();
    return { svg, width, height };
  }
}
