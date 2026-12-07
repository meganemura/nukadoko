import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { request as playwrightRequest } from "playwright";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NukadokoConfig } from "../src/config/schema.js";
import { createStepContext } from "../src/context/create-context.js";
import { MissingEnvError, UnknownServiceError } from "../src/context/errors.js";
import type { ServiceView } from "../src/program/system-view.js";

function baseConfig(overrides: Partial<NukadokoConfig> = {}): NukadokoConfig {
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
    ...overrides,
  };
}

describe("createStepContext / ctx.request()", () => {
  let server: Server;
  let baseURL: string;
  let evidenceDir: string;

  beforeEach(async () => {
    server = createServer((req, res) => {
      if (req.url === "/ok") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as AddressInfo;
    baseURL = `http://127.0.0.1:${address.port}`;
    evidenceDir = await mkdtemp(path.join(os.tmpdir(), "nukadoko-evidence-"));
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(evidenceDir, { recursive: true, force: true });
  });

  it("logs method/url/status/duration_ms for each request to http.jsonl", async () => {
    const { ctx, dispose } = createStepContext({
      config: baseConfig(), baseURL,
      evidenceDir,
      env: {},
    });

    const request = await ctx.request();
    const ok = await request.get("/ok");
    expect(ok.status()).toBe(200);
    const missing = await request.get("/missing");
    expect(missing.status()).toBe(404);

    const { evidence } = await dispose();
    expect(evidence.http).toBe("http.jsonl");
    expect(evidence.trace).toBeUndefined();
    expect(evidence.screenshots).toEqual([]);

    const lines = (await readFile(path.join(evidenceDir, "http.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ method: "GET", status: 200 });
    expect(lines[0]?.url).toContain("/ok");
    expect(typeof lines[0]?.duration_ms).toBe("number");
    expect(lines[1]).toMatchObject({ method: "GET", status: 404 });
  });

  it("records fetch()'s method from options.method rather than always GET", async () => {
    // Ideally this would pass a Playwright `Request` object (the case
    // fetch()'s method detection actually needed fixing: it must prefer
    // `request.method()` over defaulting to GET) rather than an options
    // object, but constructing a real `Request` requires driving it through
    // an actual page/route, which would pull chromium into what is
    // otherwise a plain node:http-server test file. Substituting an
    // explicit `options.method` here still exercises the same `methodOf`
    // logic in src/context/http-log.ts (options.method takes priority
    // before any Request-vs-string check) — a deliberate substitution for
    // the real page/route case, noted here rather than left implicit.
    const { ctx, dispose } = createStepContext({
      config: baseConfig(), baseURL,
      evidenceDir,
      env: {},
    });

    const request = await ctx.request();
    await request.fetch("/ok", { method: "PUT" });

    await dispose();

    const lines = (await readFile(path.join(evidenceDir, "http.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ method: "PUT" });
  });

  it("omits evidence.http when request() was never called", async () => {
    const { dispose } = createStepContext({
      config: baseConfig(), baseURL,
      evidenceDir,
      env: {},
    });

    const { evidence } = await dispose();
    expect(evidence.http).toBeUndefined();
  });

  it("returns an APIRequestContext without a baseURL, for suites that only use absolute URLs", async () => {
    const { ctx, dispose } = createStepContext({
      config: baseConfig(), baseURL: undefined,
      evidenceDir,
      env: {},
    });

    const request = await ctx.request();
    const ok = await request.get(`${baseURL}/ok`);
    expect(ok.status()).toBe(200);

    await dispose();
  });
});

// Responsibility: proves config.requestContext
// actually reaches playwrightRequest.newContext() rather than only passing
// schema validation — measured by spying on the real, shared `playwright`
// module's `request.newContext`, the same singleton create-context.ts calls,
// and reading the arguments it was actually invoked with, rather than
// inferring pass-through from a behavior difference (this option has no
// simple, environment-independent behavioral signal the way headless does).
describe("createStepContext / ctx.request(): config.requestContext reaches newContext", () => {
  let evidenceDir: string;
  let newContextSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    evidenceDir = await mkdtemp(path.join(os.tmpdir(), "nukadoko-evidence-"));
    newContextSpy = vi.spyOn(playwrightRequest, "newContext");
  });

  afterEach(async () => {
    newContextSpy.mockRestore();
    await rm(evidenceDir, { recursive: true, force: true });
  });

  it("passes requestContext straight through, alongside the system's baseURL", async () => {
    const { ctx, dispose } = createStepContext({
      config: baseConfig({
        requestContext: { ignoreHTTPSErrors: true },
      }),
      baseURL: "http://127.0.0.1:1",
      evidenceDir,
      env: {},
    });

    await ctx.request();

    expect(newContextSpy).toHaveBeenCalledWith(
      expect.objectContaining({ ignoreHTTPSErrors: true, baseURL: "http://127.0.0.1:1" }),
    );

    await dispose();
  });

  it("passes no extra options to newContext when requestContext is unset (regression)", async () => {
    const { ctx, dispose } = createStepContext({
      config: baseConfig(), baseURL: "http://127.0.0.1:1",
      evidenceDir,
      env: {},
    });

    await ctx.request();

    expect(newContextSpy).toHaveBeenCalledWith({ baseURL: "http://127.0.0.1:1" });

    await dispose();
  });
});

describe("createStepContext / ctx.requireEnv()", () => {
  let evidenceDir: string;

  beforeEach(async () => {
    evidenceDir = await mkdtemp(path.join(os.tmpdir(), "nukadoko-evidence-"));
  });

  afterEach(async () => {
    await rm(evidenceDir, { recursive: true, force: true });
  });

  it("returns the value when the key is set", () => {
    const { ctx } = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env: { API_TOKEN: "secret-value" },
    });

    expect(ctx.requireEnv("API_TOKEN")).toBe("secret-value");
  });

  it("throws MissingEnvError naming the key when the key is unset", () => {
    const { ctx } = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env: {},
    });

    expect(() => ctx.requireEnv("API_TOKEN")).toThrow(MissingEnvError);
    try {
      ctx.requireEnv("API_TOKEN");
      throw new Error("expected requireEnv to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(MissingEnvError);
      expect((error as MissingEnvError).key).toBe("API_TOKEN");
      expect((error as MissingEnvError).message).toContain("API_TOKEN");
    }
  });

  it("throws MissingEnvError when the key is set to the empty string", () => {
    const { ctx } = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env: { API_TOKEN: "" },
    });

    expect(() => ctx.requireEnv("API_TOKEN")).toThrow(MissingEnvError);
  });

  it("leaves ctx.env readable as before (regression)", () => {
    const { ctx } = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env: { API_TOKEN: "secret-value" },
    });

    expect(ctx.env.API_TOKEN).toBe("secret-value");
    expect(ctx.env.MISSING_KEY).toBeUndefined();
  });

  it("does not let a write on ctx.env reach a later step or a later scenario", () => {
    const env: { API_TOKEN: string; CARRIED?: string } = { API_TOKEN: "secret-value" };
    const { ctx } = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env,
    });
    const laterScenario = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env,
    });

    // One context is one scenario, and every step in it reads the same
    // `ctx.env`. A later scenario is a second context built from the same
    // configured map. A write has to miss both, while a configured key
    // still reads back.
    expect(ctx.env).not.toBe(env);
    expect(laterScenario.ctx.env).not.toBe(env);
    expect(laterScenario.ctx.env).not.toBe(ctx.env);

    expect(() => {
      (ctx.env as { CARRIED?: string }).CARRIED = "x";
    }).toThrow(TypeError);
    expect(() => {
      (ctx.env as { API_TOKEN: string }).API_TOKEN = "replaced";
    }).toThrow(TypeError);

    expect(ctx.env.CARRIED).toBeUndefined();
    expect(ctx.env.API_TOKEN).toBe("secret-value");
    expect(ctx.requireEnv("API_TOKEN")).toBe("secret-value");

    expect(laterScenario.ctx.env.CARRIED).toBeUndefined();
    expect(laterScenario.ctx.env.API_TOKEN).toBe("secret-value");
    expect(laterScenario.ctx.requireEnv("API_TOKEN")).toBe("secret-value");
    expect(env.CARRIED).toBeUndefined();
    expect(env.API_TOKEN).toBe("secret-value");
  });

  // `env[name]` walks Object.prototype, so "toString" and "constructor"
  // read as functions on an env object that never set them. Those are not
  // env keys. An own key with one of those names still is.
  it("does not treat an inherited name as an env key, and still returns an own one", () => {
    const { ctx: owned } = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env: {
        API_TOKEN: "secret-value",
        toString: "own-to-string",
        constructor: "own-constructor",
      },
    });
    expect(owned.requireEnv("API_TOKEN")).toBe("secret-value");
    expect(owned.requireEnv("toString")).toBe("own-to-string");
    expect(owned.requireEnv("constructor")).toBe("own-constructor");

    const { ctx } = createStepContext({
      config: baseConfig(),
      evidenceDir,
      env: { API_TOKEN: "secret-value" },
    });
    expect(ctx.requireEnv("API_TOKEN")).toBe("secret-value");
    expect(() => ctx.requireEnv("toString")).toThrow(MissingEnvError);
    expect(() => ctx.requireEnv("constructor")).toThrow(MissingEnvError);
    expect(() => ctx.requireEnv("__proto__")).toThrow(MissingEnvError);
  });
});

