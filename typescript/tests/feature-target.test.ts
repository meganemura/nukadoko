import { expect, it } from "vitest";
import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { parseFeatureTarget } from "../src/run/select-pickles.js";

// A line belongs to the entire path. POSIX permits line breaks within
// one name, and a colon and digits on their own are a name too.
it("reads a final line number only after a nonempty path", () =>
  hegel.test((tc) => {
    const separator = tc.draw(gs.sampledFrom(["\n", "\r", "\u2028", "\u2029", ":"]));
    const path = `features/one${separator}two.feature`;
    const line = tc.draw(gs.integers({ minValue: 1, maxValue: 9999 }));
    expect(parseFeatureTarget(`${path}:${line}`)).toEqual({ relativePath: path, line });
    expect(parseFeatureTarget(`:${line}`)).toEqual({ relativePath: `:${line}`, line: null });
  }));
