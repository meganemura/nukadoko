import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import type { NukadokoConfig } from "../src/config/schema.js";
import { createStepContext } from "../src/context/create-context.js";
import { missingDisplay, withHeaded } from "../src/run/headed.js";
import { renderRunSummary } from "../src/run/run-summary.js";
import { parseRunDocument } from "../src/report/run-document-schema.js";
import { copyFixtureToTempDir, createCaptureSink, latestRunDir, latestRunJson, latestRunJsonText, removeTempDir } from "./helpers/fixtures.js";

// Responsibility: `nuka run --headed` (src/run/headed.ts): the launch
// options it gives the browser nukadoko opens, as properties over drawn
// configs; the refusal where no display is named, as a property over drawn
// platforms and environments; the launch options reaching the launcher, with
// the launcher stubbed so no display is needed; and run.json's `headed` and
// the summary's words for it, from a real run of a project that opens no
// browser.

const launcher = vi.hoisted(() => ({ launch: vi.fn() }));

vi.mock("../src/context/browser-evidence.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/context/browser-evidence.js")>()),
  launchBrowser: launcher.launch,
}));

function baseConfig(browser?: NukadokoConfig["browser"]): NukadokoConfig {
  return {
    featuresDir: "features",
    additionalFeatureDirs: [],
    stateDir: ".nukadoko",
    envFiles: [],
    parameterTypes: [],
    fixtures: {},
    fixtureTimeout: 60_000,
    secrets: { public: [], redact: [], redactFields: [] },
    retention: { runs: 20, adHocDays: 7 },
    stepTimeout: 1_200_000,
    browserType: "chromium",
    worldParameters: {},
    ...(browser === undefined ? {} : { browser }),
  };
}

// A config's browser launch options: none, or some of the keys a config
// author sets, headless among them or not.
const browsers = gs.oneOf(
  gs.just(undefined),
  gs.record({
    headless: gs.oneOf(gs.just(undefined), gs.booleans()),
    slowMo: gs.oneOf(gs.just(undefined), gs.integers({ minValue: 0, maxValue: 1000 })),
    channel: gs.oneOf(gs.just(undefined), gs.sampledFrom(["chrome", "msedge"])),
  }).map((drawn) => Object.fromEntries(Object.entries(drawn).filter(([, value]) => value !== undefined)) as NukadokoConfig["browser"]),
);

describe("withHeaded", () => {
  it("launches headed over any config, and keeps every other launch option and config key", () =>
    hegel.test((tc) => {
      const config = baseConfig(tc.draw(browsers));
      const headed = withHeaded(config, true);
      expect(headed.browser?.headless).toBe(false);
      const { headless: _dropped, ...rest } = headed.browser ?? {};
      const { headless: _own, ...own } = config.browser ?? {};
      expect(rest).toEqual(own);
      expect({ ...headed, browser: undefined }).toEqual({ ...config, browser: undefined });
    }));

  it("leaves the config as it is without --headed", () =>
    hegel.test((tc) => {
      const config = baseConfig(tc.draw(browsers));
      expect(withHeaded(config, false)).toBe(config);
    }));
});

const platforms = gs.sampledFrom<NodeJS.Platform>(["linux", "darwin", "win32", "freebsd", "openbsd", "aix", "sunos"]);
const values = gs.oneOf(gs.just(undefined), gs.just(""), gs.sampledFrom([":0", ":99", "wayland-0"]));

describe("missingDisplay", () => {
  it("refuses only an X11 or Wayland system whose DISPLAY and WAYLAND_DISPLAY are both unset or empty", () =>
    hegel.test((tc) => {
      const platform = tc.draw(platforms);
      const env = { DISPLAY: tc.draw(values), WAYLAND_DISPLAY: tc.draw(values) };
      const named = (env.DISPLAY ?? "") !== "" || (env.WAYLAND_DISPLAY ?? "") !== "";
      const refused = missingDisplay(platform, env) !== undefined;
      expect(refused).toBe(platform !== "darwin" && platform !== "win32" && !named);
    }));
});

