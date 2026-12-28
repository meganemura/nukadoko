# Migrating a cucumber-ruby suite

For teams with an existing cucumber-ruby suite under `features/`. Your step
definitions and support files load as they are, with no import edit, so you
can run the suite on nukadoko's harness first and promote steps to
`Nukadoko::Step` one at a time.

For other starting points (cucumber-js or Playwright Test, both handled by
the TypeScript engine), see [../migrating.md](../migrating.md). For the full
Ruby API reference, see [reference.md](reference.md).

## Stage 0: Install and initialize

The Ruby engine requires Ruby 3.4 or later. Add the gem to the `Gemfile` of
the project under test, install it, and run `init` from the project root:

```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
bundle exec nuka init
```

`nuka init` refuses to run if `nukadoko.config.rb` already exists. Otherwise
it writes:

- `nukadoko.config.rb`, calling `Nukadoko.config`.
- An empty `features/steps/` directory for promoted `Nukadoko::Step` files.
- `.gitignore` entries for `.nukadoko/`, `.env`, `.env.*`, and
  `!.env.example` (skipping any entry already covered).
- A `scenarios` task in `Rakefile` running `bundle exec nuka run`, if a
  `Rakefile` exists and does not already define `scenarios`. No `Rakefile` is
  created when one is absent.

It prints a note on stderr if `Gemfile` does not list `gem "nukadoko"`, then
runs a self-check that loads the config and `features/steps/`.

If the suite starts a server, declare it in `nukadoko.config.rb` under
`program:` (or pass `url:` for a server nukadoko does not start):

```ruby
Nukadoko.config(
  program: -> { { serve: { command: "bin/rails server -p {port}", ready: "/up" } } },
)
```

