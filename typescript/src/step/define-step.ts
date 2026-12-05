import { types } from "node:util";
import { z } from "zod";
import { stripCaptureNames } from "../binding/pattern.js";
import { argsSchemaRewrite, asObjectShape, isPlainString, isRequiredField, schemaRewrite } from "../binding/schema-shape.js";
import type { FixtureBag } from "./context.js";
import { STEP_BRAND, STEP_DECLARATION } from "./brand.js";
import { selectionProblems, type DeclaredEventSelection } from "../execution-events/selection.js";
import { claimsProblem, eventsShapeOf, pathSegments, pollProblem, type Claim, type ClaimPoll, type ClaimStepShape } from "./claims.js";
import { freezeInPlace, frozenCopy, type Keep } from "./frozen-copy.js";
import { readStates, type StateKey, type StateRef, type StepStates } from "./states.js";
import { MAX_TIMER_DELAY_MS } from "../timer/max-delay.js";
import type { FileChange } from "../record/types.js";

// Responsibility: the `defineStep` API from docs/spec.md "Typed steps", and
// the `Step` shape discovery recognizes. Does not execute anything (`run` is
// stored, never called here) and does not validate the contents of
// `args`/`returns` at the run boundary. That parse is the execution slice's
// job. What this function does check is the definition's own shape, before
// the Step is stored. A .js step file is not type-checked, and those fields
// are only read later: `args.type` during check, `run.toString()` for
// fixture names, `returns.safeParse` after the body has already run, and
// `timeout` as a setTimeout delay. A missing schema aborts `nuka check`
// with a TypeError that names no file. A delay setTimeout cannot honor
// (non-finite, non-positive, or above 2^31-1) is clamped to 1ms, so the
// step is recorded as having timed out for a deadline that never ran.
// Refusing the definition here throws while discovery imports the file,
// which `nuka check` already reports as `step-file-import-failed`.
// `from`'s own runtime validation lives in src/step/validate-from.ts, not
// here: that check needs the live vocabulary, and this module only shapes
// a declaration against the step it is given.
//
// `from` (docs/spec.md "Typed steps"/"Chaining
// steps") declares where an args key's value comes from when a pickle line
// doesn't capture it: `{ projectId: [createProject, "id"] }` reads as
// "`projectId` is the `id` of whatever `createProject` returned earlier in
// this scenario". A key name, never a transform or a selector function
// (docs/spec.md "Chaining steps" explains why that limit is the point) — and
// exactly because it's a key name, part of it is checkable in the type
// system: `FromMap` below constrains, per key, (1) that the key is one of
// `args`' own keys, (2) that the tuple's second element is one of the
// upstream step's `returns` keys, and (3) that the upstream value's type is
// assignable to the args key's type. It stops there on purpose (not burning
// time turning this into a type puzzle) — an
// upstream `returns` that isn't itself an object schema, or one this file's
// own inference can't pin down precisely, is left unconstrained rather than
// forced into a contorted type; src/step/validate-from.ts's runtime check is
// what actually enforces all three for every case the type layer can't, and
// is the one line of defense against a step author lying to the type checker
// with an `as` cast.
//
// A key may instead list several mutually exclusive producers (docs/spec.md
// "Chaining steps": "A key may
// name more than one possible producer"): `{ projectId: [[createProject,
// "id"], [importProject, "projectId"]] }`. Discriminated from the single-
// candidate form by the tuple's own first element — a `Step` means "this is
// one candidate", an array means "this is the list" — never by a wrapper
// type, so the single-candidate form keeps compiling and
// keeps meaning exactly what it meant (backward compatible on purpose: no
// existing `from: { key: [step, "key"] }` needs rewriting). The three checks
// above apply per candidate; there is deliberately no fourth check that
// picks a "best" or "first" candidate — which one actually supplies the
// value at run time is a per-scenario fact `src/check/from-order.ts` and
// `src/run/run-scenario.ts` judge, never this file (docs/spec.md "Chaining
// steps": "What this deliberately does not introduce is a priority").

/** A zod object schema's own key→schema shape; `{}` when `T` isn't one.
 * `from`'s three checks only make
 * sense against an object — a step whose `args`, or whose upstream's
 * `returns`, is some other schema shape (a bare `z.string()`, a union, ...)
 * has no keys for `from` to be checked against at all, so this collapses to
 * "no keys" rather than a compile error that would fire on every such step
 * whether or not it even declares `from`. */
type ObjectShapeOf<T extends z.ZodTypeAny> = T extends z.ZodObject<infer Shape>
  ? Shape
  : T extends DefaultReturns
    ? // A step that declares no `returns` has no key a `from` can name.
      {}
    : Record<string, never>;

/** The keys of object shape `Shape` whose own value type is assignable to
 * `V` — bullet 3 of `from`'s three checks (this file's own header),
 * applied to whichever upstream `returns` shape `ValidatedFromEntry` below
 * resolves for a given entry. `z.infer` itself is unconstrained (zod 4's own
 * `core.output<T>` falls back to `unknown` for a `T` it doesn't recognize
 * as a schema, rather than requiring one), so this deliberately doesn't
 * constrain `Shape`'s own values either — zod's own object shape values are
 * zod 4's internal `$ZodType`, not the classic `z.ZodType` this file's other
 * signatures use, and requiring the classic type here would reject every
 * real shape zod itself produces. */
type KeysAssignableTo<Shape, V> = {
  [K in keyof Shape]: z.infer<Shape[K]> extends V ? K : never;
}[keyof Shape];

/**
 * Validates one candidate producer tuple (`[Step, string]`) against args key
 * `K`'s own declared value type — the same three-bullet check `from` has
 * always applied to its single-candidate form, factored out so it can run
 * once per candidate when a key lists several. Self-referential on purpose — `S` (the upstream `Step`) and
 * its own `returns` shape are inferred fresh per candidate, so two different
 * candidates (whether on the same key or different keys) can each name a
 * different upstream step without their types interfering. Collapses to
 * `never` on failure, exactly like `ValidatedFromEntry` used to do directly.
 */
type ValidatedCandidate<Candidate, ArgsValueType> = Candidate extends readonly [
  infer S extends Step,
  infer UpstreamKey,
]
  ? S extends Step<z.ZodTypeAny, infer TReturns extends z.ZodTypeAny>
    ? UpstreamKey extends KeysAssignableTo<ObjectShapeOf<TReturns>, ArgsValueType>
      ? Candidate
      : never
    : never
  : never;

/**
 * `true` only when every candidate tuple in `Candidates` (a tuple of
 * tuples — the multi-candidate array TypeScript infers for `[[stepA, "k1"],
 * [stepB, "k2"]]`) individually validates against `ArgsValueType`
 * (`ValidatedCandidate` above). Recursive rather than a mapped-type-then-
 * compare pass, so one invalid candidate anywhere in the list fails the
 * whole entry directly — no candidate is allowed to "cover for" another
 * (the "no priority" rule has a type-level
 * corollary too — every listed candidate must independently type-check;
 * there is no "the first one that does wins"). Tuples this short (a `from`
 * key naming more than a handful of alternatives would already be a design
 * smell) never approach TypeScript's recursion limit.
 */
