import type { Finding } from "../finding/finding.js";
import type { RunLimit, RunLimitKind } from "../record/run-result.js";
import { stepRecordRelativeDir } from "../record/state-layout.js";
import type { ScenarioStatus, ScenarioStop } from "../record/scenario-record.js";
import type { UsedEntryWithResult } from "../record/types.js";
import type { WritableSink } from "../sink/writable-sink.js";
import { shellWord } from "../shell/shell-word.js";

// Responsibility: `nuka run`'s own progress output — what src/step/context.ts
// and src/compat/allure-runtime.ts used to call "a future progress-log
// feature" before this file existed. Every function
// here writes to stderr only; stdout's one-JSON-record-per-scenario contract
// (src/cli/run.ts) is untouched by any of it. Display only: nothing written
// here is read back by any command, so its exact
// wording is free to change without a compat concern.

/** One pickle step's own outcome, reported once it stops running.
 * `stepIndex` is 1-based ("step 3/20", how a person reads a position, not a
 * 0-based array index) — src/run/run-scenario.ts's `pushStepRecord` is the
 * one place that computes it, from that scenario's own `stepRecords.length`
 * right after appending, so it can never drift from the step actually being
 * reported. */
export interface StepProgressInfo {
  readonly stepIndex: number;
  readonly totalSteps: number;
  readonly status: "passed" | "failed" | "skipped";
  readonly durationMs: number;
  readonly text: string;
  /** The scenario record's `error.message` for this step, secrets already
   * redacted, present whenever `status` is `"failed"`. */
  readonly errorMessage?: string;
  /** `null` for a step that never began, so it has no step record. */
  readonly stepRecordId: string | null;
  /** The failed step record's `used`, already redacted with it. */
  readonly used?: readonly UsedEntryWithResult[];
}

export interface StepProgressOptions {
  /** Root-relative, as the config holds it: the record line names the step
   * record by the path a reader can open from the project root. */
  readonly stateDir: string;
  /** The run the step records belong to; they sit in its directory. */
  readonly runId: string;
}

