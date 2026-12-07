import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { describe, expect, it } from "vitest";
import { fieldSecretName, fieldSecrets } from "../src/secrets/fields.js";
import { redact } from "../src/secrets/redact.js";

// Responsibility: the matcher behind `secrets.redactFields`
// (src/secrets/fields.ts). Whatever shape a JSON body has, a named key's
// string value is found at any depth and, once redacted, is gone from the
// body; every other key and value comes through as it was.

const NAMED = ["access_token", "refresh_token"] as const;
const OTHER = ["id", "name", "token_type", "data"] as const;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

type Draw = <T>(generator: gs.Generator<T>) => T;

/** A JSON value up to `depth` levels deep, whose named keys hold strings
 * pushed onto `secrets` (or an array) and whose other strings come from an
 * alphabet no secret uses, so a test can tell the two apart. */
function drawJson(draw: Draw, depth: number, secrets: string[]): Json {
  const kind = draw(gs.integers({ minValue: 0, maxValue: depth > 0 ? 5 : 3 }));
  if (kind === 0) return draw(gs.text({ alphabet: "abc xyz", maxSize: 6 }));
  if (kind === 1) return draw(gs.integers({ minValue: -5, maxValue: 5 }));
  if (kind === 2) return draw(gs.booleans());
  if (kind === 3) return null;
  if (kind === 4) {
    const length = draw(gs.integers({ minValue: 0, maxValue: 3 }));
    return Array.from({ length }, () => drawJson(draw, depth - 1, secrets));
  }
  const object: { [key: string]: Json } = {};
  const keys = draw(gs.arrays(gs.sampledFrom([...NAMED, ...OTHER]), { maxSize: 4 }));
  for (const key of keys) {
    if ((NAMED as readonly string[]).includes(key) && draw(gs.booleans())) {
      // One alphabet per key: a value two keys share is written with the
      // alphabetically first key's token (redact.ts), which this test does
      // not mean to check.
      const value = draw(gs.text({ alphabet: key === "access_token" ? "QRS" : "TUV", minSize: 4, maxSize: 10 }));
      secrets.push(value);
      object[key] = value;
    } else if ((NAMED as readonly string[]).includes(key)) {
      // A named key that holds no secret holds a container, which the
      // matcher walks: a short string there is not a token to redact.
      object[key] = [drawJson(draw, depth - 1, secrets)];
    } else {
      object[key] = drawJson(draw, depth - 1, secrets);
    }
  }
  return object;
}

/** Every string a named key holds, as `fieldSecrets` should find them. */
function namedStrings(value: Json, found: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((item) => namedStrings(item, found));
  else if (value !== null && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      if ((NAMED as readonly string[]).includes(key) && typeof inner === "string") found.push(inner);
      else namedStrings(inner, found);
    }
  }
  return found;
}

describe("fieldSecrets", () => {
  it("finds a named key's string value at any depth of any JSON body, and redaction removes it", () =>
    hegel.test((tc) => {
      const draw: Draw = (generator) => tc.draw(generator);
      const secrets: string[] = [];
      const body = drawJson(draw, 3, secrets);
      const text = JSON.stringify(body);
      const found = fieldSecrets(text, [...NAMED]);
      expect(found.map((entry) => entry.value).sort()).toEqual(namedStrings(body).sort());
      for (const entry of found) expect(entry.name.startsWith("field:")).toBe(true);
      const redacted = redact(text, found) as string;
      for (const value of secrets) expect(redacted).not.toContain(value);
      // Every other key and value is untouched: with the secrets written as
      // their tokens, the body parses to the same shape.
      const restored = (JSON.parse(redacted) as Json);
      const replaced = JSON.parse(JSON.stringify(body), (key, value: unknown) =>
        (NAMED as readonly string[]).includes(key) && typeof value === "string" ? `{{secret.${fieldSecretName(key)}}}` : value,
      ) as Json;
      expect(restored).toEqual(replaced);
    }));

  it("names only the keys the list names", () =>
    hegel.test((tc) => {
      const draw: Draw = (generator) => tc.draw(generator);
      const body = drawJson(draw, 3, []);
      const listed = tc.draw(gs.arrays(gs.sampledFrom([...NAMED, ...OTHER]), { maxSize: 3 }));
      for (const entry of fieldSecrets(JSON.stringify(body), listed)) expect(listed.map(fieldSecretName)).toContain(entry.name);
    }));

  it("reads a form body's named parameters and leaves the others", () =>
    hegel.test((tc) => {
      const pairs = tc.draw(
        gs.arrays(gs.tuples(gs.sampledFrom([...NAMED, ...OTHER]), gs.text({ alphabet: "QRSTUV +&=", minSize: 4, maxSize: 10 })), { minSize: 1, maxSize: 5 }),
      );
      const text = new URLSearchParams(pairs).toString();
      const expected = pairs.filter(([key]) => (NAMED as readonly string[]).includes(key)).map(([key, value]) => ({ name: fieldSecretName(key), value }));
      expect(fieldSecrets(text, [...NAMED])).toEqual(expected);
    }));

  it("reads nothing from text that is neither JSON nor a form", () => {
    expect(fieldSecrets("access_token is QRSTUVQR", ["access_token"])).toEqual([]);
    expect(fieldSecrets('{"access_token": "QRST', ["access_token"])).toEqual([]);
  });
});
