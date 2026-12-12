import { z } from "zod";
import type { ProgramService, SetupResult } from "../step/context.js";
import { MAX_TIMER_DELAY_MS, MAX_TIMER_DELAY_REASON } from "../timer/max-delay.js";
import { BOOLEAN_TEXTS, CONDITION_NAME_PATTERN, CONDITION_VALUE_PATTERN, type Conditions } from "../condition/condition.js";
import { LIST_KINDS, type ListKind } from "../execution-events/lists.js";
// Responsibility: the validated shape of what the program function of
// nukadoko.config.ts returns (docs/spec.md "Program"): how nukadoko builds, prepares, starts,
// or reaches the program under test, the environment its processes get,
// and the named environments that override any of it. Boundary: shape
// only. Layering an environment over the top level is
// src/environment/resolve-environment.ts's job, and running a recipe is
// src/program/system.ts's.
//
// The program lives in a file of its own, apart from nukadoko.config.ts,
// because the config holds the criteria (features, steps, fixtures) and a
// run compares criteria across commits: with the recipe in the config, a
// change to how the program builds counted as a change to every criterion,
// and a run that read an older tree's config found no recipe at all.

// Same character set as a config name that is written on the command line
// and into every record (`--env <name>`, a system's directory).
const ENVIRONMENT_NAME_PATTERN = /^[a-z0-9_-]+$/;
/** A service's name, written into every record and into its directory
 * (`systems/<environment>/<service>/`), so the same characters. */
export const SERVICE_NAME_PATTERN = /^[a-z0-9_-]+$/;

/** A command: an argv array, or a string split on whitespace. Neither goes
 * through a shell, so what runs does not depend on the host's shell; a
 * project that needs one writes `["sh", "-c", "..."]`. */
export type Command = string | readonly string[];

/** A command split into its words: an array as written, a string on
 * whitespace alone. A quoting rule would need a shell-words parser, which
 * is a dependency, and a shell would make what runs depend on the host.
 * Pure. */
export function commandWords(command: Command): string[] {
  return typeof command === "string" ? command.split(/\s+/).filter((word) => word !== "") : [...command];
}

const commandSchema = z
  .union([z.string(), z.array(z.string())])
  .refine((command) => (commandWords(command)[0] ?? "") !== "", { message: "must name a program to run" });

/** How long a `build` or `prepare` command may run, a `setup` take, and
 * a `url` function take, unless the program says otherwise. A phase
 * with no limit left a run waiting on a command that never ended, with
 * nothing on the terminal to say which. */
export const DEFAULT_COMMAND_TIMEOUT_MS = 600_000;
export const DEFAULT_SETUP_TIMEOUT_MS = 60_000;
export const DEFAULT_URL_TIMEOUT_MS = 60_000;
/** How long a `lists` command may run: a list is read while the system
 * waits to run its first scenario. */
export const DEFAULT_LIST_TIMEOUT_MS = 60_000;

/** Every `timeout_ms` of the file: whole milliseconds, from 1 to the
 * longest delay a timer keeps (src/timer/max-delay.ts), refused when the
 * file is read rather than firing after 1 ms. */
const timeoutSchema = z
  .number()
  .int("must be a whole number of milliseconds")
  .min(1, "must be at least 1 ms")
  .max(MAX_TIMER_DELAY_MS, `must be ${MAX_TIMER_DELAY_REASON}`);

/** A `build` or `prepare` entry: a command, or a command with a
 * `timeout_ms` of its own. */
const stepCommandSchema = z.union([commandSchema, z.object({ command: commandSchema, timeout_ms: timeoutSchema.optional() }).strict()]);

/** A command with its limit, as a system runs it. */
export interface TimedCommand {
  readonly command: Command;
  readonly timeout_ms: number;
}

function timedCommand(entry: z.infer<typeof stepCommandSchema>, timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS): TimedCommand {
  if (typeof entry === "string" || Array.isArray(entry)) return { command: entry, timeout_ms: timeoutMs };
  return { command: entry.command, timeout_ms: entry.timeout_ms ?? timeoutMs };
}

