import path from "node:path";
import type { ServiceCode } from "../config/program-schema.js";

// Responsibility: say where a service's code is, from the root its
// program writes, the tree's root, and the repository's (docs/spec.md
// "Services"). A directory inside the repository is part of the tree:
// `nuka run --base` builds it again from the base's tree. A directory
// outside it is a checkout, the same directory whichever tree a system
// runs. Pure: paths in, a code out. Boundary: finding the repository's
// root is the caller's (src/program/system.ts).
//
// Where the code is decides, rather than how the config is written: a
// service the program writes at its top level and one under `services`
// are rebuilt for the base by the same rule.
//
// A root is read from head's project in every tree. The base and the old
// tree sit in the run's own directory, so `../shop` read from there would
// name a directory beside the tree, which holds nothing; read from head's
// project it names the checkout head runs, and a directory of the tree
// keeps its place in whichever tree a system builds (`serviceDirectory`).

/** Where `root` puts a service's code. `root` is as the program writes
 * it, relative to `treeRoot` (head's project root) or absolute; `null`
 * is a service with `external: true`. `repositoryRoot` is in the same
 * terms as `treeRoot` (both real, or both as the caller found them). A
 * tree service's `path` is relative to `treeRoot`, `.` for the root
 * itself; a checkout's is absolute. */
export function serviceCode(root: string | null, treeRoot: string, repositoryRoot: string): ServiceCode {
  if (root === null) return { kind: "external" };
  const absolute = path.resolve(treeRoot, root);
  const fromRepository = path.relative(repositoryRoot, absolute);
  const outside = fromRepository === ".." || fromRepository.startsWith(`..${path.sep}`) || path.isAbsolute(fromRepository);
  if (outside) return { kind: "checkout", path: absolute };
  const fromTree = path.relative(treeRoot, absolute);
  return { kind: "tree", path: fromTree === "" ? "." : fromTree.split(path.sep).join("/") };
}

/** The directory a service's commands run in, absolute, in the tree at
 * `treeRoot`: a tree service's place in it, or the checkout every tree
 * shares. A service nukadoko only reaches runs no command, so the tree's
 * root stands in. */
export function serviceDirectory(code: ServiceCode, treeRoot: string): string {
  if (code.kind === "checkout") return code.path;
  if (code.kind === "tree") return path.resolve(treeRoot, code.path);
  return treeRoot;
}
