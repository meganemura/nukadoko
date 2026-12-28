// Which page of the site each part of the repository's documents becomes, and where the
// page sits in the sidebar. The documents stay the one source: scripts/sync.ts cuts them
// into pages by their `## ` headings and never adds a fact of its own. A page names its
// sections by position, because the Japanese file translates the heading text but keeps
// the same headings in the same order.

/** One document, in English and its Japanese pair, relative to the repository root. */
export interface Source {
  en: string;
  ja: string;
}

export const sources = {
  readme: { en: "README.md", ja: "README.ja.md" },
  concepts: { en: "docs/concepts.md", ja: "docs/concepts.ja.md" },
  tutorial: { en: "docs/tutorial.md", ja: "docs/tutorial.ja.md" },
  writingScenarios: { en: "docs/writing-scenarios.md", ja: "docs/writing-scenarios.ja.md" },
  layout: { en: "docs/layout.md", ja: "docs/layout.ja.md" },
  webApp: { en: "docs/web-app.md", ja: "docs/web-app.ja.md" },
  running: { en: "docs/running.md", ja: "docs/running.ja.md" },
  reports: { en: "docs/reports.md", ja: "docs/reports.ja.md" },
  ci: { en: "docs/ci.md", ja: "docs/ci.ja.md" },
  devTasks: { en: "docs/dev-tasks.md", ja: "docs/dev-tasks.ja.md" },
  intent: { en: "docs/intent.md", ja: "docs/intent.ja.md" },
  agents: { en: "docs/agents.md", ja: "docs/agents.ja.md" },
  commands: { en: "docs/commands.md", ja: "docs/commands.ja.md" },
  ruby: { en: "ruby/README.md", ja: "ruby/README.ja.md" },
  rubyReference: { en: "docs/ruby/reference.md", ja: "docs/ruby/reference.ja.md" },
  rubyMigration: { en: "docs/ruby/migration.md", ja: "docs/ruby/migration.ja.md" },
  typescript: { en: "typescript/README.md", ja: "typescript/README.ja.md" },
  typescriptReference: { en: "docs/typescript/reference.md", ja: "docs/typescript/reference.ja.md" },
  upgrading: { en: "docs/typescript/upgrading.md", ja: "docs/typescript/upgrading.ja.md" },
  migrating: { en: "docs/migrating.md", ja: "docs/migrating.ja.md" },
  migration: { en: "docs/typescript/migration.md", ja: "docs/typescript/migration.ja.md" },
  migrationPlaywright: { en: "docs/typescript/migration-playwright-test.md", ja: "docs/typescript/migration-playwright-test.ja.md" },
  doors: { en: "docs/typescript/doors.md", ja: "docs/typescript/doors.ja.md" },
  executionEvents: { en: "docs/execution-events.md", ja: "docs/execution-events.ja.md" },
  spec: { en: "docs/spec.md", ja: "docs/spec.ja.md" },
} satisfies Record<string, Source>;

export type SourceName = keyof typeof sources;

/**
 * A page made of one document. `sections` lists the `## ` sections it takes, counted from
 * 0; without it the page is the whole document. `intro` takes the text before the first
 * `## ` too. A page that takes sections gets its title from the first one, and its other
 * sections stay `## ` headings; a whole document gets its title from its `# ` heading.
 */
export interface Page {
  slug: string;
  source: SourceName;
  sections?: number[];
  intro?: boolean;
  /** The title, when the document's own heading would not name the page well. */
  title?: { en: string; ja: string };
}

export interface Group {
  label: { en: string; ja: string };
  pages: Page[];
  collapsed?: boolean;
}


/** The home page: the README's opening, before its first `## `. */
export const home: Page = {
  slug: "index",
  source: "readme",
  sections: [],
  intro: true,
  title: { en: "nukadoko", ja: "nukadoko" },
};