/** `lists`: one command per kind of list the program prints
 * (src/execution-events/lists.ts), each a `build` entry's shape. */
const listsSchema = z
  .object({ routes: stepCommandSchema.optional(), flags: stepCommandSchema.optional(), tables: stepCommandSchema.optional() } satisfies Record<ListKind, unknown>)
  .strict();

/** A list a system reads, with its command and limit. */
export interface ProgramList extends TimedCommand {
  readonly kind: ListKind;
}

/** What a `url` function knows before the program is reached. */
export interface ProgramSystemPlace {
  /** The environment this system runs: `default` without `--env`. */
  readonly name: string;
  /** The service the function answers for: `main` for a program that
   * writes no `services`. `setup` gets the primary's name. */
  readonly service: string;
  /** The directory the service's commands run in: the root of the tree the
   * program is built from, unless the service names a `root`. */
  readonly root: string;
  /** The service's own directory, for its state:
   * `.nukadoko/runs/<run_id>/systems/<name>/<service>/`. */
  readonly dir: string;
  /** Aborted when nukadoko abandons the function: at its `timeout_ms`, or
   * when a signal stops the start. nukadoko cannot stop a function from
   * outside, so one that does not honour this signal goes on running. */
  readonly signal: AbortSignal;
  /** Whose code the system runs: `"base"` for the base system of `nuka run
   * --base`, built from the ref, and `"head"` for every other system. A
   * `url` function that has no URL for the base gives nothing back, and
   * the base system then runs no cell (docs/spec.md "Verdicts"). */
  readonly tree: "head" | "base";
}

/** The system `setup` receives, once its program answers. */
export interface ProgramSystem extends ProgramSystemPlace {
  /** The system's base URL, `undefined` for a system with neither `serve` nor `url`. */
  readonly url: string | undefined;
  /** The system's port, the value of `{port}`: the one nukadoko gave
   * `serve`, or the port of `url` (written, or 443 for `https:` and 80 for
   * `http:`); `undefined` for a system with neither. */
  readonly port: number | undefined;
  /** What the steps' `env` fixture holds: the environment's env files,
   * then the primary service's `env` with its placeholders filled, minus
   * the variables whose value names `{events}`. `setup` is the program's
   * first client, so it reads what a step reads, down to a test API token
   * an env file keeps for a shared environment. */
  readonly env: Readonly<Record<string, string>>;
  /** Every service of the system by name, the primary among them. */
  readonly services: Readonly<Record<string, ProgramService>>;
  /** The environment's `conditions`, the facts a scenario's `@with:` and
   * `@without:` tags name (src/condition/condition.ts). `setup` switches
   * each one for the system it is making, so a scenario names a switch
   * with a tag and no step branches on the environment. Empty for an
   * environment that declares none. */
  readonly conditions: Readonly<Record<string, boolean | string>>;
}

// One service as `setup` and a step's `services` fixture read it. It is
// declared with the step contract, which sits below config.
export type { ProgramService };

/** What a `url` function gives back: a URL, or nothing, which only a base
 * system may be given. */
export type ProgramUrlAnswer = string | undefined | null;
export type ProgramUrl = string | ((system: ProgramSystemPlace) => ProgramUrlAnswer | Promise<ProgramUrlAnswer>);

/** What `setup` gives back, declared with the step contract that reads
 * it (src/step/context.ts), and re-exported here so one import names the
 * program's own shapes. */
export type { SetupResult };

export type ProgramSetup = (system: ProgramSystem) => SetupResult | void | Promise<SetupResult | void>;

/** How far the code that runs with the scenarios may reach into the
 * program: `"url"` for a system where a service URL is the only way, so
 * `runCommand` is refused (src/context/steps-reach.ts); `"any"`, the
 * default, where a step may also run the program's command line. */
export type StepsReach = "url" | "any";

/** The one value `stepsReach` may not be is a word that is neither, and a
 * program that writes it says so where the file is read. */
const stepsReachSchema = z.enum(["url", "any"], {
  message: 'must be "url" (a step reaches each service only at its URL) or "any"',
});

const HTTP_URL = 'must be an http: or https: URL, such as "http://localhost:3000"';

