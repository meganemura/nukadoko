import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, realpathSync, statSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { commandWords, programUrlProblem, urlPort, type Command, type ProgramRecipe, type ProgramSystem, type ProgramService, type ServiceCode, type ServiceRecipe, type TimedCommand } from "../config/program-schema.js";
import { collectSystemEvents, EVENTS_SYSTEM_FILE_NAME, type Recount, type Recounted } from "../context/events-file.js";
import { tallyInputsOfSlice } from "../context/events-read.js";
import { collectLateLines, type LateSlice } from "../context/program-log-slice.js";
import { newTracePrefix } from "../context/trace-context.js";
import { windowsSpawnPlan } from "../context/windows-command.js";
import { parseList, type ListedPlaces, type ListKind } from "../execution-events/lists.js";
import type { OwnFields, StepPath } from "../execution-events/path.js";
import { replacedServices } from "../execution-events/tally.js";
import type { CountedGroup } from "../execution-events/counted.js";
import { NO_MARKED_TABLES, tablesOf, type SystemTables } from "../execution-events/tables.js";
import type { RunService, RunSystem, RunSystemCommand, RunSystemEvents, RunSystemList, RunSystemName } from "../record/run-result.js";
import type { EventsSlice, JsonValue, ProgramLogSlice } from "../record/types.js";
import { setStepsReach, withStepsReachPlace } from "../context/steps-reach.js";
import { redact, redactString } from "../secrets/redact.js";
import type { SecretSet } from "../secrets/types.js";
import { shellWord } from "../shell/shell-word.js";
import { createLineBuffer } from "../sink/line-buffer.js";
import type { WritableSink } from "../sink/writable-sink.js";
import { openEventsInlet, type EventsInlet } from "./events-inlet.js";
import { captureOutput } from "./in-process-output.js";
import { describePlaceholderGap, fillPlaceholders, namesPlaceholder, recipeGaps, textNamesPlaceholder, type PlaceholderValues } from "./placeholders.js";
import { groupAlive } from "../process-group/process-group.js";
import { readCheckoutState, type CheckoutState } from "./checkout-state.js";
import { openProgramLog, type ProgramLog } from "./program-log.js";
import { serviceCode, serviceDirectory } from "./service-code.js";
import { frozenSetupResult, setupResultProblem } from "./setup-result.js";
import type { SystemView } from "./system-view.js";

// Responsibility: own the program under test for one system (docs/spec.md
// "Program"). A system is one pass of a run against one program: nukadoko
// builds the tree (once per tree per run, shared by every system of it),
// prepares the system's state with the system's env, starts `serve` on a
// port it gives the system, waits until `ready` answers 2xx, runs `setup`,
// and stops the program after the pass. A system with `url` starts nothing:
// its program is somewhere nukadoko does not run. Boundary: when a system
// starts and stops is the command's (src/cli/run.ts, src/cli/do.ts); this
// module never reads a feature file or a step.
//
// Every command runs with no shell, in the tree's root, its output into
// the system's program.log (src/program/program-log.ts). A failure at any
// phase stops what already started and is returned, not thrown, with the
// end of the log, so the caller reports why the program did not start and
// still records the system.
//
// Every command runs in a process group of its own on POSIX, and stopping
// it signals the whole group: `npm start` or `bin/rails server` start the
// program as a child, and stopping only the process nukadoko spawned left
// that child holding the port. A group of its own also keeps a terminal's
// Ctrl-C from reaching it before nukadoko stops it in order. Stopping a
// group sends it SIGTERM and gives the whole group the grace period, until
// no process of it is left (src/process-group/process-group.ts) or 5 seconds
// pass, then SIGKILL to what is left: a server that a shell or `npm start`
// started can still be writing its last lines after the leader exits. A
// `build` or `prepare` command's group is killed once the command exits, so a child
// it left behind neither outlives the phase nor holds its output pipe
// open, which would keep the phase from ending at all. On Windows a signal
// ends only the process it names, so the whole tree ends with `taskkill /t
// /f`, the way `runCommand` already starts programs there
// (src/context/windows-command.ts); a process whose parent already exited
// is out of that tree's reach there.
//
// Every phase has a limit: a `build` or `prepare` command its
// `timeout_ms`, `serve` its `timeout_ms` to answer `ready`, and `setup`
// and a `url` function theirs (src/config/program-schema.ts). A phase past
// its limit is stopped and fails the system, naming the phase. A function
// cannot be stopped from outside, so a `setup` or a `url` function past
// its limit is abandoned: the system fails without waiting for it, and the
// `signal` it was given is aborted, which stops it only if it honours the
// signal. Each phase prints one line as it starts, so a terminal says what
// a long wait is waiting on.
//
// A start the caller aborts (a signal to nukadoko) kills the running
// phase's group at once, abandons a running function the same way, and
// returns a failed system marked `aborted`, which no finding reports.
//
// A starter builds one tree. `nuka run --base` makes one starter per tree
// (src/run/base-run.ts): the base system runs the ref's code and the old
// system head's, each built in its own tree. A system at a URL nukadoko does
// not start can run the base's code only where a `url` function says
// where it is: a fixed `url` is where head's code runs, so a base system
// with one is `unavailable`, as is one whose function gives nothing back
// for the base, or gives back the URL head's system of the same environment
// reached, which a function that ignores `tree` does. Its cells say why
// instead of measuring head's code.
//
// `setup` and a `url` function run in nukadoko's own process, so what
// they print would reach the terminal unredacted, a `{token}` included.
// What the function's own async work prints goes to the progress sink and
// to program.log instead, redacted, until the function settles or is
// abandoned (src/program/in-process-output.ts); what any other code prints
// meanwhile goes where it always goes.
//
// When the system stops, after the program has, one pass over its log finds
// the lines of each step that arrived after the step's record was written
// (src/context/program-log-slice.ts), and counts the lines that carry any
// trace id of the system, which is how the run tells a program that does
// not tag its lines from one whose lines all came late.
//
// A served system whose program names `{events}` gets the file the
// program appends its execution events to (src/program/events-inlet.ts)
// before its first command runs. When the system stops, after the program
// has, one pass over that file writes the system's redacted copy beside
// `program.log` and each step's events that arrived after its record,
// and folds each step's coarse path (src/context/events-file.ts),
// and the file is removed. The steps get
// the system's env without any variable that names `{events}`, so no
// step's code, and no process a step starts, can write to the file.
//
// Such a system of head's tree, under a starter that reads lists (`nuka
// run`'s), runs each `lists` command once the program answers and
// `setup` has run, so a command may ask the running program, with the
// system's env, and reads what it printed (src/execution-events/lists.ts).
// Only those systems read the routes and the flags lists: each is read
// against the steps' event lines, which no other system has, and only a
// run's record reads it. The tables list is read in every such system of
// every tree, a `nuka do` system included unless its starter says its step
// counts nothing: what a table holds decides what a count of execution
// events counts, so a claim judged in a base system or by `nuka do` reads
// the program's own declaration as head's does. A list command that
// fails, passes its limit, or prints what is not a list fails no system:
// the record names why its list was not read, and nothing of it counts.
//
// A program nukadoko started must not outlive nukadoko, however nukadoko
// ends: a signal that arrives while a system is still starting, a step that
// calls process.exit, or a crash. Every child this module starts is listed
// until it is done with, and one `exit` listener kills what is still
// listed. An `exit` listener runs synchronously, so it kills at once
// (SIGKILL to the group, or a synchronous taskkill) instead of the stop's
// SIGTERM and grace period: nothing would be left to wait out the grace.

