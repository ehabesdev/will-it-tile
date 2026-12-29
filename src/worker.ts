/** The worker: runs the engine in a separate thread, so that the page doesn't freeze. */
import { createModule } from 'cadical-wasm';
import wasm from 'cadical-wasm/cadical.wasm';
import { answer } from './answer.ts';
import { GRIDS } from './engine/grid.ts';
import { makeShape } from './engine/shape.ts';
import type { Question, Reply } from './messages.ts';

/**
 * The WASM file is embedded in the worker; nothing else is loaded from the network or the disk. `async`, because in
 * browsers that switch WebAssembly off (such as Lockdown Mode on an iPhone) the error has to reach the page too.
 */
async function load() {
  const code = await WebAssembly.compile(wasm);
  return createModule({
    instantiateWasm(imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance) => void) {
      // Has to happen right here: the loader swallows a later error (such as too little memory), and no answer would ever come.
      done(new WebAssembly.Instance(code, imports));
      return {};
    },
  });
}
const ready = load();

const send = (r: Reply): void => postMessage(r);

self.onmessage = async (e: MessageEvent<Question>): Promise<void> => {
  const { id, grid, cells, timeLimitMs } = e.data;
  try {
    // The engine's time limit uses the same clock; performance.now() stands still while a phone sleeps.
    const mod = await ready, start = Date.now(), shape = makeShape(GRIDS[grid], cells);
    const found = answer(shape, mod, { timeLimitMs }, (attempt, rings) => send({ id, kind: 'progress', attempt, rings }));
    send({ id, ...found, ms: Date.now() - start });
  } catch (err) {
    send({ id, kind: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
