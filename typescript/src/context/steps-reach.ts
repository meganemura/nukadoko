import { AsyncLocalStorage } from "node:async_hooks";
import type { StepsReach } from "../config/program-schema.js";

// Responsibility: the rule a system declares with `stepsReach` and the
// place in the pass that is running now, which together decide whether
// `runCommand` may start a process (docs/spec.md "Steps reach"). The
// refusal itself is thrown by src/context/run-command.ts, before anything
// is spawned, and recorded by the step boundary.
//
// Only the two helpers that start a process are refused: `runCommand`
// here, and `Nukadoko.run_command` in the Ruby engine. `measureMcp` wraps
// a transport the step built and starts nothing of its own, and the
// browser Playwright launches is how a step reaches a URL, so neither is
// refused. A direct `node:child_process` call is out of this module's
// sight on purpose: it cannot be told apart from the browser's own launch,
// and a step that makes one is already reported as `observed.unmeasured`.
//
// The rule and the place live on `globalThis` under registered symbols,
// not in module variables, for the reason src/context/run-command.ts's own
// header gives: a step file can reach a second copy of this module, and a
// module variable would then leave one copy with no rule at all, so every
// call would be allowed in a system that declared otherwise.

/** What a system declares, while its pass runs. */
export interface StepsReachRule {
  readonly reach: StepsReach;
  /** The environment the system runs, which the refusal names, so a reader
   * knows which entry of the program declared the rule. */
  readonly environment: string;
}

/** Where in the pass the code that called runs: a step, one of the
 * project's fixtures, a hook, or the system's own `setup`. The refusal
 * names it, so the edit is in one file rather than somewhere in the
 * suite. */
export type StepsReachPlace =
  | { readonly kind: "step"; readonly name: string }
  | { readonly kind: "fixture"; readonly name: string }
  | { readonly kind: "hook"; readonly name: string }
  | { readonly kind: "setup" };

const RULE_KEY = Symbol.for("nukadoko.stepsReach.rule");
const PLACE_KEY = Symbol.for("nukadoko.stepsReach.place");

function holder(): { [RULE_KEY]?: StepsReachRule; [PLACE_KEY]?: AsyncLocalStorage<StepsReachPlace> } {
  return globalThis as { [RULE_KEY]?: StepsReachRule; [PLACE_KEY]?: AsyncLocalStorage<StepsReachPlace> };
}

function placeScope(): AsyncLocalStorage<StepsReachPlace> {
  const held = holder();
  held[PLACE_KEY] ??= new AsyncLocalStorage<StepsReachPlace>();
  return held[PLACE_KEY];
}

/** Executor-only: declares `rule` for every process that runs steps of
 * this system, from the start of its `setup` until it stops. The returned
 * function takes it away again, so a later pass of the same process is
 * not held to another system's rule. */
export function setStepsReach(rule: StepsReachRule): () => void {
  const held = holder();
  const previous = held[RULE_KEY];
  held[RULE_KEY] = rule;
  return () => {
    if (previous === undefined) delete held[RULE_KEY];
    else held[RULE_KEY] = previous;
  };
}

/** The rule of the system running now, or `undefined` outside a pass (a
 * script, a control CLI). */
export function stepsReachRule(): StepsReachRule | undefined {
  return holder()[RULE_KEY];
}

/** Executor-only: runs `fn` so that a refusal in its async chain names
 * `place`. */
export function withStepsReachPlace<T>(place: StepsReachPlace, fn: () => T): T {
  return placeScope().run(place, fn);
}

/** The place running now, or `undefined` where nothing named one. */
export function stepsReachPlace(): StepsReachPlace | undefined {
  return placeScope().getStore();
}

/** `place` as the refusal names it. Pure. */
export function placeText(place: StepsReachPlace | undefined): string {
  if (place === undefined) return "in code that runs with the scenarios";
  if (place.kind === "setup") return "in setup";
  if (place.kind === "hook") return `in ${place.name}`;
  return `in ${place.kind} ${JSON.stringify(place.name)}`;
}

/** Thrown instead of starting a process, in a system that declares
 * `stepsReach: "url"`. The `code` is the finding a run reports for it, so
 * a step that catches the error can tell it from a program that failed. */
export class CommandRefusedError extends Error {
  readonly code = "command-refused";
  /** The helper that was refused: `runCommand`. */
  readonly helper: string;
  readonly environment: string;
  readonly place: StepsReachPlace | undefined;

  constructor(helper: string, rule: StepsReachRule, place: StepsReachPlace | undefined) {
    super(refusalText(helper, rule, place));
    this.name = "CommandRefusedError";
    this.helper = helper;
    this.environment = rule.environment;
    this.place = place;
  }
}

/** What a refusal says: the helper, where it was called, the environment
 * that declared the rule, and the request to send instead. Pure. */
export function refusalText(helper: string, rule: StepsReachRule, place: StepsReachPlace | undefined): string {
  return (
    `${helper} is refused ${placeText(place)}: environment ${JSON.stringify(rule.environment)} declares stepsReach: "url", ` +
    "so code that runs with the scenarios reaches the program only through a service URL. " +
    "Send the request to the service's URL instead (baseURL, or services.<name>.url), such as its test API."
  );
}

/** The error that refuses `helper` here, or `undefined` where it may run:
 * no system, or a system whose `stepsReach` is `"any"`. */
export function commandRefusal(helper: string): CommandRefusedError | undefined {
  const rule = stepsReachRule();
  if (rule === undefined || rule.reach !== "url") return undefined;
  return new CommandRefusedError(helper, rule, stepsReachPlace());
}
