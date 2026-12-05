import { createCommitIndex, type CommitIndex } from "./commit-state.js";
import { createLineGroups, type CountedGroup, type LeftOutGroup } from "./counted.js";
import type { EventKindName, JsonObject, ParsedLine, ReadableLine } from "./format.js";
import { matchLine, type EventSelection } from "./selection.js";
import { markOf, NO_MARKED_TABLES, tableRule, type SystemTables } from "./tables.js";

// Responsibility: what the lines of one trace say about the work they
// report, folded in the order each service's file holds them: how many
// there are of each kind, whether every request the step sent and every
// job it enqueued has reported its end, and, for each selection a count
// names, how many lines match, what they were (counted.ts), and how many
// may. Pure. Boundary: which lines are the trace's, and reading and
// redacting them, are the caller's; what a count's range says of a claim
// is count.ts's.
//
// A step's trace is one across the services of its system, and each
// service nukadoko serves writes its own file, so every line the tally
// folds names the service whose file holds it. What the step did is one
// count; what a service reported is counted under its name, and so is
// every gap that one service's lines leave open. A count may name one
// service, and then counts that service's lines alone; one that names
// none counts every service's, so "nothing was written" means nothing
// anywhere.
//
// The format writes an operation's line when the operation ends, after
// the lines of everything inside it (docs/execution-events.md "Inside
// first"). So a request's line closes what the request did, and a job's
// `perform` line closes that run of the job: the work a trace reports is
// whole once every request the step stamped has its line and every job
// enqueued in the trace has performed. A request's line names the span
// the step put in its `traceparent`, so each one is matched to the request
// that sent it, whichever service's file holds the line; a line with a
// bare trace id stands for one request to the service whose file holds
// it, which one unknown. A job is matched under the service that
// reported it, since a job id is the program's own and two programs can
// write the same one. Lines of several processes are in write order, not
// in time order, so a job's `perform` line may come before its `enqueue`
// line and the counts per job are compared, never their order. A
// `runCommand` process the step ran is work no count bounds while it may
// still run: the program it runs may send the system any number of
// requests, so a trace whose step ran one is not whole until it has
// closed and no process of its group is left
// (src/context/run-command.ts). From then on nothing it started can send
// another request, and the lines of the ones it sent are on their way
// like any request's: the step's slice waits for them as it does for its
// own (src/context/trace-slice.ts), and the system's stop counts again
// what came later. Its `TRACEPARENT` names a span of its own, so a
// request line that carries one is the process's request, told apart from
// the step's and never waited for by span: the process may send nothing.
// An MCP call the step sent through measureMcp
// (src/context/measure-mcp.ts) carries a span of its own in
// `params._meta`. Over HTTP to the system the same value is the request's
// header, so that request's line closes the call. A call that reached its
// server another way (stdio, or another origin) has no line that closes
// it, and the server may go on working for it after it answers, so it
// stays open. Either one is work the step caused, so a step whose only
// work was an MCP call has no `no-requests` gap.
//
// A service the step sent a request to whose events nukadoko does not
// read (one that names no `{events}`, or one at a `url`) leaves the trace
// open under its name: no line says where that service's work ended.
//
// A count never drops a line it cannot read as a match or a miss. A line
// of the trace that is unreadable, of a kind the format does not define,
// of a later version, whose selected field is missing or invalid, or
// whose change persisted in a state no line decides yet, may be any line,
// and is counted as one that may match, by its cause. So is a readable
// line no step owns that the caller folds as the step's window (a request
// nukadoko did not stamp, work the program traced on its own), when it
// could match: it may be the step's work. A db line whose match depends on
// its commit state is kept until the reading, since a later `tx` line of
// the trace decides it, and decided then from every line folded so far,
// in any order.
//
// A line on a table the service's tables list marks as bookkeeping or
// infrastructure is left out of a db selection that names no table
// (tables.ts), and grouped apart, so a record names every line it left
// out and why; a line the tables cannot place may match
// (`holds_unknown`). Each service reads its own tables list, so a line is
// placed by the list of the service that wrote it. Only a line that would
// have counted is named as left out: one that rolled back, or that its
// fields do not match, is not.
//
// Not whole is never read as "nothing more happened": each reason is one
// gap word, from one closed list, so a reader branches on the word.

