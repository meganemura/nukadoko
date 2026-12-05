import { conditionTagText, describeConditions, expectsTagsOf, HELD_TAG, readCriterionTags, roleIn, type CellRole, type Conditions } from "../condition/condition.js";
import type { Finding } from "../finding/finding.js";
import type { RunClaim, RunMappingChanges, RunRowChange, RunRowVerdict, RunScenario, RunTable, RunTableCell, RunTableRow, RunSystemName } from "../record/run-result.js";
import type { ClaimReadingValue } from "../record/types.js";
import { shellWord } from "../shell/shell-word.js";
import { stepJudgedTooEarly } from "./events-after-stop.js";
import { firstUnexpected, unexpectedReason } from "./underneath.js";

// Responsibility: the verdict table (docs/spec.md "Verdicts"): from a run's
// executions, one cell per criterion, system, and environment, and from the
// cells, one verdict per criterion, which the exit code follows. Also which
// cells of the base and the old system a criterion needs, and when a cell
// needs another proof run. Boundary: pure. Running scenarios, in head's
// tree and in the trees of `nuka run --base`, and running them again for
// proof, is src/cli/run.ts's, src/run/run-concurrent.ts's, and
// src/run/tree-pass.ts's.
//
// Only a Then proves. An execution whose first failure is a claim broken
// at a line in Then position is `fail` at that line; anything else that
// stopped it (a Given or When error, an undefined line, a claim nukadoko
// could not judge, a hook) is `broke`, and `broke` never proves, because a
// When that errors where the behaviour is absent says nothing about whether
// the Then can tell the difference.
//
// A cell where the behaviour is absent (a head control, or a base cell)
// proves only with `--proof-runs` agreeing failures: the same claim (its
// position among its step's claims) breaking at the same Then line in each
// run of the cell. One failure could be the program being slow once, and
// proof is the one verdict that reads a failure as good news, so it is the
// one that needs the failure repeated. Two runs that broke two claims of
// one line failed for two reasons, so they disagree. The values need not
// agree: one that legitimately differs between runs, such as a generated
// id, would make every proof flaky. Each run's value is kept on the cell
// instead, for a reader to weigh. A required head cell and an old cell
// need no proof runs: a failure there is red whether or not it repeats.
//
// The systems, and why each runs only some rows: head runs every row. The
// base system (the ref's code under head's criteria and mapping) runs a new
// or changed row, where it shows the behaviour is absent before the change;
// it is skipped when head already failed, or when a head control already
// proves the row, since nothing it shows could change the verdict. A row
// tagged `@held` always runs there, since `@held` says the base has the
// behaviour and only the base can show that. The old system (head's code
// under the ref's criteria and mapping) runs an unchanged row when the
// mapping changed or the row was retagged or renamed, and head passed,
// where it shows the approved sentence still means what it meant. A retag
// or a rename is judged as a mapping change because a tag, a name, or a
// file can select a hook or steer a World: the sentence is the same, and
// what runs it may not be. Which environments
// the old system runs a row in is mapping too: the ref's environments, and
// the row's role in each from the conditions the ref gives them, since an
// unchanged row's condition tags are the ref's.

/** One execution, read for the table. A `pass` that judged no claim in
 * Then position says why in `judgedBy` (run.json's `judged_by`), since
 * no system can then show its Then failing. A `fail` names the claim that
 * broke, by its position among its step's claims, and the actual value it
 * saw. A `broke` a hook caused names the hook in `reason`, and so does
 * one whose claim on execution events the system's stop judged otherwise
 * (src/run/events-after-stop.ts). A `stopped`
 * names the line of the step a walk was stopped after: the steps after
 * it did not run, which is neither a pass nor something the program
 * broke. */
export type ExecutionOutcome =
  | { readonly kind: "pass"; readonly judgedBy?: "compat" | "nothing" | "judgment" }
  | { readonly kind: "fail"; readonly line: number; readonly claim: number; readonly actual: ClaimReadingValue }
  | { readonly kind: "broke"; readonly line: number; readonly reason?: string }
  | { readonly kind: "stopped"; readonly line: number };

type Execution = Pick<RunScenario, "status" | "line" | "steps" | "hooks" | "judged_by" | "stopped" | "expects">;

/** What one execution came to. `inThen` says whether the step at an index
 * stands in Then position. Pure. */