/** A step of the system's pass, as its record states it. */
export interface SystemStep {
  readonly traceId: string;
  /** The directory of its record, where a late line of its goes. */
  readonly dir: string;
  /** Its slice of each service's log (`observed.program_log`). */
  readonly programLog: ProgramLogSlice;
  /** What its slice read of the program's events (`observed.events`),
   * when the system has an events file. */
  readonly events?: EventsSlice;
}

export interface SystemStop {
  /** A sentence when the program had already exited during the pass,
   * which explains a pass whose requests found nothing listening; `null`
   * otherwise. */
  readonly exitedEarly: string | null;
  /** Each step's lines of each service's log that arrived after its
   * record was written, by trace id and then by service: only a service
   * with such a line. Empty when nukadoko read no service's log. */
  readonly late: ReadonlyMap<string, Readonly<Record<string, LateSlice>>>;
  /** Each step's execution events that arrived after its record was
   * written, by trace id and then by the service whose file holds them:
   * only a service with such a line. Empty when no service of the system
   * has an events file. */
  readonly eventsLate: ReadonlyMap<string, Readonly<Record<string, LateSlice>>>;
  /** Each step's coarse path, by trace id, from every line of its trace
   * in every service's events file, a late one included. Empty when no
   * service of the system has an events file. */
  readonly paths: ReadonlyMap<string, StepPath>;
  /** Each step's writes that persisted to a table that holds state, by
   * trace id: only a step that has one. Empty when the system has no
   * events file. */
  readonly stateWrites: ReadonlyMap<string, readonly CountedGroup[]>;
  /** One per recount the stop was given, in order, counted over every
   * line of the file. Empty when the system has no events file. */
  readonly recounted: readonly Recounted[];
}

export interface StartedSystem {
  readonly ok: true;
  readonly view: SystemView;
  /** The entries of each list the primary service read, by kind; a list
   * that was not read is absent (its record says why). */
  readonly lists: Partial<ListedPlaces>;
  /** Stops the program and closes the log, then finds the late lines of
   * `steps`, the pass's steps, copies the system's events (module
   * header), and counts each of `recounts`, the claim steps' readings
   * of the pass's events, again over every line. */
  stop(steps?: readonly SystemStep[], recounts?: readonly Recount[]): Promise<SystemStop>;
  /** The system's run.json entry, as of now. */
  record(): RunSystem;
}

export interface FailedSystem {
  readonly ok: false;
  /** Why the program did not start, with the end of its log. */
  readonly message: string;
  /** The caller aborted the start; nothing failed on the program's side. */
  readonly aborted: boolean;
  /** A base system with no URL to reach the base's code at (module
   * header): nothing was started, and nothing failed. */
  readonly unavailable?: true;
  record(): RunSystem;
}

export interface SystemStarterOptions {
  /** The root of the tree the program is built from. */
  readonly rootDir: string;
  /** The directory system `name` keeps its state in: one directory per
   * service under it. */
  readonly systemDir: (name: string) => string;
  /** A path inside a system's directory as its record names it. */
  readonly recordPath: (absolutePath: string) => string;
  /** A path as the terminal and a finding name it: relative to the
   * project root, wherever the record's own paths are relative to. */
  readonly displayPath: (absolutePath: string) => string;
  /** One line per system that ran something, as it is ready. */
  readonly progress: WritableSink;
  /** Which tree this starter builds: `head` when absent. */
  readonly tree?: RunSystemName;
  /** `true` for a base tree whose ref has no program, built and
   * started from head's. */
  readonly programFromHead?: boolean;
  /** The URL each service of head's system of each environment reached,
   * by environment and then by service: a base system whose `url`
   * function answers with it is `unavailable` (module header). */
  readonly headUrls?: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** Head's project root, which a service's `root` is read from in every
   * tree: `rootDir` when absent. A base or an old tree sits in the run's
   * own directory, so a checkout written as `../shop` names head's
   * neighbour there too, not a directory beside the tree. */
  readonly headRoot?: string;
  /** The root of the repository `headRoot` is in, which decides whether a
   * service's `root` is a directory of the tree or a checkout
   * (src/program/service-code.ts): found with git when absent. */
  readonly repositoryRoot?: string;
  /** The builds that already ran in this run, shared by every starter of
   * it: a checkout is the same directory in every tree, so head's build
   * serves the base's and the old system's too. A starter keeps its own
   * when absent. */
  readonly builds?: SystemBuilds;
  /** `true` when head's served systems read the program's `lists`
   * (module header). */
  readonly lists?: true;
  /** `false` when no system reads the program's tables list: a
   * `nuka do` step that counts no execution events reads nothing a table's
   * holding changes. */
  readonly tables?: false;
  /** The fields each writer's own kind is counted by in a step's path:
   * those the change's intent reads (src/run/intent.ts). Head's and the
   * base's systems get the same, so their paths compare. */
  readonly ownFields?: OwnFields;
}

/** The builds a run already started, by the directory and the commands:
 * the system that ran each one, as its lines name it, and its end. */
export type SystemBuilds = Map<string, { readonly system: string; readonly done: Promise<void> }>;

export interface SystemStarter {
  /** Starts system `name`. `abort` stops the start at once (module
   * header). `envVars` is what the environment's env files define, which
   * `setup` reads under the program's own `env`, so `setup` and a step
   * read one env (`ProgramSystem.env`). */
  start(name: string, recipe: ProgramRecipe, secrets: SecretSet, abort?: AbortSignal, envVars?: Readonly<Record<string, string>>): Promise<StartedSystem | FailedSystem>;
}

const READY_POLL_MS = 100;
const READY_REQUEST_MS = 2_000;
/** How long a stop waits for what it sent SIGTERM before SIGKILL: a
 * system's process group, and a tree pass's workers (src/run/tree-pass.ts). */
export const STOP_GRACE_MS = 5_000;
const STREAMS_CLOSE_MS = 1_000;
const GROUP_POLL_MS = 50;
/** The most a list command may print; past it the list is not read. */
const LIST_OUTPUT_CAP_BYTES = 16 * 1024 * 1024;

class SystemStartError extends Error {}

/** A phase reached its limit. */
class SystemStartLimit extends SystemStartError {}
/** A base system has no URL to reach the base's code at. */
class SystemUnavailable extends Error {}

/** The caller aborted the start. */
class SystemStartAborted extends Error {}

/** A phase failed inside one service: the system names the service when
 * it has more than one. */
class ServiceStartError extends Error {
  readonly service: string;
  readonly inner: unknown;
  constructor(service: string, inner: unknown) {
    super(inner instanceof Error ? inner.message : String(inner));
    this.service = service;
    this.inner = inner;
  }
}

/** Rejects with SystemStartAborted once `abort` fires. */
function abortedBy(abort: AbortSignal | undefined): Promise<never> {
  return new Promise((_, reject) => {
    if (abort === undefined) return;
    const fire = (): void => reject(new SystemStartAborted("the start was aborted"));
    if (abort.aborted) fire();
    else abort.addEventListener("abort", fire, { once: true });
  });
}

