# frozen_string_literal: true

require "nukadoko"
require "tmpdir"

# `nuka run --headed` reaches the launch: a run made headed gives its
# browser `headless: false` over the config's browser options, and the
# browser hands those options to Playwright's launch. Playwright is stood in
# for, so no display is needed. The summary says a headed browser launched
# and that a walk was headed.
class HeadedRunTest < Minitest::Test
  # Playwright's execution as far as Browser#launch reads it, keeping the
  # options it was given.
  class Launcher
    attr_reader :options

    def playwright = self
    def chromium = self

    def launch(**options)
      @options = options
      raise "not launched in this test"
    end
  end

  def browser_of(headed, config_browser)
    Dir.mktmpdir do |dir|
      saved = Nukadoko.instance_variable_get(:@config)
      Nukadoko.instance_variable_set(:@config, config_browser ? { browser: config_browser } : {})
      run = Nukadoko::Engine::Run.new(dir, [], [], {}, environments: [], headed: headed)
      # A service at a fixed URL needs no server or child process.
      options = Nukadoko::Engine::ProgramShape.read({ url: "http://localhost:1" }, "nukadoko.config.rb")
      program = Nukadoko::Engine::Program.new(options)
      system = program.start(program.environments.first, File.join(dir, "system"), dir)
      run.send(:browser_of, system)
    ensure
      Nukadoko.instance_variable_set(:@config, saved)
    end
  end

  def launched_with(browser)
    launcher = Launcher.new
    browser.instance_variable_set(:@execution, launcher)
    assert_raises(RuntimeError) { browser.launch }
    launcher.options
  end

  def test_a_headed_run_launches_with_headless_false_over_the_config
    assert_equal({ headless: false }, launched_with(browser_of(true, nil)))
    assert_equal({ headless: false, slowMo: 50 }, launched_with(browser_of(true, { headless: true, slowMo: 50 })))
  end

  def test_a_run_without_headed_launches_with_the_config_as_it_is
    assert_equal({ headless: true, slowMo: 50 }, launched_with(browser_of(false, { headless: true, slowMo: 50 })))
  end

  def test_a_tree_pass_is_headed_when_heads_plan_says_so
    Dir.mktmpdir do |dir|
      run = Nukadoko::Engine::Run.new(dir, [], [], {}, environments: [], head: { root: dir, headed: true })
      assert run.instance_variable_get(:@headed)
    end
  end

  def test_the_summary_says_the_browser_and_the_walk_were_headed
    s = Nukadoko::Engine::Summary
    doc = { commit: nil, environments: [], systems: [], scenarios: [{ browser: { type: "chromium", version: "140.0" } }], selection: "full",
            table: { proof_runs: Nukadoko::Engine::Table::PROOF_RUNS }, nukadoko: "0", run_id: "run-1",
            started_at: "2026-01-01T00:00:00.000Z", finished_at: "2026-01-01T00:00:01.000Z", headed: true }
    assert_includes s.condition(doc), "- browser: chromium 140.0 (headed: `--headed`)"
    assert_includes s.condition(doc.except(:headed)), "- browser: chromium 140.0"
    walk = { pauses: [{ paused_at: "2026-01-01T00:00:00.000Z", answered_at: "2026-01-01T00:00:02.000Z" }] }
    assert s.walk_sentence(walk, true).start_with?("Walked one step at a time (`nuka run --step --headed`): 1 pause")
    assert s.walk_sentence(walk, false).start_with?("Walked one step at a time (`nuka run --step`): 1 pause")
  end
end