export const groups: Group[] = [
  {
    label: { en: "Start", ja: "はじめに" },
    pages: [
      { slug: "concepts", source: "concepts" },
      { slug: "install", source: "readme", sections: [1], title: { en: "Install", ja: "インストール" } },
      { slug: "tutorial", source: "tutorial" },
    ],
  },
  {
    label: { en: "Write and run", ja: "書いて動かす" },
    pages: [
      { slug: "writing-scenarios", source: "writingScenarios" },
      { slug: "layout", source: "layout" },
      { slug: "web-app", source: "webApp" },
      { slug: "running", source: "running" },
      { slug: "reports", source: "reports" },
      { slug: "ci", source: "ci" },
      { slug: "dev-tasks", source: "devTasks" },
      { slug: "intent", source: "intent" },
      { slug: "agents", source: "agents" },
    ],
  },
  {
    label: { en: "Commands", ja: "コマンド" },
    pages: [
      { slug: "commands", source: "commands", sections: [0], intro: true, title: { en: "Commands", ja: "コマンド" } },
      ...["init", "scaffold", "check", "run", "report", "verdict", "judge", "steps", "do", "step", "clean", "skill", "sig"].map(
        (command, i): Page => ({ slug: `commands/${command}`, source: "commands", sections: [i + 1] }),
      ),
    ],
  },
  {
    label: { en: "Ruby", ja: "Ruby" },
    pages: [
      { slug: "ruby", source: "ruby" },
      { slug: "reference/ruby", source: "rubyReference" },
    ],
  },
  {
    label: { en: "TypeScript", ja: "TypeScript" },
    pages: [
      { slug: "typescript", source: "typescript" },
      { slug: "reference/typescript", source: "typescriptReference" },
      { slug: "upgrading", source: "upgrading" },
    ],
  },
  {
    label: { en: "Coming from another runner", ja: "ほかのツールから移る" },
    pages: [
      { slug: "migrating", source: "migrating" },
      { slug: "migration-ruby", source: "rubyMigration" },
      { slug: "migration", source: "migration" },
      { slug: "migration-playwright-test", source: "migrationPlaywright" },
      { slug: "reference/compat", source: "doors", sections: [0] },
      { slug: "reference/playwright-test", source: "doors", sections: [1] },
    ],
  },
  {
    label: { en: "Reference", ja: "リファレンス" },
    pages: [
      { slug: "reference/steps", source: "spec", sections: [3] },
      { slug: "reference/program", source: "spec", sections: [4] },
      { slug: "reference/running", source: "spec", sections: [5] },
      { slug: "reference/records", source: "spec", sections: [6] },
      { slug: "reference/environments", source: "spec", sections: [7] },
      { slug: "reference/review", source: "spec", sections: [8] },
      { slug: "reference/checks", source: "spec", sections: [12] },
      { slug: "reference/allure", source: "spec", sections: [9] },
      { slug: "reference/messages", source: "spec", sections: [10] },
      { slug: "reference/execution-events", source: "executionEvents" },
      { slug: "reference/limits", source: "spec", sections: [14] },
      { slug: "reference/cli", source: "spec", sections: [13] },
    ],
  },
  {
    label: { en: "Design", ja: "設計" },
    collapsed: true,
    pages: [
      { slug: "design/overview", source: "spec", sections: [0, 1, 2], intro: true },
      { slug: "design/self-healing", source: "spec", sections: [11] },
      { slug: "design/roadmap", source: "spec", sections: [15] },
      { slug: "design/implementation", source: "spec", sections: [16] },
    ],
  },
];

/**
 * Sections no page takes, on purpose. The build fails on a section that is neither on a
 * page nor here, so a new `## ` in a document has to be placed.
 */
export const leftOut: Partial<Record<SourceName, number[]>> = {
  // Why nukadoko, Beside your unit tests, How a run is judged, Skills for coding agents,
  // Documentation, Status, and License: dedicated docs pages and the sidebar cover them.
  readme: [0, 2, 3, 4, 5, 6, 7],
};

/** Documents of docs/ that are not about using nukadoko, so the site leaves them out. */
export const leftOutFiles = ["docs/README.md", "docs/README.ja.md", "docs/releasing.md", "docs/releasing.ja.md"];

export const allPages: Page[] = [home, ...groups.flatMap((g) => g.pages)];