/** `work`, or a SystemStartError that names `what` once `timeoutMs`
 * passes first, or SystemStartAborted once `abort` fires first. */
async function withinLimit<T>(work: Promise<T>, timeoutMs: number, what: string, abort: AbortSignal | undefined): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SystemStartLimit(`${what} did not finish within ${timeoutMs} ms (timeout_ms)`)), timeoutMs);
  });
  const aborted = abortedBy(abort);
  // Neither loser may surface as an unhandled rejection.
  limit.catch(() => {});
  aborted.catch(() => {});
  try {
    return await Promise.race([work, limit, aborted]);
  } finally {
    clearTimeout(timer);
  }
}

const killedOnExit = new Map<ChildProcess, () => void>();
let exitListenerAdded = false;

/** Kills `child` (its whole group or tree, when `group` is set) if this
 * process exits while it is still listed; the returned function lists it
 * no more. */
function killOnExit(child: ChildProcess, group: boolean): () => void {
  killedOnExit.set(child, () => {
    if (child.pid === undefined) return;
    try {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      else if (group) process.kill(-child.pid, "SIGKILL");
      else child.kill("SIGKILL");
    } catch {
      // Already gone.
    }
  });
  if (!exitListenerAdded) {
    exitListenerAdded = true;
    process.on("exit", () => {
      for (const kill of killedOnExit.values()) kill();
    });
  }
  return () => killedOnExit.delete(child);
}

/** One service of a system being started: its recipe, where it runs, and
 * what it did so far, which its record reads. */
interface ServiceRun {
  readonly recipe: ServiceRecipe;
  /** Where its code is, in this system's tree. */
  readonly code: ServiceCode;
  /** The directory its commands run in, absolute. */
  readonly root: string;
  /** Its `{dir}`, absolute. */
  readonly dir: string;
  readonly log: ProgramLog;
  readonly commands: RunSystemCommand[];
  readonly timings: Partial<Record<"build_ms" | "prepare_ms" | "serve_ms" | "lists_ms", number>>;
  readonly listed: Partial<Record<ListKind, RunSystemList>>;
  places: Partial<ListedPlaces>;
  url: string | undefined;
  port: number | undefined;
  server: ServeProcess | undefined;
  inlet: EventsInlet | undefined;
  /** Its env, placeholders filled. */
  env: Record<string, string>;
  programLog: RunService["program_log"];
  events: RunSystemEvents | null | undefined;
  /** A checkout's commit and whether it was dirty, as the system started. */
  checkout: CheckoutState | undefined;
  error: string | null;
}

/** A service of a system whose `root` names no directory. */
export interface MissingServiceRoot {
  readonly system: string;
  readonly service: string;
  /** As the program writes it. */
  readonly root: string;
}

/** Each service of each system whose `root` names no directory under
 * `treeRoot`. A checkout a run needs and does not have is named before
 * anything builds, so a missing clone reads as one rather than as a
 * build that failed in a directory that is not there. */
export function missingServiceRoots(systems: readonly { readonly name: string; readonly recipe: Pick<ProgramRecipe, "services"> }[], treeRoot: string): MissingServiceRoot[] {
  const missing: MissingServiceRoot[] = [];
  for (const system of systems) {
    for (const service of system.recipe.services) {
      if (service.root === null || service.root === ".") continue;
      if (statSync(path.resolve(treeRoot, service.root), { throwIfNoEntry: false })?.isDirectory() !== true) {
        missing.push({ system: system.name, service: service.name, root: service.root });
      }
    }
  }
  return missing;
}

/** One missing root as a sentence. */
export function describeMissingServiceRoot(missing: MissingServiceRoot): string {
  return `system ${missing.system}: service ${missing.service} runs in ${missing.root}, which is no directory`;
}

/** The edit that gives `missing` its directory. */
export function missingServiceRootFix(missing: MissingServiceRoot, programFile: string): string {
  return `Check out service ${missing.service}'s code at ${missing.root}, or point its root in ${programFile} at the directory that holds it.`;
}

/** The refusal for the systems a command is about to start, before any
 * of them builds: every missing root in one message, and the edit for the
 * first. `undefined` when every root is there. */
export function serviceRootRefusal(
  systems: readonly { readonly name: string; readonly recipe: Pick<ProgramRecipe, "services"> }[],
  treeRoot: string,
  programFile: string,
): { readonly message: string; readonly fix: string } | undefined {
  const missing = missingServiceRoots(systems, treeRoot);
  const first = missing[0];
  if (first === undefined) return undefined;
  return { message: `${missing.map(describeMissingServiceRoot).join("; ")}; nothing ran`, fix: missingServiceRootFix(first, programFile) };
}

/** The root of the git repository `treeRoot` is in, in `treeRoot`'s own
 * terms (not resolved through a link where `treeRoot` is not), or
 * `treeRoot` when it is in none: then every directory outside the tree
 * is a checkout (src/program/service-code.ts). */
export function repositoryRootOf(treeRoot: string): string {
  const found = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: treeRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const top = found.status === 0 ? found.stdout.trim() : "";
  if (top === "") return treeRoot;
  let real: string;
  try {
    real = realpathSync(treeRoot);
  } catch {
    return treeRoot;
  }
  return path.resolve(treeRoot, path.relative(real, top));
}

/** One starter per tree: it remembers which builds already ran, so a
 * service builds once however many systems it serves, and a checkout once
 * however many trees, when the starters share `builds`. */