export function executionOutcome(execution: Execution, inThen: (index: number) => boolean): ExecutionOutcome {
  // A claim judged on lines still on their way decided nothing, whatever
  // the execution came to.
  const tooEarly = stepJudgedTooEarly(execution.steps);
  if (tooEarly !== -1) {
    const line = execution.steps[tooEarly]!.line ?? execution.line;
    return { kind: "broke", line, reason: `a claim at line ${line} was judged before every execution event it counts had arrived` };
  }
  // A system that declares `stepsReach: "url"` refused a command the
  // execution tried to run (src/context/steps-reach.ts). Whatever the
  // execution came to, nothing it did reached the program the way the
  // system says it must, and a step that caught the refusal would
  // otherwise pass.
  const refused = execution.steps.findIndex((step) => (step.observed?.processes ?? []).some((entry) => entry.refused !== undefined));
  if (refused !== -1) {
    const line = execution.steps[refused]!.line ?? execution.line;
    return { kind: "broke", line, reason: `the step at line ${line} was refused a command: the environment declares stepsReach: "url"` };
  }
  if (execution.status === "passed") {
    // Claims that held over a program that failed underneath them, in a
    // way the criterion does not name, prove nothing about it.
    const failure = firstUnexpected(execution);
    if (failure !== undefined) return { kind: "broke", line: failure.line, reason: unexpectedReason(failure) };
    return execution.judged_by === undefined ? { kind: "pass" } : { kind: "pass", judgedBy: execution.judged_by };
  }
  if (execution.status === "stopped") return { kind: "stopped", line: execution.stopped?.line ?? execution.line };
  const index = execution.steps.findIndex((step) => step.status !== "passed" && step.status !== "skipped");
  if (index === -1) {
    const reason = hookFailure(execution);
    return reason === undefined ? { kind: "broke", line: execution.line } : { kind: "broke", line: execution.line, reason };
  }
  const step = execution.steps[index]!;
  const line = step.line ?? execution.line;
  const claimBroken = step.status === "failed" && step.error?.kind === "claim_broken" && inThen(index);
  const claims = step.claims ?? [];
  const claim = claims.findIndex((entry) => entry.outcome === "broken");
  // A claim_broken error names a broken claim by construction; without one
  // to point at, the run has no claim to agree on, so it cannot prove.
  if (!claimBroken || claim === -1) return { kind: "broke", line };
  return { kind: "fail", line, claim, actual: brokenActual(claims[claim]!) };
}

// Which hook failed an execution none of whose steps failed. Its cell
// then stands at the scenario's line, which names no step, and an After
// hook that failed after every claim was judged stopped nothing before a
// claim, so the reason says which hook it was and when it ran.
function hookFailure(execution: Execution): string | undefined {
  const hook = execution.hooks.find((entry) => entry.status === "failed");
  if (hook === undefined) return undefined;
  if (hook.type === "before") return "a Before hook failed before its steps ran";
  if (hook.type === "after") return execution.stopped === undefined ? "an After hook failed after its steps passed" : "an After hook failed after the walk was stopped";
  if (hook.type !== "after_step") return undefined;
  const step = hook.step_index === undefined ? undefined : execution.steps[hook.step_index];
  return `an AfterStep hook failed after the step at line ${step?.line ?? execution.line} passed`;
}

/** The actual value a broken claim saw, as run.json carries it: whole, as
 * the start of its JSON when run.json cut it, or why it had none. For a
 * claim over each item, the first broken item claim's. */
function brokenActual(claim: RunClaim): ClaimReadingValue {
  const comparison =
    "each" in claim
      ? claim.each.results.flatMap((item) => (item.selected && item.outcome === "broken" ? item.claims.filter((entry) => entry.outcome === "broken") : []))[0]
      : claim;
  if (comparison === undefined) return { reason: claim.reason ?? "no item claim broke" };
  const bytes = (comparison as { readonly actual_bytes?: number }).actual_bytes;
  if (bytes !== undefined) return { json_start: String(comparison.actual), json_bytes: bytes };
  if (Object.hasOwn(comparison, "actual")) return { value: comparison.actual };
  return { reason: comparison.reason ?? "the actual value held nothing" };
}

function sameOutcome(a: ExecutionOutcome, b: ExecutionOutcome): boolean {
  if (a.kind === "pass" || b.kind === "pass") return a.kind === b.kind;
  if (a.kind === "fail" && b.kind === "fail") return a.line === b.line && a.claim === b.claim;
  if (a.kind === "broke" && b.kind === "broke") return a.line === b.line && a.reason === b.reason;
  if (a.kind === "stopped" && b.kind === "stopped") return a.line === b.line;
  return false;
}

/** A cell's executions folded: what every one came to when they agree,
 * `flaky` at the first one that did not pass when they do not. A `fail`
 * keeps the claim every run broke and the actual value each run saw, in
 * run order, and a `broke` the hook every run failed in. Runs a different
 * hook stopped at one line disagree. Pure. */
