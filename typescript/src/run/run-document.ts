import type { GherkinDocument, Pickle, Step as GherkinStep } from "@cucumber/messages";
import type { HttpLogEntry } from "../context/http-log-read.js";
import {
  CLAIM_VALUE_MAX_BYTES,
  type RunClaim,
  type RunScenario,
  type RunScenarioClaims,
  type RunStep,
  type RunUsed,
} from "../record/run-result.js";
import type { ScenarioRecord } from "../record/scenario-record.js";
import type { ClaimRecord, JudgedView, JudgedViewFile, ObservedCounts, StepRecord } from "../record/types.js";
import { valueDigest } from "./judgments.js";
import { underneathOfRecord } from "./underneath.js";

// Responsibility: one scenario's entry in run.json, built from the scenario
// as it ran and the step records it wrote. Pure: the caller reads the step
// records and knows the paths, the step names, and the rerun command.
//
// Each step carries what a reader needs to act on it without opening its
// step record: the line, the step it matched, the record path, and, for a
// failure, the message, the error kind, and the results it read. The
// declaration and the measurement (`mutates`, `observed`) ride along so the
// run summary can name a failed step's process, and a step's unmeasured
// actions, from run.json alone. A changed file's content stays in the step
// record, as a process's output does: run.json carries the path, the
// change, and the size. Args and the step's own result stay in the step record: they can be
// large, and nothing on the next decision needs them. A failed step's
// `used` results are the exception, because the failure often is what an
// upstream step returned (a process that exited nonzero, and its stderr).
// They are bounded (`boundUsedResult`): a 5 MB producer result would
// otherwise make a 5 MB run.json and `--json` document, and the producer's
// `record` still holds the whole value.

export interface RunScenarioInput {
  /** The step records the scenario cites, by id; `null` for one that could
   * not be read. */
  readonly stepRecords: ReadonlyMap<string, StepRecord | null>;
  /** The line of the scenario's step at this index, or `null`. */
  readonly stepLine: (index: number) => number | null;
  /** The one step name a line's text matches, or `null`. */
  readonly stepName: (text: string) => string | null;
  /** A step record's path, as run.json names it: relative to the run
   * directory. */
  readonly recordPath: (stepRecordId: string) => string;
  /** The scenario's evidence directory, as run.json names it: relative to
   * the run directory. */
  readonly evidenceDir: string;
  /** The command that reruns this scenario, used when it failed. */
  readonly rerun: string;
  /** Whether the step at this index is in Then position, as the pickle
   * reads it (an And or But takes the keyword before it). */
  readonly inThen: (index: number) => boolean;
  /** What a step name is: a claim step, a step that runs, or a compat
   * step; `null` for a name the vocabulary does not hold. */
  readonly stepKind: (name: string) => "claim" | "run" | "compat" | null;
  /** The lines of a step record's http.jsonl, parsed; empty when the
   * record names none, `null` when the file could not be read. */
  readonly httpLog: (stepRecord: StepRecord) => readonly (HttpLogEntry | null)[] | null;
  /** The `@expects:` tags the scenario ran under that read, as
   * `expectsTagsOf` writes them. */
  readonly expects: readonly string[];
}

/** Whether the scenario wrote a file into its own evidence directory: the
 * final screenshot, a hook's trace chunk, or a hook's attachment. A
 * scenario that wrote none leaves an empty directory, which `nuka run`
 * removes once the run is over, and its run.json entry names no evidence. */
export function wroteScenarioEvidence(record: ScenarioRecord): boolean {
  return (
    record.evidence.screenshots.length > 0 ||
    record.hooks.some(
      (hook) =>
        hook.trace !== undefined ||
        (hook.named_traces?.length ?? 0) > 0 ||
        (hook.declared?.attachments?.length ?? 0) > 0,
    )
  );
}

/** The most a used result's JSON takes in run.json, in UTF-8 bytes. */
export const USED_RESULT_MAX_BYTES = 4096;
/** The most of one string field a bounded preview keeps, in characters:
 * enough for the first lines of a process's stderr. */
export const USED_PREVIEW_STRING_CHARS = 1024;

