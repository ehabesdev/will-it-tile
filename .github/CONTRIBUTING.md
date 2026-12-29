# Contributing

You don't have to write code to help.

**Found a wrong answer or a bug?** Press *Copy link* on the site and paste the link into a
[new issue](https://github.com/ehabesdev/will-it-tile/issues/new/choose). The link contains the shape, so anyone can see
exactly what you saw.

**Have an idea?** Please open an issue before you spend time on code.

English and Turkish are both fine. *Türkçe de yazabilirsin.*

## Changing the code

You need [Node.js](https://nodejs.org) 22.18 or later.

```sh
npm install
npm run typecheck
npm test
npm run build        # writes dist/index.html; open it in a browser
```

Three things should stay true:

- **One file, no network.** The finished page works offline and doesn't send anything anywhere.
- **Two languages.** Every text on the page exists in English and Turkish (`src/ui/texts.ts`). If you only speak one of
  them, say so in the pull request.
- **A checked engine.** After a change in `src/engine/`, compare the results with Craig S. Kaplan's lists. The comparison
  has to end with `mismatches: 0`.

  ```sh
  node scripts/fetch-kaplan.ts     # only once: downloads the lists to data/
  npm run verify
  npm run known                    # refreshes the stored results of the ready-made shapes
  ```

Contributions are published under the [MIT license](https://github.com/ehabesdev/will-it-tile/blob/main/LICENSE).
