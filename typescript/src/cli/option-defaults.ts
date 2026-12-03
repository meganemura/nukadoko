// Responsibility: the values and sentences a command's option table uses
// (in --help or in its own argv check) and its handler also enforces. They
// live apart from the handlers because run-cli.ts builds every option table
// eagerly but loads a handler's module only when that command runs, so
// `nuka --help` must reach these without loading a command's engine.

/** A step name, which `nuka scaffold` also uses as the file name. */
export const VALID_STEP_NAME = /^[a-z0-9-]+$/;

/** The next command for a `nuka do` whose `--args` is missing or is not
 * JSON: `nuka describe` prints the args schema the caller has to fill. A
 * name outside VALID_STEP_NAME would need shell quoting to be copied, so it
 * gets `fallback` instead. */
export function describeArgsCommand(name: string, fallback: string): string {
  return VALID_STEP_NAME.test(name) ? `nuka describe ${name}` : fallback;
}

/** Why a step name ended up as `--command`'s value. The parser's check says
 * it when no name is left for the positional; scaffold says it when the
 * value is not a file. */
export function commandTookTheName(value: string): string {
  return `--command before the name takes the next word as its value (${JSON.stringify(value)} here); write the name first, or give --command a value`;
}

/** Digits, with a sign a shell may carry in, and nothing else: what the
 * count flags below read as a number. `1.5` and `1e3` are left to the
 * refusal, which quotes them back, rather than rounded or read as 1000. */
const WHOLE_NUMBER = /^[+-]?\d+$/;

/**
 * The count `--repeat`, `--concurrency`, or `--proof-runs` names, or
 * `undefined` for a value that is not a whole number of 1 or more, which
 * the handler refuses by quoting the value back.
 *
 * The flags take a string so that a refusal can quote what was typed:
 * yargs' own `type: "number"` reads a word as `NaN`, and `(got NaN)`
 * tells a reader nothing about their own command line. Pure.
 */
export function readCount(value: number | string): number | undefined {
  const number = typeof value === "number" ? value : WHOLE_NUMBER.test(value.trim()) ? Number(value.trim()) : Number.NaN;
  return Number.isInteger(number) && number >= 1 ? number : undefined;
}