export function foldCell(outcomes: readonly ExecutionOutcome[]): Pick<RunTableCell, "outcome" | "line" | "runs" | "claim" | "actuals" | "reason"> {
  const first = outcomes[0];
  if (first === undefined) return { outcome: "not-run", runs: 0 };
  if (outcomes.every((outcome) => sameOutcome(outcome, first))) {
    if (first.kind === "pass") return { outcome: "pass", runs: outcomes.length };
    if (first.kind === "broke") return { outcome: "broke", line: first.line, runs: outcomes.length, ...(first.reason === undefined ? {} : { reason: first.reason }) };
    if (first.kind === "stopped") return { outcome: "stopped", line: first.line, runs: outcomes.length };
    const actuals = outcomes.map((outcome) => (outcome as Extract<ExecutionOutcome, { kind: "fail" }>).actual);
    return { outcome: "fail", line: first.line, runs: outcomes.length, claim: first.claim, actuals };
  }
  const failing = outcomes.find((outcome) => outcome.kind !== "pass") as Exclude<ExecutionOutcome, { kind: "pass" }>;
  return { outcome: "flaky", line: failing.line, runs: outcomes.length };
}

/** A head cell's executions folded as the table judges them: a control
 * whose proof round could not finish (`proofProblem`,
 * src/run/run-concurrent.ts) is `broke` at the scenario's `line` with
 * that reason, whatever its earlier runs came to, since a proof that
 * could not finish proves nothing. The plan of the base and the old system
 * reads this same cell, or it would skip a base cell for a proof the
 * table does not count. Pure. */
export function foldHeadCell(
  outcomes: readonly ExecutionOutcome[],
  role: CellRole,
  line: number,
  proofProblem: string | undefined,
): Pick<RunTableCell, "outcome" | "line" | "runs" | "claim" | "actuals" | "reason"> {
  const folded = foldCell(outcomes);
  if (role !== "control" || proofProblem === undefined) return folded;
  return { outcome: "broke", line, runs: folded.runs, reason: proofProblem };
}

/** Whether a cell stands where the criterion's behaviour is absent, so
 * that a Then failing there is proof: a head control, or a base cell. */
function absentHere(role: CellRole, system: RunSystemName): boolean {
  return system === "base" || (system === "head" && role === "control");
}

/** Whether a cell runs once more for proof: a head control or a base cell
 * whose every run so far broke the same claim at the same Then line, fewer
 * than `proofRuns` times. A pass, a `broke`, or a run that disagrees ends
 * the proof runs. Pure. */
export function needsProofRun(role: CellRole, outcomes: readonly ExecutionOutcome[], proofRuns: number, system: RunSystemName = "head"): boolean {
  const first = outcomes[0];
  if (!absentHere(role, system) || first === undefined || first.kind !== "fail") return false;
  return outcomes.length < proofRuns && outcomes.every((outcome) => sameOutcome(outcome, first));
}

/** Whether a cell is proof that its criterion tells the behaviour apart:
 * a head control or a base cell that broke the same claim at the same
 * Then line in `proofRuns` runs or more. Pure. */
export function proves(cell: Pick<RunTableCell, "role" | "outcome" | "runs"> & { readonly system?: RunSystemName }, proofRuns: number): boolean {
  return absentHere(cell.role, cell.system ?? "head") && cell.outcome === "fail" && cell.runs >= proofRuns;
}

function runsText(runs: number): string {
  return runs === 1 ? "1 run" : `${runs} runs`;
}

/** What `nuka run --base` knows of one criterion: how it compares with the
 * ref, whether it carries `@held`, whether the mapping changed, and
 * whether its own tags, or its name or file (`renamed_from`), changed.
 * `mappingUnseen`: the mapping counts as changed only because the
 * comparison could not see all of it (src/run/system-obstacles.ts), so a
 * reason must not say it changed. */
export interface RowContext {
  readonly change: "unchanged" | "changed" | "new";
  readonly held: boolean;
  readonly mappingChanged: boolean;
  readonly mappingUnseen?: boolean;
  readonly retagged: boolean;
  readonly renamed: boolean;
  /** Why head's passing executions judged no claim in Then position, when
   * they did not: a compat step stands there (`compat`), no claim step
   * does (`nothing`), or its only claims are judged-as claims, which a
   * judgment decides (`judgment`). */
  readonly thenJudgesNoClaim?: "compat" | "nothing" | "judgment";
}

function listed(parts: readonly string[]): string {
  return parts.length <= 2 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}`;
}

// What changed under an unchanged row since the base, as the clause of its
// reason, or `null` when nothing did.
function underneathChange(context: RowContext): string | null {
  const own = [...(context.retagged ? ["its tags"] : []), ...(context.renamed ? ["its name or its file"] : [])];
  if (context.mappingUnseen === true) return `the mapping could not be compared with the base's${own.length === 0 ? "" : `, and ${listed(own)} changed since the base`}`;
  const changed = [...(context.mappingChanged ? ["the mapping"] : []), ...own];
  return changed.length === 0 ? null : `${listed(changed)} changed since the base`;
}

