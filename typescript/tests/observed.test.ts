import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import {
  copyFixtureToTempDir,
  createCaptureSink,
  httpLogLines,
  removeTempDir,
  stepRecordDir,
  stripRunProgressLines,
  writeUrlProgram,
} from "./helpers/fixtures.js";

// The slice of a system at a URL: one trace, and the one service, main,
// whose log nukadoko does not read.
function logAtUrl(stamped: number): unknown {
  return { trace_id: expect.stringMatching(/^[0-9a-f]{32}$/), stamped, services: { main: null } };
}

// Responsibility: measured mutates end to end against tests/fixtures/
// observed-project — a real local http server, exercised through both
// `nuka do` and `nuka run`: `observed` landing on a
// step record, and that a declared `mutates: false` step's own occurrence
// is never failed by what it actually observed writing: the declaration is
// trusted, in any position and under a `policy: "read-only"` environment;
// `observed` still records the write either way, and `status` does not
// react to it.
// Page-side (chromium) observation has its own test in
// browser-evidence.test.ts, following that file's existing convention for
// browser-path evidence.

function startTestServer(): Promise<{ server: Server; baseURL: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      if (req.url === "/ok") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo;
      resolve({ server, baseURL: `http://127.0.0.1:${address.port}` });
    });
  });
}

