import type { JsonValue } from "../record/types.js";
import { NO_MARKED_TABLES, type SystemTables } from "../execution-events/tables.js";
import type { StepsReach } from "../config/program-schema.js";
import type { SecretSet } from "../secrets/types.js";

// Responsibility: what the steps of a system see of it, as one plain value
// that crosses to a `--concurrency` worker as JSON: its name, the values
// made for it that every record redacts, the prefix of its trace ids, what
// its `setup` gave back, how far its steps may reach into the program, and
// each service of its program: where it answers, the env its processes
// got, its program log when nukadoko serves it, the file it appends
// execution events to when it asks for one, and what its tables list
// says, which decides what a claim step's count leaves out. Boundary: no
// process; starting and stopping the program is src/program/system.ts's.

/** One service of the system as a step reaches it. */
export interface ServiceView {
  readonly name: string;
  /** Where the service answers; `undefined` for one with neither `serve`
   * nor `url`. */
  readonly url: string | undefined;
  /** The port of `url`, the value of the service's `{port}`. */
  readonly port: number | undefined;
  /** The directory its commands run in, absolute. */
  readonly root: string;
  /** Its directory, `{dir}`, absolute: where it keeps its state. */
  readonly dir: string;
  /** Its `env`, placeholders filled, without the variables whose value
   * names `{events}`: only the program may write the events file. */
  readonly env: Readonly<Record<string, string>>;
  /** The absolute path of its `program.log` while nukadoko serves it and
   * writes what it prints there; `null` for a service it does not serve,
   * whose log nukadoko cannot read. */
  readonly log: string | null;
  /** The absolute path of the file it appends its execution events to,
   * `{events}`, while nukadoko serves it and it names the file; `null`
   * otherwise. Only the parent makes and removes the file; every process
   * that runs steps reads it. */
  readonly events: string | null;
  /** What its tables list says of its tables, when the system read one
   * (src/execution-events/tables.ts); no table is marked when it names
   * none. */
  readonly tables: SystemTables;
  /** Whether a step's request to `url` carries a `traceparent`: for a
   * service nukadoko serves, and for one at a `url` whose code is in the
   * tree or a checkout. A service with `external: true` is a third
   * party's, which nukadoko sends no header it did not expect. */
  readonly stamped: boolean;
}

export interface SystemView {
  readonly name: string;
  /** The service `page`, `context`, `request`, and `pageAs` resolve
   * against, and whose env the steps' process gets, so a step and a
   * `runCommand` child read a variable the way that program does. */
  readonly primary: string;
  /** `{token}` and anything else made for this system, redacted wherever a
   * record could show it. */
  readonly secrets: SecretSet;
  /** The eight hexadecimal characters every trace id of the system starts
   * with (src/context/trace-context.ts), so every process that reads a
   * service's log finds the same trace id in a line. */
  readonly tracePrefix: string;
  /** Every service, in the program's order. */
  readonly services: readonly ServiceView[];
  /** What the system's `setup` gave back, which the `setupResult` fixture
   * hands a step (src/program/setup-result.ts); `null` for a system whose
   * program declares no `setup`, or whose `setup` gave nothing back. One
   * value per system, so every `--concurrency` worker reads the same. */
  readonly setupResult: JsonValue | null;
  /** How far the code that runs with the scenarios may reach into the
   * program (src/context/steps-reach.ts): `"url"` refuses `runCommand`
   * for every process of this system's pass. */
  readonly stepsReach: StepsReach;
}

/** The service the steps reach by default. A view names its primary
 * among its services, so a missing one is a bug and throws. */
export function primaryOf(view: Pick<SystemView, "primary" | "services">): ServiceView {
  const found = view.services.find((service) => service.name === view.primary);
  if (found === undefined) throw new Error(`no service ${view.primary} in the system view`);
  return found;
}

export function serializeSystemView(view: SystemView): string {
  return JSON.stringify(view);
}

/** Reads what `serializeSystemView` wrote. The parent wrote it a moment
 * ago, so a value that does not read is a bug and throws. */
export function parseSystemView(text: string): SystemView {
  const value = JSON.parse(text) as Partial<SystemView>;
  if (
    typeof value.name !== "string" ||
    typeof value.primary !== "string" ||
    !Array.isArray(value.secrets) ||
    typeof value.tracePrefix !== "string" ||
    !Array.isArray(value.services)
  ) {
    throw new Error(`not a system view: ${text.slice(0, 200)}`);
  }
  return {
    name: value.name,
    primary: value.primary,
    secrets: value.secrets,
    tracePrefix: value.tracePrefix,
    setupResult: value.setupResult ?? null,
    stepsReach: value.stepsReach === "url" ? "url" : "any",
    services: value.services.map((service: Partial<ServiceView>) => {
      if (typeof service.name !== "string" || typeof service.dir !== "string" || typeof service.root !== "string" || typeof service.env !== "object") {
        throw new Error(`not a system view: ${text.slice(0, 200)}`);
      }
      return {
        name: service.name,
        url: service.url ?? undefined,
        port: service.port ?? undefined,
        root: service.root,
        dir: service.dir,
        env: service.env ?? {},
        log: service.log ?? null,
        events: typeof service.events === "string" ? service.events : null,
        tables: service.tables ?? NO_MARKED_TABLES,
        stamped: service.stamped === true,
      };
    }),
  };
}

/** Sets the system's env on this process, for the steps and every child
 * they start, and returns what puts the previous values back after the
 * system's pass. */
export function applySystemEnv(env: Readonly<Record<string, string>>): () => void {
  const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}