/** The environments a row needs a base cell and an old cell in, from its
 * head cells and its role in each of the old system's environments
 * (module header). `context` absent: a run without `--base`, which has
 * neither system. Pure. */
export function plannedSystemCells(
  headCells: readonly Pick<RunTableCell, "environment" | "role" | "outcome" | "runs">[],
  proofRuns: number,
  context: RowContext | undefined,
  oldRoles: readonly Pick<RunTableCell, "environment" | "role">[] = headCells,
): { readonly base: readonly string[]; readonly old: readonly string[] } {
  const none = { base: [], old: [] };
  if (context === undefined) return none;
  const required = headCells.filter((cell) => cell.role === "required");
  if (required.length === 0 || required.some((cell) => cell.outcome !== "pass")) return none;
  const environments = required.map((cell) => cell.environment);
  if (context.change === "unchanged") {
    if (underneathChange(context) === null) return none;
    return { base: [], old: oldRoles.filter((cell) => cell.role === "required").map((cell) => cell.environment) };
  }
  if (!context.held && headCells.some((cell) => proves({ ...cell, system: "head" }, proofRuns))) return none;
  // A Then a judgment decides compares nothing, so a base cell passes
  // whatever the base does and cannot change the verdict.
  if (!context.held && context.thenJudgesNoClaim === "judgment") return none;
  return { base: environments, old: [] };
}

function failedReason(red: RunTableCell): string {
  const where = `in ${red.environment}`;
  if (red.outcome === "not-run") return `did not run ${where}: ${red.reason ?? "no execution was recorded"}`;
  if (red.outcome === "fail") return `a claim broke at line ${red.line} ${where}`;
  if (red.outcome === "broke") return red.reason === undefined ? `stopped at line ${red.line} ${where} before a claim there was judged` : `${where}, ${red.reason}`;
  if (red.outcome === "stopped") return `the walk was stopped with nuka step stop after line ${red.line} ${where}, so the steps after it did not run and nothing shows it holds`;
  return `its ${runsText(red.runs)} ${where} disagree, the first that did not pass at line ${red.line}`;
}

// Why a row with a required head cell that did not pass is red. The first
// such cell's clause names every other required environment whose cell
// came to the same thing, as the base and the old system's clauses do, and
// the clause ends with the required environments that passed. Every one
// of those cells was required, so the criterion was declared to hold in
// each, and a pass beside a failure is the shape a defect that depends on
// the environment leaves (a time zone, a pinned clock, a seed): without
// the contrast, a reader has to find it in the columns. It names no
// cause, since environments may differ in more than their conditions, and
// nukadoko measured only that the cells differ.
function failedRowReason(required: readonly RunTableCell[]): string {
  const red = required.filter((cell) => cell.outcome !== "pass");
  const placeholder = "\u0000";
  const template = (cell: RunTableCell): string => failedReason({ ...cell, environment: placeholder });
  const first = template(red[0]!);
  const broke = red.filter((cell) => template(cell) === first).map((cell) => cell.environment);
  // A function, for the reason systemCellsClause gives.
  const clause = first.replace(placeholder, () => broke.join(", "));
  const passed = required.filter((cell) => cell.outcome === "pass").map((cell) => cell.environment);
  return passed.length === 0 ? clause : `${clause}, and passes in ${passed.join(", ")}, where it is required too`;
}

// What a base or an old cell came to, as the clause of a reason that
// names it. An old cell's line is in the base's feature file, which the
// old system runs, so it says so.
function systemCellClause(cell: RunTableCell, proofRuns: number): string {
  const where = cell.system === "old" ? `in the old system in ${cell.environment}` : `at the base in ${cell.environment}`;
  const line = cell.system === "old" ? `line ${cell.line} of the base's feature file` : `line ${cell.line}`;
  if (cell.outcome === "not-run") return `it did not run ${where}: ${cell.reason ?? "no execution was recorded"}`;
  if (cell.outcome === "pass") return `it passed ${where}`;
  if (cell.outcome === "broke") return cell.reason === undefined ? `it stopped at ${line} ${where} before a claim there was judged` : `${where}, ${cell.reason}`;
  if (cell.outcome === "stopped") return `the walk was stopped after ${line} ${where}`;
  if (cell.outcome === "flaky") return `its ${runsText(cell.runs)} ${where} disagree, the first that did not pass at ${line}`;
  return cell.system === "base" && cell.runs < proofRuns
    ? `a claim broke at ${line} ${where} in only ${runsText(cell.runs)}, and proof needs ${proofRuns}`
    : `a claim broke at ${line} ${where}`;
}

