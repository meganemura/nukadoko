# frozen_string_literal: true

require "nukadoko"
require "stringio"
require "tmpdir"

# What reaches a system's program.log: a real command's output, a secret
# in it redacted even when the command printed it in two writes, and what
# a url function prints, which also goes to the progress, redacted, and
# never to nukadoko's own stdout.
class ProgramLogTest < Minitest::Test
  E = Nukadoko::Engine

  def test_a_secret_a_command_prints_in_two_writes_is_redacted_on_both_streams
    Dir.mktmpdir do |dir|
      log = E::ProgramLog.new(File.join(dir, "program.log"), E::Secrets.new({ "API_KEY" => "sekrit123" }))
      script = 'printf "key=sek"; sleep 0.2; printf "rit123\n"; printf "warned sekrit123\n" >&2'
      E::Program.run_to_end("prepare", ["sh", "-c", script], 5000, {}, dir, log)
      log.close
      lines = File.read(log.path).lines(chomp: true)
      assert_equal "$ sh -c 'printf \"key=sek\"; sleep 0.2; printf \"rit123\\n\"; printf \"warned {{secret.API_KEY}}\\n\" >&2'", lines.first
      assert_equal ["key={{secret.API_KEY}}", "warned {{secret.API_KEY}}"], lines.drop(1).sort
    end
  end

  def test_what_a_url_function_prints_goes_redacted_to_the_log_and_the_progress
    Dir.mktmpdir do |project|
      program = E::Program.new(E::ProgramShape.read({ url: ->(_system) { puts "asked with sekrit123"; "http://localhost:9" } }, "nukadoko.config.rb"))
      progress = StringIO.new
      system = nil
      out, = capture_io do
        system = program.start(program.environments.first, Dir.mktmpdir, project, secrets: E::Secrets.new({ "API_KEY" => "sekrit123" }), progress: progress)
      end
      system&.stop
      assert_equal "", out
      assert_includes progress.string.lines(chomp: true), "asked with {{secret.API_KEY}}"
      assert_equal ["asked with {{secret.API_KEY}}"], File.read(system&.primary_service&.log_path.to_s).lines(chomp: true)
    end
  end
end