/** Why `url` cannot be a system's URL, or `undefined` when it can be. Only
 * an `http:` or `https:` URL is one: a request to anything else is never
 * a request to the system, so nothing would carry a `traceparent` and no
 * step would say why. A user or a password in it is refused too: `fetch`
 * refuses such a URL, and every record that names the system's URL would
 * show the password. The reason never quotes the URL, for that password.
 * Pure. */
export function programUrlProblem(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return HTTP_URL;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return HTTP_URL;
  if (parsed.username !== "" || parsed.password !== "") {
    return "must not hold a user or a password: fetch refuses such a URL, and every record names the system's URL; a step sends credentials itself, from an env file";
  }
  return undefined;
}

/** The port a request to `url` goes to: the one it writes, or its
 * scheme's, 443 for `https:` and 80 for `http:`. `url` is one
 * `programUrlProblem` accepts. Pure. */
export function urlPort(url: string): number {
  const parsed = new URL(url);
  if (parsed.port !== "") return Number(parsed.port);
  return parsed.protocol === "https:" ? 443 : 80;
}

// Any origin serves as the system's here: `ready` is checked before the
// system has a port.
const SOME_SYSTEM = new URL("http://localhost:1");

/** Why `ready` cannot be the path nukadoko polls, or `undefined` when it
 * can be. It has to stay on the system's server once resolved against the
 * system's URL: `//example.com/up`, or `/\example.com/up`, whose
 * backslash a URL parser reads as a slash, would send the ready check to
 * another host, which could answer for a program that never started.
 * Pure. */
export function readyPathProblem(ready: string): string | undefined {
  if (!ready.startsWith("/")) return 'must be a path starting with "/"';
  let resolved: URL;
  try {
    resolved = new URL(ready, SOME_SYSTEM);
  } catch {
    return 'must be a path starting with "/"';
  }
  if (resolved.origin !== SOME_SYSTEM.origin) {
    return 'must be a path on the system\'s own server, starting with one "/": a second "/" or a "\\" after it names another host';
  }
  return undefined;
}

/** A zod refinement that adds `problem`'s reason as the issue. */
function refusedBy(problem: (value: string) => string | undefined) {
  return (value: string, ctx: z.RefinementCtx): void => {
    const reason = problem(value);
    if (reason !== undefined) ctx.addIssue({ code: "custom", message: reason });
  };
}

/** `serve`'s defaults, applied when `serve` is written. */
export const DEFAULT_SERVE_TIMEOUT_MS = 60_000;

const serveSchema = z
  .object({
    command: commandSchema,
    /** `"auto"` takes a free port for each system. A number is checked
     * before the program starts: a port something already answers on would
     * send every request to a server nukadoko did not start. */
    port: z.union([z.literal("auto"), z.number().int().min(1).max(65_535)]).default("auto"),
    /** The path that answers 2xx once the program can take requests. */
    ready: z.string().superRefine(refusedBy(readyPathProblem)).default("/"),
    timeout_ms: timeoutSchema.default(DEFAULT_SERVE_TIMEOUT_MS),
  })
  .strict();

const functionSchema = <T>(message: string) => z.custom<T>((value) => typeof value === "function", { message });

const urlFunctionSchema = functionSchema<(system: ProgramSystemPlace) => ProgramUrlAnswer | Promise<ProgramUrlAnswer>>("must be a URL or a function returning one");
const setupFunctionSchema = functionSchema<ProgramSetup>("must be a function");

/** What one service is: how nukadoko builds, prepares, and starts it, or
 * where it reaches it. A program that writes no `services` writes these at
 * its top level, for its one service. */