// The clause for the first cell that did not pass, naming every other
// environment whose cell came to the same thing, so a reason does not read
// as if one environment alone fell short when several did.
function systemCellsClause(cells: readonly RunTableCell[], proofRuns: number): string {
  const placeholder = "\u0000";
  const template = (cell: RunTableCell): string => systemCellClause({ ...cell, environment: placeholder }, proofRuns);
  const first = template(cells[0]!);
  const environments = cells.filter((cell) => template(cell) === first).map((cell) => cell.environment);
  // A function, since a replacement string reads `$&` or `$`` in a name as a pattern.
  return first.replace(placeholder, () => environments.join(", "));
}

function controlProofReason(passedIn: string, proof: RunTableCell): string {
  return `passes in ${passedIn}, and a claim broke at line ${proof.line} in ${proof.environment}, where its conditions do not hold, in each of ${runsText(proof.runs)}`;
}

/** A row's verdict and the sentence that says why, from its cells (module
 * header and docs/spec.md "Verdicts"). Red for a required head cell that
 * did not pass, or for a row with no required cell at all, which nothing
 * shows holds; under `--base`, red too for a new or changed row nothing
 * proves (`unproven`) and an unchanged row the old system does not pass
 * (`moved`). A control never turns a row red, and proves a row that is
 * not red, unchanged or not. Pure. */
export function judgeRow(
  cells: readonly RunTableCell[],
  proofRuns: number,
  context?: RowContext,
): { readonly verdict: RunRowVerdict; readonly reason: string } {
  const head = cells.filter((cell) => cell.system === "head");
  const required = head.filter((cell) => cell.role === "required");
  if (required.length === 0) {
    return { verdict: "failed", reason: "no environment of this run meets its conditions, so every cell is a control and nothing shows that it holds" };
  }
  if (required.some((cell) => cell.outcome !== "pass")) return { verdict: "failed", reason: failedRowReason(required) };
  const passedIn = required.map((cell) => cell.environment).join(", ");
  const controls = head.filter((cell) => cell.role === "control");
  const controlProof = controls.find((cell) => proves(cell, proofRuns));

  if (context === undefined) {
    if (controlProof !== undefined) return { verdict: "proven", reason: controlProofReason(passedIn, controlProof) };
    if (controls.length === 0) return { verdict: "held", reason: `passes in ${passedIn}` };
    return {
      verdict: "held",
      reason: `passes in ${passedIn}; no control shows a Then failing where its conditions do not hold (${controls.map((cell) => `${cell.environment}: ${cellText(cell)}`).join(", ")})`,
    };
  }

  if (context.change === "unchanged") {
    const changed = underneathChange(context);
    if (changed !== null) {
      const old = cells.filter((cell) => cell.system === "old");
      const moved = old.filter((cell) => cell.outcome !== "pass");
      if (old.length === 0) {
        return { verdict: "moved", reason: `passes in ${passedIn}, but ${changed} and the old system did not run it` };
      }
      if (moved.length > 0) {
        return { verdict: "moved", reason: `passes in ${passedIn}, but ${changed}, and ${systemCellsClause(moved, proofRuns)}` };
      }
    }
    // The base answers whether an unchanged row's meaning moved, not
    // whether its Then tells the behaviour apart, so a control proves it
    // as it would without --base: one set of cells reads one way.
    if (controlProof !== undefined) {
      const proven = controlProofReason(passedIn, controlProof);
      return { verdict: "proven", reason: changed === null ? proven : `${proven}, and it passed in the old system, where the base's mapping runs head's code` };
    }
    if (changed === null) return { verdict: "held", reason: `passes in ${passedIn}, and neither it nor the mapping changed since the base` };
    return { verdict: "held", reason: `passes in ${passedIn}, and in the old system, where the base's mapping runs head's code` };
  }

  const base = cells.filter((cell) => cell.system === "base");
  const baseProof = base.find((cell) => proves(cell, proofRuns));
  if (baseProof !== undefined) {
    const proven = `passes in ${passedIn}, and a claim broke at line ${baseProof.line} at the base in ${baseProof.environment} in each of ${runsText(baseProof.runs)}`;
    return { verdict: "proven", reason: context.held ? `${proven}, so the base does not have this behaviour and @held is not needed` : proven };
  }
  if (controlProof !== undefined) return { verdict: "proven", reason: controlProofReason(passedIn, controlProof) };
  if (context.held) {
    if (base.length > 0 && base.every((cell) => cell.outcome === "pass")) {
      return { verdict: "held", reason: `passes in ${passedIn} and at the base, as @held says` };
    }
    const short = base.filter((cell) => cell.outcome !== "pass");
    const clause = short.length === 0 ? "it did not run at the base" : systemCellsClause(short, proofRuns);
    return { verdict: "unproven", reason: `passes in ${passedIn}, and @held says the base has this behaviour, but ${clause}` };
  }
  const absent = [
    ...base.map((cell) => `base ${cell.environment}: ${cellText(cell)}${cell.outcome === "not-run" && cell.reason !== undefined ? ` (${cell.reason})` : ""}`),
    ...controls.map((cell) => `control ${cell.environment}: ${cellText(cell)}`),
  ];
  // A Then whose claims a reader judges compares nothing, so no system can
  // prove it, and no system can leave it unproven either: the judgment
  // column decides it (src/run/judgments.ts), and the row is held on what
  // the machine compared, which is everything before that Then.
  if (context.thenJudgesNoClaim === "judgment" && !context.held) {
    return {
      verdict: "held",
      reason: `passes in ${passedIn}, and its Then asks for a judgment and compares nothing, so no system can show it failing where its behaviour is absent: its judgment decides it`,
    };
  }
  // Only a claim in Then position proves, so a row whose Then judges none
  // is unproven by what its Then is, not by what the base did.
  if (context.thenJudgesNoClaim !== undefined) {
    const then = context.thenJudgesNoClaim === "compat" ? "its Then is a compat step, which judges no claim" : "no claim step stands in its Then position";
    return {
      verdict: "unproven",
      reason: `passes in ${passedIn}, but ${then}, so no system can show a Then failing where its behaviour is absent${absent.length === 0 ? "" : ` (${absent.join(", ")})`}`,
    };
  }
  return {
    verdict: "unproven",
    reason:
      absent.length === 0
        ? `passes in ${passedIn}, and no system where its behaviour is absent ran it, so nothing shows a Then failing without the change`
        : `passes in ${passedIn}, and nothing shows a Then failing where its behaviour is absent (${absent.join(", ")})`,
  };
}

