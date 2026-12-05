import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import { layerProgram, programSchema } from "../src/config/program-schema.js";
import { resolveEnvironment } from "../src/environment/resolve-environment.js";
import { copyFixtureToTempDir, createCaptureSink, removeTempDir } from "./helpers/fixtures.js";

// Responsibility: `--env default` names the environment a run without
// `--env` uses, the one run.json calls "default", whether or not the program
// file defines `environments.default`: it combines with named environments in
// `nuka run`, works alone in `nuka do`, and resolves to the top-level
// settings unless the program defines its own entry.

describe("--env default", () => {
  let rootDir: string;

  beforeEach(async () => {
    // Defines staging and production, and no default.
    rootDir = await copyFixtureToTempDir("allure-identity-project");
  });

  afterEach(async () => {
    await removeTempDir(rootDir);
  });

  async function cli(args: string[]): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    const stdout = createCaptureSink();
    const stderr = createCaptureSink();
    const exitCode = await runCli(args, { rootDir, stdout, stderr });
    return { exitCode, stdout: stdout.text(), stderr: stderr.text() };
  }

  it("runs the implicit environment beside a named one in nuka run, under the name run.json gives it", async () => {
    const result = await cli(["run", "--json", "--env", "default", "--env", "staging"]);
    expect(result.exitCode).toBe(0);
    const document = JSON.parse(result.stdout) as {
      environments: { name: string }[];
      table: { rows: { cells: { environment: string; outcome: string }[] }[] };
    };
    expect(document.environments.map((environment) => environment.name)).toEqual(["default", "staging"]);
    expect([...new Set(document.table.rows.flatMap((row) => row.cells.map((cell) => `${cell.environment} ${cell.outcome}`)))]).toEqual([
      "default pass",
      "staging pass",
    ]);
  });

  it("runs a step under --env default in nuka do", async () => {
    const result = await cli(["do", "a-cart", "--args", '{"count":1}', "--env", "default"]);
    expect(result.exitCode).toBe(0);
    expect((JSON.parse(result.stdout) as { environment: string }).environment).toBe("default");
  });

  it("resolves to the top-level settings, or to environments.default when the program defines it", () => {
    const config = { envFiles: [".env"] } as never;
    const program = programSchema.parse({ url: "http://top.example" });
    expect(resolveEnvironment(config, program, "default", true)).toEqual({
      name: "default",
      envFiles: [".env"],
      policy: undefined,
      version: undefined,
      program: layerProgram(program, undefined),
    });
    const defined = programSchema.parse({ url: "http://top.example", environments: { default: { url: "http://own.example", envFiles: [".env.default"] } } });
    const resolved = resolveEnvironment(config, defined, "default", true);
    expect(resolved.envFiles).toEqual([".env", ".env.default"]);
    expect(resolved.program?.services[0]?.reach).toEqual({ kind: "url", url: "http://own.example", timeout_ms: 60_000 });
    expect(() => resolveEnvironment(config, program, "staging", true)).toThrow('Unknown environment "staging": not defined in the environments of the program in nukadoko.config.ts');
  });

  it("resolves --env default as leaving --env out does, for any program", () =>
    hegel.test((tc) => {
      const names = tc.draw(gs.arrays(gs.sampledFrom(["default", "staging", "production"] as const), { maxSize: 3 }));
      const environments = Object.fromEntries(names.map((name) => [name, { url: `http://${name}.example`, envFiles: [`.env.${name}`] }]));
      const url = tc.draw(gs.sampledFrom([undefined, "http://top.example"]));
      const program = tc.draw(gs.booleans()) ? programSchema.parse({ ...(url === undefined ? {} : { url }), environments }) : null;
      const config = { envFiles: [".env"] } as never;
      expect(resolveEnvironment(config, program, "default", true)).toEqual(resolveEnvironment(config, program, "default", false));
    }));
});
