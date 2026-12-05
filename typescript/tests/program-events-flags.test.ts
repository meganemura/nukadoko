import { readFileSync } from "node:fs";
import { copyFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import { parseRunDocument } from "../src/report/run-document-schema.js";
import { copyFixtureToTempDir, createCaptureSink, latestRunDir, latestRunJson, latestRunJsonText, removeTempDir } from "./helpers/fixtures.js";
import { writeProgram } from "./helpers/fixtures.js";

// Responsibility: run.json's `flags` end to end, against
// tests/fixtures/events-project served in two environments that declare
// the two sides of the flag `quick_reorder`. The program's flag lines,
// not the environments' conditions, decide which side each criterion
// stands on: one scenario turns the flag on for one person in the system
// declared off, and the receipt's flag line comes from a job after its
// step's record. Each row counts its criteria by their table rows'
// verdicts, and a criterion seen on a side only in controls apart from
// them. Under --concurrency the system-stop pass reads every worker's lines.
// With the program's flags list read, every side it declares has a row,
// one no criterion evaluated included, and the only side of a flag the
// lines named says so; a list that was not read leaves the rows as the
// lines named them, and the summary names the system.

const FEATURE = [
  "Feature: Reordering an order in one press",
  "",
  "  @with:quick_reorder",
  "  Scenario: a returning customer reorders from the order page",
  '    Then the page of order 7 for "kim" offers "reorder"',
  "",
  "  Scenario: a customer the switch was turned on for sees the reorder button",
  '    Given the reorder switch is turned on for "aki"',
  '    When customer "lee" opens order 7',
  '    Then the page of order 7 for "aki" offers "reorder"',
  "",
  "  @with:quick_reorder",
  "  Scenario: a reorder goes through",
  '    When customer "kim" reorders order 7',
  '    Then the page of order 7 for "kim" offers "reorder"',
  "",
  "  Scenario: a receipt goes out after the order",
  '    When customer "kim" asks for a receipt of order 7',
  "    And the step waits",
  "",
  "  Scenario: an order that is not there offers nothing",
  '    Then the page of order 404 for "kim" offers "reorder"',
  "",
].join("\n");

const PROGRAM = [
  "{",
  '  serve: { command: "node app/server.mjs", ready: "/up" },',
  '  env: { PORT: "{port}", EXECUTION_EVENTS: "{events}", ADMIN_TOKEN: "{token}", JOBS_DIR: "{dir}/jobs", QUICK_REORDER: "{condition.quick_reorder}" },',
  "  environments: {",
  '    "reorder-off": { conditions: { quick_reorder: false } },',
  '    "reorder-on": { conditions: { quick_reorder: true } },',
  "  },",
  "}",
  "",
].join("\n");

const FILE = "features/events.feature";

function criterion(line: number, name: string, verdict: string, cells: readonly Record<string, unknown>[]): Record<string, unknown> {
  return { feature: FILE, line, name, verdict, cells };
}

describe("run.json's flags", () => {
  let rootDir: string;

  beforeEach(async () => {
    rootDir = await copyFixtureToTempDir("events-project");
    writeProgram(rootDir, PROGRAM);
    await writeFile(path.join(rootDir, FILE), FEATURE);
  });

  afterEach(async () => {
    await removeTempDir(rootDir);
  });

  it("gives each flag and side the criteria whose steps evaluated it there, by the side the lines name", async () => {
    const exitCode = await runCli(["run"], { rootDir, stdout: createCaptureSink(), stderr: createCaptureSink() });

    // The order that is not there fails in both environments.
    expect(exitCode).toBe(1);
    const run = latestRunJson(rootDir);
    const reorder = criterion(4, "a returning customer reorders from the order page", "proven", []);
    const switched = criterion(7, "a customer the switch was turned on for sees the reorder button", "held", []);
    const reorders = criterion(13, "a reorder goes through", "held", []);
    const receipt = criterion(17, "a receipt goes out after the order", "held", []);
    const missing = criterion(21, "an order that is not there offers nothing", "failed", []);
    const pass = (environment: string, gates: readonly (string | null)[]) => ({ environment, role: "required", outcome: "pass", gates });
    expect(run.flags).toEqual([
      {
        service: "main",
        name: "quick_reorder",
        side: "off",
        criteria: [
          // The control's Then failed in each of its two runs: the proof
          // stands on this side and the verdict on the other, so the
          // criterion is counted apart.
          { ...reorder, cells: [{ environment: "reorder-off", role: "control", outcome: "fail", line: 5, gates: ["boolean"] }] },
          { ...switched, cells: [pass("reorder-off", ["boolean"])] },
          // A control whose When broke is never proof: the row is held.
          { ...reorders, cells: [{ environment: "reorder-off", role: "control", outcome: "broke", line: 14, gates: ["boolean"] }] },
          // The job's line came after the step's record, and names no gate.
          { ...receipt, cells: [pass("reorder-off", [null])] },
          { ...missing, cells: [{ environment: "reorder-off", role: "required", outcome: "fail", line: 22, gates: ["boolean"] }] },
        ],
        counts: { held: 2, proven: 0, failed: 1, unproven: 0, moved: 0, controls: 2 },
      },
      {
        service: "main",
        name: "quick_reorder",
        side: "on",
        criteria: [
          { ...reorder, cells: [pass("reorder-on", ["boolean"])] },
          // Turned on for aki alone in the system declared off: the same
          // execution stands on both sides.
          { ...switched, cells: [pass("reorder-off", ["actor"]), pass("reorder-on", ["boolean"])] },
          { ...reorders, cells: [pass("reorder-on", ["boolean"])] },
          { ...receipt, cells: [pass("reorder-on", [null])] },
          { ...missing, cells: [{ environment: "reorder-on", role: "required", outcome: "fail", line: 22, gates: ["boolean"] }] },
        ],
        counts: { held: 3, proven: 1, failed: 1, unproven: 0, moved: 0, controls: 0 },
      },
    ]);

    // The receipt's flag line is in no step's record, only in its late file.
    const receiptSteps = (
      run.scenarios as {
        line: number;
        steps: { text: string; observed: { events: { services: Record<string, { kinds: Record<string, number> }> } }; events_late?: Record<string, { lines: number; file: string }> }[];
      }[]
    )
      .filter((scenario) => scenario.line === 17)
      .map((scenario) => scenario.steps[0]!);
    expect(receiptSteps).toHaveLength(2);
    for (const step of receiptSteps) {
      expect(step.observed.events.services.main!.kinds).not.toHaveProperty("flag");
      expect(step.events_late?.main!.file).toBe("events-late.main.jsonl");
    }

    // The summary gives each row one line: its counts, and the gates.
    const summary = readFileSync(path.join(latestRunDir(rootDir), "summary.md"), "utf8").split("\n");
    expect(summary.filter((line) => line.startsWith("- `quick_reorder`"))).toEqual([
      "- `quick_reorder` `off`, 5 criteria: 2 held, 1 failed, 2 only in controls; gates `boolean`",
      "- `quick_reorder` `on`, 5 criteria: 3 held, 1 proven, 1 failed; gates `boolean`, `actor`",
    ]);

    // `nuka report` reads the same document, flags included.
    expect("document" in parseRunDocument(latestRunJsonText(rootDir))).toBe(true);
  });

  describe("with the program's flags list", () => {
    const ONE_SIDE = [
      "Feature: One side of a flag",
      "",
      "  Scenario: a customer the switch was not turned on for opens an order",
      '    When customer "lee" opens order 7',
      "",
      "  Scenario: a page evaluates a flag no list declares",
      '    When the client gets "/greeting"',
      "",
    ].join("\n");
    const ONE_SIDE_FILE = "features/one-side.feature";

    beforeEach(async () => {
      await writeFile(path.join(rootDir, ONE_SIDE_FILE), ONE_SIDE);
    });

    const withLists = (env = "") =>
      PROGRAM.replace('JOBS_DIR: "{dir}/jobs",', `JOBS_DIR: "{dir}/jobs",${env}`).replace("  environments: {", '  lists: { flags: "node app/list.mjs flags {url}" },\n  environments: {');
    // The items of the summary's "Flags", up to the next heading.
    const flagLines = (): string[] => {
      const lines = readFileSync(path.join(latestRunDir(rootDir), "summary.md"), "utf8").split("\n");
      const start = lines.indexOf("## Flags");
      const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
      return lines.slice(start, end === -1 ? undefined : end).filter((line) => line.startsWith("- "));
    };

    it("gives each side the list declares a row, one no criterion evaluated included, and marks a flag's only side", async () => {
      writeProgram(rootDir, withLists());
      expect(await runCli(["run", "--env", "reorder-off", ONE_SIDE_FILE], { rootDir, stdout: createCaptureSink(), stderr: createCaptureSink() })).toBe(0);

      const declared = (name: string, side: string) => ({
        service: "main",
        name,
        side,
        criteria: [],
        counts: { held: 0, proven: 0, failed: 0, unproven: 0, moved: 0, controls: 0 },
        listed_in: ["reorder-off"],
      });
      const held = (line: number, name: string, gates: readonly (string | null)[]) => [
        { feature: ONE_SIDE_FILE, line, name, verdict: "held", cells: [{ environment: "reorder-off", role: "required", outcome: "pass", gates }] },
      ];
      const one = { held: 1, proven: 0, failed: 0, unproven: 0, moved: 0, controls: 0 };
      expect(latestRunJson(rootDir).flags).toEqual([
        // The lines named a flag the list does not declare.
        {
          service: "main",
          name: "greeting_style",
          side: "formal",
          criteria: held(6, "a page evaluates a flag no list declares", ["manual"]),
          counts: one,
          listed_in: [],
          only_side_evaluated: true,
        },
        {
          service: "main",
          name: "quick_reorder",
          side: "off",
          criteria: held(3, "a customer the switch was not turned on for opens an order", ["boolean"]),
          counts: one,
          listed_in: ["reorder-off"],
          only_side_evaluated: true,
        },
        declared("quick_reorder", "on"),
        // The lines named a flag the list does not declare.
        declared("slider_input", "off"),
        declared("slider_input", "on"),
      ]);
      expect(flagLines()).toEqual([
        "- `greeting_style` `formal`, 1 criterion: 1 held; gates `manual`; only this side was evaluated; no flags list that was read declares this side",
        "- `quick_reorder` `off`, 1 criterion: 1 held; gates `boolean`; only this side was evaluated",
        "- `quick_reorder` `on`, no criterion's steps evaluated it on this side",
        "- `slider_input` `off`, no criterion's steps evaluated it on this side",
        "- `slider_input` `on`, no criterion's steps evaluated it on this side",
      ]);
      expect("document" in parseRunDocument(latestRunJsonText(rootDir))).toBe(true);
    });

    it("leaves the rows as the lines named them when the list was not read, and names the system", async () => {
      writeProgram(rootDir, withLists(' LIST_MODE: "fail",'));
      expect(await runCli(["run", "--env", "reorder-off", ONE_SIDE_FILE], { rootDir, stdout: createCaptureSink(), stderr: createCaptureSink() })).toBe(0);

      const rows = latestRunJson(rootDir).flags as Record<string, unknown>[];
      expect(rows.map((row) => [row.name, row.side, "listed_in" in row, row.only_side_evaluated])).toEqual([
        ["greeting_style", "formal", false, true],
        ["quick_reorder", "off", false, true],
      ]);
      expect(flagLines()).toEqual([
        "- `greeting_style` `formal`, 1 criterion: 1 held; gates `manual`; only this side was evaluated",
        "- `quick_reorder` `off`, 1 criterion: 1 held; gates `boolean`; only this side was evaluated",
        "- World `reorder-off` read no flags list (`program-list-unread` under Findings), so a side of a flag its steps never evaluated may not stand here.",
      ]);
    });
  });

  it("reads the flag lines of every worker under --concurrency", async () => {
    await copyFile(path.join(rootDir, FILE), path.join(rootDir, "features", "events-again.feature"));
    const exitCode = await runCli(["run", "--concurrency", "2"], { rootDir, stdout: createCaptureSink(), stderr: createCaptureSink() });

    expect(exitCode).toBe(1);
    const rows = latestRunJson(rootDir).flags as { side: string; criteria: { feature: string }[]; counts: Record<string, number> }[];
    expect(rows.map((row) => [row.side, row.criteria.map((entry) => entry.feature)])).toEqual(
      ["off", "on"].map((side) => [side, [...Array(5).fill("features/events-again.feature"), ...Array(5).fill(FILE)]]),
    );
    expect(rows.map((row) => row.counts)).toEqual([
      { held: 4, proven: 0, failed: 2, unproven: 0, moved: 0, controls: 4 },
      { held: 6, proven: 2, failed: 2, unproven: 0, moved: 0, controls: 0 },
    ]);
  });
});
