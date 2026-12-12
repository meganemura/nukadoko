import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigError } from "../src/config/errors.js";
import { loadProgram } from "../src/config/load-program.js";
import {
  commandWords,
  DEFAULT_COMMAND_TIMEOUT_MS,
  DEFAULT_LIST_TIMEOUT_MS,
  DEFAULT_SETUP_TIMEOUT_MS,
  DEFAULT_URL_TIMEOUT_MS,
  layerProgram,
  programSchema,
  programUrlProblem,
  readyPathProblem,
  type ProgramEnvironment,
} from "../src/config/program-schema.js";
import { copyFixtureToTempDir, removeTempDir, writeProgram } from "./helpers/fixtures.js";

// Responsibility: the program in nukadoko.config.ts's shape (src/config/program-schema.ts)
// and its loading (src/config/load-program.ts): how a command splits, the
// defaults `serve` gets, what the schema refuses, and how an environment
// layers over the top level.

describe("commandWords", () => {
  it("gives back the words a command string was joined from, whatever whitespace joins them", () =>
    hegel.test((tc) => {
      const words = tc.draw(gs.arrays(gs.text({ minSize: 1, maxSize: 6, alphabet: "az09./-=\"'{}" }), { minSize: 1, maxSize: 5 }));
      const gaps = words.map(() => tc.draw(gs.sampledFrom([" ", "  ", "\t", " \n "])));
      const command = `${tc.draw(gs.sampledFrom(["", " ", "\t"]))}${words.map((word, index) => `${word}${gaps[index]}`).join("")}`;
      expect(commandWords(command)).toEqual(words);
    }));

  it("gives back an argv array as written, a word with spaces included", () =>
    hegel.test((tc) => {
      const argv = tc.draw(gs.arrays(gs.text({ maxSize: 8, alphabet: "a b\t{}\"'" }), { minSize: 1, maxSize: 5 }));
      const words = commandWords(argv);
      expect(words).toEqual(argv);
      expect(words).not.toBe(argv);
    }));
});

