import { statSync } from "node:fs";
import path from "node:path";
import { analyzeProject, analyzeRunSelection } from "../check/analyze.js";
import { checkCodeInfo, isCheckCode, listCheckCodes } from "../check/codes.js";
import type { CheckFinding, CheckIssue, CheckReport } from "../check/types.js";
import { loadConfig } from "../config/load-config.js";
import { describeFailedFeatureRead, type FeatureArgCommand } from "../feature/feature-arg-read.js";
import { readFeaturesForCheck, resolveFeatureTargets } from "../run/select-pickles.js";
import { listRunCodes } from "../finding/run-codes.js";
import { shellWord } from "../shell/shell-word.js";
import {
  type Finding,
  type FindingText,
  type Severity,
  formatFinding,
  formatFindingText,
  toText,
  whereOf,
} from "../finding/finding.js";
import { listRefusalCodes } from "./refusal-codes.js";
import { RefusalError, formatEnvelope, refuse, restated } from "./refusal.js";
import type { WritableSink } from "../sink/writable-sink.js";

// Responsibility: `nuka check`'s actual work, kept out of run-cli.ts so
// it's unit-testable without going through yargs
// (same split as cli/do.ts, cli/init.ts, cli/scaffold.ts). The report itself
// — human-readable lines or `--json` — is stdout-only; a failure to even
// produce a report (config/discovery error) is a refusal (cli/refusal.ts):
// `{ error, do }` on stdout under `--json`, the message and a `do:` line on
// stderr otherwise.
// Exit code is "1 or more errors, or a `--fail-on` code the report
// contains" (docs/spec.md "CLI summary": warnings and notes alone are exit
// 0). A project carries notes by design, so `--fail-on` is how a job
// chooses which of them gate; the finding keeps its severity, since what
// changed is the project's policy, not the finding.
//
// `targets` select files the way `nuka run`'s do (src/run/select-pickles.ts:
// files, and directories walked for .feature files), so
// the errors `nuka run` prints before executing are this report's errors
// for the same targets. No target keeps the project-wide walk
// (featuresDir and additionalFeatureDirs), which is wider than a
// bare `nuka run`'s featuresDir. `:line` is refused: check analyzes whole
// files, and a narrowed file would hide findings in its other scenarios.
// A file that does not parse stays a `feature-parse-error` finding here,
// where `nuka run` refuses it, so one broken file does not hide the
// findings in the rest of a directory.
//
// `codes` answers a different question than everything else in this file:
// not "what is wrong with this project" (`analyzeProject`'s own report) but
// "what could `nuka check` ever report" — the catalog src/check/codes.ts
// keeps in sync with the checker at compile time. It short-circuits before
// `analyzeProject` runs at all, on purpose: the catalog holds even for a
// project whose config or discovery is currently broken, which is exactly
// the state a reader reaching for this flag is often in. `targets` are
// silently ignored when `codes` is set, the same way `--help` ignores every
// other flag.

export interface RunCheckOptions {
  rootDir: string;
  json: boolean;
  codes?: boolean;
  /** Feature files or directories; empty checks the whole project. */
  targets?: readonly string[];
  /** `--fail-on`: codes whose presence turns the exit code to 1. Empty by
   * default, so a note stays a note. */
  failOn?: readonly string[];
  /** `--env`: the environments a `nuka run` with the same names selects.
   * Their systems are the ones whose placeholders are checked, and the
   * condition tags are read against them. Empty means the ones a run with
   * no `--env` selects. */
  envs?: readonly string[];
  /** Findings the invocation raised before the command ran, such as a
   * missing config file, which `--json` carries in the envelope. */
  notices?: readonly Finding[];
  stdout: WritableSink;
  stderr: WritableSink;
}

// The codes whose identical messages fold into one group: a step file that
// did not import, and one that did not import because a Playwright package
// is missing (one message for every such file, so one install line).
const FOLDED_CODES: ReadonlySet<string> = new Set(["step-file-import-failed", "playwright-missing"]);