export function createSystemStarter(options: SystemStarterOptions): SystemStarter {
  const builds: SystemBuilds = options.builds ?? new Map();
  return {
    async start(name, recipe, secrets, abort, envVars) {
      const systemDir = options.systemDir(name);
      const token = randomBytes(16).toString("hex");
      const tracePrefix = newTracePrefix();
      // The trace id entry is no secret: it keeps the system's trace ids as
      // they are wherever the system's secrets redact (src/secrets/types.ts),
      // so a short secret inside one never changes the id a line carries.
      const systemSecrets: SecretSet = [
        { name: "SYSTEM_TOKEN", value: token },
        { name: "SYSTEM_TRACE_IDS", value: tracePrefix, keep: "trace-ids" },
      ];
      const allSecrets: SecretSet = [...secrets, ...systemSecrets];
      const tree = options.tree ?? "head";
      const systemLabel = tree === "head" ? name : `${name} (${tree})`;
      // A system of one service reads as a system: its lines and its errors
      // name no service, as before a program could name more than one.
      const named = recipe.services.length > 1;
      const headRoot = options.headRoot ?? options.rootDir;
      const repositoryRoot = options.repositoryRoot ?? repositoryRootOf(headRoot);
      const runs: ServiceRun[] = recipe.services.map((service) => {
        const dir = path.join(systemDir, service.name);
        mkdirSync(dir, { recursive: true });
        // Read in head's terms whatever the tree, so a service is the
        // same kind in every system, and a checkout the same directory.
        const code = serviceCode(service.root, headRoot, repositoryRoot);
        return {
          recipe: service,
          code,
          root: serviceDirectory(code, options.rootDir),
          dir,
          log: openProgramLog(path.join(dir, "program.log"), allSecrets),
          commands: [],
          timings: {},
          listed: {},
          places: {},
          url: undefined,
          port: undefined,
          server: undefined,
          inlet: undefined,
          env: {},
          programLog: undefined,
          events: undefined,
          checkout: undefined,
          error: null,
        };
      });
      // Read as the system starts, before its build: the code the system
      // ran. A checkout is the same directory in every tree, and its
      // commit says which code that was.
      await Promise.all(
        runs.map(async (run) => {
          if (run.code.kind === "checkout") run.checkout = await readCheckoutState(run.root);
        }),
      );
      const primary = runs.find((run) => run.recipe.name === recipe.primary)!;
      const timings: Partial<Record<"setup_ms" | "stop_ms", number>> = {};
      // What `setup` gave back, once it has: the steps read it through
      // `setupResult`, and run.json keeps it.
      let setupResult: JsonValue | null = null;

      const serviceRecord = (run: ServiceRun): RunService => ({
        name: run.recipe.name,
        code: run.code.kind,
        ...(run.code.kind === "external" ? {} : { root: run.code.kind === "tree" ? run.code.path : options.displayPath(run.root) }),
        ...(run.checkout === undefined ? {} : run.checkout),
        url: run.url === undefined ? null : redactString(run.url, allSecrets),
        commands: run.commands.map((command) => ({ phase: command.phase, argv: command.argv.map((word) => redactString(word, allSecrets)) })),
        timings: { ...run.timings },
        log: run.log.written ? options.recordPath(run.log.path) : null,
        error: run.error === null ? null : redactString(run.error, allSecrets),
        ...(run.programLog === undefined ? {} : { program_log: run.programLog }),
        ...(run.events === undefined ? {} : { events: run.events }),
        ...(Object.keys(run.listed).length === 0
          ? {}
          : {
              lists: Object.fromEntries(
                Object.entries(run.listed).map(([kind, list]) => [kind, list.error === null ? list : { entries: null, error: redactString(list.error, allSecrets) }]),
              ),
            }),
      });
      const record = (error: string | null): RunSystem => ({
        name,
        tree,
        ...(options.programFromHead === true ? { program_from_head: true as const } : {}),
        primary: recipe.primary,
        url: primary.url === undefined ? null : redactString(primary.url, allSecrets),
        error: error === null ? null : redactString(error, allSecrets),
        timings: { ...timings },
        // Which test tenant, or whatever else `setup` made, this system
        // ran against: the one fact that says what a failed run was
        // looking at on a shared environment. Redacted like every other
        // recorded value, so a `{token}` in it reads as its name.
        ...(setupResult === null ? {} : { setup_result: redact(setupResult, allSecrets) as JsonValue }),
        services: runs.map(serviceRecord),
      });
      const runCommand = (run: ServiceRun, phase: RunSystemCommand["phase"], argv: readonly string[], timeoutMs: number, env: NodeJS.ProcessEnv): Promise<void> => {
        run.commands.push({ phase, argv });
        return runToEnd(phase, argv, timeoutMs, env, run.root, run.log, abort);
      };
      // One line per phase as it starts, redacted: a `{token}` can be in a
      // command's words.
      const announce = (run: ServiceRun | undefined, text: string): void => {
        options.progress.write(`${redactString(`system ${systemLabel}: ${named && run !== undefined ? `${run.recipe.name}: ` : ""}${text}`, allSecrets)}\n`);
      };
      // Runs `setup` or a `url` function under its own capture and its
      // limit, what it prints redacted, on the terminal and in `log`. One
      // past its limit, or running when the start is aborted, is abandoned
      // (module header): the capture ends, what it printed so far is
      // flushed with a line that says so, and its signal is aborted.
      const inProcess = async <T>(log: ProgramLog, what: string, timeoutMs: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> => {
        const printed = createLineBuffer((line) => {
          log.note(line);
          options.progress.write(`${redactString(line, allSecrets)}\n`);
        });
        const controller = new AbortController();
        const capture = captureOutput(
          (text) => printed.push(text),
          (text) => redactString(text, allSecrets),
        );
        let settled = false;
        let ended: unknown;
        try {
          const work = capture.run(() => fn(controller.signal)).finally(() => {
            settled = true;
          });
          return await withinLimit(work, timeoutMs, what, abort);
        } catch (error) {
          ended = error;
          throw error;
        } finally {
          capture.end();
          printed.flush();
          if (!settled) {
            const when = ended instanceof SystemStartLimit ? `at its limit (${timeoutMs} ms)` : "when the start was stopped";
            log.note(`# ${what} was abandoned ${when}; it stops only if it honours its signal`);
            controller.abort(new Error(`${what} was abandoned ${when}`));
          }
        }
      };
      // A phase of one service: what fails names the service.
      const inService = async <T>(run: ServiceRun, work: () => Promise<T>): Promise<T> => {
        try {
          return await work();
        } catch (error) {
          throw error instanceof ServiceStartError ? error : new ServiceStartError(run.recipe.name, error);
        }
      };

      try {
        // Refused before the build, which may be shared with a system that
        // has no gap: nothing of this system runs. The commands refuse it
        // earlier still, for every system they start (src/cli/run.ts).
        const gap = recipeGaps(recipe)[0];
        if (gap !== undefined) throw new SystemStartError(describePlaceholderGap(gap));
        // Before the build, which a base system with a fixed URL would run
        // for nothing.
        for (const run of runs) {
          const reach = run.recipe.reach;
          if (tree === "base" && run.code.kind === "tree" && reach.kind === "url" && typeof reach.url === "string") {
            throw new ServiceStartError(
              run.recipe.name,
              new SystemUnavailable("its url is a fixed URL, where head's code runs, and only a url function can say where the base's code runs"),
            );
          }
        }

        for (const run of runs) {
          await inService(run, async () => {
            const buildCommands = run.recipe.build.map((entry, index) => ({
              argv: filledArgv(entry.command, { root: run.root }, `build[${index}]`),
              timeoutMs: entry.timeout_ms,
            }));
            if (buildCommands.length === 0) return;
            const key = JSON.stringify([run.root, buildCommands.map((command) => command.argv)]);
            const earlier = builds.get(key);
            if (earlier === undefined) {
              const started = Date.now();
              announce(run, `build started: ${buildCommands.map((command) => display(command.argv)).join("; ")}`);
              const done = (async () => {
                for (const command of buildCommands) await runCommand(run, "build", command.argv, command.timeoutMs, process.env);
              })();
              builds.set(key, { system: systemLabel, done });
              await done;
              run.timings.build_ms = Date.now() - started;
            } else {
              run.log.note(`# build: the same commands already ran for system ${earlier.system}`);
              // The earlier system's build has its own limit; this system
              // waits for it, or for its own abort.
              const aborted = abortedBy(abort);
              aborted.catch(() => {});
              await Promise.race([
                earlier.done.catch(() => {
                  throw new SystemStartError(`the build failed in system ${earlier.system}`);
                }),
                aborted,
              ]);
            }
          });
        }

        // The address book: every service's port and URL before any of
        // them runs a command, so each can name the others in its env and
        // none waits on another to start. The free ports are held open
        // together, so no two services get the same one.
        const autos = runs.filter((run) => run.recipe.reach.kind === "serve" && run.recipe.reach.serve.port === "auto");
        const free = await freePorts(autos.length);
        autos.forEach((run, index) => {
          run.port = free[index];
        });
        for (const run of runs) {
          const reach = run.recipe.reach;
          if (reach.kind !== "serve") continue;
          if (reach.serve.port !== "auto") {
            const fixed = reach.serve.port;
            run.port = await inService(run, () => portNobodyAnswers(fixed));
          }
          run.url = `http://localhost:${run.port}`;
        }
        // The old system runs head's code, so a `url` function answers
        // for it as for head.
        const placeOf = (run: ServiceRun) => ({ name, service: run.recipe.name, root: run.root, dir: run.dir, tree: tree === "base" ? ("base" as const) : ("head" as const) });
        for (const run of runs) {
          const reach = run.recipe.reach;
          if (reach.kind !== "url") continue;
          await inService(run, async () => {
            const reachUrl = reach.url;
            let url: string;
            if (typeof reachUrl === "string") {
              url = reachUrl;
            } else {
              const answer = await inProcess(run.log, "the url function", reach.timeout_ms, async (signal) => reachUrl({ ...placeOf(run), signal }));
              if (answer === undefined || answer === null || answer === "") {
                if (tree === "base") throw new SystemUnavailable("its url function gave no URL for the base");
                throw new SystemStartError("the url function gave no URL");
              }
              url = answer;
              // A string `url` was checked at load; what a function returns
              // is checked here, by the same rule, without quoting it.
              const problem = programUrlProblem(String(url));
              if (problem !== undefined) throw new SystemStartError(`the url function's answer ${problem}`);
              // Only a service of the tree runs other code for the base: a
              // checkout's and an external service's are the same for both.
              const headUrl = options.headUrls?.get(name)?.get(run.recipe.name);
              if (tree === "base" && run.code.kind === "tree" && headUrl !== undefined && new URL(url).href === new URL(headUrl).href) {
                throw new SystemUnavailable("the url function returned head's URL for the base tree; branch on `tree`");
              }
            }
            run.url = url;
            // Every service with a URL has a port (src/program/placeholders.ts).
            run.port = urlPort(url);
          });
        }
        // Before `prepare`, which may name it too.
        for (const run of runs) {
          if (run.recipe.reach.kind === "serve" && namesPlaceholder(run.recipe, "events")) run.inlet = openEventsInlet();
        }
        const childEnvs = new Map<ServiceRun, NodeJS.ProcessEnv>();
        const valuesOf = new Map<ServiceRun, PlaceholderValues>();
        // Every service's address, which `{service.<name>.url}` and
        // `.port` fill in any service's fields.
        const addresses = Object.fromEntries(
          runs.map((run) => [run.recipe.name, { ...(run.url === undefined ? {} : { url: run.url }), ...(run.port === undefined ? {} : { port: String(run.port) }) }]),
        );
        for (const run of runs) {
          const values: PlaceholderValues = {
            services: addresses,
            root: run.root,
            dir: run.dir,
            system: name,
            token,
            ...(run.port === undefined ? {} : { port: String(run.port) }),
            ...(run.url === undefined ? {} : { url: run.url }),
            ...(run.inlet === undefined ? {} : { events: run.inlet.path }),
            conditions: recipe.conditions,
          };
          valuesOf.set(run, values);
          for (const [key, value] of Object.entries(run.recipe.env)) run.env[key] = filledText(value, values, `env.${key}`);
          childEnvs.set(run, { ...process.env, ...run.env });
        }

        for (const run of runs) {
          if (run.recipe.prepare.length === 0) continue;
          await inService(run, async () => {
            const started = Date.now();
            const prepareCommands = run.recipe.prepare.map((entry: TimedCommand, index) => ({
              argv: filledArgv(entry.command, valuesOf.get(run)!, `prepare[${index}]`),
              timeoutMs: entry.timeout_ms,
            }));
            announce(run, `prepare started: ${prepareCommands.map((command) => display(command.argv)).join("; ")}`);
            for (const command of prepareCommands) await runCommand(run, "prepare", command.argv, command.timeoutMs, childEnvs.get(run)!);
            run.timings.prepare_ms = Date.now() - started;
          });
        }

        // Every served service starts at once, and each waits for its own
        // `ready`: an order between them is never needed, since each knows
        // the others' URLs already. The first to fail stops the start.
        await Promise.all(
          runs.map((run) => {
            const reach = run.recipe.reach;
            if (reach.kind !== "serve") return Promise.resolve();
            return inService(run, async () => {
              const argv = filledArgv(reach.serve.command, valuesOf.get(run)!, "serve.command");
              run.commands.push({ phase: "serve", argv });
              const started = Date.now();
              const readyUrl = new URL(reach.serve.ready, run.url).href;
              announce(run, `serve started: ${display(argv)}, waiting for ${readyUrl}`);
              run.server = startServe(argv, childEnvs.get(run)!, run.root, run.log);
              await waitUntilReady(run.server, readyUrl, reach.serve.timeout_ms, abort);
              run.timings.serve_ms = Date.now() - started;
            });
          }),
        );

        const setup = recipe.setup;
        const place = placeOf(primary);
        // A variable whose value names the events file is left out of what
        // a step reads, and of what `setup` reads with it: only the
        // program may write that file.
        const stepEnvOf = (run: ServiceRun): Record<string, string> =>
          Object.fromEntries(Object.entries(run.env).filter(([key]) => !textNamesPlaceholder(run.recipe.env[key]!, "events")));
        if (setup !== undefined) {
          const started = Date.now();
          announce(undefined, "setup started");
          primary.log.note("# setup");
          // The rule holds from the start of `setup`, the system's first
          // client, so a `setup` that reaches for the program's command
          // line is refused where a step would be. The pass that follows
          // declares it again, for every process that runs steps
          // (src/cli/run.ts).
          const releaseReach = setStepsReach({ reach: recipe.stepsReach, environment: name });
          try {
            await inProcess(primary.log, "setup", setup.timeout_ms, async (signal) => {
              const services: Record<string, ProgramService> = Object.fromEntries(
                runs.map((run) => [run.recipe.name, { url: run.url, port: run.port, root: run.root, dir: run.dir, env: { ...run.env } }]),
              );
              const system: ProgramSystem = {
                ...place,
                signal,
                url: primary.url,
                port: primary.port,
                env: { ...envVars, ...stepEnvOf(primary) },
                services,
                conditions: { ...recipe.conditions },
              };
              let answer: unknown;
              try {
                answer = await withStepsReachPlace({ kind: "setup" }, () => setup.run(system));
              } catch (error) {
                throw new SystemStartError(`setup threw: ${error instanceof Error ? error.message : String(error)}`);
              }
              if (answer === undefined || answer === null) return;
              const problem = setupResultProblem(answer);
              if (problem !== undefined) throw new SystemStartError(problem);
              setupResult = frozenSetupResult(answer as JsonValue);
            });
          } finally {
            releaseReach();
          }
          timings.setup_ms = Date.now() - started;
        }

        for (const run of runs) {
          const wanted = run.recipe.lists.filter((list) => (list.kind === "tables" ? options.tables !== false : options.lists === true && tree === "head"));
          if (run.inlet === undefined || wanted.length === 0) continue;
          const started = Date.now();
          const lists = wanted.map((list) => ({ kind: list.kind, argv: filledArgv(list.command, valuesOf.get(run)!, `lists.${list.kind}`), timeoutMs: list.timeout_ms }));
          announce(run, `lists started: ${lists.map((list) => display(list.argv)).join("; ")}`);
          for (const list of lists) {
            run.commands.push({ phase: "lists", argv: list.argv });
            const read = await readList(list.kind, list.argv, list.timeoutMs, childEnvs.get(run)!, run.root, run.log, abort);
            if ("problem" in read) {
              run.listed[list.kind] = { entries: null, error: read.problem };
            } else {
              run.listed[list.kind] = { entries: read.entries.length, error: null };
              run.places = { ...run.places, [list.kind]: read.entries };
            }
          }
          run.timings.lists_ms = Date.now() - started;
        }

        if (runs.some((run) => run.commands.length > 0) || recipe.setup !== undefined) {
          announce(
            undefined,
            named
              ? `${runs.map((run) => `${run.recipe.name} ${run.url ?? "with no url"}`).join(", ")}  (${options.displayPath(systemDir)})`
              : readyLine({ ...primary.timings, ...timings }, primary.url, primary.log.written ? options.displayPath(primary.log.path) : null),
          );
        }
        const view: SystemView = {
          name,
          primary: recipe.primary,
          secrets: systemSecrets,
          tracePrefix,
          services: runs.map((run) => ({
            name: run.recipe.name,
            url: run.url,
            port: run.port,
            root: run.root,
            dir: run.dir,
            // A step that could find the events file could append a line
            // the program never wrote, and a claim would read it as the
            // program's.
            env: stepEnvOf(run),
            log: run.server === undefined ? null : run.log.path,
            events: run.inlet?.path ?? null,
            // A tables list the system did not read leaves every table's
            // holding unknown, never state: a count cannot tell which lines
            // it leaves out.
            tables: run.places.tables !== undefined ? tablesOf(run.places.tables) : run.listed.tables !== undefined ? { unread: true } : NO_MARKED_TABLES,
            stamped: run.url !== undefined && run.code.kind !== "external",
          })),
          setupResult,
          stepsReach: recipe.stepsReach,
        };
        // A service at a URL has a log and events nukadoko cannot read; a
        // service with no URL sends nothing to stamp.
        for (const run of runs) {
          if (run.url !== undefined && run.server === undefined) {
            run.programLog = null;
            run.events = null;
          }
        }
        // Each service reads its own tables list: a db line is placed by
        // the list of the service that wrote it.
        const tables = Object.fromEntries(view.services.map((service) => [service.name, service.tables]));
        return {
          ok: true,
          view,
          lists: primary.places,
          async stop(steps, recounts) {
            const started = Date.now();
            const exited = runs.flatMap((run) =>
              run.server === undefined || run.server.exit === null ? [] : [`${named ? `service ${run.recipe.name}` : "the program"} ${describeExit(run.server)} during the pass; see ${options.displayPath(run.log.path)}`],
            );
            await Promise.all(runs.map((run) => run.server?.stop()));
            for (const run of runs) run.log.close();
            timings.stop_ms = Date.now() - started;
            // Each served service's log holds lines of the steps' one
            // trace: a request one service passed on to another carries it.
            const late = new Map<string, Record<string, LateSlice>>();
            for (const run of runs) {
              if (run.server === undefined || steps === undefined) continue;
              const service = run.recipe.name;
              const own = (step: SystemStep) => step.programLog.services[service] ?? undefined;
              const traced = steps.map((step) => ({ traceId: step.traceId, dir: step.dir, lines: own(step)?.lines ?? 0 }));
              const found = collectLateLines(service, run.log.path, tracePrefix, traced, allSecrets);
              for (const [traceId, slice] of found.late) late.set(traceId, { ...late.get(traceId), [service]: slice });
              const sum = (count: (step: SystemStep) => number): number => steps.reduce((total, step) => total + count(step), 0);
              run.programLog = {
                stamped: sum((step) => own(step)?.stamped ?? 0),
                lines: sum((step) => own(step)?.lines ?? 0),
                late: [...found.late.values()].reduce((total, slice) => total + slice.lines, 0),
                tagged: found.tagged,
              };
            }
            // Every service's file is read in one pass, so a step's path
            // and its counts hold what each of them reported of its one
            // trace.
            let eventsLate: ReadonlyMap<string, Record<string, LateSlice>> = new Map();
            let paths: ReadonlyMap<string, StepPath> = new Map();
            let stateWrites: ReadonlyMap<string, readonly CountedGroup[]> = new Map();
            let recounted: readonly Recounted[] = [];
            const inlets = runs.flatMap((run) => (run.inlet === undefined ? [] : [{ run, inlet: run.inlet }]));
            try {
              if (inlets.length > 0) {
                const copies = new Map(inlets.map(({ run }) => [run.recipe.name, path.join(run.dir, EVENTS_SYSTEM_FILE_NAME)]));
                const traced = (steps ?? []).flatMap(({ traceId, dir, events: slice }) =>
                  slice === undefined
                    ? []
                    : [
                        {
                          traceId,
                          dir,
                          lines: Object.fromEntries(Object.entries(slice.services).map(([service, own]) => [service, own?.lines ?? 0])),
                          inputs: tallyInputsOfSlice(slice),
                          replaced: replacedServices(slice.open),
                        },
                      ],
                );
                const found = collectSystemEvents(
                  inlets.map(({ run, inlet }) => ({ service: run.recipe.name, path: inlet.path, copyPath: copies.get(run.recipe.name)! })),
                  tracePrefix,
                  traced,
                  allSecrets,
                  recounts,
                  tables,
                  options.ownFields,
                );
                eventsLate = found.late;
                paths = found.paths;
                stateWrites = found.stateWrites;
                recounted = found.recounted;
                for (const { run } of inlets) {
                  const own = found.services[run.recipe.name]!;
                  run.events = {
                    file: own.copied ? options.recordPath(copies.get(run.recipe.name)!) : null,
                    lines: own.lines,
                    owned: own.owned,
                    late: [...found.late.values()].reduce((total, slices) => total + (slices[run.recipe.name]?.lines ?? 0), 0),
                    unowned: own.unowned,
                    unreadable: own.unreadable,
                    undefined_kinds: own.undefinedKinds,
                  };
                }
              }
            } finally {
              for (const { inlet } of inlets) inlet.remove();
            }
            return {
              exitedEarly: exited.length === 0 ? null : redactString(exited.join("; "), allSecrets),
              late,
              eventsLate,
              paths,
              stateWrites,
              recounted,
            };
          },
          record: () => record(null),
        };
      } catch (thrown) {
        const failed = thrown instanceof ServiceStartError ? runs.find((run) => run.recipe.name === thrown.service) : undefined;
        const error = thrown instanceof ServiceStartError ? thrown.inner : thrown;
        const prefix = named && failed !== undefined ? `service ${failed.recipe.name}: ` : "";
        if (error instanceof SystemUnavailable) {
          if (failed !== undefined) failed.error = error.message;
          for (const run of runs) run.log.close();
          const message = `${prefix}${error.message}`;
          return { ok: false, message, aborted: false, unavailable: true, record: () => record(message) };
        }
        const aborted = error instanceof SystemStartAborted || abort?.aborted === true;
        if (aborted) for (const run of runs) run.server?.kill();
        await Promise.all(runs.map((run) => run.server?.stop()));
        // A system that did not start keeps no events: no step read any.
        for (const run of runs) run.inlet?.remove();
        const cause = aborted
          ? "the start was stopped before the program was ready"
          : error instanceof SystemStartError
            ? error.message
            : `nukadoko could not start it: ${error instanceof Error ? error.message : String(error)}`;
        if (failed !== undefined && !aborted) failed.error = cause;
        // The log of the service that failed, or the primary's, which
        // holds what `setup` printed.
        const shown = failed ?? primary;
        const tail = shown.log.tail();
        for (const run of runs) run.log.close();
        const message = redactString(
          `the program did not start for system ${systemLabel}: ${prefix}${cause}${tail === "" ? "" : `. The end of ${options.displayPath(shown.log.path)}:\n${tail}`}`,
          allSecrets,
        );
        return { ok: false, message, aborted, record: () => record(`${prefix}${cause}`) };
      }
    },
  };
}

/** The last answer the ready check got, for the message when none was
 * 2xx. A redirect names where it pointed, since that is usually the
 * mistake: `ready` names a path that sends a visitor to a login page. */
function describeAnswer(response: Response): string {
  const location = response.headers.get("location");
  if (response.status >= 300 && response.status < 400 && location !== null) {
    return `the last answer was ${response.status}, a redirect to ${location}, which the ready check does not follow`;
  }
  return `the last answer was ${response.status}`;
}

function filledText(text: string, values: PlaceholderValues, where: string): string {
  const filled = fillPlaceholders(text, values);
  if ("text" in filled) return filled.text;
  // Not reached: `start` refused every gap before anything ran.
  throw new SystemStartError(`${where} names {${filled.missing}}, which has no value here`);
}

function filledArgv(command: Command, values: PlaceholderValues, where: string): string[] {
  return commandWords(command).map((word) => filledText(word, values, where));
}

function display(argv: readonly string[]): string {
  return argv.map(shellWord).join(" ");
}

function spawnPlan(argv: readonly string[], env: NodeJS.ProcessEnv): { file: string; args: string[]; verbatim: boolean } {
  const [file, ...args] = argv as [string, ...string[]];
  return process.platform === "win32" ? windowsSpawnPlan(file, args, env) : { file, args, verbatim: false };
}

/** Runs one list command to its end and reads what it printed: the
 * list's entries, or why it was not read. A failure is the list's and
 * never the system's (module header), so only an abort is thrown. */
async function readList<K extends ListKind>(
  kind: K,
  argv: readonly string[],
  timeoutMs: number,
  env: NodeJS.ProcessEnv,
  cwd: string,
  log: ProgramLog,
  abort: AbortSignal | undefined,
): Promise<{ readonly entries: ListedPlaces[K] } | { readonly problem: string }> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  const phase = `lists.${kind}`;
  try {
    await runToEnd(phase, argv, timeoutMs, env, cwd, log, abort, (chunk) => {
      bytes += chunk.length;
      if (bytes <= LIST_OUTPUT_CAP_BYTES) chunks.push(chunk);
    });
  } catch (error) {
    if (error instanceof SystemStartAborted) throw error;
    return { problem: error instanceof Error ? error.message : String(error) };
  }
  if (bytes > LIST_OUTPUT_CAP_BYTES) return { problem: `${phase} command ${display(argv)} printed more than 16 MiB` };
  const read = parseList(kind, Buffer.concat(chunks).toString("utf8"));
  return "problem" in read ? { problem: `${phase} command ${display(argv)} printed a line that is not one entry of the list: ${read.problem}` } : read;
}

