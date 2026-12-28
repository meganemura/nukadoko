# Testing a web app

[The tutorial](tutorial.md) tests a command line program. This page is
for a program that is a server: an HTTP API, a page in a browser, or a
Rails app. It shows how nukadoko starts the server, how a step reaches
it, and what each step record keeps. Every step and config pair ran in
both engines. The Rails section uses the Ruby engine only.

## The program under test

The program under test on this page is a small todo API,
[typescript/examples/todo/app/server.ts](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/todo/app/server.ts).
It keeps the todos in memory and listens on the port that `--port`
names. It answers these routes, among others: `GET /todos`,
`POST /todos`, `GET /todos/<id>`, and `PATCH /todos/<id>`. It also
writes one line for each request. The line starts with the
`traceparent` header, a trace id that nukadoko puts on each request a
step sends:

<!-- engine: neither -->
```ts
  return createServer(async (req, res) => {
    console.log(`[${req.headers.traceparent ?? "-"}] ${req.method} ${req.url}`);
```

The config's `program` is a function. It returns a table that tells
nukadoko how to start the program. Here the program is `app/server.ts`
in the project:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    { serve: { command: "node app/server.ts --port {port}", ready: "/todos" } }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
  }),
});
```

A system is one copy of the program that a run starts, with its own port
and its own directory. A run starts one system, or one for each
environment that the config's `environments` names
([Systems](spec.md#systems)). For each system, nukadoko does these steps:

1. It finds a free port and puts it where the command says `{port}`.
2. It starts the command. The command is split on whitespace and runs
   with no shell. A command that needs a shell is written as
   `["sh", "-c", "..."]`.
3. It sends `GET` to `ready` until the answer is 2xx. The default is `/`.
   This program answers 404 on `/`, so the config names `/todos`.
4. It runs the scenarios, and every step reaches the same program.
5. It stops the program and the processes the program started.

A program that reads its port from the environment gets it through the
`env` field of `program`, for example `env: { PORT: "{port}" }`. The
field has the same name and shape in both engines. nukadoko sets no
variable that the program does not ask for. `nuka run` names the URL
and the program's log on stderr:

```text
system default: serve started: node app/server.ts --port 37139, waiting for http://localhost:37139/todos
system default: serve 0.1s, http://localhost:37139  (log .nukadoko/runs/run-20261203-235017-2z3j/systems/default/main/program.log)
```

`program.log` holds what the program printed. A program that exits
before `ready` answers fails the run with `program-start-failed` and the
end of that log. For a program that nukadoko does not start, such as a
staging deploy, `url` replaces `serve`. "Program" in
[the spec](spec.md#program) has every field, the limits, and the
placeholders.

## An HTTP API

Here the program under test answers `/greet/<name>` with the text `Hello, <name>!`. `program` starts it on a free port (`port: "auto"`, the default) and passes that port in `PORT`:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      serve: { command: "ruby src/server.rb" },
      env: { PORT: "{port}" },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node src/server.ts" },
    env: { PORT: "{port}" },
  }),
});
```

The command splits on whitespace with no shell, and `ready` defaults to `/`. Two runs started at once can still race for the same free port: a server that cannot listen and exits fails its system, or, when the other run's server already answered its ready check, is reported as `program-exited` when the system stops. `program` also takes `build` and `prepare` commands, a per-system directory (`{dir}`), and `url` for a server nukadoko does not start ([Fresh data for each run](#fresh-data-for-each-run), [Program](spec.md#program)).

With this feature:

```gherkin
# features/greet.feature
Feature: greet API

  Scenario: greets by name
    When I request the greeting for "Ada"
    Then the greeting is "Hello, Ada!"
```

scaffold the When step and its Then, and the scenario runs with no edit. The When step sends its request through the `request` fixture. In TypeScript that is Playwright's `request`, so install `playwright` too ([Install](../README.md#install)):