/** Why a reading of a step's events may not hold everything its work did,
 * in the order a record lists them: why nothing was read, then what the
 * step's work leaves open, then what the system reported, then what was
 * lost on the way. */
export const GAP_WORDS = [
  "inlet-unnamed",
  "system-unread",
  "producer-not-run",
  "no-requests",
  "processes-unbounded",
  "mcp-unbounded",
  "service-unrecorded",
  "no-lines",
  "request-unreported",
  "jobs-pending",
  "kind-unreported",
  "unreadable",
  "truncated",
  "file-replaced",
] as const;

export type GapWord = (typeof GAP_WORDS)[number];

/** A gap one service's lines show: the service is the one whose file the
 * gap is about. */
export type ServiceGap =
  /** The step sent this service requests and no line of its file carries
   * the trace id: no writer, a wrong variable, or lines still
   * buffered. */
  | { readonly gap: "no-lines"; readonly service: string }
  /** This many of the requests the step sent this service have no
   * `request` line. */
  | { readonly gap: "request-unreported"; readonly service: string; readonly requests: number }
  /** Jobs this service enqueued in the trace with fewer `perform` lines
   * than `enqueue` lines, by `job_id`. */
  | { readonly gap: "jobs-pending"; readonly service: string; readonly job_ids: readonly string[] }
  /** This many lines of this service's file whose text carries the trace
   * id could not be read. */
  | { readonly gap: "unreadable"; readonly service: string; readonly lines: number }
  /** The step's lines of this service came to more than its file holds. */
  | { readonly gap: "truncated"; readonly service: string }
  /** This service's events file was replaced or made shorter while it was
   * read. */
  | { readonly gap: "file-replaced"; readonly service: string };

/** A gap the lines of one trace show. */
export type TraceGap =
  /** The step sent the system no request with a `traceparent`, ran no
   * `runCommand` process, and sent no MCP call nukadoko stamped: it
   * caused no work a line could report the end of, and no line can say
   * that it caused none. */
  | { readonly gap: "no-requests" }
  /** A `runCommand` process the step ran may still send the system
   * requests (StepProcesses), and a program may send any number of them
   * or none, so no line can say all of them reported. */
  | { readonly gap: "processes-unbounded" }
  /** This many of the step's MCP calls reached their server by a way no
   * line reports the end of: over stdio, or over HTTP to another origin
   * than the system's. The server may do work for a call after it
   * answers, so no line can say all of it reported. */
  | { readonly gap: "mcp-unbounded"; readonly calls: number }
  /** The step sent this service a request and nukadoko reads none of its
   * execution events: it names no `{events}`, or nukadoko did not start
   * it. No line says where its work ended. */
  | { readonly gap: "service-unrecorded"; readonly service: string }
  | ServiceGap;

/** A gap of a reading of a step's events: one its trace shows, or one
 * that keeps the reading from counting on all of the system's lines. */
export type EventsGap =
  | TraceGap
  /** The program names no `{events}`, so the program has no file
   * to write events to. */
  | { readonly gap: "inlet-unnamed" }
  /** nukadoko did not start the system's program (a system at a URL, or
   * no system), so it reads no events there. */
  | { readonly gap: "system-unread" }
  /** No earlier line of the scenario ran the step whose events are
   * read. */
  | { readonly gap: "producer-not-run" }
  /** No line of the system's events files so far is an event of this
   * kind: a program that does not report the kind would make an absence
   * of it hold. */
  | { readonly gap: "kind-unreported"; readonly kind: EventKindName };

/** Why a line may match a selection, as a count's `maybe` names it. */
export const MAYBE_CAUSES = ["unreadable", "undefined_kind", "unknown_version", "field_unknown", "holds_unknown", "commit_unknown", "unowned"] as const;

export type MaybeCause = (typeof MAYBE_CAUSES)[number];

/** How many lines may match a selection, by cause (module header). */
export type MaybeCounts = Readonly<Record<MaybeCause, number>>;

