import { describe, expect, it } from "vitest";
import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import type { RunDocument, RunScenario, RunService, RunStep, RunSystem } from "../src/record/run-result.js";
import type { UnmeasuredEntry } from "../src/record/types.js";
import { renderRunSummary } from "../src/run/run-summary.js";
import { buildTable, executionOutcome, type SelectedCriterion } from "../src/run/verdict-table.js";

// Responsibility: the exact Markdown of the run summary, rendered from
// literal run.json documents: a green run, a red run, a run over two
// environments under `--repeat`, and a run whose control proves a
// criterion. The properties are that every criterion of a run gets exactly
// one row of the verdict table, whatever its name, feature, or line, and
// that the title says the document's verdict and the rows' words, so a
// reader never reads a run with a criterion missing, counted twice, or with
// a verdict run.json does not hold.

const base: RunDocument = {
  schema_version: 4,
  nukadoko: "0.14.1",
  command: "run",
  verdict: "passed",
  findings: [],
  run_id: "run-20261015-120000-abcd",
  started_at: "2026-10-15T12:00:00.000Z",
  finished_at: "2026-10-15T12:01:05.000Z",
  commit: { sha: "0123456789abcdef0123456789abcdef01234567", dirty: false },
  environments: [{ name: "default", target_version: null }],
  selection: "full",
  counts: { scenarios: 0, passed: 0, failed: 0, not_run: 0, controls: 0, controls_not_run: 0 },
  scenarios: [],
  table: { base: null, mapping_changed: null, mapping_changes: null, systems: [{ system: "head", environment: "default" }], rows: [], left_out: 0, proof_runs: 2 },
};

// A document whose `table` reads its own scenarios, as `nuka run` builds
// it: a step that failed with `claim_broken` is a Then's claim breaking,
// and anything else that stopped a scenario broke it. `tags` gives a
// criterion's tags by `feature:line`.
function run(over: Partial<RunDocument>, tags: Readonly<Record<string, readonly string[]>> = {}): RunDocument {
  const document = { ...base, ...over };
  const criteria = new Map<string, SelectedCriterion>();
  for (const entry of document.scenarios) {
    const key = `${entry.feature}:${entry.line}`;
    if (!criteria.has(key)) criteria.set(key, { feature: entry.feature, line: entry.line, name: entry.scenario, tags: tags[key] ?? [] });
  }
  const table = buildTable({
    criteria: [...criteria.values()],
    environments: document.environments.map((environment) => ({ name: environment.name, conditions: environment.conditions })),
    outcomes: (feature, line, environment) =>
      document.scenarios
        .filter((entry) => entry.feature === feature && entry.line === line && entry.environment === environment)
        .map((entry) => executionOutcome(entry, () => true)),
    notRunReason: () => undefined,
    proofRuns: 2,
    leftOut: 0,
  });
  return { ...document, table };
}

function scenario(
  feature: string,
  line: number,
  name: string,
  status: RunScenario["status"],
  durationMs: number,
  extra: Partial<RunScenario> = {},
): RunScenario {
  const started = Date.parse("2026-10-15T12:00:10.000Z");
  return {
    scenario_record_id: `scn-${line}`,
    feature,
    line,
    scenario: name,
    environment: "default",
    status,
    started_at: new Date(started).toISOString(),
    finished_at: new Date(started + durationMs).toISOString(),
    steps: [],
    hooks: [],
    ...extra,
  };
}

// The list under the summary's "What this run does not show", without
// its heading and its one sentence, up to the blank line after it.
function limitsSection(markdown: string): string[] {
  const lines = markdown.split("\n");
  const start = lines.indexOf("## What this run does not show");
  if (start === -1) return [];
  expect(lines.slice(start + 1, start + 4)).toEqual(["", "Each item below is something the verdicts above do not cover, listed under its kind in run.json's `limits`.", ""]);
  return lines.slice(start + 4, lines.indexOf("", start + 4));
}

function step(text: string, extra: Partial<RunStep> = {}): RunStep {
  return { line: 4, text, step: "a-step", status: "passed", step_record_id: null, record: null, ...extra };
}