const serviceFields = {
  /** Run once per tree per run, in the service's root, before any system. */
  build: z.array(stepCommandSchema).optional(),
  /** Run once per system, in the service's root, with the service's env. */
  prepare: z.array(stepCommandSchema).optional(),
  serve: serveSchema.optional(),
  /** A program nukadoko does not start: a remote server, a deployed
   * preview. A function may take `timeout_ms` beside it as `resolve`. */
  url: z
    .union([
      z.string().superRefine(refusedBy(programUrlProblem)),
      urlFunctionSchema,
      z.object({ resolve: urlFunctionSchema, timeout_ms: timeoutSchema.optional() }).strict(),
    ])
    .optional(),
  env: z.record(z.string(), z.string()).optional(),
  /** Run once per served system with an events file, after `setup`, with
   * the system's env: each prints the program's places of one kind
   * (docs/spec.md "Lists"). */
  lists: listsSchema.optional(),
};

/** The fields of `serviceFields` that belong to one service alone: `env`
 * is the program's too, under every service's own. */
const SERVICE_ONLY_FIELDS = ["build", "prepare", "serve", "url", "lists"] as const;

const programFields = {
  ...serviceFields,
  /** A function, or one with a `timeout_ms` of its own as `run`. */
  setup: z.union([setupFunctionSchema, z.object({ run: setupFunctionSchema, timeout_ms: timeoutSchema.optional() }).strict()]).optional(),
  /** How far the code that runs with the scenarios may reach into the
   * program; `"any"` when the program writes none. */
  stepsReach: stepsReachSchema.optional(),
};

/** The directory a service's commands run in: relative to the tree's
 * root, or absolute. */
const rootSchema = z.string().min(1, { message: "must name a directory; leave it out for the tree's root" });

/** A field `external: true` leaves a service without, by name. */
const NOT_EXTERNAL_FIELDS = ["root", "build", "prepare", "serve", "env", "lists"] as const;

/** A service nukadoko only reaches has a `url` and nothing else: it runs
 * none of its commands and starts no process to give an env. */
function externalOnlyUrl(value: { external?: true | undefined; url?: unknown } & Partial<Record<(typeof NOT_EXTERNAL_FIELDS)[number], unknown>>, ctx: z.RefinementCtx): void {
  if (value.external !== true) return;
  for (const field of NOT_EXTERNAL_FIELDS) {
    if (value[field] !== undefined) {
      ctx.addIssue({ code: "custom", path: [field], message: "is not a field of a service with external: true, which nukadoko only reaches at its url and runs nothing of" });
    }
  }
  if (value.url === undefined) ctx.addIssue({ code: "custom", path: ["url"], message: "is required for a service with external: true: it is where nukadoko reaches the service" });
}

const serviceSchema = z
  .object({
    ...serviceFields,
    root: rootSchema.optional(),
    /** A service whose code nukadoko does not know: one it reaches at a
     * `url` and never builds, starts, or rebuilds for `nuka run --base`. */
    external: z.literal(true).optional(),
  })
  .strict()
  .superRefine(serveOrUrl)
  .superRefine(externalOnlyUrl);

/** One service's fields in an environment, over the top level's. */
const environmentServiceSchema = z
  .object({ ...serviceFields, root: rootSchema.optional() })
  .strict()
  .superRefine(serveOrUrl);

function serveOrUrl(value: { serve?: unknown; url?: unknown }, ctx: z.RefinementCtx): void {
  if (value.serve !== undefined && value.url !== undefined) {
    ctx.addIssue({
      code: "custom",
      message: "serve and url are two ways to reach the program: serve starts it, url names one nukadoko does not start. Keep one.",
      path: ["url"],
    });
  }
}

/** What an environment sets up, as facts a scenario's `@with:` and
 * `@without:` tags name (src/condition/condition.ts). Each value is one
 * a tag reads one way: a boolean, or a string `@with:<name>=<value>` can
 * name, which holds no whitespace and no `@` (Gherkin splits a tag at
 * either). The strings "true" and "false" are refused, not read: a string
 * meets `@with:<name>`, so "false" would read as on, and the boolean is
 * what the author meant. */
const conditionValueSchema = z.union([
  z.boolean(),
  z
    .string()
    .regex(CONDITION_VALUE_PATTERN, { message: "must be true, false, or a value with no whitespace and no \"@\", as @with:<name>=<value> names it" })
    .refine((value) => !BOOLEAN_TEXTS.has(value), {
      message: "is a boolean written as a string, which @with:<name> reads as on whatever it says: write the boolean, without quotes",
    }),
]);

