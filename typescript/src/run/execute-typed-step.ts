import { droppingObjectKeysAt } from "../check/claim-check.js";
import { returnsDropped } from "../step/returns-dropped.js";
import { formatValidationIssues } from "../issues/format-issues.js";
import { parseStepReturns } from "../step/parse-returns.js";
import type { NukadokoConfig } from "../config/schema.js";
import type { PageAtReadingOf, PageRequest, StepContextHandle } from "../context/create-context.js";
import type { EventsProducer, EventsRequest } from "../context/events-read.js";
import { JUDGED_VIEW_DIR } from "../context/evidence.js";
import { withStepsReachPlace } from "../context/steps-reach.js";
import { describeSelection, resolveSelection } from "../execution-events/selection.js";
import type { FixtureGraph } from "../fixture/graph.js";
import { resolveFixtures, type FixtureCache } from "../fixture/resolver.js";
import type {
  ClaimComparisonRecord,
  ClaimEachRecord,
  ClaimReading,
  ErrorKind,
  EventsReadRecord,
  FixtureUsageEntry,
  JudgedView,
  PageReadingRecord,
  PageRequestRecord,
  ReturnsDrop,
  SettledRecord,
} from "../record/types.js";
import { brokenClaimsMessage } from "../report/summary/claim-line.js";
import { redact } from "../secrets/redact.js";
import type { SecretSet } from "../secrets/types.js";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { types } from "node:util";
import { ARIA_SNAPSHOT_COMPARE, describeSettled, eventsShapeOf, isEachClaim, observeWithheldKeys, pathSegments, sentenceUnreadReason, settledConditions, type Claim } from "../step/claims.js";
import type { FixtureBag } from "../step/context.js";
import { isClaimStep, type ClaimStep, type RunStep, type Step } from "../step/define-step.js";
import {
  claimReads,
  createReadingsLog,
  deepEqual,
  evaluateClaims,
  failedReading,
  pollReadings,
  POLL_INTERVAL_MS,
  readerOf,
  readingOf,
  readingValue,
  readKey,
  takeReads,
  claimsEndedEarly,
  unobservedClaims,
  judgingBudget,
  numberPageRequests,
  type ArgSide,
  type ClaimInputs,
  type ClaimReads,
  type DroppedKeys,
  type EventsCountSide,
  type JudgingBudget,
  type JudgedClaim,
  type PatternTester,
  type PollClock,
  type PollStop,
  type Reader,
  type Reading,
  type ReadingsLeftOut,
  type ReadingsLog,
  claimPasses,
} from "../step/evaluate-claims.js";
import { canonicalJson } from "./judgments.js";
import { inputCopy, readAt, snapshotKeys, type Read, type Refusal, type Snapshot } from "../step/snapshot.js";
import { filesSide, type FilesSource } from "./changed-files.js";
import { startPatternWorker, testPatternInWorker } from "./pattern-worker.js";
import { stepFixtureNames } from "../step/step-fixture-names.js";
import { stepNeeds } from "../fixture/step-needs.js";
import { strictArgsSchema } from "../step/strict-args.js";
import { ariaSnapshotReader, takeAriaSnapshots } from "./aria-reads.js";
import { classifyCaughtError, runWithTimeout } from "./step-deadline.js";

// `nuka do` names where each args key came from, and where each claim
// value was measured, the same way `nuka run` does, and reaches the run
// layer through this file.
export { argOrigins, claimArgSide, sentenceTextOf } from "./arg-origins.js";
export { channelsOfStepRecord, recordedChannels, withMeasured } from "./measured.js";
export type { FilesSource } from "./changed-files.js";
export type { ChannelText } from "./measured.js";

// Responsibility: one typed step, run once in a ctx the caller already
// holds, after its args are bound. Open the fixture bag, then either call
// `run` under the step's deadline and validate what it returned, or, for
// a claim step (docs/spec.md "Claims"), read its values (`observe`, once
// or polled, or the `from` values alone) and judge every claim. `nuka run`
// (run-scenario.ts) and `nuka do` both run a step through here, so a claim
// is judged the same way on both paths. What happens around it (binding,
// setup refusals, the record, evidence, teardown) stays with the caller.
//
// A claim step with `events` reads each key's producer before anything
// else runs (src/context/events-read.ts): it waits until the producer's
// events are whole, can no longer become whole, or the wait ends, and
// never until a claim would hold. The wait is the step's `timeout`, or
// EVENTS_WAIT_MS when the step names none and the project's
// `stepTimeout` is not shorter. `poll` does not change it: a poll runs
// until the claims hold, which would let "nothing was written" hold
// before the write arrived. Judging takes its budget from the deadline
// after the wait, so time spent waiting for lines never leaves a claim
// unjudged for want of time to compare.
//
// A claim step with `files` reads each key's list from its producer's
// record (src/run/changed-files.ts) before anything runs: the record is
// written, so there is nothing to wait for.

/** What a claim step read and how its claims came out. */
export interface ClaimExecution {
  /** One entry per declared claim, in declaration order. */
  readonly judged: readonly JudgedClaim[];
  /** A step with `events` only: each key's reading, as the step record's
   * `events_read` holds it. A key whose selection did not resolve has
   * none. */
  readonly eventsRead?: Readonly<Record<string, EventsReadRecord>>;
  /** `unobserved` when the step read no values: `observe` threw or ran
   * past the deadline, a fixture it names could not be set up, or an input
   * `observe` would receive could not be copied. */
  readonly observation: "observed" | "unobserved";
  /** How many times `observe` ran; `1` for a step with no `observe`, which
   * reads its `from` values once. */
  readonly attempts: number;
  /** A polled step only: what its readings read, bounded
   * (`createReadingsLog`). */
  readonly readings?: readonly ClaimReading[];
  /** A polled step whose log left readings out: how many. */
  readonly readingsLeftOut?: ReadingsLeftOut;
  /** A polled step that declares `poll.settled` only: its conditions,
   * and the reading the poll stopped on when it settled. */
  readonly settled?: SettledRecord;
  /** A step whose `observe` read with a page open, in a run with a
   * system: what each page had received on the reading the claims were
   * judged on. */
  readonly pages?: readonly PageReadingRecord[];
  /** The requests `pages` and the readings' `pages` name by index. */
  readonly pageRequests?: readonly PageRequestRecord[];
  /** A step whose `observe` read a page: what each open page showed
   * right after the reading the claims were judged on. */
  readonly judgedView?: JudgedView;
}