type AllCandidatesValid<Candidates extends readonly unknown[], ArgsValueType> = Candidates extends readonly [
  infer Head,
  ...infer Tail,
]
  ? ValidatedCandidate<Head, ArgsValueType> extends never
    ? false
    : AllCandidatesValid<Tail, ArgsValueType>
  : true;

/**
 * Validates one `from` entry (`TFrom[K]`, the literal TypeScript sees at
 * this exact key in the object literal a `defineStep` caller wrote) against
 * args key `K`'s own declared type — either the original single-candidate
 * tuple, or an array of candidates.
 * Discriminated the same way the runtime does (this file's own header, and
 * src/step/define-step.ts's `fromCandidates`): the tuple's first element
 * being a `Step` (never an array — a `Step` is a plain object) means "this
 * is one candidate"; an array means "this is the list". An entry that fails
 * validation collapses to `never`, which the literal the caller actually
 * wrote is never assignable to — surfacing as a compile error at that key,
 * plain rather than maximally friendly; a readable message for each
 * candidate's own failure is what src/step/validate-from.ts's runtime check
 * gives instead.
 */
type ValidatedFromEntry<TFrom, K extends keyof TFrom, ArgsShape> = K extends keyof ArgsShape
  ? TFrom[K] extends readonly [infer S extends Step, unknown]
    ? ValidatedCandidate<TFrom[K], z.infer<ArgsShape[K]>>
    : TFrom[K] extends readonly (readonly [Step, unknown])[]
      ? AllCandidatesValid<TFrom[K], z.infer<ArgsShape[K]>> extends true
        ? TFrom[K]
        : never
      : never
  : never;

/** The constraint `defineStep`'s own `TFrom` type parameter is checked
 * against, key by key (`ValidatedFromEntry` above) — `Record<string, never>`
 * is both the default (no `from` declared at all) and what an entry with an
 * invalid key collapses to, so a `from` object with an extra, non-`args` key
 * is rejected the same way an invalid tuple is. */
export type FromMap<TFrom, TArgs extends z.ZodTypeAny> = {
  [K in keyof TFrom]: ValidatedFromEntry<TFrom, K, ObjectShapeOf<TArgs>>;
};

/** One candidate producer for a `from` key: the upstream `Step` and which of
 * its `returns` keys to read. Exported so every module reading `Step.from`
 * shares this one tuple shape (`readonly [Step, string]`) instead of each
 * re-declaring it — src/step/validate-from.ts, src/check/from-order.ts,
 * src/run/run-scenario.ts's `injectFrom`, src/step/resolve-use.ts, and
 * src/cli/vocabulary.ts's rendering. */
export type FromCandidate = readonly [step: Step, key: string];

/** The runtime shape every `Step.from` actually has, regardless of which
 * `TFrom` a particular `defineStep` call validated against — deliberately
 * looser than `FromMap` above (that type only exists to validate the
 * literal a step author wrote; nothing downstream of `defineStep` needs to
 * know the specific upstream `Step`/key types of each entry, only that each
 * is *some* upstream `Step` paired with *some* key name). A key's own value
 * is either one candidate (the original shape, kept so an existing `from: {
 * key: [step, "key"] }` declaration never needs rewriting) or an array of
 * them (mutually exclusive
 * producers, docs/spec.md "Chaining steps") — `fromCandidates` below is how
 * every consumer reads either shape uniformly instead of re-deriving which
 * one a given entry is. Consumers (src/run/run-scenario.ts's injection,
 * src/step/validate-from.ts's runtime check, src/check/from-order.ts,
 * src/step/resolve-use.ts, src/cli/vocabulary.ts's `nuka steps --json`/`nuka
 * describe`) all read this shape. */
export type StepFromMap = Readonly<Record<string, FromCandidate | readonly FromCandidate[]>>;

/** True when `value` has the *shape* of one producer tuple — a two-element
 * array whose second element is a string. Deliberately not also checking
 * `isStep(value[0])`: whether the first element is actually a registered
 * `Step` is validate-from.ts's own, more specific "not a Step" finding
 * (`isStep`'s own check further down that module) — this function only
 * decides whether `value` is shaped like a tuple at all, the one place
 * `tryFromCandidates` below needs for both its single- and multi-candidate
 * branches, so "shaped like a tuple" is judged the same way regardless of
 * which shape a `from` entry's author happened to write. The second
 * element being a string is what actually does the discriminating work:
 * a genuine multi-candidate list's own first two entries are each
 * themselves an array (`[[stepA, "k1"], [stepB, "k2"]]`), never a string at
 * that position, so this never mistakes a two-candidate list for a single
 * tuple even without checking `Array.isArray(value[0])` directly. */
function isCandidateTuple(value: unknown): value is FromCandidate {
  return Array.isArray(value) && value.length === 2 && typeof value[1] === "string";
}

/**
 * Normalizes one `Step.from` entry to its full candidate list — a single
 * `[Step, string]` tuple becomes a one-element array; an already-multi
 * `readonly [Step, string][]` passes through unchanged (docs/spec.md
 * "Chaining steps": "A key may name more than one possible producer").
 * Returns `null` instead of throwing when `entry` is neither a well-formed
 * single tuple nor a well-formed list of them. `FromMap`'s own compile-time
 * checks (this file's own header) never
 * let a mismatched entry compile, but a step author routing around them
 * with `as any` (the escape hatch every static type system leaves open)
 * can put anything there at runtime: a bare string, a `Step` passed
 * directly instead of wrapped in a tuple, a plain object. Judging that
 * needs the *whole* entry inspected, not just its first element the way the
 * single-vs-multi discriminator alone does — checking only
 * `Array.isArray(entry[0])` treats a string's first character and a plain
 * object's missing index 0 both as "not an array", so both used to land in
 * the single-candidate branch and then fail to destructure. Every reader of
 * `Step.from` calls this function once per key instead of re-deriving that
 * check itself, so "malformed" is decided in the same one place "single vs
 * multi" already was.
 *
 * `null`, not `[]`: an empty array would make a required key look merely
 * unfillable, the same outward shape a key that legitimately has zero
 * candidates would have, losing the reason. `null`'s own type instead
 * forces every caller to decide at compile time what a malformed entry
 * means for it: src/step/validate-from.ts turns it into a reported
 * `FromIssue` instead of a crash; src/step/resolve-use.ts,
 * src/cli/vocabulary.ts and src/run/run-scenario.ts each turn it
 * into a message naming the broken key (`malformedFromEntryMessage`
 * below); src/check/from-order.ts skips it, since a structural fact about
 * the declaration is src/step/validate-from.ts's finding to report, not
 * this module's own to repeat.
 */
export function tryFromCandidates(
  entry: FromCandidate | readonly FromCandidate[],
): readonly FromCandidate[] | null {
  const raw: unknown = entry;
  if (isCandidateTuple(raw)) {
    return [raw];
  }
  if (Array.isArray(raw) && raw.every(isCandidateTuple)) {
    return raw;
  }
  return null;
}

/** One clause describing what a malformed `from` entry actually holds, for
 * a message a person reads. `typeof`/`Array.isArray`/`isStep` only, never
 * `JSON.stringify` — a well-formed entry's first element is a `Step`, which
 * carries zod schemas that do not serialize to anything readable, and a
 * malformed entry is exactly the case this function cannot trust enough to
 * stringify at all. */
