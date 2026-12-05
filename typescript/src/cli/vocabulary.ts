import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { loadConfig } from "../config/load-config.js";
import { cjsTsMismatchExplanation, refusesEsmTs } from "../config/module-kind.js";
import type { NukadokoConfig } from "../config/schema.js";
import { BUILTIN_FIXTURE_NAMES } from "../step/context.js";
import {
  discoverSteps,
  type CompatParameterTypeEntry,
  type Vocabulary,
  type VocabularyEntry,
} from "../discover/discover-steps.js";
import { formatVocabularyError } from "../discover/format-vocabulary-error.js";
import { rootRelativeStepFile } from "../check/unbound-patterned.js";
import { checkCodeFix } from "../check/codes.js";
import { playwrightImportMissing } from "../check/playwright-check.js";
import type { Finding } from "../finding/finding.js";
import { buildFixtureGraph, type FixtureGraph } from "../fixture/graph.js";
import { describeSelection, type DeclaredEventSelection } from "../execution-events/selection.js";
import { describeClaim, describeSettled, settledConditions, type Claim, type ClaimPoll } from "../step/claims.js";
import { describeChangedFiles, producersOf, fixtureSourceOf, isClaimStep, malformedFromEntryMessage, tryFromCandidates, type ChangedFiles, type Step, type StepFromMap } from "../step/define-step.js";
import { FixtureNotDestructuredError } from "../step/fixture-names.js";
import { inferNeeds } from "../step/infer-needs.js";
import { describeStateUse, type StateUse } from "../step/states.js";
import { strictArgsSchema } from "../step/strict-args.js";
import { stepNeeds } from "../fixture/step-needs.js";

export { formatVocabularyError };

// Responsibility: the one path both `nuka steps` and `nuka describe` share —
// load the project's config, then discover its vocabulary. Kept out of
// run-cli.ts so that path is unit-testable without going through yargs.
// It also passes on the compat-origin parameter type registrations
// `discoverSteps` returns: `nuka steps <target>` matches feature lines, and a
// compat pattern can name one of those types.
// `formatVocabulary` below is `nuka steps`' non-JSON rendering, also kept
// here as a pure function. Its caller passes a fixed width rather than the
// terminal's, so a pipe and a terminal print the same text.
//
/** One `discoverSteps`-style import failure, before this module renames its
 * `filePath` field to `file` for `--json` (`toImportFailureSummaries`
 * below) — kept structural rather than importing `DiscoveryResult`'s own
 * field type, since the only thing this module needs from it is the shape. */
export interface RawImportFailure {
  readonly filePath: string;
  readonly message: string;
  readonly missingPackage?: { readonly name: string; readonly importedBy?: string };
  readonly fix?: string;
}

/** Default `false`, same convention as `discoverSteps`' own
 * `tolerateImportFailures` (src/discover/discover-steps.ts) — `run`/`do`/
 * `init` build their own vocabulary without ever passing this at all
 * (those stay fail-fast, only `steps`/`describe` opt in here), so an
 * unspecified option here still means exactly the pre-existing behavior. */
export interface LoadVocabularyOptions {
  readonly tolerateImportFailures?: boolean;
}

/** Also returns `config` — `nuka steps --json`'s own `needs_browser` now
 * needs the fixture dependency graph (`buildFixtureGraph(config)`) to
 * compute its transitive closure through `config.fixtures`, and building
 * that graph needs `config` itself. `describe`'s own handler simply
 * ignores this second field, unchanged.
 *
 * Also returns `importFailures` — always `[]` unless the caller passes
 * `{ tolerateImportFailures: true }`, in which case a broken step file is
 * collected here instead of rejecting this whole call, the same tolerant
 * mode `nuka check` already uses (src/check/analyze.ts). */
export async function loadVocabulary(
  rootDir: string,
  options: LoadVocabularyOptions = {},
): Promise<{
  readonly vocabulary: Vocabulary;
  readonly config: NukadokoConfig;
  readonly importFailures: readonly RawImportFailure[];
  readonly compatParameterTypes: readonly CompatParameterTypeEntry[];
}> {
  const config = await loadConfig(rootDir);
  const { vocabulary, importFailures, compatParameterTypes } = await discoverSteps(rootDir, config.featuresDir, options);
  return { vocabulary, config, importFailures, compatParameterTypes };
}

/** Thrown by {@link assertFeaturesDirExists}. `discoverSteps` itself
 * treats a missing `featuresDir` as "nothing found here"
 * (src/discover/discover-steps.ts's own `walkStepFiles`) rather than an
 * error, on purpose: an empty vocabulary is a valid answer for a project
 * that does have a `featuresDir`, just no steps in it yet. But `nuka
 * steps` was reusing that same leniency for a project that has no
 * `featuresDir` at all, which is a different fact — indistinguishable
 * from the empty-vocabulary case in `--json`'s own `{"steps": [], ...}`
 * output, `nuka check`'s `features-dir-missing` already tells the two
 * apart (src/check/config-check.ts), and this error, and the message it
 * carries, matches that check's own wording so the same mistake reads
 * the same way from either command. */
class FeaturesDirMissingError extends Error {
  readonly code = "features-dir-missing";
  readonly featuresDir: string;
  readonly resolvedPath: string;

  constructor(featuresDir: string, resolvedPath: string) {
    super(`featuresDir "${featuresDir}" does not exist`);
    this.name = "FeaturesDirMissingError";
    this.featuresDir = featuresDir;
    this.resolvedPath = resolvedPath;
  }
}

/** Throws {@link FeaturesDirMissingError} when `config.featuresDir` does not
 * exist on disk, the same condition `nuka check`'s `features-dir-missing`
 * checks (src/check/config-check.ts). Called by the commands that must
 * tell a missing directory apart from an empty one (`nuka steps`,
 * `nuka describe`, `nuka do`), not from `loadVocabulary`: discovery
 * itself treats a missing directory as an empty vocabulary, which is the
 * right result only when the directory exists and has no steps, and
 * `nuka do` never calls `loadVocabulary`. */