describe("renderRunSummary", () => {
  it("names each step with unmeasured actions or actions started after it ended on one line, and adds nothing for the others", () => {
    const quiet = { processes: null, http: 2, files: null, unmeasured: [] };
    const gap = (unmeasured: UnmeasuredEntry[]) => ({
      processes: null,
      http: null,
      files: null,
      unmeasured,
    });
    const markdown = renderRunSummary(run({
      scenarios: [
        scenario("features/sync.feature", 3, "the mirror syncs", "passed", 100, {
          steps: [
            step("the mirror is fetched", {
              line: 4,
              record: "steps/stp-1",
              observed: gap([
                { kind: "child_process", detail: "exec git with 2 arguments" },
                { kind: "socket", detail: "connect db.internal:5432" },
              ]),
            }),
            step("the count is shown", { line: 5, record: "steps/stp-2", observed: quiet }),
            step("the mirror is pinged", { line: 6, record: "steps/stp-4", observed: quiet, after_step_end: { requests: 2, processes: 1, http: "http.jsonl" } }),
            step("the mirror is closed", {
              line: 7,
              record: "steps/stp-5",
              observed: gap([{ kind: "socket", detail: "write to db.internal:5432, a connection opened before the step" }]),
              after_step_end: { requests: 0, processes: 1 },
            }),
          ],
        }),
        scenario("features/sync.feature", 9, "the report renders", "passed", 100, {
          steps: [
            step("the report is built", {
              line: 10,
              record: "steps/stp-3",
              observed: gap([
                { kind: "worker_thread", detail: "new Worker ./render.js" },
                { kind: "child_process", detail: "spawn convert with 2 arguments" },
                { kind: "child_process", detail: "spawn optipng with 1 argument" },
                { kind: "socket", detail: "connect /tmp/render.sock" },
              ]),
            }),
          ],
        }),
      ],
    }));
    expect(limitsSection(markdown)).toEqual([
      "- **Unmeasured actions** (`unmeasured`, 3): each step below did something nukadoko records but cannot measure, so its record has no evidence of what that action did",
      "  - `features/sync.feature:4` the mirror is fetched: child process `exec git with 2 arguments`, socket `connect db.internal:5432`; record `steps/stp-1`; fix: start a process with `runCommand` to record it",
      "  - `features/sync.feature:7` the mirror is closed: socket `write to db.internal:5432, a connection opened before the step`; record `steps/stp-5`",
      "  - `features/sync.feature:10` the report is built: worker thread `new Worker ./render.js`, child process `spawn convert with 2 arguments`, child process `spawn optipng with 1 argument`, and 1 more; record `steps/stp-3`; fix: start a process with `runCommand` to record it",
      "- **After a step's record was written** (`after-record`, 2): each step below started an action, or has lines of the program's log or events, after its record was written: they are in that step's own files, and not in its record",
      "  - `features/sync.feature:6` the mirror is pinged: started after the step ended: 2 requests in `http.jsonl`, 1 process; record `steps/stp-4`",
      "  - `features/sync.feature:7` the mirror is closed: started after the step ended: 1 process; record `steps/stp-5`",
    ]);
    expect(renderRunSummary(run({
      scenarios: [scenario("features/sync.feature", 3, "the mirror syncs", "passed", 100, { steps: [step("the count is shown", { observed: quiet })] })],
    }))).not.toContain("What this run does not show");
  });

  it("renders a green run", () => {
    const markdown = renderRunSummary(run({
      scenarios: [
        scenario("features/login.feature", 9, "a wrong password is refused", "passed", 800, {
          browser: { type: "chromium", version: "141.0.7390.37" },
        }),
        scenario("features/cart.feature", 3, "an item is added", "passed", 1250),
        scenario("features/login.feature", 3, "a member signs in", "passed", 2049, {
          browser: { type: "chromium", version: "141.0.7390.37" },
        }),
      ],
    }));
    expect(markdown).toBe(
      [
        "<!-- nukadoko:run -->",
        "# nukadoko run passed: 3 criteria, 3 held",
        "",
        "| verdict | criterion | head default |",
        "| --- | --- | --- |",
        "| held | `features/cart.feature:3` an item is added | pass |",
        "| held | `features/login.feature:3` a member signs in | pass |",
        "| held | `features/login.feature:9` a wrong password is refused | pass |",
        "",
        "- commit: `0123456`",
        "- environment: default",
        "- browser: chromium 141.0.7390.37",
        "- selection: full",
        "- nukadoko: 0.14.1",
        "- run: run-20261015-120000-abcd",
        "- started 2026-10-15T12:00:00.000Z, finished 2026-10-15T12:01:05.000Z (1m 5s)",
        "",
      ].join("\n"),
    );
  });

  it("renders a red run with the failing step, its error, what it ran, and how to rerun it", () => {
    const markdown = renderRunSummary(run({
      verdict: "failed",
      environments: [{ name: "staging", target_version: "2.4.0", base_url: "https://staging.example.test" }],
      commit: { sha: "fedcba9876543210fedcba9876543210fedcba98", dirty: true },
      selection: "partial",
      scenarios: [
        scenario("features/login.feature", 3, "a member signs in", "passed", 1000, { environment: "staging" }),
        scenario("features/login.feature", 9, "a wrong password | is refused", "failed", 400, {
          environment: "staging",
          steps: [
            step("the seed ran", {
              record: "steps/stp-0",
              mutates: true,
              observed: { processes: null, http: null, files: null, unmeasured: [] },
            }),
            step("the error <b>Locked</b> is shown", {
              status: "failed",
              record: "steps/stp-1",
              mutates: false,
              observed: {
                processes: [
                  { command: ["npm", "run", "migrate"], cwd: "/tmp/x", exit_code: 0, duration_ms: 5 },
                  { command: ["npm", "run", "seed"], cwd: "/tmp/x", exit_code: 1, duration_ms: 5 },
                ],
                http: null,
                files: null,
                unmeasured: [],
              },
              error: { kind: "step_error", message: "expected `Locked` | got `Open`\nmore detail" },
              used: [
                { step: "the-seed-ran", record: "steps/stp-0", result: { exitCode: 2, stdout: "", stderr: "\nseed: no database\n" } },
              ],
            }),
            step("the page is shown", { status: "skipped" }),
          ],
          do: "nuka run features/login.feature:9 --env staging",
        }),
        scenario("features/login.feature", 15, "a session expires", "failed", 0, {
          environment: "staging",
          hooks: [{ type: "before", status: "failed", error: { kind: "step_error", message: "" } }],
          evidence: { dir: "scenarios/scn-2", screenshots: [] },
          do: "nuka run features/login.feature:15 --env staging",
        }),
      ],
    }));
    expect(markdown).toBe(
      [
        "<!-- nukadoko:run -->",
        "# nukadoko run failed: 3 criteria, 1 held, 2 failed",
        "",
        "| verdict | criterion | head staging |",
        "| --- | --- | --- |",
        "| held | `features/login.feature:3` a member signs in | pass |",
        "| failed | `features/login.feature:9` a wrong password \\| is refused | broke@4 |",
        "| failed | `features/login.feature:15` a session expires | broke@15 |",
        "",
        "- `features/login.feature:9` a wrong password \\| is refused: stopped at line 4 in staging before a claim there was judged",
        '  - step "the error &lt;b>Locked&lt;/b> is shown": `` expected `Locked` | got `Open` ``; used the-seed-ran exit 2: `seed: no database`; ran `npm run seed`; record `steps/stp-1`',
        "- `features/login.feature:15` a session expires: in staging, a Before hook failed before its steps ran",
        "  - Before hook: `(no message)`; record `scenarios/scn-2`",
        "",
        "- commit: `fedcba9` with uncommitted changes",
        "- environment: staging at https://staging.example.test (target version 2.4.0)",
        "- browser: none launched",
        "- selection: partial (a line target left out other scenarios of its file)",
        "- nukadoko: 0.14.1",
        "- run: run-20261015-120000-abcd",
        "- started 2026-10-15T12:00:00.000Z, finished 2026-10-15T12:01:05.000Z (1m 5s)",
        "",
        "## Rerun a failed scenario",
        "",
        "```sh",
        "nuka run features/login.feature:9 --env staging",
        "nuka run features/login.feature:15 --env staging",
        "```",
        "",
      ].join("\n"),
    );
  });

  it("says a walk paused for answers, names a stopped walk as stopped, and offers to rerun it without calling it failed", () => {
    const pause = (n: number, record: string, pausedAt: string, answeredAt: string, answer: "next" | "stop") => ({
      pause: n,
      line: 3 + n,
      step_record_id: record,
      paused_at: pausedAt,
      answered_at: answeredAt,
      answer,
      views: [],
    });
    const markdown = renderRunSummary(run({
      verdict: "failed",
      counts: { scenarios: 1, passed: 0, failed: 0, stopped: 1, not_run: 0, controls: 0, controls_not_run: 0 },
      scenarios: [
        scenario("features/walk.feature", 3, "an order is placed", "stopped", 1000, {
          steps: [
            step("a cart with one item", { line: 4, record: "steps/stp-0" }),
            step("the order is placed", { line: 5, record: "steps/stp-1" }),
            step("the order is confirmed", { line: 6, status: "skipped" }),
          ],
          stopped: { after_step: 2, line: 5 },
          do: "nuka run features/walk.feature:3",
        }),
      ],
      walk: {
        pauses: [
          pause(1, "stp-0", "2026-10-15T12:00:10.000Z", "2026-10-15T12:00:40.000Z", "next"),
          pause(2, "stp-1", "2026-10-15T12:00:41.000Z", "2026-10-15T12:12:41.000Z", "stop"),
        ],
      },
    }));
    expect(markdown.split("\n").slice(0, 11)).toEqual([
      "<!-- nukadoko:run -->",
      "# nukadoko run failed: 1 criterion, 0 held, 1 failed",
      "",
      "Walked one step at a time (`nuka run --step`): 2 pauses, the longest 12m 0s. Between steps the system and the browser were open to anything, so this run is not the run a reviewer approves.",
      "",
      "| verdict | criterion | head default |",
      "| --- | --- | --- |",
      "| failed | `features/walk.feature:3` an order is placed | stopped@5 |",
      "",
      "- `features/walk.feature:3` an order is placed: the walk was stopped with nuka step stop after line 5 in default, so the steps after it did not run and nothing shows it holds",
      '  - step "the order is placed": `the walk was stopped after this step with nuka step stop`; record `steps/stp-1`',
    ]);
    expect(markdown.split("\n").slice(-7)).toEqual(["", "## Rerun a stopped scenario", "", "```sh", "nuka run features/walk.feature:3", "```", ""]);
  });

  it("draws one column per system and environment, and folds a cell's runs under --repeat", () => {
    const at = (environment: string, status: "passed" | "failed", extra: Partial<RunScenario> = {}) =>
      scenario("features/flag.feature", 4, "the banner is shown", status, 500, { environment, ...extra });
    const markdown = renderRunSummary(run({
      verdict: "failed",
      environments: [
        { name: "flag-on", target_version: null },
        { name: "flag-off", target_version: "1.2.0" },
      ],
      scenarios: [
        at("flag-on", "passed"),
        at("flag-on", "passed"),
        at("flag-off", "failed", {
          steps: [step("the banner is shown", { status: "failed", record: "steps/stp-9", error: { kind: "step_error", message: "no banner" } })],
          do: "nuka run features/flag.feature:4 --env flag-off",
        }),
        at("flag-off", "passed"),
        scenario("features/flag.feature", 9, "the page loads", "passed", 250, { environment: "flag-on" }),
        scenario("features/flag.feature", 9, "the page loads", "passed", 250, { environment: "flag-on" }),
        scenario("features/flag.feature", 9, "the page loads", "passed", 250, { environment: "flag-off" }),
        scenario("features/flag.feature", 9, "the page loads", "passed", 250, { environment: "flag-off" }),
      ],
    }));
    expect(markdown).toBe(
      [
        "<!-- nukadoko:run -->",
        "# nukadoko run failed: 2 criteria in 2 environments, 1 held, 1 failed",
        "",
        "| verdict | criterion | head flag-on | head flag-off |",
        "| --- | --- | --- | --- |",
        "| failed | `features/flag.feature:4` the banner is shown | pass (2 runs) | flaky@4 (2 runs) |",
        "| held | `features/flag.feature:9` the page loads | pass (2 runs) | pass (2 runs) |",
        "",
        "- `features/flag.feature:4` the banner is shown: its 2 runs in flag-off disagree, the first that did not pass at line 4, and passes in flag-on, where it is required too",
        '  - step "the banner is shown": `no banner`; record `steps/stp-9`',
        "",
        "- commit: `0123456`",
        "- environment: flag-on",
        "- environment: flag-off (target version 1.2.0)",
        "- browser: none launched",
        "- selection: full",
        "- nukadoko: 0.14.1",
        "- run: run-20261015-120000-abcd",
        "- started 2026-10-15T12:00:00.000Z, finished 2026-10-15T12:01:05.000Z (1m 5s)",
        "",
        "## Rerun a failed scenario",
        "",
        "```sh",
        "nuka run features/flag.feature:4 --env flag-off",
        "```",
        "",
      ].join("\n"),
    );
  });

  it("marks a control cell and its runs, and calls the row it proves proven", () => {
    const off = (status: "passed" | "failed") =>
      scenario("features/banner.feature", 4, "the banner is shown", status, 100, {
        environment: "flag-off",
        steps:
          status === "passed"
            ? []
            : [
                step("the banner reads Sale", {
                  line: 6,
                  status: "failed",
                  record: "steps/stp-6",
                  error: { kind: "claim_broken", message: "banner" },
                  claims: [
                    { actual: "", actual_from: "observe:banner", compare: "equal", expected: "Sale", expected_from: "sentence:text", expected_text: "Sale", outcome: "broken", measured: null },
                  ],
                }),
              ],
      });
    const markdown = renderRunSummary(
      run(
        {
          environments: [
            { name: "flag-off", target_version: null, conditions: { banner: false } },
            { name: "flag-on", target_version: null, conditions: { banner: true } },
          ],
          scenarios: [
            off("failed"),
            off("failed"),
            scenario("features/banner.feature", 4, "the banner is shown", "passed", 100, { environment: "flag-on" }),
            scenario("features/banner.feature", 9, "the page loads", "passed", 100, { environment: "flag-off" }),
            scenario("features/banner.feature", 9, "the page loads", "passed", 100, { environment: "flag-on" }),
          ],
        },
        { "features/banner.feature:4": ["@with:banner"] },
      ),
    );
    expect(markdown.split("\n").slice(0, 12)).toEqual([
      "<!-- nukadoko:run -->",
      "# nukadoko run passed: 2 criteria in 2 environments, 1 held, 1 proven",
      "",
      "| verdict | criterion | head flag-off (banner: false) | head flag-on (banner: true) |",
      "| --- | --- | --- | --- |",
      "| proven | `features/banner.feature:4` the banner is shown `@with:banner` | fail@6 (control, 2 runs) | pass |",
      "| held | `features/banner.feature:9` the page loads | pass | pass |",
      "",
      "- commit: `0123456`",
      "- environment: flag-off (conditions banner: false)",
      "- environment: flag-on (conditions banner: true)",
      "- browser: none launched",
    ]);
  });

  it("quotes a string condition, so it reads apart from the boolean it spells", () => {
    const markdown = renderRunSummary(
      run({
        environments: [{ name: "ja", target_version: null, conditions: { locale: "ja", banner: true } }],
        scenarios: [scenario("features/a.feature", 2, "s", "passed", 10, { environment: "ja" })],
      }),
    );
    expect(markdown).toContain('- environment: ja (conditions locale: "ja", banner: true)\n');
  });

  it("names a system whose program did not start, with its log, and a hook failure beside it", () => {
    const error = "serve command node app/server.mjs exited with code 4";
    const unstarted = { ...system("default", "http://localhost:41563", { log: "systems/default/main/program.log", error }), error };
    const failedStart = { severity: "failed" as const, code: "program-start-failed", message: "the program did not start for system default" };
    const headline = (findings: RunDocument["findings"]): string =>
      renderRunSummary(run({ verdict: "failed", run_dir: ".nukadoko/runs/run-1", systems: [unstarted], findings, scenarios: [] })).split("\n")[3]!;

    expect(headline([failedStart])).toBe(
      "No scenario that ran failed, but the run did. The program did not start for system default (`program-start-failed`), so no scenario ran there; " +
        "its log is `.nukadoko/runs/run-1/systems/default/main/program.log`. The findings below say why.",
    );
    expect(headline([failedStart, { severity: "failed", code: "hook-failed", message: "AfterAll: x" }])).toContain(
      "A BeforeAll or AfterAll hook, or a worker that wrote no scenario, also failed outside every scenario. The findings below say why.",
    );
  });

  it("says when the run failed outside every scenario, and lists the findings that say why", () => {
    const markdown = renderRunSummary(run({
      verdict: "failed",
      commit: null,
      findings: [
        { severity: "failed", code: "hook-failed", message: "AfterAll: the <db> did not stop" },
        { severity: "warning", code: "summary-not-written", message: "the run summary was not written to out.md: EACCES" },
      ],
      scenarios: [scenario("features/a.feature", 2, "s", "passed", 10)],
    }));
    expect(markdown.split("\n").slice(0, 10)).toEqual([
      "<!-- nukadoko:run -->",
      "# nukadoko run failed: 1 criterion, 1 held",
      "",
      "No scenario that ran failed, but the run did: a BeforeAll or AfterAll hook, or a worker that wrote no scenario, failed outside every scenario. The findings below name it.",
      "",
      "| verdict | criterion | head default |",
      "| --- | --- | --- |",
      "| held | `features/a.feature:2` s | pass |",
      "",
      "- commit: unknown (no git state was readable when the run started)",
    ]);
    expect(markdown.slice(markdown.indexOf("## Findings"))).toBe(
      [
        "## Findings",
        "",
        "- failed `hook-failed` -: AfterAll: the &lt;db> did not stop",
        "- warning `summary-not-written` -: the run summary was not written to out.md: EACCES",
        "",
      ].join("\n"),
    );
  });

  it("draws a criterion its BeforeAll kept from running as failed, with a · cell and why", () => {
    const markdown = renderRunSummary({
      ...base,
      verdict: "failed",
      commit: null,
      findings: [{ severity: "failed", code: "hook-failed", message: 'BeforeAll failed in environment "default": boom', do: "nuka run" }],
      counts: { scenarios: 0, passed: 0, failed: 0, not_run: 1, controls: 0, controls_not_run: 0 },
      table: buildTable({
        criteria: [{ feature: "features/a.feature", line: 2, name: "s", tags: [] }],
        environments: [{ name: "default", conditions: undefined }],
        outcomes: () => [],
        notRunReason: () => "a BeforeAll hook failed",
        proofRuns: 2,
        leftOut: 0,
      }),
    });
    expect(markdown.split("\n").slice(1, 11)).toEqual([
      "# nukadoko run failed: 1 criterion, 0 held, 1 failed",
      "",
      "No scenario that ran failed, but the run did: a BeforeAll or AfterAll hook, or a worker that wrote no scenario, failed outside every scenario. The findings below name it.",
      "",
      "| verdict | criterion | head default |",
      "| --- | --- | --- |",
      "| failed | `features/a.feature:2` s | · |",
      "",
      "- `features/a.feature:2` s: did not run in default: a BeforeAll hook failed",
      "",
    ]);
  });

  const scenariosGen = gs.arrays(
    gs.composite((inner) =>
      scenario(
        `features/${inner.draw(gs.sampledFrom(["a", "b", "c d", "e|f"]))}.feature`,
        inner.draw(gs.integers({ minValue: 1, maxValue: 400 })),
        inner.draw(gs.text({ maxSize: 20, alphabet: "abc |<>`*_" })),
        inner.draw(gs.sampledFrom(["passed", "failed"] as const)),
        0,
        {
          steps: [
            step(inner.draw(gs.text({ maxSize: 10, alphabet: "ab|`<" })), {
              status: inner.draw(gs.sampledFrom(["passed", "failed", "undefined"] as const)),
              error: { kind: null, message: inner.draw(gs.text({ maxSize: 20, alphabet: "ab|`<\n" })) },
            }),
          ],
        },
      ),
    ),
    { maxSize: 12 },
  );

  // One execution per scenario: the generated lines are made distinct, so
  // a row and an execution are the same thing here.
  const distinct = (entries: readonly RunScenario[]): RunScenario[] =>
    entries.map((entry, index) => ({ ...entry, line: index + 1 }));

  it("gives every criterion of the run exactly one row", () =>
    hegel.test((tc) => {
      // Each criterion has a line of its own, so a row can be traced back
      // to the one criterion it came from by the line in its code span.
      const scenarios = distinct(tc.draw(scenariosGen));
      const markdown = renderRunSummary(run({ scenarios }));
      const rows = markdown.split("\n").filter((line) => /^\| (held|proven|failed) \| /.test(line));
      expect(rows).toHaveLength(scenarios.length);
      for (const entry of scenarios) {
        expect(rows.filter((row) => row.includes(`:${entry.line}\``))).toHaveLength(1);
      }
    }));

  // cmark-gfm splits a row only on a `|` whose preceding character is not `\`,
  // and it removes that one backslash. A plain cell is then parsed as inline,
  // so `\` before ASCII punctuation disappears there too. A code span keeps
  // every other backslash. `<` in a plain cell is `&lt;` and reads back as `<`.
  const INLINE_PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";

  function splitTableRow(row: string): string[] {
    const cells: string[] = [];
    let current = "";
    for (let index = 0; index < row.length; index += 1) {
      const character = row[index]!;
      if (character === "\\" && row[index + 1] === "|") {
        current += "|";
        index += 1;
        continue;
      }
      if (character === "|") {
        cells.push(current.trim());
        current = "";
      } else current += character;
    }
    return cells;
  }

  function plainCell(cell: string): string {
    let text = "";
    for (let index = 0; index < cell.length; index += 1) {
      const character = cell[index]!;
      const next = cell[index + 1];
      if (character === "\\" && next !== undefined && INLINE_PUNCTUATION.includes(next)) {
        text += next;
        index += 1;
      } else text += character;
    }
    return text.replaceAll("&lt;", "<");
  }

  it("shows a backslash in a scenario name as that backslash", () =>
    hegel.test((tc) => {
      const name = tc.draw(gs.text({ minSize: 1, maxSize: 12, alphabet: "ab\\|<" }));
      const markdown = renderRunSummary(
        run({
          scenarios: [
            scenario("features/login.feature", 3, name, "failed", 100, {
              steps: [step("the step", { status: "failed", error: { kind: null, message: name } })],
            }),
          ],
        }),
      );
      const row = markdown.split("\n").find((line) => line.startsWith("| ") && !line.startsWith("| verdict") && !line.startsWith("| ---"));
      const cells = splitTableRow(row ?? "");
      expect(cells).toHaveLength(4);
      expect(plainCell(cells[2] ?? "")).toBe(`\`features/login.feature:3\` ${name}`);
      // The error is in the list item under the row's reason, outside the
      // table, where a code span needs no backslash before `|`.
      const failure = markdown.split("\n").find((line) => line.startsWith('  - step "the step": '));
      expect(failure?.match(/`([^`]*)`/)?.[1]).toBe(name);
    }));

  it("titles the summary with the document's verdict", () =>
    hegel.test((tc) => {
      const verdict = tc.draw(gs.sampledFrom(["passed", "failed"] as const));
      const scenarios = distinct(tc.draw(scenariosGen));
      const title = renderRunSummary(run({ verdict, scenarios })).split("\n")[1]!;
      const failed = scenarios.filter((entry) => entry.status === "failed").length;
      const counts = [`${scenarios.length} ${scenarios.length === 1 ? "criterion" : "criteria"}`, `${scenarios.length - failed} held`];
      if (failed > 0) counts.push(`${failed} failed`);
      expect(title).toBe(`# nukadoko run ${verdict}: ${counts.join(", ")}`);
    }));

  it("names each request in flight on the judged reading of a Then, with its page and the boundary it was sent in, and nothing for a page with none", () => {
    const request = (url: string, during: "this-step" | "earlier-step" | "hook" | "pause", line?: number | null) => ({
      method: "GET",
      url,
      sent_at: "2026-10-15T12:00:10.000Z",
      finished_at: null,
      sent_during: during,
      ...(line === undefined ? {} : { step: { step_record_id: "stp-4", step: "a-step", line } }),
    });
    const claim = { actual: "3", actual_from: "observe:score", compare: "equal" as const, expected: "3", expected_from: "sentence:score", expected_text: "3", outcome: "held" as const, measured: null };
    const markdown = renderRunSummary(
      run({
        scenarios: [
          scenario("features/room.feature", 3, "everyone sees the score", "passed", 100, {
            steps: [
              step("everyone sees 3", {
                line: 6,
                record: "steps/stp-6",
                claims: [claim],
                pages: [
                  { as: null, page: 1, url: "http://aki.localhost:4100/r/AB", last_response: 0, in_flight: [1, 2] },
                  { as: "ben", page: 2, url: "http://localhost:4100/r/AB", last_response: null, in_flight: [3, 4] },
                  { as: null, page: 2, url: "http://chi.localhost:4100/r/AB", last_response: 0, in_flight: [] },
                ],
                page_requests: [
                  { ...request("http://aki.localhost:4100/r/AB", "earlier-step", 5), finished_at: "2026-10-15T12:00:10.100Z" },
                  request("http://aki.localhost:4100/r/AB", "this-step"),
                  request("http://aki.localhost:4100/r/AB?v=2", "earlier-step", null),
                  request("http://localhost:4100/r/AB", "hook"),
                  request("http://localhost:4100/r/AB?v=3", "pause"),
                ],
              }),
              step("the room shows the score", { line: 7, record: "steps/stp-7", claims: [claim], pages: [{ as: null, page: 1, url: "http://aki.localhost:4100/r/AB", last_response: 0, in_flight: [] }], page_requests: [request("http://aki.localhost:4100/r/AB", "earlier-step", 5)] }),
            ],
          }),
        ],
      }),
    );
    expect(markdown).toContain(
      "- `features/room.feature:6` everyone sees 3, read with 4 requests in flight (GET http://aki.localhost:4100/r/AB on page 1, sent during this step; GET http://aki.localhost:4100/r/AB?v=2 on page 1, sent during an earlier step; GET http://localhost:4100/r/AB on page 2 of ben, sent during a hook; GET http://localhost:4100/r/AB?v=3 on page 2 of ben, sent during a pause)\n",
    );
    expect(markdown).toContain("- `features/room.feature:7` the room shows the score\n");
    expect(markdown).toContain("An entry read with a request in flight names each request");
  });

  it("links each Then to what it can be seen in: a seen column in the table, the end of its Claims entry, and a red row's failure line", () => {
    const view = (record: string, screenshotMs: number) => ({
      pages: [
        {
          as: null,
          page: 1,
          url: "http://localhost:4100/cart",
          title: "Cart",
          screenshot: { file: `${record}/judged/page.png`, after_reading_ms: screenshotMs },
          aria: { file: `${record}/judged/page.aria.yml`, after_reading_ms: screenshotMs + 5 },
        },
      ],
    });
    const held = { actual: "Saving...", actual_from: "observe:badge", compare: "equal" as const, expected: "Saving...", expected_from: "sentence:text", expected_text: "Saving...", outcome: "held" as const, measured: null };
    const counted = { ...held, actual: 2, actual_from: "observe:reported", expected: 2, expected_from: "sentence:count", expected_text: "2" };
    const broken = { ...held, actual: 3, actual_from: "observe:shown", expected: 2, expected_from: "sentence:count", expected_text: "2", outcome: "broken" as const };
    const markdown = renderRunSummary(
      run({
        verdict: "failed",
        scenarios: [
          scenario("features/cart.feature", 3, "Adding an item shows it", "passed", 100, {
            steps: [
              step("the shopper adds an item", { line: 5, record: "steps/stp-5" }),
              step('the badge reads "Saving..."', { line: 6, record: "steps/stp-6", claims: [held], judged_view: view("steps/stp-6", 121) }),
            ],
          }),
          scenario("features/cart.feature", 9, "The API counts the items", "passed", 100, {
            steps: [step("the cart API reports 2 items", { line: 10, record: "steps/stp-10", claims: [counted], observed: { processes: null, http: 1, files: null, unmeasured: [] } })],
          }),
          scenario("features/cart.feature", 13, "Adding twice shows two items", "failed", 100, {
            steps: [
              step("the cart shows 2 items", {
                line: 14,
                status: "failed",
                record: "steps/stp-14",
                error: { kind: "claim_broken", message: "claim broken: 3 (observe:shown) equal 2 (sentence:count)" },
                claims: [broken],
                judged_view: view("steps/stp-14", 41),
              }),
            ],
          }),
        ],
      }),
    );
    expect(markdown).toContain(
      [
        "| verdict | criterion | head default | seen |",
        "| --- | --- | --- | --- |",
        "| held | `features/cart.feature:3` Adding an item shows it | pass | [6](<steps/stp-6/judged/page.png>) |",
        "| held | `features/cart.feature:9` The API counts the items | pass | [10](<steps/stp-10/http.jsonl>) |",
        "| failed | `features/cart.feature:13` Adding twice shows two items | fail@14 | [14](<steps/stp-14/judged/page.png>) |",
      ].join("\n"),
    );
    expect(markdown).toContain(
      '  - step "the cart shows 2 items": `claim broken: 3 (observe:shown) equal 2 (sentence:count)`; record `steps/stp-14`; seen [page](<steps/stp-14/judged/page.png>), [page ARIA](<steps/stp-14/judged/page.aria.yml>)\n',
    );
    expect(markdown).toContain(
      [
        '- `features/cart.feature:6` the badge reads "Saving..."; seen: [page](<steps/stp-6/judged/page.png>) (taken 121 ms after the reading), [page ARIA](<steps/stp-6/judged/page.aria.yml>) (taken 126 ms after the reading)',
        '  - "Saving..." (observe:badge) equal "Saving..." (sentence:text) held; measured: none',
        "- `features/cart.feature:10` the cart API reports 2 items; seen: [responses](<steps/stp-10/http.jsonl>)",
        "  - 2 (observe:reported) equal 2 (sentence:count) held; measured: none",
        "- `features/cart.feature:14` the cart shows 2 items; seen: [page](<steps/stp-14/judged/page.png>), [page ARIA](<steps/stp-14/judged/page.aria.yml>)",
        "  - 3 (observe:shown) equal 2 (sentence:count) broken; measured: none",
      ].join("\n"),
    );
    expect(markdown).toContain("`seen` links what the Then's pages showed right after the reading its claims were judged on");
  });

  it("adds no seen column, link, or sentence to a run whose Thens have nothing to be seen in", () => {
    const held = { actual: "1", actual_from: "observe:n", compare: "equal" as const, expected: "1", expected_from: "sentence:n", expected_text: "1", outcome: "held" as const, measured: null };
    const markdown = renderRunSummary(
      run({ scenarios: [scenario("features/a.feature", 3, "one", "passed", 100, { steps: [step("it is 1", { line: 4, record: "steps/stp-4", claims: [held] })] })] }),
    );
    expect(markdown).toContain("| verdict | criterion | head default |\n");
    expect(markdown).not.toContain("seen");
  });

});