/** A cell as the summary and a reason name it: `pass`, `fail@12`,
 * `broke@9`, `stopped@9`, `flaky@12`, or `·` when it did not run. Pure. */
export function cellText(cell: Pick<RunTableCell, "outcome" | "line">): string {
  if (cell.outcome === "not-run") return "·";
  if (cell.outcome === "pass") return "pass";
  return `${cell.outcome}@${cell.line}`;
}

/** One selected criterion: a pickle the run selected. */
export interface SelectedCriterion {
  readonly feature: string;
  readonly line: number;
  readonly name: string;
  /** Every tag the pickle carries. */
  readonly tags: readonly string[];
}

/** One environment of the run, with what it declares. */
export interface TableEnvironment {
  readonly name: string;
  readonly conditions: Conditions | undefined;
}

/** For each condition `tags` name, the value `declared` holds for it, or
 * `null` when it holds none: what a cell's role came from. Pure. */
export function conditionsOfCell(tags: readonly string[], declared: Conditions | undefined): Record<string, boolean | string | null> {
  const names = [...new Set(readCriterionTags(tags).conditions.map((tag) => tag.name))];
  return Object.fromEntries(names.map((name) => [name, declared !== undefined && Object.hasOwn(declared, name) ? declared[name]! : null]));
}

/** The role each cell of a criterion has, in the run's environments. */
export function rolesOf(tags: readonly string[], environments: readonly TableEnvironment[]): CellRole[] {
  const { conditions } = readCriterionTags(tags);
  return environments.map((environment) => roleIn(conditions, environment.conditions));
}

/** Whether a criterion has a required cell in one of `environments`:
 * one of them meets every condition its tags name. Pure. */
export function hasRequiredCell(tags: readonly string[], environments: readonly TableEnvironment[]): boolean {
  return rolesOf(tags, environments).includes("required");
}

/** The line the summary and stderr give the criteria a run left out under
 * `--env`, so the two say it in the same words. */
export function leftOutText(count: number): string {
  return count === 1
    ? "1 criterion not run: its conditions hold in no selected environment"
    : `${count} criteria not run: their conditions hold in no selected environment`;
}

/** A `criterion-without-required-cell` finding for each row with no
 * required cell, which only a run under `--no-check` reaches: the row is
 * red, and the table's reason alone gave no command. `elsewhere` names an
 * environment of the program the run did not start that meets the
 * row's conditions, for a `do:` line that runs the scenario there; without
 * one, the `do:` line is `nuka check` on the file, which names the tags
 * and the environments as `condition-unmet`. Pure. */
export function rowsWithoutRequiredCell(
  table: Pick<RunTable, "rows">,
  environments: readonly TableEnvironment[],
  elsewhere: (tags: readonly string[]) => string | undefined,
): Finding[] {
  const described = environments.map((environment) => `${environment.name} (${describeConditions(environment.conditions)})`).join("; ");
  return table.rows.flatMap((row) => {
    // A removed row has no cells at all, and is green.
    if (row.verdict === "removed" || row.cells.some((cell) => cell.role === "required")) return [];
    const { conditions } = readCriterionTags(row.conditions);
    const other = elsewhere(row.conditions);
    return [
      {
        severity: "failed",
        code: "criterion-without-required-cell",
        file: row.feature,
        line: row.line,
        message:
          `Scenario "${row.name}" needs ${conditions.map(conditionTagText).join(" ")}, and no environment of this run meets ${conditions.length === 1 ? "it" : "all of them"}: ${described}. ` +
          "Its cells are all controls, so nothing shows that it holds",
        do: (other === undefined ? ["nuka", "check", row.feature] : ["nuka", "run", `${row.feature}:${row.line}`, "--env", other]).map(shellWord).join(" "),
      },
    ];
  });
}

