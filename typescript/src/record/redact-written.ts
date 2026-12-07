import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { redactString } from "../secrets/redact.js";
import { registeredSecrets } from "../secrets/registered.js";

// Responsibility: redact, once more, the text files already written in one
// step's own evidence directory, just before that step's record is
// written (write-step-record.ts). A value the run registers while a step
// runs (src/secrets/registered.ts) is replaced in everything written from
// then on, but the step's http.jsonl lines, process output, and program-log
// slices from before the call already hold it: the request that fetched a
// token was logged before the step could name the token. Rewriting the
// step's own directory at its end makes its files agree with its record.
//
// Only this directory, never an earlier step's: those files are finished
// evidence, possibly read or copied already, and a record that changes
// after it was written is worse than one that says plainly it was not
// rewritten (docs/spec.md "Environments and secrets").
//
// A file is written back only when redaction changed it, so a run that
// registered nothing, or a step whose files were all written after the
// registration, reads its files and writes none. Text files only, by
// extension: a screenshot or a trace is not text, and the spec already
// says traces are not redacted. The reads and writes are synchronous so no
// other write from this process lands between the read of a file and its
// write.

const decoder = new TextDecoder("utf-8", { fatal: true });

const TEXT = new Set([".json", ".jsonl", ".txt", ".yml", ".md", ".log"]);

function textFiles(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return textFiles(full);
    return entry.isFile() && TEXT.has(path.extname(entry.name)) ? [full] : [];
  });
}

/** Rewrites each text file under `dir` that holds a registered secret, with
 * the secret written as its token. */
export function redactWrittenFiles(dir: string): void {
  if (registeredSecrets().length === 0) return;
  for (const file of textFiles(dir)) {
    let text: string;
    try {
      // Fatal decoding: a file that is not UTF-8 would come back with
      // replacement characters the program never wrote.
      text = decoder.decode(readFileSync(file));
    } catch {
      continue;
    }
    const redacted = redactString(text, []);
    if (redacted !== text) writeFileSync(file, redacted);
  }
}
