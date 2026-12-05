import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createEventsReader } from "../src/context/events-file.js";
import { EVENT_KINDS, parseEventLine, type EventKindName, type ReadableLine } from "../src/execution-events/format.js";
import { createKindsSeen, createTraceTally, GAP_WORDS, readingGaps, type EventsGap } from "../src/execution-events/tally.js";
import { JOBS, op, PREFIX, render, SPANS, T, U } from "./helpers/event-lines.js";

// Responsibility: what the lines of one trace add up to
// (src/execution-events/tally.ts), and the step reader built on it
// (src/context/events-file.ts). A step's reading depends only on the lines
// whose parsed `trace` is its own, never on where another trace's lines
// fall between them or on which values of those lines name it; and the
// order lines of one trace arrive in, which is write order across
// processes, changes nothing a reading says.

/** The slice a step that stamped `spans` reads of a file holding `texts`. */
async function sliceOf(dir: string, texts: readonly string[], spans: readonly string[]): Promise<{ readonly slice: unknown; readonly kept: string | null }> {
  const file = path.join(dir, "events.jsonl");
  writeFileSync(file, "");
  const reader = createEventsReader([{ service: "main", path: file }], PREFIX, []);
  appendFileSync(file, texts.map((text) => `${text}\n`).join(""));
  const stepDir = path.join(dir, "step");
  const read = await reader.slice(stepDir, {
    traceId: T,
    stamped: spans.length,
    stampedBy: { main: spans.length },
    lastStampAt: undefined,
    spans: { main: spans },
    spansNotKept: {},
    processes: "none",
    processSpans: [],
  });
  const { unowned: _unowned, ...own } = read.services.main!;
  const slice = { ...read, services: { main: own } };
  const kept = path.join(stepDir, "events.main.jsonl");
  return { slice, kept: existsSync(kept) ? readFileSync(kept, "utf8") : null };
}