export function assertFeaturesDirExists(rootDir: string, config: NukadokoConfig): void {
  const featuresRoot = path.join(rootDir, config.featuresDir);
  if (!existsSync(featuresRoot)) {
    throw new FeaturesDirMissingError(config.featuresDir, featuresRoot);
  }
}

/** `{ file, message }` per import failure — `file`, not `discoverSteps`'
 * own `filePath`, to match every other `--json` field this CLI already
 * uses for a location (`CheckIssue.file`), rather than this one command
 * inventing a second name for the same thing. */
export interface ImportFailureSummary {
  readonly file: string;
  readonly message: string;
  readonly missingPackage?: { readonly name: string; readonly importedBy?: string };
  readonly fix?: string;
}

export function toImportFailureSummaries(
  failures: readonly RawImportFailure[],
): ImportFailureSummary[] {
  return failures.map((failure) => ({
    file: failure.filePath,
    message: failure.message,
    ...(failure.missingPackage !== undefined ? { missingPackage: failure.missingPackage } : {}),
    ...(failure.fix !== undefined ? { fix: failure.fix } : {}),
  }));
}

/** One `contract-unreadable` finding per part of a step's contract this
 * command printed without: its `needs`, each `from` entry, its args or
 * returns schema. Exit 1 alone, with no finding, left a `--json` reader
 * nothing to switch on. */
export function contractFindings(entries: ReadonlyArray<{
  readonly name: string;
  readonly file: string;
  readonly needs_error?: string;
  readonly from_errors?: readonly FromKeyError[];
  readonly args_error?: string;
  readonly returns_error?: string;
}>): Finding[] {
  const findings: Finding[] = [];
  for (const entry of entries) {
    const at = { severity: "failed" as const, code: "contract-unreadable", file: entry.file, step: entry.name };
    if (entry.needs_error !== undefined) findings.push({ ...at, message: `${entry.name}: needs could not be read: ${entry.needs_error}` });
    for (const fromError of entry.from_errors ?? []) findings.push({ ...at, message: `${entry.name}: ${fromError.message}` });
    if (entry.args_error !== undefined) findings.push({ ...at, message: entry.args_error });
    if (entry.returns_error !== undefined) findings.push({ ...at, message: entry.returns_error });
  }
  return findings;
}

/** Each step file that did not import, as a `step-file-import-failed`
 * finding: `steps` and `describe` print what they could read and say which
 * files they could not, in the same grammar `nuka check` uses. Takes
 * `rootDir` so it can append the same CJS/.ts mismatch sentence `nuka
 * check` does (`cjsTsMismatchExplanation`, src/config/module-kind.ts): a
 * project's first command is not always `check`, and Node's own "Cannot
 * find module" is the same misleading message here as it is there. */
export function importFailureFindings(rootDir: string, failures: readonly ImportFailureSummary[]): Finding[] {
  if (failures.length === 0) return [];
  const cjsProject = refusesEsmTs(rootDir);
  return failures.map((failure): Finding => {
    // A file that imports an uninstalled Playwright package gets the same
    // finding and install command `nuka check` gives it.
    const playwright = playwrightImportMissing({ filePath: failure.file, missingPackage: failure.missingPackage });
    if (playwright !== undefined) return { ...playwright, severity: "error" };
    return {
      severity: "error",
      code: "step-file-import-failed",
      file: failure.file,
      message: `${failure.message}${cjsTsMismatchExplanation(cjsProject, failure.file)}`,
      fix: failure.fix ?? checkCodeFix("step-file-import-failed"),
    };
  });
}

// `StepNames`: a step's own `from` field (src/step/define-step.ts's
// `StepFromMap`) names its upstream by the `Step` object itself, never by
// name — the same identity-over-name choice `ctx.resultOf` makes, and for
// the same reason (docs/spec.md "Chaining steps"). Rendering `from` for
// `nuka steps --json`/`nuka describe` still has to show a *name*
// ("projectId" ← "create-project.id"), which only exists at discovery
// time. `summarize`/`describeContract` below take one `VocabularyEntry` at
// a time, never the whole `Vocabulary`, so neither can resolve an upstream
// Step's name from its own argument alone — hence this second, required
// parameter, built once per command by `buildStepNames` below and
// threaded through. A previous version of this module kept that lookup in
// a module-level `WeakMap`, populated as a `loadVocabulary` side effect:
// that made a caller's *order* (load, then summarize) load-bearing in a
// way neither type signature said, and left "(unregistered step)"
// ambiguous between "really never discovered" and "just called before
// that side effect ran". Passing the lookup as an argument makes
// forgetting it a compile error instead.
export type StepNames = ReadonlyMap<Step, string>;

/** Builds the {@link StepNames} lookup `summarize`/`describeContract` need,
 * from the same `Vocabulary` `loadVocabulary` already returned — one entry
 * per typed step (a compat entry has no `Step` object to key by). */
export function buildStepNames(vocabulary: Vocabulary): StepNames {
  const names = new Map<Step, string>();
  for (const entry of vocabulary.values()) {
    if (entry.kind === "typed") {
      names.set(entry.step, entry.name);
    }
  }
  return names;
}

/** `"(unregistered step)"` when `stepNames` has no name for `step` — with
 * `stepNames` passed in by the caller (rather than populated as a side
 * effect this function reads later), this can now only mean one thing:
 * `from` names a Step the `Vocabulary` `stepNames` was built from never
 * discovered (docs/spec.md "Chaining steps"' own unregistered-Step
 * mistake). */
function upstreamStepName(step: Step, stepNames: StepNames): string {
  return stepNames.get(step) ?? "(unregistered step)";
}

