// Responsibility: the public "nukadoko" package entry point — the surface a
// step file or nukadoko.config.ts imports from. CLI
// wiring, discovery, and config loading are implementation details of this
// package's own `cli.ts`, not re-exported here.

export type { NukadokoConfig, NukadokoConfigInput } from "./config/schema.js";
export { defineConfig } from "./config/define-config.js";
export type { ProgramInput, ProgramService, ProgramSystem, ProgramSystemPlace, StepsReach } from "./config/program-schema.js";
// The shape of what a system's `setup` gives back: empty here, and a
// project declares its own fields with `declare module "nukadoko"`, so one
// place says what the system made and every step that reads it is checked
// against that. `JsonValue` is the whole of what such a value may be.
export type { SetupResult } from "./step/context.js";
export type { JsonValue } from "./record/types.js";
export { ConfigError } from "./config/errors.js";
export type { FixtureBag, ReplaceableFixtures, Scratch, StepFixtures } from "./step/context.js";
export {
  ContextOptionsConflictError,
  InvalidContextNameError,
  InvalidScratchPrefixError,
  MissingEnvError,
  SetupResultMissingError,
  UnknownServiceError,
} from "./context/errors.js";
// Thrown instead of starting a process, in a system whose program declares
// `stepsReach: "url"` (docs/spec.md "Steps reach").
export { CommandRefusedError } from "./context/steps-reach.js";
export { defineFixtures } from "./fixture/define-fixtures.js";
export type {
  FixtureDefinition,
  FixtureDeps,
  FixtureFn,
  FixtureOptions,
  FixtureOutcome,
  UseFn,
} from "./step/fixture-types.js";
// `poll` itself is not exported: it moved onto `ctx.poll` — see
// src/step/context.ts's own header for why a runnable `poll`
// stayed importable for exactly as long as it recorded nothing.
export { InvalidPollOptionsError, PollTimeoutError } from "./context/poll.js";
export type { PollOptions } from "./step/context.js";
export type {
  ActionEntry,
  ArgOrigin,
  ConsoleErrorEntry,
  FailedRequestEntry,
  FileChange,
  FixtureScope,
  FixtureUsageEntry,
  HttpOmittedCounts,
  KeptText,
  McpCallLine,
  ObservedCounts,
  PageErrorEntry,
  PageEventsSnapshot,
  PageEventsTruncated,
  ProgramLogSlice,
  UnmeasuredEntry,
  UsedEntry,
  UsedEntryWithResult,
  WebSocketLine,
} from "./record/types.js";
export { runCommand } from "./context/run-command.js";
// A value the program issued at run time, such as an access token, joins
// the run's secrets from this call on (docs/spec.md "Environments and
// secrets").
export { secret } from "./context/secret.js";
export { measureMcp } from "./context/measure-mcp.js";
export type { McpTransport } from "./context/measure-mcp.js";
export type { RunCommandOptions, RunCommandResult } from "./context/run-command.js";
export type { DeclaredLabel, DeclaredLink, DeclaredParameter, DeclaredSnapshot } from "./compat/declared.js";
export type {
  CallEntry,
  EnvValue,
  ErrorKind,
  EvidenceAttachmentEntry,
  EvidenceMeta,
  NamedTraceEntry,
  PollRecord,
  ProcessEntry,
  ProcessEnv,
  ProcessFiles,
  ScreenshotEntry,
  SectionEntry,
  StepRecord,
  StepRecordBase,
  StepRecordFailed,
  StepRecordPassed,
} from "./record/types.js";
export type {
  ClaimComparisonRecord,
  ClaimCompare,
  ClaimEachRecord,
  ClaimItemRecord,
  ClaimOutcome,
  ClaimRecord,
  ClaimView,
  MeasuredChannel,
} from "./record/types.js";
export type {
  ClaimStep,
  ClaimStepDefinition,
  DefaultReturns,
  FromCandidate,
  FromMap,
  ObserveInputs,
  RunStep,
  RunStepDefinition,
  Step,
  StepBase,
  StepDefinitionCommon,
  StepDefinitionInput,
  StepRunResult,
} from "./step/define-step.js";
export type { Claim, ClaimExpected, ClaimLiteral, ClaimPoll, ComparisonClaim, EachClaim, ItemClaim, SettledCompare, SettledCondition } from "./step/claims.js";
// What a claim step's `events` declares, and what its record holds of each
// reading: a step file names the selection, and a reader of a record the
// range, the gaps, and the lines that may match.
export type { EventsCount } from "./step/define-step.js";
// What a claim step's `files` declares: the step whose commands changed
// the files, and which changes and directory the list holds.
export type { ChangeKind, ChangedFiles } from "./step/define-step.js";
// What a step's `requires`, `gives`, and `ends` entries are: a state's
// name, or its name and the args key that tells its holders apart.
export type { StateRef } from "./step/states.js";
export type { DeclaredEventSelection, EventSelection, SentenceValue } from "./execution-events/selection.js";
export type { CountCompare, CountRange } from "./execution-events/count.js";
export type { CountedGroup } from "./execution-events/counted.js";
export type { EventsGap, GapWord, MaybeCounts } from "./execution-events/tally.js";
export type { EventsProducerRecord, EventsReadRecord, EventsSlice } from "./record/types.js";
export { defineStep, InvalidStepDefinitionError } from "./step/define-step.js";
// `z` itself, not merely its type: `vocabulary.ts` calls
// `z.toJSONSchema(entry.step.args)` and `strict-args.ts` reads a schema's
// own `.type` property to decide whether to strictify it, both against
// this package's own zod install. A step file that imported a separate
// `zod` install would hand those two call sites an object neither one
// recognizes, so the same copy has to reach both sides. Re-exporting it
// also means a step file needs no dependency of its own to write
// `z.object(...)`: a package manager that does not hoist a dependency's
// own dependencies to a project's top level (unlike npm's default layout)
// would otherwise fail to resolve a bare `import { z } from "zod"` in a
// step file at all.
export { z } from "zod";
