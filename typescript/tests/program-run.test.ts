import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import {
  copyFixtureToTempDir,
  createCaptureSink,
  latestRunDir,
  latestRunJson,
  removeTempDir,
  repoRoot,
  sourceNodeArgs,
  stepRecordDir,
  stepRecordIds,
  stripRunProgressLines,
} from "./helpers/fixtures.js";
import { writeProgram } from "./helpers/fixtures.js";

// Responsibility: the program end to end through `nuka run`, `nuka
// run --concurrency`, `nuka do`, and `nuka check`: the system each starts,
// what run.json and each step record say about it, the env and the base
// URL the steps get, and a program that does not start.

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

async function cli(rootDir: string, args: string[]): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const stdout = createCaptureSink();
  const stderr = createCaptureSink();
  const exitCode = await runCli(args, { rootDir, stdout, stderr });
  return { exitCode, stdout: stdout.text(), stderr: stderr.text() };
}

/** The CLI in a process of its own, for what only the real
 * `process.stderr` shows: in process, `stderr` is a capture sink. */
function spawnedCli(rootDir: string, args: string[]): Promise<{ exitCode: number; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [...sourceNodeArgs, path.join(repoRoot, "src", "cli.ts"), ...args], { cwd: rootDir, timeout: 60_000 }, (error, _stdout, stderr) => {
      resolve({ exitCode: error === null ? 0 : typeof error.code === "number" ? error.code : -1, stderr });
    });
  });
}

function stepResult(rootDir: string, id: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(stepRecordDir(rootDir, id), "record.json"), "utf8")) as Record<string, unknown>;
}

