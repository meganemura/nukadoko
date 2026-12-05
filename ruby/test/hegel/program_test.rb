# frozen_string_literal: true

require "hegel"
require "nukadoko"

# Properties of how a system fills a program's placeholders, and of which
# ones it refuses before anything runs: text with no placeholder is left
# as written, a placeholder with a value never survives filling, build
# may name {root} and nothing else, and a URL check answers for any text.
class ProgramPropertiesTest < Minitest::Test
  include Hegel::Syntax::Methods

  P = Nukadoko::Engine::Program
  NAMES = %w[port url dir root system token].freeze
  WORDS = ["a", "b c", "-", "/", "{", "}", "{x}", "{ port}", "{Port}", "%", "$HOME", "é"].freeze

  def check(&) = Hegel.test(test_cases: 300, verbosity: :quiet, &)

  def recipe(build: [], prepare: [], env: {}, reach: { kind: "none" }, conditions: {}, steps_reach: "any")
    service = Nukadoko::Engine::ServiceRecipe.new(name: "main", root: ".", build: build.map { { command: _1, timeout_ms: 1 } },
                                                  prepare: prepare.map { { command: _1, timeout_ms: 1 } }, reach: reach, env: env, lists: [])
    Nukadoko::Engine::Recipe.new(services: [service], primary: "main", setup: nil, conditions: conditions, steps_reach: steps_reach)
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

  def test_a_served_system_has_every_value_but_events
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
      assert_equal [{ where: "build[0]", name: "service.#{named}.#{which}", why: "build runs once per tree, before any system exists" }], gaps.select { _1[:where] == "build[0]" }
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

  def test_a_root_is_read_in_heads_terms_for_every_tree_so_a_checkout_is_heads_and_a_tree_directory_keeps_its_place
    check do |tc|
      repository = "/work/repo"
      head_root = File.join(repository, *Array.new(tc.draw(integers(min_value: 0, max_value: 2))) { tc.draw(sampled_from(%w[packages billing])) })
      # A base or old tree, laid out under the run's directory with the
      # project at the same place below its top as head's.
      tree_top = File.join(head_root, ".nukadoko", "runs", "r1", "trees", tc.draw(sampled_from(%w[base old])))
      tree_root = File.join(tree_top, Pathname(head_root).relative_path_from(Pathname(repository)).to_s)
      relative = Array.new(tc.draw(integers(min_value: 1, max_value: 4))) { tc.draw(sampled_from(["..", "apps", "shop", ".", "billing"])) }.join("/")
      root = tc.draw(booleans) ? relative : File.join("/work", relative)
      code = P.service_code(root, head_root, repository)
      in_head = File.expand_path(root, head_root)
      expected = code[:kind] == "checkout" ? in_head : File.expand_path(Pathname(in_head).relative_path_from(Pathname(repository)).to_s, tree_top)
      assert_equal expected, P.service_directory(code, tree_root), root
    end
  end

  def test_a_checkouts_commit_is_the_one_gits_status_header_names_and_it_is_dirty_exactly_when_a_change_line_follows
    check do |tc|
      oid = tc.draw(sampled_from(%w[9f2c1e0a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e 0123456789abcdef0123456789abcdef01234567]))
      headers = ["# branch.oid #{oid}", "# branch.head main", *Array.new(tc.draw(integers(min_value: 0, max_value: 2))) { tc.draw(sampled_from(["# branch.upstream origin/main", "# branch.ab +0 -0"])) }]
      changes = Array.new(tc.draw(integers(min_value: 0, max_value: 3))) { tc.draw(sampled_from(["? notes.txt", "1 .M N... 100644 100644 100644 a b src/x.rb", "u UU N... 1 2 3 4 a b c x"])) }
      lines = tc.draw(booleans) ? headers + changes : changes + headers
      assert_equal({ commit: oid, dirty: !changes.empty? }, P.checkout_state_of("#{lines.join("\n")}\n"))
    end
  end

  def test_a_checkout_before_its_first_commit_has_no_commit_and_no_dirt_known
    assert_equal({ commit: nil, dirty: nil }, P.checkout_state_of("# branch.oid (initial)\n# branch.head main\n? a.txt\n"))
    assert_equal({ commit: nil, dirty: nil }, P.checkout_state_of(""))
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

  # Two spellings of one URL are one key, so a base tree whose url
  # function answers with head's URL is found whichever way either side
  # wrote it; a URL that reaches another place is another key.
  def test_a_url_key_is_the_same_for_two_spellings_of_one_url_and_differs_for_another_place
    check do |tc|
      host = tc.draw(sampled_from(["localhost", "example.com", "127.0.0.1"]))
      scheme, port = tc.draw(sampled_from([["http", 80], ["https", 443]]))
      path = tc.draw(sampled_from(["", "/", "/orders", "/orders?open=1"]))
      plain = "#{scheme}://#{host}#{path}"
      assert_equal P.url_key(plain), P.url_key("#{scheme.upcase}://#{host.upcase}:#{port}#{path}")
      refute_equal P.url_key(plain), P.url_key("#{scheme}://#{host}:#{port + 1}#{path}")
      refute_equal P.url_key(plain), P.url_key("#{plain}#{path.include?("?") ? "&" : "/"}other")
    end
  end

  # The one name an earlier release filled. {world} matches no placeholder
  # nukadoko knows, so it has no gap: nothing would report it, and the
  # program would be handed the characters as they stand.
  def test_a_renamed_placeholder_is_left_in_the_text_and_has_no_gap
    assert_equal "{world}", P.filled("{world}", NAMES.to_h { [_1, "v"] }, {})
    assert_empty P.placeholder_gaps(recipe(env: { "DATA_DIR" => "{world}" }, reach: { kind: "serve", serve: { command: "ruby app.rb" } }))
  end

  def test_a_renamed_placeholder_names_every_field_that_writes_one_once
    one = recipe(build: [["sh", "-c", "echo {world} {world}"]], env: { "DATA_DIR" => "{world}" })
    assert_equal [{ where: "build[0]", was: "world", now: "system" }, { where: "env.DATA_DIR", was: "world", now: "system" }],
                 P.renamed_placeholder_list(one)
    assert_equal "build[0] names {world}, which is {system} now", P.describe_renamed_placeholder(P.renamed_placeholder_list(one).first)
    assert_equal "Write {system} in env.DATA_DIR of nukadoko.program.rb, in place of {world}.",
                 P.renamed_placeholder_fix(P.renamed_placeholder_list(one).last, "nukadoko.program.rb")

    billing = Nukadoko::Engine::ServiceRecipe.new(name: "billing", root: ".", build: [], prepare: [], reach: { kind: "none" },
                                                  env: { "HOME_DIR" => "{world}" }, lists: [])
    two = Nukadoko::Engine::Recipe.new(services: one.services + [billing], primary: "main", setup: nil, conditions: {}, steps_reach: "any")
    assert_equal ["services.main.build[0]", "services.main.env.DATA_DIR", "services.billing.env.HOME_DIR"],
                 P.renamed_placeholder_list(two).map { _1[:where] }
    assert_empty P.renamed_placeholder_list(recipe(env: { "DATA_DIR" => "{dir}" }))
  end
end