describe("programSchema", () => {
  it("fills serve's defaults: an automatic port, the root path, and 60 seconds", () => {
    expect(programSchema.parse({ serve: { command: "npm start" } }).serve).toEqual({
      command: "npm start",
      port: "auto",
      ready: "/",
      timeout_ms: 60_000,
    });
  });

  it("accepts every field, and an environment that overrides any of them", () => {
    const setup = () => undefined;
    const version = () => "1.0.0";
    const result = programSchema.safeParse({
      build: [["npm", "run", "build"]],
      prepare: ["bin/rails db:prepare"],
      serve: { command: ["bin/rails", "server", "-p", "{port}"], port: 3000, ready: "/up", timeout_ms: 5000 },
      env: { DATABASE_URL: "sqlite3:{dir}/db.sqlite3" },
      setup,
      environments: {
        staging: { url: "https://staging.example", policy: "read-only", envFiles: [".env.staging"], version },
        "pr-12": { url: ({ name }: { name: string }) => `https://${name}.example` },
      },
    });
    expect(result.success).toBe(true);
  });

  it("accepts defaultEnvironments that name default and environments of the file", () => {
    const result = programSchema.safeParse({ environments: { staging: {}, "flag-on": { conditions: { a: true } } }, defaultEnvironments: ["default", "flag-on"] });
    expect(result.success && result.data.defaultEnvironments).toEqual(["default", "flag-on"]);
  });

  it.each([
    [{ serve: { command: "x" }, url: "http://a.example" }, "serve and url are two ways to reach the program"],
    [{ environments: { staging: { serve: { command: "x" }, url: "http://a.example" } } }, "serve and url are two ways to reach the program"],
    [{ serve: { command: "" } }, "must name a program to run"],
    [{ serve: { command: [] } }, "must name a program to run"],
    [{ build: ["   "] }, "must name a program to run"],
    [{ serve: { command: "x", ready: "up" } }, "must be a path starting with"],
    [{ serve: { command: "x", port: 0 } }, "port"],
    [{ environments: { "Bad Name": {} } }, "environments"],
    [{ environments: { staging: { policy: "readonly" } } }, "policy"],
    [{ environments: { staging: { version: "1.0.0" } } }, "must be a function returning string | Promise<string>"],
    [{ setup: "seed" }, "must be a function"],
    [{ serve: { command: "x", ready: "//example.com/up" } }, "must be a path on the system's own server"],
    [{ serve: { command: "x", ready: "/\\example.com/up" } }, "must be a path on the system's own server"],
    [{ url: "localhost:4123" }, "must be an http: or https: URL"],
    [{ url: "ftp://files.example" }, "must be an http: or https: URL"],
    [{ environments: { staging: { url: "http://user:hunter2@staging.example" } } }, "must not hold a user or a password"],
    [{ setup: { run: "seed" } }, "must be a function"],
    [{ build: [{ command: "make", timeout_ms: 0 }] }, "timeout_ms"],
    [{ prepare: [{ command: "make", timeout: 5 }] }, "timeout"],
    [{ url: { resolve: () => "http://a.example", timeout_ms: 1.5 } }, "timeout_ms"],
    [{ baseURL: "http://a.example" }, "baseURL"],
    [{ defaultEnvironments: [] }, "must name at least one environment"],
    [{ services: { a: { serve: { command: "x" } } }, serve: { command: "y" } }, "is a field of one service, and this program writes services: move it under services.<name>"],
    [{ services: { a: {} }, environments: { e: { build: ["make"] } } }, "move it under environments.e.services.<name>"],
    [{ services: { a: {}, b: {} } }, "must name the service the steps reach, one of \\\"a\\\", \\\"b\\\", since services names more than one"],
    [{ services: { a: {} }, primary: "b" }, "names \\\"b\\\", which is no service of this program (it has \\\"a\\\")"],
    [{ services: { Shop: {} } }, "must be a service name of lowercase letters"],
    [{ services: {} }, "must name at least one service"],
    [{ services: { a: {} }, environments: { e: { services: { b: { url: "http://b.example" } } } } }, "names \\\"b\\\", which is no service of this program"],
    [{ services: { a: { external: true, url: "http://a.example", build: ["make"] } } }, "is not a field of a service with external: true"],
    [{ services: { a: { external: true } } }, "is required for a service with external: true"],
    [{ services: { a: { external: true, url: "http://a.example" } }, environments: { e: { services: { a: { root: "x" } } } } }, "is not a field of a service with external: true"],
    [{ services: { a: { serve: { command: "x", port: 3000 } }, b: { serve: { command: "y", port: 3000 } } }, primary: "a" }, "is 3000, which service a takes too in system default"],
    [{ services: { a: { serve: { command: "x", port: 3000 } }, b: {} }, primary: "a", environments: { e: { services: { b: { serve: { command: "y", port: 3000 } } } } } }, "which service a takes too in system e"],
    [{ primary: "main" }, "names one of services, and this program writes none"],
    [{ environments: { e: { services: {} } } }, "changes services, and this program writes none"],
    [{ services: { a: { root: "" } } }, "must name a directory"],
    [{ root: "../shop" }, "root"],
    [{ defaultEnvironments: ["staging"] }, "which is neither default nor an environment of this file (it defines none)"],
    [{ environments: { a: {} }, defaultEnvironments: ["b"] }, "which is neither default nor an environment of this file (it defines \\\"a\\\")"],
    [{ environments: { a: {} }, defaultEnvironments: ["a", "a"] }, "more than once"],
  ])("refuses %j", (input, needle) => {
    const result = programSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain(needle);
  });
});

