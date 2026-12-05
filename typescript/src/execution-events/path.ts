import type { CountRange } from "./count.js";
import { EVENT_KINDS, EXTENSION_PREFIX, flagOf, requestOf, type EventKindName, type ReadableLine, type ServedRequest } from "./format.js";
import { createTraceTally, spansOf, type FileState, type TallyInputs, type TraceGap } from "./tally.js";
import { markOf, NO_MARKED_TABLES, type MarkedHolds, type SystemTables } from "./tables.js";

// Responsibility: a step's coarse execution path, what one trace's lines
// say the program did, counted by what each line did and no finer: a
// write by table and op, a job by name and phase, a served request by
// route and status. And the range a count of one entry lies in on a path,
// by the gaps the trace leaves open. Pure. Boundary: which lines are the
// trace's, and reading them, are the caller's (src/context/events-file.ts
// folds every line of a system's file when the system stops); pairing two
// paths and saying what changed is src/run/path-view.ts's.
//
// PATH_KINDS is the one table of what a path keeps. Its order is the
// order a reader ranks a difference by: what persists outside the
// process first, then the route through it. A new kind is a row.
//
// Each service of the system writes its own file, and a step's trace runs
// across all of them, so every entry and every request names the service
// whose file held its lines: a write to one service's database is not the
// same entry as a write to another's, and a request a service passed on
// counts where it was served. A key with no service is one a record
// written before a system could hold several services holds.
//
// A path leaves out what is too fine or too noisy to compare across two
// runs of one criterion: a database read (a query count moves with every
// cache), a `tx` line, a row's ids, and an actor. `pathKeyOf` is the one
// place that decides whether a line is in a path. A write to a table the
// program's tables list marks as bookkeeping or infrastructure stays in
// it, since the path is what the program did and another reader of that
// table, such as a guard that turns a flag off, may depend on it: its
// entry carries what the table holds, and a reader ranks it below the
// rest (src/run/path-view.ts).
//
// A count on a path is a range, as a count claim's is (count.ts). The
// lines that may be any line (`maybe`) raise only its upper bound, and a
// trace that is not whole has none. Two facts of the format narrow that.
// The step's own requests are written inside first, so under
// `jobs-pending` alone every request line is in and a request count stays
// bounded. And a step that sent the system nothing and has no line has an
// exact empty path, since no trace of a step carries work it did not
// send.
//
// A writer's own kind (`x_decision`) is in a path too, after the format's
// kinds, counted by its kind and by the fields the project names
// (`OwnFields`), each read at a dotted path (`x_result.features`), and
// by nothing else. The format says a reader decides nothing on a writer's
// own field, and a writer may put an id or a time in one, which would
// make every run differ from the last: so a field counts only once the
// project names it, as an intent row does (src/run/intent.ts), and a kind
// no one names is counted by its kind alone. A named value is redacted as
// every value the run keeps is, since a writer's field may carry anything.
//
// An outgoing call's origin on loopback (`localhost`, `127.0.0.1`,
// `[::1]`) is kept without its port (`pathOrigin`). A test run starts the
// services it calls on free ports, so the same call reaches another port on
// every run and in every system, and a key with the port would make two runs
// of one criterion differ by nothing the program decided. Any other origin
// keeps its port, since there a port names a different service. An intent
// row's `origin` term reads the same way (src/run/intent.ts), so a row
// aims at the call whichever port it was written with.

/** What a path keeps of one kind. */
interface PathKindSpec<K extends EventKindName> {
  /** The fields of the kind's lines an entry is counted by. */
  readonly fields: readonly (keyof (typeof EVENT_KINDS)[K] & string)[];
  /** `count` compares how many lines; `seen` compares whether any line
   * did. */
  readonly compare: "count" | "seen";
  /** A db read is not in a path. */
  readonly writesOnly?: true;
  /** In a pair of environments whose conditions differ in one, a
   * difference of this kind is the switch the pair was made to compare,
   * and is named in the pair's heading, not among what changed. */
  readonly conditionPremise?: true;
}

export const PATH_KINDS = {
  error: { fields: ["class", "handled"], compare: "count" },
  db: { fields: ["table", "op"], compare: "count", writesOnly: true },
  http: { fields: ["method", "origin", "path", "status"], compare: "count" },
  job: { fields: ["name", "phase"], compare: "count" },
  request: { fields: ["method", "route", "status"], compare: "count" },
  flag: { fields: ["name", "side"], compare: "seen", conditionPremise: true },
} as const satisfies { readonly [K in EventKindName]?: PathKindSpec<K> };

export type PathKind = keyof typeof PATH_KINDS;

/** A writer's own kind: a name with the format's extension prefix. */
export type OwnKind = `x_${string}`;

