# frozen_string_literal: true

require "hegel"
require "nukadoko"

# Properties of how a world fills a program's placeholders, and of which
# ones it refuses before anything runs: text with no placeholder is left
# as written, a placeholder with a value never survives filling, build
# may name {root} and nothing else, and a URL check answers for any text.
class ProgramPropertiesTest < Minitest::Test
  include Hegel::Syntax::Methods

  P = Nukadoko::Engine::Program
  NAMES = %w[port url dir root world token].freeze
  WORDS = ["a", "b c", "-", "/", "{", "}", "{x}", "{ port}", "{Port}", "%", "$HOME", "é"].freeze

  def check(&) = Hegel.test(test_cases: 300, verbosity: :quiet, &)

  def recipe(build: [], prepare: [], env: {}, reach: { kind: "none" }, conditions: {})
    service = Nukadoko::Engine::ServiceRecipe.new(name: "main", root: ".", build: build.map { { command: _1, timeout_ms: 1 } },
                                                  prepare: prepare.map { { command: _1, timeout_ms: 1 } }, reach: reach, env: env, lists: [])
    Nukadoko::Engine::Recipe.new(services: [service], primary: "main", setup: nil, conditions: conditions)
  end

  def test_text_with_no_placeholder_is_left_as_written
    check do |tc|
      text = Array.new(tc.draw(integers(min_value: 0, max_value: 6))) { tc.draw(sampled_from(WORDS)) }.join
      assert_equal text, P.filled(text, NAMES.to_h { [_1, "v"] }, {})
    end
  end

  def test_a_placeholder_with_a_value_never_survives_filling
    check do |tc|
      names = Array.new(tc.draw(integers(min_value: 1, max_value: 5))) { tc.draw(sampled_from(NAMES)) }
      text = names.map { "{#{_1}}" }.join(tc.draw(sampled_from(WORDS)))
      filled = P.filled(text, NAMES.to_h { [_1, "<#{_1}>"] }, {})
      names.each { refute_includes filled, "{#{_1}}" }
    end
  end

  def test_build_may_name_root_and_nothing_else
    check do |tc|
      names = Array.new(tc.draw(integers(min_value: 0, max_value: 5))) { tc.draw(sampled_from(NAMES)) }
      command = ["sh", *names.map { "{#{_1}}" }]
      gaps = P.placeholder_gaps(recipe(build: [command]))
      assert_equal (names.uniq - ["root"]).size, gaps.size, command.inspect
      gaps.each { assert_match(/\Abuild\[0\] names \{\w+\}, which has no value here: build runs once per tree/, _1) }
    end
  end

  def test_a_served_world_has_every_value_but_events
    check do |tc|
      names = Array.new(tc.draw(integers(min_value: 0, max_value: 5))) { tc.draw(sampled_from(NAMES)) }
      serve = { kind: "serve", serve: { command: "ruby app.rb" } }
      assert_empty P.placeholder_gaps(recipe(prepare: [["sh", *names.map { "{#{_1}}" }]], reach: serve, env: { "A" => names.map { "{#{_1}}" }.join })),
                   names.inspect
    end
  end

  def test_a_service_placeholder_fills_an_address_and_has_none_for_a_service_without_one
    check do |tc|
      names = %w[shop billing crm]
      peers = Array.new(tc.draw(integers(min_value: 1, max_value: 3))) { [tc.draw(sampled_from(names)), tc.draw(sampled_from(%w[serve url none]))] }.to_h
      named = tc.draw(sampled_from(names))
      which = tc.draw(sampled_from(%w[url port]))
      placeholder = "{service.#{named}.#{which}}"
      service = recipe(build: [["make", placeholder]], reach: { kind: "serve", serve: { command: "ruby app.rb" } }, env: { "PEER" => "x#{placeholder}" }).services.first
      gaps = P.service_gaps(service, {}, peers)
      # A build runs before any service has an address.
      assert_equal [{ where: "build[0]", name: "service.#{named}.#{which}", why: "build runs once per tree, before any world exists" }], gaps.select { _1[:where] == "build[0]" }
      env_gaps = gaps.select { _1[:where] == "env.PEER" }
      reach = peers[named]
      assert_equal reach.nil? || reach == "none" ? 1 : 0, env_gaps.size, peers.inspect
      assert_equal "service #{named} has neither serve nor url", env_gaps.first[:why] if reach == "none"
      assert_match(/\Athe program has no service "#{named}" \(/, env_gaps.first[:why]) if reach.nil?

      addresses = peers.reject { _2 == "none" }.keys.flat_map { [["service.#{_1}.url", "http://#{_1}.test"], ["service.#{_1}.port", "8"]] }.to_h
      expected = if addresses.key?("service.#{named}.url") then "x#{which == "url" ? "http://#{named}.test" : "8"}" else "x#{placeholder}" end
      assert_equal expected, P.filled("x#{placeholder}", addresses, {})
    end
  end

  def test_each_service_layers_by_the_same_rules_and_an_environment_at_a_url_keeps_no_build
    check do |tc|
      commands = -> { tc.draw(sampled_from([nil, [], ["make"], ["make", "seed"]])) }
      envs = -> { tc.draw(sampled_from([nil, {}, { "A" => "1" }, { "A" => "2", "B" => "2" }])) }
      roots = -> { tc.draw(sampled_from([nil, "../shop", "apps/billing", "/srv/mail"])) }
      reaches = -> { tc.draw(sampled_from([{}, { url: "http://top.example" }, { serve: { command: "serve" } }, { url: "http://env.example" }, { serve: { command: "serve-env" } }])) }
      service = -> { { root: roots.(), build: commands.(), prepare: commands.(), env: envs.(), **reaches.() }.compact }
      names = Array.new(tc.draw(integers(min_value: 1, max_value: 3))) { tc.draw(sampled_from(%w[shop billing mail main])) }.uniq
      services = names.to_h { [_1.to_sym, service.()] }
      overlays = names.select { tc.draw(booleans) }.to_h { [_1.to_sym, service.()] }
      program = { services: services, primary: names.last, env: envs.(), environments: { e: { env: envs.(), services: overlays }.compact } }.compact
      read = Nukadoko::Engine::ProgramShape.read(program, "nukadoko.config.rb")
      environment_name = tc.draw(sampled_from(%w[default e]))
      layered_program = P.new(read)
      recipe = layered_program.recipe(layered_program.environment(environment_name))
      layer = environment_name == "e" ? read[:environments][:e] : {}

      assert_equal names, recipe.services.map(&:name)
      assert_equal names.last, recipe.primary
      recipe.services.each do |layered|
        top = services[layered.name.to_sym]
        overlay = (layer[:services] || {})[layered.name.to_sym]
        inherited = overlay&.key?(:url) ? {} : top
        pick = ->(key) { overlay&.key?(key) ? overlay[key] : inherited[key] }
        assert_equal pick.(:root) || ".", layered.root
        assert_equal Array(pick.(:build)).map { P.words(_1) }, layered.build.map { _1[:command] }
        assert_equal Array(pick.(:prepare)).map { P.words(_1) }, layered.prepare.map { _1[:command] }
        expected = [read[:env], layer[:env], top[:env], overlay&.[](:env)].compact.reduce({}) { _1.merge(_2) }
        assert_equal expected, layered.env
        own = overlay && (overlay.key?(:serve) || overlay.key?(:url)) ? overlay : top
        kind = if own[:serve] then "serve" elsif own[:url] then "url" else "none" end
        assert_equal kind, layered.reach[:kind]
      end
    end
  end

  def test_a_service_root_is_a_tree_directory_exactly_when_it_resolves_inside_the_repository
    check do |tc|
      repository = "/work/repo"
      tree_root = File.join(repository, *Array.new(tc.draw(integers(min_value: 0, max_value: 2))) { tc.draw(sampled_from(%w[packages billing])) })
      relative = Array.new(tc.draw(integers(min_value: 1, max_value: 4))) { tc.draw(sampled_from(["..", "apps", "shop", ".", "billing"])) }.join("/")
      root = tc.draw(booleans) ? relative : File.join("/work", relative)
      code = P.service_code(root, tree_root, repository)
      absolute = File.expand_path(root, tree_root)
      inside = absolute == repository || absolute.start_with?("#{repository}/")
      assert_equal inside ? "tree" : "checkout", code[:kind], root
      assert_equal absolute, P.service_directory(code, tree_root)
      if inside
        expected = Pathname(absolute).relative_path_from(Pathname(tree_root)).to_s
        assert_equal expected, code[:path]
      end
    end
  end

  def test_a_service_with_external_runs_at_the_tree_root
    assert_equal({ kind: "external" }, P.service_code(nil, "/work/repo", "/work/repo"))
    assert_equal "/work/repo", P.service_directory({ kind: "external" }, "/work/repo")
  end

  def test_the_url_check_answers_for_any_text_and_refuses_a_user
    check do |tc|
      text = Array.new(tc.draw(integers(min_value: 0, max_value: 6))) { tc.draw(sampled_from(["http://", "https://", "ftp://", "a", "@", ":", "/", "localhost", "[::1]", " "])) }.join
      problem = P.url_problem(text)
      assert(problem.nil? || problem.is_a?(String))
      host = tc.draw(sampled_from(["localhost", "example.com", "127.0.0.1"]))
      assert_nil P.url_problem("http://#{host}:3000/a")
      assert_match(/must not hold a user or a password/, P.url_problem("https://user:pw@#{host}/").to_s)
    end
  end
end