function describeMalformedFromEntry(entry: unknown): string {
  if (isStep(entry)) {
    return 'a Step, not a [step, "key"] tuple';
  }
  if (typeof entry === "string") {
    return 'a string, not a [step, "key"] tuple';
  }
  if (Array.isArray(entry)) {
    return 'an array, but not a valid [step, "key"] tuple or a list of them';
  }
  return `a ${typeof entry}, not a [step, "key"] tuple`;
}

/** The message every caller with a `from` key in scope uses to report a
 * malformed entry (`tryFromCandidates` returning `null`) — one shared
 * wording, so `nuka check`, `nuka steps --json`/`nuka describe`, `nuka do
 * --use`, and `nuka run` all name the same broken key the same way. */
export function malformedFromEntryMessage(key: string, entry: unknown): string {
  return `from.${key} is not usable: ${describeMalformedFromEntry(entry)}`;
}

/** The `returns` schema of a step that declares none: an empty object, and
 * the same empty object when `run` returns nothing. A step with nothing for
 * a later step to cite (most assertion steps) then needs neither the schema
 * line nor a `return {}`. A default rather than a wrapper around `run`,
 * because nukadoko reads fixture names from `run`'s own source text, and a
 * wrapper would hide it. Strict, so a key `run` does return is refused
 * rather than stripped: a value the author returned either reaches the
 * step record or fails the step, and `nuka describe` already publishes
 * this schema as `additionalProperties: false`. */
export type DefaultReturns = z.ZodDefault<z.ZodObject<Record<string, never>, z.core.$strict>>;

function defaultReturns(): DefaultReturns {
  return z.strictObject({}).default(() => ({}));
}

/** What `run` may give back. A step without `returns` may return nothing,
 * which its default schema reads as `{}`. Every other step returns the
 * value its own schema produces, exactly as before. */
export type StepRunResult<TReturns extends z.ZodTypeAny> = TReturns extends DefaultReturns
  ? z.input<TReturns> | void
  : z.infer<TReturns>;

/** The options a step that runs and a step that claims share. */
export interface StepDefinitionCommon<TArgs extends z.ZodTypeAny, TFrom> {
  /** Binds the step to Gherkin text (cucumber-expressions syntax). */
  pattern?: string;
  /** Aliases for `pattern`. Either or both may be given; omit both for CLI-only vocabulary. */
  patterns?: string[];
  args: TArgs;
  /** Where an args key's value comes from when a pickle line doesn't capture
   * it (docs/spec.md "Chaining steps") — omit it
   * entirely, or omit any key of it, for a step that only ever takes that key
   * from the pattern/table/docstring. See this file's own header for what the
   * type system checks here versus what src/step/validate-from.ts's runtime
   * check backs it up with. */
  from?: TFrom;
  /** How long this step's own `run` may take, in milliseconds, before the
   * execution is failed with `error.kind: "timeout"`. Omit it and the
   * project's `stepTimeout` applies (`nukadoko.config.ts`, default twenty
   * minutes). Raise it for a step that legitimately takes longer than the
   * project default; there is no value meaning "no limit", because a step
   * that never returns takes the whole run with it, which is what this
   * exists to stop. The limit is on the `run` call itself, so a `ctx.poll`
   * inside it still enforces its own, shorter deadline first. It must be a
   * finite number of milliseconds greater than 0 and at most 2147483647
   * (the largest delay `setTimeout` keeps). Anything else is refused here,
   * because Node clamps it to 1ms and the step would be recorded as timed
   * out immediately. On a claim step it bounds `observe`, polls included,
   * and sets how long the step waits for the execution events its
   * `events` reads to be whole (ten seconds when the step names none, or
   * the project's `stepTimeout` when that is shorter). */
  timeout?: number;
  /** States an earlier line of the scenario must have given, with no line
   * since ending them, for this step's own `run` or `observe` to work at
   * all (docs/spec.md "States"). Not a rule of the program a scenario may
   * break on purpose: a scenario that checks what happens without the
   * state uses a step that does not require it. `nuka check` and `nuka
   * run` refuse a scenario where a line can only reach this step with the
   * state not held. Judged on scenario lines only, never on a `call` or
   * under `nuka do`. */
  requires?: readonly StateRef<StateKey<TArgs>>[];
}

/** A step that acts: a Given or a When. */
export interface RunStepDefinition<
  TArgs extends z.ZodTypeAny = z.ZodTypeAny,
  TReturns extends z.ZodTypeAny = z.ZodTypeAny,
  TFrom extends FromMap<TFrom, TArgs> = Record<string, never>,
> extends StepDefinitionCommon<TArgs, TFrom> {
  /** What this step does: the information an agent uses to pick which step
   * to call. Shown in `nuka steps`' one-line-per-step listing. */
  description: string;
  /** What `run` returns. Omit it for a step that returns nothing a later
   * step cites or a failure is diagnosed from: it defaults to an empty
   * object, and `run` may then return nothing. */
  returns?: TReturns;
  /** Whether the step changes state anywhere it touches. Defaults to `true`. */
  mutates?: boolean;
  /** Other steps this step's own `run` may call through the `call` fixture
   * (docs/spec.md "Parts") — a step that calls a part it did not list here
   * is refused at the call site, never at the call's own body: `call` reads
   * fixture bags before `run` executes, the same static-declaration reason
   * `from` and a step's own fixture destructuring both already have (this
   * file's own header). Omit it entirely for a step that calls no parts. */
  parts?: readonly RunStep[];
  /** States that hold once this step has passed, for the holder its key
   * names, what it does through its parts and the fixtures it builds
   * included (docs/spec.md "States"). */
  gives?: readonly StateRef<StateKey<TArgs>>[];
  /** States that no longer hold once this step has passed. */
  ends?: readonly StateRef<StateKey<TArgs>>[];
  /** `fixtures` is a `FixtureBag` (src/step/context.ts), named by destructuring
   * (`run({ page, section }, args) => ...`) —
   * only the names actually destructured get built at all (docs/spec.md
   * "Context API"): a step that never destructures `page`/`context` never
   * causes a browser to launch. The destructuring pattern is read
   * statically (src/step/fixture-names.ts) before this function is ever
   * called, so it must be a plain object pattern — no default values, no
   * `...rest` (src/fixture/validate-fixtures.ts refuses both, and an
   * un-destructured positional parameter, before execution). A step that
   * needs no fixtures at all writes `run({}, args)`, or, needing neither
   * fixtures nor args, `run()`. */
  run(
    fixtures: FixtureBag,
    args: z.infer<TArgs>,
  ): Promise<StepRunResult<TReturns>> | StepRunResult<TReturns>;
  claims?: never;
  observe?: never;
  poll?: never;
  events?: never;
  files?: never;
}

/** One count a claim step reads (docs/spec.md "Execution events"): the
 * earlier step whose execution events it counts, and the lines it
 * counts. `of` is a step, or a list of candidate steps of which exactly
 * one runs earlier in the scenario, as a `from` key's producers are. A
 * claim names the key as its actual. */
export interface EventsCount {
  readonly of: Step | readonly [Step, ...Step[]];
  readonly count: DeclaredEventSelection;
  /** The one service of the system whose lines to count, by its name in
   * the program's `services`. Without it the count counts every service's
   * lines, so "nothing was written" means nothing anywhere. */
  readonly service?: string;
}

