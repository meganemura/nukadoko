import type { ChildProcess } from "node:child_process";
import { readdirSync, readFileSync, rmdirSync } from "node:fs";
import path from "node:path";
import { type Pickle, PickleStepType } from "@cucumber/messages";
import { analyzeRunSelectionKeepingSteps } from "../check/analyze.js";
import { checkBindings } from "../check/binding-check.js";
import { declaresDoneCallback, RUN_HOOK_ARG_COUNT } from "../check/done-callback.js";
import { matchPickleStepText } from "../check/feature-check.js";
import { registerAllureRuntime } from "../compat/allure-runtime.js";
import { hookApplies, validateTagExpression } from "../compat/tag-expression.js";
import { CONFIG_FILE_NAME, loadConfig } from "../config/load-config.js";
import { loadProgram } from "../config/load-program.js";
import type { Program, ProgramRecipe } from "../config/program-schema.js";
import { namesPlaceholder, placeholderRefusal, renamedPlaceholderRefusal } from "../program/placeholders.js";
import { createSystemStarter, serviceRootRefusal, type StartedSystem, type SystemBuilds, type SystemStep } from "../program/system.js";
import { applySystemEnv, primaryOf } from "../program/system-view.js";
import { loadEnvFiles } from "../context/env.js";
import { parseHttpLog } from "../context/http-log-read.js";
import { createRequestScreenWarner, createTraceVersionWarner } from "../context/trace-actions.js";
import { setStepsReach } from "../context/steps-reach.js";
import { discoverSteps, type DiscoveryResult } from "../discover/discover-steps.js";
import { buildFixtureGraph } from "../fixture/graph.js";
import { createFixtureCache, teardownFixtureCache } from "../fixture/resolver.js";
import { probeVersion } from "../environment/probe-version.js";
import {
  DEFAULT_ENVIRONMENT_NAME,
  defaultEnvironmentNames,
  resolveEnvironment,
  type ResolvedEnvironment,
} from "../environment/resolve-environment.js";
import { hookDisplayTitle } from "../record/scenario-record.js";
import { buildStepBindings, type StepBinding } from "../run/match-step.js";
import { probeGitState, probeWorkingTree } from "../run/probe-git.js";
import { runConcurrentPickles } from "../run/run-concurrent.js";
import {
  createStepProgressLogger,
  type FailedScenario,
  failedScenarioFindings,
  failedScenarioOf,
  writeOutputLocations,
  writeRunSummary,
  writeScenarioBoundary,
  writeProofRunBoundary,
  writeCriteriaCounts,
  writeControlCounts,
  writeLimitCounts,
  writeRepeatTallies,
  createRepeatTally,
  formatRerunCommand,
  type ControlCounts,
  type CriteriaCounts,
  type RunConditions,
} from "../run/progress-log.js";
import { buildTable, executionOutcome, foldCell, foldHeadCell, hasRequiredCell, judgedRowFindings, leftOutText, needsProofRun, plannedSystemCells, rolesOf, rowsWithoutRequiredCell, type ExecutionOutcome, type TableEnvironment } from "../run/verdict-table.js";
import { expectsTagsOf, readCriterionTags, roleIn, type CellRole } from "../condition/condition.js";
import type { CountedGroup } from "../execution-events/counted.js";
import type { FlagEvaluation, ServedRequest } from "../execution-events/format.js";
import type { ListedPlaces } from "../execution-events/lists.js";
import { flagRows } from "../run/flag-rows.js";
import { comparePaths } from "../run/path-view.js";
import { ownFieldsOf, readChangeIntent, type ChangeIntent } from "../run/intent-file.js";
import { intentFindings, judgeIntent } from "../run/intent-view.js";
import { routeRows } from "../run/route-rows.js";
import { BaseSetupError, criterionKey, GitRefError, oldPlaces, prepareBase, projectRelativeText, resolveRef, type PreparedBase } from "../run/base-run.js";
import { runTreePass, stopTreeWorkers, type TreeTarget } from "../run/tree-pass.js";
import type { SecretSet } from "../secrets/types.js";
import { shellWord } from "../shell/shell-word.js";
import { exitCodeForSignal, installProcessSignalHandlers, runOnce, type ProcessSignal } from "../run/process-signal.js";
import { openWalk, restartCommand, type WalkHandle } from "../run/walk-files.js";
import { generateRunId } from "../run/run-id.js";
import { inRunOrder, orderFlags, orderText, readOrder, replayTargets, runCommand } from "../run/run-order.js";
import { missingDisplay, withHeaded } from "../run/headed.js";
import { findRepeatedScenarioPrefixes } from "../run/repeated-prefix.js";
import { limitsOf, renderRunSummary, writeRunSummaryFiles } from "../run/run-summary.js";
import { judgmentFindings, judgmentsOpen, withBaseJudgments, withJudgments, type JudgmentEntry } from "../run/judgments.js";
import { changedJudgmentFiles, judgmentEntriesAtCommit, judgmentFileOf, readJudgmentFile } from "../run/judgment-file.js";
import { buildRunScenario, gherkinStepLines, pickleStepLines } from "../run/run-document.js";
import { judgedEarlyFindings, readingsToRecount, withAfterSystemStop } from "../run/events-after-stop.js";
import { demotingFailure, unexpectedFailureFindings, unseenExpectationNotes } from "../run/underneath.js";
import { commandRefusedFindings } from "../run/command-refused.js";
import { undeclaredWriteFindings } from "../run/undeclared-writes.js";
import { RUN_FILE_DIRS, relativeToRun, runRelativeDir, stepRecordRelativeDir } from "../record/state-layout.js";
import { readStepRecordsForScenario } from "../report/step-records.js";
import { readOwnVersion } from "../version.js";
import { writeRunSources } from "../record/run-sources.js";
import { resolveProjectName } from "../report/allure/identity.js";
import {
  countScenarios,
  RED_VERDICTS,
  runResultRelativePath,
  writeRunResult,
  type RunFields,
  type RunLimit,
  type RunScenario,
  type RunSystem,
  type RunSystemName,
} from "../record/run-result.js";
import type { ScenarioRecord } from "../record/scenario-record.js";
import { applyRetention, formatRetention } from "../record/retention.js";
import {
  doneCallbackMessage,
  pendingOrSkippedMessage,
  runScenario,
  runWithTimeout,
} from "../run/run-scenario.js";
import { DirectoryTargetLineError, parseFeatureTarget, selectPickles } from "../run/select-pickles.js";
import { buildSecretSet } from "../secrets/build-secret-set.js";
import { registeredSecrets, startRunSecrets } from "../secrets/registered.js";
import { fixtureTeardownWarning, redact, redactString, versionProbeWarning } from "../secrets/redact.js";
import { classifyEnvFiles } from "../secrets/classify-env-files.js";
import {
  formatFixtureDefinitionIssues,
  formatFixtureIssues,
  knownFixtureNames,
  validateFixtureDefinitions,
  validateStepFixtures,
} from "../fixture/validate-fixtures.js";
import type { FixtureOutcome } from "../step/fixture-types.js";
import { isClaimStep } from "../step/define-step.js";
import { formatFromIssues, registeredStepPredicate, validateStepFrom } from "../step/validate-from.js";
import { asFinding, writeCheckIssueLines } from "./check.js";
import { formatFinding, warningSink, type Finding } from "../finding/finding.js";
import { checkCodeFix } from "../check/codes.js";
import { readCount } from "./option-defaults.js";
import type { RefusalCode } from "./refusal-codes.js";
import { FAILED_EXIT_CODE, REFUSED_EXIT_CODE, RefusalError, formatEnvelope, refusalOf, withHint, writeStopped, type Hint } from "./refusal.js";
import type { WritableSink } from "../sink/writable-sink.js";
import { finalizeOpenRequests, installChannelPatches } from "../context/create-context.js";

// Responsibility: `nuka run`'s work, kept out of run-cli.ts so it is
// unit-testable without going through yargs (same split as cli/do.ts).
// Two phases, matching docs/spec.md's "Running"/"Records" split:
//
//   1. Setup. A malformed feature target (missing file, invalid `:line`,
//      a parse failure: src/run/select-pickles.ts), a config or discovery
//      error, or an unknown `--env` name. None of these write anything: the
//      run never started, so there is nothing to attest to. An error
//      `nuka check` reports for the selected scenarios is a setup failure
//      too (src/check/analyze.ts's `analyzeRunSelectionKeepingSteps`),
//      unless `--no-check` skips that check: a scenario that can only fail
//      is not worth a browser and minutes. The check's discovery is the one
//      the run executes, so a step file is imported once either way.
//   2. Execution. From the first pickle onward, every pickle that begins
//      executing gets a scenario record no matter what happens inside it
//      (src/run/run-scenario.ts). Every scenario starts with no browser
//      state: one that needs login state gets it from a fixture or a Given
//      step its feature names.
//
// Computed once, at the top of the execution phase, and shared by every
// scenario and step record in the run: the version probe, `ctx.env`, the
// SecretSet, `runId` (src/run/run-id.ts), and `git` (src/run/probe-git.ts).
// The set is built before the probe's warning is written. That warning is
// the probe function's own text and can carry a value loaded from an
// untracked env file, and it goes to stderr, not into a scenario record.
// `resolvedEnv.policy` is passed into every `runScenario` call.
// src/run/run-scenario.ts owns the refusal and the backstop, because both
// need a per-step, per-position view this module does not have.
//
// `registerAllureRuntime()` runs once, at the top of the execution phase,
// never in setup: a setup failure writes nothing, so there is no pickle for
// it to matter to yet. Its restore callback runs in that phase's own
// `finally`, nested inside the outer `finally` that stops the signal
// handlers. Every pickle shares that one registered `TestRuntime`. src/run/run-scenario.ts repoints which
// collector is active per pickle and per step or hook boundary.
//
// Each pickle carries its own feature's `gherkinDocument`
// (`SelectedFeature.gherkinDocument`, src/run/select-pickles.ts) into
// `runScenario`. A directory target spans more than one file, so each
// pickle carries the document of the file it came from, via the
// `{ feature, pickle }` pairs `flatPickles` builds.
//
// `buildStepBindings` receives `compatParameterTypes`. `discoverSteps`'s
// `instantiateCompatWorld` and `compatHooks` are threaded into every
// `runScenario` call. Every registered hook's tag expression, if any, is
// validated once in the setup phase, before any pickle runs. An unsupported
// tag expression is unsupported for the whole invocation, not for one
// pickle, so discovering it only when a matching pickle is selected would
// make a project-wide failure look scenario-dependent.
//
// BeforeAll and AfterAll run here, not in src/run/run-scenario.ts. They
// belong to this whole `nuka run` invocation, not to any one pickle, the
// same reason `registerAllureRuntime` is called once here. They sit
// immediately around the pickle loop, after every setup-phase failure path
// has already returned, and they are skipped when `flatPickles` is empty:
// a run that executes nothing has nothing for them to prepare or tear down.
// `BeforeAll` failing skips the pickle loop, and `AfterAll` is still
// attempted (the same Before/After asymmetry src/run/run-scenario.ts uses,
// one level up). Neither has a record of its own. These hooks report
// through stderr and this function's exit code, the same channel setup
// failures already use. `runWithTimeout`, `doneCallbackMessage`, and
// `pendingOrSkippedMessage` come from src/run/run-scenario.ts rather than
// being copied here.
//
// `from`'s structural validation (`validateStepFrom` in
// src/step/validate-from.ts) is a setup-phase fatal: stderr and exit 1, no
// scenario written. It runs once for the invocation right after `bindings`
// builds, never once per pickle. It is scoped to the step names this run's
// selected pickles resolve to (`usedStepNames`, via the same
// `checkBindings` and `matchPickleStepText` seam src/check/from-order.ts
// reuses), not the whole vocabulary. A broken `from` on a step this
// invocation never binds is not this invocation's refusal. `nuka check` is
// where a project-wide finding belongs. The scenario-order guard
// (docs/spec.md "Chaining steps") is a separate check, once per pickle,
// inside src/run/run-scenario.ts, because it needs that pickle's own step
// order.
//
// A `:line` target that selects fewer scenarios than its file holds makes
// the run `selection: partial`, in run.json and in the summary's header,
// so a summary pasted onto a pull request is not read as the whole
// feature (docs/spec.md "Scenarios (the scripted path)"). The summary is
// where that reader looks; a stderr line would say it only to the person
// who already chose the line.
//
// Progress lines (src/run/progress-log.ts) go to stderr, never stdout.
// stdout's one-JSON-record-per-scenario contract stays a machine contract.
// `onStepEnd` is built once and threaded into every `runScenario`
// call. The progress has no TTY check. A CI log wants the same progress. The records
// on stdout are written only under `--records`, and under `--json` none of
// these lines is written at all (see `runRun`).
//
// The Markdown run summary (src/run/run-summary.ts) is the reader-facing
// counterpart of those stderr lines. Every written record is noted as it is
// written, by this file at concurrency 1 and through `onRecord` above it,
// and the summary is written once, after AfterAll and process fixture
// teardown, so its verdict is the exit code's. It is written before the
// output locations so that list can name it, and after run.json, so a
// run.json that could not be written is in the summary as the failure it
// is.
//
// Each environment's pass runs against one system (src/program/system.ts):
// when the tree has a program, the system is built, prepared, and
// served before the pass's BeforeAll, and stopped after its process
// fixtures are torn down, since a fixture's teardown may still talk to
// it. A system that does not start fails the pass, and its scenarios are
// cells that did not run. The system's env is set on this process for the
// pass, so a step and every child it starts read it as the program does,
// and run.json names each system (`systems`).
//
// `--concurrency` above 1 diverts to src/run/run-concurrent.ts, in one
// branch after every setup-phase check (bindings, from, fixtures, tag
// expressions) and before `registerAllureRuntime`. Those checks still run
// once, project-wide, so a higher concurrency refuses the same broken
// project concurrency 1 would, before spawning a worker. A target that
// names one feature file drops concurrency back to 1 instead of refusing
// (the comment above that branch says why). From there, the execution-phase code below is what a concurrency-1
// run always takes.
//
// `--base <ref>` adds the base and the old system (docs/spec.md "Verdicts").
// The ref is resolved before the config loads, so a ref that names nothing,
// or a shallow clone that lacks it, is refused before anything runs. The
// comparison and the trees are made once the run has an id and before
// head's pass (src/run/base-run.ts), so the trees hold head's working tree
// as the run found it. After head's pass, its proof runs included, each
// row's head cells decide which base and old cells it needs
// (src/run/verdict-table.ts's `plannedSystemCells`), and each tree runs
// them, one environment at a time, against a system built from that tree
// (src/run/tree-pass.ts). Their records are run.json entries with
// `system`, keyed to the head row they are a cell of, and the trees are
// removed before run.json is written. Where both programs name
// `{events}`, the base system also runs, once and for run.json's `paths`
// alone, each row whose head cell is required and ran and that no base
// cell runs, so a criterion that did not change still shows what the code
// change did to its path. Such an entry carries `for_paths` and is no
// cell, so the table, the proof runs, and the verdicts never read it.
// Where head's program names `{events}`, the base tree is made for this
// alone too, when no row is new or changed: a refactor's evidence is that
// its unchanged criteria did the same at the base.

/** The `nuka check` codes that mean a step's pattern did not build at all
 * (src/check/binding-check.ts's own classification of a pattern error, plus
 * an invalid `config.parameterTypes` entry, which leaves no registry to
 * build any pattern against). A pattern that did not build matches nothing,
 * which is what the pre-run warning below is about; every other binding
 * issue leaves a pattern that still matches. */
const UNBUILDABLE_PATTERN_CODES: ReadonlySet<string> = new Set([
  "unnamed-capture",
  "invalid-capture-key",
  "unterminated-capture",
  "unknown-parameter-type",
  "pattern-syntax-error",
  "pattern-error",
  "parameter-type-invalid",
]);

