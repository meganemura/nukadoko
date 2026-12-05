import { execFile } from "node:child_process";
import { promisify } from "node:util";

// Responsibility: say which commit a service's checkout had when a system
// started, and whether it had an uncommitted change (docs/spec.md
// "Services"). A checkout is a directory outside the repository, the same
// in every tree of a `nuka run --base`, so its commit is what tells a
// reader which code head's and the base's systems both ran. Boundary: when
// it is read is src/program/system.ts's; this module only asks git.
//
// One call, as the run's own commit is read (src/run/probe-git.ts says
// why one): `status --porcelain=v2 --branch` names the commit in a `#`
// header and every change, an untracked file included, on a line of its
// own. A directory in no repository, a repository with no commit yet, and
// a git that does not answer all read as unknown: a checkout with no
// commit fails no system.

const execFileAsync = promisify(execFile);

/** A checkout's commit and whether it was dirty, or both `null` when git
 * cannot say. */
export interface CheckoutState {
  readonly commit: string | null;
  readonly dirty: boolean | null;
}

/** Parses `git status --porcelain=v2 --branch` output. Pure. */
export function checkoutStateOf(status: string): CheckoutState {
  let commit: string | null = null;
  let dirty = false;
  for (const line of status.split("\n")) {
    if (line.length === 0) continue;
    if (line.startsWith("# branch.oid ")) {
      const oid = line.slice("# branch.oid ".length).trim();
      commit = oid === "(initial)" ? null : oid;
    } else if (!line.startsWith("#")) {
      dirty = true;
    }
  }
  return commit === null ? { commit: null, dirty: null } : { commit, dirty };
}

/** The state of the checkout at `dir`, as git reports it. */
export async function readCheckoutState(dir: string): Promise<CheckoutState> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", dir, "status", "--porcelain=v2", "--branch", "--untracked-files=normal"], { encoding: "utf8" });
    return checkoutStateOf(stdout);
  } catch {
    return { commit: null, dirty: null };
  }
}
