import { addRunSecret } from "../secrets/registered.js";
import { MIN_REDACTABLE_LENGTH } from "../secrets/types.js";

// Responsibility: the step-facing way to say "this value is a secret" about
// a value the program issued at run time, such as an OAuth access token or
// the token a tenant-creation response carries (docs/spec.md "Environments
// and secrets"). nukadoko loaded no such value from an env file, so nothing
// else would redact it.
//
// An import, not a `ctx` member: it needs nothing the executor injects into
// one step. It adds to the run's list (src/secrets/registered.ts), which
// every redaction in the process reads, so it also works in a fixture, a
// hook, or a helper a part calls.
//
// Refusals are loud. A name that is not an identifier would make a token a
// reader cannot tell from an env key or a `redactFields` token; a value that
// is not a string is usually a field the response did not have; and a value
// shorter than MIN_REDACTABLE_LENGTH is never redacted anywhere, so
// accepting it would leave the value in every record while the step read as
// if it had been taken care of. The messages never quote the value.

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Registers `value` as a secret named `name` and returns it unchanged.
 * From this call on, the run writes it as `{{secret.NAME}}` on every
 * surface: http.jsonl, record.json, process output, program-log slices,
 * stderr, and screenshot masks. The current step's own files that were
 * written before the call are redacted when its record is written; an
 * earlier step's files are not rewritten.
 *
 * Throws a TypeError for a name that is not an identifier or a value that
 * is not a string, and a RangeError for a value shorter than 4
 * characters, which nukadoko never redacts.
 */
export function secret(name: string, value: string): string {
  if (typeof name !== "string" || !NAME.test(name)) {
    throw new TypeError(`secret: the name must be letters, digits, and underscores, not starting with a digit, and got ${JSON.stringify(String(name))}`);
  }
  if (typeof value !== "string") {
    throw new TypeError(`secret("${name}"): the value must be a string, and got ${value === null ? "null" : typeof value}`);
  }
  if (value.length < MIN_REDACTABLE_LENGTH) {
    throw new RangeError(
      `secret("${name}"): the value is ${value.length} characters long, and nukadoko never redacts a value shorter than ${MIN_REDACTABLE_LENGTH} characters, so it would stay in the records as written`,
    );
  }
  addRunSecret({ name, value });
  return value;
}
