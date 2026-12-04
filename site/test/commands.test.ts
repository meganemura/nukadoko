import assert from "node:assert/strict";
import { test } from "node:test";
import { commandProblems, tableFlags } from "../scripts/check-commands.ts";

const table = {
  commands: {
    run: { ruby: ["--json", "--tag"], typescript: ["--json", "--tag"] },
    steps: { ruby: ["--json"], typescript: ["--json"] },
    describe: { ruby: [], typescript: [] },
    sig: { ruby: [], typescript: null },
  },
};

const doc = (runRows: string[]) =>
  [
    "# Commands",
    "## nuka run",
    "| Flag | Meaning |",
    "| --- | --- |",
    ...runRows,
    "```text",
    "| --order | not a table row, inside a fence |",
    "```",
    "## nuka steps and nuka describe",
    "| `--json` | print JSON |",
    "## nuka sig",
    "It has no flags.",
  ].join("\n");

test("a section whose table lists every flag of both engines has no problem", () => {
  assert.deepEqual(commandProblems(doc(["| `--json` | JSON |", "| `--tag <expression>` | select |"]), table), []);
});

test("a flag missing from the table, and one no engine has, are both named", () => {
  assert.deepEqual(commandProblems(doc(["| `--json` | JSON |", "| `--repeat` | again |"]), table), [
    'nuka run: --tag is in docs/engines.json but in no table row of "nuka run"',
    'nuka run: --repeat is in a table row of "nuka run" but no engine\'s help lists it',
  ]);
});

test("a command with no section is named", () => {
  const text = doc(["| `--json` | JSON |", "| `--tag` | select |"]).replace("## nuka sig", "## nuka signatures");
  assert.deepEqual(commandProblems(text, table), ["no \"## \" section names nuka sig"]);
});

test("only the first cell of a row outside a fence counts", () => {
  assert.deepEqual([...tableFlags(["| `--a` | see --b |", "```", "| --c |", "```", "--d in a sentence"])], ["--a"]);
});
