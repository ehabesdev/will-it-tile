declare module '*.wasm' {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}
declare module 'worker-code' {
  /** Source code of the worker, bundled during the build (see scripts/build.ts). */
  const code: string;
  export default code;
}