/** Whether a kind is a writer's own. */
export function isOwnKind(kind: string): kind is OwnKind {
  return kind.startsWith(EXTENSION_PREFIX) && kind.length > EXTENSION_PREFIX.length;
}

/** For each writer's own kind, the fields a path counts it by, each a
 * dotted path into the line, every segment of which starts with `x_` at
 * the top. A kind absent is counted by its kind alone. */
export type OwnFields = ReadonlyMap<string, readonly string[]>;

export const NO_OWN_FIELDS: OwnFields = new Map();

/** How a path reads a writer's own kinds: the fields it counts each by,
 * and how a value is redacted before it is kept. */
export interface OwnReading {
  readonly fields: OwnFields;
  readonly redact: (value: unknown) => unknown;
}

const NO_OWN_READING: OwnReading = { fields: NO_OWN_FIELDS, redact: (value) => value };

/** One entry of a writer's own kind: the kind, the service whose file the
 * line was in, and each counted field's value at its dotted path, `null`
 * where the line has none. */
export type OwnKey = { readonly kind: OwnKind; readonly service?: string } & { readonly [field: `x_${string}`]: unknown };

/** The value at a dotted path of a JSON object, `undefined` where it has
 * none. */
export function valueAt(object: Readonly<Record<string, unknown>>, field: string): unknown {
  let value: unknown = object;
  for (const segment of field.split(".")) {
    if (value === null || typeof value !== "object" || Array.isArray(value) || !Object.hasOwn(value, segment)) return undefined;
    value = (value as Readonly<Record<string, unknown>>)[segment];
  }
  return value;
}

/** The fields of a key, the format's kinds' in PATH_KINDS order, a
 * writer's own in its key's order: each starts with `x_`, so an entry's
 * count, or a difference's ranges, is never one. */
export function keyFields(key: PathKey): readonly string[] {
  if (isOwnKind(key.kind)) return Object.keys(key).filter((field) => field.startsWith(EXTENSION_PREFIX));
  return PATH_KINDS[key.kind as PathKind].fields;
}

/** PATH_KINDS in its order: the rank of a difference. */
export const PATH_KIND_ORDER = Object.keys(PATH_KINDS) as readonly PathKind[];

/** A field's value, by the type the format gives it. */
type FieldValue<S> =
  | (S extends { readonly type: "string" } ? string : S extends { readonly type: "integer" | "number" } ? number : S extends { readonly type: "boolean" } ? boolean : never)
  | (S extends { readonly nullable: true } ? null : never);

type KeyOf<K extends PathKind> = { readonly kind: K; readonly service?: string } & {
  readonly [F in (typeof PATH_KINDS)[K]["fields"][number]]: F extends keyof (typeof EVENT_KINDS)[K] ? FieldValue<(typeof EVENT_KINDS)[K][F]> : never;
};

/** One thing a step's lines reported, by the fields its kind keeps, such
 * as `{ kind: "db", table: "scores", op: "insert" }`, or a writer's own
 * kind by the fields the project names. */
export type PathKey = { [K in PathKind]: KeyOf<K> }[PathKind] | OwnKey;

/** A key of one of the format's kinds. */
export type FormatKey = Exclude<PathKey, OwnKey>;

export type PathEntry = PathKey & {
  /** Lines of the service's file that reported it. For a flag, the
   * evaluations; a flag compares only as seen or not. */
  readonly count: number;
  /** A flag's gates, as run.json's `flags` cells name them. */
  readonly gates?: readonly (string | null)[];
  /** What a db entry's table holds, when the system's tables list marks
   * it as bookkeeping or infrastructure. */
  readonly holds?: MarkedHolds;
};

/** What one trace's lines say the program did, coarsely. */
export interface StepPath {
  /** Each `request` line, in the order the step sent the request (its
   * span's place in `stamped_spans`), then the lines with a bare trace id
   * and the `runCommand` processes' requests, as they arrived. */
  readonly requests: readonly ServedRequest[];
  /** Every other entry, in PATH_KINDS order, then by key. */
  readonly entries: readonly PathEntry[];
  /** Lines of the trace that may be any line: a kind the format does not
   * define, a later version, an unreadable line with the trace id in its
   * text. */
  readonly maybe: number;
  /** The trace's gaps, by the tally's own rules over the same lines. */
  readonly open: readonly TraceGap[];
}

export interface PathFold {
  /** A readable line of `service`'s file whose trace is the fold's, in any
   * order. */
  owned(line: ReadableLine, service: string): void;
  /** An unreadable line of `service`'s file whose text carries the fold's
   * trace id. */
  damaged(service: string): void;
  /** The path of the lines folded so far, with what each service's reader
   * knows of its file. */
  path(files: Readonly<Record<string, FileState>>): StepPath;
}

function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const FORMAT_GATES: readonly string[] = EVENT_KINDS.flag.gate.values;