/** One candidate producer, rendered for `nuka steps --json` — `fromSummary`
 * below emits one of these directly for a single-candidate key (unchanged
 * shape) or an array of them for a multi-candidate key: the
 * array-vs-object distinction itself is how a reader tells a key with one
 * candidate from a key with several, without a separate count field. */
interface FromCandidateSummary {
  readonly step: string;
  readonly key: string;
}

/** One `from` key this file's own rendering could not read at all — an
 * `as`-cast declaration whose runtime value is neither a `[Step, string]`
 * tuple nor a list of them (`tryFromCandidates` returning `null`). Carries
 * the key by itself, alongside the step's own `name` a reader already has
 * from the enclosing `StepSummary`/`TypedStepContract` (a typed step's own
 * `name` *is* its file's basename, discovery's own naming rule — so "which
 * file" and "which step" are already the same one field, not two this
 * needs to repeat). */
export interface FromKeyError {
  readonly key: string;
  readonly message: string;
}

/** `fromSummary` returns this shape: the entries it
 * could render, and, separately, the keys it could not — so one step
 * with one broken `from` key still shows every other key it declares
 * (and every other step in the vocabulary), rather than the whole call
 * throwing and taking the rest of `nuka steps`/`nuka describe`'s output
 * down with it. */
interface FromRendering<TRendered> {
  readonly rendered: TRendered | undefined;
  readonly errors: readonly FromKeyError[] | undefined;
}

/** `nuka steps --json`'s and `nuka describe`'s rendering of a step's `from` — one entry per
 * key, `undefined` (hence omitted, `timeout`'s own convention) when the
 * step declares no `from` at all, or when every key it declares turned out
 * to be unreadable (`errors` on the same `FromRendering` is where that
 * shows instead). A key with exactly one candidate keeps the original
 * `{ step, key }` object shape untouched (existing output for existing
 * steps does not change); a key with more than one is an array of that
 * same shape, `[{ step, key }, ...]` — deliberately not always-an-array,
 * so a consumer written against the single-candidate shape keeps working,
 * and a reader can tell "one candidate" from "several" by checking
 * `Array.isArray` (or simply `.length`) without a separate field either
 * way. A key whose own entry is unreadable is left out of `rendered`
 * entirely (nothing to show) and named in `errors` instead — not
 * `{ step, key }` with placeholder values, which a reader could mistake
 * for real data. */
function fromSummary(
  from: StepFromMap,
  stepNames: StepNames,
): FromRendering<Record<string, FromCandidateSummary | readonly FromCandidateSummary[]>> {
  const entries = Object.entries(from);
  if (entries.length === 0) {
    return { rendered: undefined, errors: undefined };
  }
  const result: Record<string, FromCandidateSummary | readonly FromCandidateSummary[]> = {};
  const errors: FromKeyError[] = [];
  for (const [key, entry] of entries) {
    const candidates = tryFromCandidates(entry);
    if (candidates === null) {
      errors.push({ key, message: malformedFromEntryMessage(key, entry) });
      continue;
    }
    const rendered = candidates.map(
      ([upstream, upstreamKey]): FromCandidateSummary => ({
        step: upstreamStepName(upstream, stepNames),
        key: upstreamKey,
      }),
    );
    result[key] = rendered.length === 1 ? rendered[0]! : rendered;
  }
  return {
    rendered: Object.keys(result).length > 0 ? result : undefined,
    errors: errors.length > 0 ? errors : undefined,
  };
}

/** `nuka steps --json`'s own rendering of a step's `parts` — the
 * declaring step's own vocabulary name for each part, resolved through
 * `stepNames` the same way `fromSummary` resolves a `from` upstream.
 * `undefined` (hence omitted) when the step declares no `parts` at all —
 * `fromSummary`'s own "absent when empty" convention, reused rather than
 * reinvented. */
function partsSummary(step: Step, stepNames: StepNames): readonly string[] | undefined {
  if (step.parts.length === 0) {
    return undefined;
  }
  return step.parts.map((part) => upstreamStepName(part, stepNames));
}

/** `nuka describe`'s own rendering of a step's `parts` — one
 * `{ name, description }` pair per part (a part is named and described,
 * not tied to one args key), so this stays a plain list. Deliberately no reverse
 * index (which steps call this one as a part): that answer needs the
 * whole vocabulary scanned, and `nuka describe` looks at one step's own
 * contract only (docs/spec.md "Parts": "An unused part is not decidable
 * at all" — the reverse listing has the same shape of problem, scoped to
 * a single `nuka describe` call rather than a whole-project `nuka check`). `undefined`
 * (hence omitted) under the same condition as `partsSummary` above. */
function partsHumanReadable(
  step: Step,
  stepNames: StepNames,
): ReadonlyArray<{ readonly name: string; readonly description: string }> | undefined {
  if (step.parts.length === 0) {
    return undefined;
  }
  return step.parts.map((part) => ({ name: upstreamStepName(part, stepNames), description: part.description }));
}

/**
 * `nuka steps`' one row per vocabulary entry. `kind` is always present:
 * it is the field that tells a typed entry from a compat one, so it can't
 * be conditional the way `description`/`mutates` are — those are
 * present only for a typed entry — a compat entry has neither (no
 * declaration exists to show), and are omitted entirely from `--json`
 * output rather than serialized as `null` (optional fields simply aren't
 * there when `undefined`).
 */