/** Runs one build, prepare, or list command to its end, in a process
 * group of its own, and kills what is left of the group once the command
 * exits (module header). A start failure, a non-zero exit, or `timeoutMs`
 * passing is a SystemStartError naming the command; `abort` kills the group
 * at once. Its stdout goes to `onStdout` when given, and to the log
 * otherwise. */
function runToEnd(
  phase: string,
  argv: readonly string[],
  timeoutMs: number,
  env: NodeJS.ProcessEnv,
  cwd: string,
  log: ProgramLog,
  abort: AbortSignal | undefined,
  onStdout?: (chunk: Buffer) => void,
): Promise<void> {
  log.note(`$ ${display(argv)}`);
  const plan = spawnPlan(argv, env);
  const groupOfItsOwn = process.platform !== "win32";
  return new Promise((resolve, reject) => {
    const child = spawn(plan.file, plan.args, {
      cwd,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsVerbatimArguments: plan.verbatim,
      detached: groupOfItsOwn,
    });
    const unlist = killOnExit(child, true);
    const group = processGroup(child, groupOfItsOwn);
    const out = log.stream();
    const err = log.stream();
    child.stdout.on("data", (chunk: Buffer) => (onStdout === undefined ? out.push(chunk) : onStdout(chunk)));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    const closed = new Promise<void>((done) => child.once("close", () => done()));
    let settled = false;
    let failure: SystemStartError | SystemStartAborted | undefined;
    let timer: NodeJS.Timeout | undefined;
    let stopping: Promise<void> | undefined;
    const onAbort = (): void => {
      failure ??= new SystemStartAborted("the start was aborted");
      group.kill();
    };
    const finish = (outcome: Error | undefined): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      abort?.removeEventListener("abort", onAbort);
      unlist();
      out.flush();
      err.flush();
      if (outcome === undefined) resolve();
      else reject(outcome);
    };
    timer = setTimeout(() => {
      failure ??= new SystemStartError(`${phase} command ${display(argv)} did not finish within ${timeoutMs} ms (timeout_ms)`);
      stopping = group.stop();
    }, timeoutMs);
    if (abort?.aborted === true) onAbort();
    else abort?.addEventListener("abort", onAbort, { once: true });
    child.once("error", (error) => finish(failure ?? new SystemStartError(`${phase} command ${display(argv)} could not start: ${error.message}`)));
    child.once("exit", (code, signal) => {
      // What the command left in its group goes with it, or a child that
      // holds the output pipe keeps `close` from ever coming. A group
      // being stopped past its limit keeps its grace period instead.
      if (stopping === undefined) group.kill();
      void (stopping ?? Promise.resolve()).then(() => Promise.race([closed, delay(STREAMS_CLOSE_MS)])).then(() => {
        if (failure !== undefined) finish(failure);
        else if (code === 0) finish(undefined);
        else finish(new SystemStartError(`${phase} command ${display(argv)} exited ${signal === null ? `with code ${code}` : `on ${signal}`}`));
      });
    });
  });
}