const optionalCommands = gs.oneOf(gs.just(undefined), gs.arrays(gs.sampledFrom(["make", "npm ci", "bin/setup"]), { maxSize: 2 }));
const optionalEnv = gs.oneOf(
  gs.just(undefined),
  gs.maps(gs.sampledFrom(["PORT", "DATABASE_URL", "TOKEN"]), gs.sampledFrom(["{port}", "a", "b"]), { maxSize: 3 }).map((entries) => Object.fromEntries(entries)),
);
const optionalReach = gs.sampledFrom([{}, { url: "http://top.example" }, { serve: { command: "serve" } }, { url: "http://env.example" }, { serve: { command: "serve-env" } }]);

it("checks environment ports against inherited ports in either order", () =>
  hegel.test((tc) => {
    const port = tc.draw(gs.sampledFrom([undefined, "auto", 4000, 4001]));
    const b = { serve: { command: "y", port: 4000 } };
    const services = tc.draw(gs.booleans()) ? { a: {}, b } : { b, a: {} };
    const serve = { command: "x", port };
    const result = programSchema.safeParse({ primary: "a", services, environments: { e: { services: { a: { serve } } } } });
    expect(result.success).toBe(port !== 4000);
    if (!result.success) expect(result.error.issues.map((issue) => issue.path.join("."))).toEqual(["environments.e.services.a.serve.port"]);
  }));

