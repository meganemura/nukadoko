// Holds docs/commands.md and its Japanese pair to docs/engines.json: each command the
// JSON names has a `## ` section whose heading names it (`nuka steps and nuka describe`
// names two), and the flags in the first column of that section's tables are exactly the
// flags either engine's help lists. engines.json is held to each engine's `--help` by
// conformance/engine/features/engines.feature, so help, JSON, and page stay one chain.
// It reads tables only: a flag named in a sentence or an example is not a documented flag.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "./document.ts";
import type { EnginesTable } from "./engines-table.ts";

const repoDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** The flags in the first cell of each table row of a section, outside code fences. */
export function tableFlags(lines: string[]): Set<string> {
  const flags = new Set<string>();
  let fence: string | undefined;
  for (const line of lines) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence === undefined && marker) fence = marker;
    else if (fence !== undefined) {
      if (marker && marker[0] === fence[0] && line.trim().length === marker.length) fence = undefined;
    } else if (/^\s*\|/.test(line)) {
      const first = line.trim().slice(1).split("|")[0] ?? "";
      for (const m of first.matchAll(/--[a-z][a-z0-9-]*/g)) flags.add(m[0]);
    }
  }
  return flags;
}

/**
 * Flags of subcommands. docs/engines.json reads `nuka <command> --help`, which for
 * `nuka step` names wait, next, and stop but not their flags, so the page's table lists
 * flags the JSON cannot hold.
 */
const subcommandFlags: Record<string, string[]> = { step: ["--walk", "--timeout", "--json"] };

/** What is wrong with one commands document, as one line per problem. */
export function commandProblems(text: string, table: EnginesTable): string[] {
  const doc = parseDocument(text);
  const problems: string[] = [];
  for (const command of Object.keys(table.commands)) {
    const named = new RegExp(`\`?nuka ${command}\`?(?![a-z-])`);
    const section = doc.sections.find((s) => named.test(s.heading));
    if (!section) {
      problems.push(`no "## " section names nuka ${command}`);
      continue;
    }
    // A section shared by several commands documents the flags of all of them.
    const sharing = Object.entries(table.commands).filter(([other]) => new RegExp(`\`?nuka ${other}\`?(?![a-z-])`).test(section.heading));
    const expected = new Set(sharing.flatMap(([name, e]) => [...(e.ruby ?? []), ...(e.typescript ?? []), ...(subcommandFlags[name] ?? [])]));
    const documented = tableFlags(section.lines);
    for (const flag of expected) if (!documented.has(flag)) problems.push(`nuka ${command}: ${flag} is in docs/engines.json but in no table row of "${section.heading}"`);
    for (const flag of documented) if (!expected.has(flag)) problems.push(`nuka ${command}: ${flag} is in a table row of "${section.heading}" but no engine's help lists it`);
  }
  return [...new Set(problems)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const table = JSON.parse(readFileSync(join(repoDir, "docs/engines.json"), "utf8")) as EnginesTable;
  let failed = false;
  for (const file of ["docs/commands.md", "docs/commands.ja.md"]) {
    for (const problem of commandProblems(readFileSync(join(repoDir, file), "utf8"), table)) {
      console.error(`${file}: ${problem}`);
      failed = true;
    }
  }
  if (failed) {
    console.error("  do: make each command's flag table list exactly the flags docs/engines.json names for it");
    process.exit(1);
  }
  console.log("check-commands: docs/commands.md and docs/commands.ja.md match docs/engines.json");
}