/** Signals a child's process group on POSIX, or its tree on Windows.
 * `stop` gives the whole group the grace period (module header). */
function processGroup(child: ChildProcess, groupOfItsOwn: boolean): { signal(signal: NodeJS.Signals): void; kill(): void; stop(): Promise<void> } {
  const signal = (name: NodeJS.Signals): void => {
    if (child.pid === undefined) return;
    try {
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" }).on("error", () => child.kill());
      } else if (groupOfItsOwn) {
        process.kill(-child.pid, name);
      } else {
        child.kill(name);
      }
    } catch {
      // The group is gone already: nothing is left to signal.
    }
  };
  return {
    signal,
    kill: () => signal("SIGKILL"),
    async stop() {
      signal("SIGTERM");
      const running = (): boolean =>
        groupOfItsOwn && child.pid !== undefined ? groupAlive(child.pid) : child.exitCode === null && child.signalCode === null;
      await graceFor(running);
      signal("SIGKILL");
    },
  };
}

/** Waits until `running` answers false, or the grace period passes. The
 * wait between two probes holds the event loop open, unlike `delay`: once
 * the leader has exited, nothing else may, and an unref'd timer would let
 * the process end with the stop still pending. The wait is bounded by the
 * grace period. */
async function graceFor(running: () => boolean): Promise<void> {
  const deadline = Date.now() + STOP_GRACE_MS;
  while (running() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, GROUP_POLL_MS));
}