export interface StepSummary {
  readonly name: string;
  readonly kind: "typed" | "compat";
  /** The step file that defines the step, root-relative. */
  readonly file: string;
  readonly patterns: readonly string[];
  readonly description?: string;
  readonly mutates?: boolean;
  /** `defineStep({ timeout })` in ms, present only when the step declares
   * one; without it `stepTimeout` applies. */
  readonly timeout?: number;
  /** The fixture names this step's own `run()` destructures, alphabetized
   * (`src/fixture/step-needs.ts`'s `stepNeeds`) — present and possibly `[]`
   * for a typed entry (a step that needs no fixtures still gets the key, so
   * "no needs" reads differently from "not a typed entry", which omits it,
   * the same convention `mutates` already follows), absent entirely for a
   * compat entry (no `run()` exists to read). Not repeated in
   * `formatVocabulary`'s text rendering below: the full list is a
   * `--json` concern, the text output only marks `needsBrowser`.
   *
   * `null`, never `undefined`, when `stepNeeds` itself throws (a `run()`
   * whose first argument can't be read as fixture names at all) — that
   * step's name/pattern/description still came through cleanly, so it
   * stays in the output instead of taking the whole `nuka steps` call
   * down with it (this same throw used to propagate straight out of
   * `summarize` and kill every other step's own entry too); `needs_error`
   * on the same entry carries why. `null` reads as "couldn't tell",
   * distinct from `[]`'s "asked, and there is nothing" the same way
   * `needs`'s own presence already distinguishes typed from compat. */
  readonly needs?: readonly string[] | null;
  /** Whether this step's own fixture needs open a browser (`page` or
   * `context` among `needs`, `stepNeeds`'s own doc comment explains why
   * that check will need to widen once a user-defined fixture exists) —
   * lets an agent see, before running anything, which scenarios never open
   * one at all. Same presence rule as `needs`: present for every typed
   * entry, absent for a compat one. JSON key is `needs_browser`, not
   * `needsBrowser` (this project's own snake_case convention for a
   * `--json` field, matching `record.json`'s `waited_ms`/`exit_code`).
   * Also omitted, alongside `needs: null`, when `stepNeeds` throws — a
   * browser-need verdict this file can't derive is not one it states. */
  readonly needs_browser?: boolean;
  /** `stepNeeds`'s own thrown error message, present only alongside
   * `needs: null` — see that field's own doc comment. */
  readonly needs_error?: string;
  /** A best-effort guess at this step's fixture needs, read by scanning
   * `run()`'s own source text for its first argument's member accesses —
   * present only alongside `needs: null` and only when that guess could be
   * attempted at all (`src/step/infer-needs.ts`'s own `inferNeeds`, called
   * only for the one throw shape it can key a scan on: `run(ctx, args)`'s
   * own un-destructured first argument). Deliberately a field of its own,
   * never merged into `needs`: `needs` is read from a destructuring
   * pattern and used to decide what to build before a step runs; this is
   * a lexical guess about a step that cannot run yet, kept for the sake of
   * an agent tallying what a migration still owes, not for anything that
   * decides what nukadoko does. `needs_browser` is never inferred
   * alongside this for the same reason — see that field's own doc
   * comment. Possibly `[]` (attempted, and nothing recognizable was
   * touched), same "asked, and there is nothing" reading `needs: []`
   * already carries for a typed entry. */
  readonly needs_inferred?: readonly string[];
  /** Where each declared args key not left to a pattern capture comes
   * from — key → `{ step, key }`, the upstream step's own name and the
   * `returns` key read from it, or an array of that same shape when the
   * key lists more than one mutually exclusive candidate producer. Absent
   * for a compat entry (no declaration exists) and omitted entirely, like
   * `mutates`, rather than serialized as `{}`, when a typed step declares
   * no `from` at all. Deliberately absent from `formatVocabulary`'s text
   * rendering below — `nuka steps` (non-JSON) stays one line per step. */
  readonly from?: Record<string, { step: string; key: string } | ReadonlyArray<{ step: string; key: string }>>;
  /** Every `from` key this step declares whose own entry could not be read
   * at all (docs/spec.md "Chaining steps" never sanctions the `as`-cast
   * escape hatch that produces one, but nothing stops a step author from
   * writing it anyway) — a bare string or a `Step` passed directly instead
   * of wrapped in a `[step, "key"]` tuple, most often. Present only when at
   * least one such key exists; that key is simply missing from `from`
   * above rather than appearing there with placeholder values. A step with
   * `from_errors` is otherwise still fully listed, alongside every other
   * step in the vocabulary — the fact this field exists at all is what
   * keeps one broken key from taking `nuka steps`/`nuka describe` down for
   * every step, typed or compat, that has nothing wrong with it. */
  readonly from_errors?: readonly FromKeyError[];
  /** Vocabulary names of the steps this step declares in its own `parts`
   * (docs/spec.md "Parts"), in declaration order — resolved through the
   * same `stepNames` lookup `from` uses, so an unregistered part reads
   * `"(unregistered step)"` the same way an unregistered `from` upstream
   * does. Absent for a compat entry (no declaration exists) and omitted
   * entirely, like `from`, when a typed step declares no `parts` at all.
   * `needs`/`needs_browser` already fold a part's own needs into this
   * step's, so this field only names *which* steps are called, not what
   * they need. */
  readonly parts?: readonly string[];
  /** A claim step's claims, as the step file declares them (docs/spec.md
   * "Claims"). Absent for a step that runs, and for a compat entry. */
  readonly claims?: readonly Claim[];
  /** A claim step's `poll`, present only when it declares one. */
  readonly poll?: ClaimPoll;
  /** A claim step's `events`, by key: the steps whose execution events
   * the key counts, by vocabulary name, and the selection as declared.
   * Absent when the step declares none. */
  readonly events?: Readonly<Record<string, EventsSummary>>;
  /** A claim step's `files`, by key: the steps whose changed files the
   * key reads, by vocabulary name, and the changes and directory it
   * selects, as declared. Absent when the step declares none. */
  readonly files?: Readonly<Record<string, FilesSummary>>;
  /** The states this step requires (docs/spec.md "States"), each with the
   * steps whose `gives` names it, so a reader composing a scenario learns
   * which line to put before this one. Absent when the step declares none,
   * like `from` and `parts`. */
  readonly requires?: readonly RequiredStateSummary[];
  /** The states that hold once this step has passed. Absent when none. */
  readonly gives?: readonly StateSummary[];
  /** The states that no longer hold once this step has passed. Absent
   * when none. */
  readonly ends?: readonly StateSummary[];
  /** Under `nuka steps <target>` only: each selected feature line that
   * binds this step, as `file:line`, in file order. `[]` for a step listed
   * only because a listed step calls it through `parts`. */
  readonly lines?: readonly string[];
  /** Under `nuka steps <target>` only: the listed steps that call this one
   * through `parts`. Absent when none does. */
  readonly part_of?: readonly string[];
}

