import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { describe, expect, it } from "vitest";
import { urlPort, type ProgramRecipe, type ServiceRecipe, type TimedCommand } from "../src/config/program-schema.js";
import {
  conditionOutsideEnvironmentsFix,
  fillPlaceholders,
  PLACEHOLDER_NAMES,
  placeholderGapFix,
  placeholderGaps,
  placeholderRefusal,
  recipeRenamedPlaceholders,
  renamedPlaceholderRefusal,
  describeRenamedPlaceholder,
  type PlaceholderName,
  type PlaceholderValues,
} from "../src/program/placeholders.js";

// Responsibility: src/program/placeholders.ts, the one rule that fills
// `{port}`, `{url}`, `{dir}`, `{root}`, `{system}`, `{token}`, and
// `{events}` in a program's commands and env, and names each one a
// system has no value for from its recipe alone: every system with a URL
// has `{port}`, the one `serve` got or the URL's, and only a system
// nukadoko serves has `{events}`.

// Literal text, braces included. Its alphabet cannot spell a placeholder
// name, so two pieces side by side never spell one between them.
const literal = gs.text({ alphabet: "ab {}:/-", maxSize: 6 });
const placeholder = gs.sampledFrom(PLACEHOLDER_NAMES);
// A value cannot spell a placeholder either, so the expected text is the
// pieces joined.
const value = gs.text({ alphabet: "xyz0189:/._-", maxSize: 8 });

describe("fillPlaceholders", () => {
  it("replaces every placeholder with its value and leaves the text between them as written", () =>
    hegel.test((tc) => {
      const pieces = tc.draw(gs.arrays(gs.tuples(literal, placeholder), { maxSize: 4 }));
      const tail = tc.draw(literal);
      const values = Object.fromEntries(PLACEHOLDER_NAMES.map((name) => [name, tc.draw(value)])) as Record<PlaceholderName, string>;
      const text = `${pieces.map(([before, name]) => `${before}{${name}}`).join("")}${tail}`;
      const expected = `${pieces.map(([before, name]) => `${before}${values[name]}`).join("")}${tail}`;
      expect(fillPlaceholders(text, values)).toEqual({ text: expected });
    }));

  it("leaves text with no placeholder unchanged, a JSON object or a shell brace included", () =>
    hegel.test((tc) => {
      const text = tc.draw(literal);
      expect(fillPlaceholders(text, {})).toEqual({ text });
    }));

  it("names the first placeholder that has no value, and never fills it with an empty string", () =>
    hegel.test((tc) => {
      const names = tc.draw(gs.arrays(placeholder, { minSize: 1, maxSize: 4 }));
      const known = new Set(tc.draw(gs.arrays(placeholder, { maxSize: 6 })));
      const values = Object.fromEntries([...known].map((name) => [name, "v"]));
      const text = names.map((name) => `-{${name}}`).join(" ");
      const firstMissing = names.find((name) => !known.has(name));
      expect(fillPlaceholders(text, values)).toEqual(
        firstMissing === undefined ? { text: names.map(() => "-v").join(" ") } : { missing: firstMissing },
      );
    }));

  it("fills an exact example", () => {
    expect(fillPlaceholders("bin/rails server -p {port} --pid {dir}/server.pid {other}", { port: "41873", dir: "/w" })).toEqual({
      text: "bin/rails server -p 41873 --pid /w/server.pid {other}",
    });
    expect(fillPlaceholders("{url}/up", {})).toEqual({ missing: "url" });
  });
});

/** A program of one service, as a system's recipe holds it. */
const oneService = (service: Pick<ServiceRecipe, "build" | "prepare" | "reach" | "env">) => ({
  services: [{ name: "main", root: ".", lists: [], ...service }],
  primary: "main",
  conditions: undefined,
});

// A system of each kind, as `placeholderGaps` reads it.
const reachKind = gs.sampledFrom(["serve", "url", "none"] as const);
const reachOf = (kind: "serve" | "url" | "none"): ServiceRecipe["reach"] =>
  kind === "serve"
    ? { kind, serve: { command: "node server.js", port: "auto", ready: "/", timeout_ms: 60_000 } }
    : kind === "url"
      ? { kind, url: "http://a.example", timeout_ms: 60_000 }
      : { kind };