/** What a `runCommand` process did to a path under its working
 * directory, as `observed.processes[].files` lists it: the record's own
 * words for a change. */
export type ChangeKind = FileChange["change"];

/** Every change, in the order a record lists them. */
export const FILE_CHANGES: readonly ChangeKind[] = ["added", "changed", "removed"];

/** One list of paths a claim step reads (docs/spec.md "Files an earlier
 * step changed"): the earlier step whose `runCommand` processes nukadoko
 * measured, which changes it takes (every one when `change` is left
 * out), and the directory the paths are in (the whole working directory
 * when `under` is left out). `of` is a step, or a list of candidate
 * steps of which exactly one runs earlier in the scenario, as a `from`
 * key's producers are. A claim names the key as its actual. */
export interface ChangedFiles {
  readonly of: Step | readonly [Step, ...Step[]];
  readonly change?: ChangeKind | readonly [ChangeKind, ...ChangeKind[]];
  readonly under?: string;
}

/** The changes `entry` selects, in the order a record lists them. */
export function selectedChanges(entry: Pick<ChangedFiles, "change">): readonly ChangeKind[] {
  if (entry.change === undefined) return FILE_CHANGES;
  const named: readonly ChangeKind[] = Array.isArray(entry.change) ? entry.change : [entry.change as ChangeKind];
  return FILE_CHANGES.filter((change) => named.includes(change));
}

/** `under` as the prefix every path inside it starts with. */
export function directoryOf(under: string): string {
  return under.endsWith("/") ? under : `${under}/`;
}

/** What `entry` selects, as a record's label names it after the step:
 * the changes, then ` under <dir>` (`added or changed under src/`).
 * Pure. */
export function describeChangedFiles(entry: Pick<ChangedFiles, "change" | "under">): string {
  const changes = selectedChanges(entry);
  const words = changes.length <= 2 ? changes.join(" or ") : `${changes.slice(0, -1).join(", ")}, or ${changes.at(-1)}`;
  return entry.under === undefined ? words : `${words} under ${directoryOf(entry.under)}`;
}

/** The candidate steps an `events` or `files` entry names, as a list. */
export function producersOf(entry: { readonly of: Step | readonly Step[] }): readonly Step[] {
  return Array.isArray(entry.of) ? (entry.of as readonly Step[]) : [entry.of as Step];
}

type HeadOfPath<P extends string> = P extends `${infer Head}.${string}` ? Head : P;

type ExpectedKeyOf<E> = E extends string
  ? E
  : E extends { readonly from: infer P extends string }
    ? HeadOfPath<P>
    : never;

type ItemExpectedKeys<I> = I extends { readonly expected: infer E } ? ExpectedKeyOf<E> : never;

type ObserveExpected<I> = I extends { readonly expected: { readonly observe: string } } ? true : never;

/** The args keys `observe` never receives (`observeWithheldKeys`): each
 * key a claim names as an expected value, and the key a claim's actual
 * starts with when the claim, or an item claim under its `each`, takes
 * its expected value from `observe`. A key `observe` itself returns is
 * not an args key, so leaving it out changes nothing. */
export type ClaimExpectedKeys<C> =
  | (C extends { readonly expected: infer E }
      ? ExpectedKeyOf<E>
      : C extends { readonly each: { readonly claims: readonly (infer I)[] } }
        ? ItemExpectedKeys<I> | (C extends { readonly each: { readonly where: readonly (infer W)[] } } ? ItemExpectedKeys<W> : never)
        : never)
  | (C extends { readonly actual: infer A extends string }
      ? [ObserveExpected<C> | (C extends { readonly each: { readonly claims: readonly (infer I)[] } } ? ObserveExpected<I> : never) | (C extends { readonly each: { readonly where: readonly (infer W)[] } } ? ObserveExpected<W> : never)] extends [never]
        ? never
        : HeadOfPath<A>
      : never);

/** What `observe` receives: every args key except the ones a claim names
 * as its expected value, so the code that reads the system cannot pick what
 * to read, or what to return, by the value it will be compared with. */
export type ObserveInputs<TArgs extends z.ZodTypeAny, TClaims extends readonly Claim[]> = Readonly<
  Omit<z.infer<TArgs>, ClaimExpectedKeys<TClaims[number]>>
>;

/** A step that judges: a Then (docs/spec.md "Claims"). It declares what it
 * compares instead of running code that compares. */
export interface ClaimStepDefinition<
  TArgs extends z.ZodTypeAny = z.ZodTypeAny,
  TFrom extends FromMap<TFrom, TArgs> = Record<string, never>,
  TClaims extends readonly Claim[] = readonly Claim[],
> extends StepDefinitionCommon<TArgs, TFrom> {
  /** Optional: `nuka steps` and `nuka describe` print the claims, which
   * say exactly what the step checks. */
  description?: string;
  /** What the step checks, judged in order; at least one. */
  claims: TClaims;
  /** Reads the system when no earlier step returned the value a claim
   * compares. Fixtures are named by destructuring, as for `run`. It
   * returns an object whose keys a claim's `actual` names: the thing
   * measured (a count, a text, a list), never a verdict. */
  observe?(
    fixtures: FixtureBag,
    inputs: ObserveInputs<TArgs, TClaims>,
  ): unknown;
  /** `{ timeout_ms }` re-runs `observe` until every claim holds on two
   * consecutive readings; `false` reads once. `nuka check` requires it to
   * be stated when `observe` names `page`, `context`, or `pageAs`.
   * `settled` names the state a reading cannot leave once it reaches it
   * (a heading, no busy element): two consecutive readings in that state
   * with a claim broken end the poll before its timeout. */
  poll?: ClaimPoll;
  /** Counts of an earlier step's execution events, by the key a claim's
   * actual names: nukadoko reads the lines the program wrote for that
   * step, waits until they are whole or the wait ends, and counts. */
  events?: Readonly<Record<string, EventsCount>>;
  /** Lists of the paths an earlier step's `runCommand` processes added,
   * changed, or removed, by the key a claim's actual names: nukadoko reads
   * them from that step's record, never from what its code returned. */
  files?: Readonly<Record<string, ChangedFiles>>;
  run?: never;
  returns?: never;
  mutates?: never;
  parts?: never;
  gives?: never;
  ends?: never;
}

/** Either definition `defineStep` takes. */
export type StepDefinitionInput<
  TArgs extends z.ZodTypeAny = z.ZodTypeAny,
  TReturns extends z.ZodTypeAny = z.ZodTypeAny,
  TFrom extends FromMap<TFrom, TArgs> = Record<string, never>,
> = RunStepDefinition<TArgs, TReturns, TFrom> | ClaimStepDefinition<TArgs, TFrom>;

