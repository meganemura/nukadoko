// The summary.md a run wrote, with what differs between two runs of the
// same project written as placeholders: ids, times, how long the run
// took, the version that wrote it, the browser's version, and how late a
// capture of a page was taken, which depends on the machine.
import { readFileSync } from "node:fs";
import path from "node:path";

export function steadySummary(dir: string, runDir: string): string {
  return readFileSync(path.join(dir, runDir, "summary.md"), "utf8")
    .replace(/\b(run|step)-\d{8}-\d{6}-[a-z0-9]{4}\b/g, "$1-<id>")
    .replace(/- started \S+, finished \S+ \([^)]*\)/g, "- started <time>, finished <time> (<duration>)")
    .replace(/^- nukadoko: .*$/m, "- nukadoko: <version>")
    .replace(/^- browser: chromium \S+$/m, "- browser: chromium <version>")
    .replace(/ \(taken \d+ ms after the reading\)/g, "")
    .replace(/`[0-9a-f]{7}`/g, "`<commit>`")
    .replace(/nukadoko\.(program|config)\.(ts|rb)/g, "nukadoko.$1.*")
    .trimEnd();
}
