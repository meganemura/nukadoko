import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { layerProgram, programSchema } from "../src/config/program-schema.js";
import { checkoutStateOf } from "../src/program/checkout-state.js";
import { serviceCode, serviceDirectory } from "../src/program/service-code.js";
import { missingServiceRoots, serviceRootRefusal } from "../src/program/system.js";

// Responsibility: where a service's code is (src/program/service-code.ts)
// and the roots a system needs before it builds (src/program/system.ts): a
// directory inside the repository is a directory of the tree, one outside
// it a checkout, and a root that names no directory refuses the system.

const segment = gs.sampledFrom(["..", "apps", "shop", ".", "billing"]);

describe("serviceCode", () => {
  it("is a tree directory exactly when the root resolves inside the repository, and both kinds run where the root says", () =>
    hegel.test((tc) => {
      const repository = "/work/repo";
      const treeRoot = path.join(repository, ...tc.draw(gs.arrays(gs.sampledFrom(["packages", "billing"]), { maxSize: 2 })));
      const relative = tc.draw(gs.arrays(segment, { minSize: 1, maxSize: 4 })).join("/");
      const root = tc.draw(gs.booleans()) ? relative : path.join("/work", relative);
      const code = serviceCode(root, treeRoot, repository);
      const absolute = path.resolve(treeRoot, root);
      const inside = absolute === repository || absolute.startsWith(`${repository}/`);
      expect(code.kind).toBe(inside ? "tree" : "checkout");
      expect(serviceDirectory(code, treeRoot)).toBe(absolute);
      if (code.kind === "tree") expect(code.path).toBe(path.relative(treeRoot, absolute) || ".");
    }));

  it("reads a root in head's terms for every tree: a checkout is head's directory, and a tree directory keeps its place in the tree", () =>
    hegel.test((tc) => {
      const repository = "/work/repo";
      const headRoot = path.join(repository, ...tc.draw(gs.arrays(gs.sampledFrom(["packages", "billing"]), { maxSize: 2 })));
      // A base or old tree, laid out under the run's directory with the
      // project at the same place below its top as head's.
      const treeTop = path.join(headRoot, ".nukadoko", "runs", "r1", "trees", tc.draw(gs.sampledFrom(["base", "old"])));
      const treeRoot = path.join(treeTop, path.relative(repository, headRoot));
      const relative = tc.draw(gs.arrays(segment, { minSize: 1, maxSize: 4 })).join("/");
      const root = tc.draw(gs.booleans()) ? relative : path.join("/work", relative);
      const code = serviceCode(root, headRoot, repository);
      const inHead = path.resolve(headRoot, root);
      if (code.kind === "checkout") expect(serviceDirectory(code, treeRoot)).toBe(inHead);
      else expect(serviceDirectory(code, treeRoot)).toBe(path.join(treeTop, path.relative(repository, inHead)));
    }));

  it("knows nothing of a service with external: true, which runs at the tree's root", () => {
    expect(serviceCode(null, "/work/repo", "/work/repo")).toEqual({ kind: "external" });
    expect(serviceDirectory({ kind: "external" }, "/work/repo")).toBe("/work/repo");
  });
});

describe("checkoutStateOf", () => {
  it("names the commit git's status header names, and is dirty exactly when a line other than a header follows", () =>
    hegel.test((tc) => {
      const oid = tc.draw(gs.sampledFrom(["9f2c1e0a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e", "0123456789abcdef0123456789abcdef01234567"]));
      const headers = [`# branch.oid ${oid}`, "# branch.head main", ...tc.draw(gs.arrays(gs.sampledFrom(["# branch.upstream origin/main", "# branch.ab +0 -0"]), { maxSize: 2 }))];
      const changes = tc.draw(gs.arrays(gs.sampledFrom(["? notes.txt", "1 .M N... 100644 100644 100644 a b src/x.ts", "u UU N... 1 2 3 4 a b c x"]), { maxSize: 3 }));
      const lines = tc.draw(gs.booleans()) ? [...headers, ...changes] : [...changes, ...headers];
      expect(checkoutStateOf(`${lines.join("\n")}\n`)).toEqual({ commit: oid, dirty: changes.length > 0 });
    }));

  it("knows no commit before the first one, nor whether such a checkout is dirty", () => {
    expect(checkoutStateOf("# branch.oid (initial)\n# branch.head main\n? a.txt\n")).toEqual({ commit: null, dirty: null });
    expect(checkoutStateOf("")).toEqual({ commit: null, dirty: null });
  });
});

describe("a service's root", () => {
  let treeRoot: string;

  beforeEach(() => {
    treeRoot = mkdtempSync(path.join(tmpdir(), "nukadoko-roots-"));
    mkdirSync(path.join(treeRoot, "billing"));
  });

  afterEach(() => {
    rmSync(treeRoot, { recursive: true, force: true });
  });

  const program = programSchema.parse({
    primary: "billing",
    services: { billing: { root: "billing", serve: { command: "x" } }, shop: { root: "../shop-checkout", serve: { command: "y" } } },
    environments: { staging: { services: { shop: { url: "https://shop.example" } } } },
  });

  it("refuses a system whose service runs in no directory, before anything builds", () => {
    const systems = [{ name: "default", recipe: layerProgram(program, undefined) }];
    expect(missingServiceRoots(systems, treeRoot)).toEqual([{ system: "default", service: "shop", root: "../shop-checkout" }]);
    expect(serviceRootRefusal(systems, treeRoot, "nukadoko.config.ts")).toEqual({
      message: "system default: service shop runs in ../shop-checkout, which is no directory; nothing ran",
      fix: "Check out service shop's code at ../shop-checkout, or point its root in nukadoko.config.ts at the directory that holds it.",
    });
  });

  it("needs no checkout in an environment that reaches the service at a url", () => {
    expect(missingServiceRoots([{ name: "staging", recipe: layerProgram(program, program.environments!.staging) }], treeRoot)).toEqual([]);
  });
});
