# frozen_string_literal: true

require "nukadoko"
require "fileutils"
require "open3"
require "rbconfig"
require "tmpdir"

# `nuka do` stops its system right after its one step, so a line the
# program held until then carries the step's trace id and arrives after
# the step ended. The step's record is written after that stop, and a note
# on stderr names the file beside it. The TypeScript engine says the same
# (typescript/tests/program-log-late.test.ts).
class DoLateLinesTest < Minitest::Test
  NUKA = File.expand_path("../exe/nuka", __dir__)

  # Holds each line it would print until it is told to stop, as a program
  # whose output is buffered on a pipe, and tags it with the traceparent
  # the request carried.
  SERVER = <<~RUBY
    require "socket"
    server = TCPServer.new("127.0.0.1", Integer(ENV.fetch("PORT")))
    pending = []
    trap("TERM") do
      pending.each { $stdout.puts _1 }
      $stdout.flush
      exit 0
    end
    loop do
      client = server.accept
      request = client.gets.to_s
      traceparent = nil
      while (line = client.gets) && !line.strip.empty?
        name, value = line.split(":", 2)
        traceparent = value.to_s.strip if name.to_s.downcase == "traceparent"
      end
      pending << "[\#{traceparent}] \#{request.split[0]} \#{request.split[1]}"
      client.write("HTTP/1.1 200 OK\\r\\ncontent-length: 2\\r\\nconnection: close\\r\\n\\r\\nok")
      client.close
    end
  RUBY

  STEP = <<~RUBY
    class CallTheProgram < Nukadoko::Step
      description "Ask the program for its home page, whose log line it holds until it stops"
      pattern "the step calls the program"
      returns { string :body, "What the program answered" }
      mutates false

      def run(request:)
        { body: request.get("/up").body }
      end
    end
  RUBY

  CONFIG = <<~RUBY
    Nukadoko.config(
      program: -> { { serve: { command: "ruby src/server.rb", ready: "/up" }, env: { PORT: "{port}" } } }
    )
  RUBY

  def project(dir)
    FileUtils.mkdir_p([File.join(dir, "features", "steps"), File.join(dir, "src")])
    File.write(File.join(dir, "nukadoko.config.rb"), CONFIG)
    File.write(File.join(dir, "src", "server.rb"), SERVER)
    File.write(File.join(dir, "features", "steps", "call_the_program.rb"), STEP)
  end

  def test_nuka_do_names_a_late_line_beside_the_record_it_writes
    Dir.mktmpdir do |dir|
      project(dir)
      out, status = Open3.capture2e(RbConfig.ruby, NUKA, "do", "call-the-program", "--args", "{}", chdir: dir)
      assert status.success?, out
      id = out[/"step_record_id": "([^"]+)"/, 1]
      late = File.join(".nukadoko", "do", id.to_s, "program-log-late.main.txt")
      assert_includes out, "note\tprogram-log-late\t-\tsystem default: 1 line(s) of the program's log carry the step's trace id " \
                           "and arrived after the step ended; see #{late}"
      trace = out[/"trace_id": "(\h{32})"/, 1]
      assert_match(/\A\[00-#{trace}-\h{16}-01\] GET \/up\n\z/, File.read(File.join(dir, late)))
      # The record holds the slice, which read no line, and names the late
      # lines nowhere: the file beside it is where they are.
      record = JSON.parse(File.read(File.join(dir, ".nukadoko", "do", id.to_s, "record.json")), symbolize_names: true)
      assert_equal({ lines: 0, file: nil, stamped: 1 }, record.dig(:observed, :program_log, :services, :main))
      refute record.key?(:program_log_late)
    end
  end
end