describe("the launch options a headed config gives the launcher", () => {
  let evidenceDir: string;

  beforeEach(async () => {
    evidenceDir = await mkdtemp(path.join(os.tmpdir(), "nukadoko-headed-"));
    launcher.launch.mockReset();
  });

  afterEach(async () => {
    await rm(evidenceDir, { recursive: true, force: true });
  });

  for (const browser of [undefined, { headless: true, slowMo: 50 }]) {
    it(`launch with headless: false over ${JSON.stringify(browser ?? null)}`, async () => {
      // The launcher refuses, so no page is opened: the call is what is read.
      launcher.launch.mockRejectedValue(new Error("not launched in this test"));
      const { ctx, dispose } = createStepContext({ config: withHeaded(baseConfig(browser), true), evidenceDir, env: {}, stepTitle: "a step" });
      await expect(ctx.page()).rejects.toThrow("not launched in this test");
      await dispose();
      expect(launcher.launch).toHaveBeenCalledTimes(1);
      expect(launcher.launch.mock.calls[0]![0].browser).toEqual({ ...browser, headless: false });
    });
  }
});

describe("nuka run --headed", () => {
  let rootDir: string;
  const saved = { DISPLAY: process.env.DISPLAY, WAYLAND_DISPLAY: process.env.WAYLAND_DISPLAY };

  beforeEach(async () => {
    rootDir = await copyFixtureToTempDir("run-directory-project");
  });

  afterEach(async () => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await removeTempDir(rootDir);
  });

  async function cli(argv: readonly string[]): Promise<{ exitCode: number; stdout: string }> {
    const stdout = createCaptureSink();
    const exitCode = await runCli([...argv], { rootDir, stdout, stderr: createCaptureSink() });
    return { exitCode, stdout: stdout.text() };
  }

  it("records headed in run.json, and the summary's browser and walk lines say so", async () => {
    // A named display, so the run starts on a machine with none: this
    // project opens no browser, so nothing reads it.
    process.env.DISPLAY = ":99";
    expect((await cli(["run", "features/multi", "--headed"])).exitCode).toBe(0);
    const document = latestRunJson(rootDir);
    expect(document.headed).toBe(true);
    expect(readFileSync(path.join(latestRunDir(rootDir), "summary.md"), "utf8")).toContain("- browser: none launched\n");

    // The words for a browser that launched, and for a walk, read from the
    // same document with those fields as a headed walk writes them.
    const read = parseRunDocument(latestRunJsonText(rootDir));
    if (!("document" in read)) throw new Error(read.problem);
    const parsed = read.document;
    const scenarios = parsed.scenarios.map((scenario) => ({ ...scenario, browser: { type: "chromium", version: "140.0" } }));
    const pause = { pause: 1, line: 3, step_record_id: "s", paused_at: "2026-01-01T00:00:00.000Z", answered_at: "2026-01-01T00:00:02.000Z", answer: "next" as const, views: [] };
    const summary = renderRunSummary({ ...parsed, scenarios, walk: { pauses: [pause] } });
    expect(summary).toContain("- browser: chromium 140.0 (headed: `--headed`)\n");
    expect(summary).toContain("Walked one step at a time (`nuka run --step --headed`): 1 pause, the longest 2s.");
  });

  it("hands --headed to each worker under --concurrency, which accepts it and runs its file", async () => {
    process.env.DISPLAY = ":99";
    expect((await cli(["run", "features/multi", "--headed", "--concurrency", "2"])).exitCode).toBe(0);
    const document = latestRunJson(rootDir);
    expect(document.headed).toBe(true);
    expect((document.scenarios as { status: string }[]).map((scenario) => scenario.status)).toEqual(["passed", "passed"]);
  });

  it("leaves headed out of a run without it", async () => {
    expect((await cli(["run", "features/multi"])).exitCode).toBe(0);
    expect(latestRunJson(rootDir)).not.toHaveProperty("headed");
  });

  it.runIf(process.platform === "linux")("is refused before anything runs where no display is named", async () => {
    delete process.env.DISPLAY;
    process.env.WAYLAND_DISPLAY = "";
    const ran = await cli(["run", "features/multi", "--headed", "--json"]);
    expect(ran.exitCode).toBe(2);
    const envelope = JSON.parse(ran.stdout) as { findings: { code: string; severity: string; fix?: string }[] };
    expect(envelope.findings.at(-1)).toMatchObject({ severity: "refused", code: "headed-no-display" });
    expect(envelope.findings.at(-1)?.fix).toContain("leave out --headed");
  });
});
