import { appendFileSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ownerOf, parseEventLine, type ParsedLine } from "../execution-events/format.js";
import type { CountedGroup } from "../execution-events/counted.js";
import { createPathFold, NO_OWN_FIELDS, type OwnFields, type PathFold, type StepPath } from "../execution-events/path.js";
import { PERSISTED_WRITES, type EventSelection } from "../execution-events/selection.js";
import { NO_MARKED_TABLES, type SystemTables } from "../execution-events/tables.js";
import { anyKindsSeen, createKindsSeen, createTraceTally, readingGaps, type EventsGap, type FileState, type KindsSeen, type SelectionCount, type TallyInputs, type TraceTally } from "../execution-events/tally.js";
import type { EventsSlice } from "../record/types.js";
import { redact, redactString } from "../secrets/redact.js";
import type { SecretSet } from "../secrets/types.js";
import { withoutChannelRecording } from "./channels.js";
import type { StampedBoundaryTrace } from "./observed.js";
import { collectLate, createTraceFileReader, forEachLogLine, StepLines, waitForStep, type LateSlice, type TraceFileReader, type TracedStep } from "./trace-slice.js";
import { traceIdIn } from "./trace-context.js";

// Responsibility: the execution events a system's program appends to the
// file `{events}` names (docs/execution-events.md, docs/spec.md "Execution
// events"): each step's slice of them, written beside its record when the
// step ends, and, once the system has stopped, the system's redacted copy,
// each step's lines that arrived after its record, each step's coarse
// path (src/execution-events/path.ts: the flags it evaluated and the
// requests it sent among them), each step's writes that persisted to a
// table that holds state, which a step that declares `mutates: false` is
// set against (src/run/undeclared-writes.ts), read in that one pass so a
// late line counts as one in the slice does, and each count a claim step
// took of a step's lines, taken again over all of them. Boundary: owns no file (the
// program writes it, src/program/system.ts makes and removes it), and
// decides nothing a line says (src/execution-events/ does).
// Reading forward, the wait, the cap, and the late pass are
// trace-slice.ts's, shared with the program's log.
//
// A line belongs to the step whose trace id its parsed `trace` field
// holds, never to one whose id merely appears in its text: a value inside
// an event can hold an id too. An unreadable line has no owner, so no
// step's events take data from it; when its text carries a step's trace
// id by the program log's rule, the step's slice counts it as damage to
// its trace, and the line is kept only in the system's copy.
//
// The program writes the file directly, not through a pipe nukadoko
// redacts, so the file stays in a directory of its own outside the run
// directory, and only redacted copies reach the run directory: each line
// is parsed, redacted with the step's secrets (trace ids kept), and
// written again as JSON, so a copy is JSON wherever a secret was, and a
// record shows exactly what was read. An unreadable line has no object to
// redact, so its text is redacted as the program log's is.
//
// The file nukadoko made is the one read. A file that is replaced, or
// made shorter, while the scenarios run (a writer that rotates it, or
// opens it to truncate) is no longer read, and every step from then on
// says so (`file-replaced`), since what it read may be incomplete.

/** The file beside the step record that holds a service's lines of the
 * step. */
export function eventsSliceFileName(service: string): string {
  return `events.${service}.jsonl`;
}

/** The file beside the step record for a service's lines of the step that
 * arrived after its record was written. */
export function eventsLateFileName(service: string): string {
  return `events-late.${service}.jsonl`;
}

/** Whether `name` is a file a service's slice or late lines take beside a
 * step record, whatever the service's name, in any case: a step may not
 * attach one. */
export function isEventsFileName(name: string): boolean {
  return /^events(-late)?\.[a-z0-9_-]+\.jsonl$/i.test(name);
}

/** The system's redacted copy of the whole file, in the system's
 * directory. */
export const EVENTS_SYSTEM_FILE_NAME = "events.jsonl";

/** How many bytes of the system's copy the stop holds before appending. */
const COPY_FLUSH_BYTES = 4 * 1024 * 1024;

interface EventsLine {
  readonly text: string;
  readonly parsed: ParsedLine;
}

function readLine(text: string): EventsLine {
  return { text, parsed: parseEventLine(text) };
}

/** The line as a copy keeps it: the parsed object redacted and written
 * again, or the text redacted when there is no object (module header). */