/** A finding for each `unproven` and `moved` row, which has no failed
 * execution to carry one: the row's reason, and a `do:` line that judges
 * the row again against `base`, the commit the run compared with, in the
 * environments the run named.
 * Where an obstacle kept the system the verdict reads (the base system for
 * `unproven`, the old system for `moved`) from being built
 * (src/run/system-obstacles.ts), `--base` cannot judge the row until it
 * goes: the `do:` line runs the row without `--base`, and the obstacle's
 * edit, when it has one, is the `fix:` line. Pure. */
export function judgedRowFindings(
  table: Pick<RunTable, "rows">,
  base: string,
  envFlags: readonly string[],
  obstacles: readonly { readonly system: "base" | "old"; readonly fix?: string }[] = [],
): Finding[] {
  return table.rows.flatMap((row): Finding[] => {
    if (row.verdict !== "unproven" && row.verdict !== "moved") return [];
    const obstacle = obstacles.find((entry) => entry.system === (row.verdict === "unproven" ? "base" : "old"));
    return [
      {
        severity: "failed",
        code: row.verdict === "unproven" ? "criterion-unproven" : "criterion-moved",
        file: row.feature,
        line: row.line,
        message: `Scenario "${row.name}" is ${row.verdict}: it ${row.reason}`,
        ...(obstacle?.fix === undefined ? {} : { fix: obstacle.fix }),
        do: ["nuka", "run", `${row.feature}:${row.line}`, ...(obstacle === undefined ? ["--base", base] : []), ...envFlags].map(shellWord).join(" "),
      },
    ];
  });
}

/** The condition tags and `@held` a criterion carries, as written. */
export function conditionTagsOf(tags: readonly string[]): string[] {
  const read = readCriterionTags(tags);
  return [...read.conditions.map(conditionTagText), ...(read.held ? [HELD_TAG] : [])];
}

/** A criterion the ref holds and head does not. */
export interface RemovedCriterion {
  readonly feature: string;
  readonly line: number;
  readonly name: string;
  /** Its condition tags and `@held`. */
  readonly tags: readonly string[];
  /** Its sentences at the ref. */
  readonly lines: readonly string[];
}

/** What `nuka run --base` compared, for the table. */
export interface TableBase {
  readonly ref: string;
  readonly commit: string;
  readonly mapping: RunMappingChanges;
  readonly mappingChanged: boolean;
  /** Each selected criterion's change, and where the ref holds it under
   * another name or file. */
  readonly changeOf: (
    feature: string,
    line: number,
  ) => { readonly change: "unchanged" | "changed" | "new"; readonly renamedFrom?: { readonly feature: string; readonly name: string }; readonly retagged?: true };
  readonly removed: readonly RemovedCriterion[];
  /** The old system's environments, with the conditions the ref's mapping
   * gives each (module header). */
  readonly oldEnvironments: readonly TableEnvironment[];
}

export interface TableInput {
  readonly criteria: readonly SelectedCriterion[];
  readonly environments: readonly TableEnvironment[];
  /** Every execution of a cell, in the order it ran. A base or an old
   * cell is keyed by its row's head feature and line. */
  readonly outcomes: (feature: string, line: number, environment: string, system?: RunSystemName) => readonly ExecutionOutcome[];
  /** Why a cell with no execution did not run, when the run knows: the
   * program did not start for its system, or a BeforeAll failed. */
  readonly notRunReason: (environment: string, system?: RunSystemName) => string | undefined;
  readonly proofRuns: number;
  /** How many selected criteria the run left out, having no required cell
   * in an environment `--env` named. */
  readonly leftOut: number;
  /** Why a proof round could not record a control's run, when one could
   * not (src/run/run-concurrent.ts): the cell reads `broke` at the
   * scenario's line with that reason, whatever its earlier runs came to,
   * since a proof that could not finish proves nothing. */
  readonly proofProblem?: (feature: string, line: number, environment: string) => string | undefined;
  /** `undefined` for a run without `--base`. */
  readonly base?: TableBase;
}

const SYSTEM_ORDER: readonly RunSystemName[] = ["head", "base", "old"];

function byPlace(a: { readonly feature: string; readonly line: number }, b: { readonly feature: string; readonly line: number }): number {
  return (a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0) || a.line - b.line;
}