function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value) ?? "null", "utf8");
}

/** A used result as run.json carries it: the value itself when its JSON
 * fits `USED_RESULT_MAX_BYTES`, or else a preview with `truncated` and the
 * whole value's size. The preview keeps an object's top-level numbers,
 * booleans, and nulls, and the start of each top-level string, in key
 * order, each one that still fits, so `exitCode` and the first line of `stderr`
 * survive; any other value previews as `null`. Pure. */
export function boundUsedResult(result: unknown): { readonly result: unknown; readonly truncated?: true; readonly result_bytes?: number } {
  const bytes = jsonBytes(result);
  if (bytes <= USED_RESULT_MAX_BYTES) return { result };
  let preview: unknown = null;
  if (typeof result === "object" && result !== null && !Array.isArray(result)) {
    const kept: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(result)) {
      const shown =
        typeof value === "string"
          ? value.slice(0, USED_PREVIEW_STRING_CHARS)
          : typeof value === "number" || typeof value === "boolean" || value === null
            ? value
            : undefined;
      if (shown === undefined) continue;
      kept[key] = shown;
      if (jsonBytes(kept) > USED_RESULT_MAX_BYTES) {
        delete kept[key];
      }
    }
    preview = kept;
  }
  return { result: preview, truncated: true, result_bytes: bytes };
}

function usedOf(stepRecord: StepRecord, recordPath: (id: string) => string): RunUsed[] | undefined {
  if (stepRecord.status !== "failed" || stepRecord.used === undefined || stepRecord.used.length === 0) return undefined;
  return stepRecord.used.map((entry) => ({ step: entry.step, record: recordPath(entry.step_record_id), ...boundUsedResult(entry.result) }));
}

/** A claim value whose JSON fits `CLAIM_VALUE_MAX_BYTES` as it is, or the
 * start of its JSON text and the whole value's size. Pure. */
function boundClaimValue(value: unknown): { readonly value: unknown; readonly bytes?: number } {
  const text = JSON.stringify(value) ?? "null";
  const bytes = Buffer.byteLength(text, "utf8");
  if (bytes <= CLAIM_VALUE_MAX_BYTES) return { value };
  return { value: text.slice(0, CLAIM_VALUE_MAX_BYTES), bytes };
}

function boundComparison<T extends { readonly actual?: unknown; readonly expected?: unknown }>(claim: T): T {
  let bounded: T = claim;
  if (Object.hasOwn(claim, "actual")) {
    const actual = boundClaimValue(claim.actual);
    bounded = { ...bounded, actual: actual.value, ...(actual.bytes === undefined ? {} : { actual_bytes: actual.bytes }) };
  }
  if (Object.hasOwn(claim, "expected")) {
    const expected = boundClaimValue(claim.expected);
    bounded = { ...bounded, expected: expected.value, ...(expected.bytes === undefined ? {} : { expected_bytes: expected.bytes }) };
  }
  return bounded;
}

/** The claims of a step record, as run.json carries them. Pure. */
export function claimsForRun(claims: readonly ClaimRecord[]): RunClaim[] {
  return claims.map((claim) =>
    "each" in claim
      ? {
          ...claim,
          each: {
            ...claim.each,
            where: claim.each.where?.map((entry) => boundComparison(entry)),
            claims: claim.each.claims.map((entry) => boundComparison(entry)),
            results: claim.each.results.map((item) =>
              item.selected
                ? {
                    ...item,
                    ...(item.where === undefined ? {} : { where: item.where.map((entry) => boundComparison(entry)) }),
                    claims: item.claims.map((entry) => boundComparison(entry)),
                  }
                : { ...item, where: item.where.map((entry) => boundComparison(entry)) },
            ),
          },
        }
      : withValueDigest(boundComparison(claim), claim),
  );
}

/** `observed` without the content of each changed file. */
function observedForRun(observed: ObservedCounts): ObservedCounts {
  if (!Array.isArray(observed.files)) return observed;
  return { ...observed, files: observed.files.map(({ content: _content, ...rest }) => rest) };
}