/** One `requires`, `gives`, or `ends` entry: the state's name, and the
 * args key whose value names its holder, absent for an unkeyed state. */
export interface StateSummary {
  readonly state: string;
  readonly key?: string;
}

export interface RequiredStateSummary extends StateSummary {
  /** Every step whose `gives` names the state, in vocabulary order. */
  readonly given_by: readonly string[];
}

/** One events key of a claim step, as `nuka steps` and `nuka describe`
 * print it. */
export interface EventsSummary {
  readonly of: readonly string[];
  readonly count: DeclaredEventSelection;
  /** The one service whose lines the count counts, when the key names one. */
  readonly service?: string;
}

/** One files key of a claim step, as `nuka steps` and `nuka describe`
 * print it. */
export interface FilesSummary {
  readonly of: readonly string[];
  readonly change?: ChangedFiles["change"];
  readonly under?: string;
}

/** The fixture names `needs_inferred` is allowed
 * to keep, mirroring `stepNeeds`'s own graph-or-builtins fallback
 * just below: `graph.nodes` is already builtins ∪ `config.fixtures` (src/
 * fixture/graph.ts's own `FixtureGraph` doc comment), so a caller that
 * built one hands back exactly that; a caller with no config-derived graph
 * at all falls back to builtins alone, same as `opensBrowser` does in src/
 * fixture/step-needs.ts for the same reason. */
function knownFixtureNamesFor(graph: FixtureGraph | undefined): ReadonlySet<string> {
  return graph !== undefined ? new Set(graph.nodes.keys()) : new Set(BUILTIN_FIXTURE_NAMES);
}

/** One typed step's own `needs`/`needs_browser`/`needs_error`/
 * `needs_inferred` fields, computed once and shared verbatim by `summarize`
 * (`nuka steps --json`) and `describeContract` (`nuka describe`) — an agent
 * calling `describe` for one step's "full contract" (this command's own
 * yargs description) needs the same fixture-need verdict `steps --json`
 * already computes for that step, not a second copy of this logic that
 * could silently drift from it. `graph` is optional so every call site
 * that has no config-derived fixture graph handy keeps working unchanged
 * (`needs_browser` falls back to `stepNeeds`'s own direct membership
 * check) — `nuka steps --json`/`nuka describe`'s own handlers (run-cli.ts)
 * are the two callers that build and pass one.
 *
 * `stepNeeds` throws for a `run()` it can't read fixture names from at all
 * (src/fixture/step-needs.ts, via src/step/fixture-names.ts) — that used to
 * propagate straight out of `summarize` and take every other step's own
 * entry down with it: one unparseable `run()` should not empty the whole
 * vocabulary a reader is trying to see. Caught here instead, so a caller
 * iterating the whole vocabulary can keep going past it.
 */
function needsFields(
  step: Step,
  graph: FixtureGraph | undefined,
): {
  readonly needs: readonly string[] | null;
  readonly needs_browser?: boolean;
  readonly needs_error?: string;
  readonly needs_inferred?: readonly string[];
} {
  try {
    const { needs, needsBrowser } = stepNeeds(step, graph);
    return { needs, needs_browser: needsBrowser };
  } catch (error) {
    // A guess at what `error` couldn't state as a contract — attempted
    // only for the one throw shape `inferNeeds` can key a scan on
    // (`FixtureNotDestructuredError`'s own bare first-argument identifier,
    // e.g. `run(ctx, args)`'s `"ctx"`); a default-value or rest-property
    // throw leaves no such identifier to scan by, so this stays
    // `undefined` for those and `needs_inferred` is simply omitted: no
    // guess reads as no guess, never as an empty one.
    const inferred =
      error instanceof FixtureNotDestructuredError
        ? inferNeeds(fixtureSourceOf(step), error.firstArgumentText, knownFixtureNamesFor(graph))
        : undefined;
    return {
      needs: null,
      needs_error: error instanceof Error ? error.message : String(error),
      ...(inferred !== undefined ? { needs_inferred: inferred } : {}),
    };
  }
}

/** `graph` is optional so every call site
 * that has no config-derived fixture graph handy keeps working unchanged
 * (`needs_browser` falls back to `stepNeeds`'s own direct membership
 * check) — `nuka steps --json`'s own handler (run-cli.ts) is the one
 * caller that builds and passes one. */
export function summarize(
  entry: VocabularyEntry,
  stepNames: StepNames,
  rootDir: string,
  graph?: FixtureGraph,
): StepSummary {
  const file = rootRelativeStepFile(rootDir, entry);
  if (entry.kind === "compat") {
    return {
      name: entry.name,
      kind: "compat",
      file,
      patterns: [entry.compat.patternSource],
    };
  }
  const fromResult = fromSummary(entry.step.from, stepNames);
  return {
    name: entry.name,
    kind: "typed" as const,
    file,
    patterns: entry.step.patterns,
    description: entry.step.description,
    mutates: entry.step.mutates,
    timeout: entry.step.timeout,
    from: fromResult.rendered,
    from_errors: fromResult.errors,
    parts: partsSummary(entry.step, stepNames),
    ...claimFields(entry.step),
    ...eventsFields(entry.step, stepNames),
    ...filesFields(entry.step, stepNames),
    ...statesFields(entry.step, stepNames),
    ...needsFields(entry.step, graph),
  };
}