/** The table: head's rows by feature path and line, then the removed
 * ones; columns head, base, old, each in the run's environment order, a
 * base or an old column only where some row has a cell. Pure. */
export function buildTable(input: TableInput): RunTable {
  // A base cell names the conditions of head's environment it stands
  // under, as its role does, and an old cell the ref's (module header).
  const cellOf = (criterion: SelectedCriterion, environment: TableEnvironment, role: CellRole, system: RunSystemName): RunTableCell => {
    const outcomes = input.outcomes(criterion.feature, criterion.line, environment.name, system);
    const folded =
      system === "head" ? foldHeadCell(outcomes, role, criterion.line, input.proofProblem?.(criterion.feature, criterion.line, environment.name)) : foldCell(outcomes);
    return {
      system,
      environment: environment.name,
      role,
      conditions: conditionsOfCell(criterion.tags, environment.conditions),
      ...folded,
      ...(folded.outcome === "not-run" ? { reason: input.notRunReason(environment.name, system) ?? "no execution of it was recorded" } : {}),
    };
  };
  const rows: RunTableRow[] = input.criteria.map((criterion) => {
    const roles = rolesOf(criterion.tags, input.environments);
    const headCells = input.environments.map((environment, index) => cellOf(criterion, environment, roles[index]!, "head"));
    const compared = input.base?.changeOf(criterion.feature, criterion.line);
    const thenJudgesNoClaim = input.environments
      .flatMap((environment, index) => (roles[index] === "required" ? input.outcomes(criterion.feature, criterion.line, environment.name, "head") : []))
      .map((outcome) => (outcome.kind === "pass" ? outcome.judgedBy : undefined))
      .find((judgedBy) => judgedBy !== undefined);
    const context: RowContext | undefined =
      input.base === undefined || compared === undefined
        ? undefined
        : {
            change: compared.change,
            held: readCriterionTags(criterion.tags).held,
            mappingChanged: input.base.mappingChanged,
            ...(input.base.mapping.unseen.length === 0 ? {} : { mappingUnseen: true }),
            retagged: compared.retagged === true,
            renamed: compared.renamedFrom !== undefined,
            ...(thenJudgesNoClaim === undefined ? {} : { thenJudgesNoClaim }),
          };
    const oldEnvironments = input.base?.oldEnvironments ?? [];
    const oldRoles = rolesOf(criterion.tags, oldEnvironments).map((role, index) => ({ environment: oldEnvironments[index]!.name, role }));
    const planned = plannedSystemCells(headCells, input.proofRuns, context, oldRoles);
    const roleIn = (environment: string): CellRole => headCells.find((cell) => cell.environment === environment)?.role ?? "required";
    const cells = [
      ...headCells,
      ...input.environments.filter((environment) => planned.base.includes(environment.name)).map((environment) => cellOf(criterion, environment, roleIn(environment.name), "base")),
      ...oldEnvironments.filter((environment) => planned.old.includes(environment.name)).map((environment) => cellOf(criterion, environment, "required", "old")),
    ];
    const change: RunRowChange | null = compared?.change ?? null;
    const expects = expectsTagsOf(criterion.tags);
    return {
      feature: criterion.feature,
      line: criterion.line,
      name: criterion.name,
      change,
      ...(compared?.renamedFrom === undefined ? {} : { renamed_from: compared.renamedFrom }),
      ...(compared?.retagged === true ? { retagged: true as const } : {}),
      conditions: conditionTagsOf(criterion.tags),
      ...(expects.length === 0 ? {} : { expects }),
      cells,
      ...judgeRow(cells, input.proofRuns, context),
    };
  });
  rows.sort(byPlace);
  const removed: RunTableRow[] = [...(input.base?.removed ?? [])].sort(byPlace).map((criterion) => ({
    feature: criterion.feature,
    line: criterion.line,
    name: criterion.name,
    change: "removed",
    conditions: conditionTagsOf(criterion.tags),
    cells: [],
    verdict: "removed",
    reason: "the base holds this criterion, and head no longer does",
    lines: criterion.lines,
  }));
  const systems = SYSTEM_ORDER.flatMap((system) =>
    (system === "old" ? (input.base?.oldEnvironments ?? []) : input.environments)
      .filter((environment) => system === "head" || rows.some((row) => row.cells.some((cell) => cell.system === system && cell.environment === environment.name)))
      .map((environment) => ({ system, environment: environment.name })),
  );
  return {
    base: input.base === undefined ? null : { ref: input.base.ref, commit: input.base.commit },
    mapping_changed: input.base === undefined ? null : input.base.mappingChanged,
    mapping_changes: input.base === undefined ? null : input.base.mapping,
    systems,
    rows: [...rows, ...removed],
    left_out: input.leftOut,
    proof_runs: input.proofRuns,
  };
}
