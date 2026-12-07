# frozen_string_literal: true

require "nukadoko"
require "fileutils"
require "json"
require "open3"
require "rbconfig"
require "tmpdir"

# A browser step's page writes its own lines into the step's http.jsonl
# (`via: "page"`), and `observed.http` leaves them out: it counts what the
# step's own code sent. `observed.page_http` counts the page's lines, so a
# step whose page did all the talking does not read as one that measured
# nothing. The TypeScript engine says the same
# (typescript/tests/page-network.test.ts). Skipped when no Chromium starts.
class PageHttpTest < Minitest::Test
  NUKA = File.expand_path("../exe/nuka", __dir__)
  # The TypeScript engine's Playwright, whose browser CI installed.
  DRIVER = File.expand_path("../../typescript/node_modules/.bin/playwright", __dir__)

  SERVER = <<~RUBY
    require "socket"
    server = TCPServer.new("127.0.0.1", Integer(ENV.fetch("PORT")))
    loop do
      client = server.accept
      path = client.gets.to_s.split[1].to_s
      while (line = client.gets) && !line.strip.empty?; end
      type, body = path == "/" ? ["text/html", "<html><body>list</body></html>"] : ["application/json", "{}"]
      client.write("HTTP/1.1 200 OK\\r\\ncontent-type: \#{type}\\r\\ncontent-length: \#{body.bytesize}\\r\\nconnection: close\\r\\n\\r\\n\#{body}")
      client.close
    end
  RUBY

  BROWSE = <<~RUBY
    class BrowseAndCall < Nukadoko::Step
      pattern "the page loads and calls the api"
      mutates false

      def run(page:, request:)
        request.get("/api?source=request")
        page.goto("/")
        page.evaluate("async () => { await fetch('/api?source=page') }")
        {}
      end
    end
  RUBY

  ONLY_PAGE = <<~RUBY
    class OnlyPage < Nukadoko::Step
      pattern "only the page loads"
      mutates false

      def run(page:)
        page.goto("/")
        {}
      end
    end
  RUBY

  def project(dir)
    FileUtils.mkdir_p([File.join(dir, "features", "steps"), File.join(dir, "src")])
    browser = ENV["NUKADOKO_CHROMIUM"] ? ", browser: { executablePath: #{ENV["NUKADOKO_CHROMIUM"].inspect} }" : ""
    File.write(File.join(dir, "nukadoko.config.rb"), <<~RUBY)
      Nukadoko.config(
        program: -> { { serve: { command: "ruby src/server.rb", ready: "/up" }, env: { PORT: "{port}" } } }#{browser}
      )
    RUBY
    File.write(File.join(dir, "src", "server.rb"), SERVER)
    File.write(File.join(dir, "features", "steps", "browse_and_call.rb"), BROWSE)
    File.write(File.join(dir, "features", "steps", "only_page.rb"), ONLY_PAGE)
    File.write(File.join(dir, "features", "browse.feature"), <<~GHERKIN)
      Feature: Browse

        Scenario: the page and the step both call
          Given the page loads and calls the api
    GHERKIN
  end

  def nuka(dir, *args)
    env = { "PLAYWRIGHT_CLI" => ENV.fetch("PLAYWRIGHT_CLI", File.executable?(DRIVER) ? DRIVER : "npx playwright") }
    out, status = Open3.capture2e(env, RbConfig.ruby, NUKA, *args, chdir: dir)
    skip "no Chromium started: #{out.lines.first}" if out.include?("Executable doesn't exist") || out.include?("Failed to launch")
    [out, status]
  end

  def http_lines(dir, record)
    File.readlines(File.join(dir, record[:evidence][:dir], "http.jsonl")).map { JSON.parse(_1, symbolize_names: true) }
  end

  def test_nuka_do_counts_the_page_lines_apart_from_the_step_s_own
    Dir.mktmpdir do |dir|
      project(dir)
      out, status = nuka(dir, "do", "browse-and-call", "--args", "{}")
      assert status.success?, out
      record = JSON.parse(out[/^\{.*\}/m], symbolize_names: true)
      assert_equal %w[page page request], http_lines(dir, record).map { _1[:via] }.sort
      assert_equal 1, record[:observed][:http]
      assert_equal 2, record[:observed][:page_http]
    end
  end

  def test_a_step_whose_page_did_all_the_talking_has_http_null_and_page_http
    Dir.mktmpdir do |dir|
      project(dir)
      out, status = nuka(dir, "do", "only-page", "--args", "{}")
      assert status.success?, out
      record = JSON.parse(out[/^\{.*\}/m], symbolize_names: true)
      assert_nil record[:observed][:http]
      assert_equal 1, record[:observed][:page_http]
    end
  end

  def test_nuka_run_keeps_page_http_on_the_record_and_in_run_json
    Dir.mktmpdir do |dir|
      project(dir)
      out, status = nuka(dir, "run", "features/browse.feature")
      assert status.success?, out
      run_dir = Dir[File.join(dir, ".nukadoko", "runs", "*")].max
      run = JSON.parse(File.read(File.join(run_dir, "run.json")), symbolize_names: true)
      step = run[:scenarios][0][:steps][0]
      assert_equal 1, step[:observed][:http]
      assert_equal 2, step[:observed][:page_http]
      record = JSON.parse(File.read(File.join(run_dir, step[:record], "record.json")), symbolize_names: true)
      assert_equal({ http: 1, page_http: 2 }, record[:observed].slice(:http, :page_http))
    end
  end
end