// A bound step that needs Playwright names its own line in its message, so
// those findings fold by their install command instead: a suite with 18
// such steps has one thing to do, and printing it 18 times hides that.
function stepNeedsPlaywright(issue: CheckFinding): boolean {
  return issue.code === "playwright-missing" && issue.step !== undefined && issue.do !== undefined;
}

function foldKey(issue: CheckFinding): string {
  return stepNeedsPlaywright(issue) ? `${issue.code}\u0000do\u0000${issue.do}` : `${issue.code}\u0000${issue.message}`;
}

// The part of a bound step's message before " needs ": what needs
// Playwright, and on which line of the scenario.
function neededBy(issue: CheckFinding): string {
  const at = issue.message.indexOf(" needs ");
  return at === -1 ? issue.message : issue.message.slice(0, at);
}

// Groups the import-failure findings by exact message, for the text form
// only: `--json` keeps one finding per file. Node's ESM loader caches a
// module that fails to import and rethrows the identical error to every
// importer, so an identical message across files is the one thing this can
// say for certain about them; which file failed first is not, so the group
// names no file as the cause. File lists are sorted so the same broken
// suite prints the same text on every run.
function groupImportFailuresByMessage(errors: readonly CheckIssue[]): ReadonlyMap<string, string[]> {
  const byMessage = new Map<string, string[]>();
  for (const issue of errors) {
    if (!FOLDED_CODES.has(issue.code)) {
      continue;
    }
    const files = byMessage.get(foldKey(issue)) ?? [];
    if (stepNeedsPlaywright(issue)) {
      files.push(`${whereOf(issue)} ${neededBy(issue)}`);
    } else if (issue.file !== undefined) {
      files.push(issue.file);
    }
    byMessage.set(foldKey(issue), files);
  }
  for (const files of byMessage.values()) {
    files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
  return byMessage;
}

// One file prints the finding as it is, `line` included. A group of files
// prints the message once, `(N files)` in the location column, and the
// sorted list under it, and never a line: the line belongs to one member,
// and a reader of the group line cannot tell which.
function importFailureGroupText(issue: CheckFinding, files: readonly string[]): FindingText {
  const one = toText(asFinding("error", issue));
  if (stepNeedsPlaywright(issue)) {
    if (files.length <= 1) return one;
    const rest = issue.message.slice(neededBy(issue).length);
    return { ...one, where: `(${files.length} steps)`, message: `${files.length} steps${rest.replace(/^ needs /, " need ")}`, paths: files };
  }
  if (files.length <= 1) return { ...one, where: whereOf({ ...issue, ...(files[0] !== undefined ? { file: files[0] } : {}) }) };
  return { ...one, where: `(${files.length} files)`, paths: files };
}

/** A check finding as the envelope and the text lines carry it. */
export function asFinding(severity: "error" | "warning" | "note", issue: CheckFinding): Finding {
  return { severity, ...issue };
}

/** The findings of a report, errors, then warnings, then notes, each in
 * report order. */
export function reportFindings(report: CheckReport): Finding[] {
  return [
    ...report.errors.map((issue) => asFinding("error", issue)),
    ...report.warnings.map((issue) => asFinding("warning", issue)),
    ...report.notes.map((issue) => asFinding("note", issue)),
  ];
}

/** One `--fail-on` code the report contains, with how many findings carry
 * it. A listed code with no finding is left out, so the list is exactly
 * what turned the exit code to 1. */
export interface FailOnHit {
  readonly code: string;
  readonly count: number;
}

export function failOnHits(report: CheckReport, failOn: readonly string[]): FailOnHit[] {
  const findings = [...report.errors, ...report.warnings, ...report.notes];
  return [...new Set(failOn)].flatMap((code) => {
    const count = findings.filter((issue) => issue.code === code).length;
    return count > 0 ? [{ code, count }] : [];
  });
}

/** One finding per code, in the finding grammar: the code's severity, the
 * code, `-` for the location, its description, and its general fix. One
 * parser reads `--codes` and a report alike. */
export function codeFinding(entry: { code: string; severity: Severity; description: string; fix: string }): Finding {
  return { severity: entry.severity, code: entry.code, message: entry.description, fix: entry.fix };
}

/** Every code `nuka check` and `nuka run` can print: check findings, run
 * findings, and refusals, each with its severity. */
export function listAllCheckCodes(): Finding[] {
  const entries = [
    ...listCheckCodes(),
    ...listRunCodes(),
    ...listRefusalCodes().map((entry) => ({ ...entry, severity: entry.severity ?? ("refused" as const) })),
  ];
  return entries.sort((a, b) => a.code.localeCompare(b.code)).map(codeFinding);
}

function quoted(codes: readonly string[]): string {
  return codes.map((code) => `"${code}"`).join(", ");
}

function failOnRefusal(codes: readonly string[]): string {
  const listed = new Set(listAllCheckCodes().map((entry) => entry.code));
  const elsewhere = codes.filter((code) => listed.has(code));
  const unknown = codes.filter((code) => !listed.has(code));
  const parts = [
    ...(unknown.length > 0 ? [`${quoted(unknown)} ${unknown.length === 1 ? "is not a code" : "are not codes"} nuka check reports`] : []),
    ...(elsewhere.length > 0
      ? [`${quoted(elsewhere)} ${elsewhere.length === 1 ? "is a nuka run or refusal code" : "are nuka run or refusal codes"}, which a check report never contains`]
      : []),
  ];
  return `--fail-on: ${parts.join("; ")}`;
}

export async function runCheck(options: RunCheckOptions): Promise<number> {
  const { rootDir, json, codes, stdout, stderr } = options;
  const targets = options.targets ?? [];
  const failOn = options.failOn ?? [];
  const envs = [...new Set(options.envs ?? [])];
  const notices = options.notices ?? [];
  const sinks = { json, stdout, stderr, command: "check" };

  if (codes) {
    const entries = listAllCheckCodes();
    if (json) {
      stdout.write(formatEnvelope("check", 0, notices, { codes: entries }));
    } else {
      for (const entry of entries) stdout.write(formatFinding(entry));
    }
    return 0;
  }

  // Refused before anything is analyzed: a code the report can never
  // contain would be a gate that never fires, and a job gating on it would
  // read that silence as "nothing to fail on". A run or refusal code is
  // refused too, although `--codes` lists it: a check report never contains
  // one, so the message says so rather than calling a listed code unknown.
  const unknown = failOn.filter((code) => !isCheckCode(code));
  if (unknown.length > 0) {
    return refuse(sinks, failOnRefusal(unknown), "fail-on-unknown-code", { do: "nuka check --codes" }, notices);
  }
  // A check with targets computes no notes (notes are a fact about the
  // whole project), so a note code there is the same gate that never
  // fires.
  const notes = targets.length === 0 ? [] : failOn.filter((code) => isCheckCode(code) && checkCodeInfo(code).severity === "note");
  if (notes.length > 0) {
    const wholeProject = ["nuka", "check", "--fail-on", failOn.join(","), ...envs.flatMap((name) => ["--env", name])].map(shellWord).join(" ");
    return refuse(
      sinks,
      `--fail-on: ${quoted(notes)} ${notes.length === 1 ? "is a note" : "are notes"}, and a nuka check with targets computes no notes, since a note is a fact about the whole project`,
      "fail-on-note-with-targets",
      { do: wholeProject },
      notices,
    );
  }

  let report;
  try {
    report = targets.length === 0 ? await analyzeProject(rootDir, envs) : await analyzeTargets(rootDir, targets, envs);
  } catch (error) {
    return refuse(sinks, error, "unexpected-error", undefined, notices);
  }

  const hits = failOnHits(report, failOn);
  const exitCode = report.errors.length > 0 || hits.length > 0 ? 1 : 0;
  if (json) {
    stdout.write(formatEnvelope("check", exitCode, [...notices, ...reportFindings(report)], { fail_on_hits: hits }));
    return exitCode;
  }
  writeCheckIssueLines(report.errors, report.warnings, stdout, report.notes);
  if (report.errors.length === 0 && report.warnings.length === 0 && report.notes.length === 0) {
    stdout.write("ok: no issues found\n");
  }
  // Said once per code, so the exit code never changes silently.
  for (const hit of hits) {
    stderr.write(`fail-on: ${hit.code} reported ${hit.count} ${hit.count === 1 ? "finding" : "findings"}\n`);
  }
  return exitCode;
}

async function analyzeTargets(rootDir: string, targets: readonly string[], envs: readonly string[]): Promise<CheckReport> {
  const selected = await readCheckTargets(rootDir, targets);
  return analyzeRunSelection(rootDir, selected.features, selected.parseErrors, envs);
}

/** The feature files `nuka check <targets>` reads, and the ones of them
 * that did not parse. `nuka scaffold --feature` selects its file the same
 * way, so it fills the lines this command would report. */
export async function readCheckTargets(
  rootDir: string,
  targets: readonly string[],
  command: FeatureArgCommand = "nuka check",
): Promise<ReturnType<typeof readFeaturesForCheck>> {
  const config = await loadConfig(rootDir);
  // A target that resolves to nothing is named before any selection, so a
  // `:line` suffix reads as refused rather than as a missing file.
  for (const target of targets) {
    const relativePath = path.relative(rootDir, path.resolve(rootDir, target));
    try {
      statSync(path.join(rootDir, relativePath));
    } catch (error) {
      const read = describeFailedFeatureRead(command, rootDir, relativePath, error);
      throw new RefusalError(
        read.kind === "line" ? "line-not-supported" : read.kind === "not-found" ? "target-not-found" : "target-unreadable",
        read.message,
        read.basePath === undefined ? {} : { do: `${command} ${shellWord(read.basePath)}` },
      );
    }
  }
  let selected;
  try {
    const files = resolveFeatureTargets(rootDir, targets);
    selected = readFeaturesForCheck(rootDir, files.map(([relativePath]) => relativePath));
  } catch (error) {
    const message = `${command}: ${error instanceof Error ? error.message : String(error)}`;
    throw restated(error, message, "unexpected-error", command.replace(/^nuka /, ""));
  }
  return selected;
}

/**
 * The human-readable report lines, one per finding. `nuka run` writes the
 * errors it refuses over through this same function, so a finding reads
 * the same whichever command found it.
 */
export function writeCheckIssueLines(
  errors: readonly CheckFinding[],
  warnings: readonly CheckFinding[],
  sink: WritableSink,
  notes: readonly CheckFinding[] = [],
): void {
  const importFailureGroups = groupImportFailuresByMessage(errors);
  // Printed at the position of each message's first occurrence in
  // `errors` (report order is otherwise untouched). A message already
  // printed once is skipped on every later occurrence, since its whole
  // file list already went out with the first.
  const printedImportFailureMessages = new Set<string>();
  for (const issue of errors) {
    if (FOLDED_CODES.has(issue.code)) {
      if (printedImportFailureMessages.has(foldKey(issue))) {
        continue;
      }
      printedImportFailureMessages.add(foldKey(issue));
      const files = importFailureGroups.get(foldKey(issue)) ?? [];
      sink.write(formatFindingText(importFailureGroupText(issue, files)));
      continue;
    }
    sink.write(formatFinding(asFinding("error", issue)));
  }
  for (const issue of warnings) {
    sink.write(formatFinding(asFinding("warning", issue)));
  }
  for (const issue of notes) {
    sink.write(formatFinding(asFinding("note", issue)));
  }
}
