# Worked example: a command-line program in Ruby

The project of `../../typescript/examples/cli.md`, with its steps in
Ruby. Every step file below is a file of `conformance/cases/cli/steps-rb/`
in the nukadoko repository, which CI runs against the gem, and every
output block is copied from a real run of that project with the gem
under Ruby 3.4. The rules it follows are in `../../scenario-rules.md`, and
the shape of a Ruby step file is in `../step-files.md`.

## The ticket

`tally <file.csv> [--json]` sums amounts per category. The output is one
`category: total` line per category, sorted by name. `--json` prints the
same totals as one object. A file that cannot be read exits 2 with `tally:
cannot read <file>`. A line that is not `category,amount` exits 3 with
`tally: bad line: <line>`. The program is `src/cli.ts`, which `node` runs.

## The feature

`features/tally.feature`. Every expected value comes from the ticket.

```gherkin
Feature: tally sums amounts per category

  Scenario: totals per category, sorted by name
    Given a file "input.csv" with these lines
      """
      rent,100
      food,3
      food,2.5
      """
    When I run tally with "input.csv"
    Then it exits with 0
    And the output is
      """
      food: 5.5
      rent: 100
      """

  Scenario: a file that cannot be read
    Given an empty directory
    When I run tally with "missing.csv"
    Then it exits with 2
    And the error says "tally: cannot read missing.csv"
```

The project's feature has two more scenarios of the same shape: `--json`,
and a malformed line that exits 3.

## The steps

The two Givens each return a fresh `scratch.dir`, which the engine
removes when the scenario ends. `features/steps/a_csv_file_with.rb`:

```ruby
# conformance/cases/cli/steps-rb/a_csv_file_with.rb
class ACsvFileWith < Nukadoko::Step
  description "Write the docstring to a named file in a fresh scratch directory"
  pattern "a file {name:string} with these lines"
  args do
    string :name, "The file name, relative to the scratch directory"
    string :lines, "The file's contents, verbatim"
  end
  returns do
    string :dir, "The scratch directory the file was written in"
    number :bytes, "Size of the file written, in bytes"
  end
  # Writes only inside the scenario's own scratch directory, which is removed after it.
  mutates false

  def run(scratch:, args:)
    dir = scratch.dir
    body = args.lines.end_with?("\n") ? args.lines : "#{args.lines}\n"
    File.write(File.join(dir, args.name), body)
    { dir: dir, bytes: body.bytesize }
  end
end
```

`an-empty-directory` is the same with no file: `def run(scratch:, args:)
= { dir: scratch.dir }`.

The When reads `dir` from whichever Given ran and runs the program there.
`features/steps/run_tally.rb`:

```ruby
# conformance/cases/cli/steps-rb/run_tally.rb
class RunTally < Nukadoko::Step
  description "Run tally with these arguments in the directory an earlier step prepared"
  pattern "I run tally with {argv:string}"
  args do
    string :argv, "Arguments after `tally`, separated by spaces"
    field :dir, ACsvFileWith.returns[:dir]
  end
  from dir: [[ACsvFileWith, :dir], [AnEmptyDirectory, :dir]]
  returns do
    number :exitCode, "The process exit code", null: true
    string :stdout, "Everything the process wrote to stdout"
    string :stderr, "Everything the process wrote to stderr"
  end
  # Runs the program under test in a scratch directory a Given step made.
  mutates false

  def run(args:) = Nukadoko.run_command("node", [File.expand_path("src/cli.ts"), *args.argv.split], cwd: args.dir)
end
```

Each Then reads one key of `run-tally` through `from` and declares one
claim on it, with no `run`. `features/steps/output_is.rb`:

```ruby
# conformance/cases/cli/steps-rb/output_is.rb
class OutputIs < Nukadoko::Step
  description "stdout is exactly the docstring, ignoring a trailing newline"
  pattern "the output is"
  args do
    string :expected, "The expected stdout, verbatim"
    field :stdout, RunTally.returns[:stdout]
  end
  from stdout: [RunTally, :stdout]
  # The program ends its output with a newline that the feature line does not show.
  claims [{ actual: "stdout", view: "text", compare: "equal", expected: "expected" }]
end
```

`features/steps/error_says.rb` claims the first line of stderr:

```ruby
# conformance/cases/cli/steps-rb/error_says.rb
class ErrorSays < Nukadoko::Step
  description "The first line of stderr is exactly this"
  pattern "the error says {text:string}"
  args do
    string :text, "The expected first line of stderr"
    field :stderr, RunTally.returns[:stderr]
  end
  from stderr: [RunTally, :stderr]
  claims [{ actual: "stderr", view: "lines", at: "0", compare: "equal", expected: "text" }]
end
```

`exits-with` is the same shape on `exitCode`, with `{code:int}` and
`compare: "equal"`.

## The commands, in order

A producer declares its key in `returns` before a consumer is scaffolded
`--from` it. Scaffolding `run-tally` while `a-csv-file-with` was still a
stub:

```
$ bundle exec nuka scaffold run-tally --pattern 'I run tally with {argv:string}' --command src/cli.ts --from a-csv-file-with.dir --argv argv
refused	step-inputs-invalid	-	Refusing to scaffold: a-csv-file-with declares no returns, so it has no key to chain; declare returns with "dir" in features/steps/a_csv_file_with.rb
  fix: Add a returns block with dir to features/steps/a_csv_file_with.rb and return dir from its run().
  do: nuka scaffold run-tally --pattern 'I run tally with {argv:string}' --command src/cli.ts --from a-csv-file-with.dir --argv argv
```

Once both Givens returned `dir`, one command wrote the When:

```
$ bundle exec nuka scaffold run-tally --pattern 'I run tally with {argv:string}' --command src/cli.ts --from a-csv-file-with.dir --from an-empty-directory.dir --cwd dir --argv argv
features/steps/run_tally.rb
```

It wrote the `from` entry, `cwd: args.dir`, the split of `argv`, and
`returns`, and it runs the entry point with the Ruby that runs `nuka`:

```ruby
class RunTally < Nukadoko::Step
  CLI = File.expand_path("src/cli.ts")
  # ...
  def run(args:)
    Nukadoko.run_command(RbConfig.ruby, [CLI, *args.argv.split], cwd: args.dir)
  end
end
```

`src/cli.ts` is not Ruby, so the first run failed at the exit code:

```
  step 2/4  passed  0.3s  I run tally with "input.csv"
  step 3/4  failed  0.0s  it exits with 0
      claim broken: 1 (from:run-tally@16.exitCode) equal 0 (sentence:code)
```

Putting `"node"` in place of `RbConfig.ruby` fixed it. A program in
another Ruby project keeps `RbConfig.ruby` (or its `bin/` script) and adds
`unbundled: true`: the program otherwise inherits the environment `bundle
exec` gave `nuka`, which names `nuka`'s Gemfile and not the program's.
The descriptions and `mutates false` are by hand: the scaffold writes
`mutates true`, because it cannot know what a program writes, and `tally`
writes nothing outside the scratch directory.

Each Then came from one command with `--then` and `--from`, such as
`bundle exec nuka scaffold output-is --pattern 'the output is' --then
--from run-tally.stdout`. A red run, with `rent: 101` in the docstring of
the first scenario, carries both values and where each came from:

```
  step 4/4  failed  0.0s  the output is
      claim broken: "food: 5.5\nrent: 100" (from:run-tally@16.stdout as text) equal "food: 5.5\nrent: 101" (sentence:expected); first difference at line 2: actual "rent: 100", expected "rent: 101"
```

The run that passed:

```
$ bundle exec nuka check
ok: no issues found
$ bundle exec nuka run
...
4 scenarios: 4 passed, 0 failed  (0s)
```