// The format's gates first, in its order, then a word it does not define,
// then `null`, so a reader that looks for `boolean` finds it first.
function gateOrder(gate: string | null): [number, string] {
  if (gate === null) return [FORMAT_GATES.length + 1, ""];
  const known = FORMAT_GATES.indexOf(gate);
  return [known === -1 ? FORMAT_GATES.length : known, gate];
}

/** The order of a flag's gates, wherever a list of them is shown. */
export function byGate(a: string | null, b: string | null): number {
  const [rankA, wordA] = gateOrder(a);
  const [rankB, wordB] = gateOrder(b);
  return rankA - rankB || byText(wordA, wordB);
}

/** A key as one text, the same for equal keys: what two paths are joined
 * by. The service comes first, so one service's entries are told from
 * another's wherever a key is compared. A writer's own key names its
 * fields, since they are the project's and not the format's. */
export function pathKeyText(key: PathKey): string {
  const record = key as unknown as Readonly<Record<string, unknown>>;
  const service = key.service ?? null;
  if (isOwnKind(key.kind)) return JSON.stringify([key.kind, service, ...keyFields(key).flatMap((field) => [field, record[field]])]);
  return JSON.stringify([key.kind, service, ...keyFields(key).map((field) => record[field])]);
}

/** Where a kind ranks: PATH_KINDS order, then every writer's own kind. */
export function kindRank(kind: string): number {
  return isOwnKind(kind) ? PATH_KIND_ORDER.length : PATH_KIND_ORDER.indexOf(kind as PathKind);
}

/** The order of entries in a path: PATH_KINDS order, then a writer's own
 * kinds, then by key. */
export function byPathKey(a: PathKey, b: PathKey): number {
  return kindRank(a.kind) - kindRank(b.kind) || byText(pathKeyText(a), pathKeyText(b));
}

/** The key a writer's own line counts toward, by the fields `reading`
 * names for its kind. */
function ownKeyOf(kind: OwnKind, object: Readonly<Record<string, unknown>>, reading: OwnReading, service: string | undefined): OwnKey {
  const fields = reading.fields.get(kind) ?? [];
  return Object.fromEntries([
    ["kind", kind],
    ...(service === undefined ? [] : [["service", service]]),
    ...[...fields].sort(byText).map((field) => [field, reading.redact(valueAt(object, field) ?? null)]),
  ]) as OwnKey;
}

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ORIGIN = /^([A-Za-z][A-Za-z0-9+.-]*:\/\/)(\[[^\]]*\]|[^:/[\]]*)(?::[0-9]*)?$/;

/** An `http` line's origin as a path keeps it: on a loopback host, without
 * its port; any other origin, or a text that is not `scheme://host` with
 * an optional port, as written (module header). */
export function pathOrigin(origin: string): string {
  const match = ORIGIN.exec(origin);
  if (match === null || !LOOPBACK_HOSTS.has(match[2]!.toLowerCase())) return origin;
  return `${match[1]}${match[2]}`;
}

/** The entry a line of `service`'s file counts toward, or `undefined` for
 * a line that is not in a coarse path (module header). */
export function pathKeyOf(line: ReadableLine, service?: string): PathKey | undefined {
  if (line.state !== "event" || !Object.hasOwn(PATH_KINDS, line.kind)) return undefined;
  const kind = line.kind as PathKind;
  const spec: { readonly fields: readonly string[]; readonly writesOnly?: true } = PATH_KINDS[kind];
  if (spec.writesOnly === true && line.object.op === "read") return undefined;
  // The parser read every field a path keeps, since each is required.
  const key = Object.fromEntries([
    ["kind", kind],
    ...(service === undefined ? [] : [["service", service]]),
    ...spec.fields.map((field) => [field, line.object[field]]),
  ]) as PathKey;
  return key.kind === "http" ? { ...key, origin: pathOrigin(key.origin) } : key;
}

/** The key alone of an entry, without its count and gates. */
function keyOnly(entry: PathKey): PathKey {
  const record = entry as unknown as Readonly<Record<string, unknown>>;
  const fields = keyFields(entry);
  return Object.fromEntries([
    ["kind", entry.kind],
    ...(entry.service === undefined ? [] : [["service", entry.service]]),
    ...fields.map((field) => [field, record[field]]),
  ]) as PathKey;
}

/** The key of a served request: the service that served it, when the
 * request names one. */
export function requestKey(request: ServedRequest): PathKey {
  return { kind: "request", ...(request.service === undefined ? {} : { service: request.service }), method: request.method, route: request.route, status: request.status };
}

