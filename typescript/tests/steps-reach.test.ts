import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import { bySeverity } from "./helpers/envelope.js";
import { createCaptureSink, createEmptyTempDir, ensureNukadokoShim, latestRunJson, removeTempDir, writeProgram } from "./helpers/fixtures.js";

// Responsibility: what a system declares with `stepsReach` and what its
// `setup` gives back, end to end (docs/spec.md "Steps reach"): the
// `setupResult` fixture, `runCommand` refused where the system says a
// service URL is the only way in, the cell that refusal makes broke, and
// the two `nuka check` findings that reach the same mistakes before
// anything runs.
//
// The program of each project here is reached at a `url` nothing listens
// at, so no system starts a server: a step reads `setupResult` and the
// refusal is judged without a request.

const dirs: string[] = [];

afterAll(async () => {
  for (const dir of dirs) await removeTempDir(dir);
});

/** A project whose steps import `nukadoko` by name, as a real project's
 * do: the `steps-reach-command` check reads that import. */
async function project(files: Readonly<Record<string, string>>, program: string): Promise<string> {
  await ensureNukadokoShim();
  const root = await createEmptyTempDir();
  dirs.push(root);
  writeFileSync(path.join(root, "package.json"), `${JSON.stringify({ name: "reach", private: true, type: "module" })}\n`);
  writeFileSync(path.join(root, "nukadoko.config.ts"), `import { defineConfig } from "nukadoko";\nexport default defineConfig({});\n`);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  writeProgram(root, program);
  return root;
}

async function cli(root: string, args: readonly string[]): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const stdout = createCaptureSink();
  const stderr = createCaptureSink();
  const exitCode = await runCli([...args], { rootDir: root, stdout, stderr });
  return { exitCode, stdout: stdout.text(), stderr: stderr.text() };
}

const TENANT_STEP = `import { z } from "zod";
import { defineStep } from "nukadoko";

export default defineStep({
  pattern: "the tenant is named",
  description: "Reads the tenant the system's setup made",
  args: z.object({}),
  returns: z.object({ tenant: z.string().describe("the tenant name") }),
  mutates: false,
  async run({ setupResult }) {
    return { tenant: (setupResult as { tenant: string }).tenant };
  },
});
`;

const TENANT_CLAIM = `import { z } from "zod";
import { defineStep } from "nukadoko";
import tenantIs from "./the-tenant-is-named.ts";

export default defineStep({
  pattern: "the tenant is {expected:string}",
  description: "Checks the tenant name",
  args: z.object({ expected: z.string(), tenant: z.string() }),
  from: { tenant: [tenantIs, "tenant"] },
  claims: [{ actual: "tenant", compare: "equal", expected: "expected" }],
});
`;

const COMMAND_STEP = `import { z } from "zod";
import { defineStep, runCommand } from "nukadoko";

export default defineStep({
  pattern: "the data is loaded from the command line",
  description: "Loads the data with the program's own command line",
  args: z.object({}),
  returns: z.object({ loaded: z.boolean().describe("whether the command ran") }),
  mutates: true,
  async run({}) {
    await runCommand("node", ["-e", "process.stdout.write('loaded')"]);
    return { loaded: true };
  },
});
`;

const FEATURE = `Feature: One set of steps

  Scenario: the tenant the setup made is the one the steps read
    Given the tenant is named
    Then the tenant is "t-staging"
`;

const COMMAND_FEATURE = `Feature: Reaching the program

  Scenario: the data is loaded
    Given the data is loaded from the command line
    And the tenant is named
    Then the tenant is "t-staging"
`;

const PROGRAM = `{
  url: "http://127.0.0.1:9",
  stepsReach: "url",
  setup: ({ conditions }) => ({ tenant: \`t-\${conditions.tenant}\` }),
  environments: { staging: { conditions: { tenant: "staging" } }, scratch: { stepsReach: "any", conditions: { tenant: "staging" } } },
}`;

