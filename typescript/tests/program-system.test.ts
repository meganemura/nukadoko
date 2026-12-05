import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { layerProgram, programSchema, type ProgramInput } from "../src/config/program-schema.js";
import { createSystemStarter, type StartedSystem } from "../src/program/system.js";
import { primaryOf } from "../src/program/system-view.js";
import { createCaptureSink } from "./helpers/fixtures.js";

// Responsibility: src/program/system.ts against real processes: a program
// nukadoko builds, prepares, serves on a port of its own, and stops, the
// log it writes, the record it gives, and each way a system fails to start.

// A server that answers with what its process got, and says its token on
// stdout so the log's redaction is visible.
const SERVER = [
  'import { createServer } from "node:http";',
  "console.log(`listening with token ${process.env.TOKEN}`);",
  "createServer((req, res) => {",
  '  res.writeHead(req.url === "/fail" ? 500 : 200, { "content-type": "application/json" });',
  "  res.end(JSON.stringify({ path: req.url, db: process.env.DB, token: process.env.TOKEN }));",
  "}).listen(Number(process.env.PORT));",
  "",
].join("\n");

let rootDir: string;
let runDir: string;
const started: StartedSystem[] = [];

beforeEach(() => {
  rootDir = mkdtempSync(path.join(tmpdir(), "nukadoko-system-"));
  runDir = path.join(rootDir, ".nukadoko", "runs", "r1");
  writeFileSync(path.join(rootDir, "server.mjs"), SERVER);
});

afterEach(async () => {
  for (const system of started.splice(0)) await system.stop();
  rmSync(rootDir, { recursive: true, force: true });
});

function starter(progress = createCaptureSink()) {
  return createSystemStarter({
    rootDir,
    systemDir: (name) => path.join(runDir, "systems", name),
    recordPath: (absolutePath) => path.relative(runDir, absolutePath).split(path.sep).join("/"),
    displayPath: (absolutePath) => `project/${path.relative(runDir, absolutePath).split(path.sep).join("/")}`,
    progress,
  });
}

function recipe(input: ProgramInput, environment?: string) {
  const program = programSchema.parse(input);
  return layerProgram(program, environment === undefined ? undefined : program.environments?.[environment]);
}

async function startOk(system: Awaited<ReturnType<ReturnType<typeof starter>["start"]>>): Promise<StartedSystem> {
  if (!system.ok) throw new Error(system.message);
  started.push(system);
  return system;
}

/** The system's one service, which the steps reach. */
function main(system: StartedSystem) {
  return primaryOf(system.view);
}

function answers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "localhost", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

const SERVE = { serve: { command: "node server.mjs", ready: "/" }, env: { PORT: "{port}", DB: "{dir}/db.sqlite3", TOKEN: "{token}" } } as const;