// One environment a run executes under: what `--env <name>` resolves to,
// and what follows from it before the first scenario runs.
interface EnvironmentPass {
  readonly resolvedEnv: ResolvedEnvironment;
  /** The name a worker resolves, or null for the implicit `default` a run
   * with no `--env` falls back to. */
  readonly envArg: string | null;
  readonly envVars: Readonly<Record<string, string>>;
  readonly secrets: SecretSet;
  readonly targetVersion: string | undefined;
}

export interface RunRunOptions {
  /** Findings the invocation raised before the command ran, such as a
   * missing config file, which `--json` carries in the envelope. */
  notices?: readonly Finding[];
  rootDir: string;
  /** `<feature[:line]>` or directory targets. None means `featuresDir`,
   * the same default `nuka check` walks (without `additionalFeatureDirs`,
   * which only `nuka check` reads). */
  featureArgs: readonly string[];
  /** `false` under `--no-check`: skip the static check this run otherwise
   * performs over its own selection before it executes anything. */
  check: boolean;
  /** `--env`, in the order given. Empty selects the environments that
   * declare conditions, or `default` when none does
   * (src/environment/resolve-environment.ts's `defaultEnvironmentNames`).
   * Each selected scenario runs once per environment, in this order. */
  envs: readonly string[];
  /** `--tag`, in the order given: a scenario runs only when its tags meet
   * every expression. Empty selects by the targets alone. */
  tags: readonly string[];
  /** `--records`: write each scenario's run.json entry to stdout, one per
   * line, as the scenario finishes. The line is not held back for a
   * step's `program_log_late`, which the system's stop adds to run.json
   * later: a consumer of the stream gets each scenario when it ends.
   * Without it stdout stays empty, terminal or not. */
  records: boolean;
  /** `--json`: print run.json on stdout at the end, and no scenario
   * entry stream, so stdout holds exactly one JSON document. */
  json: boolean;
  /** `--concurrency` as the command line gave it; default 1 (cli/run-cli.ts's own `??`). At
   * 1, every other paragraph in this file's own header describes what
   * happens — the branch near this function's own `restoreAllureRuntime`
   * call is the only place a value above 1 changes anything (docs/spec.md
   * "Scenarios (the scripted path)"). */
  concurrency: number | string;
  /** `--repeat` as the command line gave it; default 1. Above 1, every selected scenario
   * runs that many times in this one invocation, whole selection first
   * and then again, each execution its own scenario record under the one
   * run_id. Exists for a failure that reproduces one time in several: the
   * alternative is a shell loop of `nuka run`, which spreads the evidence
   * over that many run ids, and the run summary reads one.
   * Under `--concurrency`, each worker repeats its own files; a target
   * naming one file still runs at 1 (docs/spec.md "Scenarios"). */
  repeat: number | string;
  /** `--proof-runs` as the command line gave it; default 2. A control cell whose Then
   * failed runs again until it has broken the same claim at the same line
   * this many times, or a run disagrees (src/run/verdict-table.ts). */
  proofRuns: number | string;
  /** `--base <ref>`: compare each criterion with the commit `ref` names,
   * and run the base and the old system for the rows that need them.
   * `undefined` without it. */
  base?: string;
  /** `--step`: walk one execution of one scenario, pausing after each
   * step until `nuka step` answers (src/run/walk-files.ts). */
  step?: boolean;
  /** `--headed`: launch the browser `ctx.page()` opens with a window,
   * over the config's `browser.headless` (src/run/headed.ts). */
  headed?: boolean;
  /** `--order` as given: `file` (the default when absent), `shuffled`,
   * or `shuffled:<seed>` (src/run/run-order.ts). */
  order?: string;
  /** `$GITHUB_STEP_SUMMARY` as the CLI read it, `undefined` when unset or
   * empty. Passed in rather than read here so a test decides it. */
  stepSummaryPath: string | undefined;
  stdout: WritableSink;
  stderr: WritableSink;
  /** Redacts these secrets from what project code prints on the process
   * stdout and stderr, a worker's lines the parent relays included;
   * absent when the streams are not the process's. */
  redactProjectOutput?: (secrets: SecretSet) => void;
}

/** Whether a system of this recipe writes execution events: nukadoko
 * serves it, and its program names {events} (src/program/system.ts). */
function writesEvents(recipe: ProgramRecipe | null): boolean {
  return recipe !== null && recipe.services.some((service) => service.reach.kind === "serve" && namesPlaceholder(service, "events"));
}

/** What an execution the base ran for paths alone came to, in a cell's
 * words, since no cell holds it. */
function forPathsOf(execution: RunScenario, inThen: (index: number) => boolean): NonNullable<RunScenario["for_paths"]> {
  const { outcome, line } = foldCell([executionOutcome(execution, inThen)]);
  return { outcome, ...(line === undefined ? {} : { line }) };
}

/** The step records row, when the run wrote a scenario. Scenarios have no
 * directory of their own to name: run.json holds them. */
function stepsLocation(
  rootDir: string,
  stateDir: string,
  runId: string,
  scenariosWritten: number,
): Array<{ label: string; relativePath: string; kind: "dir" | "file"; count?: number }> {
  const relativePath = path.join(runRelativeDir(stateDir, runId), RUN_FILE_DIRS.steps);
  return [...(scenariosWritten > 0 ? [{ label: "steps", relativePath, kind: "dir" as const, count: stepRecordsIn(path.join(rootDir, relativePath)) }] : [])];
}

// The step records the directory holds, read from it: a tree system's
// worker writes its records there too, so a tally of head's passes alone
// would print a count of a directory that holds more.
function stepRecordsIn(dir: string): number {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
  } catch {
    return 0;
  }
}

/** The `nuka check` that reports the errors a run stopped over, as check
 * accepts it: check reads whole files and refuses a `:line` target, so
 * each targeted file is named once, without its line. */
export function checkCommandFor(targets: readonly string[], envs: readonly string[]): string {
  const files = [...new Set(targets.map((target) => parseFeatureTarget(target).relativePath))];
  return ["nuka check", ...files.map(shellWord), ...envs.flatMap((name) => ["--env", shellWord(name)])].join(" ");
}

/** Why a run selected no scenario. When `--env` left every scenario out,
 * the fix says what a run without `--env` selects in this project, and
 * the `do:` line is that run only when those environments meet every
 * targeted scenario, since `nuka check` refuses one they do not
 * (`condition-unmet`). Otherwise it names the first environment of the
 * program that meets every scenario, or else one that meets some,
 * and there is none when no environment meets any. When the targets hold
 * no scenario, only an edit gets past it. The `do:` line keeps `--order`
 * as it was given (`givenOrder`). Pure. */
export function nothingSelectedFinding(
  targets: readonly string[],
  givenTargets: readonly string[],
  envs: readonly string[],
  leftOutTags: readonly (readonly string[])[],
  program: Pick<Program, "environments" | "defaultEnvironments"> | null,
  programFile: string,
  givenOrder: readonly string[] = [],
): Finding {
  const leftOut = leftOutTags.length;
  if (leftOut === 0) {
    return {
      severity: "failed",
      code: "nothing-selected",
      message: `no scenario to run in ${targets.join(", ")}, so nothing was checked`,
      fix: "Add a scenario to the feature files the targets name, or name a target that holds one.",
    };
  }
  const environments = program?.environments ?? {};
  const tableEnvironment = (name: string): TableEnvironment => ({ name, conditions: Object.hasOwn(environments, name) ? environments[name]?.conditions : undefined });
  const meetsEach = (names: readonly string[]): boolean => leftOutTags.every((tags) => hasRequiredCell(tags, names.map(tableEnvironment)));
  const meetsAny = (name: string): boolean => leftOutTags.some((tags) => hasRequiredCell(tags, [tableEnvironment(name)]));
  const defaults = defaultEnvironmentNames(program);
  const chosenBy =
    program?.defaultEnvironments !== undefined
      ? `defaultEnvironments in ${programFile}`
      : defaults[0] === DEFAULT_ENVIRONMENT_NAME
        ? "no environment declares conditions"
        : "the environments that declare conditions";
  const without = `A run without --env selects ${defaults.join(", ")} (${chosenBy})`;
  const run = (env: readonly string[]): string => ["nuka run", ...[...givenTargets, ...env, ...givenOrder].map(shellWord)].join(" ");
  const message = `no scenario to run: the conditions of the ${leftOut} selected ${leftOut === 1 ? "scenario" : "scenarios"} hold in no environment --env names (${envs.join(", ")}), so nothing was checked`;
  const them = leftOut === 1 ? "it" : "them";
  if (meetsEach(defaults)) {
    return { severity: "failed", code: "nothing-selected", message, fix: `${without}, which meets ${them}.`, do: run([]) };
  }
  const candidates = [...Object.keys(environments), ...(Object.hasOwn(environments, DEFAULT_ENVIRONMENT_NAME) ? [] : [DEFAULT_ENVIRONMENT_NAME])].filter((name) => !envs.includes(name));
  const other = candidates.find((name) => meetsEach([name])) ?? candidates.find(meetsAny);
  if (other === undefined) {
    return {
      severity: "failed",
      code: "nothing-selected",
      message,
      fix: `${without}, which does not meet ${them} either, and no environment of ${programFile} meets ${them}. Declare the conditions ${leftOut === 1 ? "it needs" : "they need"} on an environment, or change ${leftOut === 1 ? "its" : "their"} tags.`,
    };
  }
  return {
    severity: "failed",
    code: "nothing-selected",
    message,
    fix: `${without}, which does not meet ${them} either. ${other} meets ${meetsEach([other]) ? them : "some of them"}.`,
    do: run(["--env", other]),
  };
}