// Playwright's assertion messages carry color codes; a CI log or a file
// shows them as literal escape noise.
const ANSI_ESCAPE = /\u001b\[[0-9;]*[A-Za-z]/g;

/** The first line of an error message that has any text in it, without
 * color codes and trailing space: enough to say why a step failed in one
 * line, while the step record keeps the whole message. A message with no
 * visible text reads `(no message)` so the line is never blank. */
export function firstErrorLine(message: string): string {
  return firstVisibleLine(message) ?? "(no message)";
}

// What Node writes to stderr for an uncaught error before the error itself:
// where it was thrown (an absolute path, a file URL, or a `node:` module,
// then `:<line>`), that source line, and a line of carets under it. A step
// that puts a program's stderr in its message prefixes it (`<cmd> exited 1:
// <stderr>`), so the location may follow a `: `. The three lines together
// are the only shape matched, because any other first line already says
// something about the failure and must stay.
const NODE_THROW_LOCATION = /^(?:(.*?): )?(?:node:|file:\/\/|\/|[A-Za-z]:[\\/]).*:\d+$/;
const CARETS = /^\s*\^+\s*$/;

// A first line that ends in a colon (`init exited 1:`) only introduces
// what follows, so alone it names no cause. It is joined to the next
// visible line, once: a second colon-ended line is shown as it is, so the
// result stays one line of the message and never a paragraph.
function firstVisibleLine(text: string, joinIntroduction = true): string | undefined {
  const lines = text.replace(ANSI_ESCAPE, "").split(/\r\n?|[\n\u2028\u2029]/);
  const first = lines.findIndex((line) => line.trim().length > 0);
  if (first === -1) return undefined;
  const firstLine = lines[first]!.trim();
  const location = NODE_THROW_LOCATION.exec(firstLine);
  if (location !== null && first + 2 < lines.length && CARETS.test(lines[first + 2]!)) {
    const error = firstVisibleLine(lines.slice(first + 3).join("\n"), joinIntroduction);
    if (error !== undefined) return location[1] === undefined ? error : `${location[1]}: ${error}`;
  }
  if (joinIntroduction && firstLine.endsWith(":")) {
    const next = firstVisibleLine(lines.slice(first + 1).join("\n"), false);
    if (next !== undefined) return `${firstLine} ${next}`;
  }
  return firstLine;
}

// The lines of a Playwright `expect` message that say what was compared:
// `Locator:`, `Expected:`, `Received:`, and an `Error:` such as "element(s)
// not found". The first line alone ("expect(locator).toHaveText(expected)
// failed") names the matcher and leaves out both values, which is the part
// a reader of stderr needs to tell a wrong page from a wrong expectation.
// The `Call log:` that follows is long and stays in the step record.
const ASSERTION_MATCHER_LINE = /^(?:Error: )?expect\(/;
const ASSERTION_DETAIL = /^(?:Locator|Expected|Received|Error)\b[^:]*:/;
const MAX_ASSERTION_DETAIL_LINES = 4;
const MAX_ASSERTION_DETAIL_LENGTH = 200;

/** The `Locator:`/`Expected:`/`Received:`/`Error:` lines of an `expect`
 * message, trimmed, after its `expect(...)` line and before its `Call
 * log:`, at most four, each cut to 200 characters. `[]` for a message with
 * no `expect(...)` line, so any other error keeps its one line. */
export function assertionDetailLines(message: string): string[] {
  const lines = message.replace(ANSI_ESCAPE, "").split(/\r\n?|[\n\u2028\u2029]/);
  const callLog = lines.findIndex((line) => line.trim() === "Call log:");
  const beforeCallLog = callLog === -1 ? lines : lines.slice(0, callLog);
  // The last `expect(` line, not the first visible one: `expect(value,
  // message)` puts the caller's message first, and that message can quote
  // text of its own (a command's stderr) that holds an `expect(` line.
  const matcher = beforeCallLog.findLastIndex((line) => ASSERTION_MATCHER_LINE.test(line.trim()));
  if (matcher === -1) return [];
  const details: string[] = [];
  for (const line of beforeCallLog.slice(matcher + 1)) {
    const trimmed = line.trim();
    if (!ASSERTION_DETAIL.test(trimmed)) continue;
    // Cut by code point, not by UTF-16 unit: a slice at a unit index can
    // split a surrogate pair and print half of an emoji as a lone surrogate.
    const codePoints = Array.from(trimmed);
    details.push(
      codePoints.length > MAX_ASSERTION_DETAIL_LENGTH
        ? `${codePoints.slice(0, MAX_ASSERTION_DETAIL_LENGTH).join("")}...`
        : trimmed,
    );
    if (details.length === MAX_ASSERTION_DETAIL_LINES) break;
  }
  return details;
}

/** A step the failed step read from, whose result was a process that
 * exited nonzero. */
export interface ExitedProducer {
  readonly step: string;
  readonly exitCode: number;
  /** The first visible line of the process's stderr; with none, its
   * stdout as `stdoutLine` reads it, after `stdout: `; with neither,
   * `(no output)`. */
  readonly outputLine: string;
}

const MAX_STDOUT_JSON_LENGTH = 200;

// A program run with --json prints its refusal on stdout and leaves stderr
// empty, so stderr alone would name no cause. A JSON stdout is shown
// compacted, because its first line is a bare `{` when it is pretty
// printed; it is cut by code point, as an expect detail is. Reading a
// field such as a finding's `code` would guess at one program's schema.
function stdoutLine(stdout: string): string | undefined {
  const text = stdout.replace(ANSI_ESCAPE, "").trim();
  if (text.length === 0) return undefined;
  let compact: string | undefined;
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      // JSON.stringify leaves U+2028 and U+2029 raw, and both end a line.
      compact = JSON.stringify(JSON.parse(text)).replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
    } catch {
      compact = undefined;
    }
  }
  if (compact === undefined) return firstVisibleLine(text);
  const codePoints = Array.from(compact);
  return codePoints.length > MAX_STDOUT_JSON_LENGTH ? `${codePoints.slice(0, MAX_STDOUT_JSON_LENGTH).join("")}...` : compact;
}

/** The `used` entries whose result has the shape `runCommand` returns, a
 * number `exitCode` other than 0 and a string `stderr`, in `used` order.
 * The shape is checked, not the step's name or contract, so any step that
 * returns a process result counts. A failed Then step that read an empty
 * stdout says nothing about why; the producer's exit code and stderr do,
 * and they are already on the step record. */