```sh
nuka scaffold get-greeting --pattern "I request the greeting for {name:string}" --request "GET /greet/{name}"
nuka scaffold greeting-is --pattern "the greeting is {text:string}" --then --from get-greeting.body
```

`get-greeting` sends one `GET` call through `request` and returns `status` and `body` (the response text), recorded in the step record's `http.jsonl`.

`--request "<METHOD> <path>"` resolves the path against the program's URL. Each `{key}` in the path inserts that args key's value as written, and `--body <key>` sends an args key (such as the line's `docstring`) as the request data. A value the request does not read throws by name until it is placed. The scaffolded step declares that it mutates: the HTTP method does not prove a write, so mark it false when the request changes nothing.

## Calling the program with fetch

A step can call the program with the language's own HTTP client instead (`Net::HTTP` in Ruby, `fetch` in TypeScript), which needs nothing installed. `base_url` (`baseURL` in TypeScript) holds the URL of the program above:

```ruby
# features/steps/get_greeting.rb
class GetGreeting < Nukadoko::Step
  description "GET /greet/<name> from the program under test"
  pattern "I request the greeting for {name:string}"
  args { string :name }
  returns do
    number :status
    string :message
  end

  def run(base_url:, args:)
    response = Net::HTTP.get_response(URI("#{base_url}/greet/#{URI.encode_www_form_component(args.name)}"))
    { status: response.code.to_i, message: JSON.parse(response.body)["message"] }
  end
end
```

```ts
// features/steps/get-greeting.ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "GET /greet/<name> from the program under test",
  pattern: "I request the greeting for {name:string}",
  args: z.object({ name: z.string() }),
  returns: z.object({ status: z.number(), message: z.string() }),
  async run({ baseURL }, { name }) {
    const response = await fetch(`${baseURL}/greet/${encodeURIComponent(name)}`);
    const body = (await response.json()) as { message: string };
    return { status: response.status, message: body.message };
  },
});
```

Each call lands in the step record's `http.jsonl` with its request and response bodies, the same as a `request` call.

Scaffold the Then step with `nuka scaffold message-is --pattern "the message is {text:string}" --then --from get-greeting.message`. The message carries no newline, so its claim needs no `view` and runs as scaffolded, with no edit. The feature:

```gherkin
# features/greet.feature
Feature: greet API

  Scenario: greets by name
    When I request the greeting for "Ada"
    Then the message is "Hello, Ada!"
```

## A step that sends a request

The `request` fixture sends a request to the program. A path joins the
program's URL, which the `baseURL` fixture holds (`base_url` in Ruby,
which also accepts `baseURL`). This step is from the `todo` conformance case:

```ruby
class AddTodo < Nukadoko::Step
  pattern "a todo titled {title:string} is added"
  description "Create a todo via POST /todos and return the created record"
  args { string :title, "The title of the todo to create" }
  returns do
    string :id, "The id the server assigned"
    string :title, "The title as the server stored it"
    boolean :done, "Whether the todo is done; false for a new one"
  end
  mutates true

  def run(request:, args:)
    request.post("/todos", data: { title: args.title }).json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "a todo titled {title:string} is added",
  description: "Create a todo via POST /todos and return the created record",
  args: z.object({ title: z.string().describe("The title of the todo to create") }),
  returns: z.object({
    id: z.string().describe("The id the server assigned"),
    title: z.string().describe("The title as the server stored it"),
    done: z.boolean().describe("Whether the todo is done; false for a new one"),
  }),
  mutates: true,
  async run({ request }, args) {
    const res = await request.post("/todos", { data: { title: args.title } });
    return res.json();
  },
});
```