/** The claims of a scenario's step records, counted by outcome. Pure. */
export function scenarioClaims(stepRecords: readonly (StepRecord | null)[]): RunScenarioClaims {
  const counts = { held: 0, broken: 0, unobserved: 0, unjudged: 0, "for-judgment": 0 };
  for (const stepRecord of stepRecords) {
    for (const claim of stepRecord?.claims ?? []) counts[claim.outcome] += 1;
  }
  return {
    held: counts.held,
    broken: counts.broken,
    ...(counts.unobserved > 0 ? { unobserved: counts.unobserved } : {}),
    ...(counts.unjudged > 0 ? { unjudged: counts.unjudged } : {}),
    ...(counts["for-judgment"] > 0 ? { for_judgment: counts["for-judgment"] } : {}),
  };
}

/** What judged a scenario in which no claim on a Then line was judged,
 * or `undefined` for one in which at least one was: held, broken, or
 * unjudged, read from the step records. It is decided from what was
 * judged, not from what the lines bind: a claim step that never ran (an
 * earlier step failed), that observed nothing, or whose claims were
 * somehow empty judged nothing, and a scenario that passed with no claim
 * judged must not read as judged. A claim step on a Given, When, or `*`
 * line is not the scenario's criterion (`claims-outside-then`), so its
 * claims do not count. `judgment` when every claim judged in Then
 * position was a judged-as claim, which a judgment decides and no compare
 * does; `compat` when a compat step is bound in Then position, since it
 * may have judged by throwing, and `nothing` otherwise. Pure. */
export function judgedBy(
  names: readonly (string | null)[],
  inThen: (index: number) => boolean,
  stepKind: RunScenarioInput["stepKind"],
  stepRecords: readonly (StepRecord | null)[],
): "compat" | "nothing" | "judgment" | undefined {
  const thenIndexes = names.flatMap((_, index) => (inThen(index) ? [index] : []));
  const thenClaims = thenIndexes.flatMap((index) => stepRecords[index]?.claims ?? []);
  if (thenClaims.some((claim) => claim.outcome !== "unobserved" && claim.outcome !== "for-judgment")) return undefined;
  // A Then whose only claims a reader judges compared nothing: no system
  // can show it failing, and its judgment is what decides it.
  if (thenClaims.some((claim) => claim.outcome === "for-judgment")) return "judgment";
  const compat = thenIndexes.some((index) => {
    const name = names[index];
    return name !== null && name !== undefined && stepKind(name) === "compat";
  });
  return compat ? "compat" : "nothing";
}