/** What every step has, whether it runs or claims. */
export interface StepBase<TArgs extends z.ZodTypeAny, TReturns extends z.ZodTypeAny> {
  readonly patterns: readonly string[];
  readonly args: TArgs;
  readonly returns: TReturns;
  readonly mutates: boolean;
  /** Empty (`{}`) when the step declares no `from` at all — the same
   * "default fills the gap" convention `mutates`'s own `?? true` follows,
   * rather than `undefined` (`Step` always
   * has a `from`, never an optional one, so every reader can iterate it
   * unconditionally). */
  readonly from: StepFromMap;
  /** `undefined` when the step declares none, which is the common case: the
   * project's own `stepTimeout` is what applies then. Never resolved to a
   * number here: the config this step will run under is not known at
   * definition time, and a step object outlives any one run. */
  readonly timeout: number | undefined;
  /** Empty (`[]`) when the step declares no `parts` at all — the same
   * "default fills the gap" convention `from`'s own `{}` default already
   * follows (this file's own header on `Step.from`), so every reader can
   * iterate it unconditionally rather than checking for `undefined` first.
   * A part is always a step that runs: a claim step judges, and only a
   * Then line judges. */
  readonly parts: readonly RunStep[];
  /** What the step declared in `requires`, `gives`, and `ends`, each list
   * empty when it declared none. */
  readonly states: StepStates;
  readonly [STEP_BRAND]: true;
  /** Optional because a Step built by hand, not by `defineStep`, has none. */
  readonly [STEP_DECLARATION]?: StepDeclaration;
}

/** A step that acts. */
export interface RunStep<
  TArgs extends z.ZodTypeAny = z.ZodTypeAny,
  TReturns extends z.ZodTypeAny = z.ZodTypeAny,
> extends StepBase<TArgs, TReturns> {
  readonly description: string;
  readonly run: (
    fixtures: FixtureBag,
    args: z.infer<TArgs>,
  ) => Promise<StepRunResult<TReturns>> | StepRunResult<TReturns>;
  readonly claims?: undefined;
}

/** What `observe` is once stored: the runner hands it inputs without the
 * expected keys, whatever the declaration's own types were. */
export type ObserveFn = (fixtures: FixtureBag, inputs: Readonly<Record<string, unknown>>) => unknown;

/** A step that judges. `mutates` is `false` by construction: it has no
 * action, and `returns` is the empty default, so no later step cites it. */
export interface ClaimStep<TArgs extends z.ZodTypeAny = z.ZodTypeAny> extends StepBase<TArgs, DefaultReturns> {
  readonly description: string | undefined;
  readonly claims: readonly Claim[];
  readonly observe: ObserveFn | undefined;
  readonly poll: ClaimPoll | undefined;
  /** Empty (`{}`) when the step declares no `events`, the same default
   * `from` has. */
  readonly events: Readonly<Record<string, EventsCount>>;
  /** Empty (`{}`) when the step declares no `files`, the same default. */
  readonly files: Readonly<Record<string, ChangedFiles>>;
  readonly run?: undefined;
}

export type Step<
  TArgs extends z.ZodTypeAny = z.ZodTypeAny,
  TReturns extends z.ZodTypeAny = z.ZodTypeAny,
> = RunStep<TArgs, TReturns> | ClaimStep<TArgs>;

export function isClaimStep(step: Step): step is ClaimStep {
  return step.claims !== undefined;
}

const NO_FIXTURES = (): undefined => undefined;

/** The function whose first parameter names a step's fixtures: `run`, or
 * `observe`, or one that names none for a claim step without `observe`. */
export function fixtureSourceOf(step: Step): (...args: never[]) => unknown {
  return step.claims === undefined ? step.run : (step.observe ?? NO_FIXTURES);
}

/** What `defineStep` saw in a definition that the Step's own fields do not
 * show. `nuka check` reads it, because only `defineStep` receives the
 * object a step file wrote. */
export interface StepDeclaration {
  /** False when the definition has no `returns`, so `Step.returns` is the
   * default schema, which a reader cannot tell from one written by hand. */
  readonly declaresReturns: boolean;
  /** Keys of the definition that `defineStep` does not read, in the order
   * written. Excess-property checking is a `tsc` error only, and some
   * projects never typecheck their step files, so without this a leftover
   * or misspelled option would do nothing and nothing would say so. */
  readonly ignoredOptions: readonly string[];
}

// A Record over both definitions' own keys, so adding an option to either
// without listing it here fails to compile.
const STEP_OPTIONS: Record<keyof RunStepDefinition | keyof ClaimStepDefinition, true> = {
  pattern: true,
  patterns: true,
  description: true,
  args: true,
  returns: true,
  mutates: true,
  from: true,
  timeout: true,
  parts: true,
  run: true,
  claims: true,
  observe: true,
  poll: true,
  events: true,
  files: true,
  requires: true,
  gives: true,
  ends: true,
};

/** The options `defineStep` reads, in the order its reference lists them. */
export const STEP_OPTION_NAMES: readonly string[] = Object.keys(STEP_OPTIONS);

function ignoredOptions(definition: object): string[] {
  return Object.keys(definition).filter((key) => !Object.hasOwn(STEP_OPTIONS, key));
}

export function ignoredStepOptions(step: Step): readonly string[] {
  return step[STEP_DECLARATION]?.ignoredOptions ?? [];
}

/** True for a Step with no declaration, which then reads as one whose
 * schema was written by hand: a failure message claims less that way. */
export function declaresReturns(step: Step): boolean {
  return step[STEP_DECLARATION]?.declaresReturns ?? true;
}

/**
 * `pattern` and `patterns` are both optional aliases for the same list; when
 * both are given, `pattern` is treated as the first entry. Neither is
 * required — the spec allows a step to be CLI-only vocabulary.
 *
 * Typed against a `Pick`, not the bare `StepDefinitionInput` (all three type
 * parameters defaulted), on purpose: `from`'s own type parameter (`TFrom`)
 * makes the full interface's variance depend on it, so a caller passing a
 * `StepDefinitionInput<TArgs, TReturns, TFrom>` whose `TFrom` isn't exactly
 * the default `Record<string, never>` would otherwise fail to satisfy this
 * parameter's type even though this function never looks at `from`,
 * `args`, `returns`, or anything else generic at all.
 */
function resolvePatterns(definition: Pick<StepDefinitionInput, "pattern" | "patterns">): string[] {
  const fromPattern = definition.pattern ? [definition.pattern] : [];
  const fromPatterns = definition.patterns ?? [];
  return [...fromPattern, ...fromPatterns];
}

/** Largest delay `setTimeout` actually waits (src/timer/max-delay.ts). A
 * larger number, or a non-finite or non-positive one, is clamped to 1ms, so
 * a step would be recorded as timed out for a deadline that never ran. */
const MAX_STEP_TIMEOUT_MS = MAX_TIMER_DELAY_MS;

/** Thrown when `defineStep` is given a definition that is not the shape
 * docs/spec.md "Typed steps" describes. Named so a caller can tell it from
 * the TypeError that used to surface later, once check or the run had
 * already lost the definition. Discovery reports the throw as
 * `step-file-import-failed`, which is what names the file. */
export class InvalidStepDefinitionError extends Error {
  readonly code = "invalid-step-definition";
  constructor(message: string) {
    super(message);
    this.name = "InvalidStepDefinitionError";
  }
}

/** A zod 4 schema, the same install this package re-exports as `z`.
 * `safeParse` is what execution calls; `_zod.version.major` is what keeps
 * a plain object that happens to have a method of that name from passing. */
function isZodSchema(value: unknown): value is z.ZodTypeAny {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const schema = value as { safeParse?: unknown; _zod?: { version?: { major?: unknown } } };
  return typeof schema.safeParse === "function" && schema._zod?.version?.major === 4;
}

