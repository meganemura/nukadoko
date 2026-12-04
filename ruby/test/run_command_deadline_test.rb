# frozen_string_literal: true

require "nukadoko"
require "rbconfig"
require "tmpdir"

# A deadline around run_command, such as a step's own timeout, ends the
# program it started: the caller gets the deadline's error at the deadline,
# and the program does not run on to write anything after it.
class RunCommandDeadlineTest < Minitest::Test
  LATE_WRITE = "sleep 1.5; File.write(ARGV[0], 'late')"

  def test_an_outer_deadline_ends_the_program
    assert_program_ends_at_the_deadline { |argv| Nukadoko.run_command(*argv) }
  end

  def test_an_outer_deadline_ends_the_program_a_step_started
    assert_program_ends_at_the_deadline do |argv|
      Nukadoko::Engine::Processes.collect([]) { Nukadoko.run_command(*argv) }
    end
  end

  private

  def assert_program_ends_at_the_deadline
    Dir.mktmpdir do |dir|
      late = File.join(dir, "late.txt")
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      assert_raises(Timeout::Error) { Timeout.timeout(0.3) { yield [RbConfig.ruby, ["-e", LATE_WRITE, late]] } }
      assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - started, :<, 1.2
      sleep 2
      refute File.exist?(late), "the program ran on past the deadline"
    end
  end
end
