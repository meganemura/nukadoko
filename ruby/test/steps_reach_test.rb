# frozen_string_literal: true

require "minitest/autorun"
require "nukadoko"

# What a system declares with stepsReach, as the Ruby engine reads and holds
# it: the shape it refuses, how an environment layers it, and
# Nukadoko.run_command refused where a service URL is the only way in. The
# cross-engine proof that one set of steps runs in either kind of system is
# the conformance scenario (conformance/engine/features/steps-reach.feature).
class StepsReachTest < Minitest::Test
  E = Nukadoko::Engine

  def read(program) = E::ProgramShape.read(program, "nukadoko.config.rb")

  def recipe(program, name = "default")
    shaped = read(program)
    E::Program.new(shaped).recipe(E::Program.new(shaped).environment(name))
  end

  SERVED = { serve: { command: "ruby app.rb" } }.freeze

  def test_a_system_reaches_as_far_as_the_program_says_and_any_by_default
    assert_equal "any", recipe(SERVED).steps_reach
    assert_equal "url", recipe({ **SERVED, stepsReach: "url" }).steps_reach
  end

  def test_an_environment_declares_its_own_reach_over_the_top_levels
    program = { **SERVED, stepsReach: "url", environments: { scratch: { stepsReach: "any" }, staging: {} } }
    assert_equal "any", recipe(program, "scratch").steps_reach
    assert_equal "url", recipe(program, "staging").steps_reach
  end

  def test_a_reach_the_program_cannot_mean_is_refused_by_name
    error = assert_raises(E::Refusal) { read({ **SERVED, stepsReach: "urls" }) }
    assert_includes error.message,
                    'program.stepsReach: must be "url" (a step reaches each service only at its URL) or "any"'
  end

  # Only the program may write the events file, so the variable that names
  # it is left out of what a step reads and of what setup reads with it.
  def test_the_step_env_of_a_service_leaves_out_the_variable_that_names_the_events_file
    service = E::Service.new(
      name: "main", code: { kind: "tree" }, root: ".", dir: ".", base_url: nil, port: nil, pid: nil,
      log: E::ProgramLog.new("program.log", E::Secrets.new), env: { "TOKEN" => "t", "EXECUTION_EVENTS" => "/tmp/events-1/events.jsonl" },
      events_path: "/tmp/events-1/events.jsonl", commands: [], timings: {}, places: {}, listed: {}, tables: nil, error: nil
    )
    assert_equal({ "TOKEN" => "t" }, E::Program.step_env(service))
  end

  def test_run_command_is_refused_in_a_system_that_declares_url_and_records_the_command_it_did_not_start
    recorded = []
    release = E::Reach.declare("url", "staging")
    error = assert_raises(Nukadoko::CommandRefused) do
      E::Processes.collect(recorded) { E::Reach.at('in step "the-data-is-loaded"') { Nukadoko.run_command("echo", ["hello"]) } }
    end
    assert_equal "command-refused", error.code
    assert_equal "staging", error.environment
    assert_equal 'Nukadoko.run_command is refused in step "the-data-is-loaded": environment "staging" declares stepsReach: "url", ' \
                 "so code that runs with the scenarios reaches the program only through a service URL. " \
                 "Send the request to the service's URL instead (base_url, or services[:<name>].url), such as its test API.",
                 error.message
    assert_equal [{ command: %w[echo hello], cwd: Dir.pwd, refused: "steps-reach-url" }], recorded
  ensure
    release&.call
  end

  def test_a_refusal_outside_a_step_says_where_it_was_called_all_the_same
    release = E::Reach.declare("url", "staging")
    error = assert_raises(Nukadoko::CommandRefused) { Nukadoko.run_command("echo", ["hello"]) }
    assert_includes error.message, "Nukadoko.run_command is refused in code that runs with the scenarios:"
  ensure
    release&.call
  end

  def test_a_system_that_declares_any_starts_the_command
    release = E::Reach.declare("any", "scratch")
    result = Nukadoko.run_command("echo", ["hello"])
    assert_equal 0, result[:exitCode]
  ensure
    release&.call
  end
end