/** `requires`, `gives`, and `ends` for a step that declares any, the one
 * rendering `nuka steps --json` and `nuka describe` share. `stepNames`
 * holds every typed step of the vocabulary, and `given_by` names those
 * with a pattern, the steps a line can run. */
function statesFields(
  step: Step,
  stepNames: StepNames,
): { readonly requires?: readonly RequiredStateSummary[]; readonly gives?: readonly StateSummary[]; readonly ends?: readonly StateSummary[] } {
  const summary = (use: StateUse): StateSummary => (use.key === undefined ? { state: use.state } : { state: use.state, key: use.key });
  const { requires, gives, ends } = step.states;
  return {
    ...(requires.length === 0
      ? {}
      : {
          requires: requires.map((use) => ({
            ...summary(use),
            given_by: [...stepNames].flatMap(([other, name]) =>
              other.patterns.length > 0 && other.states.gives.some((given) => given.state === use.state) ? [name] : [],
            ),
          })),
        }),
    ...(gives.length === 0 ? {} : { gives: gives.map(summary) }),
    ...(ends.length === 0 ? {} : { ends: ends.map(summary) }),
  };
}

function describeStateSummary(summary: StateSummary): string {
  return describeStateUse({ state: summary.state, key: summary.key });
}

/** `events` for a claim step that declares any; nothing otherwise. */
function eventsFields(step: Step, stepNames: StepNames): { readonly events?: Readonly<Record<string, EventsSummary>> } {
  if (!isClaimStep(step) || Object.keys(step.events).length === 0) return {};
  return {
    events: Object.fromEntries(
      Object.entries(step.events).map(([key, entry]) => [
        key,
        { of: producersOf(entry).map((candidate) => upstreamStepName(candidate, stepNames)), count: entry.count, ...(entry.service === undefined ? {} : { service: entry.service }) },
      ]),
    ),
  };
}

/** `files` for a claim step that declares any; nothing otherwise. */
function filesFields(step: Step, stepNames: StepNames): { readonly files?: Readonly<Record<string, FilesSummary>> } {
  if (!isClaimStep(step) || Object.keys(step.files).length === 0) return {};
  return {
    files: Object.fromEntries(
      Object.entries(step.files).map(([key, entry]) => [
        key,
        {
          of: producersOf(entry).map((candidate) => upstreamStepName(candidate, stepNames)),
          ...(entry.change === undefined ? {} : { change: entry.change }),
          ...(entry.under === undefined ? {} : { under: entry.under }),
        },
      ]),
    ),
  };
}

/** `claims` and `poll` for a claim step; nothing for a step that runs. */
function claimFields(step: Step): { readonly claims?: readonly Claim[]; readonly poll?: ClaimPoll } {
  if (step.claims === undefined) return {};
  return { claims: step.claims, ...(step.poll === undefined ? {} : { poll: step.poll }) };
}

/**
 * `nuka steps`' non-JSON rendering: one block per entry, blank-line
 * separated, no trailing blank line. A
 * one-line-per-step tab-separated table was the previous shape, but real
 * vocabularies run 120-145 characters a line — unreadable once an 80-column
 * terminal soft-wraps it with no indentation to say where a row starts.
 * `--json` is the machine-readable path (docs/spec.md "CLI summary"); this
 * function only has to read well at 80 columns, so it wraps to `width`
 * instead.
 */
export function formatVocabulary(summaries: readonly StepSummary[], width: number): string {
  if (summaries.length === 0) return "";
  return `${summaries.map((s) => formatVocabularyEntry(s, width)).join("\n\n")}\n`;
}

// Continuation-line indent (4) is one deeper than a pattern/description
// line's own indent (2) so a reader can tell "this line is still part of the
// item above" from "this is a new item's pattern/description line" without
// re-reading the content.
const ENTRY_INDENT = 2;
const CONTINUATION_INDENT = 4;

