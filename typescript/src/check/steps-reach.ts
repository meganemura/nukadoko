import type { LoadedProgram } from "../config/load-program.js";
import type { NukadokoConfig } from "../config/schema.js";
import type { Vocabulary } from "../discover/discover-steps.js";
import { systemsToStart } from "../environment/resolve-environment.js";
import { closeFixtureNames, type FixtureGraph } from "../fixture/graph.js";
import { fixtureSourceOf } from "../step/define-step.js";
import { fixtureFnOf } from "../step/fixture-types.js";
import { stepFixtureNames } from "../step/step-fixture-names.js";
import type { BoundStepLine } from "./feature-check.js";
import type { CheckIssue } from "./types.js";
import { codeOnly } from "./unseeded-random.js";

// Responsibility: the two `nuka check` findings about how far the code
// that runs with the scenarios reaches into the program (docs/spec.md
// "Steps reach"): `setup-result-missing`, where a step demands a value no
// `setup` makes, and `steps-reach-command`, where a body calls
// `runCommand` in a system that refuses it.
//
// Both are judged for the systems a `nuka run` with the same `--env` flags
// would start, and only for steps a selected feature line binds: a step
// nothing runs stops no run.
//
// `setup-result-missing` is an error, because destructuring is a
// declaration rather than a branch: a bag that names `setupResult` builds
// it every time the step runs, so in a system whose program declares no
// `setup` the step can only throw. The bag is closed with
// `closeFixtureNames`, the function the resolver uses, so a project
// fixture that reads `setupResult` for its step is judged with it.
//
// `steps-reach-command` is a note, because the body's text says only that
// the call is written, never that it is reached: a branch, or a system the
// project does not select, may leave it alone. The run refuses the call
// itself (`command-refused`), which is what catches a call made through a
// helper, where the body's text names nothing. A job that must not ship
// such a call runs `nuka check --fail-on steps-reach-command`.
//
// A call is named only where the file imports `runCommand` from
// `nukadoko` under that name: a project's own function of the same name
// is not the helper, and reporting it would teach a reader to ignore the
// note. A compat step's function is read the same way, since a compat
// file imports the helper the same way a typed step file does.

/** A `runCommand` import from this package, under that name: `import {
 * runCommand } from "nukadoko"`, with or without other names, over one
 * line or several, and with either quote. The import is read from the
 * file as written, since the module specifier is a string and the
 * comment-free text has no strings left; `import` has to open its own
 * line, so a commented-out import is not one. A renamed import
 * (`runCommand as run`) is not named: the body would then call `run(`,
 * which this check does not read. Pure. */