describe("layerProgram", () => {
  it("takes each field from the environment when it writes one, merges env by key, and keeps serve and url one choice", () =>
    hegel.test((tc) => {
      const top = programSchema.parse({ build: tc.draw(optionalCommands), prepare: tc.draw(optionalCommands), env: tc.draw(optionalEnv), ...tc.draw(optionalReach) });
      const environment: ProgramEnvironment | undefined = tc.draw(gs.booleans())
        ? programSchema.parse({ environments: { e: { build: tc.draw(optionalCommands), prepare: tc.draw(optionalCommands), env: tc.draw(optionalEnv), ...tc.draw(optionalReach) } } })
            .environments!.e
        : undefined;
      const recipe = layerProgram(top, environment).services[0]!;

      const timed = (commands: unknown[]): unknown[] => commands.map((command) => ({ command, timeout_ms: DEFAULT_COMMAND_TIMEOUT_MS }));
      // An environment that reaches the program at a url builds and
      // prepares only what it writes itself.
      const inherited = environment?.url !== undefined ? {} : top;
      expect(recipe.build).toEqual(timed(environment?.build ?? inherited.build ?? []));
      expect(recipe.prepare).toEqual(timed(environment?.prepare ?? inherited.prepare ?? []));
      expect(recipe.root).toBe(".");
      for (const [key, value] of Object.entries(recipe.env)) {
        expect(value).toBe(environment?.env?.[key] ?? top.env?.[key]);
      }
      expect(Object.keys(recipe.env).sort()).toEqual([...new Set([...Object.keys(top.env ?? {}), ...Object.keys(environment?.env ?? {})])].sort());
      const own = environment?.serve !== undefined || environment?.url !== undefined ? environment : top;
      if (own?.serve !== undefined) expect(recipe.reach).toEqual({ kind: "serve", serve: own.serve });
      else if (own?.url !== undefined) expect(recipe.reach).toEqual({ kind: "url", url: own.url, timeout_ms: DEFAULT_URL_TIMEOUT_MS });
      else expect(recipe.reach).toEqual({ kind: "none" });
    }));

  it("layers each service by the same rules, keeps the program's order, and gives each the program's env under its own", () =>
    hegel.test((tc) => {
      const names = tc.draw(gs.arrays(gs.sampledFrom(["shop", "billing", "mail", "main"]), { minSize: 1, maxSize: 3, unique: true }));
      const roots = gs.oneOf(gs.just(undefined), gs.sampledFrom(["../shop", "apps/billing", "/srv/mail"]));
      const services = Object.fromEntries(
        names.map((name) => [name, { root: tc.draw(roots), build: tc.draw(optionalCommands), prepare: tc.draw(optionalCommands), env: tc.draw(optionalEnv), ...tc.draw(optionalReach) }]),
      );
      const overlays = Object.fromEntries(
        names
          .filter(() => tc.draw(gs.booleans()))
          .map((name) => [name, { root: tc.draw(roots), build: tc.draw(optionalCommands), prepare: tc.draw(optionalCommands), env: tc.draw(optionalEnv), ...tc.draw(optionalReach) }]),
      );
      const program = programSchema.parse({
        services,
        primary: names[names.length - 1],
        env: tc.draw(optionalEnv),
        environments: { e: { env: tc.draw(optionalEnv), services: overlays } },
      });
      const environment = tc.draw(gs.booleans()) ? program.environments!.e : undefined;
      const recipe = layerProgram(program, environment);

      expect(recipe.services.map((service) => service.name)).toEqual(names);
      expect(recipe.primary).toBe(names[names.length - 1]);
      const timed = (commands: unknown[]): unknown[] => commands.map((command) => ({ command, timeout_ms: DEFAULT_COMMAND_TIMEOUT_MS }));
      for (const service of recipe.services) {
        const top = program.services![service.name]!;
        const overlay = environment?.services?.[service.name];
        const inherited = overlay?.url !== undefined ? {} : top;
        expect(service.root).toBe(overlay?.root ?? inherited.root ?? ".");
        expect(service.build).toEqual(timed(overlay?.build ?? inherited.build ?? []));
        expect(service.prepare).toEqual(timed(overlay?.prepare ?? inherited.prepare ?? []));
        const layers = [program.env, environment?.env, top.env, overlay?.env];
        expect(Object.keys(service.env).sort()).toEqual([...new Set(layers.flatMap((layer) => Object.keys(layer ?? {})))].sort());
        for (const [key, value] of Object.entries(service.env)) {
          expect(value).toBe([...layers].reverse().find((layer) => layer !== undefined && Object.hasOwn(layer, key))![key]);
        }
        const own = overlay?.serve !== undefined || overlay?.url !== undefined ? overlay : top;
        if (own?.serve !== undefined) expect(service.reach).toEqual({ kind: "serve", serve: own.serve });
        else if (own?.url !== undefined) expect(service.reach).toEqual({ kind: "url", url: own.url, timeout_ms: DEFAULT_URL_TIMEOUT_MS });
        else expect(service.reach).toEqual({ kind: "none" });
      }
    }));

  it("reads a program that writes no services as one service, main, with the tree's root", () => {
    const recipe = layerProgram(programSchema.parse({ serve: { command: "node server.js" }, env: { A: "1" } }), undefined);
    expect(recipe.primary).toBe("main");
    expect(recipe.services).toEqual([
      { name: "main", root: ".", build: [], prepare: [], reach: { kind: "serve", serve: { command: "node server.js", port: "auto", ready: "/", timeout_ms: 60_000 } }, lists: [], env: { A: "1" } },
    ]);
  });

  it("gives a service with external: true its url alone, in every environment", () => {
    const program = programSchema.parse({
      services: { app: { serve: { command: "x" } }, crm: { external: true, url: "https://sandbox.example" } },
      primary: "app",
      env: { TOKEN: "{token}" },
      environments: { staging: { services: { crm: { url: "https://staging-crm.example" } } } },
    });
    const crm = (environment?: ProgramEnvironment) => layerProgram(program, environment).services[1];
    expect(crm()).toEqual({ name: "crm", root: null, build: [], prepare: [], reach: { kind: "url", url: "https://sandbox.example", timeout_ms: DEFAULT_URL_TIMEOUT_MS }, lists: [], env: {} });
    expect(crm(program.environments!.staging)!.reach).toEqual({ kind: "url", url: "https://staging-crm.example", timeout_ms: DEFAULT_URL_TIMEOUT_MS });
  });

  it("takes lists whole from the environment when it writes them, so lists: {} reads none there", () => {
    const top = programSchema.parse({
      serve: { command: "node server.js" },
      lists: { routes: "node routes.mjs", flags: { command: ["bin/flags"], timeout_ms: 9 } },
      environments: { own: { lists: { flags: "node flags.mjs" } }, none: { lists: {} }, same: {} },
    });
    const listsOf = (environment?: ProgramEnvironment) => layerProgram(top, environment).services[0]!.lists;
    expect(listsOf()).toEqual([
      { kind: "routes", command: "node routes.mjs", timeout_ms: DEFAULT_LIST_TIMEOUT_MS },
      { kind: "flags", command: ["bin/flags"], timeout_ms: 9 },
    ]);
    expect(listsOf(top.environments!.own)).toEqual([{ kind: "flags", command: "node flags.mjs", timeout_ms: DEFAULT_LIST_TIMEOUT_MS }]);
    expect(listsOf(top.environments!.none)).toEqual([]);
    expect(listsOf(top.environments!.same)).toEqual(listsOf());
    expect(programSchema.safeParse({ lists: { rotues: "node routes.mjs" } }).success).toBe(false);
  });
});

