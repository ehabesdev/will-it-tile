<div align="center">

# Will It Tile?

### Draw a shape. Can its copies cover a floor with no gaps?

[![Site](https://github.com/ehabesdev/will-it-tile/actions/workflows/site.yml/badge.svg)](https://github.com/ehabesdev/will-it-tile/actions/workflows/site.yml)
[![Release](https://img.shields.io/github/v/release/ehabesdev/will-it-tile?color=2144a2)](https://github.com/ehabesdev/will-it-tile/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-27928f)](LICENSE)
[![Views](https://hits.sh/github.com/ehabesdev/will-it-tile.svg?label=views&color=6c4577)](https://hits.sh/github.com/ehabesdev/will-it-tile/)

**[Open the site](https://ehabesdev.github.io/will-it-tile/)** · [Download](https://github.com/ehabesdev/will-it-tile/releases/latest) · [Türkçe](README.tr.md)

<a href="https://ehabesdev.github.io/will-it-tile/"><img src="docs/demo.en.gif" width="900" alt="A shape is painted hexagon by hexagon. The answer is yes until the seventh hexagon turns it into no. Rings of copies are then laid around the shape, and the fourth ring leaves a spot open."></a>

</div>

Paint a few squares, hexagons or triangles. The site tells you whether copies of your shape can cover an endless floor,
and draws the reason. Copies may be turned and flipped over.

## Two answers, two pictures

| Yes, they can | No, they can't |
| :---: | :---: |
| <img src="docs/yes.gif" width="390" alt="Two duck-shaped tiles form a pattern that repeats until the whole floor is covered."> | <img src="docs/no.en.gif" width="390" alt="Four rings of copies are laid around a seahorse-shaped tile; the fifth ring leaves spots open."> |
| A small pattern repeats in every direction.<br>Keep laying it and the floor fills up. | Copies fit around the shape ring by ring,<br>until a ring can't be closed. This one gets four. |

The number of full rings is the shape's **Heesch number**. The highest one known is 6. Is there a shape that reaches 7 and
still can't cover the floor? Nobody knows.

## Try one

Click a shape to open it on the site. Then add or remove a cell: a single one can change the answer.

<table>
<tr>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#s=l.v.e.e.v"><img src="docs/shapes/castle.png" width="112" alt="Castle"><br>Castle</a><br><sub>2-tile pattern</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#s=1.7.4.6.2.2"><img src="docs/shapes/snake.png" width="112" alt="Snake"><br>Snake</a><br><sub>8-tile pattern</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#t=r1.v.c"><img src="docs/shapes/camel.png" width="112" alt="Camel"><br>Camel</a><br><sub>12-tile pattern</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#s=m1.v3.v3.u1.s.8"><img src="docs/shapes/heart.png" width="112" alt="Heart"><br>Heart</a><br><sub>1 ring</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#h=s.i.1"><img src="docs/shapes/caterpillar.png" width="112" alt="Caterpillar"><br>Caterpillar</a><br><sub>2 rings</sub></td>
<td align="center"><a href="https://ehabesdev.github.io/will-it-tile/#t=07.s1.m"><img src="docs/shapes/dinosaur.png" width="112" alt="Dinosaur"><br>Dinosaur</a><br><sub>3 rings</sub></td>
</tr>
</table>

## Features

- **Private.** Everything is computed in your browser. What you draw is never sent anywhere.
- **Works offline.** The whole site is a single HTML file. [Download it](https://github.com/ehabesdev/will-it-tile/releases/latest) and double-click.
- **Easy to share.** Save the picture as PNG or SVG, or copy a link that opens your drawing.
- **For everyone.** English and Turkish, phone to desktop, light and dark, mouse, touch or keyboard.

## How it decides

```mermaid
flowchart TB
    shape(["Your shape"]) --> pattern{{"Does a small group of copies repeat?"}}
    pattern -- "yes" --> tiles(["YES<br>the pattern is the proof"])
    pattern -- "not found" --> ring{{"Can one more full ring be laid?"}}
    ring -- "yes, so try<br>larger groups" --> pattern
    ring -- "no" --> finite(["NO<br>the full rings are counted"])
```

Two searches take turns. If a group of copies repeats, the answer is *yes*. A shape that covers the floor can be
surrounded by any number of rings, so the first ring that can't be completed means *no*.

To show that a ring can't be completed, the engine turns the question into a logic problem and lets the SAT solver
[CaDiCaL](https://github.com/arminbiere/cadical) rule out every arrangement.

## Can you trust a "no"?

A *yes* proves itself: the pattern is right there on the screen. A *no* says that nothing works, so it was put to the
test. All shapes without holes in these sizes were computed and compared with the results that Craig S. Kaplan published:

| Size | Shapes computed | On Kaplan's lists | Disagreements |
| --- | ---: | ---: | ---: |
| up to 10 squares, 8 hexagons, 12 triangles | 13,217 | 3,943 | **0** |
| 11 squares, 9 hexagons, 13 triangles | 31,384 | 355 | **0** |

On top of that, every finished pattern and ring is checked again by separate geometry code before you see the answer. What
remains is trust in CaDiCaL itself.

<details>
<summary>More about the comparison</summary>
<br>

The lists for the first row contain every shape that can't cover the floor. For the second row Kaplan published only the
toughest ones, plus the totals in his paper.

One of those totals differs. For 13 triangles, 4,380 shapes don't get a single full ring here; the paper says 4,360. The
numbers in that row of the paper add up to 6,270, although the row itself gives a total of 6,290, which is what the
numbers here add up to.

To repeat the comparison:

```sh
node scripts/fetch-kaplan.ts     # downloads the lists to data/
npm run verify                   # first row
npm run verify -- --wide         # second row
npm run verify -- --wide 2       # the same, but gentle on the computer: two jobs at a time
```

</details>

## Architecture

TypeScript without a framework, a single runtime dependency (the solver), and a build that packs everything into one file.

```mermaid
flowchart TB
    subgraph page["Page (src/ui)"]
        direction LR
        board["Drawing board"] --> state["State and texts"] --> floor["Floor picture"]
    end
    subgraph worker["Web Worker (src/worker.ts)"]
        direction LR
        solver["CaDiCaL<br>(WebAssembly)"] <--> engine["Engine (src/engine)<br>patterns and rings"] --> check["Geometry check"]
    end
    page -- "cells" --> worker
    worker -- "answer" --> page
```

| Folder | What it does |
| --- | --- |
| `src/engine/` | Grids, pattern search, ring search and the checks. It knows nothing about the page. |
| `src/ui/` | Drawing board, floor picture, texts in both languages |
| `src/worker.ts` | Runs the engine in the background, so the page never freezes |
| `scripts/` | The build, the stored results of the ready-made shapes, the big comparison |
| `test/` | Tests for the engine, the stored results and the page logic |

Every push is type-checked, tested and built by [GitHub Actions](.github/workflows/site.yml). The site is published only if
all of that succeeds.

## Development

You need [Node.js](https://nodejs.org) 22.18 or later.

```sh
git clone https://github.com/ehabesdev/will-it-tile.git
cd will-it-tile
npm install
npm test             # quick tests
npm run build        # writes dist/index.html; open it in a browser
```

If you change the engine or the ready-made shapes, run `npm run known` to refresh the stored results.

## Limits

- A computation stops after two minutes. You can then start a longer one, up to twenty.
- It tries patterns of up to 24 tiles and up to 6 rings. If that isn't enough, the site says that it could not decide.

## Credits

- Craig S. Kaplan, *Heesch Numbers of Unmarked Polyforms* ([paper](https://arxiv.org/abs/2105.09438),
  [data](https://cs.uwaterloo.ca/~csk/heesch/)): the idea of using a SAT solver, the comparison lists and the ready-made
  shapes with many rings
- [CaDiCaL](https://github.com/arminbiere/cadical) and [cadical-wasm](https://github.com/dgreensp/cadical-wasm) (MIT)
- [Proza Libre](https://github.com/jasperdewaard/Proza-Libre) typeface (OFL)

## License

[MIT](LICENSE) © 2026 ehabesdev