async function withDirAsync<Result>(run: (dir: string) => Promise<Result>): Promise<Result> {
  const dir = mkdtempSync(path.join(os.tmpdir(), "nukadoko-events-test-"));
  try {
    return await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("reading a step's events", () => {
  it("gives a step the same reading and the same kept lines wherever another trace's lines fall, and whatever of its values name the step", () =>
    hegel.testAsync(async (tc) => {
      const spans = SPANS.slice(0, tc.draw(gs.integers({ minValue: 0, maxValue: SPANS.length })));
      const own = tc.draw(gs.arrays(op, { maxSize: 10 })).map((entry) => render(entry, T, U, ""));
      const others = tc.draw(gs.arrays(op, { maxSize: 10 })).map((entry) => render(entry, U, T, ""));
      const picks = tc.draw(gs.arrays(gs.booleans(), { minSize: own.length + others.length, maxSize: own.length + others.length }));
      const merged: string[] = [];
      let mine = 0;
      let theirs = 0;
      for (const pick of picks) {
        if ((pick && mine < own.length) || theirs === others.length) merged.push(own[mine++]!);
        else merged.push(others[theirs++]!);
      }
      const alone = await withDirAsync((dir) => sliceOf(dir, own, spans));
      const among = await withDirAsync((dir) => sliceOf(dir, merged, spans));
      expect(among).toEqual(alone);
    }));
});

/** A system of one service, whose file is whole and the one nukadoko
 * made. */
const ONE_FILE = { main: { truncated: false, replaced: false } };

describe("createTraceTally", () => {
  const readable = (text: string): ReadableLine | undefined => {
    const line = parseEventLine(text);
    return line.state === "unreadable" ? undefined : line;
  };

  function fold(texts: readonly string[], spans: readonly string[]) {
    const tally = createTraceTally({ spans: { main: spans }, spansNotKept: {}, processes: "none", processSpans: [] });
    for (const text of texts) {
      const line = readable(text);
      if (line === undefined) tally.damaged("main");
      else tally.owned(line, "main");
    }
    return tally.reading(ONE_FILE);
  }

  it("says the same in any order the lines arrive, since processes append in write order", () =>
    hegel.test((tc) => {
      const spans = SPANS.slice(0, tc.draw(gs.integers({ minValue: 0, maxValue: SPANS.length })));
      const texts = tc.draw(gs.arrays(op, { maxSize: 10 })).map((entry) => render(entry, T, U, ""));
      const shuffled = [...texts];
      for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const swap = tc.draw(gs.integers({ minValue: 0, maxValue: index }));
        [shuffled[index], shuffled[swap]] = [shuffled[swap]!, shuffled[index]!];
      }
      const inOrder = fold(texts, spans);
      const reordered = fold(shuffled, spans);
      expect({ ...reordered, open: reordered.open.map((gap) => ("job_ids" in gap ? { ...gap, job_ids: [...gap.job_ids].sort() } : gap)) }).toEqual({
        ...inOrder,
        open: inOrder.open.map((gap) => ("job_ids" in gap ? { ...gap, job_ids: [...gap.job_ids].sort() } : gap)),
      });
    }));

  it("is whole exactly when every stamped request reported, every job performed, and no line was damaged", () =>
    hegel.test((tc) => {
      const spans = SPANS.slice(0, tc.draw(gs.integers({ minValue: 1, maxValue: SPANS.length })));
      const entries = tc.draw(gs.arrays(op, { maxSize: 12 }));
      const reading = fold(
        entries.map((entry) => render(entry, T, U, "")),
        spans,
      );
      const requests = entries.filter((entry) => entry[0] === "request").map(([, span]) => span as number);
      const reported = new Set(requests.filter((span) => span >= 0 && span < spans.length)).size + requests.filter((span) => span === -1).length;
      const jobsDone = JOBS.every((_, job) => {
        const count = (phase: string) => entries.filter((entry) => entry[0] === phase && entry[1] === job).length;
        return count("perform") >= count("enqueue");
      });
      const damaged = entries.some((entry) => entry[0] === "damaged");
      expect(reading.whole).toBe(reported >= spans.length && jobsDone && !damaged);
    }));

  it("names each gap in the record's order, with the requests and the jobs still open", () => {
    const lines = [
      render(["enqueue", 0], T, U, ""),
      render(["enqueue", 1], T, U, ""),
      render(["perform", 1], T, U, ""),
      render(["request", 0], T, U, ""),
      render(["damaged"], T, U, ""),
    ];
    const tally = createTraceTally({ spans: { main: SPANS }, spansNotKept: { main: 2 }, processes: "none", processSpans: [] });
    for (const text of lines) {
      const line = readable(text);
      if (line === undefined) tally.damaged("main");
      else tally.owned(line, "main");
    }
    expect(tally.reading({ main: { truncated: true, replaced: true } })).toEqual({
      lines: 4,
      unreadable: 1,
      unowned: 0,
      services: { main: { lines: 4, kinds: { job: 3, request: 1 }, unreadable: 1, unowned: 0, processRequests: 0 } },
      whole: false,
      open: [
        { gap: "request-unreported", service: "main", requests: 4 },
        { gap: "jobs-pending", service: "main", job_ids: [JOBS[0]] },
        { gap: "unreadable", service: "main", lines: 1 },
        { gap: "truncated", service: "main" },
        { gap: "file-replaced", service: "main" },
      ],
      counts: [],
    });
    expect(createTraceTally({ spans: { main: [SPANS[0]!] }, spansNotKept: {}, processes: "none", processSpans: [] }).reading(ONE_FILE).open).toEqual([
      { gap: "no-lines", service: "main" },
    ]);
    expect(createTraceTally({ spans: {}, spansNotKept: {}, processes: "none", processSpans: [] }).reading(ONE_FILE)).toEqual({
      lines: 0,
      unreadable: 0,
      unowned: 0,
      services: { main: { lines: 0, kinds: {}, unreadable: 0, unowned: 0, processRequests: 0 } },
      whole: false,
      open: [{ gap: "no-requests" }],
      counts: [],
    });
  });

  it("names the service of each gap one service's lines leave open, and leaves a service whose events it reads none of open under its own name", () => {
    const tally = createTraceTally({
      spans: { shop: [SPANS[0]!], billing: [SPANS[1]!] },
      spansNotKept: {},
      processes: "none",
      processSpans: [],
      unrecorded: ["contracts"],
    });
    tally.owned(readable(render(["request", 0], T, U, ""))!, "shop");
    const reading = tally.reading({ shop: { truncated: false, replaced: false }, billing: { truncated: false, replaced: false } });
    expect(reading.services).toEqual({
      shop: { lines: 1, kinds: { request: 1 }, unreadable: 0, unowned: 0, processRequests: 0 },
      billing: { lines: 0, kinds: {}, unreadable: 0, unowned: 0, processRequests: 0 },
    });
    expect(reading.open).toEqual([
      { gap: "service-unrecorded", service: "contracts" },
      { gap: "no-lines", service: "billing" },
    ]);
    expect(reading.whole).toBe(false);
  });

  it("counts every service's lines, or only the lines of the one service a count names", () =>
    hegel.test((tc) => {
      const writes = (service: string, count: number) => ({ service, count });
      const shop = writes("shop", tc.draw(gs.integers({ minValue: 0, maxValue: 4 })));
      const billing = writes("billing", tc.draw(gs.integers({ minValue: 0, maxValue: 4 })));
      const selection = { kind: "request", method: "GET" } as const;
      const tally = createTraceTally({
        spans: {},
        spansNotKept: {},
        processes: "ended",
        processSpans: [],
        selections: [{ selection }, { selection, service: "shop" }, { selection, service: "billing" }],
      });
      for (const { service, count } of [shop, billing]) {
        for (let line = 0; line < count; line += 1) tally.owned(readable(render(["request", -1], T, U, ""))!, service);
      }
      const counts = tally.reading({ shop: { truncated: false, replaced: false }, billing: { truncated: false, replaced: false } }).counts;
      expect(counts.map((count) => count.yes)).toEqual([shop.count + billing.count, shop.count, billing.count]);
    }));

  it("leaves a step's processes open only while one may still send, and a step that started nothing open for that alone", () =>
    hegel.test((tc) => {
      const processes = tc.draw(gs.sampledFrom(["none", "ended", "unbounded"] as const));
      const spans = SPANS.slice(0, tc.draw(gs.integers({ minValue: 0, maxValue: SPANS.length })));
      const tally = createTraceTally({ spans: { main: spans }, spansNotKept: {}, processes, processSpans: [] });
      for (const span of spans.keys()) tally.owned(readable(render(["request", span], T, U, ""))!, "main");
      const startedNothing = spans.length === 0 && processes === "none";
      expect(tally.reading(ONE_FILE).open).toEqual([
        ...(startedNothing ? [{ gap: "no-requests" }] : []),
        ...(processes === "unbounded" ? [{ gap: "processes-unbounded" }] : []),
      ]);
    }));
});

describe("readingGaps", () => {
  const KINDS = Object.keys(EVENT_KINDS) as EventKindName[];
  const gap: gs.Generator<EventsGap> = gs.sampledFrom<EventsGap>([
    { gap: "no-requests" },
    { gap: "processes-unbounded" },
    { gap: "no-lines", service: "main" },
    { gap: "request-unreported", service: "main", requests: 1 },
    { gap: "jobs-pending", service: "main", job_ids: [JOBS[0]!] },
    { gap: "unreadable", service: "main", lines: 2 },
    { gap: "truncated", service: "main" },
    { gap: "file-replaced", service: "main" },
  ]);

  it("adds kind-unreported exactly when the system reported no line of the kind, and lists every gap in GAP_WORDS order", () =>
    hegel.test((tc) => {
      const open = tc.draw(gs.arrays(gap, { maxSize: 4 }));
      const kind = tc.draw(gs.sampledFrom(KINDS));
      const kinds = createKindsSeen();
      for (const text of tc.draw(gs.arrays(op, { maxSize: 6 })).map((entry) => render(entry, U, T, ""))) kinds.note(parseEventLine(text));
      const gaps = readingGaps(open, kind, kinds);
      const order = gaps.map((entry) => GAP_WORDS.indexOf(entry.gap));
      expect(order).toEqual([...order].sort((left, right) => left - right));
      expect(gaps.filter((entry) => entry.gap !== "kind-unreported")).toEqual([...open].sort((left, right) => GAP_WORDS.indexOf(left.gap) - GAP_WORDS.indexOf(right.gap)));
      expect(gaps.filter((entry) => entry.gap === "kind-unreported")).toEqual(kinds.has(kind) ? [] : [{ gap: "kind-unreported", kind }]);
    }));
});
