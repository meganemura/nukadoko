# frozen_string_literal: true

require "hegel"
require "minitest/autorun"
require "tmpdir"
require "nukadoko"

# A program of more than one service, as the Ruby engine reads it: the
# shape it refuses, how each environment layers its services, and the
# roots a system needs before it builds. The TypeScript engine reads the
# same program the same way (typescript/tests/program-schema.test.ts).
class ProgramServicesTest < Minitest::Test
  include Hegel::Syntax::Methods

  E = Nukadoko::Engine

  def read(program) = E::ProgramShape.read(program, "nukadoko.config.rb")

  def refused(program)
    error = assert_raises(E::Refusal) { read(program) }
    error.message
  end

  def recipe(program, name = "default")
    shaped = read(program)
    E::Program.new(shaped).recipe(E::Program.new(shaped).environment(name))
  end

  SERVED = { serve: { command: "ruby app.rb" } }.freeze

  def test_services_layer_env_from_the_program_the_environment_and_the_service
    program = {
      env: { "A" => "program", "B" => "program", "C" => "program" },
      primary: "shop",
      services: { shop: { **SERVED, env: { "B" => "shop" } }, billing: { root: "billing", **SERVED, env: { "C" => "billing" } } },
      environments: { staging: { env: { "A" => "staging", "B" => "staging" }, services: { billing: { env: { "C" => "staging billing" } } } } }
    }
    staging = recipe(program, "staging")
    assert_equal %w[shop billing], staging.services.map(&:name)
    assert_equal "shop", staging.primary
    assert_equal({ "A" => "staging", "B" => "shop", "C" => "program" }, staging.services[0].env)
    assert_equal({ "A" => "staging", "B" => "staging", "C" => "staging billing" }, staging.services[1].env)
    assert_equal ".", staging.services[0].root
    assert_equal "billing", staging.services[1].root
  end

  def test_an_environment_that_reaches_a_service_at_a_url_keeps_none_of_its_build_prepare_or_root
    program = {
      primary: "shop",
      services: { shop: { root: "../shop", build: ["make"], prepare: ["seed"], **SERVED }, billing: SERVED },
      environments: { staging: { services: { shop: { url: "https://shop.example" } } } }
    }
    default = recipe(program).services.first
    assert_equal [["make"]], default.build.map { _1[:command] }
    assert_equal "../shop", default.root
    staged = recipe(program, "staging").services.first
    assert_equal [[], [], "."], [staged.build, staged.prepare, staged.root]
    assert_equal "url", staged.reach[:kind]
  end

  def test_a_program_of_one_service_follows_the_same_rule_when_an_environment_writes_url
    program = { build: ["make"], prepare: ["seed"], **SERVED, environments: { staging: { url: "https://app.example" } } }
    staged = recipe(program, "staging")
    assert_equal ["main"], staged.services.map(&:name)
    assert_equal [[], []], [staged.services.first.build, staged.services.first.prepare]
    assert_equal [["seed"]], recipe(program).services.first.prepare.map { _1[:command] }
  end

  def test_an_external_service_runs_nothing
    staged = recipe({ primary: "shop", services: { shop: SERVED, crm: { external: true, url: "http://localhost:9" } } }).services.last
    assert_nil staged.root
    assert_equal [[], [], {}, "url"], [staged.build, staged.prepare, staged.env, staged.reach[:kind]]
  end

  def test_environment_ports_are_checked_against_inherited_ports_in_either_order
    Hegel.test(verbosity: :quiet) do |tc|
      port = tc.draw(sampled_from([nil, "auto", 4000, 4001]))
      services = { a: {}, b: { serve: { command: "y", port: 4000 } } }
      services = services.to_a.reverse.to_h if tc.draw(booleans)
      serve = { command: "x", port: port }.compact
      program = { primary: "a", services: services, environments: { e: { services: { a: { serve: serve } } } } }
      if port == 4000
        assert_includes refused(program), "program.environments.e.services.a.serve.port: is 4000, which service b takes too in system e"
      else
        assert read(program)
      end
    end
  end

  def test_the_shape_of_services_is_refused_where_it_is_wrong
    assert_includes refused({ build: ["make"], services: { shop: SERVED } }),
                    "program.build: is a field of one service, and this program writes services: move it under services.<name>"
    assert_includes refused({ services: { shop: SERVED, billing: SERVED } }),
                    'program.primary: must name the service the steps reach, one of "shop", "billing", since services names more than one'
    assert_includes refused({ primary: "mail", services: { shop: SERVED } }), 'program.primary: names "mail", which is no service of this program (it has "shop")'
    assert_includes refused({ primary: "shop", services: { shop: SERVED }, environments: { staging: { services: { mail: { url: "https://m.example" } } } } }),
                    'program.environments.staging.services.mail: names "mail", which is no service of this program (it has "shop")'
    assert_includes refused({ services: { crm: { external: true, build: ["make"], url: "http://localhost:9" } } }),
                    "program.services.crm.build: is not a field of a service with external: true, which nukadoko only reaches at its url and runs nothing of"
    assert_includes refused({ services: { crm: { external: true } } }),
                    "program.services.crm.url: is required for a service with external: true: it is where nukadoko reaches the service"
    assert_includes refused({ primary: "a", services: { a: { serve: { command: "x", port: 4000 } }, b: { serve: { command: "y", port: 4000 } } } }),
                    'program.services.b.serve.port: is 4000, which service a takes too in system default: two services cannot answer on one port; write port: "auto" for one of them'
    assert_includes refused({ primary: "shop", **SERVED }), "program.primary: names one of services, and this program writes none: leave it out, or write services"
    assert_includes refused({ services: { Shop: SERVED } }), 'program.services.Shop: must be a service name of lowercase letters, digits, "_", or "-"'
  end

  def test_a_system_whose_service_runs_in_no_directory_is_refused_before_anything_builds
    Dir.mktmpdir do |tree|
      Dir.mkdir(File.join(tree, "billing"))
      program = {
        primary: "billing",
        services: { billing: { root: "billing", **SERVED }, shop: { root: "../shop-checkout", **SERVED } },
        environments: { staging: { services: { shop: { url: "https://shop.example" } } } }
      }
      systems = [["default", recipe(program)]]
      assert_equal [{ system: "default", service: "shop", root: "../shop-checkout" }], E::Program.missing_service_roots(systems, tree)
      refusal = E::Program.service_root_refusal(systems, tree, "nukadoko.config.rb")
      assert_equal "system default: service shop runs in ../shop-checkout, which is no directory; nothing ran", refusal.message
      assert_equal "Check out service shop's code at ../shop-checkout, or point its root in nukadoko.config.rb at the directory that holds it.",
                   refusal.to_h[:fix]
      assert_empty E::Program.missing_service_roots([["staging", recipe(program, "staging")]], tree)
    end
  end
end