export function keptLine(text: string, parsed: ParsedLine, secrets: SecretSet): string {
  if (parsed.state === "unreadable") return redactString(text, secrets);
  try {
    return JSON.stringify(redact(parsed.object, secrets));
  } catch {
    // Two keys that redact to one: the text, redacted, loses neither.
    return redactString(text, secrets);
  }
}

function identityOf(filePath: string): { readonly dev: number; readonly ino: number; readonly size: number } | undefined {
  try {
    const stat = statSync(filePath);
    return { dev: stat.dev, ino: stat.ino, size: stat.size };
  } catch {
    return undefined;
  }
}

/** One service's events file, as a claim step's reading reads it
 * (events-read.ts). */
export interface SystemEventsFile {
  /** The service that writes it. */
  readonly service: string;
  readonly path: string;
  /** The eight characters every trace id of the system starts with. */
  readonly prefix: string;
  /** Whether the file is still the one nukadoko made, asked before each
   * read from `offset`: once it answers false, it always does. */
  readable(offset: number): boolean;
  /** The kinds this service's program has reported, through the end of the
   * file as it stands now. */
  kindsSeen(): KindsSeen;
}

/** Where a step's events start in each service's file, and what its trace
 * needs to be told whole: what a later step's reading of them starts
 * from. */
export interface ProducerStart {
  readonly traceId: string;
  /** The byte the step's slice began reading each service's file at, by
   * service. No line before it can carry the step's trace id
   * (trace-slice.ts). */
  readonly from: Readonly<Record<string, number>>;
  readonly inputs: Omit<TallyInputs, "selections">;
}

export interface EventsReader {
  /** Reads what every service's file gained since the last call and writes
   * the slice of `trace`'s boundary into `dir`. */
  slice(dir: string, trace: StampedBoundaryTrace): Promise<EventsSlice>;
  /** Where the step whose trace is `traceId` began, `undefined` when this
   * reader sliced no such step. */
  producer(traceId: string): ProducerStart | undefined;
  /** One per service whose file this reader reads, in the program's
   * order. */
  readonly systems: readonly SystemEventsFile[];
}

/** A service of the system whose events a step's record slices: the file
 * it appends them to, or `null` for a service whose events nukadoko does
 * not read (one that names no `{events}`, or one at a `url`). */
export interface EventsService {
  readonly service: string;
  readonly path: string | null;
}

/** What a tally needs of a boundary's trace. `unread` names the services
 * whose events nukadoko does not read, of which the ones the step sent a
 * request to leave the trace open under their name. */
export function tallyInputsOf(trace: StampedBoundaryTrace, unread: readonly string[] = []): Omit<TallyInputs, "selections"> {
  return {
    spans: trace.spans,
    spansNotKept: trace.spansNotKept,
    processes: trace.processes,
    processSpans: trace.processSpans,
    ...((trace.mcpSpans ?? []).length === 0 ? {} : { mcpSpans: trace.mcpSpans }),
    ...(unread.some((service) => (trace.stampedBy[service] ?? 0) > 0) ? { unrecorded: unread.filter((service) => (trace.stampedBy[service] ?? 0) > 0) } : {}),
  };
}

/** A reader of each service's events file, for the system whose trace ids
 * start with `prefix`, each from its file's size now. One reader over
 * every service: a step's trace runs across them, and one wait reads them
 * all (trace-slice.ts's `waitForStep`). */
