# frozen_string_literal: true

require "hegel"
require "minitest/autorun"
require "nukadoko"

# What `nuka check` says about the service an events key names, before a
# system starts: a name no service of the system has counts nothing, so
# each claim on it would read 0 whatever the program writes, and the
# finding names the services the program does have. The reading of several
# services' lines is the conformance scenario
# (conformance/engine/features/program-services.feature).
class BillingWroteNothing < Nukadoko::Step
  pattern "nothing was written in billing"
  description "An absence of writes in one service of the system"
  events writes: { of: BillingWroteNothing, count: { kind: "db", op: "insert", committed: true }, service: "contracts" }
  claims [{ actual: "writes", compare: "equal", expected: { literal: 0 } }]
end

class WroteNothingAnywhere < Nukadoko::Step
  pattern "nothing was written"
  description "An absence of writes anywhere in the system"
  events writes: { of: WroteNothingAnywhere, count: { kind: "db", op: "insert", committed: true } }
  claims [{ actual: "writes", compare: "equal", expected: { literal: 0 } }]
end

class EventsServiceCheckTest < Minitest::Test
  include Hegel::Syntax::Methods

  E = Nukadoko::Engine

  SERVED = { name: "default", kind: "serve", events: true, setup: false, steps_reach: "any", services: %w[web billing] }.freeze

  def findings(step, systems)
    check = E::Check.new([step], [], systems: systems)
    check.send(:check_events_systems, [step])
    check.findings
  end

  def test_a_service_must_be_a_name_when_the_key_is_present
    Hegel.test(verbosity: :quiet) do |tc|
      field = tc.draw(sampled_from([:service, "service"]))
      name = tc.draw(sampled_from([false, nil, "", "billing", "other"]))
      step = BillingWroteNothing.dup
      entry = step.events.fetch("writes").except(:service).merge(field => name)
      step.events(writes: entry)
      problems = E::Definition.new(step).problems
      if %w[billing other].include?(name)
        assert_empty problems
        assert_equal(name == "billing" ? [] : ["events-service-unknown"], findings(step, [SERVED]).map(&:code))
      else
        assert_includes problems.first, "events.writes.service must be the name of a service"
      end
    end
  end

  def test_a_service_no_service_of_the_system_has_is_an_error_that_names_the_ones_it_has
    found = findings(BillingWroteNothing, [SERVED])
    assert_equal ["events-service-unknown"], found.map(&:code)
    # A step's name is its file's, which here is this test file's.
    named = BillingWroteNothing.step_name
    assert_equal %(system default: step "#{named}"'s events.writes.service is "contracts", which is no service of the ) +
                 'program, whose services are "web" and "billing", so the count counts no line and each claim on it reads 0',
                 found.first.message
    assert_equal %(Name one of the services "web" and "billing" in events.writes.service of step "#{named}", ) +
                 "or leave service out to count every service's lines.",
                 found.first.fix
  end

  def test_a_service_the_program_has_and_a_key_that_names_none_say_nothing
    assert_empty findings(BillingWroteNothing, [SERVED.merge(services: %w[web contracts])]).map(&:code)
    assert_empty findings(WroteNothingAnywhere, [SERVED]).map(&:code)
  end

  # The file is the system's, not the primary service's: a count reads
  # every service's lines, so one service naming {events} gives the system
  # the inlet the counts need.
  def test_the_inlet_is_there_when_a_service_other_than_the_primary_names_events
    program = { primary: "web",
                services: { web: { serve: { command: "ruby app.rb" } },
                            billing: { serve: { command: "ruby app.rb" }, env: { "EXECUTION_EVENTS" => "{events}" } } } }
    shaped = E::Program.new(E::ProgramShape.read(program, "nukadoko.config.rb"))
    assert shaped.writes_events?(shaped.environment("default"))
  end
end