function formatVocabularyEntry(s: StepSummary, width: number): string {
  if (s.kind === "compat") {
    // No pattern line for compat: `name` already *is* `compat: <patternSource>`
    // (see `summarize` above), so printing the pattern too would repeat the
    // same string twice. No mutates label either — a compat step has no
    // declaration to read one from.
    return `${s.name}  compat`;
  }
  const mutatesLabel = s.claims !== undefined ? "claims" : s.mutates ? "mutates" : "read-only";
  // `needs` itself (the full destructured-name list) stays out of this
  // text rendering on purpose: the full enumeration is a `--json`
  // concern, `--json` is where a reader gets the list; `needs_browser`
  // gets a single word, appended only when true, the same "mark the fact,
  // say nothing when there's nothing to say" choice `compat` above
  // already makes for a step with no declaration at all.
  const browserLabel = s.needs_browser ? "  browser" : "";
  // A heading marker plus its own reason line — never both this and
  // `browserLabel`, since `needs_browser` is itself only ever set when
  // `needs_error` is not. `needs_inferred` swaps the marker word itself
  // rather than adding a second one — a reader still sees exactly one
  // word at this position, now saying "guessed, don't trust it" instead
  // of "gave up" when a guess was possible. The reason line just below
  // stays exactly as it was either way (still `needs_error`, never the
  // guessed list itself — that stays a `--json`-only concern, same as
  // `needs` in the successful case).
  const needsErrorLabel =
    s.needs_error === undefined ? "" : s.needs_inferred !== undefined ? "  needs (inferred)" : "  needs unreadable";
  // A step whose `from` has at least one unreadable key gets the same kind
  // of marker `needsErrorLabel` already does — the fact is worth a person's
  // attention even in the one-line-per-step text listing, though the full
  // list of broken keys, like `needs` itself, stays a `--json`-only detail.
  const fromErrorLabel = s.from_errors !== undefined ? "  from unreadable" : "";
  const timeoutLabel = s.timeout !== undefined ? `  timeout ${s.timeout}ms` : "";
  const lines = [
    `${s.name}  ${s.kind}  ${mutatesLabel}${browserLabel}${needsErrorLabel}${fromErrorLabel}${timeoutLabel}`,
  ];
  const patterns = s.patterns.length > 0 ? s.patterns : ["(no pattern)"];
  for (const pattern of patterns) {
    lines.push(...wrapIndented(pattern, width));
  }
  if (s.description !== undefined) {
    lines.push(...wrapIndented(s.description, width));
  }
  for (const [key, entry] of Object.entries(s.events ?? {})) {
    const where = entry.service === undefined ? "" : ` in service ${entry.service}`;
    lines.push(...wrapIndented(`events: ${key} counts ${describeSelection(entry.count)}${where} of ${entry.of.join(" or ")}`, width));
  }
  for (const [key, entry] of Object.entries(s.files ?? {})) {
    lines.push(...wrapIndented(`files: ${key} lists the files the commands of ${entry.of.join(" or ")} ${describeChangedFiles(entry)}`, width));
  }
  for (const claim of s.claims ?? []) {
    lines.push(...wrapIndented(`claim: ${describeClaim(claim)}`, width));
  }
  for (const condition of settledConditions(s.poll)) {
    lines.push(...wrapIndented(`settled: ${describeSettled(condition)}`, width));
  }
  for (const required of s.requires ?? []) {
    const givers = required.given_by.length === 0 ? "given by no step" : `given by ${required.given_by.join(" or ")}`;
    lines.push(...wrapIndented(`requires: ${describeStateSummary(required)}, ${givers}`, width));
  }
  for (const given of s.gives ?? []) {
    lines.push(...wrapIndented(`gives: ${describeStateSummary(given)}`, width));
  }
  for (const ended of s.ends ?? []) {
    lines.push(...wrapIndented(`ends: ${describeStateSummary(ended)}`, width));
  }
  if (s.lines !== undefined && s.lines.length > 0) {
    lines.push(...wrapIndented(`lines: ${s.lines.join(" ")}`, width));
  }
  if (s.part_of !== undefined) {
    lines.push(...wrapIndented(`part of: ${s.part_of.join(" ")}`, width));
  }
  if (s.needs_error !== undefined) {
    lines.push(...wrapIndented(`needs: ${s.needs_error}`, width));
  }
  if (s.from_errors !== undefined) {
    for (const fromError of s.from_errors) {
      lines.push(...wrapIndented(`from: ${fromError.message}`, width));
    }
  }
  return lines.join("\n");
}

/**
 * Wraps `text` at space boundaries only — a pattern is a cucumber-expression
 * or regex and a description is free-form prose, and splitting either mid-
 * word would make it uncopyable as the literal thing it names. A single word
 * wider than `width` is left on its own line unsplit for the same reason:
 * the terminal's own wrapping is the fallback, not this function's job to
 * improve on.
 */
function wrapIndented(text: string, width: number): string[] {
  const lines: string[] = [];
  let current = "";
  let indent = ENTRY_INDENT;
  for (const word of text.split(" ")) {
    const candidate = current === "" ? `${" ".repeat(indent)}${word}` : `${current} ${word}`;
    if (current !== "" && candidate.length > width) {
      lines.push(current);
      indent = CONTINUATION_INDENT;
      current = `${" ".repeat(indent)}${word}`;
    } else {
      current = candidate;
    }
  }
  if (current !== "") lines.push(current);
  return lines;
}

// Not `ReturnType<typeof z.toJSONSchema>`: that function is overloaded (a
// single-schema form and a registry form), and TS resolves ReturnType of an
// overloaded function to its *last* signature — the registry one, whose
// `{ schemas: ... }` shape is not what a single `z.toJSONSchema(schema)`
// call returns. A plain JSON-Schema-shaped record avoids depending on that
// resolution; the CLI only ever JSON.stringifies this value.
export type JsonSchema = Record<string, unknown>;