/** What one count counts: the selection, and the one service whose lines
 * it counts, when a claim names one. A count that names none counts every
 * service's lines, so "nothing was written" means nothing anywhere. */
export interface CountedSelection {
  readonly selection: EventSelection;
  readonly service?: string;
}

/** One selection's count: lines that match, and lines that may. */
export interface SelectionCount {
  readonly yes: number;
  readonly maybe: MaybeCounts;
  /** The `yes` lines, grouped by what they were. */
  readonly counted: readonly CountedGroup[];
  /** The lines that would be `yes` by the selection's fields and that the
   * count leaves out, since their table holds bookkeeping or
   * infrastructure, grouped by what they were (module header). */
  readonly left_out: readonly LeftOutGroup[];
}

/** What one service's lines of the trace say so far. */
export interface ServiceReading {
  /** Readable lines of the trace in this service's file. */
  readonly lines: number;
  /** Those lines by `kind`, a kind the format does not define under its
   * own name. */
  readonly kinds: Readonly<Record<string, number>>;
  /** Lines of this service's file whose text carries the trace id and
   * that did not read. */
  readonly unreadable: number;
  /** Lines of this service's file that no step owns, folded as the step's
   * window. */
  readonly unowned: number;
  /** Request lines of this service that name a span the step's processes
   * got. */
  readonly processRequests: number;
}

/** What one service's file holds, as its reader knows it: whether it cut
 * the lines it kept, and whether the file was replaced under it. */
export interface FileState {
  readonly truncated: boolean;
  readonly replaced: boolean;
}

/** What the folded lines say so far. */
export interface TraceReading {
  /** Readable lines of the trace, in every service's file. */
  readonly lines: number;
  /** Lines whose text carries the trace id and that did not read. */
  readonly unreadable: number;
  /** Lines no step owns folded as the step's window. */
  readonly unowned: number;
  /** One per service whose file was read, by name. */
  readonly services: Readonly<Record<string, ServiceReading>>;
  readonly whole: boolean;
  readonly open: readonly TraceGap[];
  /** One per selection the tally was made with, in order. */
  readonly counts: readonly SelectionCount[];
}

export interface TraceTally {
  /** A readable line of `service`'s file whose trace is the tally's, in
   * file order. */
  owned(line: ReadableLine, service: string): void;
  /** An unreadable line of `service`'s file whose text carries the
   * tally's trace id. */
  damaged(service: string): void;
  /** A readable line of `service`'s file that no step owns, written in
   * the step's window: it may be the step's work (module header). */
  unowned(line: ReadableLine, service: string): void;
  /** What the lines folded so far say, with what each service's reader
   * knows of its file. A service with no entry in `files` has none in the
   * reading. */
  reading(files: Readonly<Record<string, FileState>>): TraceReading;
}

/** What the step's `runCommand` processes leave open: it ran `none`;
 * each one `ended`, closed with no process of its group left; or one is
 * `unbounded`, since it still ran when the step's record was built, left
 * a process of its group running, or ran where nukadoko sees no group
 * (Windows). */
export type StepProcesses = "none" | "ended" | "unbounded";

export interface TallyInputs {
  /** The span ids of the requests the step sent with its `traceparent`,
   * by the service each went to, in the order sent. */
  readonly spans: Readonly<Record<string, readonly string[]>>;
  /** Stamped requests past the span ids kept, by service. */
  readonly spansNotKept?: Readonly<Record<string, number>>;
  readonly processes: StepProcesses;
  /** The span ids of the `TRACEPARENT` values its processes got. */
  readonly processSpans: readonly string[];
  /** The span ids of the `traceparent` values its MCP calls carried in
   * `params._meta`. A span that also went out as the header of a stamped
   * request is that request's, and its `request` line closes the call. */
  readonly mcpSpans?: readonly string[];
  /** What the counts count, one count each, in order. */
  readonly selections?: readonly CountedSelection[];
  /** What each service's tables list says, by service: none marked for a
   * service absent. */
  readonly tables?: Readonly<Record<string, SystemTables>>;
  /** Each service the step sent a stamped request to whose execution
   * events nukadoko does not read. */
  readonly unrecorded?: readonly string[];
}

