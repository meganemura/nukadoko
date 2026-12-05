// The files under a directory of the project that hold a text, as `grep
// -rl` finds them: every regular file at any depth, read as bytes, so a
// binary file counts too. A link is not followed.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export function filesHolding(dir: string, where: string, text: string): string[] {
  const top = path.join(dir, where);
  if (!existsSync(top)) throw new Error(`${where} is not in the project`);
  return readdirSync(top, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && readFileSync(path.join(entry.parentPath, entry.name)).includes(text))
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();
}