// A system record of one service as `nuka run` writes it, `own` the
// service's own fields.
function system(name: string, url: string | null, own: Partial<RunService> = {}): RunSystem {
  return { name, tree: "head", primary: "main", url, error: null, timings: {}, services: [{ name: "main", code: "tree", root: ".", url, commands: [], timings: {}, log: null, error: null, ...own }] };
}

describe("the checkout lines of the summary", () => {
  const checkout = (name: string, root: string, commit: string | null, dirty: boolean | null): RunService => ({
    name,
    code: "checkout",
    root,
    commit,
    dirty,
    url: "http://localhost:41874",
    commands: [],
    timings: {},
    log: null,
    error: null,
  });
  const twoServices = (tree: "head" | "base" | "old", ...services: RunService[]): RunSystem => ({
    ...system("default", "http://localhost:41873"),
    tree,
    services: [{ name: "main", code: "tree", root: ".", url: "http://localhost:41873", commands: [], timings: {}, log: null, error: null }, ...services],
  });
  const conditionLines = (markdown: string): string[] => markdown.split("\n").filter((line) => line.startsWith("- service "));

  it("names each checkout once with the commit it had, and says when head's systems and the base's ran the same one", () => {
    const sha = "9f2c1e0a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e";
    const markdown = renderRunSummary(
      run({
        systems: [
          twoServices("head", checkout("shop", "../shop", sha, false), checkout("crm", "../crm", sha, true), checkout("seed", "/opt/seed", null, null)),
          twoServices("base", checkout("shop", "../shop", sha, false)),
        ],
      }),
    );
    expect(conditionLines(markdown)).toEqual([
      "- service shop: checkout `../shop` at `9f2c1e0`, the same for head and base",
      "- service crm: checkout `../crm` at `9f2c1e0` with uncommitted changes",
      "- service seed: checkout `/opt/seed`, commit unknown (no git state was readable)",
    ]);
    // A service of the tree is the run's own commit, which its line names.
    expect(markdown).not.toContain("- service main");
  });
});

