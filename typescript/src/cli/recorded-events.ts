import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { eventsLateFileName, EVENTS_SYSTEM_FILE_NAME } from "../context/events-file.js";
import type { EventsProducer } from "../context/events-read.js";
import type { RunDocument, RunEventsLate } from "../record/run-result.js";
import { runRelativeDir, stepRecordRelativeDir } from "../record/state-layout.js";
import type { StepRecord } from "../record/types.js";

// Responsibility: where a finished step record's execution events are, so
// that a claim step under `nuka do --use` reads them
// (src/context/events-read.ts, "recorded"): the record's directory with
// each service's `events.<service>.jsonl` and
// `events-late.<service>.jsonl`, whether the late lines are all there,
// and the system's copies, whose kinds count as reported.
// Boundary: reads a record's place on disk and nothing a line says.
//
// A `nuka do` record names its late lines itself (`events_late`), since
// it is written after its system stops. A `nuka run` record is written
// before, so its run's `run.json` names them, and the system whose copy
// holds the kinds. A late file whose count no record names (`run.json`
// not written, or a record an earlier build wrote) may be cut short, so
// it counts as truncated: an absence then stays unjudged rather than hold
// on lines that may not all be there. A record with no late file and no
// count had none, or its system never stopped; either way its own lines
// say whether they are whole. A program that writes a request's line after
// the work inside it (docs/execution-events.md "Inside first") puts every
// line a whole reading needs before the line that makes it whole.

function readRun(rootDir: string, stateDir: string, runId: string): RunDocument | null {
  try {
    return JSON.parse(readFileSync(path.join(rootDir, runRelativeDir(stateDir, runId), "run.json"), "utf8")) as RunDocument;
  } catch {
    return null;
  }
}

/** Whether a reading of any service's late file can miss lines: past the
 * cap, or not written, or with no count to say. */
function lateMayMiss(late: Readonly<Record<string, RunEventsLate>> | undefined, dir: string, services: readonly string[]): boolean {
  if (late === undefined) return services.some((service) => existsSync(path.join(dir, eventsLateFileName(service))));
  return Object.values(late).some((slice) => slice.truncated === true || (slice.lines > 0 && slice.file === null));
}

/** The producer a reading of `record`'s execution events reads. */
export function recordedEventsProducer(rootDir: string, stateDir: string, record: StepRecord): EventsProducer {
  const dir = path.join(rootDir, stepRecordRelativeDir(stateDir, record.run_id, record.step_record_id));
  const run = record.run_id === null ? null : readRun(rootDir, stateDir, record.run_id);
  const scenario = run?.scenarios.find((entry) => entry.steps.some((step) => step.step_record_id === record.step_record_id));
  const step = scenario?.steps.find((entry) => entry.step_record_id === record.step_record_id);
  const of = { step_record_id: record.step_record_id, step: record.step, line: step?.line ?? null };
  const slice = record.observed.events;
  // A system nukadoko serves slices every step's events when its program
  // file names {events}, and gives every step a program log slice.
  if (slice === null) return { source: "unread", of, gap: "system-unread" };
  const logRead = Object.values(record.observed.program_log?.services ?? {}).some((service) => service !== null);
  if (slice === undefined) return { source: "unread", of, gap: logRead ? "inlet-unnamed" : "system-unread" };
  // Every service whose lines the record holds: its late file is beside
  // the record under its name, and its copy under the system's.
  const services = Object.keys(slice.services);
  if (record.run_id === null) {
    const copies = services.map((service) => path.join(dir, "system", service, EVENTS_SYSTEM_FILE_NAME)).filter((copy) => existsSync(copy));
    return { source: "recorded", of, dir, slice, lateTruncated: lateMayMiss(record.events_late, dir, services), ...(copies.length === 0 ? {} : { system: copies }) };
  }
  const ran = scenario === undefined ? undefined : run?.systems?.find((system) => system.name === scenario.environment && system.tree === (scenario.system ?? "head"));
  // A run.json an earlier build wrote has no services: its copies are not found.
  const copies = (ran?.services ?? []).flatMap((service) => {
    const copy = service.events?.file;
    return copy === undefined || copy === null ? [] : [path.join(rootDir, runRelativeDir(stateDir, record.run_id!), copy)];
  });
  return { source: "recorded", of, dir, slice, lateTruncated: lateMayMiss(step?.events_late, dir, services), ...(copies.length === 0 ? {} : { system: copies }) };
}