export function exitedProducers(used: readonly { readonly step: string; readonly result?: unknown }[] | undefined): ExitedProducer[] {
  const exited: ExitedProducer[] = [];
  for (const entry of used ?? []) {
    const result = entry.result;
    if (typeof result !== "object" || result === null) continue;
    const { exitCode, stderr, stdout } = result as { exitCode?: unknown; stderr?: unknown; stdout?: unknown };
    if (typeof exitCode !== "number" || exitCode === 0 || typeof stderr !== "string") continue;
    const fromStdout = typeof stdout === "string" ? stdoutLine(stdout) : undefined;
    const outputLine = firstVisibleLine(stderr) ?? (fromStdout === undefined ? "(no output)" : `stdout: ${fromStdout}`);
    exited.push({ step: entry.step, exitCode, outputLine });
  }
  return exited;
}

export interface StepFailure {
  readonly errorMessage: string | undefined;
  /** Root-relative path of the step record, or `null` when none was written. */
  readonly recordPath: string | null;
  /** The failed step record's `used`, when it read from earlier steps. */
  readonly used?: readonly { readonly step: string; readonly result?: unknown }[];
}

/** The lines that say why one step failed, unindented: the error's first
 * line, then what an `expect` compared (`assertionDetailLines`), then one
 * line per producer that exited nonzero, then where its step
 * record is. Kept apart from the stderr writer so a run summary in another
 * format can say the same thing the same way. */
export function formatStepFailure(failure: StepFailure): string[] {
  const lines = [firstErrorLine(failure.errorMessage ?? ""), ...assertionDetailLines(failure.errorMessage ?? "")];
  for (const producer of exitedProducers(failure.used)) lines.push(formatExitedProducer(producer));
  if (failure.recordPath !== null) lines.push(`record  ${failure.recordPath}`);
  return lines;
}

/** `used    <step>  exit <code>  <output line>` (`ExitedProducer.outputLine`). */
export function formatExitedProducer(producer: ExitedProducer): string {
  return `used    ${producer.step}  exit ${producer.exitCode}  ${producer.outputLine}`;
}

/** `<stateDir>/runs/<run_id>/steps/<id>`, the directory a run's step
 * record is written to (src/record/state-layout.ts). */
export function stepRecordPath(stateDir: string, runId: string, stepRecordId: string): string {
  return stepRecordRelativeDir(stateDir, runId, stepRecordId);
}

/** Seconds with one decimal, the unit a step or a scenario reads in. */
export function formatStepDuration(durationMs: number): string {
  return `${(Math.max(0, durationMs) / 1000).toFixed(1)}s`;
}

/** Builds this run's own step-progress callback — one instance per `nuka
 * run` invocation, built once by cli/run.ts and threaded unchanged into
 * every `runScenario` call, the same "build once, pass a callback" shape
 * `createTraceVersionWarner` (src/context/trace-actions.ts) already
 * established. Unlike that warner, this one never stops firing: a progress
 * line's whole point is to keep appearing for as long as the scenario runs.
 * One line, never wrapped (a long step name runs off the right edge rather
 * than break the one-step-one-line guarantee). */
export function createStepProgressLogger(
  stderr: WritableSink,
  options: StepProgressOptions,
): (info: StepProgressInfo) => void {
  return (info: StepProgressInfo): void => {
    // The status is the word a step record uses for the same outcome, so a
    // search of stderr for `failed` finds the step its record calls failed.
    let text =
      `  step ${info.stepIndex}/${info.totalSteps}  ${info.status}  ` +
      `${formatStepDuration(info.durationMs)}  ${info.text}\n`;
    if (info.status === "failed") {
      const failure = formatStepFailure({
        errorMessage: info.errorMessage,
        recordPath: info.stepRecordId === null ? null : stepRecordPath(options.stateDir, options.runId, info.stepRecordId),
        ...(info.used === undefined ? {} : { used: info.used }),
      });
      text += failure.map((line) => `      ${line}\n`).join("");
    }
    stderr.write(text);
  };
}

export interface ScenarioBoundary {
  readonly index: number;
  readonly total: number;
  readonly relativeFeaturePath: string;
  readonly line: number;
  readonly name: string;
}

/** One line per pickle, written by cli/run.ts right before that pickle's
 * own execution begins — unindented, unlike a step line, so a reader
 * scanning stderr can tell a scenario boundary apart from a step line at a
 * glance, without reading either line's own words. */