export function createEventsReader(services: readonly EventsService[], prefix: string, secrets: SecretSet): EventsReader {
  const unread = services.filter((service) => service.path === null).map((service) => service.service);
  const read = services.flatMap((service) => (service.path === null ? [] : [openFile(service.service, service.path, prefix)]));
  const producers = new Map<string, ProducerStart>();
  return {
    systems: read.map((entry) => entry.system),
    producer: (traceId) => producers.get(traceId),
    async slice(dir, trace) {
      const inputs = tallyInputsOf(trace, unread);
      producers.set(trace.traceId, { traceId: trace.traceId, from: Object.fromEntries(read.map((entry) => [entry.service, entry.reader.offset()])), inputs });
      const tally = createTraceTally(inputs);
      const kept = new Map(read.map((entry) => [entry.service, new StepLines()]));
      const fold = (service: string, text: string): boolean => {
        const line = readLine(text);
        const { parsed } = line;
        if (parsed.state === "unreadable") {
          if (traceIdIn(text, prefix) !== trace.traceId) return false;
          tally.damaged(service);
          return true;
        }
        const owner = ownerOf(parsed, prefix);
        if (owner === null) tally.unowned(parsed, service);
        if (owner !== trace.traceId) return false;
        tally.owned(parsed, service);
        kept.get(service)!.keep(keptLine(text, parsed, secrets));
        return true;
      };
      await waitForStep(
        trace.lastStampAt,
        read.map((entry) => () => entry.reader.readOnce((text) => fold(entry.service, text))),
      );
      const reading = tally.reading(Object.fromEntries(read.map((entry) => [entry.service, { truncated: kept.get(entry.service)!.budget.truncated, replaced: entry.replaced() }])));
      return {
        trace_id: trace.traceId,
        stamped: trace.stamped,
        services: Object.fromEntries([
          ...read.map((entry) => {
            const own = reading.services[entry.service]!;
            return [
              entry.service,
              {
                lines: own.lines,
                file: kept.get(entry.service)!.write(dir, eventsSliceFileName(entry.service)),
                kinds: own.kinds,
                stamped: trace.stampedBy[entry.service] ?? 0,
                stamped_spans: trace.spans[entry.service] ?? [],
                unreadable: own.unreadable,
                unowned: own.unowned,
                process_requests: own.processRequests,
              },
            ];
          }),
          ...unread.map((service) => [service, null]),
        ]),
        process_spans: trace.processSpans,
        ...((trace.mcpSpans ?? []).length === 0 ? {} : { mcp_spans: trace.mcpSpans }),
        whole: reading.whole,
        open: reading.open,
      };
    },
  };
}

/** One service's file, from its size now, with the kinds its program has
 * reported. */
function openFile(service: string, filePath: string, prefix: string): { readonly service: string; readonly reader: TraceFileReader; readonly system: SystemEventsFile; replaced(): boolean } {
  const made = identityOf(filePath);
  let replaced = made === undefined;
  const readable = (offset: number): boolean => {
    if (replaced) return false;
    const now = identityOf(filePath);
    replaced = now === undefined || now.dev !== made!.dev || now.ino !== made!.ino || now.size < offset;
    return !replaced;
  };
  // The service's kinds, read forward from the file's start the first time
  // a reading asks: earlier scenarios' lines say what the program reports.
  const kinds = createKindsSeen();
  let kindsRead = 0;
  return {
    service,
    reader: createTraceFileReader(filePath, readable),
    replaced: () => replaced,
    system: {
      service,
      path: filePath,
      prefix,
      readable,
      kindsSeen() {
        withoutChannelRecording(() => {
          try {
            if (readable(kindsRead)) kindsRead = forEachLogLine(filePath, kindsRead, (text) => kinds.note(parseEventLine(text)));
          } catch {
            // A file that cannot be read reports no kind.
          }
        });
        return kinds;
      },
    },
  };
}

/** A claim step's reading of a count, which the system's stop counts again
 * over every line of the producer's trace (src/run/events-after-stop.ts). */
export interface Recount {
  readonly traceId: string;
  readonly inputs: Omit<TallyInputs, "selections">;
  readonly selection: EventSelection;
  /** The one service whose lines the claim counted, when it named one. */
  readonly service?: string;
  /** The reading found a file replaced or made shorter: the file the stop
   * reads is not the one the reading read, so the count stays open. Each
   * service the reading found so, by name. */
  readonly replaced: Readonly<Record<string, boolean>>;
}

/** A step of the stopped system whose slice read the services' files. */
export interface EventsStep extends Omit<TracedStep, "lines"> {
  /** How many of its lines each service's slice read, by service. */
  readonly lines: Readonly<Record<string, number>>;
  /** What its trace needs to be told whole. */
  readonly inputs: Omit<TallyInputs, "selections">;
  /** Each service whose file its slice found replaced or made shorter: the
   * file the stop reads is not the one the slice read. */
  readonly replaced: Readonly<Record<string, boolean>>;
}

/** That count, over every line of the file. The lines no step owns are
 * not counted: they belong to the reading's window, which closed when it
 * read. */
export interface Recounted {
  /** Readable lines of the trace, all of them. */
  readonly lines: number;
  readonly unreadable: number;
  readonly count: SelectionCount;
  /** What keeps the count from being whole, with the kinds the system's
   * program reported through the end of the file. */
  readonly open: readonly EventsGap[];
}