describe("createStepContext / ctx.services", () => {
  const service = (name: string, url: string | undefined, root: string): ServiceView => ({
    name,
    url,
    port: url === undefined ? undefined : Number(new URL(url).port),
    root,
    dir: path.join("/runs/systems/default", name),
    env: { PEER: name },
    log: null,
    events: null,
    tables: { marked: {} },
    stamped: true,
  });

  it("gives each service of the system by name, and throws UnknownServiceError naming them for a name the program does not write", async () => {
    const evidenceDir = await mkdtemp(path.join(os.tmpdir(), "nukadoko-evidence-"));
    try {
      const { ctx, dispose } = createStepContext({
        config: baseConfig(),
        baseURL: "http://localhost:4100",
        evidenceDir,
        env: {},
        services: [service("shop", "http://localhost:4100", "/repo/shop"), service("billing", "http://localhost:4200", "/repo/billing"), service("seed", undefined, "/repo")],
      });
      expect(ctx.services.billing).toEqual({ url: "http://localhost:4200", port: 4200, root: "/repo/billing", dir: "/runs/systems/default/billing", env: { PEER: "billing" } });
      expect(ctx.services.seed!.url).toBeUndefined();
      expect(Object.keys(ctx.services)).toEqual(["shop", "billing", "seed"]);
      expect(() => ctx.services.crm).toThrowError(new UnknownServiceError("crm", ["shop", "billing", "seed"]));
      expect(() => ctx.services.crm).toThrowError(`services.crm: the program has no service "crm" (its services are shop, billing, seed)`);
      // A promise and a name no service can take read as on any object.
      expect((ctx.services as Record<string, unknown>).then).toBeUndefined();
      expect((ctx.services as Record<string, unknown>).Billing).toBeUndefined();
      await dispose();
    } finally {
      await rm(evidenceDir, { recursive: true, force: true });
    }
  });

  it("says a run with no program has no services", async () => {
    const evidenceDir = await mkdtemp(path.join(os.tmpdir(), "nukadoko-evidence-"));
    try {
      const { ctx, dispose } = createStepContext({ config: baseConfig(), evidenceDir, env: {} });
      expect(() => ctx.services.main).toThrowError("services.main: this run has no program, so it has no services");
      await dispose();
    } finally {
      await rm(evidenceDir, { recursive: true, force: true });
    }
  });
});