export function writeScenarioBoundary(stderr: WritableSink, boundary: ScenarioBoundary): void {
  stderr.write(
    `scenario ${boundary.index}/${boundary.total}  ${boundary.relativeFeaturePath}:${boundary.line}  ` +
      `${boundary.name}\n`,
  );
}

export interface ProofRunBoundary {
  readonly relativeFeaturePath: string;
  readonly line: number;
  readonly name: string;
  readonly environment: string;
  /** Which run of the cell this is, and how many `--proof-runs` asks. */
  readonly run: number;
  readonly of: number;
  /** Where the cell stands: a head control, or a system of `nuka run
   * --base`. A control when absent. */
  readonly where?: "control" | "base" | "old";
}

/** One line before a control cell runs again for proof
 * (src/run/verdict-table.ts's `needsProofRun`): apart from the numbered
 * scenario lines, whose total counts the selection, so a proof run never
 * reads as one scenario more than the run selected. */
export function writeProofRunBoundary(stderr: WritableSink, boundary: ProofRunBoundary): void {
  stderr.write(
    `proof run ${boundary.run}/${boundary.of}  ${boundary.relativeFeaturePath}:${boundary.line}  ${boundary.name}  (${boundary.where ?? "control"} in ${boundary.environment})\n`,
  );
}

export interface ScenarioStart {
  /** 1-based, the parent's own bucket number for the worker that is
   * running this scenario. */
  readonly worker: number;
  readonly relativeFeaturePath: string;
  readonly line: number;
  readonly name: string;
}

/** One line when a scenario *begins*, written only by a `--concurrency <n>`
 * run's parent (src/run/run-concurrent.ts). A serial run's own boundary
 * line above is already written at that moment, so it needs no second one;
 * a parallel run's is not, because the parent only hears from a worker when
 * a scenario ends, which leaves the last line of a hung run naming the
 * scenario before the one that hung.
 *
 * No index, deliberately: `writeScenarioBoundary`'s own number means "the
 * Nth to finish", and reusing it here would give one number two meanings in
 * one log. The worker number is what this line adds instead, so a reader
 * can tell which of several in-flight scenarios a later line belongs to. */
export function writeScenarioStarted(stderr: WritableSink, start: ScenarioStart): void {
  stderr.write(
    `scenario start  worker ${start.worker}  ${start.relativeFeaturePath}:${start.line}  ${start.name}\n`,
  );
}

/** One row of "where this run wrote" — `count` is omitted for a stream
 * this run either wrote in full or not at all (`allure`, `messages`),
 * never a count of anything. `kind` only decides the trailing slash: a
 * directory reads as one, a file (`messages.ndjson`) does not. Callers
 * pass only the rows this run actually has — this function has no "was
 * this really written" judgment of its own to make; see cli/run.ts's own
 * call site for which condition gates which row. */
export interface OutputLocation {
  readonly label: string;
  readonly relativePath: string;
  readonly kind: "dir" | "file";
  readonly count?: number;
}

const LABEL_WIDTH = 10;
const PATH_WIDTH = 30;

function formatOutputLocation(location: OutputLocation): string {
  const displayPath = location.kind === "dir" ? `${location.relativePath}/` : location.relativePath;
  const label = location.label.padEnd(LABEL_WIDTH);
  if (location.count === undefined) {
    return `${label}${displayPath}\n`;
  }
  // A path as long as the column still gets two spaces before its count.
  return `${label}${displayPath.padEnd(Math.max(PATH_WIDTH, displayPath.length + 2))}${location.count}\n`;
}

export function writeOutputLocations(stderr: WritableSink, locations: readonly OutputLocation[]): void {
  for (const location of locations) {
    stderr.write(formatOutputLocation(location));
  }
}

export interface RunSummary {
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  /** Executions a walk was stopped in (`nuka run --step`), not counted in
   * `failed`. */
  readonly stopped?: number;
  /** Required cells that never ran, as run.json's `counts.not_run`
   * counts them (a BeforeAll that failed first). */
  readonly notRun?: number;
  readonly durationMs: number;
}

export interface FailedScenario {
  readonly feature: string;
  readonly line: number;
  readonly scenario: string;
  readonly environment: string;
  /** The first line of the first error the record holds, a step's or a
   * hook's, when it holds one. */
  readonly error?: string;
  /** For a scenario a walk was stopped in: where, so its finding says a
   * stop, not a failure. */
  readonly stopped?: ScenarioStop;
}

