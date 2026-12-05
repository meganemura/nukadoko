import type { Conditions } from "../condition/condition.js";
import { commandWords, type ProgramReach, type ProgramRecipe, type ServiceRecipe } from "../config/program-schema.js";

// Responsibility: fill the placeholders a program writes in its
// commands and its env (docs/spec.md "Program"), and name each one a system
// has no value for before anything runs. Pure: values in, text out.
// Boundary: which values a running system has is src/program/system.ts's;
// which systems a command checks is the command's.
//
// Only the seven names below and `{condition.<name>}` are placeholders.
// Any other text in braces is left as written, so a command that passes
// JSON or a shell brace needs no escape. A placeholder this system has no
// value for (`{port}` or `{url}` in a system with neither `serve` nor
// `url`, `{events}` in a system nukadoko does not serve, anything but
// `{root}` in a build command) is refused by name instead of becoming an
// empty string, which would start a server on no port, point a database
// at no directory, or leave a program writing its events where nobody
// reads them.
//
// `{events}` is the file the program appends its execution events to
// (docs/execution-events.md). nukadoko makes it only for a system it
// serves, and only when the program names `{events}`
// (`namesPlaceholder`): it sets no variable a program did not ask for,
// and a program that writes no events gets no file.
//
// Every system with a URL has a port: the one nukadoko gave `serve`, or the
// port of the `url` (written, or the scheme's), so an environment that
// swaps `serve` for `url` keeps the top level's `PORT: "{port}"`.
//
// `{condition.<name>}` is the environment's own value for one of its
// `conditions`, as text: `true`, `false`, or the string. A program
// that derives its switch from it (`env: { BANNER: "{condition.banner}" }`)
// cannot declare one side of a switch and run the other, which is what a
// condition is trusted to say (docs/spec.md "Verdicts"). A condition the
// environment does not declare has no value here, though a tag reads it
// as off: an empty or made-up "false" would set a switch nobody declared.
//
// `{service.<name>.url}` and `{service.<name>.port}` are another
// service's address, which every service knows before any of them runs a
// command (src/program/system.ts): a service names the others in its env,
// so two that call each other need no order. A service the program does
// not write, or one with neither `serve` nor `url`, has no address.
//
// Which placeholders a system has follows from its recipe alone, so the
// refusal does not wait for a system to start: `placeholderGaps` names
// each one from the recipe, and `nuka check`, `nuka run`, and `nuka do`
// refuse, for the systems they resolve, before a build or a prepare
// command has run.

export const PLACEHOLDER_NAMES = ["port", "url", "dir", "root", "system", "token", "events"] as const;

/** The prefix of the placeholder that names one condition of the system's
 * environment: `{condition.banner}`. */
export const CONDITION_PLACEHOLDER_PREFIX = "condition.";

/** The prefix of the placeholders that name another service's address:
 * `{service.shop.url}`, `{service.shop.port}`. */
export const SERVICE_PLACEHOLDER_PREFIX = "service.";

export type PlaceholderName =
  | (typeof PLACEHOLDER_NAMES)[number]
  | `${typeof CONDITION_PLACEHOLDER_PREFIX}${string}`
  | `${typeof SERVICE_PLACEHOLDER_PREFIX}${string}.${"url" | "port"}`;

/** One service's address, as text. */
export interface ServiceAddressValues {
  readonly url?: string;
  readonly port?: string;
}

/** The values one system fills: one per fixed name it has, the
 * conditions its environment declares, which fill `{condition.<name>}`,
 * and every service's address, which fills `{service.<name>.url}`. */
export type PlaceholderValues = Readonly<Partial<Record<(typeof PLACEHOLDER_NAMES)[number], string>>> & {
  readonly conditions?: Conditions | undefined;
  readonly services?: Readonly<Record<string, ServiceAddressValues>> | undefined;
};

// A condition's name is CONDITION_NAME_PATTERN's character set, and a
// service's SERVICE_NAME_PATTERN's.
const PLACEHOLDER = new RegExp(
  `\\{(${PLACEHOLDER_NAMES.join("|")}|${CONDITION_PLACEHOLDER_PREFIX.replace(".", "\\.")}[A-Za-z0-9_.-]+|${SERVICE_PLACEHOLDER_PREFIX.replace(".", "\\.")}[a-z0-9_-]+\\.(?:url|port))\\}`,
  "g",
);