export interface TypedStepContract {
  readonly kind: "typed";
  readonly name: string;
  /** Same field as `StepSummary.file`. */
  readonly file: string;
  readonly patterns: readonly string[];
  /** Absent for a claim step that declares none: `claims` says what it
   * checks. */
  readonly description?: string;
  readonly mutates: boolean;
  /** Same field and presence rule as `StepSummary.claims`. */
  readonly claims?: readonly Claim[];
  /** Same field and presence rule as `StepSummary.poll`. */
  readonly poll?: ClaimPoll;
  /** Same field and presence rule as `StepSummary.events`. */
  readonly events?: Readonly<Record<string, EventsSummary>>;
  /** Same field and presence rule as `StepSummary.files`. */
  readonly files?: Readonly<Record<string, FilesSummary>>;
  /** Same field and presence rule as `StepSummary.timeout`. */
  readonly timeout?: number;
  /** Same fields, rendering, and presence rule as `StepSummary.requires`,
   * `gives`, and `ends`. */
  readonly requires?: StepSummary["requires"];
  readonly gives?: StepSummary["gives"];
  readonly ends?: StepSummary["ends"];
  /** The same shape as `StepSummary.from`, so a reader of `nuka steps
   * --json` and of `nuka describe` parses one form. Omitted, not `{}`, when
   * the step declares no `from` at all. */
  readonly from?: StepSummary["from"];
  /** Every `from` key this step declares whose own entry could not be read
   * at all — same condition and same shape as `StepSummary.from_errors`
   * (see that field's own doc comment), rendered here instead of there
   * since `nuka describe` reads one step at a time. */
  readonly from_errors?: readonly FromKeyError[];
  /** This step's own declared `parts` (docs/spec.md "Parts"), one entry
   * per part naming it and repeating its own `description` — the same
   * "no reverse index" scope `partsHumanReadable`'s own doc comment
   * explains. Omitted, not `[]`, when the step declares no parts at all —
   * same convention as `timeout`/`from` just above. */
  readonly parts?: ReadonlyArray<{ readonly name: string; readonly description: string }>;
  /** The fixture names this step's own `run()` destructures — same field,
   * same computation (`needsFields`, shared with `summarize` below), and
   * same presence rule as `StepSummary.needs`: this command's own yargs
   * description calls its output "full contract", so a reader must not
   * have to also call `nuka steps --json` to learn what this step needs
   * before running it. */
  readonly needs: readonly string[] | null;
  /** Same field, same computation, and same presence rule as
   * `StepSummary.needs_browser`. */
  readonly needs_browser?: boolean;
  /** Same field, same computation, and same presence rule as
   * `StepSummary.needs_error`. */
  readonly needs_error?: string;
  /** Same field, same computation, and same presence rule as
   * `StepSummary.needs_inferred`. */
  readonly needs_inferred?: readonly string[];
  /** JSON Schema for this step's `args`. Null when that schema cannot be
   * represented (`args_error` carries why). A representable schema is the
   * object `z.toJSONSchema` returns, unchanged. */
  readonly args: JsonSchema | null;
  /** Why `args` is null. Names the step, then the converter's own reason.
   * Present only in that case: a representable schema omits it, the same
   * way `needs_error` is omitted when `needs` could be read. */
  readonly args_error?: string;
  /** JSON Schema for this step's `returns`. Null when that schema cannot
   * be represented (`returns_error` carries why). Independent of `args`:
   * one side failing does not blank the other. */
  readonly returns: JsonSchema | null;
  /** Why `returns` is null. Same shape and presence rule as `args_error`. */
  readonly returns_error?: string;
}

/**
 * `nuka describe` on a compat entry: no schema
 * exists to show, so this shape says so explicitly instead of a StepContract
 * with holes in it — `pattern` names what would need a `defineStep` to gain
 * a contract, and `message` states that plainly (docs/spec.md "Compat
 * steps (the migration door)").
 */
export interface CompatStepContract {
  readonly kind: "compat";
  readonly name: string;
  readonly file: string;
  readonly pattern: string;
  readonly message: string;
}

export type StepContract = TypedStepContract | CompatStepContract;

/** One side of a typed contract, as JSON Schema, or null plus a reason.
 *
 * `z.toJSONSchema` throws for a date, a bigint, a custom type, and for a
 * transform when the side being rendered is the output schema. Thrown from
 * `describeContract`, that used to skip the stdout write entirely: the
 * command catch printed only the zod message, which names neither the
 * step nor which side failed, and the rest of the contract was lost.
 * Caught per side so the other side, and every field that does not depend
 * on this conversion, still print. Same reason `needsFields` catches one
 * unreadable `run()` instead of emptying the vocabulary.
 */
function schemaSide(
  stepName: string,
  side: "args" | "returns",
  schema: z.ZodType,
  params?: { readonly io: "input" | "output" },
): { readonly schema: JsonSchema | null; readonly error?: string } {
  try {
    return { schema: z.toJSONSchema(schema, params) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      schema: null,
      error: `${stepName}: ${side} cannot be represented as JSON Schema: ${reason}`,
    };
  }
}

/** `graph` is optional for the same reason `summarize`'s own parameter is
 * (that function's own doc comment) — `nuka describe`'s own handler
 * (run-cli.ts) is the caller that builds and passes one, the same
 * `buildFixtureGraph(config)` call `nuka steps --json`'s handler already
 * makes. */
export function describeContract(
  entry: VocabularyEntry,
  stepNames: StepNames,
  rootDir: string,
  graph?: FixtureGraph,
): StepContract {
  const file = rootRelativeStepFile(rootDir, entry);
  if (entry.kind === "compat") {
    return {
      kind: "compat",
      name: entry.name,
      file,
      pattern: entry.compat.patternSource,
      message:
        'compat steps have no type contract; promote this pattern to defineStep to add one (docs/typescript/doors.md "Compat steps (the migration door)")',
    };
  }
  const fromResult = fromSummary(entry.step.from, stepNames);
  const argsSide = schemaSide(entry.name, "args", strictArgsSchema(entry.step.args), { io: "input" });
  const returnsSide = schemaSide(entry.name, "returns", entry.step.returns);
  return {
    kind: "typed",
    name: entry.name,
    file,
    patterns: entry.step.patterns,
    description: entry.step.description,
    mutates: entry.step.mutates,
    ...claimFields(entry.step),
    ...eventsFields(entry.step, stepNames),
    ...filesFields(entry.step, stepNames),
    timeout: entry.step.timeout,
    from: fromResult.rendered,
    from_errors: fromResult.errors,
    parts: partsHumanReadable(entry.step, stepNames),
    ...statesFields(entry.step, stepNames),
    ...needsFields(entry.step, graph),
    // Zod's default JSON Schema is the output shape. A key with
    // `.default(...)` is required there, because the parsed value always
    // has it. That is what `returns` is: the value `run` produced. `args`
    // answers the other question, what a caller must supply, and a key the
    // schema fills is not one of those. Input mode is that question. The
    // schema here is the strict one every execution path parses: input
    // mode on the plain object drops `additionalProperties: false`, and
    // describe would then publish a shape those paths already refuse.
    // Either conversion can still throw. `schemaSide` keeps that from
    // dropping the rest of the contract.
    args: argsSide.schema,
    ...(argsSide.error !== undefined ? { args_error: argsSide.error } : {}),
    returns: returnsSide.schema,
    ...(returnsSide.error !== undefined ? { returns_error: returnsSide.error } : {}),
  };
}