/** What a failed scenario's finding carries, read from its record: the
 * first failed step's error, else the first failed hook's. */
export function failedScenarioOf(record: {
  readonly feature: string;
  readonly line: number;
  readonly scenario: string;
  readonly environment: string;
  readonly status?: ScenarioStatus;
  readonly stopped?: ScenarioStop;
  readonly steps: readonly { readonly error?: { readonly message: string } }[];
  readonly hooks: readonly { readonly error?: { readonly message: string } }[];
}): FailedScenario {
  const message = [...record.steps, ...record.hooks].find((entry) => entry.error !== undefined)?.error?.message;
  const first = message?.split(/\r?\n/).find((line) => line.trim() !== "")?.trim();
  return {
    feature: record.feature,
    line: record.line,
    scenario: record.scenario,
    environment: record.environment,
    ...(first !== undefined ? { error: first } : {}),
    ...(record.status === "stopped" && record.stopped !== undefined ? { stopped: record.stopped } : {}),
  };
}

/** How a run names one execution's condition: the command that runs a
 * failed scenario again in the same environment, after what ran before it
 * when the order matters (src/cli/run.ts), and whether a line names the
 * environment, which it does once the run has more than one. */
export interface RunConditions {
  readonly rerun: (scenario: { readonly feature: string; readonly line: number; readonly environment: string }) => string;
  readonly named: boolean;
}

/** `name`, or `name (environment)` in a run over several environments. */
export function scenarioLabel(scenario: string, environment: string, conditions: Pick<RunConditions, "named">): string {
  return conditions.named ? `${scenario} (${environment})` : scenario;
}

