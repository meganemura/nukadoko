import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { describe, expect, it } from "vitest";
import { readCount } from "../src/cli/option-defaults.js";
import { runCli } from "../src/cli/run-cli.js";
import { createCaptureSink, fixture, withoutNoConfigLine } from "./helpers/fixtures.js";

// Responsibility: the count flags of `nuka run` (`--repeat`,
// `--concurrency`, `--proof-runs`) as the command line gives them: which
// text names a count, and that a refusal quotes back the text itself, so
// a reader sees their own value and not what a parser made of it.

const COUNT_FLAGS = ["--repeat", "--concurrency", "--proof-runs"] as const;

describe("readCount", () => {
  it("reads every whole number of 1 or more, as text and as a number", () =>
    hegel.test((tc) => {
      const count = tc.draw(gs.integers({ minValue: 1, maxValue: 1_000_000 }));
      const sign = tc.draw(gs.sampledFrom(["", "+"] as const));
      expect(readCount(`${sign}${count}`)).toBe(count);
      expect(readCount(count)).toBe(count);
    }));

  it("reads a count or nothing, never a fraction and never a number below 1", () =>
    hegel.test((tc) => {
      const text = tc.draw(gs.text({ alphabet: "012.e+- x", maxSize: 8 }));
      const count = readCount(text);
      if (count === undefined) return;
      expect(Number.isInteger(count)).toBe(true);
      expect(count).toBeGreaterThanOrEqual(1);
      // The text names that count and nothing else, so the number a
      // refusal would have quoted back and the number the run uses agree.
      expect(readCount(String(count))).toBe(count);
    }));

  it("reads nothing from a value that is no whole number of 1 or more", () => {
    expect(["x", "0", "-2", "1.5", "2abc", "1e3", "", " ", "NaN"].map((value) => readCount(value))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect([readCount(Number.NaN), readCount(0), readCount(2.5)]).toEqual([undefined, undefined, undefined]);
  });
});

describe("a count flag of nuka run quotes the value it was given", () => {
  for (const flag of COUNT_FLAGS) {
    for (const value of ["x", "0", "1.5", "two"]) {
      it(`refuses ${flag} ${value}, and runs nothing`, async () => {
        const stdout = createCaptureSink();
        const stderr = createCaptureSink();

        // No target: the value is refused in the run's setup phase,
        // before anything reads a feature file.
        const exitCode = await runCli(["run", flag, value], {
          rootDir: fixture("basic-project"),
          stdout,
          stderr,
        });

        expect(exitCode).toBe(2);
        expect(stdout.text()).toBe("");
        expect(withoutNoConfigLine(stderr.text())).toBe(
          `refused\tinvalid-value\t-\t${flag} must be a whole number of 1 or more (got ${value}).\n` +
            "  fix: Correct the flag's value as the message says.\n  do: nuka run --help\n",
        );
      });
    }
  }
});
