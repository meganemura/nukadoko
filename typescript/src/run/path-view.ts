import type { CountRange } from "../execution-events/count.js";
import { boundingGaps, holdsOn, keysOf, kindRule, rangeOn, type StepPath } from "../execution-events/path.js";
import type { TraceGap } from "../execution-events/tally.js";
import type {
  RunDocument,
  RunPathComparison,
  RunPathCriterion,
  RunPathDifference,
  RunPathExecution,
  RunPathSide,
  RunPathStep,
  RunScenario,
  RunTableRow,
} from "../record/run-result.js";

// Responsibility: run.json's `paths` (docs/spec.md "Execution events"):
// for each pair of sides the run can compare, what each criterion's
// steps did differently on one side than on the other, as their paths
// say (src/execution-events/path.ts), so a person about to turn a change
// on for everyone reads what changed in what the program did. Pure: it
// reads run.json's own fields and nothing else, so a later reader can
// compare two documents without reading a line of events again.
// Boundary: a path, and the range a count on it lies in, are
// path.ts's; the cells and their outcomes are the table's; this module
// adds no verdict.
//
// A pair is two sides of one criterion. Under `nuka run --base`, each
// environment's base system is paired with its head system, for the rows
// whose head cell there is required and ran: the base system runs each of
// them, as a cell or, when it is no cell, for paths alone. Otherwise it is two head
// environments whose declared `conditions` differ in exactly one
// condition: the fixture's `reorder-off` and `reorder-on` make one. The
// base system runs head's pickle too, since its tree holds head's features
// directory, so on either kind of pair steps align by their line in head's
// feature file, and a criterion whose two step lists differ is not
// compared. The old system runs the ref's feature file, so it is never a
// side. A side is read from its cell's first execution, since repeats and
// proof runs add more.
//
// Two counts are the same when both are exact and equal, changed when
// their ranges cannot meet, and open otherwise: a count a side's missing
// lines could still reach never reads as a change. A criterion whose
// every open count reads the same on both sides, under the same gap
// words, is `same_so_far`: correct as `open` is, but nothing the run
// saw differs, so a reader is not sent to it first. In a pair of
// environments, a flag's side differing is the switch the pair was made
// to compare, so a kind PATH_KINDS marks as the premise is named in the
// pair's heading and never among what changed. Against the base, a
// flag's side is what the program did, so it is compared as any kind is.
//
// A write to a table the program's tables list marks as bookkeeping or
// infrastructure is compared too, and its difference carries what the
// table holds: no sentence is about it, but another reader of that table
// may be, such as a guard that turns a flag off on what a telemetry table
// counts. A criterion's `result` reads the other differences alone, so a
// reader is sent to what the criteria are about first, and a criterion
// whose only differences are on marked tables is `marked_only`, never
// `same`: something did differ.
//
// Against the base, a criterion that changed says what accounts for its
// difference. On a new or changed criterion, a person approves new
// sentences with the change, and those are the account. On an unchanged
// one, nothing in the feature files asked for it: it is either a change
// the author meant without saying so in a sentence, or the regression a
// refactor must not have, and either way the one a reader is sent to
// first. Only a `changed` criterion needs an account: an open one could
// still read the same, and one whose differences are all on marked tables
// is bookkeeping no sentence is about.

type ComparedDocument = Pick<RunDocument, "scenarios" | "table" | "environments" | "systems">;

interface Pair {
  readonly between: RunPathComparison["between"];
  readonly a: RunPathSide;
  readonly b: RunPathSide;
}

/** Under `--base`, each environment's base system against its head
 * system, in the run's order of environments. */
function basePairs(document: ComparedDocument): Pair[] {
  if (document.table.base === null) return [];
  return document.environments.map(({ name }) => ({ between: { kind: "base" }, a: { system: "base", environment: name }, b: { system: "head", environment: name } }));
}

/** Every two environments whose declared conditions differ in exactly
 * one, in the run's order: side `a` holds `false` or no value where `b`
 * holds `true`, and otherwise the earlier environment. */
function conditionPairs(environments: ComparedDocument["environments"]): Pair[] {
  const pairs: Pair[] = [];
  environments.forEach((first, index) => {
    for (const second of environments.slice(index + 1)) {
      const one = first.conditions ?? {};
      const other = second.conditions ?? {};
      const differ = [...new Set([...Object.keys(one), ...Object.keys(other)])].filter((name) => one[name] !== other[name]);
      if (differ.length !== 1) continue;
      const name = differ[0]!;
      const flipped = one[name] === true && (other[name] === false || other[name] === undefined);
      const [a, b] = flipped ? [second, first] : [first, second];
      pairs.push({
        between: { kind: "condition", name, a: a.conditions?.[name] ?? null, b: b.conditions?.[name] ?? null },
        a: { system: "head", environment: a.name },
        b: { system: "head", environment: b.name },
      });
    }
  });
  return pairs;
}