export type ValidatedStepOutcome =
  | {
      readonly status: "passed";
      readonly result: unknown;
      /** A step that runs: the snapshot of each key of its result, taken
       * the moment it returned (`snapshotKeys`), which every later `from`
       * value is a fresh copy of. */
      readonly snapshots?: ReadonlyMap<string, Snapshot>;
      /** A step that runs: where its `returns` dropped keys of the value
       * its code returned (`returnsDropped`), the step record's
       * `returns_dropped`. */
      readonly returnsDropped?: readonly ReturnsDrop[];
      readonly fixtureUsage: FixtureUsageEntry[];
      readonly claims?: ClaimExecution;
    }
  | {
      readonly status: "failed";
      readonly error: { readonly message: string; readonly kind: ErrorKind };
      /** What the step's own code threw, for AfterStep hooks; `undefined`
       * when nothing threw (a broken claim, or a result that did not
       * validate). */
      readonly thrown: unknown;
      readonly fixtureUsage: FixtureUsageEntry[];
      readonly claims?: ClaimExecution;
    };

export interface RunValidatedStepInput {
  readonly name: string;
  readonly step: Step;
  /** The args after validation. */
  readonly args: unknown;
  /** A claim step only: the snapshot of each args value a claim reads,
   * taken before the args schema ran (`snapshotClaimArgs`). */
  readonly claimArgs?: ReadonlyMap<string, Read>;
  readonly handle: StepContextHandle;
  readonly fixtureGraph: FixtureGraph;
  readonly scenarioCache: FixtureCache;
  readonly processCache: FixtureCache;
  readonly config: Pick<NukadokoConfig, "fixtureTimeout" | "stepTimeout">;
  /** Where an args key's value starts, for a claim record
   * (`claimArgSide`). Read only for a claim step. */
  readonly argSide: (key: string) => ArgSide;
  /** The text the line states an args key as (`sentenceTextOf`), or
   * `null`. Read only for a claim step. */
  readonly sentenceText: (key: string) => string | null;
  /** The args key the line's docstring or table filled, and which one;
   * absent when the line carries neither. Read only for a claim step. */
  readonly attachment?: { readonly key: string; readonly kind: "docstring" | "table" };
  /** Each args key the matched pattern fills with a parameter type that
   * has a transformer, with why a claim that compares with it is not
   * judged (`transformedFillReason`). Read only for a claim step. */
  readonly transformed?: ReadonlyMap<string, string>;
  /** Each `from` key an earlier step's result filled, with that step and
   * what its record says its `returns` dropped, so a claim that held
   * without a key it dropped is not judged (`droppedKeysAt`). Read only
   * for a claim step. */
  readonly filledFrom?: ReadonlyMap<string, FilledFrom>;
  /** The values the records redact. A claim's failure message is built
   * from redacted records, since a message cut to its first difference
   * can cut a secret where redacting the message afterwards no longer
   * finds it. */
  readonly secrets: SecretSet;
  /** Injected by tests; the wall clock otherwise. */
  readonly clock?: PollClock;
  /** A claim step only: the step's evidence directory, where the view of
   * its judged reading goes, under `judged/`. Absent when `judgedView` is
   * off, so no view is taken. */
  readonly judgedViewDir?: string;
  /** A claim step with `events` only: the step each events key counts the
   * execution events of. */
  readonly eventsSource?: (key: string) => EventsSource;
  /** A claim step with `files` only: the step each files key reads the
   * changed paths of. */
  readonly filesSource?: (key: string) => FilesSource;
}

/** The step whose result filled a `from` key, its name, the key of its
 * result the value was read from, and what its step record says its
 * `returns` dropped (`returns_dropped`), `undefined` for a record that
 * does not say. */
export interface FilledFrom {
  readonly step: Step;
  readonly stepName: string;
  readonly key: string;
  readonly dropped: readonly ReturnsDrop[] | undefined;
}

/** What the producer of a `from` value had its `returns` drop from the
 * object at the args path `segments` (`ClaimInputs.droppedAt`): the
 * `unmeasured` entry of its `returns_dropped` that covers the place, the
 * entry at the place, or, for a record without the field, the keys a
 * `z.object` there declares (`droppingObjectKeysAt`). `null` for a key no
 * earlier step filled and for a place where nothing was dropped. Pure. */
export function droppedKeysAt(filledFrom: ReadonlyMap<string, FilledFrom>, segments: readonly string[]): DroppedKeys | null {
  const [key, ...path] = segments;
  const filled = key === undefined ? undefined : filledFrom.get(key);
  if (filled === undefined) return null;
  const at = [filled.key, ...path];
  if (filled.dropped === undefined) {
    const declared = droppingObjectKeysAt(filled.step.returns, at);
    return declared === null ? null : { step: filled.stepName, declared };
  }
  const index = dropIndexOf(filled.dropped);
  for (let length = 0; length <= at.length; length += 1) {
    const unseen = index.unmeasured.get(placeKey(at.slice(0, length)));
    if (unseen !== undefined) return { step: filled.stepName, unseen };
  }
  const keys = index.keys.get(placeKey(at));
  return keys === undefined ? null : { step: filled.stepName, keys };
}

/** A record's `returns_dropped` by place, so an `each` over many items
 * reads each item's place once rather than every entry for every item. */
interface DropIndex {
  readonly keys: ReadonlyMap<string, readonly string[]>;
  readonly unmeasured: ReadonlyMap<string, string>;
}

const dropIndexes = new WeakMap<readonly ReturnsDrop[], DropIndex>();