// Typed against the fields this function reads, not `StepDefinitionInput`.
// `from`'s type parameter makes the full interface's variance depend on it
// (the same reason `resolvePatterns` takes a `Pick`), so a real `defineStep`
// call whose `from` is not the default would fail to type-check here even
// though this function never looks at `from`.
interface DefinitionFields {
  pattern?: unknown;
  patterns?: unknown;
  args: unknown;
  returns?: unknown;
  run?: unknown;
  timeout?: unknown;
  parts?: unknown;
  mutates?: unknown;
  from?: unknown;
  claims?: unknown;
  observe?: unknown;
  poll?: unknown;
  events?: unknown;
  files?: unknown;
  requires?: unknown;
  gives?: unknown;
  ends?: unknown;
}

function validateStepDefinition(definition: DefinitionFields): void {
  if (definition.pattern !== undefined && typeof definition.pattern !== "string") {
    throw new InvalidStepDefinitionError(
      "defineStep pattern must be a string. Pass several wordings as patterns, an array of strings.",
    );
  }
  if (definition.patterns !== undefined) {
    const patterns = definition.patterns;
    if (!Array.isArray(patterns) || patterns.some((pattern) => typeof pattern !== "string")) {
      throw new InvalidStepDefinitionError("defineStep patterns must be an array of strings.");
    }
  }
  if (!isZodSchema(definition.args)) {
    throw new InvalidStepDefinitionError(
      "defineStep args must be a zod schema. A missing or plain value is read later as if it were one, which aborts nuka check with a TypeError.",
    );
  }
  if (definition.timeout !== undefined && !isHonoredStepTimeout(definition.timeout)) {
    throw new InvalidStepDefinitionError(
      `defineStep timeout must be a finite number of milliseconds greater than 0 and at most ${MAX_STEP_TIMEOUT_MS}. ` +
        `${String(definition.timeout)} is not a deadline Node's timer will keep: a non-finite, non-positive, or larger delay is clamped to 1ms.`,
    );
  }
  if (definition.claims !== undefined) {
    validateClaimStepDefinition(definition);
    return;
  }
  for (const option of ["observe", "poll", "events", "files"] as const) {
    if (definition[option] !== undefined) {
      throw new InvalidStepDefinitionError(
        `defineStep ${option} belongs to a claim step, and this definition has no claims. A step that acts uses run; a step that judges declares claims.`,
      );
    }
  }
  if (definition.returns !== undefined && !isZodSchema(definition.returns)) {
    throw new InvalidStepDefinitionError(
      "defineStep returns must be a zod schema, or omitted for a step that returns nothing. A plain value is only noticed after the step body has already run.",
    );
  }
  if (typeof definition.run !== "function") {
    throw new InvalidStepDefinitionError(
      "defineStep run must be a function. nukadoko reads fixture names from that function's source text and then calls it. A Then step declares claims instead.",
    );
  }
  if (definition.parts !== undefined) {
    const parts = definition.parts;
    if (!Array.isArray(parts) || parts.some((part) => !isDefinedStep(part))) {
      throw new InvalidStepDefinitionError(
        "defineStep parts must be an array of steps, each produced by defineStep.",
      );
    }
    if (parts.some((part) => isClaimStep(part))) {
      throw new InvalidStepDefinitionError(
        "defineStep parts must be steps that run. A claim step judges, and only a Then line judges.",
      );
    }
  }
}

// What a claim step must not declare, and why: each is a part of acting.
const RUN_ONLY_OPTIONS = {
  run: "a step either acts (run) or judges (claims), never both",
  returns: "a claim step returns nothing a later step cites",
  mutates: "a claim step is mutates: false by construction, since it has no action",
  parts: "a claim step has no run body to call parts from",
  gives: "a claim step has no action, so it leaves no state; it may require one",
  ends: "a claim step has no action, so it leaves no state; it may require one",
} as const;

/** The keys the patterns capture. A pattern that does not scan names none
 * here; `nuka check` reports it as a pattern error. */
function patternCaptureKeys(patterns: readonly string[]): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const pattern of patterns) {
    try {
      for (const capture of stripCaptureNames(pattern).captures) keys.add(capture.key);
    } catch {
      // Reported by the pattern checks.
    }
  }
  return keys;
}

function validateClaimStepDefinition(definition: DefinitionFields): void {
  for (const [option, reason] of Object.entries(RUN_ONLY_OPTIONS)) {
    if (definition[option as keyof typeof RUN_ONLY_OPTIONS] !== undefined) {
      throw new InvalidStepDefinitionError(`defineStep ${option} is not an option of a claim step: ${reason}.`);
    }
  }
  if (definition.observe !== undefined && typeof definition.observe !== "function") {
    throw new InvalidStepDefinitionError(
      "defineStep observe must be a function. nukadoko reads fixture names from that function's source text and then calls it.",
    );
  }
  const eventsRefusal = eventsProblem(definition.events) ?? filesProblem(definition.files);
  if (eventsRefusal !== null) {
    throw new InvalidStepDefinitionError(`defineStep ${eventsRefusal}.`);
  }
  const patterns = resolvePatterns(definition as Pick<StepDefinitionInput, "pattern" | "patterns">);
  const shape = asObjectShape(definition.args as z.ZodTypeAny);
  const fromKeys =
    typeof definition.from === "object" && definition.from !== null ? Object.keys(definition.from) : [];
  const claimShape: ClaimStepShape = {
    patterns,
    argsKeys: shape === undefined ? null : new Set(Object.keys(shape)),
    requiredArgsKeys:
      shape === undefined ? null : new Set(Object.entries(shape).filter(([, field]) => isRequiredField(field)).map(([key]) => key)),
    fromKeys: new Set(fromKeys),
    captureKeys: patternCaptureKeys(patterns),
    hasObserve: definition.observe !== undefined,
    rewrittenArgs: new Map(
      Object.entries(shape ?? {}).flatMap(([key, field]) => {
        const rewrite = schemaRewrite(field);
        return rewrite === null ? [] : [[key, rewrite] as const];
      }),
    ),
    argsRewrite: argsSchemaRewrite(definition.args as z.ZodTypeAny),
    stringArgs: shape === undefined ? null : new Set(Object.entries(shape).filter(([, field]) => isPlainString(field)).map(([key]) => key)),
    events: eventsShapeOf(definition.events),
    files: filesKeysOf(definition.files),
  };
  const problem =
    claimsProblem(definition.claims, claimShape) ?? pollProblem(definition.poll, definition.claims as readonly Claim[], claimShape, MAX_STEP_TIMEOUT_MS);
  if (problem !== null) {
    throw new InvalidStepDefinitionError(`defineStep ${problem}.`);
  }
}

const EVENTS_ENTRY_KEYS: readonly string[] = ["of", "count", "service"];

// The characters a service's name takes in a program
// (src/config/program-schema.ts's own pattern). Written again here: the
// step contract sits under the config layer, so it checks the shape of a
// name rather than reading the config's own rule. Whether the program has
// a service of that name is `nuka check`'s and the run's
// (`events-service-unknown`).
const SERVICE_NAME = /^[a-z0-9_-]+$/;

/** Why `events` is not an object of counts the run can read, or `null`:
 * each key one word a claim's actual can name, each entry `{ of, count }`
 * with `of` a step `defineStep` returned or a list of distinct ones, and
 * `count` a selection the format can judge (`selectionProblems`). */
