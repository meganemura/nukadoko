import { readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import { secret } from "../src/context/secret.js";
import { registeredSecrets, startRunSecrets } from "../src/secrets/registered.js";
import { createCaptureSink, createEmptyTempDir, latestRunDir, removeTempDir } from "./helpers/fixtures.js";

// Responsibility: a token the program issues at run time stays out of every
// file `nuka run` writes (docs/spec.md "Environments and secrets"). One
// token a step registers with `secret()`, and two that a
// `secrets.redactFields` field carries, one in a JSON response and one in a
// form response; a later step sends all three in a header and a query
// string, prints them, and passes them to a process. No byte of any of the
// three is left anywhere under the state directory, in the records on
// stdout, or on stderr, whether the scenarios run in this process or in
// --concurrency workers.

const REGISTERED = "issued-session-7f3c9e1d";
const JSON_FIELD = "issued-access-2b8d4a6e";
const FORM_FIELD = "issued-refresh-5c1e9f0a";
const TOKENS = [REGISTERED, JSON_FIELD, FORM_FIELD];

let server: Server;
let rootDir: string;

beforeEach(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    req.on("end", () => {
      if (req.url === "/session") {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ session: { key: REGISTERED }, expires_in: 3600 }));
      } else if (req.url === "/token") {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ access_token: JSON_FIELD, token_type: "bearer" }));
      } else if (req.url === "/form-token") {
        res.setHeader("content-type", "application/x-www-form-urlencoded");
        res.end(`refresh_token=${FORM_FIELD}&token_type=bearer`);
      } else {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ authorization: req.headers.authorization ?? null, url: req.url, body }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  rootDir = await createEmptyTempDir();
  await mkdir(path.join(rootDir, "features", "steps"), { recursive: true });
  await writeFile(
    path.join(rootDir, "nukadoko.config.ts"),
    `import { defineConfig } from "nukadoko";\nexport default defineConfig({ secrets: { redactFields: ["access_token", "refresh_token"] } });\n`,
  );
  await writeFile(
    path.join(rootDir, "features", "registered.feature"),
    "Feature: a registered token\n  Scenario: a session\n    Given a session is opened\n    When the profile is read with \"session\"\n",
  );
  await writeFile(
    path.join(rootDir, "features", "fields.feature"),
    "Feature: field tokens\n  Scenario: tokens\n    Given tokens are fetched\n    When the profile is read with \"access\"\n    And the profile is read with \"refresh\"\n",
  );
  const step = (file: string, text: string): Promise<void> => writeFile(path.join(rootDir, "features", "steps", file), text);
  await step(
    "session-opened.ts",
    `import { z } from "zod";
import { defineStep, secret } from "nukadoko";
import { held } from "./lib/held.js";
export default defineStep({
  pattern: "a session is opened",
  description: "Opens a session and registers its key",
  args: z.object({}),
  returns: z.object({ key: z.string() }),
  mutates: true,
  async run() {
    const body = (await (await fetch("${base}/session", { method: "POST" })).json()) as { session: { key: string } };
    held.session = secret("SESSION_KEY", body.session.key);
    console.log("session", held.session);
    return { key: held.session };
  },
});
`,
  );
  await step(
    "tokens-fetched.ts",
    `import { z } from "zod";
import { defineStep } from "nukadoko";
import { held } from "./lib/held.js";
export default defineStep({
  pattern: "tokens are fetched",
  description: "Fetches an access token as JSON and a refresh token as a form",
  args: z.object({}),
  returns: z.object({ access: z.string(), refresh: z.string() }),
  mutates: true,
  async run() {
    const json = (await (await fetch("${base}/token", { method: "POST", body: "grant_type=client_credentials" })).json()) as { access_token: string };
    const form = new URLSearchParams(await (await fetch("${base}/form-token", { method: "POST" })).text());
    held.access = json.access_token;
    held.refresh = form.get("refresh_token") ?? "";
    return { access: held.access, refresh: held.refresh };
  },
});
`,
  );
  await mkdir(path.join(rootDir, "features", "steps", "lib"), { recursive: true });
  await step("lib/held.ts", "export const held: Record<string, string> = {};\n");
  await step(
    "profile-read.ts",
    `import { z } from "zod";
import { defineStep, runCommand } from "nukadoko";
import { held } from "./lib/held.js";
export default defineStep({
  pattern: "the profile is read with {which:string}",
  description: "Reads the profile with a token an earlier step held, prints it, and passes it to a process",
  args: z.object({ which: z.string() }),
  returns: z.object({ seen: z.string(), token: z.string() }),
  mutates: false,
  async run({}, args) {
    const token = held[args.which] ?? "";
    const response = await fetch(\`${base}/profile?t=\${encodeURIComponent(token)}\`, { headers: { authorization: \`Bearer \${token}\` } });
    const seen = (await response.json()) as { authorization: string };
    console.log("read with", token);
    console.error("read with", token);
    await runCommand(process.execPath, ["-e", "console.log(process.argv[1]); console.error(process.argv[1])", token]);
    return { seen: seen.authorization, token };
  },
});
`,
  );
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await removeTempDir(rootDir);
  startRunSecrets();
});