describe("measured mutates: request-side observed counts", () => {
  let server: Server;
  let baseURL: string;
  let rootDir: string;

  beforeEach(async () => {
    ({ server, baseURL } = await startTestServer());
    rootDir = await copyFixtureToTempDir("observed-project");
    await writeUrlProgram(rootDir, baseURL, 'environments: { readonly: { policy: "read-only" } }');
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await removeTempDir(rootDir);
  });

  it("nuka do: a step that makes a GET and a POST passes and records its observed", async () => {
    const stdout = createCaptureSink();
    const stderr = createCaptureSink();
    const exitCode = await runCli(["do", "hit-get-and-post", "--args", "{}"], {
      rootDir,
      stdout,
      stderr,
    });

    expect(exitCode).toBe(0);
    expect(stderr.text()).toBe("");
    const stepRecord = JSON.parse(stdout.text());
    expect(stepRecord.status).toBe("passed");
    expect(stepRecord.observed).toEqual({ processes: null, http: 2, files: null, unmeasured: [], program_log: logAtUrl(2), events: null });
  });

  it("nuka run: each step record carries the step record schema version and its observed", async () => {
    const stdout = createCaptureSink();
    const exitCode = await runCli(["run", "features/unobserved.feature", "--records"], {
      rootDir,
      stdout,
      stderr: createCaptureSink(),
    });

    expect(exitCode).toBe(0);
    const record = JSON.parse(stdout.text().trim().split("\n")[0]!);
    const observed = await Promise.all(
      record.steps.map(async (step: { step_record_id: string }) => {
        const file = path.join(stepRecordDir(rootDir, step.step_record_id), "record.json");
        const stepRecord = JSON.parse(await readFile(file, "utf8"));
        return [stepRecord.schema_version, stepRecord.step, stepRecord.observed];
      }),
    );
    expect(observed).toEqual([
      [4, "setup-step", { processes: null, http: null, files: null, unmeasured: [], program_log: logAtUrl(0), events: null }],
      [4, "only-a-read-happens", { processes: null, http: 1, files: null, unmeasured: [], program_log: logAtUrl(1), events: null }],
      [4, "a-fetch-read-happens", { processes: null, http: 1, files: null, unmeasured: [], program_log: logAtUrl(1), events: null }],
    ]);
  });

  it("nuka run: a step declared mutates: false observing only reads passes", async () => {
    const stdout = createCaptureSink();
    const stderr = createCaptureSink();
    const exitCode = await runCli(
      ["run", "--records", "features/declared-reads.feature:3"],
      { rootDir, stdout, stderr },
    );

    expect(exitCode).toBe(0);
    // Nothing warned: the progress lines are all stderr holds.
    expect(stripRunProgressLines(stderr.text())).toBe("");
    const record = JSON.parse(stdout.text().trim().split("\n")[0]!);
    expect(record.status).toBe("passed");
    expect(record.steps).toHaveLength(2);
    expect(record.steps[1].status).toBe("passed");
  });

  // A step's own measured write does not demote its step record when the
  // step declares `mutates: false` (tests/fixtures/
  // observed-project/features/steps/a-write-happens.ts): nukadoko trusts
  // that declaration instead of the measurement, so the whole scenario
  // passes and the following step, which would otherwise be skipped,
  // actually runs.
  it("nuka run: a step declared mutates: false passes even though it observes a write, and the rest of the scenario keeps running", async () => {
    const stdout = createCaptureSink();
    const exitCode = await runCli(
      ["run", "--records", "features/declared-reads.feature:7"],
      { rootDir, stdout, stderr: createCaptureSink() },
    );

    expect(exitCode).toBe(0);
    const record = JSON.parse(stdout.text().trim().split("\n")[0]!);
    expect(record.status).toBe("passed");
    expect(record.steps).toHaveLength(3);

    expect(record.steps[0].status).toBe("passed");
    expect(record.steps[1].status).toBe("passed");
    expect(record.steps[2].status).toBe("passed");

    // The write is still measured and still lands on the step record (the
    // record is unchanged) — only whether it
    // fails the step changed.
    const stepRecord = JSON.parse(
      await readFile(
        path.join(stepRecordDir(rootDir, record.steps[1].step_record_id), "record.json"),
        "utf8",
      ),
    );
    expect(stepRecord.status).toBe("passed");
    expect(stepRecord.observed).toEqual({ processes: null, http: 1, files: null, unmeasured: [], program_log: logAtUrl(1), events: null });
  });

  // The "lie backstop": a declared `mutates: false` step that actually
  // POSTed under a read-only environment used to be demoted to
  // `status: "failed"`. nukadoko now trusts the declaration instead of
  // measuring against it, so this succeeds. The request is still counted on
  // `observed` and written to http.jsonl with its method, for a person
  // reading the record to catch the wrong declaration after the fact.
  it("read-only environment: a declared mutates:false step that actually POSTs passes, and the write still lands on observed", async () => {
    const stdout = createCaptureSink();
    const exitCode = await runCli(
      ["do", "read-only-lie", "--args", "{}", "--env", "readonly"],
      { rootDir, stdout, stderr: createCaptureSink() },
    );

    expect(exitCode).toBe(0);
    const stepRecord = JSON.parse(stdout.text());
    expect(stepRecord.status).toBe("passed");
    expect(stepRecord.observed).toEqual({ processes: null, http: 1, files: null, unmeasured: [], program_log: logAtUrl(1), events: null });
    expect(httpLogLines(rootDir, stepRecord.step_record_id).map((line) => [line.method, line.via, line.status])).toEqual([["POST", "request", 200]]);
  });

  // `nuka run` against a read-only environment: the gap the previous slice
  // surfaced — `nuka run` never looked at
  // `policy` at all — closed the same way `nuka do` already handles it. A
  // declared `mutates: true` step is still refused before it ever runs,
  // unchanged; a declared `mutates: false` lie is no longer backstopped —
  // see the test below.
  it("nuka run: a declared-mutating step is refused before it runs in a read-only environment; the rest of the scenario is skipped", async () => {
    const stdout = createCaptureSink();
    const exitCode = await runCli(
      ["run", "--records", "features/read-only-policy.feature:3", "--env", "readonly"],
      { rootDir, stdout, stderr: createCaptureSink() },
    );

    expect(exitCode).toBe(1);
    const record = JSON.parse(stdout.text().trim().split("\n")[0]!);
    expect(record.status).toBe("failed");
    expect(record.steps).toHaveLength(2);

    expect(record.steps[0].status).toBe("failed");
    // Never began: no step record was written for it (docs/spec.md: "an
    // execution that never began must not be citable").
    expect(record.steps[0].step_record_id).toBeNull();
    expect(record.steps[0].error.message).toContain("declared-mutating-step");
    expect(record.steps[0].error.message).toContain("mutates state");
    expect(record.steps[0].error.message).toContain("readonly");
    expect(record.steps[0].error.message).toContain("read-only");

    expect(record.steps[1].status).toBe("skipped");
    expect(record.steps[1].step_record_id).toBeNull();
  });

  // `nuka run`'s own version of the lie backstop above: a declared
  // `mutates: false` step that actually writes passes for the same reason,
  // because the declaration is trusted over the measurement.
  it("nuka run: a step declared mutates:false that actually writes passes under a read-only environment, and the write still lands on observed", async () => {
    const stdout = createCaptureSink();
    const exitCode = await runCli(
      ["run", "--records", "features/read-only-policy.feature:7", "--env", "readonly"],
      { rootDir, stdout, stderr: createCaptureSink() },
    );

    expect(exitCode).toBe(0);
    const record = JSON.parse(stdout.text().trim().split("\n")[0]!);
    expect(record.status).toBe("passed");
    expect(record.steps).toHaveLength(1);

    expect(record.steps[0].status).toBe("passed");

    const stepRecord = JSON.parse(
      await readFile(
        path.join(stepRecordDir(rootDir, record.steps[0].step_record_id), "record.json"),
        "utf8",
      ),
    );
    expect(stepRecord.status).toBe("passed");
    expect(stepRecord.observed).toEqual({ processes: null, http: 1, files: null, unmeasured: [], program_log: logAtUrl(1), events: null });
  });
});