In TypeScript, `request` is Playwright's own `APIRequestContext`, so the
project needs the `playwright` package but no browser
([Install a browser](#install-a-browser)). In Ruby, `request` uses
`Net::HTTP` and needs nothing more.

The step record keeps `http.jsonl`, with one line for each request. The
line holds the request body and the response body:

```json
{"method":"POST","url":"http://localhost:37139/todos","declared_url":"/todos","status":201,"duration_ms":5,"via":"request","traceparent":"00-1d8d9d3a57209c5506c4e9241e3497db-e7cefde795943ba6-01","traceparent_sent_to":["http://localhost:37139"],"request_body":{"text":"{\"title\":\"Walk the dog\"}","bytes":24},"response_body":{"text":"{\"id\":\"d6590efc-47bf-43ae-87da-c24b8beb7a4e\",\"title\":\"Walk the dog\",\"done\":false}","bytes":81}}
```

The step record also keeps `program-log.main.txt`: the lines of
`program.log` that carry the trace id of this step, `main` being the name
of a program's one service. Here that is
`[00-1d8d9d3a57209c5506c4e9241e3497db-e7cefde795943ba6-01] POST /todos`.

[`nuka scaffold`](commands.md#nuka-scaffold) also accepts `--body <key>` with
`--request` to send an args key as the request body. Write the feature line
first so scaffold can see its doc string:

```gherkin
Scenario: a todo posted as JSON is created
  When I post this todo:
    """
    {"title": "Buy milk"}
    """
  Then the response status is 201
```

```sh
nuka scaffold post-todo --pattern "I post this todo:" --request "POST /todos" --body docstring
nuka scaffold status-is --pattern "the response status is {code:int}" --then --from post-todo.status
```

`--from post-todo.status` fills an args key of the Then step from the
`status` that `post-todo` returns, and the scenario passes with no edit.
As above, mark `mutates` false when a request changes nothing.

Calls made with `Net::HTTP` in Ruby or `fetch` in TypeScript are recorded
in `http.jsonl` with `via` set to `net/http` or `fetch`. This read-only
step is from the `http-api` conformance case, whose program lists items at
`/items`:

```ruby
class ListItems < Nukadoko::Step
  description "GET /items"
  pattern "I request the item list"
  returns do
    number :status, "HTTP status"
    unknown :body, "The parsed JSON response"
  end
  mutates false

  def run(baseURL:, args:)
    res = Net::HTTP.get_response(URI("#{baseURL}/items"))
    { status: res.code.to_i, body: JSON.parse(res.body) }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "GET /items",
  pattern: "I request the item list",
  args: z.object({}),
  returns: z.object({
    status: z.number().describe("HTTP status"),
    body: z.unknown().describe("The parsed JSON response"),
  }),
  mutates: false,
  async run({ baseURL }) {
    const res = await fetch(`${baseURL}/items`);
    return { status: res.status, body: await res.json() };
  },
});
```

## Install a browser

A step that uses `page` needs the Node `playwright` package and a
browser. A TypeScript step that uses `request` needs the package, but no
browser. The two engines install them in different ways.

In a TypeScript project, add the `playwright` package at the version
that nukadoko is tested against, and install Chromium:

<!-- engine: typescript -->
```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

Without the package, `nuka check` reports `playwright-missing` for each
line that needs it, and prints the install command.

A Ruby project also needs Node (20 or later, for this Playwright) and
the same Node package. The gem drives the browser through its
dependency `playwright-ruby-client`. That client starts the driver of
the Node package, by default with `npx playwright`. In a project with no
`package.json`, `npm install` writes one:

<!-- engine: ruby -->
```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

In Ruby, `nuka check` does not find a missing package. Each page step
fails at run time with an error such as `Executable doesn't exist at
.../chromium_headless_shell-1255/...`, because `npx` then runs another
Playwright version. `PLAYWRIGHT_CLI` names another driver command, such
as the `node_modules/.bin/playwright` of another checkout. The browser's
launch options go in the config as `browser:`
([Ruby reference](ruby/reference.md#configuration)).

## A step that drives a page

The `page` fixture is a Playwright page whose base URL is the program's
URL. These steps are from the `shopping-list` conformance case, a page
with a form that adds an item to a list:

```ruby
class AddOnPage < Nukadoko::Step
  pattern "{name:string} is added on the page"
  args { string :name }
  mutates true

  def run(page:, args:)
    page.get_by_label("Name").fill(args.name)
    page.get_by_role("button", name: "Add").click
    page.locator("#items li", hasText: args.name).wait_for
    {}
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "{name:string} is added on the page",
  args: z.object({ name: z.string() }),
  mutates: true,
  async run({ page }, args) {
    await page.getByLabel("Name").fill(args.name);
    await page.getByRole("button", { name: "Add" }).click();
    await page.locator("#items li", { hasText: args.name }).waitFor();
    return {};
  },
});
```

Each scenario gets a new browser context, and all its steps share one
page. A page step keeps more in its step record:

- `trace.zip`: a Playwright trace of the step. `npx playwright
  show-trace` opens it.
- `http.jsonl`: the requests the page sent to the program, with
  `via` set to `page`.
- `judged/page.png` and `judged/page.aria.yml`, for a Then step: the page
  as the step read it for its [claims](writing-scenarios.md#claims).

The scenario also keeps `final.png`, a screenshot of the page when the
scenario ends. "Records" in [the spec](spec.md#records) has each field.

The browser runs headless unless the config's `browser` says otherwise.
To watch it, pass `--headed` to `nuka run`. For a walk with
[`--step`](commands.md#nuka-step), pass it when the walk starts: a walk
cannot open a window later, and a new walk runs the steps that write
again.

## Secrets and env files

`envFiles` in the config names the env files to load, for example
`envFiles: [".env"]`. The key is `envFiles` in both engines. Here `.env`
holds one line, and git does not track the file:

```text
API_KEY=sekrit123
```

A step reads a value with `requireEnv` (`require_env` in Ruby), which
fails the step when the key is missing or empty. This step only shows
the redaction: the todo program ignores the query.

```ruby
class ReadWithKey < Nukadoko::Step
  description "GET /todos with the API key from the env files"
  pattern "I read the todo list with the API key"
  returns { number :status }
  mutates false

  def run(request:, require_env:)
    response = request.get("/todos?api_key=#{require_env.("API_KEY")}")
    { status: response.status }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "GET /todos with the API key from the env files",
  pattern: "I read the todo list with the API key",
  args: z.object({}),
  returns: z.object({ status: z.number() }),
  mutates: false,
  async run({ request, requireEnv }) {
    const response = await request.get(`/todos?api_key=${requireEnv("API_KEY")}`);
    return { status: response.status() };
  },
});
```

nukadoko uses the git state of each env file to find which values are
secrets. It writes a secret as `{{secret.NAME}}` in the step record's
`record.json` and `http.jsonl`, and `record.json` lists the key under
`required_env`:

```json
{"method":"GET","url":"http://localhost:45645/todos?api_key={{secret.API_KEY}}","declared_url":"/todos?api_key={{secret.API_KEY}}","status":200,"duration_ms":23,"via":"request","traceparent":"00-7609ab4138ca8597787f0c2f06592ef2-a63b8810c7992935-01","traceparent_sent_to":["http://localhost:45645"],"response_body":{"text":"[]","bytes":2}}
```

The program does not get the env files, because they hold the steps'
secrets ([env](spec.md#env)). To give the program a value, put it in
the `env` field of `program`. "Environments and secrets" in
[the spec](spec.md#environments-and-secrets) has the rule for each file
and each form of redaction.

### A token the program issues

A token the program gives out while the scenario runs, such as a session
key or an OAuth access token, is in no env file, so nothing above
redacts it. A step that gets one registers it with `secret` (an import
from `nukadoko` in TypeScript, `Nukadoko.secret` in Ruby), which
returns the value:

```ruby
class OpenASession < Nukadoko::Step
  description "Open a session and register the key the program answers as a secret"
  pattern "a session is opened"
  returns { string :key, "The session key the program issued" }
  # Opens a session on the program.
  mutates true

  def run(request:)
    key = JSON.parse(request.post("/session").body).dig("session", "key")
    { key: Nukadoko.secret("SESSION_KEY", key) }
  end
end
```

```ts
import { defineStep, secret, z } from "nukadoko";

export default defineStep({
  description: "Open a session and register the key the program answers as a secret",
  pattern: "a session is opened",
  args: z.object({}),
  returns: z.object({ key: z.string().describe("The session key the program issued") }),
  // Opens a session on the program.
  mutates: true,
  async run({ request }) {
    const body = (await (await request.post("/session")).json()) as { session: { key: string } };
    return { key: secret("SESSION_KEY", body.session.key) };
  },
});
```

From that call on, every file of the run writes the value as
`{{secret.SESSION_KEY}}`, and so does stderr. The step's own http.jsonl
is redacted again when its record is written, so the response that
carried the key holds the token too:

```json
{"method":"POST","url":"http://localhost:33849/session","declared_url":"/session","status":200,"duration_ms":97,"via":"request","traceparent":"00-635c6505af9ec0b15ced668e5cb55ab0-3b1d0d8eff1b5354-01","traceparent_sent_to":["http://localhost:33849"],"response_body":{"text":"{\"session\":{\"key\":\"{{secret.SESSION_KEY}}\"},\"expires_in\":3600}","bytes":63},"service":"main"}
```

A token that always comes in a field of the same name needs no step
code. `secrets.redactFields` in the config names JSON keys and form
fields, and the string value of each one in a request or response body
joins the secrets as `{{secret.field:NAME}}`:

```ruby
# access_token and refresh_token are fields whose values the program
# issues; the session key is one a step registers itself.
Nukadoko.config(
  secrets: { redactFields: %w[access_token refresh_token] },
  program: -> { { serve: { command: "node server.mjs {port}", ready: "/up" } } },
)
```

```ts
import { defineConfig } from "nukadoko";

// access_token and refresh_token are fields whose values the program
// issues; the session key is one a step registers itself.
export default defineConfig({
  secrets: { redactFields: ["access_token", "refresh_token"] },
  program: () => ({ serve: { command: "node server.mjs {port}", ready: "/up" } }),
});
```

```json
{"method":"POST","url":"http://localhost:39019/form-token","declared_url":"/form-token","status":200,"duration_ms":4,"via":"request","traceparent":"00-e49af4cc5bb5f0851dc9cb0c63239b16-48f0d4da39bb646e-01","traceparent_sent_to":["http://localhost:39019"],"response_body":{"text":"refresh_token={{secret.field:refresh_token}}&token_type=bearer","bytes":55},"service":"main"}
```

There is no default list. `access_token`, `refresh_token`, `id_token`,
`client_secret`, and `password` are a good start. A file an earlier
step wrote before the token existed is not rewritten.

## Fresh data for each run

Each run starts the program again, in a new system with a directory of
its own, `{dir}`. The data is fresh for each run, not for each scenario.
Three more fields of `program` prepare the data:

- `build`: commands that run once for each run, before any system starts.
- `prepare`: commands that run once for each system, with its env, such
  as a database migration into `{dir}`.
- `setup`: a function that gets the system (`url`, `port`, `dir`, `env`,
  and more) after `ready` answers and before the first scenario.

This `setup` adds a todo, so the first scenario finds one:

```ruby
Nukadoko.config(
  program: -> {
    {
      serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
      setup: ->(system) { Net::HTTP.post(URI("#{system.url}/todos"), JSON.generate(title: "Water the plants")) },
    }
  },
)
```

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
    setup: async (system) => {
      await fetch(`${system.url}/todos`, { method: "POST", body: JSON.stringify({ title: "Water the plants" }) });
    },
  }),
});
```

All scenarios of a system reach the same program, so the state that one
scenario writes stays for the next. A scenario that reads state makes it
first, and claims only on what it made. "Program" in
[the spec](spec.md#program) has each phase and its limit.

## In a Rails app

This section uses the Ruby engine. The `program` fields are the same in
a TypeScript config. Add the gem to the test group of the Gemfile, and
run `nuka init`. When the `Rakefile` has no `scenarios` task, `init`
adds one:

<!-- engine: ruby -->
```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
bundle exec nuka init
```

The program starts the Rails server in the test environment. Each system
gets a new SQLite database in its own directory, and `prepare` makes the
schema before the server starts. `/up` is the health check of a new
Rails app:

<!-- engine: ruby -->
```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      env: { RAILS_ENV: "test", DATABASE_URL: "sqlite3:{dir}/test.sqlite3" },
    }
  },
)
```

A step sends what the controller expects, for example
`request.post("/todos", data: { todo: { title: args.title } })`.
`bundle exec rake scenarios` prints the command it runs, then the run:

```text
bundle exec nuka run
system default: prepare started: bin/rails db:prepare
system default: serve started: bin/rails server -p 38195, waiting for http://localhost:38195/up
system default: prepare 1.3s, serve 1.6s, http://localhost:38195  (log .nukadoko/runs/run-20261204-001418-pufs/systems/default/main/program.log)
scenario 1/1  features/todos.feature:3  an added todo is in the list
  step 1/2  passed  0.1s  a todo titled "Buy milk" is added
  step 2/2  passed  0.1s  the todo list includes "Buy milk"
```

In the test environment, Rails writes its request log to
`log/test.log`, not to `program.log`. Do not give `bin/rails server` the
`-d` flag. The command then exits before `ready` answers, the system
fails with `program-start-failed`, and the server stays in the
background after the run.

## Several services

A program can be more than one server, such as a shop that calls a
billing service. `services` names each one,
with its own `serve`, `env`, and the other fields, and `root`, the
directory its commands run in. `primary` names the service the steps
reach through `page`, `request`, and `baseURL`. Every port is chosen
before any service starts, so `{service.<name>.url}` hands one service
the other's address:

```ruby
# nukadoko.config.rb
Nukadoko.config(program: lambda {
  {
    primary: "shop",
    services: {
      shop: {
        serve: { command: "node relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "shop", PEER_URL: "{service.billing.url}" }
      },
      billing: {
        root: "billing",
        serve: { command: "node ../relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "billing", PEER_URL: "{service.shop.url}" }
      }
    },
    environments: {
      local: {},
      staging: { services: { shop: { url: "https://shop.staging.acme.example" }, billing: { url: "https://billing.staging.acme.example" } } }
    },
    defaultEnvironments: ["local"]
  }
})
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    primary: "shop",
    services: {
      shop: {
        serve: { command: "node relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "shop", PEER_URL: "{service.billing.url}" },
      },
      billing: {
        root: "billing",
        serve: { command: "node ../relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "billing", PEER_URL: "{service.shop.url}" },
      },
    },
    environments: {
      local: {},
      staging: { services: { shop: { url: "https://shop.staging.acme.example" }, billing: { url: "https://billing.staging.acme.example" } } },
    },
    defaultEnvironments: ["local"],
  }),
});
```

A step reaches a service other than the primary one through the
`services` fixture, by name, and never writes a URL of its own:

```ruby
def run(request:, services:)
  { name: request.get("#{services[:billing].url}/whoami").json["name"] }
end
```

```ts
async run({ request, services }) {
  const response = await request.get(`${services.billing!.url}/whoami`);
  return { name: ((await response.json()) as { name: string }).name };
},
```

So `nuka run` starts both services and `nuka run --env staging` runs the
same scenarios and steps against the deployed ones, starting nothing.
Each service has its own `program.log`, under
`systems/<environment>/<service>/`, and each step record keeps the lines
of each one that carry its trace id, in `program-log.<service>.txt`: a
request shop passes on to billing with its `traceparent` is the step's in
billing's log too. A `root` outside the repository, such as `../billing`
for a clone beside it, is a checkout: `nuka run --base` builds it once
for head's system and the base's, and the run summary names the commit it
had. "Services" in [the spec](spec.md#services) has every rule.

## A test API

A system nukadoko starts has the program's command line at hand, so a
step can seed data with `bin/rails runner`. A deployed environment does
not: nothing of the program is on the machine the scenarios run on. One
suite has to work in both, so declare `stepsReach: "url"` and let the
steps reach the program only at its URL:

```ruby
# nukadoko.config.rb
Nukadoko.config(program: lambda {
  {
    stepsReach: "url",
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    env: { RAILS_ENV: "test" },
    setup: ->(system) {
      answer = Net::HTTP.post(URI("#{system.url}/test/tenants"),
                              JSON.generate({ flags: system.conditions }),
                              "content-type" => "application/json")
      { tenant: JSON.parse(answer.body)["tenant"] }
    },
    environments: {
      local: {},
      staging: { url: "https://staging.acme.example" }
    },
    defaultEnvironments: ["local"]
  }
})
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    stepsReach: "url",
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    env: { RAILS_ENV: "test" },
    setup: async ({ url, conditions }) => {
      const answer = await fetch(`${url}/test/tenants`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ flags: conditions }),
      });
      return { tenant: ((await answer.json()) as { tenant: string }).tenant };
    },
    environments: {
      local: {},
      staging: { url: "https://staging.acme.example" },
    },
    defaultEnvironments: ["local"],
  }),
});
```

`setup` runs once for each system, after `ready` answers and before the
first scenario, and what it returns reaches every step as the
`setupResult` fixture. One system is then one test tenant, so two runs
against the same staging environment do not read each other's data.

The program provides what the command line used to: a small API that
creates a tenant, seeds its data, and switches its flags, mounted in the
test and staging builds and nowhere else.

<!-- engine: neither -->
```ruby
# config/routes.rb
post "/test/tenants" => "test_tenants#create" if Rails.configuration.x.test_api
```

A step reads the tenant from `setupResult` and sends it with each
request, so the program answers for that tenant alone:

```ruby
def run(request:, setup_result:)
  answer = request.get("/todos", headers: { "x-tenant" => setup_result["tenant"] })
  { titles: answer.json.map { _1["title"] } }