See [reference.md#program](reference.md#program) for every `program:` field.

## Stage 1: Run existing cucumber-ruby steps

Every `*.rb` file under `features/` loads automatically in cucumber-ruby's
order:

1. `features/support/env.rb`
2. The rest of `features/support/`
3. Every other `*.rb` file under `features/`, including `features/steps/`

The compat door defines `Given`, `When`, `Then`, `And`, `But`, `Before`,
`After`, `AfterStep`, `BeforeAll`, `AfterAll`, `World`, and `ParameterType`
at the top level:

```ruby
World(BasketHelpers)

Before("@tagged") do
  @tagged = true
end

When("I add {int} apples") do |count|
  count.times { @basket << "apple" }
end

When("I add these fruits:") do |table|
  table.hashes.each { |row| row["count"].to_i.times { @basket << row["name"] } }
end
```

Check and run the suite with `bundle exec nuka check` and
`bundle exec nuka run`. Each compat step is named `compat: <pattern>`, where
`<pattern>` is a cucumber-expression string (sharing the same parameter type
registry as typed steps) or a `/.../` `Regexp`.

- `nuka steps` lists each compat step as `compat`.
- `nuka describe` reports that it has no contract.
- `nuka do` refuses to run it alone (`compat-step-not-runnable`). Promote
  the step to `Nukadoko::Step` to run it via `nuka do`.
- A compat step bound in `Then` position judges by raising or not, so
  `nuka check` reports the `then-compat-step` warning and `run.json` records
  `judged_by: "compat"` for that scenario.

What the Ruby compat door accepts and refuses:

| Area | Accepted | Refused or limited |
| --- | --- | --- |
| Steps | `String` or `Regexp` patterns; matched values then table or doc string | Options hash on step definitions (rejected at load time); unmatched block parameters fail the step |
| Tables | `DataTable` with `raw`, `rows`, `hashes`, `symbolic_hashes`, `rows_hash`, `transpose`, `cells_rows` (stored as raw rows in step record) | `diff!`, `map_headers!`, and `map_column!` are refused |
| World | `World(Module)` and one `World { MySystem.new }` block; `log`, `attach` (into `attachments`), and `step "text"` (runs inside calling step's record) | Namespaced `World`, a second `World` block, `steps` with Gherkin text, and `skip_this_scenario` are refused; `pending` fails with error kind `unsupported` |
| Hooks | `Before`, `After`, `AfterStep` with `@tag` or `not @tag` (all listed tags must hold) and optional `name:`; `BeforeAll`, `AfterAll` with optional `name:` (once per environment pass, no World, parent process of `--concurrency`; failure is `hook-failed`) | Wider tag expressions (`unsupported-hook-tag-expression`); `Around`, `InstallPlugin`, and `AfterConfiguration` are refused at load time |

A file that raises while loading is reported as `step-file-import-failed`,
and the remaining files still load. See
[reference.md#compat-steps-the-migration-door](reference.md#compat-steps-the-migration-door)
for the complete list of hook arguments and edge cases.

## Stage 2: Opt into measured browser and HTTP

Inside a compat step, call `open_page` and `open_request` to obtain the page
and request objects that nukadoko manages:

- Requests sent through `open_request` and browser activity on `open_page`
  are recorded as that step's trace, screenshots, and HTTP log (`http.jsonl`).
- `open_page` and `open_request` work inside steps only, never inside hooks.
- A Capybara `page` started by existing glue continues to run, with no trace.

Keep this measurement limit in mind: Ruby instance variables have no accessor
to wrap, so the engine does not measure World reads and writes. A Ruby compat
step record has no `world` field.

## Stage 3: Promote steps to Nukadoko::Step

Typed step files under `features/steps/` load alongside compat glue, so a
single scenario can mix compat and `Nukadoko::Step` steps. Keep the suite
running throughout, and delete a compat definition only after its typed
replacement passes.

Write one `Nukadoko::Step` subclass per file under `features/steps/`, using
`snake_case` for the filename and matching `CamelCase` for the class name
(for example, `an_item_exists.rb` defines `AnItemExists`):

```ruby
class AnItemExists < Nukadoko::Step
  description "Create an item through the API so a later step can read it"
  pattern "an item named {name:string} exists"
  args { string :name, "The item's name" }
  returns do
    number :id, "The id the API assigned"
    object :body, "The item as the API answered it" do
      number :id
      string :name
    end
  end

  def run(baseURL:, args:)
    res = Net::HTTP.post(URI("#{baseURL}/items"), JSON.generate(name: args.name))
    raise %(creating "#{args.name}": status #{res.code.to_i}, not 201) unless res.code.to_i == 201

    item = JSON.parse(res.body)
    { id: item["id"], body: item }
  end
end
```

Promote producers before consumers:

1. Move values previously stored on World instance variables into `returns`
   and read them downstream with `from`.
2. Promote `Then` steps into claim steps declaring `claims` and `observe`
   instead of `run` (see [../spec.md#claims](../spec.md#claims)).
3. Use `nuka check` to track remaining `then-compat-step` warnings, and run
   promoted steps alone with `nuka do`.
4. Run `nuka sig` to write `sig/nukadoko/steps.rbs` so Steep catches
   undeclared `args` reads or mismatched return shapes.

See [reference.md](reference.md) for schemas, `parts`, fixtures, and `poll`,
and [../writing-scenarios.md](../writing-scenarios.md) for step authoring
examples.

## The way back

Unpromoted compat steps remain plain cucumber-ruby definitions and support
files. Removing `nukadoko.config.rb` and the `nukadoko` gem (and restoring
any `open_page` or `open_request` calls back to the suite's own browser or
HTTP client) leaves those files as cucumber-ruby glue.

Promoted `Nukadoko::Step` files use nukadoko's own API, and there is no
automatic reverse converter. Moving one back to cucumber-ruby is a manual
rewrite: copy the body out of `run` or `observe`, drop the `args`, `returns`,
`from`, and `claims` declarations, replace named captures in `pattern` with
cucumber-ruby captures, and store shared values back on World instance
variables.