/** The service and the field a `{service.<name>.<field>}` names. */
function serviceField(name: string): { readonly service: string; readonly field: "url" | "port" } {
  const rest = name.slice(SERVICE_PLACEHOLDER_PREFIX.length);
  const dot = rest.lastIndexOf(".");
  return { service: rest.slice(0, dot), field: rest.slice(dot + 1) as "url" | "port" };
}

/** The text a placeholder fills, or `undefined` when `values` has none. */
function valueOf(name: PlaceholderName, values: PlaceholderValues): string | undefined {
  if (name.startsWith(SERVICE_PLACEHOLDER_PREFIX)) {
    const { service, field } = serviceField(name);
    const address = values.services !== undefined && Object.hasOwn(values.services, service) ? values.services[service] : undefined;
    return address?.[field];
  }
  if (!name.startsWith(CONDITION_PLACEHOLDER_PREFIX)) return values[name as (typeof PLACEHOLDER_NAMES)[number]];
  const condition = name.slice(CONDITION_PLACEHOLDER_PREFIX.length);
  const conditions = values.conditions;
  return conditions !== undefined && Object.hasOwn(conditions, condition) ? String(conditions[condition]) : undefined;
}

/** `text` with each placeholder replaced by its value, or the first
 * placeholder `values` has none for. */
export function fillPlaceholders(text: string, values: PlaceholderValues): { readonly text: string } | { readonly missing: PlaceholderName } {
  let missing: PlaceholderName | undefined;
  const filled = text.replace(PLACEHOLDER, (whole, name: PlaceholderName) => {
    const value = valueOf(name, values);
    if (value === undefined) {
      missing ??= name;
      return whole;
    }
    return value;
  });
  return missing === undefined ? { text: filled } : { missing };
}

/** A field of a recipe that names a placeholder its system has no value for. */
export interface PlaceholderGap {
  /** The field, as a message names it: `build[0]`, `prepare[1]`,
   * `serve.command`, `lists.routes`, or `env.PORT`. */
  readonly where: string;
  readonly name: PlaceholderName;
  /** Why the system has no value for it. */
  readonly why: string;
}

const BUILD_WHY = "build runs once per tree, before any system exists";
const NO_URL_WHY = "this system has neither serve nor url";
const URL_EVENTS_WHY = "nukadoko does not start this system's program, so it reads no file the program writes";

/** Why a system of `reach` has no value for `name`, or `undefined` when it
 * has one. A build has `{root}` alone. */
export function placeholderAbsence(name: PlaceholderName, reach: ServiceRecipe["reach"]["kind"] | "build"): string | undefined {
  if (reach === "build") return name === "root" ? undefined : BUILD_WHY;
  if ((name === "port" || name === "url" || name === "events") && reach === "none") return NO_URL_WHY;
  if (name === "events" && reach === "url") return URL_EVENTS_WHY;
  return undefined;
}

/** Why a service of a system whose services are `peers` (each one's
 * reach, by name) has no value for `{service.<name>.<field>}`, or
 * `undefined` when it has one. */
function serviceAbsence(name: string, peers: ReadonlyMap<string, ProgramReach["kind"]>): string | undefined {
  const { service } = serviceField(name);
  const reach = peers.get(service);
  if (reach === undefined) {
    const names = [...peers.keys()];
    return `the program has no service "${service}" (${names.length === 1 ? "its one service is" : "its services are"} ${names.join(", ")})`;
  }
  if (reach === "none") return `service ${service} has neither serve nor url`;
  return undefined;
}

/** Why a system whose environment declares `conditions` has no value for
 * `{condition.<name>}`, or `undefined` when it has one. */
function conditionAbsence(name: string, conditions: Conditions | undefined): string | undefined {
  if (conditions !== undefined && Object.hasOwn(conditions, name)) return undefined;
  return `its environment declares no condition "${name}" under conditions`;
}

/** One service's own recipe, as a walk over its fields reads it. */
type ServiceFieldsOf = Pick<ServiceRecipe, "build" | "prepare" | "reach" | "env"> & {
  readonly lists?: ServiceRecipe["lists"] | undefined;
};