describe("a system nukadoko serves", () => {
  it("starts the program on its own port with the system's env, writes a redacted log, and stops it", async () => {
    const progress = createCaptureSink();
    const system = await startOk(await starter(progress).start("default", recipe(SERVE), []));
    const dir = path.join(runDir, "systems", "default", "main");

    expect(main(system).url).toMatch(/^http:\/\/localhost:\d+$/);
    const port = Number(new URL(main(system).url!).port);
    expect(main(system).env).toEqual({ PORT: String(port), DB: `${dir}/db.sqlite3`, TOKEN: expect.stringMatching(/^[0-9a-f]{32}$/) });
    expect(system.view.secrets).toEqual([
      { name: "SYSTEM_TOKEN", value: main(system).env.TOKEN },
      { name: "SYSTEM_TRACE_IDS", value: system.view.tracePrefix, keep: "trace-ids" },
    ]);
    expect(main(system).log).toBe(path.join(dir, "program.log"));
    expect(await (await fetch(`${main(system).url}/hello`)).json()).toEqual({ path: "/hello", db: `${dir}/db.sqlite3`, token: main(system).env.TOKEN });
    expect(progress.text()).toMatch(
      new RegExp(
        `^system default: serve started: node server\\.mjs, waiting for http://localhost:${port}/\\n` +
          `system default: serve \\d+\\.\\ds, http://localhost:${port} {2}\\(log project/systems/default/main/program\\.log\\)\\n$`,
      ),
    );

    expect(await system.stop()).toEqual({ exitedEarly: null, late: new Map(), eventsLate: new Map(), paths: new Map(), stateWrites: new Map(), recounted: [] });
    expect(await answers(port)).toBe(false);
    expect(readFileSync(path.join(dir, "program.log"), "utf8")).toBe("$ node server.mjs\nlistening with token {{secret.SYSTEM_TOKEN}}\n");
    expect(system.record()).toEqual({
      name: "default",
      tree: "head",
      primary: "main",
      url: `http://localhost:${port}`,
      error: null,
      timings: { stop_ms: expect.any(Number) },
      services: [
        {
          name: "main",
          code: "tree",
          root: ".",
          url: `http://localhost:${port}`,
          commands: [{ phase: "serve", argv: ["node", "server.mjs"] }],
          timings: { serve_ms: expect.any(Number) },
          log: "systems/default/main/program.log",
          error: null,
        },
      ],
    });
  });

  it("builds once for every system of the tree, and prepares each system with its own env", async () => {
    writeFileSync(path.join(rootDir, "count.mjs"), 'import { appendFileSync } from "node:fs"; appendFileSync(process.argv[2], "x");\n');
    const program: ProgramInput = {
      ...SERVE,
      build: [["node", "count.mjs", "{root}/builds"]],
      prepare: [["node", "-e", "require('node:fs').writeFileSync(process.env.DB, process.env.PORT)"]],
    };
    const shared = starter();
    const one = await startOk(await shared.start("one", recipe(program), []));
    const two = await startOk(await shared.start("two", recipe(program), []));

    expect(readFileSync(path.join(rootDir, "builds"), "utf8")).toBe("x");
    expect(readFileSync(path.join(runDir, "systems", "two", "main", "db.sqlite3"), "utf8")).toBe(main(two).env.PORT);
    expect(main(one).url).not.toBe(main(two).url);
    expect(one.record().services[0]!.commands.map((command) => command.phase)).toEqual(["build", "prepare", "serve"]);
    expect(two.record().services[0]!.commands.map((command) => command.phase)).toEqual(["prepare", "serve"]);
    expect(readFileSync(path.join(runDir, "systems", "two", "main", "program.log"), "utf8")).toContain("# build: the same commands already ran for system one\n");
  });

  it("stops the program a shell started, so nothing of the system keeps its port", async () => {
    if (process.platform === "win32") return;
    const system = await startOk(await starter().start("default", recipe({ ...SERVE, serve: { command: ["sh", "-c", "node server.mjs"] } }), []));
    const port = Number(new URL(main(system).url!).port);
    await system.stop();
    expect(await answers(port)).toBe(false);
  });

  it("says the program exited during the pass when it is gone at stop", async () => {
    writeFileSync(path.join(rootDir, "brief.mjs"), `${SERVER}setTimeout(() => process.exit(7), 300);\n`);
    const system = await startOk(await starter().start("default", recipe({ ...SERVE, serve: { command: "node brief.mjs" } }), []));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect((await system.stop()).exitedEarly).toBe("the program exited with code 7 during the pass; see project/systems/default/main/program.log");
  });
});

