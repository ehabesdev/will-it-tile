/**
 * Builds the site as a single file: dist/index.html.
 *
 * Styles, script, worker and the WebAssembly code of the SAT solver are all embedded. The same file works
 * from a server or when it is downloaded and double-clicked, and it requests nothing from the network.
 */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build, type BuildOptions, type Plugin } from 'esbuild';
import { SITE } from '../src/ui/code.ts';
import { TEXTS } from '../src/ui/texts.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string): Promise<string> => readFile(root + path, 'utf8');

async function bundle(options: BuildOptions): Promise<string> {
  const { outputFiles } = await build({
    absWorkingDir: root, bundle: true, minify: true, write: false, charset: 'utf8', legalComments: 'none',
    target: ['chrome100', 'edge100', 'firefox100', 'safari15.4'], logLevel: 'warning', ...options,
  });
  return outputFiles![0].text;
}

// Chrome and Edge don't run module workers on a page opened from disk, so the worker is a classic script.
// The solver's loader uses `await` and `import.meta` at the top level; the bundle is therefore wrapped in an
// async function. (The `node:module` line is only reached in Node.)
const worker = await bundle({
  entryPoints: ['src/worker.ts'], format: 'esm', external: ['node:*'], loader: { '.wasm': 'binary' },
  define: { 'import.meta.url': '""' }, banner: { js: '(async()=>{' }, footer: { js: '})();' },
});

/** A module without a file on disk: the bundled code of the worker. */
const workerCode: Plugin = {
  name: 'worker-code',
  setup(b) {
    b.onResolve({ filter: /^worker-code$/ }, ({ path }) => ({ path, namespace: 'made' }));
    b.onLoad({ filter: /.*/, namespace: 'made' }, () => ({ contents: worker, loader: 'text' }));
  },
};
const script = await bundle({ entryPoints: ['src/ui/main.ts'], format: 'iife', plugins: [workerCode] });
const style = await bundle({ entryPoints: ['src/ui/style.css'], loader: { '.woff2': 'dataurl' } });

const licences = await Promise.all(['node_modules/cadical-wasm/LICENSE', 'src/ui/font/OFL.txt'].map(read));
const { page } = TEXTS.en;
const say = (name: string): string => {
  if (!(name in page)) throw new Error(`Unknown text: ${name}`);
  return page[name as keyof typeof page];
};
const parts: Record<string, string> = {
  title: page.title,
  description: page.description,
  site: SITE,
  // The HTML parser sees </script> and <!-- even inside the script.
  script: script.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--'),
  style,
  licences: licences.join('\n').replace(/--/g, '- -'),
};
const html = (await read('src/ui/index.html'))
  // The English texts are written into the page up front, so they can be read even before the script runs.
  .replace(/data-t="(\w+)"([^>]*)>/g, (all, name: string) => all + say(name))
  .replace(/data-label="(\w+)"/g, (all, name: string) => `${all} aria-label="${say(name)}"`)
  .replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    if (!(name in parts)) throw new Error(`Unknown placeholder: ${name}`);
    return parts[name];
  });
await mkdir(`${root}dist`, { recursive: true });
await writeFile(`${root}dist/index.html`, html);
// The page itself never loads this; it is the picture shown when the link is shared.
await copyFile(`${root}docs/preview.png`, `${root}dist/preview.png`);
console.log(`dist/index.html: ${Math.round(Buffer.byteLength(html) / 1024)} KB`);