interface ServeProcess {
  readonly argv: readonly string[];
  /** How the program exited, once it has. */
  readonly exit: { code: number | null; signal: NodeJS.Signals | null; error?: string } | null;
  /** Resolves once the program has exited, however it went. */
  readonly exited: Promise<void>;
  /** Kills the group at once, before `stop`, for a start that was aborted. */
  kill(): void;
  stop(): Promise<void>;
}

function describeExit(server: ServeProcess): string {
  const exit = server.exit!;
  if (exit.error !== undefined) return `could not start: ${exit.error}`;
  return `exited ${exit.signal === null ? `with code ${exit.code}` : `on ${exit.signal}`}`;
}

function startServe(argv: readonly string[], env: NodeJS.ProcessEnv, cwd: string, log: ProgramLog): ServeProcess {
  log.note(`$ ${display(argv)}`);
  const plan = spawnPlan(argv, env);
  const groupOfItsOwn = process.platform !== "win32";
  const child: ChildProcess = spawn(plan.file, plan.args, {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsVerbatimArguments: plan.verbatim,
    detached: groupOfItsOwn,
  });
  // Listed until the stop below is done: a child the program started can
  // outlive the program itself, and the group goes with it.
  const unlist = killOnExit(child, true);
  const out = log.stream();
  const err = log.stream();
  child.stdout!.on("data", (chunk: Buffer) => out.push(chunk));
  child.stderr!.on("data", (chunk: Buffer) => err.push(chunk));
  let exit: ServeProcess["exit"] = null;
  const exited = new Promise<void>((resolve) => {
    child.once("exit", (code, signal) => {
      exit ??= { code, signal };
      resolve();
    });
    child.once("error", (error) => {
      exit ??= { code: null, signal: null, error: error.message };
      resolve();
    });
  });
  const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
  const signalGroup = (signal: NodeJS.Signals): void => {
    try {
      if (groupOfItsOwn && child.pid !== undefined) process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch {
      // The group is gone already: nothing is left to signal.
    }
  };
  let stopping: Promise<void> | undefined;
  return {
    argv,
    get exit() {
      return exit;
    },
    exited,
    kill() {
      if (process.platform === "win32") {
        if (exit === null && child.pid !== undefined) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" }).on("error", () => child.kill());
      } else {
        signalGroup("SIGKILL");
      }
    },
    stop() {
      stopping ??= (async () => {
        if (process.platform === "win32") {
          if (exit === null && child.pid !== undefined) {
            spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" }).on("error", () => child.kill());
          }
          await exited;
        } else {
          // The whole group gets the grace period, a child the program
          // started included, which can outlive the leader; what is left
          // after it is killed, so nothing of this system holds the port.
          const pid = child.pid;
          if (pid !== undefined && groupAlive(pid)) {
            signalGroup("SIGTERM");
            await graceFor(() => groupAlive(pid));
            signalGroup("SIGKILL");
          }
          await exited;
        }
        await Promise.race([closed, delay(STREAMS_CLOSE_MS)]);
        out.flush();
        err.flush();
        unlist();
      })();
      return stopping;
    },
  };
}

async function waitUntilReady(server: ServeProcess, readyUrl: string, timeoutMs: number, abort: AbortSignal | undefined): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const aborted = abortedBy(abort);
  aborted.catch(() => {});
  let lastAnswer: string | undefined;
  for (;;) {
    if (abort?.aborted === true) throw new SystemStartAborted("the start was aborted");
    if (server.exit !== null) {
      throw new SystemStartError(`serve command ${display(server.argv)} ${describeExit(server)} before ${readyUrl} answered`);
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new SystemStartError(
        `serve command ${display(server.argv)} did not answer ${readyUrl} with a 2xx status within ${timeoutMs} ms (timeout_ms)${lastAnswer === undefined ? "" : `; ${lastAnswer}`}`,
      );
    }
    try {
      const signals = [AbortSignal.timeout(Math.min(READY_REQUEST_MS, remaining)), ...(abort === undefined ? [] : [abort])];
      // A redirect is an answer, not ready: following one would let a
      // ready path that sends the check elsewhere, a login page or
      // another host, answer for the program.
      const response = await fetch(readyUrl, { signal: AbortSignal.any(signals), redirect: "manual" });
      await response.body?.cancel();
      if (response.ok) return;
      lastAnswer = describeAnswer(response);
    } catch {
      // Not listening yet, or not answering in time: the next poll asks again.
    }
    await Promise.race([delay(READY_POLL_MS), server.exited, aborted]);
  }
}

