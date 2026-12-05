// Responsibility: make `process.exit` throw in a test worker before each test
// file, as Vitest does for the first file a worker runs. Boundary: the
// setup file of the `shared` project in vitest.config.ts, nothing else.
//
// Vitest replaces `process.exit` with a function that throws once, when a
// worker starts its module runner, and puts the real one back after every
// file. With isolation on, each file gets a worker of its own, so every
// file sees the throwing one. With isolation off, a worker runs file after
// file, and from the second one on a step that calls `process.exit` in
// process (the crash-process fixture, for one) ends the worker and loses
// that file's results.
process.exit = ((code: unknown = process.exitCode ?? 0) => {
  throw new Error(`process.exit unexpectedly called with "${String(code)}"`);
}) as typeof process.exit;