end
```

```ts
async run({ request, setupResult }) {
  const answer = await request.get("/todos", { headers: { "x-tenant": setupResult.tenant } });
  return { titles: ((await answer.json()) as { title: string }[]).map((todo) => todo.title) };
}
```

In a system that declares `"url"`, `runCommand`
(`Nukadoko.run_command` in the gem) starts nothing and throws instead,
wherever it is called, and `nuka check` reports a step whose body calls
it as a `steps-reach-command` note before anything runs:
`nuka check --fail-on steps-reach-command` makes that note fail a job.
An environment of its own may open the door again with
`stepsReach: "any"`, for the system a team starts on its own machine.
"Steps reach" in [the spec](spec.md#steps-reach) has every rule.

## Where to go next

- [Running scenarios](running.md): concurrency, repeat, shuffled order,
  environments, and `--base`.
- [Reports](reports.md): run summaries, Allure results, and cucumber-messages.
- [CI](ci.md): run scenarios on every pull request, browser projects included.
- [Commands](commands.md): every `nuka` command and its flags.
- [Specification](spec.md): full rules for programs, services, secrets,
  records, and steps reach.
- [Writing scenarios](writing-scenarios.md): how to word feature lines and
  claims.
- [Ruby reference](ruby/reference.md) and
  [TypeScript reference](typescript/reference.md): fixtures and program
  details for each engine.

[Japanese](web-app.ja.md)