// A command as a recipe holds it, with its limit.
const timed = (command: string | readonly string[]): TimedCommand => ({ command, timeout_ms: 600_000 });
// The values a running system of `kind` fills, and a build's.
function valuesFor(kind: "serve" | "url" | "none" | "build"): PlaceholderValues {
  if (kind === "build") return { root: "/r" };
  return { root: "/r", dir: "/d", system: "w", token: "t", ...(kind === "none" ? {} : { port: "1", url: "u" }), ...(kind === "serve" ? { events: "/e" } : {}) };
}
const word = gs.tuples(literal, gs.arrays(placeholder, { maxSize: 2 })).map(([text, names]) => `${text}${names.map((name) => `{${name}}`).join("")}`);
const command = gs.arrays(word, { minSize: 1, maxSize: 3 });

describe("placeholderGaps", () => {
  it("names a field exactly when filling it as a system of its kind would leaves a placeholder unfilled, first gap first", () =>
    hegel.test((tc) => {
      const kind = tc.draw(reachKind);
      const build = tc.draw(gs.arrays(command, { maxSize: 2 }));
      const prepare = tc.draw(gs.arrays(command, { maxSize: 2 }));
      const env = Object.fromEntries(tc.draw(gs.arrays(gs.tuples(gs.sampledFrom(["A", "B", "C"]), word), { maxSize: 3 })));
      const lists = tc.draw(gs.arrays(command, { maxSize: 2 })).map((words, index) => ({ kind: (["routes", "flags"] as const)[index]!, ...timed(words) }));
      const reach = reachOf(kind);
      const gaps = placeholderGaps({ build: build.map(timed), prepare: prepare.map(timed), reach, lists, env });

      const fields: [string, readonly string[], "serve" | "url" | "none" | "build"][] = [
        ...build.map((words, index): [string, readonly string[], "build"] => [`build[${index}]`, words, "build"]),
        ...prepare.map((words, index): [string, readonly string[], typeof kind] => [`prepare[${index}]`, words, kind]),
        ...(kind === "serve" ? [["serve.command", ["node", "server.js"], kind] as [string, readonly string[], typeof kind]] : []),
        // A list runs only in a system nukadoko serves.
        ...(kind === "serve" ? lists.map((list): [string, readonly string[], typeof kind] => [`lists.${list.kind}`, list.command as readonly string[], kind]) : []),
        ...Object.entries(env).map(([key, value]): [string, readonly string[], typeof kind] => [`env.${key}`, [value], kind]),
      ];
      for (const [where, words, fieldKind] of fields) {
        const missing = words.map((text) => fillPlaceholders(text, valuesFor(fieldKind))).find((filled) => "missing" in filled);
        const own = gaps.filter((gap) => gap.where === where);
        expect(own.length > 0).toBe(missing !== undefined);
        if (missing !== undefined && "missing" in missing) expect(own[0]!.name).toBe(missing.missing);
        expect(new Set(own.map((gap) => gap.name)).size).toBe(own.length);
      }
      expect(gaps.every((gap) => fields.some(([where]) => where === gap.where))).toBe(true);
    }));

  it("names each gap of a program with no URL, and the refusal names every system's", () => {
    const recipe = { build: [timed(["node", "-e", "{root} {port}"])], prepare: [timed(["node", "-e", "x"]), timed("echo {port}")], reach: reachOf("url"), env: { BASE: "{url}" } };
    // A url system has a port: only the build lacks one.
    expect(placeholderGaps(recipe)).toEqual([{ where: "build[0]", name: "port", why: "build runs once per tree, before any system exists" }]);
    expect(placeholderGaps({ ...recipe, build: [], reach: reachOf("none") })).toEqual([
      { where: "prepare[1]", name: "port", why: "this system has neither serve nor url" },
      { where: "env.BASE", name: "url", why: "this system has neither serve nor url" },
    ]);
    expect(placeholderRefusal([{ name: "default", recipe: oneService({ ...recipe, reach: reachOf("none") }) }, { name: "local", recipe: oneService({ ...recipe, reach: reachOf("serve") }) }], "nukadoko.config.ts", {})).toEqual({
      message:
        "system default: build[0] names {port}, which has no value here: build runs once per tree, before any system exists; " +
        "system default: prepare[1] names {port}, which has no value here: this system has neither serve nor url; " +
        "system default: env.BASE names {url}, which has no value here: this system has neither serve nor url; " +
        "system local: build[0] names {port}, which has no value here: build runs once per tree, before any system exists; nothing ran",
      fix: "Write only {root} in build[0] of nukadoko.config.ts, or move the command to prepare, which runs once per system.",
      first: { system: "default", gap: { where: "build[0]", name: "port", why: "build runs once per tree, before any system exists" } },
    });
    expect(placeholderRefusal([{ name: "local", recipe: oneService({ ...recipe, build: [], reach: reachOf("serve") }) }], "nukadoko.config.ts", {})).toBeUndefined();
  });

  it("fixes a gap by naming only what the system lacks, for each kind of system", () =>
    hegel.test((tc) => {
      const kind = tc.draw(reachKind);
      const name = tc.draw(placeholder);
      const recipe = { build: [timed(`make {${name}}`)], prepare: [timed(`seed {${name}}`)], reach: reachOf(kind), env: {} };
      const fixes = placeholderGaps(recipe).map((gap) => placeholderGapFix(gap, "w", "nukadoko.config.ts", {}));
      for (const fix of fixes) {
        if (fix.includes("build[0]")) expect(fix).toBe("Write only {root} in build[0] of nukadoko.config.ts, or move the command to prepare, which runs once per system.");
        else if (name === "events") {
          const edit = kind === "url" ? "serve system w in place of its url" : "give system w serve";
          expect(fix).toBe(`Remove {events} from prepare[0] of nukadoko.config.ts, or ${edit}: nukadoko makes the events file only for a program it starts.`);
        }
        else expect(fix).toBe(`Remove {${name}} from prepare[0] of nukadoko.config.ts, or give system w serve or url.`);
      }
      // A system that serves or has a url is never told to add the other,
      // which the file refuses beside it; {events} has a value only where
      // nukadoko serves, so a url system is told to serve in place of it.
      expect(fixes.some((fix) => fix.includes("prepare[0]"))).toBe((kind === "none" && (name === "port" || name === "url")) || (kind !== "serve" && name === "events"));
    }));
});

