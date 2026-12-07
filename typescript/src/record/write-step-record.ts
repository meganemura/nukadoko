import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { redactWrittenFiles } from "./redact-written.js";
import type { StepRecord } from "./types.js";

// Responsibility: the one place a step record actually reaches disk. Kept
// separate from the executor (src/cli/do.ts) so a test can assert on
// record.json's exact bytes without re-running a whole `do` execution.

/** Writes record.json, after the step's other text files there are
 * redacted with what the run registered while the step ran
 * (redact-written.ts). */
export async function writeStepRecord(evidenceDir: string, record: StepRecord): Promise<void> {
  await mkdir(evidenceDir, { recursive: true });
  redactWrittenFiles(evidenceDir);
  await writeFile(path.join(evidenceDir, "record.json"), `${JSON.stringify(record, null, 2)}\n`);
}