function eventsProblem(events: unknown): string | null {
  if (events === undefined) return null;
  if (typeof events !== "object" || events === null || Array.isArray(events)) {
    return "events must be an object whose keys name counts, each { of, count }";
  }
  for (const [key, entry] of Object.entries(events)) {
    if (pathSegments(key)?.length !== 1) {
      return `events key ${JSON.stringify(key)} is not one key a claim's actual can name; name it with one word and no dot`;
    }
    if (typeof entry !== "object" || entry === null || Array.isArray(entry) || isDefinedStep(entry)) {
      return `events.${key} must be an object with of, the step whose events it counts, and count, the lines it counts`;
    }
    const unknown = Object.keys(entry).find((name) => !EVENTS_ENTRY_KEYS.includes(name));
    if (unknown !== undefined) return `events.${key} has the key "${unknown}", which an events entry does not have. It has ${EVENTS_ENTRY_KEYS.join(", ")}`;
    const of = (entry as { of?: unknown }).of;
    const candidates = Array.isArray(of) ? of : [of];
    if (candidates.length === 0 || !candidates.every((candidate) => isDefinedStep(candidate))) {
      return `events.${key}.of must be a step defineStep returned, or a non-empty list of them; import the step whose events it counts`;
    }
    if (new Set(candidates).size !== candidates.length) return `events.${key}.of names one step twice`;
    const service = (entry as { service?: unknown }).service;
    if (service !== undefined && (typeof service !== "string" || !SERVICE_NAME.test(service))) {
      return `events.${key}.service must be the name of a service of the program: lowercase letters, digits, "_", or "-"`;
    }
    const problems = selectionProblems((entry as { count?: unknown }).count, `events.${key}.count`);
    if (problems.length > 0) return problems.join("; ");
  }
  return null;
}

const FILES_ENTRY_KEYS: readonly string[] = ["of", "change", "under"];

// A walk never enters these, so a list under one is empty on every line.
const UNWALKED_NAMES: ReadonlySet<string> = new Set(["node_modules", ".git"]);

/** Why `files` is not an object of lists the run can read, or `null`:
 * each key one word a claim's actual can name, each entry `{ of, change?,
 * under? }` with `of` a step `defineStep` returned or a list of distinct
 * ones, `change` one of the changes a record lists or a list of distinct
 * ones, and `under` a directory relative to the working directory, written
 * with `/`, that a walk enters. */
function filesProblem(files: unknown): string | null {
  if (files === undefined) return null;
  if (typeof files !== "object" || files === null || Array.isArray(files)) {
    return "files must be an object whose keys name lists of paths, each { of, change?, under? }";
  }
  for (const [key, entry] of Object.entries(files)) {
    if (pathSegments(key)?.length !== 1) {
      return `files key ${JSON.stringify(key)} is not one key a claim's actual can name; name it with one word and no dot`;
    }
    if (typeof entry !== "object" || entry === null || Array.isArray(entry) || isDefinedStep(entry)) {
      return `files.${key} must be an object with of, the step whose commands changed the files`;
    }
    const unknown = Object.keys(entry).find((name) => !FILES_ENTRY_KEYS.includes(name));
    if (unknown !== undefined) return `files.${key} has the key "${unknown}", which a files entry does not have. It has ${FILES_ENTRY_KEYS.join(", ")}`;
    const { of, change, under } = entry as { of?: unknown; change?: unknown; under?: unknown };
    const candidates = Array.isArray(of) ? of : [of];
    if (candidates.length === 0 || !candidates.every((candidate) => isDefinedStep(candidate))) {
      return `files.${key}.of must be a step defineStep returned, or a non-empty list of them; import the step whose commands changed the files`;
    }
    if (new Set(candidates).size !== candidates.length) return `files.${key}.of names one step twice`;
    if (change !== undefined) {
      const changes = Array.isArray(change) ? change : [change];
      if (changes.length === 0 || !changes.every((value) => (FILE_CHANGES as readonly unknown[]).includes(value))) {
        return `files.${key}.change must be one of ${FILE_CHANGES.join(", ")}, or a non-empty list of them; leave it out for every change`;
      }
      if (new Set(changes).size !== changes.length) return `files.${key}.change names one change twice`;
    }
    if (under !== undefined) {
      const problem = underProblem(under);
      if (problem !== null) return `files.${key}.under ${problem}`;
    }
  }
  return null;
}

/** Why `under` names no directory a walk lists paths in, or `null`. A
 * record's paths are relative and `/`-separated, so an absolute path, a
 * backslash, or a `.` or `..` segment matches none of them, and a list
 * under `node_modules` or `.git` is empty whatever the command did. */
function underProblem(under: unknown): string | null {
  if (typeof under !== "string") return `must be a directory relative to the command's working directory, such as "src/"; got ${typeof under}`;
  const segments = under.replace(/\/$/, "").split("/");
  if (under.startsWith("/") || under.includes("\\") || segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    return `is ${JSON.stringify(under)}, and a record lists each path relative to the command's working directory, with / between its parts, so no path is under it. Name the directory that way, such as "src/"`;
  }
  const unwalked = segments.find((segment) => UNWALKED_NAMES.has(segment));
  if (unwalked !== undefined) {
    return `is ${JSON.stringify(under)}, inside a ${unwalked} directory, which runCommand does not walk, so the list is empty whatever the command did`;
  }
  return null;
}

/** The keys of a `files` declaration, read as far as it is an object. */
function filesKeysOf(files: unknown): ReadonlySet<string> {
  return typeof files === "object" && files !== null && !Array.isArray(files) ? new Set(Object.keys(files)) : new Set();
}

function isHonoredStepTimeout(timeout: unknown): timeout is number {
  return typeof timeout === "number" && Number.isFinite(timeout) && timeout > 0 && timeout <= MAX_STEP_TIMEOUT_MS;
}

// The claim overload comes first: TypeScript reports a call that matches
// neither against the last one, and most steps run.
/** Defines a step that judges: its `claims` say what it compares
 * (docs/spec.md "Claims"). */
export function defineStep<
  TArgs extends z.ZodTypeAny,
  const TFrom extends FromMap<TFrom, TArgs> = Record<string, never>,
  const TClaims extends readonly Claim[] = readonly Claim[],
>(definition: ClaimStepDefinition<TArgs, TFrom, TClaims>): ClaimStep<TArgs>;
/** Defines a step that acts: `run` does the work, and its result is what
 * a later step's `from` reads. */
export function defineStep<
  TArgs extends z.ZodTypeAny,
  TReturns extends z.ZodTypeAny = DefaultReturns,
  const TFrom extends FromMap<TFrom, TArgs> = Record<string, never>,
