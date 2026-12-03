# frozen_string_literal: true

require "nukadoko"
require "fileutils"
require "json"
require "open3"
require "rbconfig"
require "tmpdir"
require "time"

# The `repeated-scenario-prefix` notes of a finished run, measured at the
# boundary they are read at: the run's own scenario entries and the step
# records they cite. The same notes as the TypeScript engine's.
class RepeatedPrefixTest < Minitest::Test
  R = Nukadoko::Engine::RepeatedPrefix

  def setup
    @dir = Dir.mktmpdir("nukadoko-prefix-")
    @scenarios = []
  end

  def teardown
    FileUtils.remove_entry(@dir)
  end

  def iso(time) = time.utc.strftime("%Y-%m-%dT%H:%M:%S.%LZ")

  # One scenario of the run, with the step records it cites written. A step
  # entry takes `ms`, and `mutates` when it declares one.
  def scenario(id:, feature:, steps:, line: 1, started_at: "2026-08-30T00:00:00.000Z", duration_ms: 10_000)
    from = Time.iso8601(started_at)
    entries = steps.each_with_index.map { |step, index| step_entry(id, index, step, from) }
    @scenarios << { scenario_record_id: id, feature: feature, line: line, scenario: id, status: "passed",
                    started_at: started_at, finished_at: iso(from + (duration_ms / 1000.0)), steps: entries }
  end

  def step_entry(id, index, step, from)
    return { text: step[:text], status: "passed", step_record_id: nil, record: nil } if step[:record] == false

    name = "step-#{id}-#{index}"
    began = from + index
    record = { started_at: iso(began), finished_at: iso(began + (step[:ms] / 1000.0)) }
    record[:mutates] = step[:mutates] if step.key?(:mutates)
    FileUtils.mkdir_p(File.join(@dir, "steps", name))
    File.write(File.join(@dir, "steps", name, "record.json"), JSON.generate(record))
    { text: step[:text], status: "passed", step_record_id: name, record: "steps/#{name}" }
  end

  def notes(features = []) = R.findings(@dir, @scenarios, features)

  # The scenarios of a feature file written in the run's directory, as the
  # run holds them: a Background is part of each scenario's steps there.
  def features_of(text, name = "features/shared.feature")
    path = File.join(@dir, name)
    FileUtils.mkdir_p(File.dirname(path))
    File.write(path, text)
    Dir.chdir(@dir) { Nukadoko::Engine.load_features([name]) }
  end

  NESTED = [{ text: "Given an account", ms: 1000 }, { text: "And the dashboard is open", ms: 2000 },
            { text: "And the report is loaded", ms: 3000 }].freeze

  def test_a_nested_family_collapses_to_the_opening_that_covers_the_most_step_executions
    scenario(id: "scn-a", feature: "features/a.feature", steps: NESTED)
    scenario(id: "scn-b", feature: "features/b.feature", started_at: "2026-08-30T00:00:01.000Z", steps: NESTED)
    found = notes
    assert_equal 1, found.size
    assert_equal ["note", "repeated-scenario-prefix", "features/a.feature"], found[0].values_at(:severity, :code, :file)
    assert_equal "2 scenarios begin with the same 3 steps, which took 12 seconds across them, 60% of this run's " \
                 "summed scenario time. The shared steps: \"Given an account\", \"And the dashboard is open\", " \
                 "\"And the report is loaded\". \"Given an account\" does not declare mutates: false, so a later " \
                 "scenario may read what this opening writes: a \"process\"-scope fixture would share that state " \
                 "between scenarios. A Background keeps the shared steps in one place and still runs them for each scenario.",
                 found[0][:message]
  end

  def test_an_opening_under_two_percent_of_the_run_is_not_reported
    %w[scn-a scn-b].each_with_index do |id, index|
      scenario(id: id, feature: "features/#{id}.feature", started_at: "2026-08-30T00:00:0#{index}.000Z",
               steps: [{ text: "Given a cheap opening", ms: 100 }])
    end
    assert_empty notes
  end

  def test_a_run_with_no_scenario_has_no_note
    assert_empty notes
  end

  def test_an_opening_one_scenario_walked_is_not_reported
    scenario(id: "scn-a", feature: "features/a.feature", steps: [{ text: "Given a unique opening", ms: 5000 }])
    assert_empty notes
  end

  def test_one_record_per_scenario_is_read_so_a_repeat_reports_nothing
    2.times do |index|
      scenario(id: "scn-#{index}", feature: "features/a.feature", started_at: "2026-08-30T00:00:0#{index}.000Z",
               steps: [{ text: "Given one opening", ms: 5000 }])
    end
    assert_empty notes
  end

  SHARED = <<~GHERKIN
    Feature: shared openings

      Scenario: alpha first
        Given a list
          """
          alpha
          """
        When the list is read
        Then it is shown

      Scenario: beta
        Given a list
          """
          beta
          """
        When the list is read
        Then it is shown

      Scenario: alpha again
        Given a list
          """
          alpha
          """
        When the list is read
        Then it is shown

      Scenario Outline: posting
        When the body is posted
          """
          <body>
          """
        Then the status is <status>

        Examples:
          | body | status |
          | a    | 200    |
          | b    | 400    |
  GHERKIN

  LIST = [{ text: "a list", ms: 3000 }, { text: "the list is read", ms: 3000 }, { text: "it is shown", ms: 1000 }].freeze

  def test_one_sentence_with_two_docstrings_is_two_steps
    held = features_of(SHARED)
    [["scn-alpha", 3], ["scn-beta", 11]].each { |id, line| scenario(id: id, feature: "features/shared.feature", line: line, steps: LIST) }
    assert_empty notes(held)
  end

  def test_an_opening_ends_at_the_first_when_and_names_the_docstring_it_shares
    held = features_of(SHARED)
    [["scn-alpha", 3], ["scn-again", 19]].each { |id, line| scenario(id: id, feature: "features/shared.feature", line: line, steps: LIST) }
    assert_equal ["2 scenarios begin with the same 1 step, which took 6 seconds across them, 30% of this run's summed " \
                  "scenario time. The shared steps: \"a list\". The shared steps take the same docstring or table. " \
                  "\"a list\" does not declare mutates: false, so a later scenario may read what this opening writes: " \
                  "a \"process\"-scope fixture would share that state between scenarios. " \
                  "A Background keeps the shared steps in one place and still runs them for each scenario."],
                 notes(held).map { _1[:message] }
  end

  def test_the_when_an_outlines_rows_share_is_not_an_opening
    held = features_of(SHARED)
    [["row-a", 36, 200], ["row-b", 37, 400]].each do |id, line, status|
      scenario(id: id, feature: "features/shared.feature", line: line,
               steps: [{ text: "the body is posted", ms: 5000 }, { text: "the status is #{status}", ms: 1000 }])
    end
    assert_empty notes(held)
  end

  def pair(mutates)
    %w[scn-a scn-b].each do |id|
      scenario(id: id, feature: "features/#{id}.feature",
               steps: [{ text: "Given the catalog is loaded", ms: 2000, **mutates[0] },
                       { text: "And the dashboard is open", ms: 2000, **mutates[1] }])
    end
  end

  def test_a_process_fixture_is_named_when_every_shared_step_declares_it_mutates_nothing
    pair([{ mutates: false }, { mutates: false }])
    assert_equal ["2 scenarios begin with the same 2 steps, which took 8 seconds across them, 40% of this run's summed " \
                  "scenario time. The shared steps: \"Given the catalog is loaded\", \"And the dashboard is open\". " \
                  "Every shared step declares mutates: false, so a \"process\"-scope fixture (nukadoko.config.rb " \
                  "fixtures) can build this opening once for all of them."],
                 notes.map { _1[:message] }
  end

  def test_the_first_shared_step_that_may_write_is_named_and_no_process_fixture_is_offered
    pair([{ mutates: false }, { mutates: true }])
    assert_includes notes[0][:message], "\"And the dashboard is open\" does not declare mutates: false"
    refute_includes notes[0][:message], "process\"-scope fixture (nukadoko.config.rb"
  end

  def test_a_step_that_declares_no_mutates_may_write
    pair([{}, { mutates: false }])
    assert_includes notes[0][:message], "\"Given the catalog is loaded\" does not declare mutates: false"
  end

  BACKGROUND = <<~GHERKIN
    Feature: Background

      Background:
        Given the catalog is loaded

      Scenario: one
        Then the total is 1

      Scenario: two
        Then the total is 2
  GHERKIN

  INLINE = <<~GHERKIN
    Feature: Inline

      Scenario: one
        Given the catalog is loaded
        Then the total is 1

      Scenario: two
        Given the catalog is loaded
        Then the total is 2
  GHERKIN

  def notes_for(text, name, lines, mutates)
    held = features_of(text, name)
    lines.each_with_index do |line, index|
      scenario(id: "scn-#{index}", feature: name, line: line,
               steps: [{ text: "the catalog is loaded", ms: 2000, mutates: mutates },
                       { text: "the total is #{index + 1}", ms: 1000, mutates: false }])
    end
    notes(held)
  end

  def test_no_background_is_offered_when_every_shared_step_already_comes_from_one
    found = notes_for(BACKGROUND, "features/background.feature", [6, 9], false)
    assert_equal ["No change is necessary. The shared steps already sit in a Background. " \
                  "A process-scope fixture fits only an opening whose steps all declare mutates: false."],
                 found.map { _1[:fix] }
  end

  def test_a_shared_step_that_may_write_is_said_to_sit_in_a_background_already
    found = notes_for(BACKGROUND, "features/background.feature", [6, 9], true)
    assert_equal ["The shared steps: \"the catalog is loaded\". \"the catalog is loaded\" does not declare mutates: " \
                  "false, so a later scenario may read what this opening writes: a \"process\"-scope fixture would " \
                  "share that state between scenarios. The shared steps already sit in a Background."],
                 found.map { _1[:message].split("time. ")[1] }
  end

  def test_a_background_is_offered_when_the_shared_steps_are_the_scenarios_own
    found = notes_for(INLINE, "features/inline.feature", [3, 7], false)
    assert_equal [Nukadoko::Engine::Codes.fix("repeated-scenario-prefix")], found.map { _1[:fix] }
  end