/** What the stop counted over one service's whole file. */
export interface ServiceEvents {
  /** Whether the service's copy was written whole. */
  readonly copied: boolean;
  readonly lines: number;
  readonly owned: number;
  readonly unowned: number;
  readonly unreadable: number;
  readonly undefinedKinds: Readonly<Record<string, number>>;
}

/** What the system's stop counted over every service's whole file. */
export interface SystemEvents {
  /** One per service the stop read, by name. */
  readonly services: Readonly<Record<string, ServiceEvents>>;
  /** Each step with a line after its slice, by trace id and then by the
   * service whose file holds it. */
  readonly late: ReadonlyMap<string, Readonly<Record<string, LateSlice>>>;
  /** Each step's coarse path, by trace id, from every line of its trace
   * the file holds: its slice and its late lines alike. */
  readonly paths: ReadonlyMap<string, StepPath>;
  /** Each step's writes that persisted to a table that holds state, as
   * PERSISTED_WRITES counts them under the system's tables list, by trace
   * id: only a step that has one. */
  readonly stateWrites: ReadonlyMap<string, readonly CountedGroup[]>;
  /** One per recount the stop was given, in order. */
  readonly recounted: readonly Recounted[];
}

/** One service of a stopped system whose events the stop reads: the file
 * the program wrote, and where the system's redacted copy of it goes. */
export interface EventsCollection {
  readonly service: string;
  readonly path: string;
  readonly copyPath: string;
}

/** Reads the whole events file of each service of a stopped system: writes
 * each service's redacted copy to its `copyPath`, each step's lines past
 * its slice to its `eventsLateFileName(service)`, counts what each file
 * holds, folds each step's path over every service (a writer's own kinds
 * by `ownFields`, redacted), and counts each of `recounts` again over
 * every line of its trace, leaving out what `tables`, each service's
 * tables list, leaves out, as the reading did. `steps` give `lines` as
 * `observed.events.services[<service>].lines`. */
export function collectSystemEvents(
  services: readonly EventsCollection[],
  prefix: string,
  steps: readonly EventsStep[],
  secrets: SecretSet,
  recounts: readonly Recount[] = [],
  tables: Readonly<Record<string, SystemTables>> = {},
  ownFields: OwnFields = NO_OWN_FIELDS,
): SystemEvents {
  const folds = new Map<string, PathFold>(steps.map((step) => [step.traceId, createPathFold({ ...step.inputs, tables }, { fields: ownFields, redact: (value) => redact(value, secrets) })]));
  const writes = new Map<string, TraceTally>(steps.map((step) => [step.traceId, createTraceTally({ ...step.inputs, selections: [{ selection: PERSISTED_WRITES }], tables })]));
  // One per service: a kind one service reports says nothing about
  // another's program (events-read.ts reads the service a count names).
  const kinds = new Map<string, KindsSeen>(services.map((service) => [service.service, createKindsSeen()]));
  const tallies = recounts.map((recount) => createTraceTally({ ...recount.inputs, selections: [{ selection: recount.selection, ...(recount.service === undefined ? {} : { service: recount.service }) }], tables }));
  const talliesOf = new Map<string, TraceTally[]>();
  recounts.forEach((recount, index) => talliesOf.set(recount.traceId, [...(talliesOf.get(recount.traceId) ?? []), tallies[index]!]));
  const read: Record<string, ServiceEvents> = {};
  const late = new Map<string, Record<string, LateSlice>>();
  for (const service of services) {
    const found = collectServiceEvents(service, prefix, steps, secrets, {
      folds,
      writes,
      kinds: kinds.get(service.service)!,
      talliesOf,
    });
    read[service.service] = found.counted;
    for (const [traceId, slice] of found.late) late.set(traceId, { ...late.get(traceId), [service.service]: slice });
  }
  // Nothing is kept, so nothing is cut.
  const filesOf = (replaced: Readonly<Record<string, boolean>>): Readonly<Record<string, FileState>> =>
    Object.fromEntries(services.map(({ service }) => [service, { truncated: false, replaced: replaced[service] === true }]));
  const paths = new Map(steps.map((step) => [step.traceId, folds.get(step.traceId)!.path(filesOf(step.replaced))]));
  // Only a write the lines say persisted counts: one whose commit state
  // no line decides, or whose table the tables cannot place, is not named.
  const stateWrites = new Map(
    steps.flatMap((step) => {
      const counted = writes.get(step.traceId)!.reading(filesOf(step.replaced)).counts[0]!.counted;
      return counted.length === 0 ? [] : [[step.traceId, redact(counted, secrets) as CountedGroup[]] as const];
    }),
  );
  const recounted = recounts.map((recount, index): Recounted => {
    const reading = tallies[index]!.reading(filesOf(recount.replaced));
    // The groups name what lines hold, so they are redacted as the
    // reading's record is, and the two compare alike.
    const count = { ...reading.counts[0]!, counted: redact(reading.counts[0]!.counted, secrets) as CountedGroup[] };
    // The kinds of the service the claim counted, or of every service it
    // counted lines of.
    const seen = recount.service === undefined ? anyKindsSeen([...kinds.values()]) : (kinds.get(recount.service) ?? createKindsSeen());
    return { lines: reading.lines, unreadable: reading.unreadable, count, open: readingGaps(reading.open, recount.selection.kind, seen) };
  });
  return { services: read, late, paths, stateWrites, recounted };
}

