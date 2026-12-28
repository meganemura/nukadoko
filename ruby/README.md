# nukadoko for Ruby

[![Gem Version](https://img.shields.io/gem/v/nukadoko?logo=rubygems)](https://rubygems.org/gems/nukadoko)

The Ruby engine of [nukadoko](../README.md): typed step contracts for Gherkin, written in Ruby, so a scenario can be told wrong before it runs. It reads the same feature files as the TypeScript engine and must judge them the same way; the cases in [`../conformance/`](../conformance/README.md) hold it to that. Shared concepts (features, claims, runs, step records, and verdicts) are documented once in the [project README](../README.md) and the [documentation site](https://meganemura.github.io/nukadoko/). This page covers what only the Ruby engine needs.

Passes every scenario under `conformance/engine/` and every case under `conformance/cases/`. For what differs from the TypeScript engine, see [../docs/ruby/reference.md](../docs/ruby/reference.md#not-in-this-engine) and the Ruby section of [../llms.txt](../llms.txt).

## Install

Ruby 3.4 or later. Add the gem to the Gemfile of the project under test:

```ruby
gem "nukadoko", group: :test
```

Run `bundle install`, then `bundle exec nuka init` to create `nukadoko.config.rb`, an empty `features/steps/`, and `.gitignore` entries for `.nukadoko/` and `.env` files. If `Rakefile` has no `scenarios` task, `init` adds one that runs `bundle exec nuka run` so people and CI can run `rake scenarios`.

**nukadoko 0.7.0 and later** bundle the skills and offer [Rails Hyperdrive](https://github.com/rails-hyperdrive/rails-hyperdrive) companion installation. For Rails apps bundling nukadoko, `bin/rails hyperdrive:init` installs them to `.claude/skills/nukadoko/SKILL.md`, `.claude/skills/nukadoko-dev-tasks/SKILL.md`, and `.claude/skills/nukadoko-verification/SKILL.md`.

## A step

One step per file under `features/steps/`. The file name is the step name (`add_todo.rb` is `add-todo`).

```ruby
class AddTodo < Nukadoko::Step
  pattern "a todo titled {title:string} is added"
  args { string :title, "The title of the todo to create" }
  returns do
    string :id
    string :title
    boolean :done
  end

  def run(request:, args:)
    request.post("/todos", data: { title: args.title }).json
  end
end
```

- Fields accept `null: true`, `enum`, `optional: true`, `default:`, `min:`, `max:`, `positive: true`, `negative: true`, `array`, `strings`, `numbers`, `integers`, and `each:`. Undeclared returned keys are dropped and listed in `returns_dropped`.
- Keyword arguments of `run` (or `observe`, in a Then step) name the fixtures the step needs; `nuka check` reads them via `Method#parameters` without calling the body. Snake_case aliases (`base_url`, `require_env`, `page_as`, `result_of`) keep RuboCop happy.
- `from` fills an args key from an earlier step's `returns` by referencing the step class and key (for example, `from stdout: [RunGreet, :stdout]`).
- A Then step declares `claims` and an `observe` that reads the system. nukadoko judges the claims; `poll timeout_ms:` and `settled:` re-read `observe` until every claim holds twice in a row.
- `Nukadoko.fixture` in `nukadoko.config.rb` adds a project fixture, and `use` marks where teardown starts (`scope: :process` shares one value per environment run). `parts` declares steps callable via `call.`.

For the full DSL, `program:`, `envFiles:`, `secrets:`, `parameterTypes:`, and `Nukadoko.run_command`, see [../docs/ruby/reference.md](../docs/ruby/reference.md). For bringing in a cucumber-ruby suite, see [../docs/ruby/migration.md](../docs/ruby/migration.md).

## Commands

The commands and flags match the TypeScript engine's, plus `nuka sig` (which writes `sig/nukadoko/steps.rbs` for Steep). See the [table in the project README](../README.md#install) and [../docs/commands.md](../docs/commands.md).

## Development

- `bundle install` in this directory.
- `bundle exec ruby ../conformance/run-rb.rb` runs every conformance case under this engine.
- `bundle exec bin/test` runs the unit tests and the Hegel property tests under `test/hegel/`. The gem needs Ruby 3.4 or later.
- `bundle exec rbs-inline --output=sig/generated lib` writes the signatures from the `#:` and `# @rbs` comments in `lib/`, and `bundle exec steep check` checks `lib/` against them. Commit what rbs-inline writes. `sig/nukadoko.rbs` holds what rbs-inline cannot write, and `sig-deps/` holds the parts of other gems that ship no signature.

---

[Japanese](README.ja.md)