const conditionsSchema = z
  .record(z.string(), conditionValueSchema)
  .superRefine((conditions, ctx) => {
    // A key refused by the record's own key schema reads "Invalid key in
    // record", which names no rule, so the name is checked here instead.
    for (const name of Object.keys(conditions)) {
      if (!CONDITION_NAME_PATTERN.test(name)) {
        ctx.addIssue({ code: "custom", path: [name], message: 'must be a condition name of letters, digits, "_", ".", or "-", as @with:<name> names it' });
      }
    }
  });

const environmentSchema = z
  .object({
    ...programFields,
    conditions: conditionsSchema.optional(),
    policy: z.literal("read-only").optional(),
    envFiles: z.array(z.string()).optional(),
    version: functionSchema<() => string | Promise<string>>("must be a function returning string | Promise<string>").optional(),
    /** What the environment changes of each service, by name. */
    services: z.record(z.string(), environmentServiceSchema).optional(),
  })
  .strict()
  .superRefine(serveOrUrl);

/** `defaultEnvironments` names environments of this file, each once.
 * `default` is the top level's name wherever an environment is named
 * (`--env default`), so it may be named whether or not `environments`
 * defines it. */
function defaultEnvironmentsNamed(value: { defaultEnvironments?: readonly string[] | undefined; environments?: Record<string, unknown> | undefined }, ctx: z.RefinementCtx): void {
  const named = value.defaultEnvironments;
  if (named === undefined) return;
  const defined = Object.keys(value.environments ?? {});
  named.forEach((name, index) => {
    if (name !== "default" && !defined.includes(name)) {
      ctx.addIssue({
        code: "custom",
        path: ["defaultEnvironments", index],
        message: `names "${name}", which is neither default nor an environment of this file (${defined.length === 0 ? "it defines none" : `it defines ${defined.map((entry) => `"${entry}"`).join(", ")}`})`,
      });
    }
    if (named.indexOf(name) !== index) {
      ctx.addIssue({ code: "custom", path: ["defaultEnvironments", index], message: `names "${name}" more than once, which would run every scenario twice under one name` });
    }
  });
}

type ServiceInput = z.infer<typeof serviceSchema>;
type EnvironmentServiceInput = z.infer<typeof environmentServiceSchema>;

/** `services` replaces the top level's service fields, never sits beside
 * them, so one system has one way to be written; with more than one
 * service, `primary` names the one the steps reach; an environment
 * changes only services the top level names; and no two services of one
 * system take the same fixed port. */
