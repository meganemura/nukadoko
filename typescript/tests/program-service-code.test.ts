import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { layerProgram, programSchema } from "../src/config/program-schema.js";
import { serviceCode, serviceDirectory } from "../src/program/service-code.js";
import { missingServiceRoots, serviceRootRefusal } from "../src/program/world.js";

// Responsibility: where a service's code is (src/program/service-code.ts)
// and the roots a world needs before it builds (src/program/world.ts): a
// directory inside the repository is a directory of the tree, one outside
// it a checkout, and a root that names no directory refuses the world.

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

  it("knows nothing of a service with external: true, which runs at the tree's root", () => {
    expect(serviceCode(null, "/work/repo", "/work/repo")).toEqual({ kind: "external" });
    expect(serviceDirectory({ kind: "external" }, "/work/repo")).toBe("/work/repo");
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

  it("refuses a world whose service runs in no directory, before anything builds", () => {
    const worlds = [{ name: "default", recipe: layerProgram(program, undefined) }];
    expect(missingServiceRoots(worlds, treeRoot)).toEqual([{ world: "default", service: "shop", root: "../shop-checkout" }]);
    expect(serviceRootRefusal(worlds, treeRoot, "nukadoko.config.ts")).toEqual({
      message: "world default: service shop runs in ../shop-checkout, which is no directory; nothing ran",
      fix: "Check out service shop's code at ../shop-checkout, or point its root in nukadoko.config.ts at the directory that holds it.",
    });
  });

  it("needs no checkout in an environment that reaches the service at a url", () => {
    expect(missingServiceRoots([{ name: "staging", recipe: layerProgram(program, program.environments!.staging) }], treeRoot)).toEqual([]);
  });
});
