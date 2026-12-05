import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { describe, expect, it } from "vitest";
import { frozenSetupResult, notJsonAt, setupResultProblem } from "../src/program/setup-result.js";
import type { JsonValue } from "../src/record/types.js";

// Responsibility: what a system's `setup` may give back
// (src/program/setup-result.ts). The value has to cross to a
// `--concurrency` worker as JSON and into run.json, so the check accepts
// exactly what JSON carries, and names the path of the first part it does
// not: a round trip would say only that the two values differ.

/** Values JSON carries, one of which every generated leaf is. */
const LEAVES: readonly JsonValue[] = [null, true, false, 0, -1, 1.5, 1e21, "", "x", "a b"];

/** Values JSON does not carry, each planted as one leaf of an otherwise
 * JSON value: a number with no JSON form, a value that is absent rather
 * than null, and objects whose prototype is their own. */
const NOT_JSON: readonly unknown[] = [Number.NaN, Number.POSITIVE_INFINITY, undefined, () => 1, new Date(0), new Map([["a", 1]]), new Set([1]), Symbol("s"), 10n];

/** A place in a built value, with the path `notJsonAt` would give for it
 * and the write that puts another value there. */
interface Slot {
  readonly path: string;
  readonly place: (value: unknown) => void;
}

const KEYS = ["tenant", "customer", "a b", "$id"] as const;

/** A path step as src/program/setup-result.ts writes it: a plain name
 * reads as `.name`, and anything else as `["a b"]`. */
function keyStep(key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;
}

function build(tc: hegel.TestCase, depth: number): { value: JsonValue; slots: readonly Slot[] } {
  if (depth === 0 || tc.draw(gs.integers({ minValue: 0, maxValue: 2 })) === 0) {
    return { value: tc.draw(gs.sampledFrom(LEAVES)), slots: [] };
  }
  const size = tc.draw(gs.integers({ minValue: 1, maxValue: 3 }));
  if (tc.draw(gs.booleans())) {
    const array: JsonValue[] = [];
    const slots: Slot[] = [];
    for (let index = 0; index < size; index += 1) {
      const child = build(tc, depth - 1);
      array.push(child.value);
      const at = `[${index}]`;
      slots.push({ path: at, place: (value) => void (array[index] = value as JsonValue) });
      for (const slot of child.slots) slots.push({ path: `${at}${slot.path}`, place: slot.place });
    }
    return { value: array, slots };
  }
  const object: Record<string, JsonValue> = {};
  const slots: Slot[] = [];
  const from = tc.draw(gs.integers({ minValue: 0, maxValue: KEYS.length - size }));
  for (const key of KEYS.slice(from, from + size)) {
    const child = build(tc, depth - 1);
    object[key] = child.value;
    const at = keyStep(key);
    slots.push({ path: at, place: (value) => void (object[key] = value as JsonValue) });
    for (const slot of child.slots) slots.push({ path: `${at}${slot.path}`, place: slot.place });
  }
  return { value: object, slots };
}

describe("notJsonAt", () => {
  it("accepts every value JSON carries, and such a value round-trips unchanged", () =>
    hegel.test((tc) => {
      const { value } = build(tc, tc.draw(gs.integers({ minValue: 0, maxValue: 3 })));
      expect(notJsonAt(value)).toBeUndefined();
      expect(setupResultProblem(value)).toBeUndefined();
      expect(JSON.parse(JSON.stringify(value))).toEqual(value);
    }));

  it("names the path of the one part JSON does not carry, wherever it sits", () =>
    hegel.test((tc) => {
      const { value, slots } = build(tc, tc.draw(gs.integers({ minValue: 1, maxValue: 3 })));
      if (slots.length === 0) return;
      const slot = slots[tc.draw(gs.integers({ minValue: 0, maxValue: slots.length - 1 }))]!;
      slot.place(tc.draw(gs.sampledFrom(NOT_JSON)));
      expect(notJsonAt(value)).toBe(slot.path);
      expect(setupResultProblem(value)).toBe(`setup returned a value that is not JSON at ${slot.path}`);
    }));

  it("names the top level for a value that is not JSON itself", () => {
    for (const value of NOT_JSON) {
      expect(notJsonAt(value)).toBe("");
      expect(setupResultProblem(value)).toBe("setup returned a value that is not JSON at its top level");
    }
  });

  it("names the part that closes a loop rather than walking it forever", () => {
    const value: Record<string, unknown> = { tenant: "t-1" };
    value.self = value;
    expect(setupResultProblem(value)).toBe("setup returned a value that is not JSON at .self");
    const array: unknown[] = ["t-1"];
    array.push([array]);
    expect(setupResultProblem(array)).toBe("setup returned a value that is not JSON at [1][0]");
  });
});

describe("frozenSetupResult", () => {
  it("keeps the value and holds nothing the setup can still write into", () =>
    hegel.test((tc) => {
      const { value, slots } = build(tc, tc.draw(gs.integers({ minValue: 1, maxValue: 3 })));
      const frozen = frozenSetupResult(value);
      expect(frozen).toEqual(value);
      if (slots.length === 0) return;
      const slot = slots[tc.draw(gs.integers({ minValue: 0, maxValue: slots.length - 1 }))]!;
      slot.place("written after the setup returned");
      expect(frozen).not.toEqual(value);
    }));
});
