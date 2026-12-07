import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as hegel from "@hegeldev/hegel";
import * as gs from "@hegeldev/hegel/generators";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { buildSecretSet } from "../src/secrets/build-secret-set.js";
import { redactString } from "../src/secrets/redact.js";

describe("buildSecretSet", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "nukadoko-secret-set-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("collects every key/value from the given secret-source files", async () => {
    await writeFile(path.join(dir, ".env.secret"), "API_TOKEN=sekrit-value\nOTHER=another-value");

    const secrets = buildSecretSet(dir, { secretSourceFiles: [".env.secret"], publicKeys: [] });
    expect([...secrets].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: "API_TOKEN", value: "sekrit-value" },
      { name: "OTHER", value: "another-value" },
    ]);
  });

  it("keeps every value each secret-source file gives a name, not only the last", async () => {
    await writeFile(path.join(dir, "a.env"), "SHARED=from-a-file\nONLY_A=only-a-value");
    await writeFile(path.join(dir, "b.env"), "SHARED=from-b-file");

    const secrets = buildSecretSet(dir, { secretSourceFiles: ["a.env", "b.env"], publicKeys: [] });
    expect(secrets.map((entry) => `${entry.name}=${entry.value}`).sort()).toEqual([
      "ONLY_A=only-a-value",
      "SHARED=from-a-file",
      "SHARED=from-b-file",
    ]);
  });

  it("keeps the real value of a redact key whose tracked file holds a placeholder", async () => {
    await writeFile(path.join(dir, ".env"), "CLIENT_SECRET=placeholder-value\n");
    await writeFile(path.join(dir, ".env.local"), "CLIENT_SECRET=the-real-secret-value\n");

    const secrets = buildSecretSet(dir, {
      secretSourceFiles: [".env.local"],
      trackedFiles: [".env"],
      publicKeys: [],
      redactKeys: ["CLIENT_SECRET"],
    });
    expect(redactString("client_secret=the-real-secret-value", secrets)).toBe("client_secret={{secret.CLIENT_SECRET}}");
  });

  it("excludes keys named in secrets.public", async () => {
    await writeFile(
      path.join(dir, ".env.secret"),
      "API_TOKEN=sekrit-value\nPUBLIC_KEY=not-a-real-secret",
    );

    const secrets = buildSecretSet(dir, {
      secretSourceFiles: [".env.secret"],
      publicKeys: ["PUBLIC_KEY"],
    });
    expect(secrets.map((entry) => entry.name)).toEqual(["API_TOKEN"]);
  });

  it("excludes values shorter than 4 characters", async () => {
    await writeFile(path.join(dir, ".env.secret"), "SHORT=abc\nLONG=abcd-efgh");

    const secrets = buildSecretSet(dir, { secretSourceFiles: [".env.secret"], publicKeys: [] });
    expect(secrets.map((entry) => entry.name)).toEqual(["LONG"]);
  });

  it("ignores a configured secret-source file that does not exist on disk", () => {
    expect(
      buildSecretSet(dir, { secretSourceFiles: ["does-not-exist.env"], publicKeys: [] }),
    ).toEqual([]);
  });

  it("reports an unreadable secret-source file, naming the path and EACCES", async () => {
    const relativePath = "locked.env";
    await writeFile(path.join(dir, relativePath), "API_TOKEN=sekrit-value\n");
    await chmod(path.join(dir, relativePath), 0o000);

    expect(() =>
      buildSecretSet(dir, { secretSourceFiles: ["does-not-exist.env", relativePath], publicKeys: [] }),
    ).toThrow('env file "locked.env" could not be read: EACCES');
  });

  it("reports a directory named like a secret-source file, naming the path and EISDIR", async () => {
    const relativePath = "dirasfile.env";
    await mkdir(path.join(dir, relativePath));

    expect(() => buildSecretSet(dir, { secretSourceFiles: [relativePath], publicKeys: [] })).toThrow(
      'env file "dirasfile.env" could not be read: EISDIR',
    );
  });

  it("returns an empty SecretSet when there are no secret-source files", () => {
    expect(buildSecretSet(dir, { secretSourceFiles: [], publicKeys: [] })).toEqual([]);
  });

  it("pulls a tracked file's key into the SecretSet when secrets.redact names it", async () => {
    await writeFile(path.join(dir, ".env.tracked"), "API_SECRET_KEY=redact-me-please");

    const secrets = buildSecretSet(dir, {
      secretSourceFiles: [],
      trackedFiles: [".env.tracked"],
      publicKeys: [],
      redactKeys: ["API_SECRET_KEY"],
    });
    expect(secrets).toEqual([{ name: "API_SECRET_KEY", value: "redact-me-please" }]);
  });

  it("leaves a tracked file's key out of the SecretSet when secrets.redact does not name it, even if the name looks like a secret", async () => {
    await writeFile(path.join(dir, ".env.tracked"), "API_SECRET_KEY=plain-in-the-clear");

    const secrets = buildSecretSet(dir, {
      secretSourceFiles: [],
      trackedFiles: [".env.tracked"],
      publicKeys: [],
      redactKeys: [],
    });
    expect(secrets).toEqual([]);
  });

  it("still excludes a redact-promoted key shorter than 4 characters", async () => {
    await writeFile(path.join(dir, ".env.tracked"), "SHORT_KEY=abc");

    const secrets = buildSecretSet(dir, {
      secretSourceFiles: [],
      trackedFiles: [".env.tracked"],
      publicKeys: [],
      redactKeys: ["SHORT_KEY"],
    });
    expect(secrets).toEqual([]);
  });

  it("keeps redacting untracked secret-source keys unchanged when trackedFiles/redactKeys are also given", async () => {
    await writeFile(path.join(dir, ".env.secret"), "API_TOKEN=sekrit-value");
    await writeFile(path.join(dir, ".env.tracked"), "SIGNING_KEY=tracked-key-value");

    const secrets = buildSecretSet(dir, {
      secretSourceFiles: [".env.secret"],
      trackedFiles: [".env.tracked"],
      publicKeys: [],
      redactKeys: ["SIGNING_KEY"],
    });
    expect([...secrets].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: "API_TOKEN", value: "sekrit-value" },
      { name: "SIGNING_KEY", value: "tracked-key-value" },
    ]);
  });
});