describe("the setupResult fixture", () => {
  it("hands a step what the system's setup gave back, and run.json keeps it per system", async () => {
    const root = await project(
      { "features/one.feature": FEATURE, "features/steps/the-tenant-is-named.ts": TENANT_STEP, "features/steps/the-tenant-is.ts": TENANT_CLAIM },
      PROGRAM,
    );
    const run = await cli(root, ["run", "--env", "staging", "--json"]);
    expect(run.exitCode).toBe(0);
    const record = latestRunJson(root);
    expect(record.systems[0].setup_result).toEqual({ tenant: "t-staging" });
    // The claim read the value through the step that destructured the
    // fixture, so the tenant the setup made is the one the steps saw.
    expect(record.scenarios[0].steps[1].claims[0].actual).toBe("t-staging");
  });

  it("is reported before anything runs when a system declares no setup", async () => {
    const root = await project(
      { "features/one.feature": FEATURE, "features/steps/the-tenant-is-named.ts": TENANT_STEP, "features/steps/the-tenant-is.ts": TENANT_CLAIM },
      `{ url: "http://127.0.0.1:9" }`,
    );
    const checked = await cli(root, ["check", "--json"]);
    expect(checked.exitCode).toBe(1);
    const report = bySeverity(checked.stdout);
    const found = report.errors.find((error: { code: string }) => error.code === "setup-result-missing");
    expect(found.message).toBe(
      'step "the-tenant-is-named", or a fixture it needs, destructures setupResult, and system default declares no setup, ' +
        "so nothing makes a value for it: reading it throws there, every time",
    );
    expect(found.file).toBe("features/one.feature");
    expect(found.line).toBe(4);
  });

  it("throws in the step, naming the program, when a run reaches it with --no-check", async () => {
    const root = await project(
      { "features/one.feature": FEATURE, "features/steps/the-tenant-is-named.ts": TENANT_STEP, "features/steps/the-tenant-is.ts": TENANT_CLAIM },
      `{ url: "http://127.0.0.1:9" }`,
    );
    const run = await cli(root, ["run", "--no-check", "--json"]);
    expect(run.exitCode).toBe(1);
    const record = latestRunJson(root);
    expect(record.scenarios[0].steps[0].error.message).toBe(
      "setupResult: nothing made a value for it in this system: the program declares no setup, or its setup returned nothing. " +
        "Write setup in the program in nukadoko.config.ts and return what the steps read, such as { tenant }.",
    );
  });
});

describe('a system that declares stepsReach: "url"', () => {
  it("refuses runCommand, records the refused command with no exit code, and makes the cell broke", async () => {
    const root = await project(
      {
        "features/one.feature": COMMAND_FEATURE,
        "features/steps/the-tenant-is-named.ts": TENANT_STEP,
        "features/steps/the-tenant-is.ts": TENANT_CLAIM,
        "features/steps/the-data-is-loaded.ts": COMMAND_STEP,
      },
      PROGRAM,
    );
    const run = await cli(root, ["run", "--env", "staging", "--no-check", "--json"]);
    expect(run.exitCode).toBe(1);
    const record = latestRunJson(root);
    const step = record.scenarios[0].steps[0];
    expect(step.error.message).toBe(
      'runCommand is refused in step "the-data-is-loaded": environment "staging" declares stepsReach: "url", ' +
        "so code that runs with the scenarios reaches the program only through a service URL. " +
        "Send the request to the service's URL instead (baseURL, or services.<name>.url), such as its test API.",
    );
    // Nothing ran, so the entry carries no exit code and no duration: the
    // command it would have started, and why it did not.
    expect(step.observed.processes).toEqual([
      { command: ["node", "-e", "process.stdout.write('loaded')"], cwd: expect.any(String), refused: "steps-reach-url" },
    ]);
    expect(record.table.rows).toMatchObject([
      { cells: [{ outcome: "broke", line: 4, reason: 'the step at line 4 was refused a command: the environment declares stepsReach: "url"' }] },
    ]);
    const finding = record.findings.find((failure: { code: string }) => failure.code === "command-refused");
    expect(finding.message).toBe(
      'the data is loaded: environment "staging" declares stepsReach: "url", and runCommand was called, so nothing ran and the cell is broke: ' +
        'the step at line 4, "the data is loaded from the command line" (node)',
    );
  });

  it("is a note from nuka check, naming the system, before anything runs", async () => {
    const root = await project(
      {
        "features/one.feature": COMMAND_FEATURE,
        "features/steps/the-tenant-is-named.ts": TENANT_STEP,
        "features/steps/the-tenant-is.ts": TENANT_CLAIM,
        "features/steps/the-data-is-loaded.ts": COMMAND_STEP,
      },
      PROGRAM,
    );
    const checked = await cli(root, ["check", "--json"]);
    expect(checked.exitCode).toBe(0);
    const report = bySeverity(checked.stdout);
    const note = report.notes.find((entry: { code: string }) => entry.code === "steps-reach-command");
    expect(note.message).toBe(
      'the body of step "the-data-is-loaded" calls runCommand, which starts a process, and system staging declares stepsReach: "url", ' +
        "so that system refuses the call and the cell is broke (command-refused)",
    );
    const gated = await cli(root, ["check", "--fail-on", "steps-reach-command", "--json"]);
    expect(gated.exitCode).toBe(1);
  });

  it("leaves runCommand alone in a system that declares stepsReach: any", async () => {
    const root = await project(
      {
        "features/one.feature": COMMAND_FEATURE,
        "features/steps/the-tenant-is-named.ts": TENANT_STEP,
        "features/steps/the-tenant-is.ts": TENANT_CLAIM,
        "features/steps/the-data-is-loaded.ts": COMMAND_STEP,
      },
      PROGRAM,
    );
    const run = await cli(root, ["run", "--env", "scratch", "--json"]);
    expect(run.exitCode).toBe(0);
    const record = latestRunJson(root);
    expect(record.scenarios[0].steps[0].observed.processes[0].exit_code).toBe(0);
  });
});
