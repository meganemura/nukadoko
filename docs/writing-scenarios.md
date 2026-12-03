# Writing scenarios and steps

This page shows how to write a feature file and the steps behind it. It is
for a person who writes both by hand, in either engine. Two small projects
run through the page, and CI runs both in both engines:

- **todo**: an HTTP API that adds, lists, and completes todos. It shows
  captures, a table, and a Then that reads the server.
- **tally**: a command line program that sums a CSV file per category. It
  shows doc strings, temporary directories, and values that pass from one
  step to the next.

Each code example is a pair: the Ruby step first, then the TypeScript step.
The two steps do the same thing. Prose writes the command as `nuka`. Your
project runs it through its own launcher:

<!-- engine: ruby -->
```sh
bundle exec nuka check
```

<!-- engine: typescript -->
```sh
npx nuka check
```

## One behavior per scenario, in the asker's words

A feature file holds the acceptance criteria of one feature. Write the
criteria under `Feature:` as the person who asked for them wrote them.
Then write one scenario for each behavior, in words that this person can
read:

```gherkin
Feature: tally sums amounts per category

  Acceptance criteria (from the request):
  - Given a CSV of category,amount lines, tally prints one "category: total" line per category, sorted by name
  - --json prints the same totals as one JSON object
  - A file that cannot be read is an error with exit code 2
  - A line that is not category,amount is an error with exit code 3

  Scenario: a file that cannot be read
    Given an empty directory
    When I run tally with "missing.csv"
    Then it exits with 2
    And the error says "tally: cannot read missing.csv"
```

Some rules make a scenario able to fail for the right reason:

- **Write the sentence about what a user sees.** `When I run tally with
  "missing.csv"` names what a user does with the program, not how the
  program works inside. A sentence about a handler, a
  table, or a variable names the implementation, and it changes when the
  implementation changes.
- **Put every value in the line.** The file name, the exit code, and the
  message are in the scenario, so a reviewer sees each value that the
  scenario depends on. A value that hides in step code is a value nobody
  reviews.
- **Take the expected value from the criteria, not from a run.** Do not
  run the program and paste what it printed. When the criteria give no
  example, ask the person before you write one.
- **Give a negative path its own scenario.** "A file that cannot be read"
  is a scenario of its own, and its Then states the exact message.
- **Start each scenario from nothing.** All scenarios of a run talk to
  the same program. A scenario that reads a todo creates that todo
  itself.
- **Write one claim per Then line.** `Then it exits with 2` and `And the
  error says ...` are two lines, so a failure names one of them.

A Scenario Outline runs once for each row of its `Examples` table. Put a
column in its name (`Scenario Outline: greets <name>`), so each row has its
own name in the run summary. A Background holds the Givens that every
scenario of the file shares, and nothing else.

## Given, When, and Then

The keyword tells the reader what the line does:

- **Given** sets up what is already true.
- **When** is the action under test.
- **Then** states what a person can see after the action.

The world is the program under test and everything that it holds, such
as its data and its files. A Given or a When step has a `run` body. The body acts on the world and
returns values that a later step can read. A Then step has no `run`. It
declares **claims**: which value to read, how to compare it, and where the
expected value comes from. nukadoko does the comparison. A Then step that
must read the world declares an `observe` body, which returns the values
that the claims read. A Then step runs no assertion of its own.

This When step completes a todo, and returns the todo as the server
answered:

```ruby
class CompleteTodo < Nukadoko::Step
  pattern "the todo titled {title:string} is completed"
  description "Find a todo by title and PATCH it to done: true"
  args { string :title, "The title of the todo to complete; must already exist" }
  returns do
    string :id, "The id of the todo that was completed"
    string :title, "Its title, as the server returned it"
    boolean :done, "true after the PATCH"
  end
  mutates true

  def run(request:, args:)
    match = request.get("/todos").json.find { _1["title"] == args.title }
    raise %(no todo titled "#{args.title}" to complete) unless match

    request.patch("/todos/#{match["id"]}", data: { done: true }).json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "the todo titled {title:string} is completed",
  description: "Find a todo by title and PATCH it to done: true",
  args: z.object({ title: z.string().describe("The title of the todo to complete; must already exist") }),
  returns: z.object({
    id: z.string().describe("The id of the todo that was completed"),
    title: z.string().describe("Its title, as the server returned it"),
    done: z.boolean().describe("true after the PATCH"),
  }),
  mutates: true,
  async run({ request }, args) {
    const listRes = await request.get("/todos");
    const todos = (await listRes.json()) as Array<{ id?: string; title?: string }>;
    const match = todos.find((todo) => todo.title === args.title);
    if (!match) {
      throw new Error(`no todo titled "${args.title}" to complete`);
    }
    const res = await request.patch(`/todos/${match.id}`, { data: { done: true } });
    return res.json();
  },
});
```

This Then step reads the list of titles, and claims that the title from the
line is one of them:

```ruby
class TodoListIncludes < Nukadoko::Step
  pattern "the todo list includes {title:string}"
  description "A todo with this title is present in GET /todos"
  args { string :title, "The title expected to be present" }
  claims [{ actual: "titles", compare: "has-item", expected: "title" }]

  def observe(request:, args:)
    { titles: request.get("/todos").json.map { _1["title"] } }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "the todo list includes {title:string}",
  description: "A todo with this title is present in GET /todos",
  args: z.object({ title: z.string().describe("The title expected to be present") }),
  async observe({ request }) {
    const res = await request.get("/todos");
    const todos = (await res.json()) as Array<{ title?: string }>;
    return { titles: todos.map((todo) => todo.title) };
  },
  claims: [{ actual: "titles", compare: "has-item", expected: "title" }],
});
```