const NO_TRACE_IDS = "carries no trace ids";
const CAME_LATE = "arrived after that step ended";
const BUFFERED = "buffers its output on a pipe";

describe("the program log lines of the summary", () => {
  it("says once per system that a log was not read, carries no trace ids, or has late lines, and nothing for the others", () => {
    const markdown = renderRunSummary(
      run({
        environments: [
          { name: "default", target_version: null, base_url: "http://localhost:41873" },
          { name: "untagged", target_version: null, base_url: "http://localhost:41874" },
          { name: "buffered", target_version: null, base_url: "http://localhost:41876" },
          { name: "staging", target_version: null, base_url: "https://staging.example.test" },
          { name: "quiet", target_version: null, base_url: "http://localhost:41875" },
        ],
        systems: [
          system("default", "http://localhost:41873", { program_log: { stamped: 4, lines: 7, late: 2, tagged: 9 } }),
          system("untagged", "http://localhost:41874", { program_log: { stamped: 4, lines: 0, late: 0, tagged: 0 } }),
          system("buffered", "http://localhost:41876", { program_log: { stamped: 4, lines: 0, late: 8, tagged: 8 } }),
          system("staging", "https://staging.example.test", { program_log: null }),
          system("quiet", "http://localhost:41875", { program_log: { stamped: 0, lines: 0, late: 0, tagged: 0 } }),
        ],
      }),
    );
    // The condition lines name the systems and no longer say what of the
    // log no record holds: that is a limit, said once.
    expect(markdown).not.toContain("program log of system");
    expect(limitsSection(markdown)).toEqual([
      "- **The program's log** (`unrecorded-log`, 3): what of it no step's record holds",
      "  - system untagged: carries no trace ids, so each step's slice of it is empty",
      "  - system buffered: 8 lines carrying a step's trace id arrived after that step ended (`program-log-late.main.txt`), and none in time, " +
        "which is what a program that buffers its output on a pipe looks like; " +
        "fix: if that is the cause, set `STDOUT.sync = true` in Ruby, or `PYTHONUNBUFFERED=1` for Python",
      "  - system staging: not read, since the program runs at https://staging.example.test, which nukadoko did not start",
    ]);
  });

  it("says a log carries no trace ids only when no line of it carries one, counts its late lines, and offers buffering only when no line came in time", () =>
    hegel.test((tc) => {
      const lines = tc.draw(gs.integers({ minValue: 0, maxValue: 4 }));
      const late = tc.draw(gs.integers({ minValue: 0, maxValue: 4 }));
      // Hooks' lines carry the system's trace ids too.
      const tagged = lines + late + tc.draw(gs.integers({ minValue: 0, maxValue: 2 }));
      const stamped = tc.draw(gs.integers({ minValue: 0, maxValue: 4 }));
      const markdown = renderRunSummary(run({ systems: [system("default", "http://localhost:1", { program_log: { stamped, lines, late, tagged } })] }));
      expect(markdown.includes(NO_TRACE_IDS)).toBe(stamped > 0 && tagged === 0);
      // A head system's late lines are each step's own entry, so the system
      // counts them only when none came in time.
      expect(markdown.includes(CAME_LATE)).toBe(stamped > 0 && tagged > 0 && late > 0 && lines === 0);
      expect(markdown.includes(BUFFERED)).toBe(stamped > 0 && tagged > 0 && lines === 0 && late > 0);
    }));

  it("names a step's late lines once under that step, and says when they could not be written", () => {
    const observed = { processes: null, http: 1, files: null, unmeasured: [] };
    const markdown = renderRunSummary(
      run({
        scenarios: [
          scenario("features/a.feature", 3, "slow", "passed", 1, {
            steps: [
              step("the step calls slow", { line: 4, record: "steps/step-1", observed, program_log_late: { main: { lines: 2, file: "program-log-late.main.txt" } } }),
              step("the step calls slow again", { line: 5, record: "steps/step-2", observed, program_log_late: { main: { lines: 1, file: null } } }),
              step("the step waits", { line: 6, record: "steps/step-3", observed }),
            ],
          }),
        ],
      }),
    );
    expect(limitsSection(markdown)).toEqual([
      "- **After a step's record was written** (`after-record`, 2): each step below started an action, or has lines of the program's log or events, after its record was written: they are in that step's own files, and not in its record",
      "  - `features/a.feature:4` the step calls slow: 2 lines of the program's log after the step ended, in `program-log-late.main.txt`; record `steps/step-1`",
      "  - `features/a.feature:5` the step calls slow again: 1 line of the program's log after the step ended, which could not be written; record `steps/step-2`",
    ]);
  });
});