/** `count` free ports, each held open until all are taken, so no two
 * are the same. */
async function freePorts(count: number): Promise<number[]> {
  const probes = await Promise.all(
    Array.from(
      { length: count },
      () =>
        new Promise<net.Server>((resolve, reject) => {
          const probe = net.createServer();
          probe.unref();
          probe.once("error", reject);
          probe.listen(0, () => resolve(probe));
        }),
    ),
  );
  const ports = probes.map((probe) => {
    const address = probe.address();
    return typeof address === "object" && address !== null ? address.port : 0;
  });
  await Promise.all(probes.map((probe) => new Promise<void>((resolve) => probe.close(() => resolve()))));
  return ports;
}

/** `port`, once nothing answers on it: a server already there would take
 * every request this system sends, and the scenarios would pass or fail on
 * its behalf. */
async function portNobodyAnswers(port: number): Promise<number> {
  const answers = await new Promise<boolean>((resolve) => {
    const socket = net.connect({ host: "localhost", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
  });
  if (answers) {
    throw new SystemStartError(
      `something already answers on port ${port}, so every request would reach a server nukadoko did not start; stop it, or write port: "auto"`,
    );
  }
  return port;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms).unref());
}

/** `build 2.1s, prepare 0.4s, serve 1.9s, lists 0.3s, http://localhost:41873  (log <path>)`,
 * after `system <name>: `. */
function readyLine(timings: Partial<Record<`${"build" | "prepare" | "serve" | "setup" | "lists"}_ms`, number>>, url: string | undefined, log: string | null): string {
  const phases = (["build", "prepare", "serve", "setup", "lists"] as const).flatMap((phase) => {
    const ms = timings[`${phase}_ms`];
    return ms === undefined ? [] : [`${phase} ${(ms / 1000).toFixed(1)}s`];
  });
  return `${[...phases, ...(url === undefined ? [] : [url])].join(", ")}${log === null ? "" : `  (log ${log})`}`;
}