/** Every span id the step stamped, in no particular service's order. */
export function spansOf(inputs: Pick<TallyInputs, "spans">): string[] {
  return Object.values(inputs.spans).flat();
}

/** How many requests the step stamped, the ones whose span id was not
 * kept included. */
export function stampedCount(inputs: Pick<TallyInputs, "spans" | "spansNotKept">): number {
  return spansOf(inputs).length + Object.values(inputs.spansNotKept ?? {}).reduce((total, count) => total + count, 0);
}

type Maybe = Record<MaybeCause, number>;

function noMaybe(): Maybe {
  return { unreadable: 0, undefined_kind: 0, unknown_version: 0, field_unknown: 0, holds_unknown: 0, commit_unknown: 0, unowned: 0 };
}

/** What one service's lines said, as the fold counts them. */
interface ServiceState {
  lines: number;
  unreadable: number;
  unowned: number;
  processRequests: number;
  /** Request lines of this service with a bare trace id, each standing
   * for one request the step sent it. */
  bare: number;
  readonly kinds: Map<string, number>;
  readonly jobs: Map<string, { enqueues: number; performs: number }>;
  /** The commit chains of this service's lines alone: a `tx` of one
   * process holds no statement of another, and two programs can write the
   * same id. */
  readonly commits: CommitIndex;
}

function newServiceState(): ServiceState {
  return { lines: 0, unreadable: 0, unowned: 0, processRequests: 0, bare: 0, kinds: new Map(), jobs: new Map(), commits: createCommitIndex() };
}

/** How a line whose match waits on its commit state counts once it is
 * decided: as the selection's fields say, as one that may be on a table
 * the count leaves out, or not at all, its table being left out. */
type AwaitingAs = "counted" | "unknown" | "left-out";