describe("the execution events lines of the summary", () => {
  const counts = { file: "systems/default/events.jsonl", lines: 9, owned: 8, late: 0, unowned: 1, unreadable: 0, undefined_kinds: {} };

  it("says once per system that the file was not read, got no line, or holds lines no record holds, and nothing for the others", () => {
    const markdown = renderRunSummary(
      run({
        systems: [
          system("default", "http://localhost:41873", { events: counts }),
          system("silent", "http://localhost:41874", { events: { ...counts, file: "systems/silent/events.jsonl", lines: 0, owned: 0, unowned: 0 } }),
          system("busy", "http://localhost:41875", { events: { ...counts, file: null, late: 3, unreadable: 1, undefined_kinds: { queue: 2, cache: 1 } } }),
          system("staging", "https://staging.example.test", { events: null }),
          system("plain", "http://localhost:41876"),
        ],
      }),
    );
    expect(markdown).not.toContain("events of system");
    expect(limitsSection(markdown)).toEqual([
      "- **The program's execution events** (`unrecorded-events`, 3): what of them no step's record holds",
      "  - system silent: the program wrote no line to the file `{events}` names, so no step's record has an event",
      "  - system busy: 1 line is not one readable line of the format; 3 lines name a kind the format does not define (`queue`, `cache`); " +
        "the system's copy of the file could not be written",
      "  - system staging: not read, since the program runs at https://staging.example.test, which nukadoko did not start",
    ]);
  });

  it("names a step's late events once under that step, and says when they could not be written", () => {
    const observed = { processes: null, http: 1, files: null, unmeasured: [] };
    const markdown = renderRunSummary(
      run({
        scenarios: [
          scenario("features/a.feature", 3, "late", "passed", 1, {
            steps: [
              step("the client gets late", { line: 4, record: "steps/step-1", observed, events_late: { main: { lines: 1, file: "events-late.main.jsonl" } } }),
              step("the client gets late again", { line: 5, record: "steps/step-2", observed, events_late: { main: { lines: 2, file: null } }, program_log_late: { main: { lines: 1, file: "program-log-late.main.txt" } } }),
            ],
          }),
        ],
      }),
    );
    expect(limitsSection(markdown)).toEqual([
      "- **After a step's record was written** (`after-record`, 2): each step below started an action, or has lines of the program's log or events, after its record was written: they are in that step's own files, and not in its record",
      "  - `features/a.feature:4` the client gets late: 1 line of the program's events after the step ended, in `events-late.main.jsonl`; record `steps/step-1`",
      "  - `features/a.feature:5` the client gets late again: 1 line of the program's log after the step ended, in `program-log-late.main.txt`, " +
        "2 lines of the program's events after the step ended, which could not be written; record `steps/step-2`",
    ]);
  });

  it("names a base system's late lines on the system, since its steps have no entries", () => {
    const markdown = renderRunSummary(
      run({
        systems: [
          system("default", "http://localhost:41873", { events: { ...counts, late: 2 } }),
          { ...system("default", "http://localhost:41874", { events: { ...counts, late: 3 }, program_log: { stamped: 4, lines: 2, late: 1, tagged: 3 } }), tree: "base" },
        ],
      }),
    );
    expect(limitsSection(markdown)).toEqual([
      "- **The program's log** (`unrecorded-log`, 1): what of it no step's record holds",
      "  - system default (base): 1 line carrying a step's trace id arrived after that step ended (`program-log-late.main.txt`)",
      "- **The program's execution events** (`unrecorded-events`, 1): what of them no step's record holds",
      "  - system default (base): 3 lines carrying a step's trace id arrived after that step ended (`events-late.main.jsonl`); the whole file is in `systems/default/events.jsonl`",
    ]);
  });
});