/** Whether a side's system read its events, or why it gave no paths.
 * `none`: no base system started in the environment, since no row ran
 * there, which each criterion's `not_compared` says. A base side's
 * reason names no environment, so the summary says it once for all. */
function readingOf(document: ComparedDocument, side: RunPathSide): "read" | "none" | { readonly unread: string } {
  const system = (document.systems ?? []).find((entry) => (entry.tree ?? "head") === side.system && entry.name === side.environment);
  const base = side.system === "base";
  if (system === undefined && base) return "none";
  const named = base ? "the base system" : `system ${side.environment}`;
  if (system === undefined || system.error !== null) return { unread: `the program did not start for ${named}` };
  // A step's path holds the lines of every service whose events are
  // read, so one service that names {events} is enough to compare.
  const namedEvents = system.services.filter((service) => service.events !== undefined);
  if (namedEvents.length === 0) {
    return { unread: base ? "the base's program names no {events}, so the base system wrote no execution events" : `the program of ${named} names no {events}, so it wrote no execution events` };
  }
  if (namedEvents.every((service) => service.events === null)) {
    return { unread: `${named} runs at ${system.url ?? "a url"}, which nukadoko did not start, so it read no execution events there` };
  }
  return "read";
}

/** Where a side ran, as a reason names it: `at the base`, `at head`, or
 * in its environment. */
function sideWhere(pair: Pair, side: RunPathSide): string {
  if (pair.between.kind === "base") return side.system === "base" ? "at the base" : "at head";
  return `in ${side.environment}`;
}

function sameRow(scenario: RunScenario, row: RunTableRow, side: RunPathSide): boolean {
  const at = scenario.row ?? scenario;
  return (scenario.system ?? "head") === side.system && scenario.environment === side.environment && at.feature === row.feature && at.line === row.line;
}

/** A side's first execution of a row, with what its cell came to, or
 * what it came to itself when the base ran it for paths alone and no cell
 * holds it; `undefined` when the side did not run the row. */
function sideOf(document: ComparedDocument, row: RunTableRow, side: RunPathSide): { readonly scenario: RunScenario; readonly execution: RunPathExecution } | undefined {
  const scenario = document.scenarios.find((entry) => sameRow(entry, row, side));
  const came = row.cells.find((entry) => entry.system === side.system && entry.environment === side.environment) ?? scenario?.for_paths;
  if (scenario === undefined || came === undefined) return undefined;
  return { scenario, execution: { scenario_record_id: scenario.scenario_record_id, outcome: came.outcome, ...(came.line === undefined ? {} : { line: came.line }) } };
}

/** Whether a pair compares a row: against the base, where the row's head
 * cell is required and ran, which is where the base runs it; between two
 * environments, every row. */
function pairCompares(pair: Pair, row: RunTableRow): boolean {
  if (pair.between.kind === "condition") return true;
  const head = row.cells.find((cell) => cell.system === "head" && cell.environment === pair.b.environment);
  return head !== undefined && head.role === "required" && head.outcome !== "not-run";
}

function exact(range: CountRange): boolean {
  return range.at_most === range.at_least;
}

function apart(a: CountRange, b: CountRange): boolean {
  return (a.at_most !== null && a.at_most < b.at_least) || (b.at_most !== null && b.at_most < a.at_least);
}

function gapWords(gaps: readonly TraceGap[]): string {
  return JSON.stringify([...new Set(gaps.map((gap) => gap.gap))].sort());
}

/** The differences on a table that holds state, or of another kind: what
 * a criterion's result reads. */
function unmarked(differences: readonly RunPathDifference[]): RunPathDifference[] {
  return differences.filter((difference) => difference.holds === undefined);
}

/** Whether an open step reads the same on both sides so far: every open
 * count `result` reads has one range on both, under the same gap words. */
function sameSoFar(step: Extract<RunPathStep, { ran: "both" }>): boolean {
  return unmarked(step.open).every(({ a, b }) => a.at_least === b.at_least && a.at_most === b.at_most) && gapWords(step.gaps.a) === gapWords(step.gaps.b);
}

/** What changed between two paths of one step, over the kinds `compared`
 * keeps. */
function stepDifference(a: StepPath, b: StepPath, compared: (kind: string) => boolean): Pick<Extract<RunPathStep, { ran: "both" }>, "changed" | "open"> {
  const keys = keysOf(a, b).filter((key) => compared(key.kind));
  const changed: RunPathDifference[] = [];
  const open: RunPathDifference[] = [];
  for (const key of keys) {
    const ranges = { a: rangeOn(a, key), b: rangeOn(b, key) };
    if (exact(ranges.a) && exact(ranges.b) && ranges.a.at_least === ranges.b.at_least) continue;
    const holds = holdsOn(b, key) ?? holdsOn(a, key);
    (apart(ranges.a, ranges.b) ? changed : open).push({ ...key, ...(holds === undefined ? {} : { holds }), ...ranges });
  }
  return { changed, open };
}

type Compared = { readonly criterion: RunPathCriterion } | { readonly reason: string };