describe("readyPathProblem", () => {
  const systems = ["http://localhost:41873", "http://127.0.0.1:3000", "http://localhost:1"];

  it("accepts a path exactly when it starts with \"/\" and stays on the system's server, whichever port the system has", () =>
    hegel.test((tc) => {
      const parts = tc.draw(gs.arrays(gs.sampledFrom(["/", "\\", "up", "example.com", ".", "..", "%2F", "?", "#", ":", "@", "x"]), { maxSize: 6 }));
      const ready = parts.join("");
      const system = new URL(tc.draw(gs.sampledFrom(systems)));
      let staysOnTheSystem = false;
      try {
        staysOnTheSystem = new URL(ready, system).origin === system.origin;
      } catch {
        // Not a URL reference at all.
      }
      expect(readyPathProblem(ready) === undefined).toBe(ready.startsWith("/") && staysOnTheSystem);
    }));
});

describe("programUrlProblem", () => {
  it("accepts an http: or https: URL with no user and no password, and refuses every other", () =>
    hegel.test((tc) => {
      const scheme = tc.draw(gs.sampledFrom(["http", "https", "ftp", "ws", "file", "localhost", ""]));
      const user = tc.draw(gs.sampledFrom(["", "user@", "user:hunter2@", ":hunter2@"]));
      const host = tc.draw(gs.sampledFrom(["localhost", "127.0.0.1", "staging.example"]));
      const port = tc.draw(gs.sampledFrom(["", ":3000"]));
      const url = `${scheme === "" ? "" : `${scheme}://`}${user}${host}${port}`;
      const accepted = (scheme === "http" || scheme === "https") && user === "";
      expect(programUrlProblem(url) === undefined, url).toBe(accepted);
      // A refusal never quotes the URL, which can hold a password.
      if (!accepted) expect(programUrlProblem(url)).not.toContain("hunter2");
    }));
});

describe("the limit of each phase", () => {
  it("fills each limit the file leaves out, and keeps each one it names", () => {
    const run = (): void => {};
    const resolve = (): string => "http://a.example";
    expect(layerProgram(programSchema.parse({ build: ["make", { command: ["npm", "ci"], timeout_ms: 5 }], setup: run, url: resolve }), undefined)).toMatchObject({
      services: [
        {
          build: [
            { command: "make", timeout_ms: DEFAULT_COMMAND_TIMEOUT_MS },
            { command: ["npm", "ci"], timeout_ms: 5 },
          ],
          reach: { kind: "url", url: resolve, timeout_ms: DEFAULT_URL_TIMEOUT_MS },
        },
      ],
      setup: { run, timeout_ms: DEFAULT_SETUP_TIMEOUT_MS },
    });
    expect(
      layerProgram(programSchema.parse({ prepare: [{ command: "seed" }], setup: { run, timeout_ms: 7 }, url: { resolve, timeout_ms: 8 } }), undefined),
    ).toMatchObject({
      services: [{ prepare: [{ command: "seed", timeout_ms: DEFAULT_COMMAND_TIMEOUT_MS }], reach: { kind: "url", url: resolve, timeout_ms: 8 } }],
      setup: { run, timeout_ms: 7 },
    });
  });
});