export function buildRunScenario(record: ScenarioRecord, input: RunScenarioInput): RunScenario {
  const steps = record.steps.map((entry, index): RunStep => {
    const stepRecord = entry.step_record_id === null ? null : (input.stepRecords.get(entry.step_record_id) ?? null);
    const used = stepRecord === null ? undefined : usedOf(stepRecord, input.recordPath);
    const kind = stepRecord?.status === "failed" ? stepRecord.error.kind : null;
    const underneath = stepRecord === null ? undefined : underneathOfRecord(stepRecord.page_events, input.httpLog(stepRecord), stepRecord.http_log_failed, stepRecord.http_omitted);
    return {
      line: input.stepLine(index),
      text: entry.text,
      step: input.stepName(entry.text),
      status: entry.status,
      step_record_id: entry.step_record_id,
      record: entry.step_record_id === null ? null : input.recordPath(entry.step_record_id),
      ...(stepRecord === null
        ? entry.step_record_id === null
          ? {}
          : { record_unreadable: true as const }
        : { mutates: stepRecord.mutates, observed: observedForRun(stepRecord.observed) }),
      ...(entry.error === undefined ? {} : { error: { kind, message: entry.error.message } }),
      ...(used === undefined ? {} : { used }),
      ...(entry.after_step_end === undefined ? {} : { after_step_end: entry.after_step_end }),
      ...(stepRecord?.claims === undefined
        ? {}
        : {
            claims: claimsForRun(stepRecord.claims),
            ...(stepRecord.observation === undefined ? {} : { observation: stepRecord.observation }),
            ...(stepRecord.attempts === undefined ? {} : { attempts: stepRecord.attempts }),
            ...(stepRecord.settled === undefined ? {} : { settled: stepRecord.settled }),
            ...(stepRecord.pages === undefined ? {} : { pages: stepRecord.pages }),
            ...(stepRecord.page_requests === undefined ? {} : { page_requests: stepRecord.page_requests }),
            ...(stepRecord.judged_view === undefined || entry.step_record_id === null
              ? {}
              : { judged_view: judgedViewForRun(stepRecord.judged_view, input.recordPath(entry.step_record_id)) }),
          }),
      ...(stepRecord?.events_read === undefined ? {} : { events_read: stepRecord.events_read }),
      ...(underneath === undefined ? {} : { underneath }),
    };
  });
  const stepRecords = record.steps.map((entry) => (entry.step_record_id === null ? null : (input.stepRecords.get(entry.step_record_id) ?? null)));
  const judged = judgedBy(
    steps.map((entry) => entry.step),
    input.inThen,
    input.stepKind,
    stepRecords,
  );
  const claims = scenarioClaims(stepRecords);
  return {
    scenario_record_id: record.scenario_record_id,
    feature: record.feature,
    line: record.line,
    scenario: record.scenario,
    environment: record.environment,
    status: record.status,
    ...(record.stopped === undefined ? {} : { stopped: record.stopped }),
    started_at: record.started_at,
    finished_at: record.finished_at,
    ...(record.browser === undefined ? {} : { browser: record.browser }),
    steps,
    hooks: record.hooks,
    ...(wroteScenarioEvidence(record) ? { evidence: { ...record.evidence, dir: input.evidenceDir } } : {}),
    ...(record.teardown_errors === undefined ? {} : { teardown_errors: record.teardown_errors }),
    ...(record.status !== "passed" ? { do: input.rerun } : {}),
    ...(input.expects.length === 0 ? {} : { expects: input.expects }),
    claims,
    ...(judged === undefined ? {} : { judged_by: judged }),
  };
}

/** Every step's line in the document, by the gherkin step id a pickle step
 * names first. */
export function gherkinStepLines(document: GherkinDocument): Map<string, number> {
  const lines = new Map<string, number>();
  const add = (steps: readonly GherkinStep[] | undefined): void => {
    for (const step of steps ?? []) lines.set(step.id, step.location.line);
  };
  for (const child of document.feature?.children ?? []) {
    add(child.background?.steps);
    add(child.scenario?.steps);
    for (const ruleChild of child.rule?.children ?? []) {
      add(ruleChild.background?.steps);
      add(ruleChild.scenario?.steps);
    }
  }
  return lines;
}

/** The line of each of a pickle's steps, or `null` where the document has
 * none for it. */
export function pickleStepLines(pickle: Pickle, lines: ReadonlyMap<string, number>): (index: number) => number | null {
  return (index) => {
    const id = pickle.steps[index]?.astNodeIds[0];
    return id === undefined ? null : (lines.get(id) ?? null);
  };
}

/** A step record's `judged_view` as run.json holds it: each file named
 * from the run directory, where summary.md is, by joining it to `record`,
 * the step record's directory as run.json names it. A step record names
 * its files from its own directory, so it reads the same wherever the run
 * directory is copied; the summary links from the run directory. Pure. */
export function judgedViewForRun(view: JudgedView, record: string): JudgedView {
  const under = (file: JudgedViewFile | null): JudgedViewFile | null => (file === null ? null : { ...file, file: `${record.replace(/\/+$/, "")}/${file.file}` });
  return { ...view, pages: view.pages.map((page) => ({ ...page, screenshot: under(page.screenshot), aria: under(page.aria) })) };
}

/** A claim as run.json carries it, with the digest a judgment cites when
 * it is a judged-as claim that read its value: taken of the whole value
 * the step record holds, before run.json cuts a long one. Pure. */
function withValueDigest<T extends object>(bounded: T, claim: ClaimRecord): T {
  if ("each" in claim || claim.outcome !== "for-judgment" || !Object.hasOwn(claim, "actual")) return bounded;
  return { ...bounded, value_digest: valueDigest(claim.actual) };
}