/** Every field of one service that holds text a placeholder can stand in,
 * in the order the system would reach them: build, prepare, serve, lists,
 * then env. A `lists` command runs only in a system nukadoko serves, so
 * only a served system's are read. */
function serviceFields(recipe: ServiceFieldsOf): { readonly where: string; readonly texts: readonly string[]; readonly reach: ServiceRecipe["reach"]["kind"] | "build" }[] {
  return [
    ...recipe.build.map(({ command }, index) => ({ where: `build[${index}]`, texts: commandWords(command), reach: "build" as const })),
    ...recipe.prepare.map(({ command }, index) => ({ where: `prepare[${index}]`, texts: commandWords(command), reach: recipe.reach.kind })),
    ...(recipe.reach.kind === "serve" ? [{ where: "serve.command", texts: commandWords(recipe.reach.serve.command), reach: recipe.reach.kind }] : []),
    ...(recipe.reach.kind === "serve" ? (recipe.lists ?? []).map(({ kind, command }) => ({ where: `lists.${kind}`, texts: commandWords(command), reach: recipe.reach.kind })) : []),
    ...Object.entries(recipe.env).map(([key, value]) => ({ where: `env.${key}`, texts: [value], reach: recipe.reach.kind })),
  ];
}

/** Each field of one service, and each placeholder it names, that its
 * system has no value for, in the order the system would reach them. A
 * placeholder named twice in one field is one gap. */
export function placeholderGaps(
  recipe: ServiceFieldsOf & {
    readonly conditions?: Conditions | undefined;
    /** Every service of the system, this one among them, by name, with
     * its reach: what `{service.<name>.url}` can name. */
    readonly peers?: ReadonlyMap<string, ProgramReach["kind"]> | undefined;
  },
): PlaceholderGap[] {
  const peers = recipe.peers ?? new Map<string, ProgramReach["kind"]>();
  const fields = serviceFields(recipe);
  const gaps: PlaceholderGap[] = [];
  for (const field of fields) {
    const seen = new Set<PlaceholderName>();
    for (const text of field.texts) {
      for (const match of text.matchAll(PLACEHOLDER)) {
        const name = match[1] as PlaceholderName;
        if (seen.has(name)) continue;
        seen.add(name);
        const why =
          field.reach === "build"
            ? placeholderAbsence(name, field.reach)
            : name.startsWith(CONDITION_PLACEHOLDER_PREFIX)
              ? conditionAbsence(name.slice(CONDITION_PLACEHOLDER_PREFIX.length), recipe.conditions)
              : name.startsWith(SERVICE_PLACEHOLDER_PREFIX)
                ? serviceAbsence(name, peers)
                : placeholderAbsence(name, field.reach);
        if (why !== undefined) gaps.push({ where: field.where, name, why });
      }
    }
  }
  return gaps;
}

/** Every gap of every service of `recipe`, service by service in the
 * program's order. With more than one service, each gap's `where` names
 * its service (`services.shop.env.PORT`), so a message says which
 * service to edit; a program of one service keeps the field alone. */
export function recipeGaps(recipe: Pick<ProgramRecipe, "services" | "conditions">): PlaceholderGap[] {
  const named = recipe.services.length > 1;
  const peers = new Map(recipe.services.map((service) => [service.name, service.reach.kind] as const));
  return recipe.services.flatMap((service) =>
    placeholderGaps({ ...service, conditions: recipe.conditions, peers }).map((gap) => (named ? { ...gap, where: `services.${service.name}.${gap.where}` } : gap)),
  );
}

/** The placeholders an earlier release named differently, each old name
 * with the name it carries now. `{world}` became `{system}` when one pass
 * of a run against one program stopped sharing a word with the compat
 * World. Nothing fills a name nukadoko does not know, so a config that
 * still writes the old one would hand its program those characters as
 * they stand, and a run against the wrong directory looks like a defect
 * of the program: it is refused by name instead. */
export const RENAMED_PLACEHOLDERS: Readonly<Record<string, (typeof PLACEHOLDER_NAMES)[number]>> = { world: "system" };

const RENAMED_PLACEHOLDER = new RegExp(`\\{(${Object.keys(RENAMED_PLACEHOLDERS).join("|")})\\}`, "g");