export function createTraceTally(inputs: TallyInputs): TraceTally {
  const stamped = new Set(spansOf(inputs));
  const reported = new Set<string>();
  const processSpans = new Set(inputs.processSpans);
  const mcpSpans = [...new Set(inputs.mcpSpans ?? [])];
  const selections = inputs.selections ?? [];
  const tablesOf = (service: string): SystemTables => inputs.tables?.[service] ?? NO_MARKED_TABLES;
  const states = new Map<string, ServiceState>();
  const stateOf = (service: string): ServiceState => {
    const found = states.get(service) ?? newServiceState();
    states.set(service, found);
    return found;
  };
  const counts = selections.map(() => ({ yes: 0, maybe: noMaybe() }));
  const grouped = selections.map(({ selection }) => createLineGroups(selection.kind));
  const leftOut = selections.map(({ selection }) => createLineGroups(selection.kind));
  /** Whether a count counts what `service`'s file holds: every service's,
   * unless the count names one. */
  const counting = (index: number, service: string): boolean => {
    const named = selections[index]!.service;
    return named === undefined || named === service;
  };
  // Per selection, the db lines that match it if their change persisted
  // as it states: decided at each reading (module header).
  const awaitingCommit = selections.map((): { readonly object: JsonObject; readonly as: AwaitingAs; readonly service: string }[] => []);
  return {
    owned(line, service) {
      const state = stateOf(service);
      const tables = tablesOf(service);
      state.lines += 1;
      state.kinds.set(line.kind, (state.kinds.get(line.kind) ?? 0) + 1);
      state.commits.note(line);
      selections.forEach(({ selection }, index) => {
        if (!counting(index, service)) return;
        const match = matchLine(selection, line);
        if (match === "no") return;
        const rule = tableRule(selection, line, tables);
        const count = counts[index]!;
        if (match === "commit-state") awaitingCommit[index]!.push({ object: line.object, as: rule === "counted" || rule === "unknown" ? rule : "left-out", service });
        else if (rule === "counted") {
          if (match === "yes") {
            count.yes += 1;
            grouped[index]!.add(line.object);
          } else count.maybe[match] += 1;
        } else if (rule === "unknown") count.maybe[match === "yes" ? "holds_unknown" : match] += 1;
        // A line on a table the count leaves out cannot count, whatever
        // its other fields hold.
        else if (match === "yes") leftOut[index]!.add(line.object);
      });
      if (line.state !== "event") return;
      if (line.kind === "request") {
        if (line.trace.span === null) state.bare += 1;
        else if (stamped.has(line.trace.span)) reported.add(line.trace.span);
        else if (processSpans.has(line.trace.span)) state.processRequests += 1;
      } else if (line.kind === "job") {
        // The parser read both as the format requires, or the line would
        // not be an event.
        const id = line.object.job_id as string;
        const job = state.jobs.get(id) ?? { enqueues: 0, performs: 0 };
        if (line.object.phase === "enqueue") job.enqueues += 1;
        else job.performs += 1;
        state.jobs.set(id, job);
      }
    },
    damaged(service) {
      stateOf(service).unreadable += 1;
      counts.forEach((count, index) => {
        if (counting(index, service)) count.maybe.unreadable += 1;
      });
    },
    unowned(line, service) {
      stateOf(service).unowned += 1;
      selections.forEach(({ selection }, index) => {
        if (!counting(index, service)) return;
        if (matchLine(selection, line) === "no") return;
        const rule = tableRule(selection, line, tablesOf(service));
        if (rule === "counted" || rule === "unknown") counts[index]!.maybe.unowned += 1;
      });
    },
    reading(files) {
      const names = Object.keys(files);
      const read = names.map((service) => ({ service, state: states.get(service) ?? newServiceState(), file: files[service]! }));
      const requestsOf = (service: string): number => (inputs.spans[service]?.length ?? 0) + (inputs.spansNotKept?.[service] ?? 0);
      const requests = stampedCount(inputs);
      const lines = read.reduce((total, { state }) => total + state.lines, 0);
      const unreadable = read.reduce((total, { state }) => total + state.unreadable, 0);
      const mcpUnbounded = mcpSpans.filter((span) => !stamped.has(span)).length;
      const serviceGaps = read.flatMap(({ service, state, file }): ServiceGap[] => {
        const sent = requestsOf(service);
        const matched = (inputs.spans[service] ?? []).filter((span) => reported.has(span)).length;
        const unmatched = Math.max(0, sent - matched - state.bare);
        const silent = sent > 0 && state.lines === 0 && state.unreadable === 0 && !file.replaced;
        const pending = [...state.jobs].filter(([, job]) => job.performs < job.enqueues).map(([id]) => id);
        return [
          ...(silent ? [{ gap: "no-lines" as const, service }] : []),
          ...(!silent && unmatched > 0 ? [{ gap: "request-unreported" as const, service, requests: unmatched }] : []),
          ...(pending.length > 0 ? [{ gap: "jobs-pending" as const, service, job_ids: pending }] : []),
          ...(state.unreadable > 0 ? [{ gap: "unreadable" as const, service, lines: state.unreadable }] : []),
          ...(file.truncated ? [{ gap: "truncated" as const, service }] : []),
          ...(file.replaced ? [{ gap: "file-replaced" as const, service }] : []),
        ];
      });
      const open: TraceGap[] = [
        ...(requests === 0 && inputs.processes === "none" && mcpSpans.length === 0 ? [{ gap: "no-requests" as const }] : []),
        ...(inputs.processes === "unbounded" ? [{ gap: "processes-unbounded" as const }] : []),
        ...(mcpUnbounded > 0 ? [{ gap: "mcp-unbounded" as const, calls: mcpUnbounded }] : []),
        ...(inputs.unrecorded ?? []).map((service) => ({ gap: "service-unrecorded" as const, service })),
        ...serviceGaps,
      ].sort(byGapWord);
      const decided = selections.map(({ selection }, index): SelectionCount => {
        const count = counts[index]!;
        const wanted = "committed" in selection && selection.committed === true ? "persisted" : "not-persisted";
        const matched: JsonObject[] = [];
        const outMatched: JsonObject[] = [];
        let unknown = 0;
        let holdsUnknown = 0;
        for (const { object, as, service } of awaitingCommit[index]!) {
          const state = stateOf(service).commits.stateOf(object);
          if (state === "unknown") {
            if (as !== "left-out") unknown += 1;
          } else if (state === wanted) {
            if (as === "counted") matched.push(object);
            else if (as === "unknown") holdsUnknown += 1;
            else outMatched.push(object);
          }
        }
        return {
          yes: count.yes + matched.length,
          maybe: { ...count.maybe, holds_unknown: count.maybe.holds_unknown + holdsUnknown, commit_unknown: count.maybe.commit_unknown + unknown },
          counted: grouped[index]!.groups(matched),
          // A left-out line is on one service's table, so its mark is the
          // one that service's list gave it; a group holds lines of one
          // table, whose mark is the same wherever it was read.
          left_out: leftOut[index]!.groups(outMatched).map((group) => ({ ...group, holds: markOf(markingTables(read, group.fields.table), group.fields.table)! })),
        };
      });
      return {
        lines,
        unreadable,
        unowned: read.reduce((total, { state }) => total + state.unowned, 0),
        services: Object.fromEntries(
          read.map(({ service, state }) => [
            service,
            { lines: state.lines, kinds: Object.fromEntries(state.kinds), unreadable: state.unreadable, unowned: state.unowned, processRequests: state.processRequests },
          ]),
        ),
        whole: open.length === 0,
        open,
        counts: decided,
      };
    },
  };

  /** The tables list that marks `table`, among the services read: a table
   * one service's list marks is that service's. */
  function markingTables(read: readonly { readonly service: string }[], table: unknown): SystemTables {
    if (typeof table !== "string") return NO_MARKED_TABLES;
    const found = read.find(({ service }) => markOf(tablesOf(service), table) !== undefined);
    return found === undefined ? NO_MARKED_TABLES : tablesOf(found.service);
  }
}