// A segment can hold any text, so each one carries its length: no two
// paths share a key, whatever their segments hold.
const placeKey = (at: readonly string[]): string => at.map((segment) => `${segment.length}:${segment}`).join("");

function dropIndexOf(dropped: readonly ReturnsDrop[]): DropIndex {
  const known = dropIndexes.get(dropped);
  if (known !== undefined) return known;
  const keys = new Map<string, readonly string[]>();
  const unmeasured = new Map<string, string>();
  for (const entry of dropped) {
    const place = placeKey(entry.at);
    if ("unmeasured" in entry) {
      if (!unmeasured.has(place)) unmeasured.set(place, entry.unmeasured);
    } else if (!keys.has(place)) {
      keys.set(place, entry.keys);
    }
  }
  const index = { keys, unmeasured };
  dropIndexes.set(dropped, index);
  return index;
}
/** The step one events key counts the execution events of: where its
 * events are (`StepContextHandle.eventsProducer`), and how a record names
 * it: `<step>@<line>`, `<step>@<step record id>` under `nuka do`, or the
 * candidate steps when none ran. `unchosen` says why no producer can be
 * chosen (two candidates ran), which leaves the claim unjudged, since
 * picking one would count a step the line may not mean. */
export type EventsSource = { readonly of: string } & ({ readonly producer: EventsProducer } | { readonly unchosen: string });

/** How long a claim step waits for the events it reads to be whole when
 * it names no `timeout` (module header). */
export const EVENTS_WAIT_MS = 10_000;

const WALL_CLOCK: PollClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function deadlineOf(step: Step, config: RunValidatedStepInput["config"]): { readonly ms: number | undefined; readonly source: "step" | "config" } {
  return { ms: step.timeout ?? config.stepTimeout, source: step.timeout === undefined ? "config" : "step" };
}

/** The snapshot of each args value a claim step's claims read: a sentence
 * value after its parameter type, a `from` value as the producing step
 * recorded it. A caller takes it before the args schema runs, so nothing
 * the schema does (a refine that writes, a default, a transform changed
 * after defineStep) reaches what the claims judge; `undefined` for a step
 * that runs. `refusedFrom` names each `from` key whose value the producing
 * step's snapshot refused, with the refusal: the args hold that value as
 * it was returned, for a step that runs, and a claim reading any part of
 * it is not judged. */
export function snapshotClaimArgs(step: Step, rawArgs: unknown, refusedFrom: ReadonlyMap<string, Refusal> = new Map()): ReadonlyMap<string, Read> | undefined {
  if (!isClaimStep(step)) return undefined;
  const paths = claimReads(step.claims, new Set(Object.keys(step.from)), eventsShapeOf(step.events), new Set(Object.keys(step.files))).args;
  const reads = new Map(takeReads(rawArgs, paths.filter((segments) => !refusedFrom.has(segments[0]!))));
  for (const segments of paths) {
    const refusal = refusedFrom.get(segments[0]!);
    if (refusal !== undefined) reads.set(readKey(segments), { refused: { ...refusal, at: [segments[0]!, ...refusal.at] } });
  }
  return reads;
}

/** Whether two reads of one place found one value. */
function sameRead(before: Read, now: Read): boolean {
  if ("missing" in before) return "missing" in now;
  return "value" in before && "value" in now && deepEqual(before.value, now.value);
}

/** Where the args schema's output differs from what nukadoko read before
 * it ran, at the places the claims read and nowhere else: a value a claim
 * compares whole, and inside each item of an array an `each` reads, the
 * places its `where` and item claims read, with the item count. A key the
 * schema strips that no claim reads changes nothing a claim judges. A
 * value the snapshot could not take is left to that refusal. */
function changedBySchema(before: ReadonlyMap<string, Read>, reads: ClaimReads, after: unknown): ClaimInputs["schemaChanged"] {
  const whole = new Map<string, readonly string[]>();
  for (const segments of reads.argValues) {
    const read = before.get(readKey(segments));
    if (read === undefined || "refused" in read) continue;
    if (!sameRead(read, readAt(after, segments))) whole.set(readKey(segments), segments);
  }
  const itemwise = new Map<string, readonly string[]>();
  for (const { segments, inside } of reads.argItems) {
    const read = before.get(readKey(segments));
    if (read === undefined || !("value" in read) || !Array.isArray(read.value)) continue;
    const items: readonly unknown[] = read.value;
    // An item past the end that is there now is an item the schema added.
    const added = readAt(after, [...segments, String(items.length)]);
    if (!("missing" in added)) {
      itemwise.set(readKey(segments), segments);
      continue;
    }
    found: for (let index = 0; index < items.length; index += 1) {
      for (const path of inside) {
        const place = [...segments, String(index), ...path];
        if (!sameRead(readAt(items[index], path), readAt(after, place))) {
          itemwise.set(readKey(segments), place);
          break found;
        }
      }
    }
  }
  return (segments, byItem) => (byItem ? itemwise : whole).get(readKey(segments)) ?? null;
}

/** Runs `step` with args that already validated. Never throws: every
 * failure is an outcome. */
export async function runValidatedStep(input: RunValidatedStepInput): Promise<ValidatedStepOutcome> {
  return isClaimStep(input.step) ? runClaimStep(input, input.step) : runRunStep(input, input.step);
}