export function createPathFold(inputs: Omit<TallyInputs, "selections">, own: OwnReading = NO_OWN_READING): PathFold {
  const tally = createTraceTally(inputs);
  const tablesOf = (service: string): SystemTables => inputs.tables?.[service] ?? NO_MARKED_TABLES;
  // The order the step sent its requests, across the services it sent
  // them to: one trace, so a span id names one request wherever its line
  // was written.
  const sentSpans = spansOf(inputs);
  const sent = new Map(sentSpans.map((span, index) => [span, index]));
  const requests: { readonly order: number; readonly arrived: number; readonly request: ServedRequest }[] = [];
  const counted = new Map<string, { readonly key: PathKey; readonly service: string; count: number; readonly gates: Set<string | null> }>();
  let maybe = 0;
  return {
    owned(line, service) {
      tally.owned(line, service);
      if (line.state === "undefined-kind" || line.state === "unknown-version") maybe += 1;
      const request = requestOf(line);
      if (request !== undefined) {
        const order = line.state === "event" && line.trace.span !== null ? (sent.get(line.trace.span) ?? sent.size) : sent.size;
        requests.push({ order, arrived: requests.length, request: { ...request, service } });
        return;
      }
      const key = line.state === "extension" && isOwnKind(line.kind) ? ownKeyOf(line.kind, line.object, own, service) : pathKeyOf(line, service);
      if (key === undefined) return;
      const text = pathKeyText(key);
      const entry = counted.get(text) ?? { key, service, count: 0, gates: new Set() };
      counted.set(text, entry);
      entry.count += 1;
      const flag = flagOf(line);
      if (flag !== undefined) entry.gates.add(flag.gate);
    },
    damaged(service) {
      tally.damaged(service);
      maybe += 1;
    },
    path(files) {
      const entries = [...counted.values()]
        .sort((a, b) => byPathKey(a.key, b.key))
        .map(({ key, service, count, gates }): PathEntry => {
          if (isOwnKind(key.kind)) return { ...key, count } as PathEntry;
          if (key.kind === "flag") return { ...key, count, gates: [...gates].sort(byGate) };
          // A line is placed by the list of the service that wrote it.
          const holds = key.kind === "db" ? markOf(tablesOf(service), key.table) : undefined;
          return holds === undefined ? { ...key, count } : { ...key, count, holds };
        });
      return {
        requests: [...requests].sort((a, b) => a.order - b.order || a.arrived - b.arrived).map((entry) => entry.request),
        entries,
        maybe,
        open: tally.reading(files).open,
      };
    },
  };
}

/** How many lines of `path` reported `key`. */
export function countOf(path: StepPath, key: PathKey): number {
  const text = pathKeyText(key);
  if (key.kind === "request") return path.requests.filter((request) => pathKeyText(requestKey(request)) === text).length;
  return path.entries.find((entry) => pathKeyText(entry) === text)?.count ?? 0;
}

/** Every key the paths hold, their requests' included, once each, in
 * entry order. */
export function keysOf(...paths: readonly StepPath[]): PathKey[] {
  const keys = new Map<string, PathKey>();
  for (const path of paths) for (const key of [...path.entries.map(keyOnly), ...path.requests.map(requestKey)]) keys.set(pathKeyText(key), key);
  return [...keys.values()].sort(byPathKey);
}

/** What the table of `key` holds on `path`, when its entry is marked. */
export function holdsOn(path: StepPath, key: PathKey): MarkedHolds | undefined {
  if (key.kind !== "db") return undefined;
  const text = pathKeyText(key);
  return path.entries.find((entry) => pathKeyText(entry) === text)?.holds;
}

/** What PATH_KINDS says of a kind, apart from its fields. A writer's own
 * kind compares as a count and is never a pair's premise. */
export function kindRule(kind: string): Omit<PathKindSpec<EventKindName>, "fields"> {
  return isOwnKind(kind) ? { compare: "count" } : PATH_KINDS[kind as PathKind];
}

/** The gaps that leave a count on `path` unbounded: the trace's, except
 * that a step that sent nothing and has no line has none (module
 * header). */
export function boundingGaps(path: StepPath): readonly TraceGap[] {
  const empty = path.entries.length === 0 && path.requests.length === 0 && path.maybe === 0;
  if (empty && path.open.length === 1 && path.open[0]!.gap === "no-requests") return [];
  return path.open;
}

/** The range the count of `key` on `path` lies in: `[n, n + maybe]` when
 * no gap leaves it open, `[n, unbounded]` under any gap but
 * `jobs-pending` alone for a request, and for a kind compared as seen,
 * clipped to seen or not. Pure. */
export function rangeOn(path: StepPath, key: PathKey): CountRange {
  const count = countOf(path, key);
  const gaps = boundingGaps(path);
  const bounded = gaps.length === 0 || (key.kind === "request" && gaps.every(({ gap }) => gap === "jobs-pending"));
  const range = { at_least: count, at_most: bounded ? count + path.maybe : null };
  if (kindRule(key.kind).compare === "count") return range;
  return { at_least: Math.min(1, range.at_least), at_most: Math.min(1, range.at_most ?? 1) };
}