/** Reads one service's whole file into the folds and tallies the stop
 * shares across its services, and writes its copy and its steps' late
 * lines. */
function collectServiceEvents(
  collection: EventsCollection,
  prefix: string,
  steps: readonly EventsStep[],
  secrets: SecretSet,
  shared: {
    readonly folds: ReadonlyMap<string, PathFold>;
    readonly writes: ReadonlyMap<string, TraceTally>;
    readonly kinds: KindsSeen;
    readonly talliesOf: ReadonlyMap<string, readonly TraceTally[]>;
  },
): { readonly counted: ServiceEvents; readonly late: ReadonlyMap<string, LateSlice> } {
  const { service, path: filePath, copyPath } = collection;
  let lines = 0;
  let unowned = 0;
  let unreadable = 0;
  const undefinedKinds = new Map<string, number>();
  let pending: string[] = [];
  let pendingBytes = 0;
  let copied = true;
  const flush = (): void => {
    if (pending.length === 0) return;
    try {
      appendFileSync(copyPath, `${pending.join("\n")}\n`);
    } catch {
      copied = false;
    }
    pending = [];
    pendingBytes = 0;
  };
  withoutChannelRecording(() => {
    try {
      mkdirSync(path.dirname(copyPath), { recursive: true });
      writeFileSync(copyPath, "");
    } catch {
      copied = false;
    }
  });
  const { owned, late } = collectLate(
    filePath,
    steps.map((step) => ({ traceId: step.traceId, dir: step.dir, lines: step.lines[service] ?? 0 })),
    {
      read: readLine,
      ownerOf: (line) => ownerOf(line.parsed, prefix) ?? undefined,
      keep: (line) => keptLine(line.text, line.parsed, secrets),
      fileName: eventsLateFileName(service),
      onLine(line, owner) {
        lines += 1;
        const { parsed } = line;
        if (parsed.state === "unreadable") unreadable += 1;
        else if (owner === undefined) unowned += 1;
        if (parsed.state === "undefined-kind") undefinedKinds.set(parsed.kind, (undefinedKinds.get(parsed.kind) ?? 0) + 1);
        shared.kinds.note(parsed);
        // Ownership as the slice reads it (module header): a damaged line by
        // the id its text carries, a readable one by its `trace` field.
        if (parsed.state === "unreadable") {
          const id = traceIdIn(line.text, prefix);
          if (id !== undefined) {
            shared.folds.get(id)?.damaged(service);
            shared.writes.get(id)?.damaged(service);
            for (const tally of shared.talliesOf.get(id) ?? []) tally.damaged(service);
          }
        } else if (owner !== undefined) {
          shared.folds.get(owner)?.owned(parsed, service);
          shared.writes.get(owner)?.owned(parsed, service);
          for (const tally of shared.talliesOf.get(owner) ?? []) tally.owned(parsed, service);
        }
        if (!copied) return;
        const text = keptLine(line.text, parsed, secrets);
        pending.push(text);
        pendingBytes += text.length;
        if (pendingBytes > COPY_FLUSH_BYTES) flush();
      },
    },
  );
  withoutChannelRecording(flush);
  return { counted: { copied, lines, owned, unowned, unreadable, undefinedKinds: Object.fromEntries(undefinedKinds) }, late };
}