async function runRunStep(input: RunValidatedStepInput, step: RunStep): Promise<ValidatedStepOutcome> {
  const { name, handle, config } = input;
  let fixtureUsage: FixtureUsageEntry[] = [];
  try {
    // Inside the try: a browser launch, a fixture setup, or a broken
    // use() contract fails the step the same way its own throw does.
    const resolved = await resolveFixtures({
      names: stepFixtureNames(step),
      graph: input.fixtureGraph,
      ctx: handle.ctx,
      scenarioCache: input.scenarioCache,
      processCache: input.processCache,
      defaultTimeoutMs: config.fixtureTimeout,
    });
    fixtureUsage = resolved.usage;
    // Opens the step's root call frame before `run`, so `ctx.call` is
    // ready the moment the body could reach for it (docs/spec.md "Parts").
    handle.beginStepRun(step, resolved.fixtures);
    const deadline = deadlineOf(step, config);
    // `Promise.resolve`: `run` may return its value synchronously, and the
    // deadline races a real promise.
    const runResult = await runWithTimeout(
      () => withStepsReachPlace({ kind: "step", name }, () => handle.recordingProcesses(() => Promise.resolve(step.run(resolved.fixtures, input.args)))),
      deadline.ms,
      "Step",
      name,
      deadline.source,
    );
    const returnsResult = parseStepReturns(step, runResult);
    if (!returnsResult.success) {
      return { status: "failed", error: { message: returnsResult.message, kind: "result_invalid" }, thrown: undefined, fixtureUsage };
    }
    // Taken before anything else runs, so a value the step keeps a
    // reference to and changes later (on a timer, in a callback) is not
    // what a later step receives, and the keys `returns` dropped are read
    // off the value it parsed.
    return {
      status: "passed",
      result: returnsResult.data,
      snapshots: snapshotKeys(returnsResult.data),
      returnsDropped: returnsDropped(step.returns, runResult, returnsResult.data),
      fixtureUsage,
    };
  } catch (error) {
    // A deadline arrives as the timeout error and records as "timeout",
    // not as the step's own throw.
    return { status: "failed", error: { message: messageOf(error), kind: classifyCaughtError(error) }, thrown: error, fixtureUsage };
  }
}

/** A copy of each args key `observe` receives (every key but a withheld
 * one), or the first key that cannot be copied and why. Made once per
 * step; each call of `observe` gets a clone of it (`observeInputs`). */
function observeInputCopies(
  args: Readonly<Record<string, unknown>>,
  withheld: { has(key: string): boolean },
): { readonly copies: Readonly<Record<string, unknown>> } | { readonly key: string; readonly problem: string } {
  const copies: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (withheld.has(key)) continue;
    const copied = inputCopy(value);
    if ("problem" in copied) return { key, problem: copied.problem };
    Object.defineProperty(copies, key, { value: copied.value, enumerable: true, writable: true, configurable: true });
  }
  return { copies };
}

/** What `observe` receives: a clone of `copies`, new for each call, so
 * nothing `observe` does to its inputs reaches an earlier step's result,
 * another reading, or a value a claim judges. A clone of a clone always
 * succeeds. Reading an expected key throws, so a JavaScript step file,
 * which the `ObserveInputs` type does not reach, cannot pick what to read
 * by the value it will be compared with either; the throw records the
 * step as unobserved, naming the key. */