/** One field of a service that names a placeholder a release renamed. */
export interface RenamedPlaceholder {
  /** The field, as a message names it, the way a gap's `where` is. */
  readonly where: string;
  /** The name the field writes, and the name it has now. */
  readonly was: string;
  readonly now: string;
}

/** Each field of every service of `recipe` that names a renamed
 * placeholder, service by service, `where` naming the service the way a
 * gap's does. A name written twice in one field is one entry. */
export function recipeRenamedPlaceholders(recipe: Pick<ProgramRecipe, "services">): RenamedPlaceholder[] {
  const named = recipe.services.length > 1;
  return recipe.services.flatMap((service) =>
    serviceFields(service).flatMap((field) => {
      const seen = new Set<string>();
      return field.texts.flatMap((text) =>
        [...text.matchAll(RENAMED_PLACEHOLDER)].flatMap((match) => {
          const was = match[1] as string;
          if (seen.has(was)) return [];
          seen.add(was);
          const where = named ? `services.${service.name}.${field.where}` : field.where;
          return [{ where, was, now: RENAMED_PLACEHOLDERS[was] as string }];
        }),
      );
    }),
  );
}

/** One renamed placeholder as a sentence: `env.DATA_DIR names {world},
 * which is {system} now`. */
export function describeRenamedPlaceholder(renamed: RenamedPlaceholder): string {
  return `${renamed.where} names {${renamed.was}}, which is {${renamed.now}} now`;
}

/** The refusal for the systems a command is about to start when one of
 * them names a renamed placeholder: every one in one message, and the
 * edit for the first. `undefined` when none does. */
export function renamedPlaceholderRefusal(
  systems: readonly { readonly name: string; readonly recipe: Pick<ProgramRecipe, "services"> }[],
  programFile: string,
): { readonly message: string; readonly fix: string } | undefined {
  const all = systems.flatMap((system) => recipeRenamedPlaceholders(system.recipe).map((renamed) => ({ system: system.name, renamed })));
  const first = all[0];
  if (first === undefined) return undefined;
  return {
    message: `${all.map(({ system, renamed }) => `system ${system}: ${describeRenamedPlaceholder(renamed)}`).join("; ")}; nothing ran`,
    fix: renamedPlaceholderFix(first.renamed, programFile),
  };
}

/** The edit that closes one renamed placeholder. */
export function renamedPlaceholderFix(renamed: RenamedPlaceholder, programFile: string): string {
  return `Write {${renamed.now}} in ${renamed.where} of ${programFile}, in place of {${renamed.was}}.`;
}