describe("a program nukadoko serves", () => {
  let rootDir: string;

  beforeEach(async () => {
    rootDir = await copyFixtureToTempDir("program-project");
  });

  afterEach(async () => {
    await removeTempDir(rootDir);
  });

  it("nuka run starts one system, gives the steps its URL and env, records it, and stops it", async () => {
    const { exitCode, stderr } = await cli(rootDir, ["run"]);

    expect(stripRunProgressLines(stderr)).toBe("");
    expect(stderr).toMatch(/^system default: serve \d+\.\ds, http:\/\/localhost:\d+ {2}\(log \.nukadoko\/runs\/[^/]+\/systems\/default\/main\/program\.log\)$/m);
    expect(exitCode).toBe(0);
    const run = latestRunJson(rootDir);
    const systemDir = path.join(latestRunDir(rootDir), "systems", "default", "main");
    const url = run.systems[0].url as string;
    expect(run.systems).toEqual([
      {
        name: "default",
        tree: "head",
        primary: "main",
        url,
        error: null,
        timings: { stop_ms: expect.any(Number) },
        services: [
          {
            name: "main",
            code: "tree",
            root: ".",
            url: expect.stringMatching(/^http:\/\/localhost:\d+$/),
            commands: [{ phase: "serve", argv: ["node", "app/server.mjs"] }],
            timings: { serve_ms: expect.any(Number) },
            log: "systems/default/main/program.log",
            error: null,
            // One request reached the program, whose log carries no trace id.
            program_log: { stamped: 1, lines: 0, late: 0, tagged: 0 },
          },
        ],
      },
    ]);
    expect(run.environments).toEqual([expect.objectContaining({ name: "default", base_url: url })]);

    const [askId] = stepRecordIds(rootDir).filter((id) => stepResult(rootDir, id).step === "ask-program");
    const record = stepResult(rootDir, askId!);
    expect(record.system_name).toBe("default");
    expect(record.result).toEqual({
      db: `${systemDir}/db.sqlite3`,
      token: "{{secret.SYSTEM_TOKEN}}",
      stepDb: `${systemDir}/db.sqlite3`,
      processDb: `${systemDir}/db.sqlite3`,
    });
    expect(readFileSync(path.join(systemDir, "program.log"), "utf8")).toBe("$ node app/server.mjs\nlistening with token {{secret.SYSTEM_TOKEN}}\n");
    expect(await answers(Number(new URL(url).port))).toBe(false);
    expect(process.env.DB).toBeUndefined();
  });

  it("nuka run --concurrency 2 starts one system in the parent, and every worker sends its requests there", async () => {
    await copyFile(path.join(rootDir, "features", "system.feature"), path.join(rootDir, "features", "system-again.feature"));
    const { exitCode, stderr } = await cli(rootDir, ["run", "--concurrency", "2"]);

    // Each worker names the scenario it starts.
    expect(stripRunProgressLines(stderr).replace(/^scenario start {2}worker \d .*\n/gm, "")).toBe("");
    expect(exitCode).toBe(0);
    const run = latestRunJson(rootDir);
    expect(run.systems).toHaveLength(1);
    const asks = stepRecordIds(rootDir)
      .map((id) => stepResult(rootDir, id))
      .filter((record) => record.step === "ask-program");
    expect(asks).toHaveLength(2);
    const systemDir = path.join(latestRunDir(rootDir), "systems", "default", "main");
    for (const record of asks) {
      expect(record.system_name).toBe("default");
      expect(record.result).toMatchObject({ db: `${systemDir}/db.sqlite3`, processDb: `${systemDir}/db.sqlite3` });
    }
  });

  it("starts a system for each environment, each with a directory of its own", async () => {
    writeProgram(rootDir, ["{", '  serve: { command: "node app/server.mjs", ready: "/whoami" },', '  env: { PORT: "{port}", DB: "{dir}/db.sqlite3", TOKEN: "{token}" },', '  environments: { other: { env: { DB: "{dir}/other.sqlite3" } } },', "}"].join("\n"));
    const { exitCode } = await cli(rootDir, ["run", "--env", "default", "--env", "other"]);

    expect(exitCode).toBe(0);
    const run = latestRunJson(rootDir);
    expect(run.systems.map((system: { name: string; services: { log: string }[] }) => [system.name, system.services[0]!.log])).toEqual([
      ["default", "systems/default/main/program.log"],
      ["other", "systems/other/main/program.log"],
    ]);
    expect(run.systems[0].url).not.toBe(run.systems[1].url);
    const dbs = stepRecordIds(rootDir)
      .map((id) => stepResult(rootDir, id))
      .filter((record) => record.step === "ask-program")
      .map((record) => [record.system_name, (record.result as { db: string }).db]);
    const runDir = latestRunDir(rootDir);
    expect(dbs.sort()).toEqual([
      ["default", path.join(runDir, "systems", "default", "main", "db.sqlite3")],
      ["other", path.join(runDir, "systems", "other", "main", "other.sqlite3")],
    ]);
  });

  it("fails the run when the program does not start, names why, and runs no scenario", async () => {
    writeProgram(rootDir, '{ serve: { command: ["node", "-e", "console.log(\'no database\'); process.exit(4)"] } }');
    const { exitCode, stderr } = await cli(rootDir, ["run"]);

    expect(exitCode).toBe(1);
    expect(stderr).toContain(
      "failed\tprogram-start-failed\t-\tthe program did not start for system default: serve command node -e 'console.log('\\''no database'\\''); process.exit(4)' exited with code 4 before http://localhost:",
    );
    expect(stderr).toContain("no database\n");
    expect(stepRecordIds(rootDir)).toEqual([]);
    const run = latestRunJson(rootDir);
    // The terminal and the summary name the log from the project root.
    const log = `${run.run_dir}/systems/default/main/program.log`;
    expect(stderr).toContain(`. The end of ${log}: $ node -e`);
    expect(readFileSync(path.join(latestRunDir(rootDir), "summary.md"), "utf8")).toContain(
      `No scenario that ran failed, but the run did. The program did not start for system default (\`program-start-failed\`), so no scenario ran there; its log is \`${log}\`.`,
    );
    expect(run.systems).toEqual([
      expect.objectContaining({
        name: "default",
        error: expect.stringContaining("exited with code 4"),
        services: [expect.objectContaining({ name: "main", error: expect.stringContaining("exited with code 4"), log: "systems/default/main/program.log" })],
      }),
    ]);
    expect(run.counts.passed).toBe(0);
  });

  it("stops a build that does not finish within its timeout_ms, says so when it starts and when it stops, and runs no scenario", async () => {
    writeProgram(rootDir, ["{", '  build: [{ command: ["node", "-e", "console.log(\'building\'); setInterval(() => {}, 1000)"], timeout_ms: 500 }],', '  serve: { command: "node app/server.mjs", ready: "/whoami" },', '  env: { PORT: "{port}" },', "}"].join("\n"));
    const startedAt = Date.now();
    const { exitCode, stderr } = await cli(rootDir, ["run"]);

    expect(exitCode).toBe(1);
    // The default limit is 600 s; this one stops in well under a minute.
    expect(Date.now() - startedAt).toBeLessThan(60_000);
    const run = latestRunJson(rootDir);
    expect(stderr).toContain("system default: build started: node -e 'console.log('\\''building'\\''); setInterval(() => {}, 1000)'\n");
    expect(stderr).toContain(
      "failed\tprogram-start-failed\t-\tthe program did not start for system default: build command node -e 'console.log('\\''building'\\''); setInterval(() => {}, 1000)' " +
        `did not finish within 500 ms (timeout_ms). The end of ${run.run_dir}/systems/default/main/program.log: `,
    );
    expect(stderr).not.toContain("serve started");
    expect(stepRecordIds(rootDir)).toEqual([]);
  });

  it("shows what setup prints once each, redacted, on the terminal and in the log", async () => {
    writeProgram(rootDir, ["{", '  serve: { command: "node app/server.mjs", ready: "/whoami" },', '  env: { PORT: "{port}", DB: "{dir}/db.sqlite3", TOKEN: "{token}", ADMIN_PASSWORD: "{token}" },', "  setup(system) {", "    console.log(`seeding admin with ${system.env.ADMIN_PASSWORD}`);", "    process.stderr.write(`and with ${system.env.ADMIN_PASSWORD} again\\n`);", "  },", "}"].join("\n"));
    const { exitCode, stderr } = await spawnedCli(rootDir, ["run", "--no-check"]);

    expect(exitCode, stderr).toBe(0);
    const lines = stderr.split("\n");
    expect(lines.filter((line) => line.startsWith("seeding admin"))).toEqual(["seeding admin with {{secret.SYSTEM_TOKEN}}"]);
    expect(lines.filter((line) => line.startsWith("and with"))).toEqual(["and with {{secret.SYSTEM_TOKEN}} again"]);
    expect(lines.filter((line) => line.startsWith("system default: setup"))).toEqual(["system default: setup started"]);
    expect(stderr).not.toMatch(/[0-9a-f]{32}/);
    const log = readFileSync(path.join(latestRunDir(rootDir), "systems", "default", "main", "program.log"), "utf8");
    expect(log).toContain("# setup\nseeding admin with {{secret.SYSTEM_TOKEN}}\nand with {{secret.SYSTEM_TOKEN}} again\n");
  });

  it("imports the step files before the system's env is set, at --concurrency 1 and 2 alike, and gives it to the step when it runs", async () => {
    writeProgram(rootDir, '{ env: { IMPORT_MARK: "from-the-system" } }');
    await writeFile(
      path.join(rootDir, "features", "steps", "read-at-import.ts"),
      [
        'import { z } from "zod";',
        'import { defineStep } from "../../nukadoko-shim.js";',
        "",
        "// What IMPORT_MARK held when this module loaded, and when the step runs.",
        'const atImport = process.env.IMPORT_MARK ?? "unset";',
        "export default defineStep({",
        '  pattern: "the step returns what it read at import",',
        '  description: "IMPORT_MARK at import and at step time",',
        "  args: z.object({}),",
        "  returns: z.object({ atImport: z.string(), atStep: z.string() }),",
        "  mutates: false,",
        "  async run() {",
        '    return { atImport, atStep: process.env.IMPORT_MARK ?? "unset" };',
        "  },",
        "});",
        "",
      ].join("\n"),
    );
    await writeFile(path.join(rootDir, "features", "system.feature"), "Feature: A\n\n  Scenario: reads at import\n    When the step returns what it read at import\n");
    await copyFile(path.join(rootDir, "features", "system.feature"), path.join(rootDir, "features", "system-again.feature"));

    for (const concurrency of ["1", "2"]) {
      const { exitCode, stderr } = await cli(rootDir, ["run", "--no-check", "--concurrency", concurrency]);
      expect(exitCode, stderr).toBe(0);
      const results = stepRecordIds(rootDir)
        .map((id) => stepResult(rootDir, id))
        .filter((record) => (record.run_id as string) === latestRunJson(rootDir).run_id)
        .map((record) => record.result);
      expect(results, `--concurrency ${concurrency}`).toEqual([
        { atImport: "unset", atStep: "from-the-system" },
        { atImport: "unset", atStep: "from-the-system" },
      ]);
    }
  });

  it("names the log from the project root when the program exits during the pass", async () => {
    writeProgram(rootDir, [
        "// Answers the ready check, then exits.",
        "{",
        '  serve: { command: ["node", "-e", "require(\'http\').createServer((q, s) => { s.end(\'{}\'); setTimeout(() => process.exit(3), 20); }).listen(process.env.PORT)"] },',
        '  env: { PORT: "{port}" },',
        "}",
        "",
      ].join("\n"));
    const { stderr } = await cli(rootDir, ["run"]);

    const run = latestRunJson(rootDir);
    expect(stderr).toContain(
      `warning\tprogram-exited\t-\tsystem default: the program exited with code 3 during the pass; see ${run.run_dir}/systems/default/main/program.log\n`,
    );
  });

  it("nuka do starts the head system for its one step, and stops it after", async () => {
    const { exitCode, stdout, stderr } = await cli(rootDir, ["do", "ask-program", "--args", "{}"]);

    expect(exitCode).toBe(0);
    // One line when serve starts, and the ready line.
    expect(stderr).toMatch(
      /^system default: serve started: node app\/server\.mjs, waiting for http:\/\/localhost:(\d+)\/whoami\nsystem default: serve \d+\.\ds, http:\/\/localhost:\1 {2}\(log \.nukadoko\/do\/[^/]+\/system\/main\/program\.log\)\n$/,
    );
    const record = JSON.parse(stdout) as { step_record_id: string; system_name: string; result: { db: string; token: string } };
    const systemDir = path.join(stepRecordDir(rootDir, record.step_record_id), "system", "main");
    expect(record.system_name).toBe("default");
    expect(record.result).toMatchObject({ db: `${systemDir}/db.sqlite3`, token: "{{secret.SYSTEM_TOKEN}}" });
    expect(existsSync(path.join(systemDir, "program.log"))).toBe(true);
    const port = Number(/localhost:(\d+)/.exec(stderr)![1]);
    expect(await answers(port)).toBe(false);
  });

  it("records a step's own write in the system's directory, and leaves the program's writes there to its log", async () => {
    await writeFile(
      path.join(rootDir, "features", "write.feature"),
      "Feature: Writes beside the database\n\n  Scenario: two writers\n    When the step and the program each write a file beside the database\n",
    );
    const filesOf = (record: Record<string, unknown>): unknown =>
      (record.observed as { files: { path: string; change: string }[] | null }).files?.map((file) => [file.path, file.change]);

    expect((await cli(rootDir, ["run", "features/write.feature"])).exitCode).toBe(0);
    const systemDir = path.join(latestRunDir(rootDir), "systems", "default", "main");
    const [id] = stepRecordIds(rootDir);
    expect(filesOf(stepResult(rootDir, id!))).toEqual([[path.join(systemDir, "step-wrote.txt"), "added"]]);
    expect(existsSync(path.join(systemDir, "program-wrote.txt"))).toBe(true);

    const done = await cli(rootDir, ["do", "write-beside-database", "--args", "{}"]);
    expect(done.exitCode).toBe(0);
    const record = JSON.parse(done.stdout) as Record<string, unknown> & { step_record_id: string };
    const doSystemDir = path.join(stepRecordDir(rootDir, record.step_record_id), "system", "main");
    expect(filesOf(record)).toEqual([[path.join(doSystemDir, "step-wrote.txt"), "added"]]);
    expect(existsSync(path.join(doSystemDir, "program-wrote.txt"))).toBe(true);
  });

  it("nuka do writes no step record when the program does not start", async () => {
    writeProgram(rootDir, '{ prepare: ["node -e process.exit(5)"], url: "http://a.example" }');
    const { exitCode, stdout, stderr } = await cli(rootDir, ["do", "ask-program", "--args", "{}"]);

    expect(exitCode).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toMatch(
      // A finding is one line, so the log's lines are joined with spaces.
      /^system default: prepare started: node -e 'process\.exit\(5\)'\nfailed\tprogram-start-failed\t-\tthe program did not start for system default: prepare command node -e 'process\.exit\(5\)' exited with code 5\. The end of \.nukadoko\/do\/[^/]+\/system\/main\/program\.log: \$ node -e 'process\.exit\(5\)'\n {2}fix: /,
    );
    // The record's directory holds the system's log, and no record.
    const [id] = stepRecordIds(rootDir);
    expect(existsSync(path.join(stepRecordDir(rootDir, id!), "system", "main", "program.log"))).toBe(true);
    expect(existsSync(path.join(stepRecordDir(rootDir, id!), "record.json"))).toBe(false);
  });

  it("refuses a placeholder a system it starts has no value for before any command runs, in check, run, run --no-check, and do", async () => {
    writeProgram(rootDir, ["{", '  build: [["node", "-e", "require(\'fs\').writeFileSync(\'build-ran\', \'\')"]],', '  prepare: ["echo {port}"],', '  environments: { local: { serve: { command: "node app/server.mjs" }, env: { PORT: "{port}" } } },', "}"].join("\n"));
    const gap = "system default: prepare[0] names {port}, which has no value here: this system has neither serve nor url";
    const fix = "  fix: Remove {port} from prepare[0] of nukadoko.config.ts, or give system default serve or url.\n";

    const check = await cli(rootDir, ["check"]);
    expect(check.exitCode).toBe(1);
    expect(check.stdout).toContain(`error\tprogram-placeholder-unfilled\tnukadoko.config.ts\t${gap}\n${fix}`);
    expect(check.stdout).not.toContain("system local");

    for (const args of [["run", "--no-check"], ["do", "ask-program", "--args", "{}"]]) {
      const refused = await cli(rootDir, args);
      expect(refused.exitCode, args.join(" ")).toBe(2);
      expect(refused.stderr).toBe(`refused\tprogram-placeholder-unfilled\t-\t${gap}; nothing ran\n${fix}`);
    }
    expect((await cli(rootDir, ["run"])).stderr).toContain("program-placeholder-unfilled");
    expect(existsSync(path.join(rootDir, "build-ran"))).toBe(false);
    // The check and the run cover only the systems the invocation starts:
    // the system that serves has every value, so naming it alone neither
    // reports nor refuses the default system's gap.
    const checkLocal = await cli(rootDir, ["check", "--env", "local"]);
    expect(checkLocal.stdout).not.toContain("program-placeholder-unfilled");
    expect((await cli(rootDir, ["check", "--env", "local", "--env", "default"])).stdout).toContain(`${gap}\n${fix}`);
    const local = await cli(rootDir, ["run", "--env", "local"]);
    // Not refused (2): the scenarios ran in the system that serves.
    expect(local.exitCode).not.toBe(2);
    expect(local.stderr).not.toContain("program-placeholder-unfilled");
    expect(local.stderr).toMatch(/^system local: build \S+, prepare \S+, serve \S+, http:\/\/localhost:\d+ /m);
    const unknown = await cli(rootDir, ["check", "--env", "nope"]);
    expect(unknown.exitCode).toBe(2);
    expect(unknown.stderr).toMatch(/^refused\tunknown-environment\t-\tUnknown environment "nope"/);
  });

  it("nuka check refuses a program that does not parse, naming the file", async () => {
    writeProgram(rootDir, '{ serve: { command: "x" }, url: "http://a.example" }');
    const { exitCode, stderr } = await cli(rootDir, ["check"]);

    expect(exitCode).toBe(2);
    expect(stderr).toContain(
      `refused\tconfig-invalid\t-\tInvalid program at nukadoko.config.ts: program.url: serve and url are two ways to reach the program`,
    );
  });

  it.each([
    ["serve: { command: \"node app/server.mjs\", ready: \"//example.com/up\" }", "serve.ready: must be a path on the system's own server"],
    ["url: \"localhost:4123\"", 'url: must be an http: or https: URL, such as "http://localhost:3000"'],
    ["url: \"http://user:hunter2@127.0.0.1:1\"", "url: must not hold a user or a password"],
  ])("nuka check and nuka run refuse %s before anything runs", async (field, reason) => {
    writeProgram(rootDir, `{ ${field} }`);
    for (const args of [["check"], ["run", "--no-check"]]) {
      const { exitCode, stderr } = await cli(rootDir, args);
      expect(exitCode).toBe(2);
      expect(stderr).toContain(`refused\tconfig-invalid\t-\tInvalid program at nukadoko.config.ts: program.${reason}`);
      expect(stderr).not.toContain("hunter2");
    }
    expect(stepRecordIds(rootDir)).toEqual([]);
  });
});