/** Every file under `dir`, read as bytes and as text. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

function leaks(text: string): string[] {
  return TOKENS.filter((token) => text.includes(token) || text.includes(encodeURIComponent(token)));
}

async function run(args: readonly string[]): Promise<{ stdout: string; stderr: string }> {
  const stdout = createCaptureSink();
  const stderr = createCaptureSink();
  const exitCode = await runCli(["run", "--records", ...args], { rootDir, stdout, stderr });
  expect(exitCode, stderr.text()).toBe(0);
  return { stdout: stdout.text(), stderr: stderr.text() };
}

function expectNoTokenLeft(output: { stdout: string; stderr: string }): void {
  const state = path.join(rootDir, ".nukadoko");
  const found = filesUnder(state).flatMap((file) => leaks(readFileSync(file, "latin1")).map((token) => `${path.relative(state, file)}: ${token}`));
  expect(found).toEqual([]);
  expect(leaks(output.stdout)).toEqual([]);
  expect(leaks(output.stderr)).toEqual([]);
}

describe("a token the program issues at run time", () => {
  it("is left in no file of a serial run, from the step that learns it on", async () => {
    const output = await run(["features/registered.feature", "features/fields.feature"]);
    expectNoTokenLeft(output);
    const runDir = latestRunDir(rootDir);
    const all = filesUnder(runDir).map((file) => readFileSync(file, "utf8")).join("\n");
    expect(all).toContain("{{secret.SESSION_KEY}}");
    expect(all).toContain("{{secret.field:access_token}}");
    expect(all).toContain("{{secret.field:refresh_token}}");
    // The step that learned the token: its http.jsonl line was written
    // before the call, and holds the token now.
    const http = filesUnder(runDir).filter((file) => path.basename(file) === "http.jsonl").map((file) => readFileSync(file, "utf8"));
    expect(http.some((text) => text.includes("session") && text.includes("{{secret.SESSION_KEY}}"))).toBe(true);
    expect(all).toMatch(/^\{\{secret.SESSION_KEY\}\}$/m);
  });

  it("is left in no file when --concurrency workers run the scenarios", async () => {
    const output = await run(["--concurrency", "2", "features/registered.feature", "features/fields.feature"]);
    expectNoTokenLeft(output);
  });
});

describe("secret()", () => {
  it("returns the value and adds it to the run's list", () => {
    startRunSecrets();
    expect(secret("SESSION_KEY", REGISTERED)).toBe(REGISTERED);
    expect(registeredSecrets()).toEqual([{ name: "SESSION_KEY", value: REGISTERED }]);
    startRunSecrets();
  });

  it("refuses a short value, a value that is not a string, and a name that is not an identifier, without quoting the value", () => {
    startRunSecrets();
    expect(() => secret("PIN", "123")).toThrow(RangeError);
    expect(() => secret("PIN", "123")).toThrow(/3 characters long/);
    expect(() => secret("TOKEN", undefined as unknown as string)).toThrow(TypeError);
    expect(() => secret("field:x", REGISTERED)).toThrow(TypeError);
    expect(registeredSecrets()).toEqual([]);
    for (const thrown of [() => secret("PIN", "123"), () => secret("1X", REGISTERED)]) {
      try {
        thrown();
      } catch (error) {
        expect((error as Error).message).not.toContain(REGISTERED);
        expect((error as Error).message).not.toContain("123");
      }
    }
  });
});