/** Whether a gap's field is a build command, whichever service it is of. */
function inBuild(gap: PlaceholderGap): boolean {
  return /(^|\.)build\[/.test(gap.where);
}

/** Whether `text`, as the program wrote it, names placeholder
 * `name`. */
export function textNamesPlaceholder(text: string, name: (typeof PLACEHOLDER_NAMES)[number]): boolean {
  return [...text.matchAll(PLACEHOLDER)].some((match) => match[1] === name);
}

/** Whether `recipe`, one service's, names placeholder `name` in a field
 * its system fills: `env`, `prepare`, or `serve.command`. */
export function namesPlaceholder(recipe: Pick<ServiceRecipe, "prepare" | "reach" | "env">, name: (typeof PLACEHOLDER_NAMES)[number]): boolean {
  const texts = [
    ...recipe.prepare.flatMap(({ command }) => commandWords(command)),
    ...(recipe.reach.kind === "serve" ? commandWords(recipe.reach.serve.command) : []),
    ...Object.values(recipe.env),
  ];
  return texts.some((text) => textNamesPlaceholder(text, name));
}

/** One gap as a sentence: `prepare[1] names {port}, which has no value
 * here: this system does not serve`. */
export function describePlaceholderGap(gap: PlaceholderGap): string {
  return `${gap.where} names {${gap.name}}, which has no value here: ${gap.why}`;
}

/** The refusal for the systems a command is about to start, before any of
 * them runs a command: every gap of every system in one message, and the
 * edit for the first. `undefined` when no system has a gap. */
export function placeholderRefusal(
  systems: readonly { readonly name: string; readonly recipe: Parameters<typeof recipeGaps>[0] }[],
  programFile: string,
  environments: ProgramEnvironments,
): { readonly message: string; readonly fix: string; readonly first: { readonly system: string; readonly gap: PlaceholderGap } } | undefined {
  const gaps = systems.flatMap((system) => recipeGaps(system.recipe).map((gap) => ({ system: system.name, gap })));
  const first = gaps[0];
  if (first === undefined) return undefined;
  return {
    message: `${gaps.map(({ system, gap }) => `system ${system}: ${describePlaceholderGap(gap)}`).join("; ")}; nothing ran`,
    fix: placeholderGapFix(first.gap, first.system, programFile, environments),
    first,
  };
}

/** The edit for a `{condition.<name>}` gap in a system that is no
 * environment of the program: the default system when `environments`
 * has no `default` entry. Such a system declares no conditions, and the
 * file has no place to declare one for it, so the edit is to run in an
 * environment that declares the condition. `environment` is the first of
 * them, for a command to name; `undefined` when none does. `undefined` as
 * a whole for any other gap, which `placeholderGapFix` covers. */
export function conditionOutsideEnvironmentsFix(
  gap: PlaceholderGap,
  environments: ProgramEnvironments,
  programFile: string,
): { readonly fix: string; readonly environment: string | undefined } | undefined {
  if (!gap.name.startsWith(CONDITION_PLACEHOLDER_PREFIX) || inBuild(gap)) return undefined;
  const condition = gap.name.slice(CONDITION_PLACEHOLDER_PREFIX.length);
  const declaring = Object.entries(environments)
    .filter(([, environment]) => environment.conditions !== undefined && Object.hasOwn(environment.conditions, condition))
    .map(([name]) => name);
  const outside = "The default system declares no conditions, and only an environment can";
  if (declaring.length === 0) {
    return {
      fix: `${outside}; none in ${programFile} declares ${condition}. Declare it under conditions of an environment, or remove {${gap.name}} from ${gap.where}.`,
      environment: undefined,
    };
  }
  return {
    fix: `${outside}: ${declaring.join(", ")} ${declaring.length === 1 ? "declares" : "declare"} ${condition}. Name one with --env, or remove {${gap.name}} from ${gap.where}.`,
    environment: declaring[0],
  };
}

/** The program's `environments`, as far as a fix reads them. */
export type ProgramEnvironments = Readonly<Record<string, { readonly conditions?: Conditions | undefined }>>;

/** The edit that closes `gap` in system `system` of `programFile`: it names
 * only what the system lacks. Outside a build, only a system with neither
 * `serve` nor `url` lacks a value (`placeholderAbsence`), so the edit
 * offers either one; a system that has one of them is never told to add
 * the other, which the file refuses beside it. A condition is declared on
 * the system's environment, and a system that is no entry of `environments`
 * is sent to one that declares it. */
export function placeholderGapFix(gap: PlaceholderGap, system: string, programFile: string, environments: ProgramEnvironments): string {
  if (!Object.hasOwn(environments, system)) {
    const outside = conditionOutsideEnvironmentsFix(gap, environments, programFile);
    if (outside !== undefined) return outside.fix;
  }
  if (gap.name.startsWith(CONDITION_PLACEHOLDER_PREFIX) && !inBuild(gap)) {
    const condition = gap.name.slice(CONDITION_PLACEHOLDER_PREFIX.length);
    return `Declare ${condition} under conditions of system ${system} in ${programFile}, or remove {${gap.name}} from ${gap.where}.`;
  }
  if (inBuild(gap)) {
    return `Write only {root} in ${gap.where} of ${programFile}, or move the command to prepare, which runs once per system.`;
  }
  if (gap.name.startsWith(SERVICE_PLACEHOLDER_PREFIX)) {
    return `Remove {${gap.name}} from ${gap.where} of ${programFile}, or name a service of system ${system} that has serve or url.`;
  }
  if (gap.name === "events") {
    // A url system is told to serve in place of its url, never beside it,
    // which the file refuses.
    const edit = gap.why === URL_EVENTS_WHY ? `serve system ${system} in place of its url` : `give system ${system} serve`;
    return `Remove {events} from ${gap.where} of ${programFile}, or ${edit}: nukadoko makes the events file only for a program it starts.`;
  }
  return `Remove {${gap.name}} from ${gap.where} of ${programFile}, or give system ${system} serve or url.`;
}
