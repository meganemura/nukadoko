# frozen_string_literal: true

require "json"
require "nukadoko"
require "stringio"
require "tmpdir"

# `nuka init` gives a Ruby project one command for people and CI: a
# `scenarios` task in the Rakefile it already has.
class InitTest < Minitest::Test
  def init(dir, allure: false, err: StringIO.new)
    out = StringIO.new
    code = Nukadoko::Engine::Init.new(dir, out: out, err: err, allure: allure).call
    [code, out.string.lines.map(&:chomp)]
  end

  # Each category as [label value, name], in the order the file lists them.
  def categories(text) = text.scan(/name: ("[^"]*"),\n\s*matchers: \[\{ labels: \{ "nukadoko.failure": ("[^"]*")/).map { |name, kind| [JSON.parse(kind), JSON.parse(name)] }

  def test_a_rakefile_gets_a_scenarios_task
    Dir.mktmpdir do |dir|
      File.write(File.join(dir, "Rakefile"), "task default: :test\n")
      code, written = init(dir)
      assert_equal 0, code
      assert_includes written, "Rakefile"
      assert_equal "task default: :test\n\n#{Nukadoko::Engine::Init::TASK}", File.read(File.join(dir, "Rakefile"))
    end
  end

  def test_a_rakefile_with_a_scenarios_task_is_kept
    Dir.mktmpdir do |dir|
      File.write(File.join(dir, "Rakefile"), "task :scenarios do\nend\n")
      _, written = init(dir)
      refute_includes written, "Rakefile"
      assert_equal "task :scenarios do\nend\n", File.read(File.join(dir, "Rakefile"))
    end
  end

  def test_no_rakefile_is_written
    Dir.mktmpdir do |dir|
      _, written = init(dir)
      refute_includes written, "Rakefile"
      refute File.exist?(File.join(dir, "Rakefile"))
    end
  end

  def test_allure_writes_the_config_and_the_empty_results_directory
    Dir.mktmpdir do |dir|
      code, written = init(dir, allure: true)
      assert_equal 0, code
      assert_includes written, ".nukadoko/export/allure-results"
      assert_includes written, "allurerc.mjs"
      assert_empty Dir.children(File.join(dir, ".nukadoko", "export", "allure-results"))
      text = File.read(File.join(dir, "allurerc.mjs"))
      assert_includes text, %(historyPath: ".nukadoko/export/allure-history.jsonl",)
      assert_equal Nukadoko::Engine::ReportAllure::CATEGORY_NAMES.to_a, categories(text)
    end
  end

  # The TypeScript engine keeps its example allurerc in step with its own
  # category table; the Ruby file names the same kinds the same way.
  def test_allure_categories_match_the_typescript_engine
    example = File.expand_path("../../typescript/examples/allure/allurerc.mjs", __dir__)
    skip "no typescript/ beside the gem" unless File.file?(example)
    assert_equal categories(File.read(example)), categories(Nukadoko::Engine::Init.allurerc)
  end

  def test_allure_keeps_an_allurerc_already_there
    Dir.mktmpdir do |dir|
      File.write(File.join(dir, "allurerc.json"), "{}
  ")
      err = StringIO.new
      code, written = init(dir, allure: true, err: err)
      assert_equal 0, code
      refute_includes written, "allurerc.mjs"
      refute File.exist?(File.join(dir, "allurerc.mjs"))
      assert_equal "{}
  ", File.read(File.join(dir, "allurerc.json"))
      assert_includes err.string, "Found an existing allurerc.json; leaving it as-is"
    end
  end

  def test_without_allure_nothing_of_allure_is_written
    Dir.mktmpdir do |dir|
      _, written = init(dir)
      refute_includes written, "allurerc.mjs"
      refute File.exist?(File.join(dir, ".nukadoko", "export"))
    end
  end
end