function observeInputs(
  copies: Readonly<Record<string, unknown>>,
  withheld: ReadonlyMap<string, "expected" | "actual">,
  stepName: string,
): Readonly<Record<string, unknown>> {
  const visible = structuredClone(copies) as Record<string, unknown>;
  return new Proxy(visible, {
    get(target, key, receiver) {
      const side = typeof key === "string" ? withheld.get(key) : undefined;
      if (side === "expected") {
        throw new Error(
          `observe of step "${stepName}" read "${String(key)}", which a claim names as its expected value. ` +
            "observe reads the system, and the claim compares what it read with the expected value",
        );
      }
      if (side === "actual") {
        throw new Error(
          `observe of step "${stepName}" read "${String(key)}", which a claim reads as its actual value and compares with a value observe returns. ` +
            "observe reads the system, and the claim compares what it read with the actual value",
        );
      }
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
}

const NONE_SHADOWED: ReadonlySet<string> = new Set();

/** The time one judging may take when the step has no deadline at all,
 * which only a caller that passes no `stepTimeout` can arrange. */
export const PATTERN_LIMIT_MS = 10_000;

function testsPatterns(claims: readonly Claim[]): boolean {
  const items = (claim: Claim): readonly { readonly compare: string }[] =>
    claim.each === undefined ? [claim] : [...(claim.each.where ?? []), ...claim.each.claims];
  return claims.some((claim) => items(claim).some((item) => item.compare === "matches"));
}

async function runClaimStep(input: RunValidatedStepInput, step: ClaimStep): Promise<ValidatedStepOutcome> {
  const { name, handle, config } = input;
  const args = (typeof input.args === "object" && input.args !== null ? input.args : {}) as Readonly<Record<string, unknown>>;
  const deadline = deadlineOf(step, config);
  // Redact first, then cut: the message shows part of each value, and a
  // part of a secret no longer matches the secret.
  const failureMessage = (records: readonly (ClaimComparisonRecord | ClaimEachRecord)[]): string =>
    brokenClaimsMessage(redact(records, input.secrets) as typeof records);
  const testPattern: PatternTester = testPatternInWorker;
  // Judging is bounded by the step's deadline as a whole: every claim,
  // item, and reading takes its time from what is left of it. Set again
  // once the step has read its events (module header).
  const budgetFrom = (startedAt: number): JudgingBudget | null => (deadline.ms === undefined ? null : judgingBudget(startedAt + deadline.ms, "the step's deadline"));
  let stepBudget = budgetFrom(Date.now());
  const budgetOf = (): JudgingBudget => stepBudget ?? judgingBudget(Date.now() + PATTERN_LIMIT_MS, "the 10 second limit for judging a step with no deadline");
  const fromKeys = new Set(Object.keys(step.from));
  const eventsShape = eventsShapeOf(step.events);
  const filesKeys = new Set(Object.keys(step.files));
  // A settled condition reads what observe returns as a claim does, an
  // ARIA snapshot included, so one reading serves both.
  const settled = settledConditions(step.poll);
  const reads = claimReads([...step.claims, ...settled], fromKeys, eventsShape, filesKeys);
  // A caller that took no snapshot before the schema ran (none does) gets
  // one of the validated args, so no claim reads a live value either way.
  const argReads = input.claimArgs ?? takeReads(args, reads.args);
  const schemaChanged = changedBySchema(argReads, reads, args);
  // Each events key: the step it counts, and its selection with the
  // sentence's values filled in from the snapshot, or why one does not fit.
  const eventsPlans = Object.entries(step.events).map(([key, entry]) => {
    const source: EventsSource = input.eventsSource?.(key) ?? { producer: { source: "unread", of: null, gap: "producer-not-run" }, of: `events.${key}.of` };
    const resolved = resolveSelection(
      entry.count,
      (name) => {
        const read = argReads.get(readKey([name]));
        return read !== undefined && "value" in read ? read.value : undefined;
      },
      `events.${key}.count`,
    );
    const where = entry.service === undefined ? "" : ` in service ${entry.service}`;
    const label = `events:${source.of} count ${describeSelection("selection" in resolved ? resolved.selection : entry.count)}${where}`;
    return { key, source, resolved, label, ...(entry.service === undefined ? {} : { service: entry.service }) };
  });
  let eventsSides: ReadonlyMap<string, EventsCountSide> = new Map(
    eventsPlans.map((plan) => [plan.key, { label: plan.label, unjudged: "the step ended before it read the execution events" }] as const),
  );
  // Each files key: the list read from its producer's record, or why
  // there is none. A key the caller supplies no source for has no producer.
  const filesSides = new Map(
    Object.entries(step.files).map(([key, entry]) => {
      const source: FilesSource = input.filesSource?.(key) ?? { of: `files.${key}.of`, unchosen: "nukadoko was given no step whose files this key reads" };
      return [key, filesSide(entry, source)] as const;
    }),
  );
  let eventsRead: Readonly<Record<string, EventsReadRecord>> | undefined;
  const eventsField = (): { readonly eventsRead?: Readonly<Record<string, EventsReadRecord>> } => (eventsRead === undefined ? {} : { eventsRead });
  const noObservation: Reader = readerOf(new Map());
  const withheld = observeWithheldKeys(step.claims, fromKeys);
  // The from keys a claim's actual starts with, and the events keys: a
  // key observe returns under the same name never reaches that claim, so
  // a reading that holds one is recorded beside its reader.
  const actualFromKeys = [
    ...step.claims.map((claim) => pathSegments(claim.actual)?.[0] ?? "").filter((key) => fromKeys.has(key)),
    ...eventsShape.keys,
    ...filesKeys,
  ];
  const shadowsOf = new WeakMap<Reader, ReadonlySet<string>>();
  // The ARIA snapshots of one reading, beside its plain snapshots.
  const ariaOf = new WeakMap<Reader, NonNullable<ClaimInputs["ariaSnapshots"]>>();
  const observeReceived = step.observe === undefined ? [] : Object.keys(args).filter((key) => !withheld.has(key));
  const claimInputs = (observed: Reader): ClaimInputs => ({
    args: readerOf(argReads),
    observed,
    ...(ariaOf.has(observed) ? { ariaSnapshots: ariaOf.get(observed)! } : {}),
    shadowedByObserve: shadowsOf.get(observed) ?? NONE_SHADOWED,
    schemaChanged,
    fromKeys,
    observeReceived,
    argSide: input.argSide,
    sentenceText: input.sentenceText,
    transformed: (key) => input.transformed?.get(key) ?? null,
    droppedAt: (segments) => (input.filledFrom === undefined ? null : droppedKeysAt(input.filledFrom, segments)),
    patterns: step.patterns,
    testPattern,
    budget: budgetOf(),
    ...(eventsSides.size === 0 ? {} : { events: eventsSides }),
    ...(filesSides.size === 0 ? {} : { files: filesSides }),
  });
  let fixtureUsage: FixtureUsageEntry[] = [];
  let attempts = 0;
  // Set for a polled step only, so a step that reads once records none.
  let readings: ReadingsLog | undefined;
  const readingsField = (): { readonly readings?: readonly ClaimReading[]; readonly readingsLeftOut?: ReadingsLeftOut } => {
    if (readings === undefined) return {};
    const kept = readings.kept();
    return kept.left_out === undefined ? { readings: kept.readings } : { readings: kept.readings, readingsLeftOut: kept.left_out };
  };
  // Each page request a reading named, by the id the readings use until
  // the record numbers them (`numberPageRequests`), and what the pages
  // had received on the latest reading.
  const pageRequestIds = new Map<PageRequest, number>();
  const pageRequestsById: PageRequest[] = [];
  const pageRequestId = (request: PageRequest): number => {
    let id = pageRequestIds.get(request);
    if (id === undefined) {
      id = pageRequestsById.length;
      pageRequestsById.push(request);
      pageRequestIds.set(request, id);
    }
    return id;
  };
  let latestPages: readonly PageReadingRecord[] | undefined;
  // When the latest reading ended, on the clock the browser's captures are
  // timed on, so the view says how long after the reading each file was
  // taken.
  let readingEndedAt: number | undefined;
  // Set once the fixtures are known: only a step whose observe reaches a
  // page gets a view, since a page another step left open is not what this
  // one read.
  let readsPages = false;
  const judgedViewField = async (): Promise<{ readonly judgedView?: JudgedView }> => {
    if (!readsPages || input.judgedViewDir === undefined || readingEndedAt === undefined) return {};
    // A claim that compares an ARIA snapshot already holds the tree it
    // judged, read within the reading; a second one taken later would only
    // be further from it.
    const ariaInClaims = step.claims.some((claim) => !isEachClaim(claim) && claim.compare === ARIA_SNAPSHOT_COMPARE);
    try {
      const dir = path.join(input.judgedViewDir, JUDGED_VIEW_DIR);
      await mkdir(dir, { recursive: true });
      const pages = await handle.viewJudgedPages(dir, JUDGED_VIEW_DIR, { aria: !ariaInClaims, readingEndedAt });
      if (pages.length === 0) return {};
      return { judgedView: { pages, ...(ariaInClaims ? { aria_in_claims: true as const } : {}) } };
    } catch {
      // A view that cannot be taken is evidence lost, never a reason to
      // change what the claims come to.
      return {};
    }
  };
  const pagesOf = (found: readonly PageAtReadingOf[]): readonly PageReadingRecord[] | undefined =>
    found.length === 0
      ? undefined
      : found.map((page) => ({
          as: page.as,
          page: page.page,
          url: page.url,
          last_response: page.last === null ? null : pageRequestId(page.last),
          in_flight: page.inFlight.map(pageRequestId),
        }));
  // The readings, the judged reading's pages when `judged`, and the
  // requests both name, numbered from 0 in the order the record shows
  // them.
  const pageFields = async (
    judged: boolean,
  ): Promise<{ readonly readings?: readonly ClaimReading[]; readonly readingsLeftOut?: ReadingsLeftOut; readonly pages?: readonly PageReadingRecord[]; readonly pageRequests?: readonly PageRequestRecord[] }> => {
    const kept = readingsField();
    const pages = judged ? latestPages : undefined;
    const numbered = numberPageRequests(kept.readings, pages);
    if (numbered.order.length === 0 && pages === undefined) return kept;
    const pageRequests = await handle.pageRequestRecords(numbered.order.map((id) => pageRequestsById[id]!));
    return {
      ...kept,
      ...(numbered.readings === undefined ? {} : { readings: numbered.readings }),
      ...(numbered.pages === undefined ? {} : { pages: numbered.pages }),
      pageRequests,
    };
  };
  // What each settled condition read on the last reading of the poll.
  let settledActuals: readonly JudgedClaim[] = [];
  const settledField = (end: PollEnd | undefined): { readonly settled?: SettledRecord } => {
    if (settled.length === 0) return {};
    const conditions = settled.map(describeSettled);
    if (end?.stop !== "settled") return { settled: { conditions } };
    const actuals = settledActuals.map((entry) => readingValue(entry.rawActual, entry.record.reason));
    return { settled: { conditions, stop: { reading: attempts, actuals } } };
  };
  // Why a poll that judged a claim broken stopped, on the failure's first
  // line, which is the one a run prints, so a reading that settled is never
  // mistaken for the timeout passing.
  const withPollEnd = (message: string, end: PollEnd | undefined): string => {
    if (settled.length === 0 || end === undefined || end.stop === "held") return message;
    const conditions = settled.map(describeSettled).join(" and ");
    const why =
      end.stop === "settled"
        ? `; the poll stopped on reading ${attempts}, before its ${end.timeoutMs} ms timeout, since readings ${attempts - 1} and ${attempts} settled (${conditions})`
        : `; the poll read until its ${end.timeoutMs} ms timeout, and no two consecutive readings settled (${conditions})`;
    const [first = "", ...rest] = message.split("\n");
    return [`${first}${redact(why, input.secrets) as string}`, ...rest].join("\n");
  };
  const judge = async (observed: Reader, end?: PollEnd): Promise<ValidatedStepOutcome> => {
    // Before the claims are judged, so the view is as near the reading as
    // the browser allows: a page that keeps changing (a toast, a spinner,
    // a "Saving..." badge) shows another state by the time the scenario
    // ends, which is when final.png is taken.
    const view = await judgedViewField();
    const judged = await evaluateClaims(step.claims, claimInputs(observed));
    const claims: ClaimExecution = {
      judged,
      observation: "observed",
      attempts: Math.max(attempts, 1),
      ...(await pageFields(true)),
      ...settledField(end),
      ...eventsField(),
      ...view,
    };
    const records = judged.map((entry) => entry.record);
    if (records.every((record) => claimPasses(record.outcome))) return { status: "passed", result: {}, fixtureUsage, claims };
    // A claim nukadoko failed to judge is never the criterion failing, so
    // it decides the kind even when another claim broke.
    const kind = records.some((record) => record.outcome === "unjudged") ? "claim_unjudged" : "claim_broken";
    return { status: "failed", error: { message: withPollEnd(failureMessage(records), end), kind }, thrown: undefined, fixtureUsage, claims };
  };
  // What a step whose reading did not end records: `unobserved` only when
  // `observe` itself threw; a fixture that failed to set up is the step's
  // own error, as for a step that runs. A deadline that passed while
  // `observe` ran, or between two readings, is `timeout`, and it is
  // nukadoko's limit rather than `observe` failing, so each claim is
  // `unjudged`, with the readings read so far.
  const readNothing = async (error: unknown, whileObserving: boolean): Promise<ValidatedStepOutcome> => {
    const caught = classifyCaughtError(error);
    const kind = caught === "timeout" ? "timeout" : whileObserving ? "unobserved" : caught;
    const timedOut = caught === "timeout" && whileObserving;
    const why =
      readings === undefined
        ? `${messageOf(error)} while observe ran, so no claim was judged`
        : `${messageOf(error)} while the poll read, so no claim was judged; the readings show what each reading before it read`;
    const judged = timedOut ? claimsEndedEarly(step.claims, claimInputs(noObservation), "unjudged", why) : unobservedClaims(step.claims, claimInputs(noObservation));
    // A poll that read a value before the deadline did observe.
    const read = readings !== undefined && readings.kept().readings.some((reading) => reading.error === undefined);
    return {
      status: "failed",
      error: { message: kind === "unobserved" ? `the step observed nothing, so no claim was judged: ${messageOf(error)}` : messageOf(error), kind },
      thrown: error,
      fixtureUsage,
      claims: { judged, observation: timedOut && read ? "observed" : "unobserved", attempts, ...(await pageFields(false)), ...settledField(undefined), ...eventsField() },
    };
  };
  // Static, so before any fixture is set up: a line whose docstring or
  // table states a value no claim reads is a criterion the step does not
  // judge, as `nuka check` reports (`claim-sentence-unread`).
  const unread =
    input.attachment === undefined ? null : sentenceUnreadReason(step.claims, step.observe !== undefined, input.attachment.key, input.attachment.kind, eventsShape);
  if (unread !== null) {
    const judged = claimsEndedEarly(step.claims, claimInputs(noObservation), "broken", unread);
    return {
      status: "failed",
      error: { message: failureMessage(judged.map((entry) => entry.record)), kind: "claim_broken" },
      thrown: undefined,
      fixtureUsage,
      claims: { judged, observation: "unobserved", attempts: 0 },
    };
  }
  if (testsPatterns(step.claims)) {
    try {
      startPatternWorker();
    } catch {
      // A worker that cannot start (`node --permission` without
      // --allow-worker) fails again when a pattern is tested, and that
      // claim is recorded as unjudged with the reason.
    }
  }
  handle.withholdResults(name);
  if (eventsPlans.length > 0) {
    const wait = step.timeout ?? Math.min(EVENTS_WAIT_MS, config.stepTimeout ?? EVENTS_WAIT_MS);
    const requests: EventsRequest[] = eventsPlans.flatMap((plan) =>
      "selection" in plan.resolved && "producer" in plan.source
        ? [{ key: plan.key, producer: plan.source.producer, selection: plan.resolved.selection, ...("service" in plan ? { service: plan.service } : {}) }]
        : [],
    );
    let read: Readonly<Record<string, EventsReadRecord>> = {};
    let failure = "nukadoko read no execution events for this key";
    try {
      if (requests.length > 0) read = await handle.readEvents(requests, Date.now() + wait);
    } catch (error) {
      failure = `nukadoko could not read the execution events: ${messageOf(error)}`;
    }
    if (Object.keys(read).length > 0) eventsRead = read;
    eventsSides = new Map(
      eventsPlans.map((plan): readonly [string, EventsCountSide] => {
        if ("problems" in plan.resolved) return [plan.key, { label: plan.label, broken: plan.resolved.problems.join("; ") }];
        if ("unchosen" in plan.source) return [plan.key, { label: plan.label, unjudged: plan.source.unchosen }];
        const record = read[plan.key];
        if (record === undefined) return [plan.key, { label: plan.label, unjudged: failure }];
        return [
          plan.key,
          {
            label: plan.label,
            of: plan.source.of,
            reading: { range: record.range, whole: record.whole, open: record.open, maybe: record.maybe },
            counted: record.counted,
            ...(record.left_out === undefined ? {} : { left_out: record.left_out }),
          },
        ];
      }),
    );
    stepBudget = budgetFrom(Date.now());
  }
  let fixtures: FixtureBag;
  try {
    const resolved = await resolveFixtures({
      names: stepFixtureNames(step),
      graph: input.fixtureGraph,
      ctx: handle.ctx,
      scenarioCache: input.scenarioCache,
      processCache: input.processCache,
      defaultTimeoutMs: config.fixtureTimeout,
    });
    fixtureUsage = resolved.usage;
    handle.beginStepRun(step, resolved.fixtures);
    fixtures = resolved.fixtures;
  } catch (error) {
    return readNothing(error, false);
  }
  const observe = step.observe;
  if (observe === undefined) return judge(noObservation);
  const inputCopies = observeInputCopies(args, withheld);
  if ("problem" in inputCopies) {
    // observe would receive a reference into a value step code holds, so
    // nothing it read could be trusted to be a reading of the system.
    const reason =
      `observe would receive args.${inputCopies.key}, which ${inputCopies.problem}, and observe receives only copies of its inputs, ` +
      "so observe did not run and no claim was judged";
    const judged = claimsEndedEarly(step.claims, claimInputs(noObservation), "unjudged", reason);
    return {
      status: "failed",
      error: { message: failureMessage(judged.map((entry) => entry.record)), kind: "claim_unjudged" },
      thrown: undefined,
      fixtureUsage,
      claims: { judged, observation: "unobserved", attempts: 0, ...eventsField() },
    };
  }
  const copies = inputCopies.copies;
  const takeObserved = (value: unknown): Reader | Promise<Reader> => {
    const reader = readerOf(takeReads(value, reads.observed));
    const shadowed = typeof value === "object" && value !== null && !types.isProxy(value) ? actualFromKeys.filter((key) => Object.hasOwn(value, key)) : [];
    if (shadowed.length > 0) shadowsOf.set(reader, new Set(shadowed));
    if (reads.ariaSnapshots.length === 0) return reader;
    return takeAriaSnapshots(value, reads.ariaSnapshots).then((taken) => {
      ariaOf.set(reader, ariaSnapshotReader(taken));
      return reader;
    });
  };
  // The snapshot is taken the moment observe returns, before anything else
  // runs: a value it returned and changes later (on a timer, in a promise
  // callback, on the next reading) is not what the claims read. An ARIA
  // snapshot asks the browser, so it comes after the plain ones, within
  // the same reading and under the same deadline.
  // A reading spans the call and the ARIA snapshots after it, so what the
  // pages had received is taken around both. Only for an `observe` that
  // reaches `page`, `context`, or `pageAs`, as `claim-poll-unstated`
  // reads it: a page another step left open is not what this one read.
  try {
    readsPages = stepNeeds(step, input.fixtureGraph).needsBrowser;
  } catch {
    readsPages = false;
  }
  const callObserve = (): Reader | Promise<Reader> => {
    attempts += 1;
    const reading = readsPages ? handle.beginPageReading() : undefined;
    const close = (): void => {
      readingEndedAt = Date.now();
      if (reading !== undefined) latestPages = pagesOf(reading.end());
    };
    let taken: Reader | Promise<Reader>;
    try {
      const returned: unknown = observe(fixtures, observeInputs(copies, withheld, name));
      taken = isThenable(returned) ? Promise.resolve(returned).then(takeObserved) : takeObserved(returned);
    } catch (error) {
      close();
      throw error;
    }
    if (!(taken instanceof Promise)) {
      close();
      return taken;
    }
    return taken.finally(close);
  };
  const poll = step.poll;
  if (poll === undefined || poll === false) {
    let value: Reader;
    try {
      value = await runWithTimeout(
        () => withStepsReachPlace({ kind: "step", name }, () => handle.recordingProcesses(() => Promise.resolve(callObserve()))),
        deadline.ms,
        "Step",
        name,
        deadline.source,
      );
    } catch (error) {
      return readNothing(error, true);
    }
    return judge(value);
  }
  // Set once the step's deadline fires, so a poll still running in the
  // background stops at its next reading instead of reading a system the
  // scenario has moved past.
  let abandoned = false;
  const clock = input.clock ?? WALL_CLOCK;
  const log = createReadingsLog();
  readings = log;
  const readingAt = (): string => new Date(clock.now()).toISOString();
  const read = async (): Promise<Reading> => {
    if (abandoned) throw new Error("the step's deadline passed");
    try {
      return { ok: true, value: await callObserve() };
    } catch (error) {
      log.add(failedReading(attempts, readingAt(), error));
      return { ok: false, error };
    }
  };
  // A value read for a judgment holds a poll only once two consecutive
  // readings read it the same: a judge judges the last reading, and a page
  // still changing would hand them a frame it then left.
  let judgedBefore: string | undefined;
  const judgeReading = async (value: unknown): Promise<{ readonly held: boolean; readonly settled: boolean }> => {
    const inputs = claimInputs(value as Reader);
    const judged = await evaluateClaims(step.claims, inputs);
    let isSettled = false;
    if (settled.length > 0) {
      settledActuals = await evaluateClaims(settled, inputs);
      isSettled = settledActuals.every((entry) => entry.record.outcome === "held");
    }
    const { reading, content } = readingOf(attempts, readingAt(), judged, settled.length > 0 ? isSettled : undefined, latestPages);
    log.add(reading, content);
    const judgedNow = canonicalJson(judged.filter((entry) => entry.record.outcome === "for-judgment").map((entry) => ("actual" in entry.record ? entry.record.actual : null)));
    const steady = judgedNow === "[]" || judgedNow === judgedBefore;
    judgedBefore = judgedNow;
    return { held: reading.held && steady, settled: isSettled };
  };
  // A poll does not outlast the step: the deadline's timer starts with the
  // poll, and the poll stops one interval before it, so its last reading
  // starts in time and is judged, where a poll longer than the step would
  // always end in the deadline, with no reading judged.
  const pollTimeout = deadline.ms === undefined ? poll.timeout_ms : Math.max(0, Math.min(poll.timeout_ms, deadline.ms - POLL_INTERVAL_MS));
  // Fixture setup can take longer than the reserve. Start the judging
  // budget with the poll's own timer, before the first observation.
  stepBudget = budgetFrom(Date.now());
  let polled: { readonly last: Reading; readonly attempts: number; readonly stop: PollStop };
  try {
    polled = await runWithTimeout(
      () => withStepsReachPlace({ kind: "step", name }, () => handle.recordingProcesses(() => pollReadings(read, judgeReading, pollTimeout, clock))),
      deadline.ms,
      "Step",
      name,
      deadline.source,
    );
  } catch (error) {
    abandoned = true;
    return readNothing(error, true);
  }
  if (!polled.last.ok) return readNothing(polled.last.error, true);
  return judge(polled.last.value as Reader, { stop: polled.stop, timeoutMs: pollTimeout });
}

/** How a poll ended, for the record and the failure message. */
interface PollEnd {
  readonly stop: PollStop;
  readonly timeoutMs: number;
}

/** Whether `value` is a promise or another thenable `observe` returned. A
 * Proxy is not asked: its snapshot refuses it without running a trap. */
function isThenable(value: unknown): value is PromiseLike<unknown> {
  if (typeof value !== "object" && typeof value !== "function") return false;
  if (value === null || types.isProxy(value)) return false;
  return typeof (value as { then?: unknown }).then === "function";
}

// --- nuka do ---

export interface ExecuteTypedStepInput {
  readonly name: string;
  readonly step: Step;
  readonly args: unknown;
  readonly handle: StepContextHandle;
  readonly fixtureGraph: FixtureGraph;
  readonly scenarioCache: FixtureCache;
  readonly processCache: FixtureCache;
  readonly config: Pick<NukadokoConfig, "fixtureTimeout" | "stepTimeout">;
  readonly argSide: (key: string) => ArgSide;
  readonly sentenceText: (key: string) => string | null;
  readonly filledFrom?: ReadonlyMap<string, FilledFrom>;
  readonly secrets: SecretSet;
  readonly eventsSource?: (key: string) => EventsSource;
  readonly filesSource?: (key: string) => FilesSource;
}

/** `args` is the validated value once validation passed, and the value
 * given otherwise, so a record never shows a key validation rejected or a
 * default it filled in silently. */
export type TypedStepOutcome =
  | {
      readonly status: "passed";
      readonly args: unknown;
      readonly result: unknown;
      readonly returnsDropped?: readonly ReturnsDrop[];
      readonly fixtureUsage: FixtureUsageEntry[];
      readonly claims?: ClaimExecution;
    }
  | {
      readonly status: "failed";
      readonly args: unknown;
      readonly error: { readonly message: string; readonly kind: ErrorKind };
      readonly fixtureUsage: FixtureUsageEntry[];
      readonly claims?: ClaimExecution;
    };

/** Validates the args, then runs the step through `runValidatedStep`.
 * `nuka do` runs a step through this function. */
export async function executeTypedStep(input: ExecuteTypedStepInput): Promise<TypedStepOutcome> {
  const claimArgs = snapshotClaimArgs(input.step, input.args);
  const argsResult = strictArgsSchema(input.step.args).safeParse(input.args);
  if (!argsResult.success) {
    return {
      status: "failed",
      args: input.args,
      error: { message: `args validation failed: ${formatValidationIssues(argsResult.error.issues)}`, kind: "args_invalid" },
      fixtureUsage: [],
    };
  }
  const outcome = await runValidatedStep({ ...input, args: argsResult.data, ...(claimArgs === undefined ? {} : { claimArgs }) });
  const claims = outcome.claims === undefined ? {} : { claims: outcome.claims };
  if (outcome.status === "passed") {
    return {
      status: "passed",
      args: argsResult.data,
      result: outcome.result,
      ...(outcome.returnsDropped === undefined ? {} : { returnsDropped: outcome.returnsDropped }),
      fixtureUsage: outcome.fixtureUsage,
      ...claims,
    };
  }
  return { status: "failed", args: argsResult.data, error: outcome.error, fixtureUsage: outcome.fixtureUsage, ...claims };
}