describe("loadProgram", () => {
  let rootDir: string;

  beforeEach(async () => {
    rootDir = await copyFixtureToTempDir("pure-step-project");
  });

  afterEach(async () => {
    await removeTempDir(rootDir);
  });

  it("is null for a tree with no program", async () => {
    expect(await loadProgram(rootDir)).toBeNull();
  });

  it("reads the default export, defaults applied, and names the file it read", async () => {
    writeProgram(rootDir, '{ serve: { command: "node app.js" } }');
    expect(await loadProgram(rootDir)).toEqual({
      program: { serve: { command: "node app.js", port: "auto", ready: "/", timeout_ms: 60_000 } },
      fileName: "nukadoko.config.ts",
    });
  });

  it("names a case-only typo's real key, nested in an environment", async () => {
    writeProgram(rootDir, '{ environments: { staging: { URL: "http://a.example" } } }');
    const error = await loadProgram(rootDir).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as ConfigError).message).toBe(
      `Invalid program at nukadoko.config.ts: unknown key(s): URL (did you mean "url"?)`,
    );
  });

  it("refuses a program that is not a function, and one that throws or returns a Promise", async () => {
    writeFileSync(path.join(rootDir, "nukadoko.config.ts"), 'export default { program: { url: "http://a.example" } };\n');
    await expect(loadProgram(rootDir)).rejects.toThrow("program: must be a function that returns the program");
    writeFileSync(path.join(rootDir, "nukadoko.config.ts"), 'export default { program: () => { throw new Error("no port"); } };\n');
    await expect(loadProgram(rootDir)).rejects.toThrow("The program function of nukadoko.config.ts threw: no port");
    writeFileSync(path.join(rootDir, "nukadoko.config.ts"), "export default { program: async () => ({}) };\n");
    await expect(loadProgram(rootDir)).rejects.toThrow("The program function of nukadoko.config.ts returned a Promise.");
  });

  for (const fileName of ["nukadoko.program.ts", "nukadoko.program.mts"]) {
    it(`refuses ${fileName}, a program file of an earlier release, with the move to make`, async () => {
      writeProgram(rootDir, '{ url: "http://a.example" }');
      writeFileSync(path.join(rootDir, fileName), 'export default { url: "http://b.example" };\n');
      const error = await loadProgram(rootDir).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).code).toBe("program-file-moved");
      expect((error as ConfigError).message).toBe(
        `${fileName} is no longer read: the program under test is part of nukadoko.config.ts now, so nukadoko does not start what ${fileName} describes.`,
      );
      expect((error as ConfigError).fix).toBe(
        `Move what ${fileName} describes into nukadoko.config.ts as its program, and delete ${fileName}; CHANGELOG.md, under "The program moves into the config", shows the move.`,
      );
    });
  }

  it("reads, in a --base tree, the program of the copy the run wrote beside the config", async () => {
    writeProgram(rootDir, '{ url: "http://config.example" }');
    writeFileSync(path.join(rootDir, "nukadoko.tree-program.ts"), 'export default { program: () => ({ url: "http://other-side.example" }) };\n');
    expect((await loadProgram(rootDir))?.program.url).toBe("http://other-side.example");
    writeFileSync(path.join(rootDir, "nukadoko.tree-legacy-program.ts"), 'export default { url: "http://legacy.example" };\n');
    expect(await loadProgram(rootDir)).toMatchObject({ program: { url: "http://legacy.example" }, fileName: "nukadoko.tree-legacy-program.ts" });
  });

});
