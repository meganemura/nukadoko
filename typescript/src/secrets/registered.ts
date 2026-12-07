import type { SecretEntry, SecretSet } from "./types.js";

// Responsibility: the secrets a run learns while it runs, as opposed to the
// ones it loaded from env files before the first step (build-secret-set.ts).
// Two kinds arrive here (docs/spec.md "Environments and secrets"): a value a
// step registered with `secret(name, value)` (src/context/secret.ts), and the
// string value of an http.jsonl body field that `secrets.redactFields` names
// (fields.ts, src/context/http-log.ts). From the moment a value is added,
// every redaction in the process replaces it too: redact.ts adds these
// entries to whatever set its caller passed.
//
// Why a process-wide list and not a value threaded through the run: the set
// a surface redacts with is fixed when that surface is opened. The program
// log, the stderr diversion, a scenario's records, and a worker's notes each
// took a copy long before a step could learn a token, and threading a
// growing set through every one of them would change dozens of signatures
// to say one thing. One process runs one `nuka run` or `nuka do` at a time,
// and `startRunSecrets` empties the list when each one starts, so a value
// from an earlier invocation in the same process (a test file) is never
// kept.
//
// The list lives on `globalThis` under a registered symbol for the reason
// run-command.ts's scope does: the project's step files can import a second
// copy of this package, and its `secret()` must reach the list the running
// executor redacts with. The shape therefore stays this small.
//
// Boundary: this module only holds the list. It never decides what is a
// secret, never redacts, and never writes.

interface Registry {
  entries: SecretEntry[];
  fields: readonly string[];
  /** Told of each new entry. A `--concurrency` worker passes it to the
   * parent, whose program log and stderr redact it too. */
  listener: ((entry: SecretEntry) => void) | undefined;
}

const REGISTRY_KEY = Symbol.for("nukadoko.secrets.registered");

function registry(): Registry {
  const holder = globalThis as { [REGISTRY_KEY]?: Registry };
  holder[REGISTRY_KEY] ??= { entries: [], fields: [], listener: undefined };
  return holder[REGISTRY_KEY];
}

/** Executor-only: empties the list for a new invocation and keeps
 * `fields`, the config's `secrets.redactFields`. */
export function startRunSecrets(fields: readonly string[] = []): void {
  const held = registry();
  held.entries = [];
  held.fields = [...fields];
  held.listener = undefined;
}

/** Executor-only: tells `listener` of every entry added from now on. */
export function onRunSecret(listener: (entry: SecretEntry) => void): void {
  registry().listener = listener;
}

/** Every value registered since the invocation started, in order. */
export function registeredSecrets(): SecretSet {
  return registry().entries;
}

/** The body field names whose string values join the list. */
export function redactFields(): readonly string[] {
  return registry().fields;
}

/** Adds `entry` unless the same name already holds the same value, and
 * returns whether it was added. */
export function addRunSecret(entry: SecretEntry): boolean {
  const held = registry();
  if (held.entries.some((known) => known.name === entry.name && known.value === entry.value)) return false;
  held.entries = [...held.entries, { name: entry.name, value: entry.value }];
  held.listener?.({ name: entry.name, value: entry.value });
  return true;
}