const IMPORTS_RUN_COMMAND = /^[ \t]*import\s[^;]*\brunCommand\b[^;]*from\s*["']nukadoko["']/m;
const CALLS_RUN_COMMAND = /\brunCommand\s*\(/;

/** Whether `file` imports `runCommand` from `nukadoko` and `body` calls
 * it, the body read with comments and string contents removed, so a
 * mention in a comment or a message is not a call. Pure. */
export function bodyCallsRunCommand(file: string, body: string): boolean {
  return IMPORTS_RUN_COMMAND.test(file) && CALLS_RUN_COMMAND.test(codeOnly(body));
}

function sourceText(fn: unknown): string {
  try {
    return typeof fn === "function" ? Function.prototype.toString.call(fn) : "";
  } catch {
    return "";
  }
}

/** The builtins a bound typed step's bag builds, its project fixtures
 * included. `[]` when the bag cannot be read: an unknown name or a cycle
 * is its own finding, and guessing past it would report a second one
 * about a bag that never builds. */
function builtinsOf(step: unknown, graph: FixtureGraph): readonly string[] {
  try {
    return closeFixtureNames([...stepFixtureNames(step as Parameters<typeof stepFixtureNames>[0])], graph).builtinNames;
  } catch {
    return [];
  }
}

export interface StepsReachInput {
  readonly boundSteps: readonly BoundStepLine[];
  readonly vocabulary: Vocabulary;
  readonly graph: FixtureGraph;
  readonly fixtures: NukadokoConfig["fixtures"];
  readonly program: LoadedProgram | null;
  /** The `--env` names the run was given, empty for its own selection. */
  readonly envs: readonly string[];
  /** The config file, where a fixture of the project is written. */
  readonly configFile: string;
  /** The text of a step file, by the path the vocabulary names, and of
   * the config file: `""` for one that cannot be read, which reports
   * nothing. */
  readonly readSource: (filePath: string) => string;
}

/** One `setup-result-missing` error per bound step whose bag builds
 * `setupResult` in a system whose program declares no `setup`, and one
 * `steps-reach-command` note per bound step or project fixture whose body
 * calls `runCommand` where a system declares `stepsReach: "url"`. Each
 * step is named once, at its first line: the cause and the fix are the
 * step's, and every further line would repeat them. */
export function findStepsReachIssues(input: StepsReachInput): { readonly errors: CheckIssue[]; readonly notes: CheckIssue[] } {
  const errors: CheckIssue[] = [];
  const notes: CheckIssue[] = [];
  const { program } = input;
  if (program === null) return { errors, notes };
  const systems = systemsToStart(program.program, input.envs);
  const withoutSetup = systems.filter((system) => system.recipe.setup === undefined).map((system) => system.name);
  const urlOnly = systems.filter((system) => system.recipe.stepsReach === "url").map((system) => system.name);
  if (withoutSetup.length === 0 && urlOnly.length === 0) return { errors, notes };

  const reportedMissing = new Set<string>();
  const reportedCommand = new Set<string>();
  const sources = new Map<string, string>();
  const sourceOf = (filePath: string): string => {
    if (!sources.has(filePath)) sources.set(filePath, input.readSource(filePath));
    return sources.get(filePath)!;
  };

  for (const bound of input.boundSteps) {
    const entry = input.vocabulary.get(bound.stepName);
    if (entry === undefined) continue;
    const at = { file: bound.file, ...(bound.line === undefined ? {} : { line: bound.line }), step: bound.stepName };
    if (entry.kind === "typed" && withoutSetup.length > 0 && !reportedMissing.has(bound.stepName)) {
      if (builtinsOf(entry.step, input.graph).includes("setupResult")) {
        reportedMissing.add(bound.stepName);
        errors.push({
          code: "setup-result-missing",
          ...at,
          message:
            `step ${JSON.stringify(bound.stepName)}, or a fixture it needs, destructures setupResult, and ${namedSystems(withoutSetup)} ` +
            "declares no setup, so nothing makes a value for it: reading it throws there, every time",
          fix: `Write setup in the program in ${program.fileName} for ${namedSystems(withoutSetup)} and return what the steps read, such as { tenant }, or stop the step and its fixtures destructuring setupResult.`,
        });
      }
    }
    if (urlOnly.length === 0 || reportedCommand.has(bound.stepName)) continue;
    const body = entry.kind === "typed" ? sourceText(fixtureSourceOf(entry.step)) : sourceText(entry.compat.fn);
    if (!bodyCallsRunCommand(sourceOf(entry.filePath), body)) continue;
    reportedCommand.add(bound.stepName);
    notes.push({
      code: "steps-reach-command",
      ...at,
      message: commandMessage(`the body of step ${JSON.stringify(bound.stepName)}`, urlOnly),
      fix: COMMAND_FIX,
    });
  }

  if (urlOnly.length > 0) {
    // A project fixture is judged when a bound step needs it: its own
    // text says nothing about which systems would build it.
    const needed = new Set(
      input.boundSteps.flatMap((bound) => {
        const entry = input.vocabulary.get(bound.stepName);
        if (entry?.kind !== "typed") return [];
        try {
          return closeFixtureNames([...stepFixtureNames(entry.step)], input.graph).userOrder;
        } catch {
          return [];
        }
      }),
    );
    const configSource = sourceOf(input.configFile);
    for (const name of needed) {
      const definition = Object.hasOwn(input.fixtures, name) ? input.fixtures[name] : undefined;
      if (definition === undefined) continue;
      if (!bodyCallsRunCommand(configSource, sourceText(fixtureFnOf(definition)))) continue;
      notes.push({
        code: "steps-reach-command",
        file: input.configFile,
        fixture: name,
        message: commandMessage(`the body of fixture ${JSON.stringify(name)}`, urlOnly),
        fix: COMMAND_FIX,
      });
    }
  }
  return { errors, notes };
}

const COMMAND_FIX =
  "Send the request to the service's URL instead (baseURL, or services.<name>.url), such as its test API, and create and read the state the scenario needs through that API.";

function commandMessage(subject: string, systems: readonly string[]): string {
  return (
    `${subject} calls runCommand, which starts a process, and ${namedSystems(systems)} declares stepsReach: "url", ` +
    "so that system refuses the call and the cell is broke (command-refused)"
  );
}

/** The systems a finding names: `system staging-on`, or every one of them. */
function namedSystems(names: readonly string[]): string {
  return names.length === 1 ? `system ${names[0]}` : `systems ${names.join(", ")}`;
}