function servicesShaped(
  value: {
    services?: Record<string, ServiceInput> | undefined;
    primary?: string | undefined;
    environments?: Record<string, { services?: Record<string, EnvironmentServiceInput> | undefined } & Partial<Record<(typeof SERVICE_ONLY_FIELDS)[number], unknown>>> | undefined;
  } & Partial<Record<(typeof SERVICE_ONLY_FIELDS)[number], unknown>>,
  ctx: z.RefinementCtx,
): void {
  const services = value.services;
  const environments = Object.entries(value.environments ?? {});
  if (services === undefined) {
    if (value.primary !== undefined) {
      ctx.addIssue({ code: "custom", path: ["primary"], message: "names one of services, and this program writes none: leave it out, or write services" });
    }
    for (const [name, environment] of environments) {
      if (environment.services !== undefined) {
        ctx.addIssue({ code: "custom", path: ["environments", name, "services"], message: "changes services, and this program writes none: write the fields the environment changes beside it" });
      }
    }
    return;
  }
  for (const field of SERVICE_ONLY_FIELDS) {
    if (value[field] !== undefined) {
      ctx.addIssue({ code: "custom", path: [field], message: "is a field of one service, and this program writes services: move it under services.<name>" });
    }
  }
  const names = Object.keys(services);
  if (names.length === 0) ctx.addIssue({ code: "custom", path: ["services"], message: "must name at least one service; leave it out for a program of one" });
  for (const name of names) {
    if (!SERVICE_NAME_PATTERN.test(name)) ctx.addIssue({ code: "custom", path: ["services", name], message: 'must be a service name of lowercase letters, digits, "_", or "-"' });
  }
  const listed = names.map((name) => `"${name}"`).join(", ");
  if (value.primary === undefined) {
    if (names.length > 1) {
      ctx.addIssue({ code: "custom", path: ["primary"], message: `must name the service the steps reach, one of ${listed}, since services names more than one` });
    }
  } else if (!Object.hasOwn(services, value.primary)) {
    ctx.addIssue({ code: "custom", path: ["primary"], message: `names "${value.primary}", which is no service of this program (it has ${listed})` });
  }
  for (const [environmentName, environment] of environments) {
    for (const field of SERVICE_ONLY_FIELDS) {
      if (environment[field] !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["environments", environmentName, field],
          message: `is a field of one service, and this program writes services: move it under environments.${environmentName}.services.<name>`,
        });
      }
    }
    for (const [name, overlay] of Object.entries(environment.services ?? {})) {
      const service = Object.hasOwn(services, name) ? services[name] : undefined;
      if (service === undefined) {
        ctx.addIssue({ code: "custom", path: ["environments", environmentName, "services", name], message: `names "${name}", which is no service of this program (it has ${listed})` });
        continue;
      }
      if (service.external !== true) continue;
      for (const field of Object.keys(overlay)) {
        if (field !== "url" && overlay[field as keyof EnvironmentServiceInput] !== undefined) {
          ctx.addIssue({
            code: "custom",
            path: ["environments", environmentName, "services", name, field],
            message: "is not a field of a service with external: true, which nukadoko only reaches at its url and runs nothing of",
          });
        }
      }
    }
  }
  // The top level's ports are checked once, for the default system; an
  // environment's only where it writes a port of its own, so a clash the
  // top level makes is named once.
  const systems: [string, Record<string, EnvironmentServiceInput> | undefined][] = [["default", undefined], ...environments.map(([name, environment]): [string, Record<string, EnvironmentServiceInput> | undefined] => [name, environment.services ?? {}])];
  for (const [systemName, overlays] of systems) {
    // Reserve inherited ports before checking any override, regardless
    // of where the service appears in the build order.
    const taken = new Map<number, string>();
    const toCheck = new Map<string, number>();
    for (const name of names) {
      const overlay = overlays !== undefined && Object.hasOwn(overlays, name) ? overlays[name] : undefined;
      const own = overlay !== undefined && (overlay.serve !== undefined || overlay.url !== undefined);
      const port = (own ? overlay.serve : services[name]!.serve)?.port;
      if (typeof port !== "number") continue;
      if (overlays !== undefined && !own) {
        if (!taken.has(port)) taken.set(port, name);
      } else {
        toCheck.set(name, port);
      }
    }
    for (const [name, port] of toCheck) {
      const other = taken.get(port);
      if (other !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: overlays === undefined ? ["services", name, "serve", "port"] : ["environments", systemName, "services", name, "serve", "port"],
          message: `is ${port}, which service ${other} takes too in system ${systemName}: two services cannot answer on one port; write port: "auto" for one of them`,
        });
      }
      if (other === undefined) taken.set(port, name);
    }
  }
}

export const programSchema = z
  .object({
    ...programFields,
    /** The program's services by name, in the order a system builds and
     * prepares them. Written instead of the top level's service fields. */
    services: z.record(z.string(), serviceSchema).optional(),
    /** The service the steps reach. Required with more than one service. */
    primary: z.string().optional(),
    environments: z.record(z.string().regex(ENVIRONMENT_NAME_PATTERN), environmentSchema).optional(),
    /** The environments a run without `--env` starts, in this order. */
    defaultEnvironments: z.array(z.string()).min(1, { message: "must name at least one environment; leave it out for the default selection" }).optional(),
  })
  .strict()
  .superRefine(serveOrUrl)
  .superRefine(defaultEnvironmentsNamed)
  .superRefine(servicesShaped);

/** The loaded program, defaults applied. */
export type Program = z.infer<typeof programSchema>;
/** One `environments` entry, defaults applied. */
export type ProgramEnvironment = NonNullable<Program["environments"]>[string];
/** What the config's `program` function returns. */
export type ProgramInput = z.input<typeof programSchema>;
/** `serve`, defaults applied. */
export type ProgramServe = z.infer<typeof serveSchema>;