describe("urlPort", () => {
  it("is the port a URL writes, or its scheme's", () =>
    hegel.test((tc) => {
      const scheme = tc.draw(gs.sampledFrom(["http", "https"] as const));
      const host = tc.draw(gs.sampledFrom(["localhost", "127.0.0.1", "a.example", "[::1]"]));
      const port = tc.draw(gs.oneOf<number | undefined>(gs.just(undefined), gs.integers({ minValue: 1, maxValue: 65_535 })));
      const rest = tc.draw(gs.sampledFrom(["", "/", "/app?x=1"]));
      const url = `${scheme}://${host}${port === undefined ? "" : `:${port}`}${rest}`;
      expect(urlPort(url)).toBe(port ?? (scheme === "https" ? 443 : 80));
    }));
});

describe("{condition.<name>}", () => {
  const conditionName = gs.sampledFrom(["banner", "locale", "a.b-c_1"]);
  const declared = gs
    .arrays(gs.tuples(conditionName, gs.oneOf(gs.booleans().map((b): boolean | string => b), gs.sampledFrom<boolean | string>(["ja", "x"]))), { maxSize: 3 })
    .map((entries) => Object.fromEntries(entries));

  it("fills the environment's own value as text, and has none for a condition it does not declare", () =>
    hegel.test((tc) => {
      const name = tc.draw(conditionName);
      const conditions = tc.draw(gs.optional(declared)) ?? undefined;
      const filled = fillPlaceholders(`BANNER={condition.${name}}`, { conditions });
      const value = conditions !== undefined && Object.hasOwn(conditions, name) ? conditions[name] : undefined;
      expect(filled).toEqual(value === undefined ? { missing: `condition.${name}` } : { text: `BANNER=${String(value)}` });
    }));

  it("is a gap in a system whose environment does not declare the condition, and in every build", () =>
    hegel.test((tc) => {
      const name = tc.draw(conditionName);
      const conditions = tc.draw(gs.optional(declared)) ?? undefined;
      const inBuild = tc.draw(gs.booleans());
      const env: Record<string, string> = inBuild ? {} : { FLAG: `{condition.${name}}` };
      const recipe = {
        build: inBuild ? [timed(`make FLAG={condition.${name}}`)] : [],
        prepare: [],
        reach: reachOf(tc.draw(reachKind)),
        env,
        conditions,
      };
      const isDeclared = conditions !== undefined && Object.hasOwn(conditions, name);
      expect(placeholderGaps(recipe)).toEqual(
        inBuild
          ? [{ where: "build[0]", name: `condition.${name}`, why: "build runs once per tree, before any system exists" }]
          : isDeclared
            ? []
            : [{ where: "env.FLAG", name: `condition.${name}`, why: `its environment declares no condition "${name}" under conditions` }],
      );
    }));

  it("sends a gap outside the environments to the first environment that declares the condition, and to none when none does", () =>
    hegel.test((tc) => {
      const name = tc.draw(conditionName);
      const environments = Object.fromEntries(
        tc.draw(gs.arrays(gs.tuples(gs.sampledFrom(["on", "off", "staging"]), gs.optional(declared)), { maxSize: 3 })).map(([env, conditions]) => [env, conditions === null ? {} : { conditions }]),
      );
      const gap = { where: "env.FLAG", name: `condition.${name}` as const, why: "" };
      const outside = conditionOutsideEnvironmentsFix(gap, environments, "nukadoko.config.ts");
      expect(placeholderGapFix(gap, "default", "nukadoko.config.ts", environments)).toBe(outside?.fix);
      for (const env of Object.keys(environments)) {
        expect(placeholderGapFix(gap, env, "nukadoko.config.ts", environments)).toBe(`Declare ${name} under conditions of system ${env} in nukadoko.config.ts, or remove {condition.${name}} from env.FLAG.`);
      }
      const declaring = Object.entries(environments)
        .filter(([, environment]) => environment.conditions !== undefined && Object.hasOwn(environment.conditions, name))
        .map(([env]) => env);
      expect(outside?.environment).toBe(declaring[0]);
      for (const env of declaring) expect(outside?.fix).toContain(env);
      expect(outside?.fix).toContain(`remove {condition.${name}} from env.FLAG`);
    }));

  it("leaves a gap that is not a condition, or is in a build, to placeholderGapFix", () => {
    const environments = { on: { conditions: { banner: true } } };
    expect(conditionOutsideEnvironmentsFix({ where: "env.PORT", name: "port", why: "" }, environments, "nukadoko.config.ts")).toBeUndefined();
    expect(conditionOutsideEnvironmentsFix({ where: "build[0]", name: "condition.banner", why: "" }, environments, "nukadoko.config.ts")).toBeUndefined();
  });

  it("leaves a brace that only looks like one as written", () => {
    expect(fillPlaceholders("{condition.} {condition} {conditions.a}", { conditions: { a: true } })).toEqual({ text: "{condition.} {condition} {conditions.a}" });
  });
});