/** Each service whose file a reading found replaced or made shorter, as
 * its gaps say: the file a later pass reads is not the one it read. */
export function replacedServices(open: readonly EventsGap[]): Readonly<Record<string, boolean>> {
  return Object.fromEntries(open.flatMap((gap) => (gap.gap === "file-replaced" && "service" in gap ? [[gap.service, true] as const] : [])));
}

/** The order a record lists gaps in: GAP_WORDS, then the service a gap
 * names. */
export function byGapWord(left: EventsGap, right: EventsGap): number {
  const word = GAP_WORDS.indexOf(left.gap) - GAP_WORDS.indexOf(right.gap);
  if (word !== 0) return word;
  const leftService = "service" in left ? left.service : "";
  const rightService = "service" in right ? right.service : "";
  return leftService < rightService ? -1 : leftService > rightService ? 1 : 0;
}

/** The kinds a system's program has reported so far: a kind is reported
 * once one line of one of the system's files is an event of it, whatever
 * trace the line carries. A program that never wrote a db line has not
 * said that it wrote none. */
export interface KindsSeen {
  /** A line of one of the system's files, in any order. */
  note(line: ParsedLine): void;
  has(kind: EventKindName): boolean;
}

/** The gaps of a reading of a selection of `kind`: the trace's, and
 * `kind-unreported` when the system's program has reported no line of
 * `kind`, in the order GAP_WORDS lists them. Pure. */
export function readingGaps(open: readonly EventsGap[], kind: EventKindName, kinds: KindsSeen): EventsGap[] {
  const gaps: EventsGap[] = kinds.has(kind) ? [...open] : [...open, { gap: "kind-unreported", kind }];
  return gaps.sort(byGapWord);
}

/** The kinds any of `seen` has: what a count that names no service reads,
 * since one service reporting a kind is enough for its absence elsewhere
 * to mean something. `note` goes to none of them. */
export function anyKindsSeen(seen: readonly KindsSeen[]): KindsSeen {
  return {
    note() {
      // Each of `seen` is noted where its own lines are read.
    },
    has: (kind) => seen.some((one) => one.has(kind)),
  };
}

export function createKindsSeen(): KindsSeen {
  const seen = new Set<EventKindName>();
  return {
    note(line) {
      if (line.state === "event") seen.add(line.kind);
    },
    has(kind) {
      return seen.has(kind);
    },
  };
}
