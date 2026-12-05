import type { JsonValue } from "../record/types.js";

// Responsibility: what a system's `setup` gave back, checked once at the
// boundary it has to cross. The value reaches a step through the
// `setupResult` fixture, every `--concurrency` worker as JSON, and
// run.json, so only a JSON value can be kept. Boundary: shape only. Who
// calls `setup` is src/program/system.ts's, and who hands the value to a
// step is src/context/create-context.ts's.
//
// The check walks the value rather than comparing a JSON round trip,
// because a round trip hides where the mistake is: a `Date` becomes a
// string and a key whose value is `undefined` disappears, so the two
// values differ without saying which key. A walk names the path, which is
// what a project needs to fix its own `setup`.

/** What is not a JSON value, with the path from the top of what `setup`
 * gave back: `.customer.created`, `.orders[0]`, or `""` for the value
 * itself. `undefined` when every part of it is JSON. Pure. */
export function notJsonAt(value: unknown, path = "", seen: readonly object[] = []): string | undefined {
  if (value === null || typeof value === "boolean" || typeof value === "string") return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? undefined : path;
  if (typeof value !== "object") return path;
  // A value that holds itself has no JSON form at all, and the walk would
  // not end: the path of the part that closes the loop is the answer.
  if (seen.includes(value)) return path;
  const within = [...seen, value];
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const found = notJsonAt(item, `${path}[${index}]`, within);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  // A class instance, a Map, a Set, or anything else with a prototype of
  // its own is not a JSON object: `JSON.stringify` writes some of its own
  // and loses the rest, and nothing reads the value back.
  const prototype = Object.getPrototypeOf(value) as unknown;
  if (prototype !== Object.prototype && prototype !== null) return path;
  for (const [key, member] of Object.entries(value as Record<string, unknown>)) {
    const found = notJsonAt(member, `${path}${jsonPathStep(key)}`, within);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** A plain name reads as `.name`; anything else as `["the key"]`, so a
 * path stays one reading. Pure. */
function jsonPathStep(key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;
}

/** Why `setup`'s answer cannot be kept, as the system's
 * `program-start-failed` states it, or `undefined` when it can. Pure. */
export function setupResultProblem(value: unknown): string | undefined {
  const path = notJsonAt(value);
  if (path === undefined) return undefined;
  return `setup returned a value that is not JSON at ${path === "" ? "its top level" : path}`;
}

/** `value`, which `setupResult` hands a step, as the same value a
 * `--concurrency` worker reads: `setup` may give back an object it goes on
 * holding, and a step must not reach the one the system's own process has.
 * `value` is one `setupResultProblem` accepted. Pure. */
export function frozenSetupResult(value: JsonValue): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}