describe("{service.<name>.url} and {service.<name>.port}", () => {
  const names = gs.sampledFrom(["shop", "billing", "crm"]);
  const field = gs.sampledFrom(["url", "port"] as const);

  it("fills another service's address, and has no value for a service with none or one the program does not write", () =>
    hegel.test((tc) => {
      const peers = new Map(tc.draw(gs.arrays(gs.tuples(names, reachKind), { minSize: 1, maxSize: 3 })));
      const named = tc.draw(names);
      const which = tc.draw(field);
      const placeholder = `{service.${named}.${which}}`;
      const gaps = placeholderGaps({ build: [timed(`make ${placeholder}`)], prepare: [], reach: reachOf("serve"), env: { PEER: `x${placeholder}` }, peers });
      // A build runs before any service has an address.
      expect(gaps.filter((gap) => gap.where === "build[0]")).toEqual([{ where: "build[0]", name: `service.${named}.${which}`, why: "build runs once per tree, before any system exists" }]);
      const reach = peers.get(named);
      const envGaps = gaps.filter((gap) => gap.where === "env.PEER");
      expect(envGaps.length).toBe(reach === undefined || reach === "none" ? 1 : 0);
      if (reach === "none") expect(envGaps[0]!.why).toBe(`service ${named} has neither serve nor url`);
      if (reach === undefined) expect(envGaps[0]!.why).toMatch(new RegExp(`^the program has no service "${named}" \\(`));

      const addresses = Object.fromEntries([...peers].filter(([, kind]) => kind !== "none").map(([name]) => [name, { url: `http://${name}.test`, port: "8" }]));
      const filled = fillPlaceholders(`x${placeholder}`, { services: addresses });
      if (Object.hasOwn(addresses, named)) expect(filled).toEqual({ text: `x${which === "url" ? `http://${named}.test` : "8"}` });
      else expect(filled).toEqual({ missing: `service.${named}.${which}` });
    }));

  it("names the service a gap is in, and fixes it by naming a service with an address", () => {
    const recipe: Pick<ProgramRecipe, "services" | "primary" | "conditions"> = {
      services: [
        { name: "shop", root: ".", build: [], prepare: [], reach: reachOf("serve"), lists: [], env: { BILLING_URL: "{service.billing.url}", MAIL: "{service.mail.url}" } },
        { name: "billing", root: ".", build: [], prepare: [], reach: reachOf("none"), lists: [], env: {} },
      ],
      primary: "shop",
      conditions: undefined,
    };
    const refusal = placeholderRefusal([{ name: "default", recipe }], "nukadoko.config.ts", {});
    expect(refusal?.message).toBe(
      "system default: services.shop.env.BILLING_URL names {service.billing.url}, which has no value here: service billing has neither serve nor url; " +
        'system default: services.shop.env.MAIL names {service.mail.url}, which has no value here: the program has no service "mail" (its services are shop, billing); nothing ran',
    );
    expect(refusal?.fix).toBe("Remove {service.billing.url} from services.shop.env.BILLING_URL of nukadoko.config.ts, or name a service of system default that has serve or url.");
  });
});

// The one name an earlier release filled. `{world}` matches no placeholder
// nukadoko knows, so it has no gap: nothing would report it, and the
// program would be handed the characters as they stand.
describe("renamed placeholders", () => {
  it("leaves a renamed name in the text, so nothing fills it", () => {
    expect(fillPlaceholders("{world}", valuesFor("serve"))).toEqual({ text: "{world}" });
    expect(placeholderGaps({ build: [], prepare: [], reach: reachOf("serve"), env: { DATA_DIR: "{world}" } })).toEqual([]);
  });

  it("names every field that writes one, the service among them, and reports a field once", () => {
    const recipe = oneService({ build: [timed(["sh", "-c", "echo {world} {world}"])], prepare: [], reach: reachOf("serve"), env: { DATA_DIR: "{world}" } });
    expect(recipeRenamedPlaceholders(recipe)).toEqual([
      { where: "build[0]", was: "world", now: "system" },
      { where: "env.DATA_DIR", was: "world", now: "system" },
    ]);
    expect(describeRenamedPlaceholder(recipeRenamedPlaceholders(recipe)[0]!)).toBe("build[0] names {world}, which is {system} now");

    const two = {
      ...recipe,
      services: [recipe.services[0]!, { name: "billing", root: ".", lists: [], build: [], prepare: [], reach: reachOf("serve"), env: { HOME_DIR: "{world}" } }],
    };
    expect(recipeRenamedPlaceholders(two).map(({ where }) => where)).toEqual(["services.main.build[0]", "services.main.env.DATA_DIR", "services.billing.env.HOME_DIR"]);
  });

  it("refuses before anything runs, with the edit for the first one", () => {
    const recipe = oneService({ build: [], prepare: [], reach: reachOf("serve"), env: { DATA_DIR: "{world}" } });
    expect(renamedPlaceholderRefusal([{ name: "default", recipe }], "nukadoko.config.ts")).toEqual({
      message: "system default: env.DATA_DIR names {world}, which is {system} now; nothing ran",
      fix: "Write {system} in env.DATA_DIR of nukadoko.config.ts, in place of {world}.",
    });
    expect(renamedPlaceholderRefusal([{ name: "default", recipe: oneService({ build: [], prepare: [], reach: reachOf("serve"), env: {} }) }], "nukadoko.config.ts")).toBeUndefined();
  });
});