// Every value a file gives a redactable key is redacted, whichever file a
// step reads it from: a merged value per name kept only the last file's,
// so a placeholder in a tracked file could stand in for the real value in
// an untracked one.
describe("buildSecretSet over any env files", () => {
  const KEYS = ["CLIENT_ID", "CLIENT_SECRET", "API_TOKEN"];
  const value = gs.text({ alphabet: "ABCDEFGH0123", minSize: 6, maxSize: 12 });

  it("redacts every value each file gives a redactable key, in any file order", () => {
    hegel.test((tc) => {
      const files = tc.draw(
        gs.arrays(gs.tuples(gs.booleans(), gs.arrays(gs.tuples(gs.sampledFrom(KEYS), value), { maxSize: 3 })), {
          minSize: 1,
          maxSize: 3,
        }),
      );
      const redactKeys = KEYS.filter(() => tc.draw(gs.booleans()));
      const publicKeys = KEYS.filter(() => tc.draw(gs.booleans()));
      const root = mkdtempSync(path.join(os.tmpdir(), "nukadoko-secret-prop-"));
      try {
        const names = files.map((_, index) => `.env.${index}`);
        files.forEach(([, pairs], index) => {
          writeFileSync(path.join(root, names[index] ?? ""), pairs.map(([key, v]) => `${key}=${v}\n`).join(""));
        });
        const tracked = names.filter((_, index) => files[index]?.[0] === true);
        const sources = names.filter((_, index) => files[index]?.[0] !== true);
        // A later line of one file wins within that file, as the env does.
        const expected = files.flatMap(([isTracked, pairs]) =>
          Object.entries(Object.fromEntries(pairs))
            .filter(([key]) => !publicKeys.includes(key) && (!isTracked || redactKeys.includes(key)))
            .map(([, v]) => v),
        );
        const body = expected.join("&");
        const forward = redactString(
          body,
          buildSecretSet(root, { secretSourceFiles: sources, trackedFiles: tracked, publicKeys, redactKeys }),
        );
        for (const v of expected) expect(forward).not.toContain(v);
        const backward = redactString(
          body,
          buildSecretSet(root, {
            secretSourceFiles: [...sources].reverse(),
            trackedFiles: [...tracked].reverse(),
            publicKeys,
            redactKeys,
          }),
        );
        expect(backward).toBe(forward);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  });
});