end

# nuka run writes the note into run.json and prints it, and the note leaves
# the exit code alone.
class RepeatedPrefixRunTest < Minitest::Test
  NUKA = File.expand_path("../exe/nuka", __dir__)

  CATALOG = <<~GHERKIN
    Feature: catalog

      Scenario: first lookup
        Given the catalog is loaded
        Then 1 is below 10

      Scenario: second lookup
        Given the catalog is loaded
        Then 2 is below 10
  GHERKIN

  LOAD = <<~RUBY
    class LoadCatalog < Nukadoko::Step
      description "Load the catalog, slowly"
      pattern "the catalog is loaded"
      args {}
      mutates false

      def run = sleep(0.2)
    end
  RUBY

  IS_BELOW = <<~RUBY
    class IsBelow < Nukadoko::Step
      description "One number is less than another"
      pattern "{a:int} is below {b:int}"
      args do
        number :a, "The number read"
        number :b, "The bound"
      end
      claims [{ actual: "value", compare: "less-than", expected: "b" }]

      def observe(args:) = { value: args.a }
    end
  RUBY

  def test_the_note_reaches_run_json_and_the_text_of_the_run
    Dir.mktmpdir do |dir|
      FileUtils.mkdir_p(File.join(dir, "features", "steps"))
      File.write(File.join(dir, "nukadoko.config.rb"), "Nukadoko.config\n")
      File.write(File.join(dir, "features", "catalog.feature"), CATALOG)
      File.write(File.join(dir, "features", "steps", "load_catalog.rb"), LOAD)
      File.write(File.join(dir, "features", "steps", "is_below.rb"), IS_BELOW)
      out, status = Open3.capture2e(RbConfig.ruby, NUKA, "run", chdir: dir)
      assert_equal 0, status.exitstatus, out
      assert_match(%r{^note\trepeated-scenario-prefix\tfeatures/catalog\.feature\t2 scenarios begin}, out)
      run = JSON.parse(File.read(Dir.glob(File.join(dir, ".nukadoko", "runs", "*", "run.json")).fetch(0)), symbolize_names: true)
      found = run[:findings].select { _1[:code] == "repeated-scenario-prefix" }
      assert_equal 1, found.size
      assert_equal ["note", "features/catalog.feature"], found[0].values_at(:severity, :file)
      assert_includes found[0][:message], "2 scenarios begin with the same 1 step"
      assert_includes found[0][:message], "Every shared step declares mutates: false"
    end
  end
end