describe("the flags lines of the summary", () => {
  type FlagRow = NonNullable<RunDocument["flags"]>[number];
  const cell = (gates: readonly (string | null)[]) => ({ environment: "reorder-on", role: "required" as const, outcome: "pass" as const, gates });
  const criterion = (line: number, verdict: FlagRow["criteria"][number]["verdict"], gates: readonly (string | null)[]) => ({
    feature: "features/orders.feature",
    line,
    name: `c${line}`,
    verdict,
    cells: [cell(gates)],
  });
  const flagRow = (name: string, side: string, criteria: FlagRow["criteria"], counts: Partial<FlagRow["counts"]>): FlagRow => ({
    name,
    side,
    criteria,
    counts: { held: 0, proven: 0, failed: 0, unproven: 0, moved: 0, controls: 0, ...counts },
  });

  it("gives each flag and side one line with its counts and the gates its lines named, after the removed criteria, and no gate for a line that named none", () => {
    const flags = [
      flagRow("quick_reorder", "off", [criterion(4, "proven", ["boolean"]), criterion(7, "held", ["boolean"]), criterion(17, "held", [null])], { held: 2, controls: 1 }),
      flagRow("quick_reorder", "on", [criterion(4, "proven", ["boolean"]), criterion(7, "held", ["actor", "boolean"]), criterion(21, "failed", [null, "manual"])], { held: 1, proven: 1, failed: 1 }),
      flagRow("slider_input", "off", [criterion(9, "held", [null])], { held: 1 }),
    ];
    const markdown = renderRunSummary({ ...base, flags });
    expect(markdown.slice(markdown.indexOf("\n## Flags")).split("\n")).toEqual([
      "",
      "## Flags",
      "",
      "Each line counts the criteria whose steps evaluated the flag on the side the program's lines named, by their verdict in the table.",
      "One seen on that side only in controls is counted apart, since its verdict is about another side.",
      "`gates` lists the gates those lines named, and a line may name none.",
      "",
      "- `quick_reorder` `off`, 3 criteria: 2 held, 1 only in controls; gates `boolean`",
      "- `quick_reorder` `on`, 3 criteria: 1 held, 1 proven, 1 failed; gates `boolean`, `actor`, `manual`",
      "- `slider_input` `off`, 1 criterion: 1 held",
      "",
    ]);
    expect(renderRunSummary(base)).not.toContain("## Flags");
  });

  it("keeps every flag and side on one line of its own, whatever the program named them", () =>
    hegel.test((tc) => {
      // Any text, and text made of what could break a line or open Markdown.
      const words = gs.oneOf(gs.text({ maxSize: 12 }), gs.text({ alphabet: "a`|<#\n\r\u2028 ", maxSize: 12 }));
      const flags = tc.draw(
        gs.arrays(
          gs.composite((inner) => flagRow(inner.draw(words), inner.draw(words), [criterion(3, "held", [inner.draw(gs.oneOf(words, gs.just(null)))])], { held: 1 })),
          { minSize: 1, maxSize: 4 },
        ),
      );
      const markdown = renderRunSummary({ ...base, flags });
      const section = markdown.slice(markdown.indexOf("\n## Flags\n")).split("\n").slice(7, -1);
      expect(section).toHaveLength(flags.length);
      for (const line of section) expect(line).toMatch(/^- `.*, 1 criterion: 1 held(; gates .+)?$/);
    }));
});

describe("the comparison line of the summary", () => {
  it("names the base by its ref, and adds the commit unless the ref is that commit's own hash", () =>
    hegel.test((tc) => {
      const commit = tc.draw(gs.text({ alphabet: "0123456789abcdef", minSize: 40, maxSize: 40 }));
      const ref = tc.draw(gs.oneOf(gs.integers({ minValue: 4, maxValue: 40 }).map((size) => commit.slice(0, size)), gs.sampledFrom(["main", "origin/main", "v1.2.0"])));
      // The table, and the line above it, are drawn only for a run with a row.
      const removed = { feature: "features/a.feature", line: 3, name: "gone", change: "removed" as const, conditions: [], cells: [], verdict: "removed" as const, reason: "the base holds this criterion, and head no longer does", lines: ["Then it is gone"] };
      const table = { ...base.table, base: { ref, commit }, mapping_changed: false, mapping_changes: { files: [], config: false, conditions: [], default_environments: false, unseen: [] }, rows: [removed] };
      const line = renderRunSummary({ ...base, table }).split("\n").find((text) => text.startsWith("Compared with "));
      const named = commit.startsWith(ref) ? `\`${ref}\`` : `\`${ref}\` (\`${commit.slice(0, 7)}\`)`;
      expect(line).toBe(`Compared with ${named}: 0 unchanged, 0 changed, 0 new, 1 removed. The mapping did not change, so no unchanged criterion needed the old system.`);
    }));
});