describe("a system that does not start", () => {
  it("fails at a prepare command that exits non-zero, with the end of the log, and runs nothing after it", async () => {
    writeFileSync(path.join(rootDir, "migrate.mjs"), "console.log(`migrating ${process.env.TOKEN}`);\nprocess.exit(3);\n");
    const system = await starter().start("default", recipe({ ...SERVE, prepare: ["node migrate.mjs"] }), []);
    expect(system.ok).toBe(false);
    if (system.ok) return;
    expect(system.message).toBe(
      "the program did not start for system default: prepare command node migrate.mjs exited with code 3. " +
        "The end of project/systems/default/main/program.log:\n$ node migrate.mjs\nmigrating {{secret.SYSTEM_TOKEN}}",
    );
    expect(system.record()).toMatchObject({
      url: expect.stringMatching(/^http:\/\/localhost:\d+$/),
      error: expect.stringContaining("exited with code 3"),
      services: [{ commands: [{ phase: "prepare" }], error: expect.stringContaining("exited with code 3") }],
    });
  });

  it("fails when the server exits before its ready path answers", async () => {
    const system = await starter().start("default", recipe({ ...SERVE, serve: { command: ["node", "-e", "process.exit(2)"] } }), []);
    expect(system.ok).toBe(false);
    if (system.ok) return;
    expect(system.message).toMatch(/^the program did not start for system default: serve command node -e 'process\.exit\(2\)' exited with code 2 before http:\/\/localhost:\d+\/ answered\./);
  });

  it("fails when the ready path does not answer 2xx in time, and stops the server it started", async () => {
    writeFileSync(path.join(rootDir, "pid.mjs"), `import { writeFileSync } from "node:fs"; writeFileSync("pid", String(process.pid));\n${SERVER}`);
    const system = await starter().start("default", recipe({ ...SERVE, serve: { command: "node pid.mjs", ready: "/fail", timeout_ms: 800 } }), []);
    expect(system.ok).toBe(false);
    if (system.ok) return;
    expect(system.message).toMatch(/serve command node pid\.mjs did not answer http:\/\/localhost:\d+\/fail with a 2xx status within 800 ms \(timeout_ms\); the last answer was 500\./);
    const pid = Number(readFileSync(path.join(rootDir, "pid"), "utf8"));
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it("does not follow a redirect from the ready path, and names where it pointed", async () => {
    writeFileSync(
      path.join(rootDir, "redirect.mjs"),
      [
        'import { createServer } from "node:http";',
        "createServer((req, res) => {",
        '  if (req.url === "/up") res.writeHead(302, { location: "/login" });',
        "  else res.writeHead(200);",
        "  res.end();",
        "}).listen(Number(process.env.PORT));",
      ].join("\n"),
    );
    const system = await starter().start("default", recipe({ serve: { command: "node redirect.mjs", ready: "/up", timeout_ms: 800 }, env: { PORT: "{port}" } }), []);
    expect(system.ok ? null : system.message).toMatch(
      /did not answer http:\/\/localhost:\d+\/up with a 2xx status within 800 ms \(timeout_ms\); the last answer was 302, a redirect to \/login, which the ready check does not follow\./,
    );
    // The program's log has the one path it was asked, never /login.
    expect(readFileSync(path.join(runDir, "systems", "default", "main", "program.log"), "utf8")).not.toContain("/login");
  });

  it("refuses a fixed port something already answers on", async () => {
    const holder = net.createServer().listen(0);
    await new Promise((resolve) => holder.once("listening", resolve));
    const port = (holder.address() as net.AddressInfo).port;
    try {
      const system = await starter().start("default", recipe({ ...SERVE, serve: { command: "node server.mjs", port } }), []);
      expect(system.ok).toBe(false);
      if (system.ok) return;
      expect(system.message).toBe(
        `the program did not start for system default: something already answers on port ${port}, so every request would reach a server nukadoko did not start; stop it, or write port: "auto"`,
      );
    } finally {
      holder.close();
    }
  });

  it("refuses a placeholder the system has no value for, by name", async () => {
    const build = await starter().start("default", recipe({ build: ["make PORT={port}"] }), []);
    expect(build.ok ? null : build.message).toBe(
      "the program did not start for system default: build[0] names {port}, which has no value here: build runs once per tree, before any system exists",
    );
    const env = await starter().start("default", recipe({ env: { PORT: "{port}" } }), []);
    expect(env.ok ? null : env.message).toBe("the program did not start for system default: env.PORT names {port}, which has no value here: this system has neither serve nor url");
  });

  it("fails when setup throws, after stopping the server", async () => {
    let port = 0;
    const system = await starter().start(
      "default",
      recipe({
        ...SERVE,
        setup: (system) => {
          port = system.port!;
          throw new Error("no admin user");
        },
      }),
      [],
    );
    expect(system.ok ? null : system.message).toBe("the program did not start for system default: setup threw: no admin user. The end of project/systems/default/main/program.log:\n$ node server.mjs\nlistening with token {{secret.SYSTEM_TOKEN}}\n# setup");
    expect(await answers(port)).toBe(false);
  });
});

// Whether a process is alive, by pid: `kill(pid, 0)` throws once it is
// gone. A process just killed can stay for a moment until it is reaped,
// so this waits up to 2 seconds for it to go.
async function alive(pid: number): Promise<boolean> {
  const until = Date.now() + 2_000;
  for (;;) {
    try {
      process.kill(pid, 0);
    } catch {
      return false;
    }
    if (Date.now() > until) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe("the limit and the process group of each phase", () => {
  it("stops a build command past its timeout_ms and fails the system, naming the phase and the log", async () => {
    writeFileSync(path.join(rootDir, "hang.mjs"), 'import { writeFileSync } from "node:fs"; writeFileSync("pid", String(process.pid)); console.log("building"); setInterval(() => {}, 1000);\n');
    const progress = createCaptureSink();
    const begun = Date.now();
    const system = await starter(progress).start("default", recipe({ build: [{ command: "node hang.mjs", timeout_ms: 300 }] }), []);
    expect(system.ok ? null : system.message).toBe(
      "the program did not start for system default: build command node hang.mjs did not finish within 300 ms (timeout_ms). " +
        "The end of project/systems/default/main/program.log:\n$ node hang.mjs\nbuilding",
    );
    expect(Date.now() - begun).toBeLessThan(6_000);
    expect(await alive(Number(readFileSync(path.join(rootDir, "pid"), "utf8")))).toBe(false);
    expect(progress.text()).toBe("system default: build started: node hang.mjs\n");
  });

  it.runIf(process.platform !== "win32")("ends a prepare command whose child holds its output, and stops that child", async () => {
    writeFileSync(
      path.join(rootDir, "leave.mjs"),
      [
        'import { spawn } from "node:child_process";',
        'import { writeFileSync } from "node:fs";',
        "const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' });",
        "child.unref();",
        'writeFileSync("pid", String(child.pid));',
        'console.log("prepared");',
        "",
      ].join("\n"),
    );
    const system = await startOk(await starter().start("default", recipe({ ...SERVE, prepare: ["node leave.mjs"] }), []));
    expect(system.record().services[0]!.commands.map((command) => command.phase)).toEqual(["prepare", "serve"]);
    expect(await alive(Number(readFileSync(path.join(rootDir, "pid"), "utf8")))).toBe(false);
  });

  it("fails a setup and a url function past their timeout_ms", async () => {
    const setup = await starter().start("default", recipe({ ...SERVE, setup: { run: () => new Promise(() => {}), timeout_ms: 200 } }), []);
    expect(setup.ok ? null : setup.message).toMatch(/^the program did not start for system default: setup did not finish within 200 ms \(timeout_ms\)\. The end of /);
    const url = await starter().start("at-url", recipe({ url: { resolve: () => new Promise<string>(() => {}), timeout_ms: 200 } }), []);
    expect(url.ok ? null : url.message).toBe(
      "the program did not start for system at-url: the url function did not finish within 200 ms (timeout_ms). The end of project/systems/at-url/main/program.log:\n# the url function was abandoned at its limit (200 ms); it stops only if it honours its signal",
    );
  });

  it("prints a line as each phase starts, and what setup prints, redacted, on the progress sink and in the log", async () => {
    const progress = createCaptureSink();
    const system = await startOk(
      await starter(progress).start(
        "default",
        recipe({
          ...SERVE,
          build: [["node", "-e", "0"]],
          prepare: [["node", "-e", "0"], ["node", "-e", "1", "{token}"]],
          setup: (system) => {
            console.log(`seeding admin with ${system.env.TOKEN}`);
          },
        }),
        [],
      ),
    );
    const token = main(system).env.TOKEN!;
    const lines = progress.text().split("\n");
    expect(lines.slice(0, 5)).toEqual([
      "system default: build started: node -e 0",
      "system default: prepare started: node -e 0; node -e 1 {{secret.SYSTEM_TOKEN}}",
      `system default: serve started: node server.mjs, waiting for ${main(system).url}/`,
      "system default: setup started",
      "seeding admin with {{secret.SYSTEM_TOKEN}}",
    ]);
    expect(lines[5]).toMatch(/^system default: build \d+\.\ds, prepare \d+\.\ds, serve \d+\.\ds, setup \d+\.\ds, http:\/\/localhost:\d+ {2}\(log /);
    expect(progress.text()).not.toContain(token);
    expect(readFileSync(path.join(runDir, "systems", "default", "main", "program.log"), "utf8")).toContain("# setup\nseeding admin with {{secret.SYSTEM_TOKEN}}\n");
  });

  it("stops a start that is waiting for ready at once when it is aborted, and reports it as aborted", async () => {
    writeFileSync(path.join(rootDir, "slow.mjs"), 'import { writeFileSync } from "node:fs"; writeFileSync("pid", String(process.pid)); setInterval(() => {}, 1000);\n');
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 300);
    const begun = Date.now();
    const system = await starter().start("default", recipe({ ...SERVE, serve: { command: "node slow.mjs", timeout_ms: 60_000 } }), [], abort.signal);
    expect(system.ok).toBe(false);
    if (system.ok) return;
    expect(system.aborted).toBe(true);
    expect(Date.now() - begun).toBeLessThan(3_000);
    expect(await alive(Number(readFileSync(path.join(rootDir, "pid"), "utf8")))).toBe(false);
  });
});

describe("a system nukadoko does not serve", () => {
  it.each([
    ["localhost:4123", 'must be an http: or https: URL, such as "http://localhost:3000"'],
    [
      "http://user:hunter2@127.0.0.1:1",
      "must not hold a user or a password: fetch refuses such a URL, and every record names the system's URL; a step sends credentials itself, from an env file",
    ],
  ])("refuses a url function that answers %s, without quoting it", async (answer, reason) => {
    const system = await starter().start("default", recipe({ url: () => answer }), []);
    expect(system.ok ? null : system.message).toBe(`the program did not start for system default: the url function's answer ${reason}`);
    expect(system.ok ? null : system.message).not.toContain("hunter2");
  });


  it("fills {port} with the url's port, as written or the scheme's, in env, in prepare, and for setup", async () => {
    const seen: (number | undefined)[] = [];
    const cases = [
      ["https://a.example", "443"],
      ["http://a.example", "80"],
      ["http://127.0.0.1:9/app", "9"],
      ["https://a.example:8443", "8443"],
    ] as const;
    for (const [url, port] of cases) {
      const system = await startOk(
        await starter().start(
          "default",
          recipe({
            url: () => url,
            env: { PORT: "{port}" },
            prepare: [["node", "-e", "console.log(`prepared on ${process.argv[1]}`)", "{port}"]],
            setup: (given) => {
              seen.push(given.port);
            },
          }),
          [],
        ),
      );
      expect(main(system).env).toEqual({ PORT: port });
      expect(readFileSync(path.join(runDir, "systems", "default", "main", "program.log"), "utf8")).toContain(`prepared on ${port}\n`);
      await system.stop();
      rmSync(path.join(runDir, "systems", "default", "main"), { recursive: true, force: true });
    }
    expect(seen).toEqual(cases.map(([, port]) => Number(port)));
  });

  it("reaches a url, a function of the system, and starts nothing", async () => {
    const progress = createCaptureSink();
    const system = await startOk(
      await starter(progress).start("pr-12", recipe({ environments: { "pr-12": { url: ({ name }) => `https://${name}.preview.example` } } }, "pr-12"), []),
    );
    expect(system.view).toEqual({
      name: "pr-12",
      primary: "main",
      secrets: [
        { name: "SYSTEM_TOKEN", value: expect.any(String) },
        { name: "SYSTEM_TRACE_IDS", value: expect.stringMatching(/^[0-9a-f]{8}$/), keep: "trace-ids" },
      ],
      tracePrefix: expect.stringMatching(/^[0-9a-f]{8}$/),
      services: [
        {
          name: "main",
          url: "https://pr-12.preview.example",
          port: 443,
          root: rootDir,
          env: {},
          log: null,
          dir: path.join(runDir, "systems", "pr-12", "main"),
          events: null,
          // A program with no tables list marks no table.
          tables: { marked: {} },
          // Its code is the tree's, so its requests carry a traceparent.
          stamped: true,
        },
      ],
      // No setup made a value, and the program declares no stepsReach.
      setupResult: null,
      stepsReach: "any",
    });
    expect(progress.text()).toBe("");
    await system.stop();
    expect(system.record()).toEqual({
      name: "pr-12",
      tree: "head",
      primary: "main",
      url: "https://pr-12.preview.example",
      error: null,
      timings: { stop_ms: expect.any(Number) },
      services: [
        {
          name: "main",
          code: "tree",
          root: ".",
          url: "https://pr-12.preview.example",
          commands: [],
          timings: {},
          log: null,
          error: null,
          // nukadoko does not read the log or the events of a program it did
          // not start.
          program_log: null,
          events: null,
        },
      ],
    });
    expect(existsSync(path.join(runDir, "systems", "pr-12", "main", "program.log"))).toBe(false);
  });
});

// Two services that name each other: shop asks billing for its answer
// on /relay, so a request to shop reaches billing too.
const RELAY = [
  'import { createServer } from "node:http";',
  "console.log(`${process.env.NAME} listening`);",
  "createServer(async (req, res) => {",
  '  if (req.url === "/relay") {',
  "    const peer = await (await fetch(`${process.env.PEER_URL}/`)).json();",
  '    res.writeHead(200, { "content-type": "application/json" });',
  "    res.end(JSON.stringify({ name: process.env.NAME, peer }));",
  "    return;",
  "  }",
  '  res.writeHead(200, { "content-type": "application/json" });',
  "  res.end(JSON.stringify({ name: process.env.NAME, dir: process.env.DIR, token: process.env.TOKEN }));",
  "}).listen(Number(process.env.PORT));",
  "",
].join("\n");

const TWO = {
  primary: "shop",
  env: { PORT: "{port}", DIR: "{dir}", TOKEN: "{token}" },
  services: {
    shop: { serve: { command: "node relay.mjs" }, env: { NAME: "shop", PEER_URL: "{service.billing.url}" } },
    billing: { root: "billing", serve: { command: "node ../relay.mjs" }, env: { NAME: "billing", PEER_URL: "{service.shop.url}", SHOP_PORT: "{service.shop.port}" } },
  },
} as const;

describe("a system of more than one service", () => {
  beforeEach(() => {
    writeFileSync(path.join(rootDir, "relay.mjs"), RELAY);
    mkdirSync(path.join(rootDir, "billing"));
  });

  it("knows every service's address before any starts, so each names the others, and records each service apart", async () => {
    const progress = createCaptureSink();
    const system = await startOk(await starter(progress).start("default", recipe(TWO), []));
    const [shop, billing] = system.view.services;
    const shopDir = path.join(runDir, "systems", "default", "shop");
    const billingDir = path.join(runDir, "systems", "default", "billing");

    expect(system.view.primary).toBe("shop");
    expect(main(system)).toBe(shop);
    expect(shop!.env.PEER_URL).toBe(billing!.url);
    expect(billing!.env.PEER_URL).toBe(shop!.url);
    expect(billing!.env.SHOP_PORT).toBe(String(shop!.port));
    // `{token}` is the system's, one for both; `{dir}` is each service's own.
    expect(billing!.env.TOKEN).toBe(shop!.env.TOKEN);
    expect([shop!.env.DIR, billing!.env.DIR]).toEqual([shopDir, billingDir]);
    expect(billing!.root).toBe(path.join(rootDir, "billing"));
    expect(await (await fetch(`${shop!.url}/relay`)).json()).toEqual({ name: "shop", peer: { name: "billing", dir: billingDir, token: shop!.env.TOKEN } });
    const lines = progress.text().split("\n");
    expect(lines.filter((line) => line.includes("serve started")).sort()).toEqual([
      `system default: billing: serve started: node ../relay.mjs, waiting for ${billing!.url}/`,
      `system default: shop: serve started: node relay.mjs, waiting for ${shop!.url}/`,
    ]);
    expect(lines).toContain(`system default: shop ${shop!.url}, billing ${billing!.url}  (project/systems/default)`);

    await system.stop();
    expect(readFileSync(path.join(shopDir, "program.log"), "utf8")).toBe("$ node relay.mjs\nshop listening\n");
    expect(readFileSync(path.join(billingDir, "program.log"), "utf8")).toBe("$ node ../relay.mjs\nbilling listening\n");
    const record = system.record();
    expect(record).toMatchObject({ name: "default", primary: "shop", url: shop!.url, error: null });
    expect(record.services.map((service) => [service.name, service.code, service.root, service.url, service.log])).toEqual([
      ["shop", "tree", ".", shop!.url, "systems/default/shop/program.log"],
      ["billing", "tree", "billing", billing!.url, "systems/default/billing/program.log"],
    ]);
  });

  it("stops every service when one does not start, and names that one", async () => {
    const broken = { ...TWO, services: { ...TWO.services, billing: { ...TWO.services.billing, serve: { command: ["node", "-e", "process.exit(4)"] } } } };
    const system = await starter().start("default", recipe(broken), []);

    expect(system.ok).toBe(false);
    if (system.ok) return;
    expect(system.message).toMatch(/^the program did not start for system default: service billing: serve command node -e 'process\.exit\(4\)' exited with code 4 before /);
    const record = system.record();
    expect(record.error).toMatch(/^service billing: serve command/);
    expect(record.services.find((service) => service.name === "billing")!.error).toMatch(/^serve command/);
    expect(record.services.find((service) => service.name === "shop")!.error).toBeNull();
    const shopPort = Number(new URL(record.services[0]!.url!).port);
    expect(await answers(shopPort)).toBe(false);
  });

  it("reaches a service with external: true at its url, and runs nothing of it", async () => {
    const system = await startOk(
      await starter().start(
        "default",
        recipe({ ...TWO, services: { shop: TWO.services.shop, billing: { external: true, url: "https://billing.example" } } }),
        [],
      ),
    );
    expect(system.view.services[0]!.env.PEER_URL).toBe("https://billing.example");
    await system.stop();
    expect(system.record().services[1]).toEqual({
      name: "billing",
      code: "external",
      url: "https://billing.example",
      commands: [],
      timings: {},
      log: null,
      error: null,
      program_log: null,
      events: null,
    });
  });

  it("gives a url function the service it answers for, and setup every service", async () => {
    const seen: string[] = [];
    let services: Record<string, unknown> = {};
    const system = await startOk(
      await starter().start(
        "default",
        recipe({
          ...TWO,
          services: { shop: TWO.services.shop, billing: { url: ({ service }: { service: string }) => (seen.push(service), "https://billing.example") } },
          setup: (setupSystem: { services: Record<string, unknown> }) => {
            services = setupSystem.services;
          },
        }),
        [],
      ),
    );
    expect(seen).toEqual(["billing"]);
    expect(Object.keys(services)).toEqual(["shop", "billing"]);
    expect(services.billing).toMatchObject({ url: "https://billing.example", port: 443, root: rootDir, dir: path.join(runDir, "systems", "default", "billing") });
    expect(services.shop).toMatchObject({ url: main(system).url, env: main(system).env });
  });
});

describe.runIf(process.platform === "win32")("a system on Windows", () => {
  it("serves through a .cmd file, and stopping the system ends the server the batch file started", async () => {
    writeFileSync(path.join(rootDir, "serve.cmd"), '@node "%~dp0server.mjs"\r\n');
    const system = await startOk(await starter().start("default", recipe({ ...SERVE, serve: { command: "serve.cmd" } }), []));
    const port = Number(new URL(main(system).url!).port);
    await system.stop();
    expect(await answers(port)).toBe(false);
  });
});