A line matches a step by its pattern. One step can be the When of one
scenario and a Given of another. A step with claims matches only a Then
line, and a Then line must match a step with claims. `And` and `But` take
the position of the keyword above them. `nuka check` reports a line in
the wrong position (see
[Mistakes nuka check catches](#mistakes-nuka-check-catches)).

Some actions can be refused, for example a registration with a short
password. A Given or a When for such an action returns the outcome and
does not raise. A Then line can then claim the refusal and its reason.
The sign-up project in
[conformance/cases/workflow](https://github.com/meganemura/nukadoko/tree/main/conformance/cases/workflow) does this.

## Captures, tables, and doc strings

A line gives values to its step in three ways.

**A capture** is a `{key:type}` part of the pattern. It fills the args key
`key`. `{title:string}` matches a value in double or single quotes, and
the quotes are not part of the value. `{code:int}` matches a whole number, as in `it
exits with {code:int}`. `{state:word}` matches one word with no quotes. An
unnamed `{string}` is refused: every capture names its key.

**A data table** under the line fills the one args key that no capture
and no `from` fills, as a list of rows (`from` is in
[Passing values between steps](#passing-values-between-steps)). Each row
is a list of cells:

```gherkin
  Scenario: Adding several todos at once
    Given the following todos are added
      | Water the plants |
      | Read a book      |
    Then the todo list includes "Water the plants"
    And the todo list includes "Read a book"
```

```ruby
class AddTodosFromTable < Nukadoko::Step
  pattern "the following todos are added"
  description "POST /todos once per table row and return the titles created"
  args { table :todos, "The data table's rows, one todo per row, the title in the first cell" }
  returns { strings :created, "The titles the server stored, in row order" }
  mutates true

  def run(request:, args:)
    { created: args.todos.map { |row| request.post("/todos", data: { title: row.first }).json["title"] } }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "the following todos are added",
  description: "POST /todos once per table row and return the titles created",
  args: z.object({
    todos: z
      .array(z.array(z.string()))
      .describe("The data table's rows, one todo per row, the title in the first cell"),
  }),
  returns: z.object({ created: z.array(z.string()).describe("The titles the server stored, in row order") }),
  mutates: true,
  async run({ request }, args) {
    const created: string[] = [];
    for (const row of args.todos) {
      const res = await request.post("/todos", { data: { title: row[0] } });
      const todo = (await res.json()) as { title?: string };
      created.push(todo.title as string);
    }
    return { created };
  },
});
```

**A doc string** is text between two `"""` lines under the line. It fills
the one args key that no capture and no `from` fills, as one string. The tally Given
writes the doc string to a file:

```gherkin
    Given a file "input.csv" with these lines
      """
      rent,100
      food,3
      food,2.5
      """
```

The step captures `name`, so the doc string fills `lines`. This is the
pattern, the args, and the body of the step (its `returns` gives `dir` and
`bytes`):

```ruby
pattern "a file {name:string} with these lines"
args do
  string :name, "The file name, relative to the scratch directory"
  string :lines, "The file's contents, verbatim"
end

def run(scratch:, args:)
  dir = scratch.dir
  body = args.lines.end_with?("\n") ? args.lines : "#{args.lines}\n"
  File.write(File.join(dir, args.name), body)
  { dir: dir, bytes: body.bytesize }
end
```

```ts
pattern: "a file {name:string} with these lines",
args: z.object({
  name: z.string().describe("The file name, relative to the scratch directory"),
  lines: z.string().describe("The file's contents, verbatim"),
}),
run({ scratch }, { name, lines }) {
  const dir = scratch.dir();
  const body = lines.endsWith("\n") ? lines : lines + "\n";
  writeFileSync(join(dir, name), body);
  return { dir, bytes: Buffer.byteLength(body) };
},
```

`nuka check` compares the pattern and the args in both directions. A
capture with no args key is an error, and so is a required args key that
nothing on the line fills. A table or a doc string under a line whose step
has two or more keys that no capture and no `from` fills is an error too
(`table-docstring-key-mismatch`): nukadoko cannot know which key it fills.

## A step's contract

The fields of a step are its contract. Other people and tools read the
contract without running the step:

- **`pattern`**: the sentence that the step binds. More wordings of the
  same step go in `patterns`, and each wording captures the same keys.
- **`description`**: what the step does, in one sentence.
- **`args`**: each value that the step takes, with its type and a
  description.
- **`returns`**: each value that the step gives to a later step, with its
  type and a description. A step that returns nothing leaves it out.
- **`mutates`**: `true` when the step can change the world that a later
  scenario reads. It is `true` when you do not write it. A step that only
  reads, or writes only in its own temporary directory, says `false`.

Each field has a description because the contract is the only part of the
step that a reader of the vocabulary sees. A person who writes the next
scenario, or an agent that looks for a step to reuse, reads `nuka steps`
and `nuka describe`, not the step file.

`nuka steps` lists the vocabulary. This is the todo project:

```text
add-todo  typed  mutates
  a todo titled {title:string} is added
  Create a todo via POST /todos and return the created record

add-todos-from-table  typed  mutates
  the following todos are added
  POST /todos once per table row and return the titles created

complete-todo  typed  mutates
  the todo titled {title:string} is completed
  Find a todo by title and PATCH it to done: true

todo-is-marked-done  typed  claims
  the todo titled {title:string} is marked {state:word}
  The todo with this title has the state the line names in GET /todos
  claim: each of todos where title equal title: state equal state

todo-list-includes  typed  claims
  the todo list includes {title:string}
  A todo with this title is present in GET /todos
  claim: titles has-item title
```

`nuka describe <step>` prints the full contract of one step as JSON, with
`args` and `returns` as JSON Schema. `needs` lists the fixtures that the
step names (see [Fixtures a step can ask for](#fixtures-a-step-can-ask-for)).
`nuka steps --json` lists the same entries for the whole vocabulary, but
without `args` and `returns`. This is `nuka describe todo-list-includes`
from the TypeScript engine, with its empty `returns` left out. The Ruby
engine prints the same contract, with its own version in `nukadoko`, the
`.rb` file in `file`, and `name` before `kind`:

```json
{
  "schema_version": 4,
  "nukadoko": "0.29.0",
  "command": "describe",
  "verdict": "passed",
  "findings": [],
  "kind": "typed",
  "name": "todo-list-includes",
  "file": "features/steps/todo-list-includes.ts",
  "patterns": [
    "the todo list includes {title:string}"
  ],
  "description": "A todo with this title is present in GET /todos",
  "mutates": false,
  "claims": [
    {
      "actual": "titles",
      "compare": "has-item",
      "expected": "title"
    }
  ],
  "needs": [
    "request"
  ],
  "needs_browser": false,
  "args": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "title": {
        "type": "string",
        "description": "The title expected to be present"
      }
    },
    "required": [
      "title"
    ],
    "additionalProperties": false
  }
}
```

Before you write a new step, read the vocabulary. When a step already says
what the criterion says, use it.

## Claims

A claim is one comparison that nukadoko does for a Then line. It has these
parts:

- **`actual`**: the path of the value to read. Its first segment is a key
  that `observe` returns, a key that `from` fills (see
  [Passing values between steps](#passing-values-between-steps)), or a
  key that the step declares with `files` or `events` (see
  [Files an earlier step changed](spec.md#files-an-earlier-step-changed)
  and [A claim on a count of events](spec.md#a-claim-on-a-count-of-events)
  in the spec).
- **`compare`**: how to compare the two values, for example `equal` or
  `has-item`.
- **`expected`**: where the expected value comes from. Usually it is an
  args key that the line fills: a capture, the table, or the doc string.
- **`view`**: how to read the actual value before the comparison, for
  example as `text` or as `lines`. `at` then picks one item.

The tally Thens show three claims. The exit code is equal to the capture
`code`. The output, read as text, is equal to the doc string. The first
line of stderr is equal to the capture `text`:

```ruby
# exits_with.rb: "it exits with {code:int}"
claims [{ actual: "exitCode", compare: "equal", expected: "code" }]
# output_is.rb: "the output is", with a doc string
claims [{ actual: "stdout", view: "text", compare: "equal", expected: "expected" }]
# error_says.rb: "the error says {text:string}"
claims [{ actual: "stderr", view: "lines", at: "0", compare: "equal", expected: "text" }]
```

```ts
// exits-with.ts: "it exits with {code:int}"
claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
// output-is.ts: "the output is", with a doc string
claims: [{ actual: "stdout", view: "text", compare: "equal", expected: "expected" }],
// error-says.ts: "the error says {text:string}"
claims: [{ actual: "stderr", view: "lines", at: "0", compare: "equal", expected: "text" }],
```

A claim with `each` judges the items of a list. The `nuka steps` output
above shows one: `each of todos where title equal title: state equal
state` picks the todos with the captured title, and claims the state of
each one.

When a claim does not hold, the failed step prints both values and where
each came from. This is a run of the first tally scenario (line 9 of
`features/tally.feature`) after `rent: 100` in its expected output was
changed to `rent: 101`:

```text
scenario 1/1  features/tally.feature:9  totals per category, sorted by name
  step 1/4  passed  0.0s  a file "input.csv" with these lines
  step 2/4  passed  0.1s  I run tally with "input.csv"
  step 3/4  passed  0.0s  it exits with 0
  step 4/4  failed  0.0s  the output is
      claim broken: "food: 5.5\nrent: 100" (from:run-tally@16.stdout as text) equal "food: 5.5\nrent: 101" (sentence:expected); first difference at line 2: actual "rent: 100", expected "rent: 101"
      record  .nukadoko/runs/run-20261203-232822-5oeb/steps/step-20261203-232822-2diq
```

The expected value comes from the line, so a reader of the feature file
sees the criterion. A claim can also take a literal value, but only when
the fixed words of the pattern state that value: `the command exits 0` may
claim `0`, and `the command succeeds` may not. The full rules, the list of
sources, and each compare are in [Claims](spec.md#claims) in the spec.

## Passing values between steps

The tally When runs the program in the directory that a Given made. The
Thens read what the program printed. `from` carries each of these values:
`from` names an args key, the earlier step, and the key of its result.
nukadoko fills the args key before the step runs.

The When reads `dir` from either of two Givens. Exactly one of them must
come earlier in the scenario: when both come earlier, `nuka check`
reports it (see [Chaining steps](spec.md#chaining-steps) in the spec).
The args key `dir` has the same type as the `dir` key that the Givens
return. This is the part of the step that does it, and its
body (its `returns` gives `exitCode`, `stdout`, and `stderr`):

```ruby
pattern "I run tally with {argv:string}"
args do
  string :argv, "Arguments after `tally`, separated by spaces"
  field :dir, ACsvFileWith.returns[:dir]
end
from dir: [[ACsvFileWith, :dir], [AnEmptyDirectory, :dir]]

def run(args:) = Nukadoko.run_command("node", [File.expand_path("src/cli.ts"), *args.argv.split], cwd: args.dir)
```

```ts
pattern: "I run tally with {argv:string}",
args: z.object({
  argv: z.string().describe("Arguments after `tally`, separated by spaces"),
  dir: aCsvFileWith.returns.shape.dir,
}),
from: {
  dir: [[aCsvFileWith, "dir"], [anEmptyDirectory, "dir"]],
},
async run({}, { argv, dir }) {
  return await runCommand(process.execPath, [cli, ...argv.split(/\s+/).filter((part) => part !== "")], { cwd: dir });
},
```

The run-command helper that the body calls returns the exit code and the
output, and does not raise on a nonzero exit. It also writes the process
into the step record: the record that nukadoko writes for each step that
runs.

The Then reads `exitCode` from the When, and compares it with the capture:

```ruby
class ExitsWith < Nukadoko::Step
  description "The process exit code is exactly this"
  pattern "it exits with {code:int}"
  args do
    number :code, "The expected exit code"
    field :exitCode, RunTally.returns[:exitCode]
  end
  from exitCode: [RunTally, :exitCode]
  claims [{ actual: "exitCode", compare: "equal", expected: "code" }]
end
```

```ts
import { defineStep, z } from "nukadoko";
import runTally from "./run-tally.ts";

export default defineStep({
  description: "The process exit code is exactly this",
  pattern: "it exits with {code:int}",
  args: z.object({
    code: z.number().describe("The expected exit code"),
    exitCode: runTally.returns.shape.exitCode,
  }),
  from: {
    exitCode: [runTally, "exitCode"],
  },
  claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
});
```

Why `from`, and not a variable that two steps share? Because `from` is part
of the contract. `nuka check` reads it and finds a scenario where the
producing step is not earlier, before anything runs. The step record shows
which line each value came from. A shared variable shows nothing, and a
wrong order fails only when the scenario runs. When the same step runs
twice in one scenario, `from` reads its most recent result.

A step that takes a value through `from` still runs alone: give the key in
`nuka do <step> --args '<json>'`.

## Fixtures a step can ask for

A fixture is a value that nukadoko gives to a step, such as an HTTP
client or a temporary directory. A step asks for a fixture when it names
it as a parameter of `run` or `observe`. The `observe` of the todo Then
above asks for `request`:

```ruby
def observe(request:, args:)
  { titles: request.get("/todos").json.map { _1["title"] } }
end
```

```ts
async observe({ request }) {
  const res = await request.get("/todos");
  const todos = (await res.json()) as Array<{ title?: string }>;
  return { titles: todos.map((todo) => todo.title) };
},
```

nukadoko builds only the fixtures that a step names, so a step that names
no browser fixture starts no browser.

| Fixture | What it gives | Ruby keyword | TypeScript member |
|---|---|---|---|
| request | A Playwright API request context with the program's base URL | `request` | `request` |
| page | A Playwright page in a fresh browser context | `page` | `page` |
| context | The browser context of `page`, for a second tab | `context` | `context` |
| pageAs | A page in a browser context of its own for one named person | `page_as` | `pageAs` |
| scratch | Temporary directories, removed when the scenario ends | `scratch` | `scratch` |
| env | The configured environment variables, read-only | `env` | `env` |
| requireEnv | One required variable; raises when it is missing or empty | `require_env` | `requireEnv` |
| baseURL | The base URL of the program under test | `base_url` | `baseURL` |
| section | Marks a named stage of the step in its record | `section` | `section` |
| poll | Waits until a function gives a value, with a time limit | `poll` | `poll` |
| evidence | Attaches a file of your own to the step record | `evidence` | `evidence` |
| resultOf | The result of an earlier step, when `from` cannot express the read | `result_of` | `resultOf` |
| call | Runs a part of this step (see [Steps made of other steps](#steps-made-of-other-steps)) | `call` | `call` |

The Ruby engine also accepts the TypeScript names as keywords (`baseURL:`,
`pageAs:`, `requireEnv:`, `resultOf:`). `nuka check` reads the names
without calling the body, and reports a name that is not a fixture. The
details of each fixture are in [Context API](spec.md#context-api) in the
spec.

A project adds its own fixture in its config file: `nukadoko.config.rb`
in Ruby, `nukadoko.config.ts` in TypeScript. Steps then name it as they
name a builtin fixture. The sign-up project in
[conformance/cases/workflow](https://github.com/meganemura/nukadoko/tree/main/conformance/cases/workflow)
keeps its users in memory, in a store object. Its config declares a
fixture named `store` that gives each scenario a new store:

<!-- engine: ruby -->
```ruby
require_relative "src/signup"

Nukadoko.fixture(:store) { |use| use.(Signup::Store.new) }
```

<!-- engine: typescript -->
```ts
import { defineConfig, defineFixtures } from "nukadoko";
import { createStore, type Store } from "./src/signup.ts";

export default defineConfig({
  fixtures: defineFixtures({
    store: async ({}, use) => { await use(createStore()); },
  }),
});

declare module "nukadoko" {
  interface StepFixtures {
    store: Store;
  }
}
```

A step then names `store` as the step above names `request`. The code
after `use` is the teardown. It runs when the scenario ends, also
after a failure. Scopes and teardown are in
[Fixtures (Ruby)](ruby/reference.md#fixtures) and
[Fixtures (TypeScript)](typescript/reference.md#fixtures).

## Steps made of other steps

A step can call other steps as its **parts**. A part is a step, often with
no pattern. List the parts in `parts`, and run each one through the `call`
fixture. nukadoko checks the args and the result of each call, and writes
each call into the record of the calling step:

```ruby
parts [CreateTodo, CompleteById]

def run(call:, args:)
  created = call.(CreateTodo, title: args.title)
  completed = call.(CompleteById, id: created.id)
  { id: completed.id, done: completed.done }
end
```

```ts
parts: [createTodo, completeById],
async run({ call }, args) {
  const created = await call(createTodo, { title: args.title });
  const completed = await call(completeById, { id: created.id });
  return { id: completed.id, done: completed.done };
},
```

Use parts when a second scenario needs half of a step: the step keeps its
pattern, so the feature file does not change. A part with no pattern still
runs alone with `nuka do`. See [Parts](spec.md#parts) in the spec, and the
Parts section of the [Ruby](ruby/reference.md#parts) and
[TypeScript](typescript/reference.md#parts) references.

## Tags and environments

A tag above a scenario, such as `@smoke`, lets you select scenarios. `nuka
run --tag @smoke` runs only the scenarios with that tag, and `--tag "not
@smoke"` runs the others.

Two tags have a meaning of their own: `@with:<condition>` and
`@without:<condition>`. They name a switch of the program, such as a
feature flag:

```gherkin
  @smoke @with:table_import
  Scenario: Adding several todos at once
```

The `program` in the config declares its environments, and each
environment declares the value of each condition, here
`"table-on": { conditions: { table_import: true } }` and a `"table-off"`
twin with `false`. `nuka run` then runs the scenarios in each environment,
and `--env <name>` selects one. What a tag makes a scenario in each
environment, and how the verdict uses it, is in
[Environments](spec.md#environments) and [Verdicts](spec.md#verdicts) in
the spec. The [CI guide](ci.md#what-a-team-adds-on-top) shows both sides of
a switch in one CI job.

## Mistakes nuka check catches

`nuka check` reads the feature files and the step files, and reports each
mistake before anything runs. `nuka run` runs the same check first, and
does not start when it finds an error.

This scenario has three mistakes. The Then on line 5 reads the exit code
before the program runs. The value on line 6 has no quotes. Line 7 puts an
action in Then position:

```gherkin
Feature: three mistakes

  Scenario: a file that cannot be read
    Given an empty directory
    Then it exits with 2
    When I run tally with missing.csv
    Then I run tally with "missing.csv"
```

```text
error	undefined-step	features/mistakes.feature:6	No step definition matches "I run tally with missing.csv"; step "run-tally" with pattern "I run tally with {argv:string}" takes a quoted value at this position, as a {...:string} parameter
  fix: Rewrite line 6 of features/mistakes.feature as: When I run tally with "missing.csv"
error	then-without-claims	features/mistakes.feature:7	Step "run-tally" is bound in Then position and runs instead of declaring claims. A Then judges through claims (docs/spec.md "Claims"); a step that only reads or records a value belongs in a Given or When
  fix: Bind a claim step (defineStep with claims) at this line, or move the line to Given or When.
error	from-order-violation	features/mistakes.feature:5	Step "exits-with"'s from.exitCode needs step "run-tally" to have already run earlier in this scenario, but "run-tally" is bound in this scenario, but only at or after this line, never before it. This line would fail args validation with certainty
  fix: Put a line that runs step "run-tally" earlier in the scenario. Or, if a step that an earlier line runs returns exitCode, list that step as another [step, "exitCode"] candidate in from.exitCode of step "exits-with".
```

Mistakes in a step file are reported too. Here the todo step `add-todo`
captures `{titel:string}` while its args key is `title`, and
`complete-todo` names a fixture `requests` that does not exist. The
wrong capture also means that no line fills `title`,
so `unfillable-required-key` follows (the same finding for line 8 is left
out below):

```text
error	unknown-capture-key	features/steps/add-todo.ts	Step "add-todo" pattern "a todo titled {titel:string} is added" binds key "titel", which is not a key of its args schema
  fix: Rename the capture to a key of the args schema, or add the key to the schema.
error	fixture-structural-violation	features/steps/complete-todo.ts	run() destructures unknown fixture "requests": known fixtures are baseURL, call, context, env, evidence, page, pageAs, poll, request, requireEnv, resultOf, scratch, section (a project-defined name must be declared under nukadoko.config.ts's own `fixtures`)
  fix: Give the function one object-destructuring parameter that names only known fixtures. The message names the name that is not known.
error	unfillable-required-key	features/todo.feature:4	Step "add-todo"'s args key "title" is required, but nothing on this line can fill it: no named capture in the matched pattern binds it, there is no table/docstring attachment that resolves to filling it, and it has no declared from.title. This line would fail args validation with certainty. Fix one of: add a named capture for "title" to the step's pattern; attach a table/docstring that fills it; declare from.title; or make "title" optional in the step's args schema
  fix: Capture the key in the pattern, attach a table or a docstring, declare from for the key, or make the key optional.
```

Each finding names its code, the file (and the line when there is one),
and a `fix:` or a `do:` line. Both outputs above come from the TypeScript
engine. The Ruby engine finds the same mistakes, with these differences:

- For the feature file, it prints the findings in another order. Its
  `undefined-step` message does not suggest the quotes, and it gives `do:
  nuka scaffold --feature features/mistakes.feature` instead. `nuka
  scaffold` writes a step file for each line that no step matches.
- For the step files, each finding carries the line of `run`, for
  example `features/steps/add_todo.rb:12`. The `fixture-structural-violation`
  finding also lists the snake_case names (`base_url`, `page_as`,
  `require_env`, `result_of`), and gives `fix: Name a known fixture as a
  keyword argument.`

`nuka check --codes` lists every finding code with a one-line description.