/** How a system reaches its program: nukadoko starts it, it is already
 * somewhere, or there is no program to reach (a CLI tool whose steps run
 * commands, with a build to run first). One field, so a system cannot hold
 * both a server to start and a URL that ignores it. */
export type ProgramReach =
  | { readonly kind: "serve"; readonly serve: ProgramServe }
  | { readonly kind: "url"; readonly url: ProgramUrl; readonly timeout_ms: number }
  | { readonly kind: "none" };

/** Where a service's code is (docs/spec.md "Services"): a directory of
 * the tree, which `nuka run --base` builds again from the base's tree; a
 * checkout outside the repository, the same directory in every tree; or
 * nowhere nukadoko knows, for a service it only reaches at a `url`. */
export type ServiceCode =
  | { readonly kind: "tree"; readonly path: string }
  | { readonly kind: "checkout"; readonly path: string }
  | { readonly kind: "external" };

/** One service of a system, its environment's layer applied, each limit
 * filled. */
export interface ServiceRecipe {
  /** Lowercase letters, digits, `_`, and `-`: `main` for a program
   * that writes no `services`. */
  readonly name: string;
  /** The directory its commands run in, as the program writes it:
   * relative to the tree's root (`.` when it writes none), or absolute.
   * `null` for a service with `external: true`. Whether it is a
   * directory of the tree or a checkout outside it is known where the
   * tree is (src/program/service-code.ts). */
  readonly root: string | null;
  readonly build: readonly TimedCommand[];
  readonly prepare: readonly TimedCommand[];
  readonly reach: ProgramReach;
  /** One per kind `lists` names, in LIST_KINDS order. */
  readonly lists: readonly ProgramList[];
  /** The program's `env` with the service's own over it, its
   * placeholders not yet filled. */
  readonly env: Readonly<Record<string, string>>;
}

/** The name of the one service of a program that writes no `services`. */
export const MAIN_SERVICE = "main";

/** One environment's program, its layer over the top level already
 * applied (src/environment/resolve-environment.ts), each limit filled. */
export interface ProgramRecipe {
  /** At least one, in the order the program writes them. */
  readonly services: readonly ServiceRecipe[];
  /** The service the steps' `page`, `request`, and `baseURL` reach,
   * and whose env the steps get. */
  readonly primary: string;
  readonly setup: { readonly run: ProgramSetup; readonly timeout_ms: number } | undefined;
  /** The environment's `conditions`, which fill `{condition.<name>}`
   * (src/program/placeholders.ts); `undefined` when it declares none. */
  readonly conditions: Conditions | undefined;
  /** How far the code that runs with the scenarios may reach into this
   * system's program: the environment's `stepsReach`, else the top
   * level's, else `"any"`. */
  readonly stepsReach: StepsReach;
}

/** The service `recipe` names as its primary. */
export function primaryService(recipe: Pick<ProgramRecipe, "services" | "primary">): ServiceRecipe {
  const found = recipe.services.find((service) => service.name === recipe.primary);
  if (found === undefined) throw new Error(`no service ${recipe.primary} in the recipe`);
  return found;
}

type UrlField = NonNullable<Program["url"]>;
type SetupField = NonNullable<Program["setup"]>;

function reachOf(fields: { serve?: ProgramServe | undefined; url?: UrlField | undefined }): ProgramReach | undefined {
  if (fields.serve !== undefined) return { kind: "serve", serve: fields.serve };
  if (fields.url === undefined) return undefined;
  if (typeof fields.url === "string" || typeof fields.url === "function") return { kind: "url", url: fields.url, timeout_ms: DEFAULT_URL_TIMEOUT_MS };
  return { kind: "url", url: fields.url.resolve, timeout_ms: fields.url.timeout_ms ?? DEFAULT_URL_TIMEOUT_MS };
}

