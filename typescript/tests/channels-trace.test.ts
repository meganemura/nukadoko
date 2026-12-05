import { readFileSync } from "node:fs";
import http from "node:http";
import type net from "node:net";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { installChannelPatches } from "../src/context/channels.js";
import { createObservedCollector, type ObservedCollector } from "../src/context/observed.js";
import { withProcessRecording } from "../src/context/run-command.js";
import { createEmptyTempDir, removeTempDir } from "./helpers/fixtures.js";

// Responsibility: the `traceparent` the channel patches add to a request a
// step sends to the system (src/context/channels.ts, observed.ts): through
// `fetch` and `node:http`, only to the system's origin, never over the
// caller's own header, never by changing what the caller passed, one
// trace id per boundary under the system's prefix and one span id per
// request, counted only when nukadoko's value went out. A line names the
// value the request went out with, whoever set it, and the origins that
// received it.

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-01$/;
const OWN = "00-11111111111111111111111111111111-2222222222222222-01";
const PREFIX = "4bf92f35";

let server: http.Server;
let base: string;
/** The traceparent each request carried, by path. */
const received = new Map<string, string | undefined>();

beforeAll(async () => {
  installChannelPatches();
  server = http.createServer((req, res) => {
    const traceparent = req.headers.traceparent;
    received.set(req.url ?? "", typeof traceparent === "string" ? traceparent : undefined);
    res.end("ok");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

let dir: string;
let observed: ObservedCollector;

beforeEach(async () => {
  received.clear();
  dir = await createEmptyTempDir();
  observed = createObservedCollector({
    outputDir: () => path.join(dir, "record"),
    trace: { prefix: PREFIX, origins: [{ origin: base, service: "main", stamped: true }] },
  });
});

afterEach(async () => {
  await removeTempDir(dir);
});

function inStep<T>(fn: () => Promise<T>): Promise<T> {
  return withProcessRecording(observed.openRun([]), fn);
}

function httpLines(): { url: string; traceparent?: string; traceparent_sent_to?: string[] }[] {
  try {
    return readFileSync(path.join(dir, "record", "http.jsonl"), "utf8")
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as { url: string; traceparent?: string; traceparent_sent_to?: string[] });
  } catch {
    return [];
  }
}

function get(url: string, headers?: http.OutgoingHttpHeaders | string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    http.get(url, headers === undefined ? {} : { headers: headers as http.OutgoingHttpHeaders }, (res) => res.resume().on("end", resolve)).on("error", reject);
  });
}

describe("fetch", () => {
  it("adds the boundary's traceparent to a request to the system, and names it on the line", async () => {
    await inStep(async () => {
      await (await fetch(`${base}/a`)).text();
      await (await fetch(`${base}/b`, { method: "POST", body: "x", headers: { "x-from": "step" } })).text();
    });
    await observed.flush();
    const trace = observed.boundaryTrace()!;
    const [a, b] = [TRACEPARENT.exec(received.get("/a") ?? ""), TRACEPARENT.exec(received.get("/b") ?? "")];
    expect(trace.traceId.startsWith(PREFIX)).toBe(true);
    expect([a?.[1], b?.[1]]).toEqual([trace.traceId, trace.traceId]);
    expect(a?.[2]).not.toBe(b?.[2]);
    expect(httpLines().map((line) => [line.traceparent, line.traceparent_sent_to])).toEqual([
      [received.get("/a"), [base]],
      [received.get("/b"), [base]],
    ]);
    expect(trace.stamped).toBe(2);
    expect(trace.lastStampAt).toEqual(expect.any(Number));
  });

  it("keeps the caller's own traceparent and names it on the line, and leaves another origin unstamped", async () => {
    await inStep(async () => {
      await (await fetch(`${base}/own`, { headers: { TraceParent: OWN } })).text();
      await fetch("http://127.0.0.1:9/elsewhere").catch(() => undefined);
    });
    await observed.flush();
    expect(received.get("/own")).toBe(OWN);
    expect(httpLines().map((line) => [new URL(line.url).pathname, line.traceparent, line.traceparent_sent_to])).toEqual([
      ["/own", OWN, [base]],
      ["/elsewhere", undefined, undefined],
    ]);
    expect(observed.boundaryTrace()!.stamped).toBe(0);
  });

  it("gives each boundary a trace id of its own under the system's prefix, and a step that outlives its boundary keeps its trace id", async () => {
    const firstRun = observed.openRun([]);
    await withProcessRecording(firstRun, async () => (await fetch(`${base}/first`)).text());
    const first = observed.boundaryTrace()!;
    observed.close();
    observed.reset();
    // The first boundary's recorder, used after the next boundary began.
    await withProcessRecording(firstRun, async () => (await fetch(`${base}/late`)).text());
    await inStep(async () => (await fetch(`${base}/second`)).text());
    const second = observed.boundaryTrace()!;
    expect(second.traceId).not.toBe(first.traceId);
    expect([first.traceId.slice(0, 8), second.traceId.slice(0, 8)]).toEqual([PREFIX, PREFIX]);
    expect(TRACEPARENT.exec(received.get("/first") ?? "")?.[1]).toBe(first.traceId);
    expect(TRACEPARENT.exec(received.get("/late") ?? "")?.[1]).toBe(first.traceId);
    expect(TRACEPARENT.exec(received.get("/second") ?? "")?.[1]).toBe(second.traceId);
    expect(second.stamped).toBe(1);
  });

  it("stamps nothing for a collector with no system", async () => {
    observed = createObservedCollector({ outputDir: () => path.join(dir, "record") });
    await inStep(async () => (await fetch(`${base}/none`)).text());
    expect(received.get("/none")).toBeUndefined();
    expect(observed.boundaryTrace()).toBeUndefined();
  });
});

describe("node:http", () => {
  it("adds the header to a request to the system, keeps the caller's own, and counts only what it added", async () => {
    await inStep(async () => {
      await get(`${base}/plain`);
      await get(`${base}/own`, { traceparent: OWN });
      // Headers given as an array are sent when the call returns.
      await get(`${base}/array`, ["x-a", "1", "Host", new URL(base).host]);
    });
    await observed.flush();
    const trace = observed.boundaryTrace()!;
    expect(TRACEPARENT.exec(received.get("/plain") ?? "")?.[1]).toBe(trace.traceId);
    expect(received.get("/own")).toBe(OWN);
    expect(received.get("/array")).toBeUndefined();
    expect(trace.stamped).toBe(1);
    expect(httpLines().map((line) => [new URL(line.url).pathname, line.traceparent, line.traceparent_sent_to])).toEqual([
      ["/plain", received.get("/plain"), [base]],
      ["/own", OWN, [base]],
      ["/array", undefined, undefined],
    ]);
  });

  it("records the traceparent that went out when the caller sets its own after creating the request, and counts nothing", async () => {
    await inStep(
      () =>
        new Promise<void>((resolve, reject) => {
          const req = http.request(`${base}/after`, (res) => res.resume().on("end", resolve));
          req.on("error", reject);
          req.setHeader("traceparent", OWN);
          req.end();
        }),
    );
    await observed.flush();
    expect(received.get("/after")).toBe(OWN);
    expect(observed.boundaryTrace()!.stamped).toBe(0);
    expect(httpLines().map((line) => [line.traceparent, line.traceparent_sent_to])).toEqual([[OWN, [base]]]);
  });

  it("stamps when the headers go out, at the first write or at flushHeaders", async () => {
    const send = (pathname: string, start: (req: http.ClientRequest) => void): Promise<void> =>
      new Promise<void>((resolve, reject) => {
        const req = http.request(`${base}${pathname}`, { method: "POST" }, (res) => res.resume().on("end", resolve));
        req.on("error", reject);
        start(req);
        req.end();
      });
    await inStep(async () => {
      await send("/written", (req) => req.write("x"));
      await send("/flushed", (req) => req.flushHeaders());
    });
    await observed.flush();
    const trace = observed.boundaryTrace()!;
    expect(TRACEPARENT.exec(received.get("/written") ?? "")?.[1]).toBe(trace.traceId);
    expect(TRACEPARENT.exec(received.get("/flushed") ?? "")?.[1]).toBe(trace.traceId);
    expect(trace.stamped).toBe(2);
    expect(httpLines().map((line) => [line.traceparent, line.traceparent_sent_to])).toEqual([
      [received.get("/written"), [base]],
      [received.get("/flushed"), [base]],
    ]);
  });

  it("stamps nothing outside a step", async () => {
    await get(`${base}/outside`);
    expect(received.get("/outside")).toBeUndefined();
  });
});

describe("a system of several services", () => {
  it("stamps a request to each stamped service with the step's one trace id, counts it under that service, and sends none to an external one", async () => {
    const external = http.createServer((req, res) => {
      const traceparent = req.headers.traceparent;
      received.set(`external${req.url ?? ""}`, typeof traceparent === "string" ? traceparent : undefined);
      res.end("ok");
    });
    await new Promise<void>((resolve) => external.listen(0, "127.0.0.1", resolve));
    const crm = `http://127.0.0.1:${(external.address() as net.AddressInfo).port}`;
    // The one server answers as shop at 127.0.0.1 and as billing at
    // localhost: two origins, two services.
    const billing = base.replace("127.0.0.1", "localhost");
    try {
      const several = createObservedCollector({
        outputDir: () => path.join(dir, "record"),
        trace: {
          prefix: PREFIX,
          origins: [
            { origin: base, service: "shop", stamped: true },
            { origin: billing, service: "billing", stamped: true },
            { origin: crm, service: "crm", stamped: false },
          ],
        },
      });
      await withProcessRecording(several.openRun([]), async () => {
        await (await fetch(`${base}/shop`)).text();
        await (await fetch(`${billing}/billing-1`)).text();
        await get(`${billing}/billing-2`);
        await (await fetch(`${crm}/contacts`)).text();
      });
      await several.flush();
      const trace = several.boundaryTrace()!;
      expect(["/shop", "/billing-1", "/billing-2"].map((at) => TRACEPARENT.exec(received.get(at) ?? "")?.[1])).toEqual([trace.traceId, trace.traceId, trace.traceId]);
      expect(received.has("external/contacts")).toBe(true);
      expect(received.get("external/contacts")).toBeUndefined();
      expect(trace.stamped).toBe(3);
      expect(trace.stampedBy).toEqual({ shop: 1, billing: 2 });
    } finally {
      external.closeAllConnections();
      await new Promise((resolve) => external.close(resolve));
    }
  });
});