/** What accounts for a changed criterion's difference against the base,
 * by how its row compares with the base (module header). */
function explanationOf(change: RunTableRow["change"]): NonNullable<RunPathCriterion["explained_by"]> | null {
  return change === "new" || change === "changed" ? "criterion_change" : null;
}

type Side = NonNullable<ReturnType<typeof sideOf>>;

function compareCriterion(pair: Pair, row: RunTableRow, sides: readonly [Side, Side], compared: (kind: string) => boolean): Compared {
  const [stepsA, stepsB] = [sides[0].scenario.steps, sides[1].scenario.steps];
  if (stepsA.length !== stepsB.length || stepsA.some((step, index) => step.line !== stepsB[index]!.line)) {
    return { reason: "ran steps that differ between the two sides, which run one pickle, a bug in nukadoko" };
  }
  const steps: RunPathStep[] = [];
  for (const [index, stepA] of stepsA.entries()) {
    const stepB = stepsB[index]!;
    const ranA = stepA.record !== null;
    const ranB = stepB.record !== null;
    if (ranA !== ranB) {
      steps.push({ line: stepA.line, text: stepA.text, ran: ranA ? "a" : "b" });
      continue;
    }
    if (!ranA) continue;
    if (stepA.path === undefined || stepB.path === undefined) {
      return { reason: `kept no path of its step at line ${stepA.line ?? "unknown"} ${sideWhere(pair, stepA.path === undefined ? pair.a : pair.b)}` };
    }
    const { changed, open } = stepDifference(stepA.path, stepB.path, compared);
    if (changed.length > 0 || open.length > 0) steps.push({ line: stepA.line, text: stepA.text, ran: "both", changed, open, gaps: { a: boundingGaps(stepA.path), b: boundingGaps(stepB.path) } });
  }
  const isChanged = steps.some((step) => step.ran !== "both" || unmarked(step.changed).length > 0);
  const read = steps.filter((step) => step.ran !== "both" || unmarked(step.changed).length + unmarked(step.open).length > 0);
  const result = isChanged
    ? "changed"
    : read.length > 0
      ? read.every((step) => step.ran === "both" && sameSoFar(step))
        ? "same_so_far"
        : "open"
      : steps.length > 0
        ? "marked_only"
        : "same";
  return {
    criterion: {
      feature: row.feature,
      line: row.line,
      name: row.name,
      result,
      ...(pair.between.kind === "base" && result === "changed" ? { explained_by: explanationOf(row.change) } : {}),
      a: sides[0].execution,
      b: sides[1].execution,
      ...(result === "same" ? {} : { steps }),
    },
  };
}

function comparePair(document: ComparedDocument, pair: Pair): RunPathComparison | undefined {
  const readings = [readingOf(document, pair.a), readingOf(document, pair.b)];
  // Neither side read events: a run of a program that reports none says
  // nothing about paths.
  if (!readings.includes("read")) return undefined;
  const empty = { changed: 0, open: 0, same_so_far: 0, marked_only: 0, same: 0, not_compared: 0 };
  const base = { between: pair.between, a: pair.a, b: pair.b };
  const why = readings.flatMap((reading) => (typeof reading === "object" ? [reading.unread] : []))[0];
  if (why !== undefined) return { ...base, unread: why, counts: empty, criteria: [], not_compared: [] };
  const compared = (kind: string): boolean => !(pair.between.kind === "condition" && kindRule(kind).conditionPremise === true);
  const criteria: RunPathCriterion[] = [];
  const notCompared: RunPathComparison["not_compared"][number][] = [];
  for (const row of document.table.rows) {
    if (row.verdict === "removed" || !pairCompares(pair, row)) continue;
    const sides = [sideOf(document, row, pair.a), sideOf(document, row, pair.b)] as const;
    const missing = [pair.a, pair.b].find((_, index) => sides[index] === undefined);
    if (missing !== undefined) {
      notCompared.push({ feature: row.feature, line: row.line, reason: `did not run ${sideWhere(pair, missing)}` });
      continue;
    }
    const found = compareCriterion(pair, row, [sides[0]!, sides[1]!], compared);
    if ("reason" in found) notCompared.push({ feature: row.feature, line: row.line, reason: found.reason });
    else criteria.push(found.criterion);
  }
  const count = (result: RunPathCriterion["result"]): number => criteria.filter((criterion) => criterion.result === result).length;
  return {
    ...base,
    unread: null,
    counts: { changed: count("changed"), open: count("open"), same_so_far: count("same_so_far"), marked_only: count("marked_only"), same: count("same"), not_compared: notCompared.length },
    criteria,
    not_compared: notCompared,
  };
}

/** One comparison per pair of sides the run can compare: each base pair,
 * then each pair of environments, in the run's order of environments;
 * `[]` when there is none. Pure. */
export function comparePaths(document: ComparedDocument): RunPathComparison[] {
  return [...basePairs(document), ...conditionPairs(document.environments)].flatMap((pair) => comparePair(document, pair) ?? []);
}