function listsOf(lists: Program["lists"]): readonly ProgramList[] {
  return LIST_KINDS.flatMap((kind) => {
    const entry = lists?.[kind];
    return entry === undefined ? [] : [{ kind, ...timedCommand(entry, DEFAULT_LIST_TIMEOUT_MS) }];
  });
}

function setupOf(setup: SetupField | undefined): ProgramRecipe["setup"] {
  if (setup === undefined) return undefined;
  if (typeof setup === "function") return { run: setup, timeout_ms: DEFAULT_SETUP_TIMEOUT_MS };
  return { run: setup.run, timeout_ms: setup.timeout_ms ?? DEFAULT_SETUP_TIMEOUT_MS };
}

/** One service's fields, as the top level or an environment writes them. */
type ServiceLayer = Pick<EnvironmentServiceInput, "build" | "prepare" | "serve" | "url" | "lists" | "env" | "root"> & { readonly external?: true | undefined };

/** One service, `overlay` (its environment's fields) over `top`, with
 * `env`, the program's env as its environment layers it, under both.
 * An environment that reaches the service at a `url` takes none of the
 * top level's `build`, `prepare`, or `root`: they are for the code the
 * top level starts, and a `url` reaches code nukadoko does not start, so
 * an environment that wants a build there writes its own. */
function layerService(name: string, top: ServiceLayer, overlay: ServiceLayer | undefined, env: Readonly<Record<string, string>>): ServiceRecipe {
  const reach = (overlay === undefined ? undefined : reachOf(overlay)) ?? reachOf(top) ?? { kind: "none" as const };
  if (top.external === true) return { name, root: null, build: [], prepare: [], reach, lists: [], env: {} };
  const inherited: ServiceLayer = overlay?.url !== undefined ? {} : top;
  return {
    name,
    root: overlay?.root ?? inherited.root ?? ".",
    build: (overlay?.build ?? inherited.build ?? []).map((entry) => timedCommand(entry)),
    prepare: (overlay?.prepare ?? inherited.prepare ?? []).map((entry) => timedCommand(entry)),
    reach,
    lists: listsOf(overlay?.lists ?? top.lists),
    env: { ...env, ...(top.env ?? {}), ...(overlay?.env ?? {}) },
  };
}

/** `environment`'s fields over the top level's, service by service. A
 * field the environment writes replaces the top level's, except `env`,
 * whose keys merge with the environment's winning, so an environment that
 * changes one variable does not repeat the rest. A service's env is the
 * program's `env` with its own over it. `serve` and `url` are one
 * choice: an environment that writes either replaces the top level's, and
 * one that writes `url` keeps none of the top level's `build`,
 * `prepare`, or `root` (`layerService`). An environment's `lists`
 * replaces the top level's whole, so `lists: {}` reads none there. A
 * program that writes no `services` is one service, `main`, which its
 * top level and each environment write the fields of. `stepsReach` is the
 * system's, not a service's: an environment that writes it replaces the
 * top level's. Pure. */
export function layerProgram(program: Program, environment: ProgramEnvironment | undefined): ProgramRecipe {
  const env = { ...(program.env ?? {}), ...(environment?.env ?? {}) };
  const setup = setupOf(environment?.setup ?? program.setup);
  const stepsReach = environment?.stepsReach ?? program.stepsReach ?? "any";
  if (program.services === undefined) {
    // Their env is the program's, which `env` already layers.
    const fieldsOf = (layer: ServiceLayer): ServiceLayer => ({ build: layer.build, prepare: layer.prepare, serve: layer.serve, url: layer.url, lists: layer.lists });
    const overlay = environment === undefined ? undefined : fieldsOf(environment);
    return { services: [layerService(MAIN_SERVICE, fieldsOf(program), overlay, env)], primary: MAIN_SERVICE, setup, conditions: environment?.conditions, stepsReach };
  }
  const overlays = environment?.services ?? {};
  const services = Object.entries(program.services).map(([name, service]) => layerService(name, service, Object.hasOwn(overlays, name) ? overlays[name] : undefined, env));
  return { services, primary: program.primary ?? services[0]?.name ?? MAIN_SERVICE, setup, conditions: environment?.conditions, stepsReach };
}
