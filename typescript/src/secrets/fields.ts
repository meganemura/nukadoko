import type { SecretEntry } from "./types.js";

// Responsibility: find the values of the body fields `secrets.redactFields`
// names (docs/spec.md "Environments and secrets"), in the text of one HTTP
// request or response body. Pure: the caller decides which bodies to read
// and adds what this returns to the run's list (registered.ts).
//
// Only parsed keys count, never a pattern over the raw text. A pattern
// such as `"access_token":"..."` misses the same field written with other
// spacing or escapes, and matches the words inside an unrelated string; a
// parser reads the field the program meant. The body is read as JSON
// first, at any depth, inside arrays too. When it is not JSON and has the
// shape of application/x-www-form-urlencoded text (no white space, each
// part a `name=value` pair), its parameters are read instead. A body with
// neither shape gives nothing: a field name found in prose is not a field.
//
// Only a string value is taken. A number or a boolean in a named field is
// not a credential any spelling of which a record carries as text, and an
// object under the name is walked like the rest of the body, so a field
// named inside it is still found.
//
// The entry's name is `field:<name>`, so its token reads
// `{{secret.field:access_token}}`: the same `{{secret.` form every other
// redaction has, with a name no env key and no `secret()` name can spell
// (neither holds a colon), so a reader can tell which config line made it.

/** The name a field's value is redacted under. */
export function fieldSecretName(field: string): string {
  return `field:${field}`;
}

const FORM = /^[^\s=&]+=[^\s&]*(?:&[^\s=&]+=[^\s&]*)*$/;

function fromJson(value: unknown, fields: ReadonlySet<string>, found: SecretEntry[]): void {
  if (Array.isArray(value)) {
    for (const item of value) fromJson(item, fields, found);
    return;
  }
  if (value === null || typeof value !== "object") return;
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if (fields.has(key) && typeof inner === "string") found.push({ name: fieldSecretName(key), value: inner });
    else fromJson(inner, fields, found);
  }
}

/** The value of every field of `body` that `fields` names, as JSON keys or
 * form parameters, in the order they occur. */
export function fieldSecrets(body: string, fields: readonly string[]): SecretEntry[] {
  if (fields.length === 0) return [];
  const named = new Set(fields);
  const found: SecretEntry[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    if (!FORM.test(body)) return [];
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(body);
    } catch {
      return [];
    }
    for (const [key, value] of params) if (named.has(key)) found.push({ name: fieldSecretName(key), value });
    return found;
  }
  fromJson(parsed, named, found);
  return found;
}