>(definition: RunStepDefinition<TArgs, TReturns, TFrom>): RunStep<TArgs, TReturns>;
export function defineStep(input: StepDefinitionInput): Step {
  const definition = copiedDefinition(input);
  validateStepDefinition(definition);
  const shape = asObjectShape(definition.args);
  const states = readStates(definition, shape === undefined ? null : new Set(Object.keys(shape)));
  if ("problem" in states) {
    throw new InvalidStepDefinitionError(`defineStep ${states.problem}.`);
  }
  const common = {
    patterns: Object.freeze(resolvePatterns(definition)) as string[],
    args: definition.args,
    // Cast is the one place `TFrom`'s validated-literal type (checked against
    // this exact step's `args`) gets widened to `Step.from`'s own loose,
    // uniform runtime shape (`StepFromMap`, this file's own header) — safe
    // because `FromMap`'s validation already guarantees every entry actually
    // is a `readonly [Step, string]` tuple; a rejected entry never compiles
    // to begin with.
    from: (definition.from ?? {}) as StepFromMap,
    timeout: definition.timeout,
    states: states.states,
    [STEP_BRAND]: true as const,
  };
  if (definition.claims !== undefined) {
    return defined({
      ...common,
      description: definition.description,
      returns: defaultReturns(),
      mutates: false,
      parts: [],
      claims: definition.claims,
      observe: definition.observe as ObserveFn | undefined,
      poll: definition.poll,
      events: (definition.events ?? Object.freeze({})) as Readonly<Record<string, EventsCount>>,
      files: (definition.files ?? Object.freeze({})) as Readonly<Record<string, ChangedFiles>>,
      [STEP_DECLARATION]: { declaresReturns: false, ignoredOptions: ignoredOptions(definition) },
    });
  }
  return defined({
    ...common,
    description: definition.description,
    // An omitted `returns` is the default schema, which is what
    // `TReturns` falls back to when there is no `returns` to infer it from.
    returns: definition.returns ?? defaultReturns(),
    mutates: definition.mutates ?? true,
    parts: definition.parts ?? [],
    run: definition.run,
    [STEP_DECLARATION]: {
      declaresReturns: definition.returns !== undefined,
      ignoredOptions: ignoredOptions(definition),
    },
  });
}

// --- what defineStep validated ---
//
// defineStep validates a definition once, and discovery runs what it
// returned. A step file could otherwise export a copy with other claims
// (`{ ...step, claims }`), change a claim after the call, or answer a
// second read differently through a getter or a Proxy, and run claims
// nothing ever validated. So defineStep reads the definition once, into a
// copy frozen at every level that the step file holds no reference into
// (`copiedDefinition`), validates that copy, and returns a frozen step
// built from it. Every step defineStep returns is kept in one WeakSet;
// discovery accepts a default export only when it is in the set.
// The set lives on globalThis under a registry symbol because step files
// load in a module graph of their own (brand.ts says why), so a set local
// to this module would be a different set in each graph.

const DEFINED_KEY = Symbol.for("nukadoko.step.defined");

function definedSteps(): WeakSet<object> {
  const holder = globalThis as { [DEFINED_KEY]?: WeakSet<object> };
  holder[DEFINED_KEY] ??= new WeakSet<object>();
  return holder[DEFINED_KEY];
}

/** The fields of a definition that hold data a step file could change or
 * answer differently on a second read: each is copied once, frozen at
 * every level, and the copy is what defineStep validates and returns. */
const COPIED_FIELDS = ["pattern", "patterns", "claims", "from", "parts", "poll", "events", "files", "requires", "gives", "ends"] as const;

/** Where a definition field names another step, by the keys below the
 * field: `parts[i]`, in `events` and `files` the `of` of an entry,
 * `events[key].of` or `events[key].of[i]`, and `events[key]` itself, so a
 * step written there in place of `{ of, count }` is named in
 * eventsProblem's words (filesProblem's for `files`);
 * and in `from` the step of a `[step, "key"]`
 * tuple, `from[key][0]` or, in a list of candidates, `from[key][i][0]`.
 * `from[key]` itself is one too: a step written there instead of a tuple
 * is kept, so validate-from.ts names that mistake in its own words. */
function isStepPlace(field: string, at: readonly string[]): boolean {
  if (field === "parts") return at.length === 1;
  if (field === "events" || field === "files") return at.length === 1 || ((at.length === 2 || at.length === 3) && at[1] === "of");
  if (field !== "from") return false;
  return at.length === 1 || ((at.length === 2 || at.length === 3) && at[at.length - 1] === "0");
}

/** What `frozenCopy` keeps by reference in `field`: a step `defineStep`
 * returned, at a place that names a step. A step is frozen and in the
 * defined-step set, so holding it changes nothing a claim reads. An object
 * that only carries the step brand is copied like any other, wherever it
 * sits: the brand is a `Symbol.for` key any file can write, and an object
 * kept by reference is one the step file can still change. */
function keepStep(field: string): Keep {
  return (value, at) => isStepPlace(field, at) && isDefinedStep(value);
}

/**
 * `input` read once: each own field taken by its descriptor, so a getter on
 * the definition never runs, and each data field replaced by a frozen
 * copy (`frozenCopy`), so what is validated is what runs and nothing the
 * step file still holds reaches it. The step file's own objects are frozen
 * too, so a write to one after the call throws instead of doing nothing.
 * Functions, and the steps in `from` and `parts` (`keepStep`), are kept
 * by reference. Throws `InvalidStepDefinitionError` naming the path of a
 * getter, a setter, a Proxy, an object of a class, or a hole in an array.
 */
function copiedDefinition(input: StepDefinitionInput): StepDefinitionInput {
  const refused = (path: string, problem: string): never => {
    throw new InvalidStepDefinitionError(
      `defineStep ${path} ${problem}. defineStep validates one frozen copy of the definition and the run reads only that copy, so the definition has to be plain data that can be copied without running code of its own.`,
    );
  };
  if (typeof input !== "object" || input === null) return input;
  if (types.isProxy(input)) refused("was given a Proxy as its definition, which", "is not plain data");
  const fields: Record<string, unknown> = {};
  for (const key of Object.keys(input)) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key)!;
    if (!("value" in descriptor)) refused(key, "is a getter or a setter");
    fields[key] = descriptor.value;
  }
  for (const key of COPIED_FIELDS) {
    if (!(key in fields)) continue;
    const copied = frozenCopy(fields[key], key, keepStep(key));
    if ("refused" in copied) refused(copied.refused.path, copied.refused.problem);
    else {
      freezeInPlace(fields[key], keepStep(key));
      fields[key] = copied.value;
    }
  }
  return fields as unknown as StepDefinitionInput;
}

function defined<T extends Step>(step: T): T {
  // `from` and `parts` are the frozen copies when the definition had
  // them; these freeze the empty defaults a step gets otherwise. The steps
  // they hold are frozen by their own defineStep call.
  Object.freeze(step.from);
  Object.freeze(step.parts);
  const frozen = Object.freeze(step);
  definedSteps().add(frozen);
  return frozen;
}

/** True when `value` is a step exactly as defineStep returned it, not a
 * copy of one. Discovery runs only such steps. */
export function isDefinedStep(value: unknown): value is Step {
  return typeof value === "object" && value !== null && definedSteps().has(value);
}

/**
 * True when `value` is a `Step` produced by `defineStep` — including one
 * produced in a different module realm (see brand.ts for why the brand
 * survives that boundary). Used by discovery to tell steps apart from other
 * default exports (shared helpers) without assuming anything about their
 * shape beyond the brand.
 */
export function isStep(value: unknown): value is Step {
  return (
    typeof value === "object" &&
    value !== null &&
    STEP_BRAND in value &&
    (value as Record<PropertyKey, unknown>)[STEP_BRAND] === true
  );
}