export async function runRun(options: RunRunOptions): Promise<number> {
  const { rootDir, stepSummaryPath, stderr } = options;
  const notices = options.notices ?? [];
  // Under `--step`, the walk this run records. Every way the run stops
  // before its scenario runs ends it as not run, with what the run printed,
  // so a `nuka step` waiting for it reports the reason, not a timeout.
  let walk: WalkHandle | undefined;
  const stopRun = (findings: readonly Finding[], exitCode: number): number => {
    walk?.end({ how: "not-run", exit_code: exitCode, findings });
    return writeStopped({ json: options.json, stdout: options.stdout, stderr, command: "run" }, findings, exitCode);
  };
  const refused = (error: unknown, code: RefusalCode = "unexpected-error", hint?: Hint, before: readonly Finding[] = []): number =>
    stopRun([...notices, ...before, refusalOf(error, code, "run", hint)], REFUSED_EXIT_CODE);
  // The records are on disk, and the `run` line names run.json. An
  // agent's shell is no terminal and reads stdout together with stderr, so
  // a stream that was on by default would put a line of JSON per scenario
  // between its progress lines. A reader that wants the stream asks for it.
  const stdout: WritableSink = !options.json && options.records ? options.stdout : { write: () => true };
  // What a person watches the run by: progress, where it wrote, the count,
  // the failed and rerun lines, and notices about the selection. Under
  // `--json` the document holds the result, and an agent's shell reads both
  // streams as one, so these lines would sit around the document. A warning
  // about something that went wrong still goes to `stderr`.
  const progress: WritableSink = options.json ? { write: () => true } : stderr;
  // Every warning and failure is a finding. Text writes it to stderr when
  // it happens; `--json` keeps it for the one document, so stderr stays
  // empty and the document says everything the run found.
  const runFindings: Finding[] = [...notices];
  // The secrets the process stderr is redacted with (step-stdout.ts). A
  // finding can quote what project code printed, such as a line a worker
  // wrote on its stdout, so run.json and the summary redact it with the
  // same set and read as stderr did.
  let printedSecrets: SecretSet = [];
  const redactOutput = (secrets: SecretSet): void => {
    printedSecrets = [...printedSecrets, ...secrets];
    options.redactProjectOutput?.(secrets);
  };
  const warn = (raw: Finding): void => {
    const finding = printedSecrets.length === 0 && registeredSecrets().length === 0 ? raw : (redact(raw, printedSecrets) as Finding);
    runFindings.push(finding);
    if (!options.json) stderr.write(formatFinding(withHint(finding)));
  };
  const warnings = (code: string): WritableSink => warningSink(code, warn);

  // A count flag reaches here as the text it was given (cli/run-cli.ts),
  // so a value that is no whole number of 1 or more, a word or a fraction
  // alike, is refused here, in the same "any failure here writes nothing"
  // phase every other setup check below already belongs to, with the text
  // itself quoted back.
  const repeat = readCount(options.repeat);
  if (repeat === undefined) {
    return refused(`--repeat must be a whole number of 1 or more (got ${options.repeat}).`, "invalid-value");
  }
  const concurrency = readCount(options.concurrency);
  if (concurrency === undefined) {
    return refused(`--concurrency must be a whole number of 1 or more (got ${options.concurrency}).`, "invalid-value");
  }
  const proofRuns = readCount(options.proofRuns);
  if (proofRuns === undefined) {
    return refused(`--proof-runs must be a whole number of 1 or more (got ${options.proofRuns}).`, "invalid-value");
  }
  // A seed nukadoko draws is drawn here, once, so every line that names
  // the order names the same one.
  const order = readOrder(options.order);
  if (order === undefined) {
    return refused(`--order must be file, shuffled, or shuffled:<seed> with a whole number from 0 to 4294967295 (got "${options.order}").`, "invalid-value");
  }
  // A command printed before the run starts keeps `--order` as it was
  // given: a seed is drawn for a run, and this one did not start.
  const givenOrder = options.order === undefined ? [] : ["--order", options.order];
  const headed = options.headed === true;
  // Resolved once, before anything runs: a ref that names nothing, or a
  // project outside git, has nothing to compare against, and a run that
  // judged every row `new` would claim a comparison it did not make. A
  // shallow clone that lacks the ref is told how to fetch it.
  let baseRef: { ref: string; commit: string } | undefined;
  // A walk refuses --base once it is recorded, below: nothing to resolve.
  if (options.base !== undefined && options.step !== true) {
    const resolved = await resolveRef(rootDir, options.base);
    if ("problem" in resolved) {
      if (resolved.problem === "outside-git") return refused(resolved.message, "base-outside-git");
      if (resolved.problem === "git-failed") return refused(projectRelativeText(resolved.message, rootDir), "base-git-failed");
      if (resolved.problem === "shallow") return refused(resolved.message, "base-shallow", resolved.fetch === undefined ? undefined : { do: resolved.fetch });
      return refused(resolved.message, "base-ref-unknown", { do: "git log --oneline" });
    }
    baseRef = { ref: options.base, commit: resolved.commit };
  }
  // The intent the change declares (docs/intent.md), read before any system
  // starts, since a step's path counts a writer's own kinds by the fields
  // it names, and the base's system and head's must count them alike.
  let changeIntent: ChangeIntent | undefined;
  let intentUnread: string | undefined;
  if (baseRef !== undefined) {
    try {
      changeIntent = await readChangeIntent(rootDir, baseRef.commit);
    } catch (error) {
      intentUnread = error instanceof Error ? error.message : String(error);
    }
  }
  const ownFields = changeIntent === undefined ? undefined : ownFieldsOf(changeIntent.intent);

  // This whole invocation's own start — read
  // again just before the summary line is written, near this function's own
  // `return`, so that line's own elapsed time covers the whole invocation
  // (config load and discovery included), not just the pickle loop.
  const invocationStartedAt = new Date();

  // Before the config and the step files load: a module that copies
  // `fetch` or `http.request` while it loads keeps whatever it copied, and
  // the channel patches (src/context/channels.ts) see only calls that go
  // through them.
  installChannelPatches();

  // --- Setup phase: any failure here writes nothing. ---
  let config;
  let program;
  let programFile = CONFIG_FILE_NAME;
  try {
    config = withHeaded(await loadConfig(rootDir), headed);
    const loaded = await loadProgram(rootDir);
    program = loaded?.program ?? null;
    programFile = loaded?.fileName ?? programFile;
  } catch (error) {
    return refused(error);
  }
  // The values the run learns while it runs start empty for each
  // invocation (src/secrets/registered.ts), and keep for every pass.
  startRunSecrets(config.secrets.redactFields);
  const featureArgs = options.featureArgs.length === 0 ? [config.featuresDir] : options.featureArgs;
  // Recorded as soon as the state directory is known, so a refusal from
  // here on reaches a `nuka step` waiting for this walk.
  // `--headed` stays on every command that starts the walk again: the
  // person who watched it watches the next one too.
  const walkTarget = [...featureArgs, ...options.envs.flatMap((name) => ["--env", name]), ...(headed ? ["--headed"] : [])].map(shellWord).join(" ");
  if (options.step === true) {
    const opened = openWalk({
      rootDir,
      stateDir: config.stateDir,
      target: walkTarget,
      ...(options.json ? {} : { announce: (text: string) => stderr.write(text) }),
    });
    if ("refused" in opened) return refused(opened.message, "walk-in-progress", { do: "nuka step wait" });
    walk = opened;
  }
  // A window with no display to open on would fail at the first step that
  // opens a page, after the steps before it ran: refused before anything
  // runs, as a person who asked to watch has nothing to watch. After the
  // walk is recorded, so a `nuka step wait` reports this end.
  const noDisplay = headed ? missingDisplay(process.platform, process.env) : undefined;
  if (noDisplay !== undefined) return refused(noDisplay, "headed-no-display");
  // Without `--env`, the environments that declare conditions, since the
  // scenarios name the conditions they need; `default` when none does.
  const envs = options.envs.length > 0 ? options.envs : defaultEnvironmentNames(program);
  // Only the implicit `default` goes without a name on a rerun line or to
  // a worker: every other environment, chosen or not, is named.
  const implicitDefault = options.envs.length === 0 && envs.length === 1 && envs[0] === DEFAULT_ENVIRONMENT_NAME;

  // One environment twice would run every scenario twice under the same
  // name, and its cells could not be told apart.
  const repeated = envs.filter((name, index) => envs.indexOf(name) !== index);
  if (repeated.length > 0) {
    return refused(`--env names ${[...new Set(repeated)].map((name) => `"${name}"`).join(", ")} more than once`, "invalid-value");
  }
  // A rerun line has to land in the same environment the failure came from.
  // A run that ran only the implicit `default` names none, since a rerun
  // without `--env` runs there again.
  const envFlagsOf = (environment: string): string[] => (implicitDefault ? [] : ["--env", environment]);
  const rerunFlags = options.envs.flatMap((name) => ["--env", name]);

  let resolvedEnvs: ResolvedEnvironment[];
  try {
    resolvedEnvs = envs.map((name) => resolveEnvironment(config, program, name, !implicitDefault));
  } catch (error) {
    return refused(error);
  }

  // Installed for the serial execution path, once that path's process
  // cache exists, and under `--base` before the trees are made, which a
  // signal must remove. A signal before either still takes the default
  // action: nothing has been built. `stop()` in the `finally` below
  // removes it on a normal return.
  let processSignal: ProcessSignal | undefined;
  // The trees of `--base`, removed on every way out of the run.
  let prepared: PreparedBase | undefined;
  try {
    if (walk !== undefined) {
      // A walk waits on a person between steps, and a signal is what ends a
      // pause nobody answers. Installed now, so a signal at any point of
      // the walk tears down what ran and records the walk as interrupted.
      const recorded = walk;
      processSignal = installProcessSignalHandlers();
      processSignal.setExitRecord((signal, exitCode) => recorded.end({ how: "interrupted", exit_code: exitCode, signal }));
      if (repeat > 1 || options.base !== undefined) {
        return refused(
          `nuka run --step walks one execution of one scenario, and ${repeat > 1 ? `--repeat ${repeat} runs it ${repeat} times` : "--base runs it in more than one system"}`,
          "step-needs-one-scenario",
          { do: restartCommand(walkTarget) },
        );
      }
    }
    // An expression `--tag` cannot read would otherwise select by a guess.
    for (const expression of options.tags) {
      try {
        validateTagExpression(expression);
      } catch {
        return refused(
          `--tag ${JSON.stringify(expression)} is not an expression nuka run reads: give "@name" or "not @name", and repeat --tag for a scenario that has to meet more than one`,
          "invalid-value",
        );
      }
    }
    const tagFlags = options.tags.flatMap((expression) => ["--tag", expression]);
    // A `:line` target already names its scenario, so a tag could only
    // leave it out, and a partial run would not say which of the two did.
    const lineTarget = options.tags.length === 0 ? undefined : featureArgs.find((featureArg) => parseFeatureTarget(featureArg).line !== null);
    if (lineTarget !== undefined) {
      return refused(`--tag selects among whole files, and ${JSON.stringify(lineTarget)} already names one scenario`, "invalid-value", {
        fix: "Drop --tag to run that scenario, or drop the :line to select by tag in its file.",
      });
    }
    // `--tag` narrows the selection before the check, so the check covers
    // what runs, and a worker reads the kept lines as it reads a `:line`.
    let leftOutByTags = 0;
    // The files before `--tag`: one whose every scenario the tags left out
    // still stands in a ref's comparison, as one `--env` leaves out does.
    let beforeTags: ReturnType<typeof selectPickles>["features"] | undefined;
    const meetsTags = (pickle: Pickle): boolean => options.tags.every((expression) => hookApplies(expression, pickle.tags.map((tag) => tag.name)));
    const select = (): ReturnType<typeof selectPickles> | { refused: unknown } => {
      try {
        const selection = selectPickles(rootDir, featureArgs);
        if (options.tags.length === 0) return selection;
        beforeTags = selection.features;
        leftOutByTags = 0;
        const features = selection.features.flatMap((feature) => {
          const kept = feature.pickles.filter(meetsTags);
          leftOutByTags += feature.pickles.length - kept.length;
          if (kept.length === feature.pickles.length) return [feature];
          return kept.length === 0 ? [] : [{ ...feature, pickles: kept, selectedLines: kept.map((pickle) => pickle.location?.line ?? 0) }];
        });
        return { ...selection, features };
      } catch (error) {
        if (error instanceof DirectoryTargetLineError) {
          const command = runCommand([...error.targetsWithoutLine, ...rerunFlags, ...tagFlags, ...givenOrder]);
          return { refused: new RefusalError("line-on-directory", error.message, { do: command }) };
        }
        return { refused: error };
      }
    };

    // The static check runs before execution, so a step file that fails to
    // import is reported the way `nuka check` reports it, grouped and with
    // its line, rather than as the first import error discovery happens to
    // throw. It needs the selection first, and its discovery is the one
    // this run executes, so every step file is imported once. Under
    // `--no-check`, discovery keeps its place ahead of selection.
    let selected: ReturnType<typeof selectPickles> | null = null;
    let discovery: DiscoveryResult;
    if (options.check) {
      const selection = select();
      if ("refused" in selection) return refused(selection.refused);
      selected = selection;
      let analysis;
      try {
        // The names --env gave, not the selection they resolve to: the check
        // reports condition-unmet for the default selection alone.
        analysis = await analyzeRunSelectionKeepingSteps(rootDir, selected.features, options.envs);
      } catch (error) {
        return refused(error);
      }
      const { report } = analysis;
      if (report.errors.length > 0) {
        // The errors print in check's grammar ahead of the refusal; in
        // text the import-failure fold applies, as `nuka check` prints it.
        if (!options.json) writeCheckIssueLines(report.errors, [], stderr);
        const count = report.errors.length;
        return refused(
          `nuka run did not start: nuka check reports ${count} ${count === 1 ? "error" : "errors"} for these scenarios`,
          "check-errors",
          {
            fix: "Correct each error the findings name, or pass --no-check to run anyway.",
            do: checkCommandFor(options.featureArgs, options.envs),
          },
          options.json ? report.errors.map((issue) => asFinding("error", issue)) : [],
        );
      }
      discovery = analysis.discovery;
    } else {
      try {
        discovery = await discoverSteps(rootDir, config.featuresDir);
      } catch (error) {
        return refused(error);
      }
    }
    const { vocabulary, compatParameterTypes, instantiateCompatWorld, compatHooks, customWorld, compatRunHooks, defaultTimeoutMs } =
      discovery;

    // Every registered hook's own tag expression is validated here — a
    // setup failure, same family as the parameterTypes collision
    // below, not attributable to any one pickle.
    try {
      for (const hook of compatHooks) {
        if (hook.tags !== undefined) {
          validateTagExpression(hook.tags);
        }
      }
    } catch (error) {
      return refused(error);
    }

    if (selected === null) {
      const selection = select();
      if ("refused" in selection) return refused(selection.refused);
      selected = selection;
    }

    // The files a target named whole, read before the order below lists
    // each file's lines: a rerun names such a file whole once all of it ran.
    const wholeFiles = new Set(selected.features.filter((feature) => feature.selectedLines === null).map((feature) => feature.relativePath));
    // In the run's order from here on, so every pass, every worker, each
    // proof round, and the base and the old system, whose targets are read
    // from `flatPickles` below, run what they run in this one order. A base
    // or an old cell is a row's comparison with its head cell, and one that
    // ran after other scenarios than head's did could differ for that
    // reason and not for the change it compares.
    selected = { ...selected, features: inRunOrder(selected.features, order) };

    // Flattened once, here, into the `{ feature, pickle }` pairs every use
    // below actually needs: `selected.features` stays grouped by file for
    // sources.json, but every other use (counting,
    // the from/fixture checks, the pickle loop itself) wants one ordered
    // sequence across every file, each pickle still paired with *its own*
    // feature's `relativePath`/`gherkinDocument`, never a stray shared one.
    const targetedPickles = selected.features.flatMap((feature) =>
      feature.pickles.map((pickle) => ({ feature, pickle })),
    );

    // A `:line` target that leaves out other scenarios of its file, or a
    // `--tag` that leaves out a scenario, makes the run cover less than
    // the files it names. run.json says so, and the summary says so in its
    // header, so a summary is not read as the whole feature.
    const selection: RunFields["selection"] = targetedPickles.length < selected.totalPickles ? "partial" : "full";

    // Under `--env`, a criterion no named environment meets would have
    // only control cells, and nothing it showed would count. It is not
    // run, and the table and the summary count it, so naming one
    // environment runs what applies there: a hook failure's `do:` line,
    // which names one, runs as printed. Without `--env` the program
    // chose the environments and is expected to cover every condition a tag
    // names, so `nuka check` reports such a criterion (`condition-unmet`)
    // and a run under `--no-check` keeps its red row. Workers select by
    // the same `selected`, so a file keeps only the lines that run.
    const tableEnvironments = resolvedEnvs.map((resolvedEnv) => ({ name: resolvedEnv.name, conditions: resolvedEnv.conditions }));
    const runsHere = (pickle: (typeof targetedPickles)[number]["pickle"]): boolean =>
      options.envs.length === 0 || hasRequiredCell(pickle.tags.map((tag) => tag.name), tableEnvironments);
    const flatPickles = targetedPickles.filter(({ pickle }) => runsHere(pickle));
    const leftOut = targetedPickles.length - flatPickles.length;
    const targetedFeatures = beforeTags ?? selected.features;
    if (leftOut > 0) {
      selected = {
        ...selected,
        features: selected.features.flatMap((feature) => {
          const kept = feature.pickles.filter(runsHere);
          if (kept.length === feature.pickles.length) return [feature];
          return kept.length === 0 ? [] : [{ ...feature, pickles: kept, selectedLines: kept.map((pickle) => pickle.location?.line ?? 0) }];
        }),
      };
    }

    // A target naming one file has nothing to distribute across more than
    // one worker, so `--concurrency` drops back to 1 (the line that says
    // so is written where the execution starts).
    const effectiveConcurrency = concurrency > 1 && selected.features.length <= 1 ? 1 : concurrency;
    // Every pass runs the same scenarios in the same order.
    const passSequence = flatPickles.map(({ feature, pickle }) => ({ feature: feature.relativePath, line: pickle.location?.line ?? 0 }));
    // The command that runs a failed scenario again. In file order it runs
    // the scenario alone, in its environment. In a shuffled order what ran
    // before it in its pass is part of what it met, so a scenario that
    // passes alone and fails after another one would pass the line that
    // runs it alone. When the pass ran its selection once, one scenario at
    // a time, the line names the scenarios that ran before it, then it,
    // with the order and the run's own `--env` flags, which select the
    // same scenarios for that pass. Under `--repeat` or `--concurrency`
    // what ran before it is not one part of the order, so the line is the
    // run's own targets with the same flags.
    const conditionsOf: RunConditions = {
      rerun: (scenario) => {
        if (order.kind === "file") return formatRerunCommand(scenario, envFlagsOf(scenario.environment));
        if (repeat > 1 || effectiveConcurrency > 1) {
          return runCommand([
            ...options.featureArgs,
            ...tagFlags,
            ...orderFlags(order),
            ...(repeat > 1 ? ["--repeat", String(repeat)] : []),
            ...(effectiveConcurrency > 1 ? ["--concurrency", String(effectiveConcurrency)] : []),
            ...rerunFlags,
          ]);
        }
        return runCommand([...replayTargets(passSequence, wholeFiles, scenario), ...orderFlags(order), ...rerunFlags]);
      },
      named: envs.length > 1,
    };

    // --- Execution phase: from here, every pickle that begins gets a
    // scenario record written, whatever happens inside it. ---
    // Building bindings is the one exception: it happens once, before any
    // pickle's own record exists, so a config.parameterTypes/compat
    // defineParameterType name collision here (src/binding/registry.ts's
    // ParameterTypeCollisionError) is treated as a setup failure, not a
    // scenario failure — no
    // scenario record is ever written for it.
    let bindings: readonly StepBinding[];
    try {
      bindings = buildStepBindings(vocabulary, config.parameterTypes, compatParameterTypes);
    } catch (error) {
      return refused(error);
    }

    // The same check-time patterns `nuka check` builds (this file's own
    // header) — a broken pattern here simply
    // doesn't appear in `patterns` (`checkBindings`'s own issues/warnings are
    // check's report to make, not this setup phase's to fail over; a pattern
    // that fails to build can't match anything either way, so it surfaces as
    // "undefined" exactly like it already does). Built once, shared by
    // `usedStepNames` below and by every pickle's own from-order guard
    // (src/run/run-scenario.ts's `RunScenarioOptions.patterns`).
    const { patterns, issues: bindingIssues } = checkBindings(vocabulary, config.parameterTypes, compatParameterTypes);
    // A pattern that failed to build matches nothing, so every line meant
    // for it reports as undefined below, in the same red an assertion
    // failure gets. The static check above already refuses this, so this
    // line is reached only under `--no-check`, where a reader would
    // otherwise have to tell "not registered" from "does not pass" on
    // their own. A warning rather than a refusal: `--no-check` asked to run
    // anyway. The parent alone
    // says it: a worker rebuilds the same patterns for itself but its own
    // notes would repeat this line once per worker. Only the issues that
    // mean a pattern did not build are said here: `checkBindings` also
    // reports two patterns that normalize to the same text
    // (`duplicate-pattern`), and both of those build, so a line meant for
    // them reports as ambiguous and names both steps on its own.
    for (const issue of bindingIssues) {
      if (!UNBUILDABLE_PATTERN_CODES.has(issue.code)) continue;
      warn({
        severity: "warning",
        code: issue.code,
        message: `${issue.message.replace(/[.\s]*$/, "")}; every line meant for this step reports as undefined`,
        ...(issue.file !== undefined ? { file: issue.file } : {}),
        ...(issue.step !== undefined ? { step: issue.step } : {}),
        fix: checkCodeFix(issue.code),
      });
    }

    // Which typed step names this run's own selected pickles actually
    // resolve to (this file's own header) — undefined/ambiguous lines
    // resolve to nothing here, same as everywhere else this resolution is
    // done; they are none of this guard's business either.
    const usedStepNames = new Set<string>();
    for (const { pickle } of flatPickles) {
      for (const step of pickle.steps) {
        const { stepNames } = matchPickleStepText(step.text, patterns);
        if (stepNames.length === 1) {
          usedStepNames.add(stepNames[0]!);
        }
      }
    }

    const isRegisteredStep = registeredStepPredicate(
      [...vocabulary.values()].flatMap((entry) => (entry.kind === "typed" ? [entry.step] : [])),
    );
    const fromIssues = [...vocabulary.values()].flatMap((entry) =>
      entry.kind === "typed" && usedStepNames.has(entry.name)
        ? validateStepFrom(entry.name, entry.step, isRegisteredStep)
        : [],
    );
    if (fromIssues.length > 0) {
      return refused(formatFromIssues(fromIssues));
    }

    // The fixture-bag counterpart to the `from` structural check just above
    // — same "scenario-independent,
    // scoped to the steps this invocation actually binds to" shape, checked
    // once per step name rather than once per pickle. `knownNames` widens
    // the closed builtin-only set to builtins ∪ `config.fixtures` — the same
    // set `nuka check` validates a step's
    // own usage against (src/check/analyze.ts).
    const fixtureGraph = buildFixtureGraph(config);
    const knownNames = knownFixtureNames(config);
    const fixtureIssues = [...vocabulary.values()].flatMap((entry) =>
      entry.kind === "typed" && usedStepNames.has(entry.name)
        ? validateStepFixtures(entry.name, entry.step, knownNames)
        : [],
    );
    if (fixtureIssues.length > 0) {
      return refused(formatFixtureIssues(fixtureIssues));
    }

    // The `config.fixtures` *definitions* themselves — cycles,
    // `"process"`-scope-depends-on-`"scenario"`-scope, an
    // unowned `page` override, and a fixture that names `call` — the same findings `nuka check`
    // reports, refused here before execution the same way `fixtureIssues`
    // above already is. Unconditional, unlike `fixtureIssues`: these are
    // properties of `config.fixtures` itself, not of any one step's own
    // usage, so they are not scoped to `usedStepNames` — the same
    // "validate the whole config regardless of what this run happens to
    // touch" convention src/check/config-check.ts already follows.
    const fixtureDefinitionIssues = validateFixtureDefinitions(config);
    if (fixtureDefinitionIssues.length > 0) {
      return refused(formatFixtureDefinitionIssues(fixtureDefinitionIssues));
    }

    // A placeholder a system has no value for is refused before any system
    // runs a command, the build a later system shares included, and before
    // an environment's version probe: `nuka check` reports the same gap,
    // and this is the same refusal under `--no-check`.
    // A field that still names a placeholder of an earlier release has no
    // gap, since nukadoko fills no such name, so it is refused on its own.
    const renamed = renamedPlaceholderRefusal(
      resolvedEnvs.flatMap((resolvedEnv) => (resolvedEnv.program === null ? [] : [{ name: resolvedEnv.name, recipe: resolvedEnv.program }])),
      programFile,
    );
    if (renamed !== undefined) return refused(new Error(renamed.message), "program-placeholder-renamed", { fix: renamed.fix });
    const unfilled = placeholderRefusal(
      resolvedEnvs.flatMap((resolvedEnv) => (resolvedEnv.program === null ? [] : [{ name: resolvedEnv.name, recipe: resolvedEnv.program }])),
      programFile,
      program?.environments ?? {},
    );
    if (unfilled !== undefined) return refused(new Error(unfilled.message), "program-placeholder-unfilled", { fix: unfilled.fix });
    const rootless = serviceRootRefusal(
      resolvedEnvs.flatMap((resolvedEnv) => (resolvedEnv.program === null ? [] : [{ name: resolvedEnv.name, recipe: resolvedEnv.program }])),
      rootDir,
      programFile,
    );
    if (rootless !== undefined) return refused(new Error(rootless.message), "program-service-root-missing", { fix: rootless.fix });

    // Nothing checked is no pass: an exit 0 here would read as criteria
    // that hold. It follows every refusal of the setup, which says what to
    // fix first, and precedes the env files, the probes, and the systems:
    // nothing runs, so there is no evidence to write.
    if (flatPickles.length === 0) {
      if (targetedPickles.length === 0 && leftOutByTags > 0) {
        const scenarios = leftOutByTags === 1 ? "the 1 scenario" : `all ${leftOutByTags} scenarios`;
        const finding: Finding = {
          severity: "failed",
          code: "nothing-selected",
          message: `no scenario to run: ${tagFlags.map(shellWord).join(" ")} left out ${scenarios} of ${featureArgs.join(", ")}, so nothing was checked`,
          fix: "Name a tag a scenario of the targets carries, or run without --tag.",
        };
        return stopRun([...notices, finding], FAILED_EXIT_CODE);
      }
      return stopRun(
        [
          ...notices,
          nothingSelectedFinding(
            featureArgs,
            options.featureArgs,
            options.envs,
            targetedPickles.filter(({ pickle }) => !runsHere(pickle)).map(({ pickle }) => pickle.tags.map((tag) => tag.name)),
            program,
            programFile,
            givenOrder,
          ),
        ],
        FAILED_EXIT_CODE,
      );
    }

    // A walk is one execution: one scenario, in one environment, where its
    // conditions hold, since a control would run again for its proof.
    // The `do` walks the first scenario, or the first environment, of
    // what was selected; a control has no command that fixes it.
    if (walk !== undefined) {
      const first = flatPickles[0]!;
      const firstTarget = shellWord(`${first.feature.relativePath}:${first.pickle.location?.line ?? 0}`);
      const envFlags = options.envs.flatMap((name) => ["--env", shellWord(name)]);
      const headedFlag = headed ? ["--headed"] : [];
      const refusal =
        flatPickles.length > 1
          ? { reason: `the targets select ${flatPickles.length} scenarios`, do: restartCommand([firstTarget, ...envFlags, ...headedFlag].join(" ")) }
          : resolvedEnvs.length > 1
            ? {
                reason: `it runs in ${resolvedEnvs.length} environments (${resolvedEnvs.map((resolvedEnv) => resolvedEnv.name).join(", ")})`,
                do: restartCommand([firstTarget, "--env", shellWord(resolvedEnvs[0]!.name), ...headedFlag].join(" ")),
              }
            : rolesOf(first.pickle.tags.map((tag) => tag.name), tableEnvironments)[0] === "control"
              ? { reason: `the scenario's conditions do not hold in ${resolvedEnvs[0]!.name}, so it would run as a control` }
              : undefined;
      if (refusal !== undefined) {
        return refused(
          `nuka run --step walks one execution of one scenario, and ${refusal.reason}`,
          "step-needs-one-scenario",
          refusal.do === undefined ? undefined : { do: refusal.do },
        );
      }
    }

    // Each environment is a pass of its own: its env files, the
    // secrets they hold, its version probe, and the system its pass starts
    // (in the execution phase, below).
    const passes: EnvironmentPass[] = [];
    const readEnvFiles = async (envFiles: readonly string[]): Promise<Pick<EnvironmentPass, "envVars" | "secrets">> => {
      const envVars = loadEnvFiles(rootDir, envFiles);
      const classification = await classifyEnvFiles(rootDir, envFiles);
      return {
        envVars,
        secrets: buildSecretSet(rootDir, {
          secretSourceFiles: classification.secretSource,
          trackedFiles: classification.tracked,
          publicKeys: config.secrets.public,
          redactKeys: config.secrets.redact,
        }),
      };
    };
    for (const resolvedEnv of resolvedEnvs) {
      // An env file that cannot be read is a setup problem, refused like
      // an invalid config under --no-check too: nothing has run yet, and
      // an `error` finding would read as a run that failed.
      let read: Pick<EnvironmentPass, "envVars" | "secrets">;
      try {
        read = await readEnvFiles(resolvedEnv.envFiles);
      } catch (error) {
        return refused(error);
      }
      const { envVars, secrets } = read;
      redactOutput(secrets);
      const probeResult = await probeVersion(resolvedEnv.version);
      let targetVersion: string | undefined;
      if (probeResult !== undefined) {
        if (probeResult.ok) {
          targetVersion = probeResult.version;
        } else {
          warnings("version-probe-failed").write(versionProbeWarning(resolvedEnv.name, probeResult.reason, secrets) + "\n");
        }
      }
      passes.push({
        resolvedEnv,
        envArg: implicitDefault ? null : resolvedEnv.name,
        envVars,
        secrets,
        targetVersion,
      });
    }

    const runId = generateRunId();
    // Said before anything runs, so a run a signal stops, which writes no
    // run.json, still says which order to run again.
    if (order.kind === "shuffled") progress.write(`order ${orderText(order)}\n`);
    // One starter for the run, so a tree builds once however many
    // environments it serves. A system's directory sits in the run's own,
    // and its record names paths relative to it, as every path in run.json.
    const runDirAbsolute = path.join(rootDir, runRelativeDir(config.stateDir, runId));
    // Every tree's starter shares the builds, so a checkout outside the
    // repository, the same directory in every tree, builds once a run.
    const builds: SystemBuilds = new Map();
    const systemStarter = createSystemStarter({
      rootDir,
      builds,
      systemDir: (name) => path.join(runDirAbsolute, "systems", name),
      recordPath: (absolutePath) => path.relative(runDirAbsolute, absolutePath).split(path.sep).join("/"),
      displayPath: (absolutePath) => path.relative(rootDir, absolutePath).split(path.sep).join("/"),
      // A command is filled with absolute paths (`{root}`, `{dir}`), and
      // every path nukadoko prints is relative to the project.
      progress: { write: (chunk: string) => progress.write(projectRelativeText(chunk, rootDir)) },
      lists: true,
      ...(ownFields === undefined ? {} : { ownFields }),
    });
    const systems: RunSystem[] = [];
    // The URL each of head's systems reached, unredacted, so the base system
    // can tell a `url` function that answers the same for both trees
    // (src/program/system.ts).
    const headUrls = new Map<string, Map<string, string>>();
    // What each of head's systems read of the program's lists, by
    // environment, for run.json's `flags` and `routes`.
    const listedPlaces = new Map<string, Partial<ListedPlaces>>();
    // The service that printed them, which is the primary: a flags list is
    // one service's, so the sides it declares are rows of that service.
    const listedBy = new Map<string, string>();
    // Each step's writes that persisted to a table that holds state, by
    // events trace id, from every system's stop.
    const stateWrites = new Map<string, readonly CountedGroup[]>();
    // Starts the pass's system, or reports why it did not start. `null`
    // when the tree has no program: the pass runs with no system.
    // A start a signal aborted is no failure of the program's, and the
    // run that follows is incomplete, so it reports nothing here.
    // A list a started system did not read, as a warning: head's routes
    // and flags, and the tables list of a system of any tree.
    const warnListsUnread = (started: StartedSystem): void => {
      const record = started.record();
      const named = record.tree === "head" ? record.name : `${record.name} (${record.tree})`;
      for (const service of record.services) {
        const where = record.services.length > 1 ? `system ${named}, service ${service.name}` : `system ${named}`;
        for (const [kind, list] of Object.entries(service.lists ?? {})) {
          if (list.error === null) continue;
          const log = service.log === null ? "" : `; see ${projectRelativeText(path.join(runDirAbsolute, service.log), rootDir)}`;
          warn({ severity: "warning", code: "program-list-unread", message: `${where}: the ${kind} list was not read: ${list.error}${log}` });
        }
      }
    };
    const startSystem = async (pass: EnvironmentPass, abort?: AbortSignal): Promise<StartedSystem | "failed" | null> => {
      if (pass.resolvedEnv.program === null) return null;
      const started = await systemStarter.start(pass.resolvedEnv.name, pass.resolvedEnv.program, pass.secrets, abort, pass.envVars);
      if (started.ok) {
        redactOutput(started.view.secrets);
        headUrls.set(pass.resolvedEnv.name, new Map(started.view.services.flatMap((service) => (service.url === undefined ? [] : [[service.name, service.url] as const]))));
        listedPlaces.set(pass.resolvedEnv.name, started.lists);
        listedBy.set(pass.resolvedEnv.name, started.view.primary);
        warnListsUnread(started);
        return started;
      }
      systems.push(started.record());
      if (!started.aborted) warn({ severity: "failed", code: "program-start-failed", message: started.message });
      return "failed";
    };
    // Stops the pass's system. Every scenario of the pass has its entry by
    // now, so the stop can find each step's lines of the program's log and
    // events that arrived after its record was written, and those entries
    // say so. A claim on a count of execution events is judged again over
    // every line of the producer's trace, and an execution whose claim the
    // whole count judges otherwise is `broke` in its cell
    // (src/run/events-after-stop.ts).
    const stopSystem = async (system: StartedSystem, tree: RunSystemName = "head"): Promise<void> => {
      const name = system.view.name;
      const inSystem = (scenario: RunScenario): boolean => scenario.environment === name && (scenario.system ?? "head") === tree;
      const passIndexes = runScenarios.flatMap((scenario, index) => (inSystem(scenario) ? [index] : []));
      const { places, recounts } = readingsToRecount(passIndexes.map((index) => runScenarios[index]!));
      const steps: SystemStep[] = runScenarios
        .filter(inSystem)
        .flatMap((scenario) =>
          scenario.steps.flatMap((step) => {
            const slice = step.observed?.program_log;
            if (slice === undefined || step.record === null) return [];
            const events = step.observed?.events;
            return [
              {
                traceId: slice.trace_id,
                programLog: slice,
                dir: path.join(runDirAbsolute, step.record),
                ...(events === undefined || events === null ? {} : { events }),
              },
            ];
          }),
        );
      const { exitedEarly, late, eventsLate, paths, stateWrites: written, recounted } = await system.stop(steps, recounts);
      for (const [traceId, groups] of written) stateWrites.set(traceId, groups);
      systems.push(system.record());
      // Read here, where every line of the system has its owner, so a flag
      // or request line that came after its step's record counts too. Both
      // come from the step's path, the one fold of its trace.
      if (paths.size > 0) {
        for (const scenario of runScenarios) {
          if (!inSystem(scenario)) continue;
          const found = scenario.steps.flatMap((step) => {
            const traceId = step.observed?.events?.trace_id;
            const stepPath = traceId === undefined ? undefined : paths.get(traceId);
            return stepPath === undefined ? [] : [stepPath];
          });
          const evaluated = found.flatMap((stepPath) =>
            stepPath.entries.flatMap((entry) =>
              entry.kind === "flag"
                ? (entry.gates ?? []).map((gate) => ({ name: entry.name, side: entry.side, gate, ...(entry.service === undefined ? {} : { service: entry.service }) }))
                : [],
            ),
          );
          const sent = found.flatMap((stepPath) => stepPath.requests);
          if (evaluated.length > 0) flagEvaluations.set(scenario.scenario_record_id, [...(flagEvaluations.get(scenario.scenario_record_id) ?? []), ...evaluated]);
          if (sent.length > 0) requestsServed.set(scenario.scenario_record_id, [...(requestsServed.get(scenario.scenario_record_id) ?? []), ...sent]);
        }
      }
      if (late.size > 0 || eventsLate.size > 0 || paths.size > 0) {
        for (const [index, scenario] of runScenarios.entries()) {
          if (!inSystem(scenario)) continue;
          runScenarios[index] = {
            ...scenario,
            steps: scenario.steps.map((step) => {
              const traceId = step.observed?.program_log?.trace_id;
              const found = traceId === undefined ? undefined : late.get(traceId);
              const foundEvents = traceId === undefined ? undefined : eventsLate.get(traceId);
              const eventsTrace = step.observed?.events?.trace_id;
              const foundPath = eventsTrace === undefined ? undefined : paths.get(eventsTrace);
              return {
                ...step,
                ...(found === undefined ? {} : { program_log_late: found }),
                ...(foundEvents === undefined ? {} : { events_late: foundEvents }),
                ...(foundPath === undefined ? {} : { path: foundPath }),
              };
            }),
          };
        }
      }
      // Every execution of the pass is judged again, not only one whose
      // claim was recounted: an unhandled error on a step's `path`, which
      // the stop just attached, can turn a pass broke (src/run/underneath.ts).
      const placeKey = (scenario: number, step: number, key: string): string => `${scenario}\u0000${step}\u0000${key}`;
      const recountedAt = new Map(places.flatMap((place, index) => (recounted[index] === undefined ? [] : [[placeKey(place.scenario, place.step, place.key), recounted[index]!] as const])));
      passIndexes.forEach((index, position) => {
        const judged = recounted.length === 0 ? runScenarios[index]! : withAfterSystemStop(runScenarios[index]!, (step, key) => recountedAt.get(placeKey(position, step, key)));
        const cell = cellOf[index]!;
        if (cell.key === null) {
          runScenarios[index] = { ...judged, for_paths: forPathsOf(judged, cell.inThen) };
          return;
        }
        runScenarios[index] = judged;
        const outcomes = [...(cellOutcomes.get(cell.key) ?? [])];
        outcomes[cell.at] = executionOutcome(judged, cell.inThen);
        cellOutcomes.set(cell.key, outcomes);
      });
      if (exitedEarly !== null) warn({ severity: "warning", code: "program-exited", message: `system ${tree === "head" ? name : `${name} (${tree})`}: ${exitedEarly}` });
    };
    const [git, workingTree] = await Promise.all([probeGitState(rootDir), probeWorkingTree(rootDir, config.stateDir)]);
    // Under `--base`, the criteria and the mapping are compared with the
    // ref, and the trees made, before the first scenario runs (this file's
    // header). A failure here still writes nothing: no scenario ran.
    const projectRelative = (filePath: string): string => path.relative(rootDir, path.resolve(rootDir, filePath));
    if (baseRef !== undefined) {
      // A signal while the trees are made waits for them, then removes them
      // and the worktree registration: the default action would exit past
      // every listener that could.
      const signals = installProcessSignalHandlers();
      processSignal = signals;
      const preparing = prepareBase({
        rootDir,
        envs: options.envs,
        config,
        headProgram: program,
        ref: baseRef.ref,
        commit: baseRef.commit,
        runDir: runDirAbsolute,
        // Every targeted file, the left out included: a file the run
        // left out entirely is still in the ref's comparison, and its
        // criteria are not removed.
        features: targetedFeatures.map((feature) => ({ relativePath: feature.relativePath, source: feature.source })),
        selected: new Set(flatPickles.map(({ feature, pickle }) => criterionKey(feature.relativePath, pickle.location?.line ?? 0))),
        targets:
          options.featureArgs.length === 0
            ? null
            : [...new Set(featureArgs.map((featureArg) => projectRelative(parseFeatureTarget(featureArg).relativePath)))],
        // The base's own program is not read until its tree is made,
        // so head's decides; a base that names no {events} then runs nothing
        // for paths, below.
        pathsWanted: passes.some((pass) => writesEvents(pass.resolvedEnv.program)),
      });
      signals.setProcessCleanup(async () => {
        await (await preparing.catch(() => undefined))?.cleanup();
      });
      try {
        prepared = await preparing;
      } catch (error) {
        if (signals.interrupted) await signals.untilExit();
        try {
          rmdirSync(runDirAbsolute);
        } catch {
          // Not empty, or never made.
        }
        if (error instanceof BaseSetupError) return refused(error.message, "base-features-at-root");
        // git names the base tree by its absolute path; the refusal names
        // it from the project root, as every printed path is.
        if (error instanceof GitRefError) {
          return refused(projectRelativeText(`nuka run --base ${baseRef.ref} could not compare with the base: ${error.message}`, rootDir), "base-git-failed");
        }
        throw error;
      }
      if (signals.interrupted) await signals.untilExit();
      signals.setProcessCleanup(null);
      for (const entry of prepared.unparsed) {
        warn({
          severity: "warning",
          code: "base-feature-unparsed",
          file: entry.feature,
          message: projectRelativeText(`the base's copy of this feature file does not parse, so its criteria were not compared and count as new: ${entry.message}`, rootDir),
        });
      }
    }
    const base = prepared;
    const old = base === undefined ? undefined : oldPlaces(base.criteria.changes);
    // The old system's environments are the ref's (src/run/base-run.ts),
    // head's when the ref has no program; when the ref's did not
    // load, its cells stand in head's environments and say why.
    const oldEnvironments: readonly TableEnvironment[] =
      base === undefined || base.oldEnvironments === null || "problem" in base.oldEnvironments ? tableEnvironments : base.oldEnvironments;
    const oldRolesOf = (tags: readonly string[]): { environment: string; role: CellRole }[] =>
      rolesOf(tags, oldEnvironments).map((role, index) => ({ environment: oldEnvironments[index]!.name, role }));
    // Each scenario's run.json entry is built when its record arrives, from
    // the step records it cites, so a `--repeat` run never holds more than
    // one scenario's step records at a time. The lines and step names come
    // from the pickle the record ran, found by its feature and line.
    const pickleLines = new Map<string, (index: number) => number | null>();
    const pickleOutcomes = new Map<string, readonly boolean[]>();
    const pickleExpects = new Map<string, readonly string[]>();
    const documentLines = new Map<string, Map<string, number>>();
    for (const { feature, pickle } of flatPickles) {
      let lines = documentLines.get(feature.relativePath);
      if (lines === undefined) {
        lines = gherkinStepLines(feature.gherkinDocument);
        documentLines.set(feature.relativePath, lines);
      }
      const key = criterionKey(feature.relativePath, pickle.location?.line ?? 0);
      pickleLines.set(key, pickleStepLines(pickle, lines));
      pickleOutcomes.set(key, pickle.steps.map((step) => step.type === PickleStepType.OUTCOME));
      pickleExpects.set(key, expectsTagsOf(pickle.tags.map((tag) => tag.name)));
    }
    const inThenOf = (feature: string, line: number) => (index: number): boolean => pickleOutcomes.get(criterionKey(feature, line))?.[index] ?? false;
    // Each selected criterion's role in each environment, from its tags and
    // what the environments declare (src/condition/condition.ts), and each
    // cell's executions so far, read for the table: the proof runs below
    // are decided from them, so a control is run again while it keeps
    // breaking the same claim at the same Then line. A base or an old cell
    // is keyed by its row's head feature and line, and its system.
    const cellKey = (feature: string, line: number, environment: string, system: RunSystemName = "head"): string =>
      `${feature}\u0000${line}\u0000${environment}\u0000${system}`;
    const roleByCell = new Map<string, CellRole>();
    for (const { feature, pickle } of flatPickles) {
      const line = pickle.location?.line ?? 0;
      const roles = rolesOf(pickle.tags.map((tag) => tag.name), tableEnvironments);
      tableEnvironments.forEach((environment, index) => roleByCell.set(cellKey(feature.relativePath, line, environment.name), roles[index]!));
    }
    const roleOf = (feature: string, line: number, environment: string): CellRole => roleByCell.get(cellKey(feature, line, environment)) ?? "required";
    const cellOutcomes = new Map<string, ExecutionOutcome[]>();
    // Why a proof round could not record a control's run, under
    // --concurrency (src/run/run-concurrent.ts).
    const proofProblems = new Map<string, string>();
    const needsProof = (feature: string, line: number, environment: string, system: RunSystemName = "head"): boolean =>
      needsProofRun(roleOf(feature, line, environment), cellOutcomes.get(cellKey(feature, line, environment, system)) ?? [], proofRuns, system);
    // Why a pass ran no scenario, for its cells that did not run.
    const beforeAllFailedIn = new Set<string>();
    // Why a pass of a tree left cells that did not run, by system and
    // environment.
    const treeNotRun = new Map<string, string>();
    const treeKey = (system: RunSystemName, environment: string): string => `${system}\u0000${environment}`;
    // Each selected row by its key, for an old record, which names the
    // ref's file and line.
    const rowByKey = new Map<string, { feature: string; line: number }>();
    for (const { feature, pickle } of flatPickles) {
      rowByKey.set(criterionKey(feature.relativePath, pickle.location?.line ?? 0), { feature: feature.relativePath, line: pickle.location?.line ?? 0 });
    }
    const stepKind = (name: string): "claim" | "run" | "compat" | null => {
      const entry = vocabulary.get(name);
      if (entry === undefined) return null;
      if (entry.kind === "compat") return "compat";
      return isClaimStep(entry.step) ? "claim" : "run";
    };
    const runScenarios: RunScenario[] = [];
    // The flags each execution's steps evaluated, by scenario record id,
    // filled as each system stops, for run.json's `flags`.
    const flagEvaluations = new Map<string, readonly FlagEvaluation[]>();
    // Each entry's cell, and its execution's place among the cell's
    // outcomes, by the entry's index: the system's stop can judge an entry
    // again (stopSystem). An execution the base ran for paths alone has no
    // cell (`key: null`).
    const cellOf: { readonly key: string | null; readonly at: number; readonly inThen: (index: number) => boolean }[] = [];
    // The requests each execution's steps sent that a `request` line
    // reports, the same way, for run.json's `routes`.
    const requestsServed = new Map<string, readonly ServedRequest[]>();
    // A scenario's evidence directory is made before it runs, so its id is
    // taken on disk for every worker of the run, and most scenarios leave it
    // empty. Those are removed once the run is over, not when the scenario
    // ends: a later scenario of the same run must not draw the same id.
    const emptyEvidenceDirs: string[] = [];
    // A record of the base or the old system (`tree`): a cell of the row
    // `row` names, whose lines are where it ran in its tree, or, with
    // `forPaths`, an execution of that row the base ran for run.json's
    // `paths` alone, which no cell holds. Its step names are head's only in
    // the base system, whose mapping is head's; it gets no rerun line, since
    // a rerun runs head.
    interface TreeRecord {
      readonly system: "base" | "old";
      readonly forPaths?: true;
      readonly row: { readonly feature: string; readonly line: number };
      readonly stepLine: (index: number) => number | null;
      readonly inThen: (index: number) => boolean;
      /** The old system's: the `@expects:` tags of the ref's scenario,
       * which its execution ran under. */
      readonly expects?: readonly string[];
    }
    const noteRecord = (record: ScenarioRecord, tree?: TreeRecord): void => {
      const stepRecords = readStepRecordsForScenario(rootDir, config.stateDir, record);
      for (const [stepRecordId, stepRecord] of stepRecords) {
        if (stepRecord !== null) continue;
        warn({
          severity: "warning",
          code: "step-record-unreadable",
          message: `${stepRecordRelativeDir(config.stateDir, runId, stepRecordId)}/record.json of ${record.feature}:${record.line} could not be read, so run.json has no declaration or measurement for that step`,
        });
      }
      const row = tree?.row ?? { feature: record.feature, line: record.line };
      const inThen = tree?.inThen ?? inThenOf(record.feature, record.line);
      const built = buildRunScenario(record, {
        stepRecords,
        stepLine: tree?.stepLine ?? pickleLines.get(criterionKey(record.feature, record.line)) ?? (() => null),
        stepName: (text) => {
          if (tree?.system === "old") return null;
          const { stepNames } = matchPickleStepText(text, patterns);
          return stepNames.length === 1 ? stepNames[0]! : null;
        },
        recordPath: (stepRecordId) => path.join(RUN_FILE_DIRS.steps, stepRecordId),
        evidenceDir: relativeToRun(config.stateDir, runId, record.evidence.dir),
        rerun: conditionsOf.rerun(record),
        inThen,
        stepKind,
        expects: tree?.expects ?? pickleExpects.get(criterionKey(record.feature, record.line)) ?? [],
        httpLog: (stepRecord) => {
          if (stepRecord.evidence.http === undefined) return [];
          try {
            return parseHttpLog(readFileSync(path.join(rootDir, stepRecord.evidence.dir, stepRecord.evidence.http), "utf8"));
          } catch {
            return null;
          }
        },
      });
      // A control's failure is what the table reads as proof, so it gets no
      // rerun line: the reruns a reader is offered are of failures.
      const role = roleOf(row.feature, row.line, record.environment);
      const { do: rerun, ...withoutRerun } = built;
      const placed: RunScenario =
        tree === undefined
          ? { ...(role === "control" || rerun === undefined ? withoutRerun : built), role }
          : { ...withoutRerun, role, system: tree.system, row: { feature: row.feature, line: row.line } };
      const entry = tree?.forPaths === true ? { ...placed, for_paths: forPathsOf(placed, inThen) } : placed;
      runScenarios.push(entry);
      if (tree?.forPaths === true) {
        cellOf.push({ key: null, at: -1, inThen });
      } else {
        const key = cellKey(row.feature, row.line, record.environment, tree?.system ?? "head");
        const outcomes = cellOutcomes.get(key) ?? [];
        cellOf.push({ key, at: outcomes.length, inThen });
        cellOutcomes.set(key, [...outcomes, executionOutcome(entry, inThen)]);
      }
      if (entry.evidence === undefined) emptyEvidenceDirs.push(path.join(rootDir, record.evidence.dir));
      stdout.write(`${JSON.stringify(entry)}\n`);
    };
    // A location line names a file that exists: a run.json that was not
    // written is the `run-result-not-written` finding instead.
    const summaryLocation = (relativePath: string | null, runResultWritten: boolean) => [
      ...(relativePath === null ? [] : [{ label: "summary", relativePath, kind: "file" as const }]),
      ...(runResultWritten ? [{ label: "run", relativePath: runResultRelativePath(config.stateDir, runId), kind: "file" as const }] : []),
    ];

    // The end of a run, in the order each part needs the one before it.
    // Retention runs first, so run.json holds the findings it raises; the
    // run being finished counts as a run but is never removed. The document
    // is built next and run.json is written, then the summary is rendered
    // from that document, so a run.json that could not be written is a
    // failed run in the summary and in $GITHUB_STEP_SUMMARY too, never a
    // green one beside a red exit. A run with no pickle wrote nothing and
    // gets neither file. A summary that was not written is a warning. A
    // run.json that was not written fails the run: it is the record every
    // later command reads, so a green exit without it would claim evidence
    // that does not exist. Its finding is added to the document before the
    // summary is rendered and before the document is printed, so the
    // summary and `--json` carry it too. A summary that was not written is
    // added after the summary is rendered, and before the document is
    // printed. Returns the root-relative path of the summary in the
    // run directory, or `null`, and the exit code.
    const finishRun = async (
      verdict: "passed" | "failed",
      failedScenarios: readonly FailedScenario[],
    ): Promise<{
      summaryPath: string | null;
      retention: string | null;
      runResultWritten: boolean;
      exitCode: number;
      notRun: number;
      controls: ControlCounts;
      notes: readonly Finding[];
      criteria: CriteriaCounts | null;
      rows: readonly Finding[];
      limits: readonly RunLimit[];
    }> => {
      // Every request a step was counted for gets its line before run.json
      // is written, one its step left open after it ended included. Under
      // `--concurrency` each worker has done this for its own requests.
      finalizeOpenRequests();
      // Read from the run's own scenario entries and the step records they
      // cite, which are on disk by now, so the notes reach run.json in its
      // one write, and a run another process finishes meanwhile is never
      // the one measured.
      // Head's executions only: the trees ran other code or other steps.
      const notes = findRepeatedScenarioPrefixes(
        path.join(rootDir, runRelativeDir(config.stateDir, runId)),
        runScenarios.filter((scenario) => scenario.system === undefined),
        selected.features,
      );
      runFindings.push(...failedScenarioFindings(failedScenarios, conditionsOf), ...notes);
      // The run's `scenarios/` goes too once no scenario left evidence in it.
      for (const dir of [...emptyEvidenceDirs, path.join(rootDir, runRelativeDir(config.stateDir, runId), RUN_FILE_DIRS.scenarios)]) {
        try {
          rmdirSync(dir);
        } catch {
          // Not empty after all, or already gone: nothing to remove.
        }
      }
      let retention: string | null = null;
      try {
        const outcome = await applyRetention({
          rootDir,
          stateDir: config.stateDir,
          policy: config.retention,
          now: new Date(),
          currentRun: { runId, startedAt: invocationStartedAt.getTime() },
        });
        retention = formatRetention(outcome, config.retention);
      } catch (error) {
        warn({ severity: "warning", code: "retention-failed", message: `retention failed: ${error instanceof Error ? error.message : String(error)}` });
      }
      const machineTable = buildTable({
        criteria: flatPickles.map(({ feature, pickle }) => ({
          feature: feature.relativePath,
          line: pickle.location?.line ?? 0,
          name: pickle.name,
          tags: pickle.tags.map((tag) => tag.name),
        })),
        environments: tableEnvironments,
        outcomes: (feature, line, environment, system = "head") => cellOutcomes.get(cellKey(feature, line, environment, system)) ?? [],
        notRunReason: (environment, system = "head") => {
          if (system !== "head") return treeNotRun.get(treeKey(system, environment));
          if (systems.some((entry) => entry.tree === "head" && entry.name === environment && entry.error !== null)) return "the program did not start for its system";
          if (beforeAllFailedIn.has(environment)) return "a BeforeAll hook failed";
          return undefined;
        },
        proofRuns,
        leftOut,
        proofProblem: (feature, line, environment) => proofProblems.get(cellKey(feature, line, environment)),
        ...(base === undefined
          ? {}
          : {
              base: {
                ref: base.ref,
                commit: base.commit,
                mapping: base.mappingChanges,
                mappingChanged: base.mapping.changed,
                changeOf: (feature: string, line: number) => {
                  const found = base.criteria.changes.get(criterionKey(feature, line));
                  // Every selected pickle was compared before the run
                  // started, so a row without a change is a bug here.
                  if (found === undefined) throw new Error(`${feature}:${line} ran but was not compared with the base`);
                  return found.change === "unchanged"
                    ? {
                        change: "unchanged" as const,
                        ...(found.renamedFrom === undefined ? {} : { renamedFrom: found.renamedFrom }),
                        ...(found.retagged === true ? { retagged: true as const } : {}),
                      }
                    : { change: found.change };
                },
                removed: base.criteria.removed.map((criterion) => ({
                  feature: criterion.feature,
                  line: criterion.line,
                  name: criterion.name,
                  tags: criterion.tags,
                  lines: criterion.lines,
                })),
                oldEnvironments,
              },
            }),
      });
      // Judgments sit beside the verdicts, read after the table is built
      // and never folded into a row's verdict (src/run/judgments.ts). A
      // file that cannot be read is a failed finding of its own, and its
      // rows read as judged by nothing.
      const judgmentProblems: Finding[] = [];
      const judgmentEntries = new Map<string, readonly JudgmentEntry[]>();
      const entriesOf = (feature: string): readonly JudgmentEntry[] => {
        const known = judgmentEntries.get(feature);
        if (known !== undefined) return known;
        const read = readJudgmentFile(rootDir, feature);
        if ("problem" in read) {
          judgmentProblems.push({
            severity: "failed",
            code: "judgments-unread",
            file: judgmentFileOf(feature),
            message: `the judgments of ${feature} were not read: ${read.problem}, so its criteria read as judged by nothing`,
            fix: `repair ${judgmentFileOf(feature)} by hand, or remove it and judge the criteria again with nuka judge`,
          });
        }
        const entries = "problem" in read ? [] : read.entries;
        judgmentEntries.set(feature, entries);
        return entries;
      };
      const judgedTable = withJudgments(machineTable, runScenarios, entriesOf);
      // Under --base a reviewer reads which judgments the change added or
      // replaced, as the summary lists the mapping files that changed.
      let judgmentsChanged: readonly string[] | undefined;
      let baseJudgedTable = judgedTable;
      if (base !== undefined) {
        try {
          judgmentsChanged = await changedJudgmentFiles(rootDir, base.commit);
        } catch (error) {
          warn({ severity: "warning", code: "judgments-not-compared", message: `the judgment files were not compared with the base: ${error instanceof Error ? error.message : String(error)}` });
        }
      }
      // And per row, which judgment the change brought: a row that stands
      // on a judgment the change made of its own output. A base file git
      // or the parser cannot read leaves that feature's reads unmarked.
      if (base !== undefined && judgmentsChanged !== undefined) {
        const baseEntries = new Map<string, readonly JudgmentEntry[] | undefined>();
        for (const feature of new Set(judgedTable.rows.filter((row) => row.judgment !== undefined).map((row) => row.feature))) {
          const read = await judgmentEntriesAtCommit(rootDir, base.commit, feature).catch(() => undefined);
          baseEntries.set(feature, read === undefined || "problem" in read ? undefined : read.entries);
        }
        baseJudgedTable = withBaseJudgments(judgedTable, (feature) => baseEntries.get(feature));
      }
      const table = judgmentsChanged === undefined ? baseJudgedTable : { ...baseJudgedTable, judgments_changed: judgmentsChanged };
      // A red row with no required cell has no failed execution to carry
      // its finding, so it gets one of its own. An environment the run did
      // not start that meets the row is the one its `do:` line runs.
      const rows = rowsWithoutRequiredCell(table, tableEnvironments, (tags) => {
        const { conditions } = readCriterionTags(tags);
        return Object.entries(program?.environments ?? {}).find(
          ([name, environment]) => !envs.includes(name) && roleIn(conditions, environment.conditions) === "required",
        )?.[0];
      });
      // An unproven or moved row has no failed execution either, so it gets
      // one too, whose `do:` judges it again against the same base: the
      // commit the ref resolved to, since a branch or `HEAD` can move
      // before the line runs.
      if (base !== undefined) rows.push(...judgedRowFindings(table, base.commit, [...rerunFlags, ...orderFlags(order)], base.obstacles));
      // A cell a claim judged too early made broke may sit under a
      // scenario that passed, whose line says nothing failed.
      rows.push(...judgedEarlyFindings(runScenarios, conditionsOf));
      // So may a cell a failure underneath made broke, and a tag that
      // accepted nothing is set beside the scenario that carries it.
      rows.push(...unexpectedFailureFindings(runScenarios, conditionsOf), ...unseenExpectationNotes(runScenarios, conditionsOf));
      // A command a system that declares stepsReach: "url" refused makes
      // its cell broke too, whether or not the step raised the refusal.
      rows.push(...commandRefusedFindings(runScenarios, conditionsOf));
      // A step that declares it changes nothing and whose trace holds a
      // committed write to state is set beside that write.
      rows.push(...undeclaredWriteFindings(runScenarios, (traceId) => stateWrites.get(traceId), conditionsOf));
      // A judgment that does not hold a row green has no failed execution
      // to carry it either.
      rows.push(...judgmentFindings(table, runId), ...judgmentProblems);
      runFindings.push(...rows);
      // Each environment whose flags list was read, in the run's order.
      const listedFlags = passes.flatMap((pass) => {
        const flags = listedPlaces.get(pass.resolvedEnv.name)?.flags;
        const service = listedBy.get(pass.resolvedEnv.name);
        return flags === undefined ? [] : [{ environment: pass.resolvedEnv.name, flags, ...(service === undefined ? {} : { service }) }];
      });
      const flags = flagRows({ scenarios: runScenarios, evaluated: (id) => flagEvaluations.get(id) ?? [], table, listed: listedFlags });
      // Each environment whose routes list was read, in the run's order.
      // With none, a run has no list to set its requests against, so it
      // has no `routes` at all, never one that reads as nothing listed.
      const listedRoutes = passes.flatMap((pass) => {
        const routes = listedPlaces.get(pass.resolvedEnv.name)?.routes;
        return routes === undefined ? [] : [{ environment: pass.resolvedEnv.name, routes }];
      });
      const routes = listedRoutes.length === 0 ? undefined : routeRows({ scenarios: runScenarios, table, served: (id) => requestsServed.get(id) ?? [], listed: listedRoutes });
      const environments = passes.map((pass) => ({
        name: pass.resolvedEnv.name,
        // Unlike a scenario record, run.json is not redacted as a whole,
        // and a version probe can answer with a secret value.
        target_version: pass.targetVersion === undefined ? null : redactString(pass.targetVersion, pass.secrets),
        base_url: systems.find((system) => system.tree === "head" && system.name === pass.resolvedEnv.name)?.url ?? null,
        ...(pass.resolvedEnv.conditions === undefined ? {} : { conditions: pass.resolvedEnv.conditions }),
      }));
      const compared = comparePaths({ scenarios: runScenarios, table, environments, systems });
      // Each criterion's tags as head's feature file has them: what an
      // intent row's target names.
      const tagsByPlace = new Map(flatPickles.map(({ feature, pickle }) => [criterionKey(feature.relativePath, pickle.location?.line ?? 0), pickle.tags.map((tag) => tag.name)]));
      const judged =
        changeIntent === undefined ? undefined : judgeIntent(changeIntent.intent, compared, runScenarios, table, (place) => tagsByPlace.get(criterionKey(place.feature, place.line)) ?? []);
      const paths = judged?.paths ?? compared;
      const intent =
        changeIntent === undefined || judged === undefined
          ? undefined
          : {
              ...changeIntent.record,
              problems: changeIntent.intent.problems,
              rows: changeIntent.intent.rows.map((row, index) => {
                const came = judged.rows[index]!;
                return { row: row.row, line: row.line, ...row.cells, result: came.result, as_intended: came.as_intended, not_happening: came.not_happening };
              }),
            };
      if (intentUnread !== undefined) warn({ severity: "failed", code: "intent-unread", message: `the change's intent was not read: ${intentUnread}` });
      // Printed at the end with the rows' findings, as theirs are.
      if (intent !== undefined && base !== undefined) {
        const found = intentFindings(intent, paths, (place) => ["nuka", "run", `${place.feature}:${place.line}`, "--base", base.commit, ...rerunFlags]);
        rows.push(...found);
        runFindings.push(...found);
      }
      const facts: RunFields = {
        run_id: runId,
        run_dir: runRelativeDir(config.stateDir, runId).split(path.sep).join("/"),
        started_at: invocationStartedAt.toISOString(),
        finished_at: new Date().toISOString(),
        commit: git === undefined ? null : { sha: git.commit, dirty: !git.clean, ...(workingTree === undefined ? {} : { working_tree: workingTree }) },
        environments,
        // Each system's record is redacted with its own values already.
        systems,
        selection,
        ...(options.tags.length > 0 ? { tag_selection: { expressions: options.tags, left_out: leftOutByTags } } : {}),
        order,
        ...(headed ? { headed: true } : {}),
        check: options.check ? "ran" : "skipped",
        counts: countScenarios(runScenarios, table),
        scenarios: runScenarios,
        table,
        ...(flags.length === 0 ? {} : { flags }),
        ...(routes === undefined ? {} : { routes }),
        ...(paths.length === 0 ? {} : { paths }),
        ...(intent === undefined ? {} : { intent }),
        ...(walk === undefined ? {} : { walk: walk.record() }),
      };
      // The limits restate the fields above, so they are read from them
      // once every other field is final. The summary reads them again
      // from those fields and never from this copy.
      const limits = limitsOf(facts);
      const fields: RunFields = limits.length === 0 ? facts : { ...facts, limits };
      // The gate: red when the run failed outside the table, or when a row
      // is red, which a run with no failed execution can still have: a
      // criterion no environment of the run meets, under `--no-check`, or,
      // under `--base`, one nothing proves or whose meaning moved.
      // A change that declares its intent opts into one more gate: a
      // difference it does not declare, or a row that did not happen.
      const intentFailed = runFindings.some((finding) => finding.severity === "failed" && finding.code.startsWith("intent-"));
      // A criterion whose Then asks for a judgment holds only once one
      // cites the value it read and says it meets the sentence: the
      // judgment column has a gate of its own beside the verdicts.
      const judgmentFailed = judgmentsOpen(table) || judgmentProblems.length > 0;
      let exitCode = verdict === "passed" && !intentFailed && !judgmentFailed && !table.rows.some((row) => RED_VERDICTS.has(row.verdict)) ? 0 : 1;
      // sources.json first, before anything is serialized, so a failure to
      // write it is a finding in the summary, in run.json, and in the
      // `--json` document alike. It fails the run, as run.json does: without
      // it `nuka report` cannot render the run at all.
      if (flatPickles.length > 0) {
        try {
          writeRunSources(rootDir, config.stateDir, runId, {
            project: resolveProjectName(rootDir),
            features: selected.features.map((feature) => ({ path: feature.relativePath, source: feature.source })),
          });
        } catch (error) {
          warn({ severity: "failed", code: "run-sources-not-written", message: `sources.json was not written: ${error instanceof Error ? error.message : String(error)}` });
          exitCode = 1;
        }
      }
      let document = formatEnvelope("run", exitCode, runFindings, fields);
      let runResultWritten = false;
      if (flatPickles.length > 0) {
        try {
          writeRunResult(rootDir, config.stateDir, runId, document);
          runResultWritten = true;
        } catch (error) {
          warn({ severity: "failed", code: "run-result-not-written", message: `run.json was not written: ${error instanceof Error ? error.message : String(error)}` });
          exitCode = 1;
          document = formatEnvelope("run", exitCode, runFindings, fields);
        }
      }
      let summaryPath: string | null = null;
      if (flatPickles.length > 0) {
        const markdown = renderRunSummary(JSON.parse(document));
        const written = writeRunSummaryFiles(markdown, {
          rootDir,
          stateDir: config.stateDir,
          runId,
          stepSummaryPath,
        });
        for (const warning of written.warnings) warnings("summary-not-written").write(`${warning}\n`);
        summaryPath = written.runSummaryPath;
        // A summary that was not written is a finding of the run, so the
        // document is serialized again with it, for `--json` and for
        // run.json alike. The verdict stays the one the run.json write
        // decided: a missing summary is a warning, never a failure. A
        // second write that fails leaves the first run.json, which differs
        // only by this warning.
        if (written.warnings.length > 0) {
          document = formatEnvelope("run", exitCode, runFindings, fields);
          if (runResultWritten) {
            try {
              writeRunResult(rootDir, config.stateDir, runId, document);
            } catch {
              // The first run.json stands.
            }
          }
        }
      }
      // After run.json, so a `nuka step` that reads the walk as ended finds
      // the run's record there.
      const stopped = runScenarios.find((scenario) => scenario.stopped !== undefined)?.stopped;
      walk?.end({ how: "finished", exit_code: exitCode, findings: runFindings, ...(stopped === undefined ? {} : { stopped }) });
      if (options.json) options.stdout.write(document);
      // The criteria line is for a run with a control cell or a base, or one
      // where a failure underneath turned a passed scenario's cell broke:
      // the kinds whose verdicts the scenario count above it cannot tell.
      const countHidesVerdicts =
        table.rows.some((row) => row.cells.some((cell) => cell.role === "control")) ||
        runScenarios.some((scenario) => scenario.system === undefined && demotingFailure(scenario) !== undefined);
      const count = (word: (typeof table.rows)[number]["verdict"]): number => table.rows.filter((row) => row.verdict === word).length;
      const criteria =
        base !== undefined
          ? { held: count("held"), proven: count("proven"), failed: count("failed"), unproven: count("unproven"), moved: count("moved"), removed: count("removed") }
          : countHidesVerdicts
            ? { held: count("held"), proven: count("proven"), failed: count("failed") }
            : null;
      return {
        summaryPath,
        retention,
        runResultWritten,
        exitCode,
        notRun: fields.counts.not_run,
        controls: { runs: fields.counts.controls, notRun: fields.counts.controls_not_run },
        notes,
        criteria,
        rows,
        limits,
      };
    };
    // The text a person reads at the end, after the files are written: where
    // they are, the count, each failed scenario, the repeat tallies, and
    // what retention removed.
    const writeRunEnd = (
      locations: Parameters<typeof writeOutputLocations>[1],
      counts: { total: number; passed: number },
      failedScenarios: readonly FailedScenario[],
      tallies: Parameters<typeof writeRepeatTallies>[1],
      end: {
        summaryPath: string | null;
        retention: string | null;
        runResultWritten: boolean;
        notRun?: number;
        controls?: ControlCounts;
        notes?: readonly Finding[];
        criteria?: CriteriaCounts | null;
        rows?: readonly Finding[];
        limits?: readonly RunLimit[];
      },
    ): void => {
      writeOutputLocations(progress, [...locations, ...summaryLocation(end.summaryPath, end.runResultWritten)]);
      // A walk a person stopped did not fail, so the count says stopped.
      const stopped = failedScenarios.filter((failure) => failure.stopped !== undefined).length;
      writeRunSummary(progress, {
        total: counts.total,
        passed: counts.passed,
        failed: counts.total - counts.passed - stopped,
        ...(stopped > 0 ? { stopped } : {}),
        ...(end.notRun !== undefined ? { notRun: end.notRun } : {}),
        durationMs: Date.now() - invocationStartedAt.getTime(),
      });
      if (end.controls !== undefined) writeControlCounts(progress, end.controls);
      if (end.criteria !== undefined && end.criteria !== null) writeCriteriaCounts(progress, end.criteria);
      if (leftOut > 0) progress.write(`${leftOutText(leftOut)}\n`);
      for (const finding of [...failedScenarioFindings(failedScenarios, conditionsOf), ...(end.rows ?? []), ...(end.notes ?? [])]) {
        progress.write(formatFinding(withHint(finding)));
      }
      // After the failures, which come first: a gap matters only once the
      // verdicts it qualifies are read.
      if (end.limits !== undefined) writeLimitCounts(progress, end.limits);
      writeRepeatTallies(progress, tallies, conditionsOf);
      if (end.retention !== null) progress.write(`${end.retention}\n`);
    };
    // One instance for this whole `nuka run` invocation — passed unchanged
    // into every `runScenario` call below, so a run whose several steps
    // (across one scenario or several) each hit an unreadable trace
    // version still only ever writes the stderr warning once, not once per
    // occurrence.
    const onUnknownTraceVersion = createTraceVersionWarner(warnings("trace-version-unknown"));
    const onRequestScreenFailed = createRequestScreenWarner(warnings("show-requests-failed"));

    // Same "one instance, threaded unchanged into every `runScenario` call"
    // shape as `onUnknownTraceVersion` just above.
    const onStepEnd = createStepProgressLogger(progress, { stateDir: config.stateDir, runId });

    // Runs one BeforeAll/AfterAll
    // registration, in isolation — `label` is only ever "BeforeAll" or
    // "AfterAll" here, but shares `doneCallbackMessage`/
    // `pendingOrSkippedMessage`'s own `"Hook"` kind (their wording doesn't
    // otherwise distinguish a scenario hook from a run-scope one). Every
    // failure is reported to stderr right here — the one place both loops
    // below need it — and reported back as a boolean rather than thrown, so
    // each loop decides for itself whether a failure stops the rest
    // (BeforeAll: yes: AfterAll: no — see this file's own header).
    // A run-scope hook belongs to one environment's pass, so its finding
    // names that environment, and its `do` reruns the same targets there.
    const runHookDo = (environment: string): string =>
      runCommand([...options.featureArgs, ...envFlagsOf(environment), ...tagFlags, ...orderFlags(order)]);
    const runOneRunHook = async (
      hook: (typeof compatRunHooks)[number],
      label: "BeforeAll" | "AfterAll",
      environment: string,
    ): Promise<boolean> => {
      const title = hookDisplayTitle(label, hook.name);
      try {
        // Same arity-based done-callback signal as src/run/run-scenario.ts's
        // own hooks, adjusted for a run-scope hook's own zero-argument call
        // convention (src/compat/run-hooks.ts's `RunHookFn` header): *any*
        // declared parameter, not just a second one, is the signal here.
        if (declaresDoneCallback(hook.fn.length, RUN_HOOK_ARG_COUNT)) {
          throw new Error(doneCallbackMessage("Hook", title));
        }
        const returnValue = await runWithTimeout(
          () => Promise.resolve(hook.fn.call(undefined)),
          hook.timeoutMs ?? defaultTimeoutMs,
          "Hook",
          title,
        );
        if (returnValue === "pending" || returnValue === "skipped") {
          throw new Error(pendingOrSkippedMessage("Hook", title, returnValue));
        }
        return true;
      } catch (error) {
        warn({
          severity: "failed",
          code: "hook-failed",
          message: `${title} failed in environment "${environment}": ${error instanceof Error ? error.message : String(error)}`,
          do: runHookDo(environment),
        });
        return false;
      }
    };

    // The base and the old system of `--base`, after head's pass (this
    // file's header): each row's head cells decide which of their cells it
    // needs, and each tree runs those, one environment at a time, against
    // a system built from that tree. The base system builds and starts the
    // base tree's program, from which it reads its environments and
    // their conditions; the old system runs head's code, so it starts
    // head's recipe in the old tree. A signal stops the workers first
    // (SIGTERM, a system's grace period, then SIGKILL), then aborts a
    // tree system's start or stops the tree system, as head's pass does with
    // its own, and then removes the trees: a program left running in a
    // removed tree would outlive nukadoko.
    const runOtherSystems = async (): Promise<void> => {
      if (base === undefined || old === undefined) return;
      const live = new Set<ChildProcess>();
      let treeStart: { readonly abort: AbortController; readonly starting: Promise<unknown> } | null = null;
      let treeSystem: StartedSystem | null = null;
      processSignal ??= installProcessSignalHandlers();
      const signals = processSignal;
      signals.setProcessCleanup(async () => {
        await stopTreeWorkers(live);
        if (treeStart !== null) {
          treeStart.abort.abort();
          await treeStart.starting.catch(() => {});
        }
        await treeSystem?.stop();
        await base.cleanup();
      });
      const serialOf = (document: { readonly feature?: { readonly tags: readonly { readonly name: string }[] } }): boolean =>
        document.feature?.tags.some((tag) => tag.name === "@nukadoko:serial") ?? false;
      const planned = new Map<string, ReturnType<typeof plannedSystemCells>>();
      for (const { feature, pickle } of flatPickles) {
        const line = pickle.location?.line ?? 0;
        const key = criterionKey(feature.relativePath, line);
        const compared = base.criteria.changes.get(key);
        const change = compared?.change ?? "new";
        const headCells = tableEnvironments.map((environment) => {
          const role = roleOf(feature.relativePath, line, environment.name);
          const at = cellKey(feature.relativePath, line, environment.name);
          return { environment: environment.name, role, ...foldHeadCell(cellOutcomes.get(at) ?? [], role, line, proofProblems.get(at)) };
        });
        const context = {
          change,
          held: readCriterionTags(pickle.tags.map((tag) => tag.name)).held,
          mappingChanged: base.mapping.changed,
          retagged: compared?.change === "unchanged" && compared.retagged === true,
          renamed: compared?.change === "unchanged" && compared.renamedFrom !== undefined,
        };
        planned.set(key, plannedSystemCells(headCells, proofRuns, context, oldRolesOf(pickle.tags.map((tag) => tag.name))));
      }
      // A tree's cells that will not run say why on stderr too, beside the
      // count line that shows the rows they turn red.
      const leaveNotRun = (system: "base" | "old", environment: string, reason: string): void => {
        treeNotRun.set(treeKey(system, environment), reason);
        progress.write(`${system} ${environment}  not run: ${reason}\n`);
      };
      // The old system's pass in an environment the ref's mapping requires:
      // head's, or one for head's recipe of that name when head's run did
      // not select it. An environment head no longer has cannot run the
      // ref's mapping on head's code, so its cells say so.
      const oldPassOf = async (environment: string): Promise<EnvironmentPass | string> => {
        if (base.oldEnvironments !== null && "problem" in base.oldEnvironments) {
          return projectRelativeText(`the base's program did not load, so the environments its mapping requires are not known: ${base.oldEnvironments.problem}`, rootDir);
        }
        const known = passes.find((pass) => pass.resolvedEnv.name === environment);
        if (known !== undefined) return known;
        if (environment !== DEFAULT_ENVIRONMENT_NAME && !Object.hasOwn(program?.environments ?? {}, environment)) {
          return "the base's mapping requires this environment, and head's program no longer has it";
        }
        try {
          const resolvedEnv = resolveEnvironment(config, program, environment, true);
          return { resolvedEnv, envArg: environment, ...(await readEnvFiles(resolvedEnv.envFiles)), targetVersion: undefined };
        } catch (error) {
          return `its env files could not be read: ${error instanceof Error ? error.message : String(error)}`;
        }
      };
      const trees = [
        { system: "base" as const, tree: base.base, environments: tableEnvironments },
        { system: "old" as const, tree: base.old, environments: oldEnvironments },
      ];
      for (const { system, tree, environments } of trees) {
        // A system with an obstacle was not built (src/run/base-run.ts):
        // each environment with a cell planned in it says why.
        const obstacle = base.obstacles.find((entry) => entry.system === system);
        if (obstacle !== undefined) {
          for (const { name } of environments) {
            if ([...planned.values()].some((cells) => cells[system].includes(name))) leaveNotRun(system, name, obstacle.reason);
          }
          continue;
        }
        if (tree === null) continue;
        const starter = createSystemStarter({
          rootDir: tree.root,
          // A service's root is read from head's project, so a checkout
          // is head's in every tree (src/program/service-code.ts).
          headRoot: rootDir,
          builds,
          // `@` is in no environment name, so a tree's system directory
          // never meets head's.
          systemDir: (name) => path.join(runDirAbsolute, "systems", `${name}@${system}`),
          recordPath: (absolutePath) => path.relative(runDirAbsolute, absolutePath).split(path.sep).join("/"),
          displayPath: (absolutePath) => path.relative(rootDir, absolutePath).split(path.sep).join("/"),
          // A tree's commands are filled with the tree's absolute paths
          // (`{root}`, `{dir}`), and every path nukadoko prints is
          // relative to the project, so its lines name them from there.
          progress: { write: (chunk: string) => progress.write(projectRelativeText(chunk, rootDir)) },
          tree: system,
          programFromHead: system === "base" && base.base?.programFromHead === true,
          headUrls,
          ...(ownFields === undefined ? {} : { ownFields }),
        });
        for (const { name: environment } of environments) {
          // A signal ends the run, so no tree system starts after it.
          if (signals.interrupted) break;
          const targets: TreeTarget[] = [];
          // The rows the base system would run for paths alone: every one
          // whose head cell here is required and ran, and that no cell of
          // the base already runs.
          const forPaths: TreeTarget[] = [];
          for (const { feature, pickle } of flatPickles) {
            const line = pickle.location?.line ?? 0;
            const key = criterionKey(feature.relativePath, line);
            if (!(planned.get(key)?.[system] ?? []).includes(environment)) {
              const ran = (cellOutcomes.get(cellKey(feature.relativePath, line, environment))?.length ?? 0) > 0;
              if (system === "base" && ran && roleOf(feature.relativePath, line, environment) === "required") {
                forPaths.push({ feature: feature.relativePath, line, serial: serialOf(feature.gherkinDocument), forPaths: true });
              }
              continue;
            }
            if (system === "base") {
              targets.push({ feature: feature.relativePath, line: pickle.location?.line ?? 0, serial: serialOf(feature.gherkinDocument) });
            } else {
              const at = old.at.get(key);
              if (at === undefined) continue;
              const document = base.refFeatures.get(at.feature)?.gherkinDocument;
              targets.push({ feature: at.feature, line: at.line, serial: document === undefined ? false : serialOf(document) });
            }
          }
          if (targets.length === 0 && forPaths.length === 0) continue;
          const pass = system === "base" ? passes.find((entry) => entry.resolvedEnv.name === environment)! : await oldPassOf(environment);
          if (typeof pass === "string") {
            leaveNotRun(system, environment, pass);
            continue;
          }
          let recipe = pass.resolvedEnv.program;
          if (system === "base") {
            try {
              const baseProgram = (await loadProgram(tree.root))?.program ?? null;
              recipe = resolveEnvironment(config, baseProgram, environment, !implicitDefault).program;
            } catch (error) {
              // A row the base was to run for paths alone is no cell, so
              // only a planned cell needs the reason.
              if (targets.length > 0) {
                leaveNotRun(
                  system,
                  environment,
                  projectRelativeText(`the base tree's program does not give this environment: ${error instanceof Error ? error.message : String(error)}`, rootDir),
                );
              }
              continue;
            }
          }
          // Paths are compared only where both sides write execution
          // events: a base that names no {events} would run a pass for
          // nothing to compare.
          if (writesEvents(pass.resolvedEnv.program) && writesEvents(recipe)) targets.push(...forPaths);
          if (targets.length === 0) continue;
          const pathRows = new Set(forPaths.map((target) => criterionKey(target.feature, target.line)));
          let started: StartedSystem | null = null;
          if (recipe !== null) {
            const abort = new AbortController();
            const starting = starter.start(environment, recipe, pass.secrets, abort.signal, pass.envVars);
            treeStart = { abort, starting };
            const result = await starting;
            treeStart = null;
            if (signals.interrupted) await signals.untilExit();
            if (!result.ok) {
              if (result.unavailable === true) {
                leaveNotRun(system, environment, `the ${system} system has no URL to reach: ${result.message}`);
              } else {
                systems.push(result.record());
                leaveNotRun(system, environment, result.aborted ? `a signal stopped the start of the ${system} system` : `the program did not start for the ${system} system`);
                if (!result.aborted) warn({ severity: "warning", code: "program-start-failed", message: result.message });
              }
              continue;
            }
            started = result;
            treeSystem = result;
            warnListsUnread(result);
          }
          const result = await runTreePass({
            system,
            treeRoot: tree.root,
            headRoot: rootDir,
            headStateDir: config.stateDir,
            headSecrets: { envFiles: pass.resolvedEnv.envFiles, publicKeys: config.secrets.public, redactKeys: config.secrets.redact, redactFields: config.secrets.redactFields },
            runId,
            envArg: pass.envArg,
            environment,
            check: options.check,
            headed,
            concurrency,
            targets,
            view: started?.view ?? null,
            needsProof: (feature, line) => system === "base" && needsProof(feature, line, environment, "base"),
            runsOf: (feature, line) => cellOutcomes.get(cellKey(feature, line, environment, system))?.length ?? 0,
            proofRuns,
            onRecord: (record) => {
              if (system === "base") {
                noteRecord(record, {
                  system,
                  ...(pathRows.has(criterionKey(record.feature, record.line)) ? { forPaths: true as const } : {}),
                  row: { feature: record.feature, line: record.line },
                  stepLine: pickleLines.get(criterionKey(record.feature, record.line)) ?? (() => null),
                  inThen: inThenOf(record.feature, record.line),
                });
                return;
              }
              const rowKey = old.rowOf(record.feature, record.line);
              const row = rowKey === undefined ? undefined : rowByKey.get(rowKey);
              const refFeature = base.refFeatures.get(record.feature);
              const refPickle = refFeature?.pickles.find((pickle) => pickle.location?.line === record.line);
              if (row === undefined || refFeature === undefined || refPickle === undefined) {
                warn({ severity: "warning", code: "record-unmatched", file: record.feature, line: record.line, message: "No row of the table matches the record the old system reported here" });
                return;
              }
              noteRecord(record, {
                system,
                row,
                stepLine: pickleStepLines(refPickle, gherkinStepLines(refFeature.gherkinDocument)),
                inThen: (index) => refPickle.steps[index]?.type === PickleStepType.OUTCOME,
                expects: expectsTagsOf(refPickle.tags.map((tag) => tag.name)),
              });
            },
            progress,
            warn,
            stderr,
            live,
            runDir: runDirAbsolute,
          });
          // The handler's SIGTERM stopped the pass's workers, so a cell
          // they left is the signal's and not a worker's failure, and the
          // handler exits once the trees are gone, with no run.json.
          if (signals.interrupted) await signals.untilExit();
          if (result.notRun !== null) leaveNotRun(system, environment, result.notRun);
          if (started !== null) await stopSystem(started, system);
          treeSystem = null;
        }
      }
      processSignal.setProcessCleanup(null);
      await base.cleanup();
    };

    // A target naming one file has nothing to distribute across more than
    // one worker, so `--concurrency` drops back to 1 with a one-line
    // reason (docs/spec.md "Scenarios (the scripted path)",
    // same category as the paths line), before any worker is spawned.
    if (effectiveConcurrency < concurrency) {
      progress.write("--concurrency has nothing to distribute: this run selects one feature file.\n");
    }

    if (effectiveConcurrency > 1) {
      // The concurrent path forwards a signal to its workers with handlers
      // of its own, which a second listener's exit would cut short. Its
      // trees still go: the base run removes them on the process's exit.
      processSignal?.stop();
      processSignal = undefined;
      const {
        allPassed,
        scenariosWritten,
        scenariosPassed,
        failedScenarios,
        repeatTallies,
        interruptedBy,
      } = await runConcurrentPickles({
          rootDir,
          config,
          runId,
          repeat,
          headed,
          runHookDo,
          passes: passes.map((pass) => ({
            envArg: pass.envArg,
            environment: pass.resolvedEnv.name,
            targetVersion: pass.targetVersion,
            secrets: pass.secrets,
            openSystem: async (abort) => {
              const system = await startSystem(pass, abort);
              if (system === null || system === "failed") return system;
              return { view: system.view, close: () => stopSystem(system) };
            },
          })),
          concurrency: effectiveConcurrency,
          selected,
          flatPickles,
          cells: {
            roleOf,
            needsProof,
            runsOf: (feature, line, environment) => cellOutcomes.get(cellKey(feature, line, environment))?.length ?? 0,
            proofRuns,
            onProofProblem: (feature, line, environment, reason) => proofProblems.set(cellKey(feature, line, environment), reason),
          },
          onRecord: noteRecord,
          onBeforeAllFailed: (environment) => beforeAllFailedIn.add(environment),
          progress,
          warn,
          stderr,
        });

      // An interrupted run prunes nothing and writes no run.json, as at
      // `--concurrency 1`, where the signal handler exits first.
      if (interruptedBy !== null) {
        writeRunEnd(stepsLocation(rootDir, config.stateDir, runId, scenariosWritten), { total: scenariosWritten, passed: scenariosPassed }, failedScenarios, repeatTallies, { summaryPath: null, retention: null, runResultWritten: false });
        return exitCodeForSignal(interruptedBy);
      }
      await runOtherSystems();
      const end = await finishRun(allPassed ? "passed" : "failed", failedScenarios);
      writeRunEnd(
        stepsLocation(rootDir, config.stateDir, runId, scenariosWritten),
        { total: scenariosWritten, passed: scenariosPassed },
        failedScenarios,
        repeatTallies,
        end,
      );

      return end.exitCode;
    }

    // --- Execution phase proper: registered once for every pickle below
    // — see this file's own header. ---
    const restoreAllureRuntime = registerAllureRuntime();
    try {
      let allPassed = true;
      // Tallied alongside `allPassed` above, read by the summary/output-
      // location lines near this function's own `return` —
      // `scenariosWritten`/`scenariosPassed`
      // count actual `stdout.write`s below, never `flatPickles.length`:
      // a BeforeAll failure can leave this run with fewer scenario records than pickles selected,
      // and the summary line must say what actually happened, not what was
      // asked for.
      let scenariosWritten = 0;
      let scenariosPassed = 0;
      const failedScenarios: FailedScenario[] = [];

      // Skipped entirely for a run that selects zero pickles: no pickle
      // selected means BeforeAll/AfterAll never run —
      // `hasPickles` gates every step below, including AfterAll.
      const hasPickles = flatPickles.length > 0;

      processSignal ??= installProcessSignalHandlers();

      const beforeAllHooks = compatRunHooks.filter((hook) => hook.type === "beforeAll");
      // Same LIFO convention as src/run/run-scenario.ts's own After-hook
      // loop (that file's own comment: "teardown unwinds in the opposite
      // order setup ran in") — registration order reversed, so the most
      // recently registered AfterAll runs first.
      const afterAllHooks = compatRunHooks
        .filter((hook) => hook.type === "afterAll")
        .slice()
        .reverse();

      // Environment by environment, in the order `--env` named them: a
      // pass ends, its AfterAll and process fixtures included, before the
      // next begins, so two passes never share a moment or a fixture.
      const repeatTally = createRepeatTally();
      for (const [passIndex, pass] of passes.entries()) {
        if (conditionsOf.named && hasPickles) progress.write(`environment ${pass.resolvedEnv.name}\n`);
        let passPassed = true;
        // This environment's own `"process"`-scope fixture cache — one
        // instance, shared by every `runScenario`
        // call of its pass, so a `"process"`-scope fixture named by more than one
        // scenario is built exactly once per environment and torn down once, after
        // the pass
        // (below, near AfterAll). Cheap to create even for a zero-pickle run
        // — an empty cache's own teardown is a no-op.
        const fixtureProcessCache = createFixtureCache();
        // `"failed"` until the invocation's own outcome is known. A signal
        // during a scenario reads this, or `interrupted`, and reports
        // `"failed"` because that invocation did not finish.
        let processOutcome: FixtureOutcome = "failed";
        const tearDownProcessFixtures = runOnce(async () => {
          const outcome = processSignal?.interrupted === true ? "failed" : processOutcome;
          const processFixtureTeardownErrors = await teardownFixtureCache(fixtureProcessCache, outcome);
          for (const teardownError of processFixtureTeardownErrors) {
            // The line is the fixture's own text, with no scenario record to
            // redact it first.
            warnings("fixture-teardown-failed").write(fixtureTeardownWarning(teardownError.fixture, teardownError.message, pass.secrets) + "\n");
          }
        });
        // The pass's system, before BeforeAll: a hook may already talk to
        // the program. A signal while it starts aborts the start, which
        // stops what the start spawned and gives a running setup or url
        // function its signal, before the fixtures' teardown. A signal from
        // then on stops the system after the fixtures.
        const startAbort = new AbortController();
        const starting = hasPickles ? startSystem(pass, startAbort.signal) : Promise.resolve(null);
        processSignal.setProcessCleanup(async () => {
          startAbort.abort();
          await starting.catch(() => {});
          await tearDownProcessFixtures();
        });
        const system = await starting;
        processSignal.setProcessCleanup(tearDownProcessFixtures);
        const started = system === null || system === "failed" ? null : system;
        const primary = started === null ? null : primaryOf(started.view);
        const restoreEnv = primary === null ? () => {} : applySystemEnv(primary.env);
        // What the system declared with `stepsReach`, for every step,
        // fixture, and hook of this pass (src/context/steps-reach.ts).
        // Each `--concurrency` worker declares it again for itself
        // (src/run/run-worker-entry.ts).
        const restoreReach = started === null ? () => {} : setStepsReach({ reach: started.view.stepsReach, environment: started.view.name });
        if (started !== null) {
          processSignal.setProcessCleanup(async () => {
            await tearDownProcessFixtures();
            await started.stop();
          });
        }
        const passEnv = primary === null ? pass.envVars : { ...pass.envVars, ...primary.env };
        const passSecrets = started === null ? pass.secrets : [...pass.secrets, ...started.view.secrets];
        let beforeAllFailed = system === "failed";
        if (beforeAllFailed) passPassed = false;
        if (hasPickles && !beforeAllFailed) {
          for (const hook of beforeAllHooks) {
            const ok = await runOneRunHook(hook, "BeforeAll", pass.resolvedEnv.name);
            if (!ok) {
              beforeAllFailed = true;
              beforeAllFailedIn.add(pass.resolvedEnv.name);
              passPassed = false;
              // Stop at the first BeforeAll failure — same convention
              // as scenario-level Before.
              break;
            }
          }
        }

        // One execution of one pickle in this pass: its record, its run.json
        // entry, and the tallies. A control's failure is the table's to
        // read (src/run/verdict-table.ts), so it never counts as a failed
        // scenario here and never turns the pass red.
        const execute = async (feature: (typeof flatPickles)[number]["feature"], pickle: (typeof flatPickles)[number]["pickle"]): Promise<void> => {
          walk?.begin({
            run_id: runId,
            run_dir: runRelativeDir(config.stateDir, runId).split(path.sep).join("/"),
            scenario: { feature: feature.relativePath, line: pickle.location?.line ?? 0, name: pickle.name, environment: pass.resolvedEnv.name },
            system: primary?.url === undefined ? null : { url: primary.url },
          });
          const record = await runScenario({
            rootDir,
            config,
            programSystem: started?.view ?? null,
            pickle,
            relativeFeaturePath: feature.relativePath,
            gherkinDocument: feature.gherkinDocument,
            vocabulary,
            bindings,
            patterns,
            runId,
            git,
            environment: pass.resolvedEnv.name,
            policy: pass.resolvedEnv.policy,
            targetVersion: pass.targetVersion,
            env: passEnv,
            secrets: passSecrets,
            instantiateCompatWorld,
            onWorldSetupFailure: (message) => {
              warnings("world-setup-failed").write(`${message}\n`);
            },
            compatHooks,
            customWorld,
            defaultTimeoutMs,
            onUnknownTraceVersion,
            onRequestScreenFailed,
            onStepEnd,
            fixtureGraph,
            fixtureProcessCache,
            processSignal,
            ...(walk === undefined ? {} : { pauseAfterStep: walk.pauseAfter }),
          });

          // One JSON line per completed scenario record, streamed as it
          // finishes; everything else about
          // this run goes to stderr, never stdout.
          noteRecord(record);
          // A `"scenario"`-scope fixture's own teardown failure, already
          // recorded on `record.teardown_
          // errors` (src/run/run-scenario.ts); announced here too, on
          // stderr, so it is never silent even though it never changes
          // `record.status` or this run's own exit code. Redacted on this
          // write as well: the record's copy is already redacted, and this
          // stderr line has to stay that way on its own.
          for (const teardownError of record.teardown_errors ?? []) {
            warnings("fixture-teardown-failed").write(fixtureTeardownWarning(teardownError.fixture, teardownError.message, pass.secrets) + "\n");
          }
          if (roleOf(record.feature, record.line, record.environment) === "control") return;
          scenariosWritten += 1;
          if (record.status === "passed") {
            scenariosPassed += 1;
          }
          if (repeat > 1) repeatTally.note(record);
          if (record.status !== "passed") {
            passPassed = false;
            failedScenarios.push(failedScenarioOf(record));
          }
        };
        const environment = pass.resolvedEnv.name;

        // Iteration-major under `--repeat`: the whole selection once, then
        // again, so a failure that depends on what ran before it meets the
        // same neighbours on every pass. `executionIndex` numbers the
        // boundary lines across every pass (1..total), not per pass.
        if (hasPickles && !beforeAllFailed) {
          for (let iteration = 0; iteration < repeat; iteration += 1) {
          for (const [pickleIndex, { feature, pickle }] of flatPickles.entries()) {
            const executionIndex = (passIndex * repeat + iteration) * flatPickles.length + pickleIndex;
            const line = pickle.location?.line ?? 0;
            // This pickle's own boundary line, right before its execution
            // actually begins.
            writeScenarioBoundary(progress, {
              index: executionIndex + 1,
              total: flatPickles.length * repeat * passes.length,
              relativeFeaturePath: feature.relativePath,
              line,
              name: roleOf(feature.relativePath, line, environment) === "control" ? `${pickle.name}  (control)` : pickle.name,
            });
            await execute(feature, pickle);
          }
          }
          // A control whose Then failed runs again, in the same pass and the
          // same system, until it has broken the same claim at the same line
          // `--proof-runs` times or a run disagrees. One round at a time, so a cell
          // stops at the first run that disagrees.
          for (;;) {
            const due = flatPickles.filter(({ feature, pickle }) => needsProof(feature.relativePath, pickle.location?.line ?? 0, environment));
            if (due.length === 0) break;
            for (const { feature, pickle } of due) {
              const line = pickle.location?.line ?? 0;
              writeProofRunBoundary(progress, {
                relativeFeaturePath: feature.relativePath,
                line,
                name: pickle.name,
                environment,
                run: (cellOutcomes.get(cellKey(feature.relativePath, line, environment))?.length ?? 0) + 1,
                of: proofRuns,
              });
              await execute(feature, pickle);
            }
          }
        }

        // AfterAll is attempted whether or not BeforeAll failed, and whether
        // or not any pickle actually passed — the only thing that suppresses it is
        // `!hasPickles`, already excluded above. Every registration is
        // attempted regardless of an earlier one's own failure (unlike
        // BeforeAll) — same "teardown always runs, in full" convention as
        // src/run/run-scenario.ts's own After-hook loop.
        if (hasPickles && system !== "failed") {
          for (const hook of afterAllHooks) {
            const ok = await runOneRunHook(hook, "AfterAll", pass.resolvedEnv.name);
            if (!ok) {
              passPassed = false;
            }
          }
        }

        // `"process"`-scope fixture teardown — once, after every scenario in
        // this invocation has finished, after
        // AfterAll (a `"process"`-scope fixture is nukadoko's own machinery,
        // not a compat hook's teardown target, so it has no ordering promise
        // relative to AfterAll beyond "after every scenario"). Never changes
        // `allPassed` — a teardown failure must not turn an otherwise-green
        // run red for a reason unrelated to the acceptance criteria, the same
        // rule scenario-scope teardown follows — and, unlike a scenario-scope
        // failure, has no single `ScenarioRecord` of its own to land on (this
        // process-scope cache spans every scenario in the invocation, not
        // one), so it is announced on stderr only. That line is the fixture's
        // own text, with no scenario record to redact it first.
        processOutcome = passPassed ? "passed" : "failed";
        await tearDownProcessFixtures();
        if (started !== null) {
          processSignal.setProcessCleanup(null);
          await stopSystem(started);
        }
        restoreEnv();
        restoreReach();
        if (!passPassed) allPassed = false;
      }

      await runOtherSystems();
      const end = await finishRun(allPassed ? "passed" : "failed", failedScenarios);
      writeRunEnd(
        stepsLocation(rootDir, config.stateDir, runId, scenariosWritten),
        { total: scenariosWritten, passed: scenariosPassed },
        failedScenarios,
        repeatTally.list(),
        end,
      );

      return end.exitCode;
    } finally {
      restoreAllureRuntime();
    }
  } catch (error) {
    // runCli turns the throw into an unexpected-error, exit 1
    // (`failInShape`). The walk ends with that same finding first, so it
    // releases its lock and a `nuka step` waiting on it reports the error
    // instead of a walk that looks alive until the process is gone.
    walk?.end({ how: "error", exit_code: FAILED_EXIT_CODE, findings: [{ ...refusalOf(error, "unexpected-error", "run"), severity: "error" }] });
    throw error;
  } finally {
    await prepared?.cleanup();
    processSignal?.stop();
  }
}