/** `1h 2m 3s`, the unit a whole run reads in. */
export function formatSummaryDuration(durationMs: number): string {
  const totalSeconds = Math.round(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  if (hours > 0 || minutes > 0) {
    parts.push(`${minutes}m`);
  }
  parts.push(`${seconds}s`);
  return parts.join(" ");
}

/** The one line `nuka run` used to leave to the exit code alone, written
 * once per invocation. */
export function writeRunSummary(stderr: WritableSink, summary: RunSummary): void {
  stderr.write(
    `${summary.total} scenario${summary.total === 1 ? "" : "s"}: ${summary.passed} passed, ` +
      `${summary.failed} failed${(summary.stopped ?? 0) > 0 ? `, ${summary.stopped} stopped` : ""}${(summary.notRun ?? 0) > 0 ? `, ${summary.notRun} not run` : ""}  (${formatSummaryDuration(summary.durationMs)})\n`,
  );
}

/** The executions of control cells, and the control cells that never
 * ran, as run.json's `counts.controls` and `counts.controls_not_run`
 * count them. */
export interface ControlCounts {
  readonly runs: number;
  readonly notRun: number;
}

/** The line a run with a control writes under the count line, so a
 * control's run, which may fail by design, is never read as a scenario's. */
export function writeControlCounts(stderr: WritableSink, counts: ControlCounts): void {
  if (counts.runs === 0 && counts.notRun === 0) return;
  stderr.write(`${counts.runs} control run${counts.runs === 1 ? "" : "s"}${counts.notRun > 0 ? `, ${counts.notRun} not run` : ""}\n`);
}

/** How many criteria the table calls each word. */
export interface CriteriaCounts {
  readonly held: number;
  readonly proven: number;
  readonly failed: number;
  /** The words only `nuka run --base` gives, present in such a run. */
  readonly unproven?: number;
  readonly moved?: number;
  readonly removed?: number;
}

/** The line after the scenario count for a run with a control cell or a
 * base: `criteria: <held> held, <proven> proven, <failed> failed`, and
 * under `--base` the unproven, moved, and removed counts too: the table's
 * verdicts, which the count of required executions above it does not
 * show. */
export function writeCriteriaCounts(stderr: WritableSink, counts: CriteriaCounts): void {
  const based =
    counts.unproven === undefined ? "" : `, ${counts.unproven} unproven, ${counts.moved ?? 0} moved, ${counts.removed ?? 0} removed`;
  stderr.write(`criteria: ${counts.held} held, ${counts.proven} proven, ${counts.failed} failed${based}\n`);
}

export interface RepeatTally {
  readonly feature: string;
  readonly line: number;
  readonly scenario: string;
  readonly environment: string;
  readonly passed: number;
  readonly total: number;
}

export interface RepeatTallyCollector {
  note(record: {
    readonly feature: string;
    readonly line: number;
    readonly scenario: string;
    readonly environment: string;
    readonly status: string;
  }): void;
  /** Every scenario seen, in first-seen order. */
  list(): RepeatTally[];
}

/** Counts, per scenario, how many of its executions passed: the one
 * fact a `--repeat` run exists to produce, kept as three display values
 * plus two counters per scenario rather than as every record. Keyed by
 * feature and line, the same identity a `:line` target names. */
export function createRepeatTally(): RepeatTallyCollector {
  const tallies = new Map<string, { feature: string; line: number; scenario: string; environment: string; passed: number; total: number }>();
  return {
    note(record): void {
      const key = `${record.feature}\u0000${record.line}\u0000${record.environment}`;
      const entry = tallies.get(key) ?? {
        feature: record.feature,
        line: record.line,
        scenario: record.scenario,
        environment: record.environment,
        passed: 0,
        total: 0,
      };
      entry.total += 1;
      if (record.status === "passed") entry.passed += 1;
      tallies.set(key, entry);
    },
    list(): RepeatTally[] {
      return [...tallies.values()];
    },
  };
}

/** After the failed list, one line per scenario that failed at least once
 * under `--repeat`: `repeat  <feature>:<line>  <name>  <passed> of <total>
 * passed`. A scenario that passed every time is already covered by the
 * summary, and a run without `--repeat` has nothing to say here, so both
 * stay silent. Neither "flaky" nor any other verdict is written: a
 * scenario failing every time is not flaky, and the count is what a
 * reader needs to decide. */
export function writeRepeatTallies(stderr: WritableSink, tallies: readonly RepeatTally[], conditions: Pick<RunConditions, "named">): void {
  for (const tally of tallies) {
    if (tally.passed === tally.total) continue;
    const name = scenarioLabel(tally.scenario, tally.environment, conditions);
    stderr.write(`repeat  ${tally.feature}:${tally.line}  ${name}  ${tally.passed} of ${tally.total} passed\n`);
  }
}

/** One `scenario-failed` finding per scenario record counted as a failure
 * by the summary, each with the command that reruns that scenario. The
 * caller retains these display values instead of retaining every record
 * from the run. */
export function failedScenarioFindings(failures: readonly FailedScenario[], conditions: RunConditions): Finding[] {
  return failures.map((failure) => {
    const name = scenarioLabel(failure.scenario, failure.environment, conditions);
    if (failure.stopped !== undefined) {
      const at = failure.stopped.line === null ? "" : ` (line ${failure.stopped.line})`;
      return {
        severity: "failed",
        code: "walk-stopped",
        file: failure.feature,
        line: failure.line,
        message: `${name}: the walk was stopped after step ${failure.stopped.after_step}${at} with nuka step stop, so the steps after it did not run; it did not fail, and the run exits 1 since nothing shows it holds`,
        do: conditions.rerun(failure),
      };
    }
    return {
      severity: "failed",
      code: "scenario-failed",
      file: failure.feature,
      line: failure.line,
      message: failure.error === undefined ? name : `${name}: ${failure.error}`,
      do: conditions.rerun(failure),
    };
  });
}

/** The command that runs one failed scenario again, alone, in the same
 * environment: a file-order run's rerun line. `rerunFlags` carries only
 * flags that change which system the scenario ran against (`--env`): a flag
 * that only shapes output stays out, so the line stays short enough to
 * copy. */
export function formatRerunCommand(failure: Pick<FailedScenario, "feature" | "line">, rerunFlags: readonly string[]): string {
  return ["nuka", "run", `${failure.feature}:${failure.line}`, ...rerunFlags].map(shellWord).join(" ");
}

/** The line after the criteria counts for a run with a limit: how many
 * entries run.json's `limits` holds of each kind, in the summary's order,
 * so an agent that reads only stderr knows a green run has gaps and the
 * field that lists them. Nothing for a run with none. */
export function writeLimitCounts(stderr: WritableSink, limits: readonly Pick<RunLimit, "kind">[]): void {
  if (limits.length === 0) return;
  const counts = new Map<RunLimitKind, number>();
  for (const limit of limits) counts.set(limit.kind, (counts.get(limit.kind) ?? 0) + 1);
  stderr.write(`limits: ${[...counts].map(([kind, count]) => `${count} ${kind}`).join(", ")} (run.json limits)\n`);
}
