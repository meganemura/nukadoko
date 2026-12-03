# frozen_string_literal: true

require "nukadoko"
require "rbconfig"

# A tree pass that writes no result says how its process ended. A signal
# leaves Process::Status#exitstatus nil, so the reason names the signal
# instead of an exit code that is not there.
class TreePassEndedTest < Minitest::Test
  def ended_of(*argv)
    pid = spawn(RbConfig.ruby, "-e", *argv)
    yield pid if block_given?
    Nukadoko::Engine::TreePasses.ended(Process.wait2(pid).last)
  end

  def test_a_pass_that_exited_names_its_exit_code
    assert_equal "with exit 3", ended_of("exit 3")
  end

  def test_a_pass_a_signal_stopped_names_the_signal
    assert_equal "on SIGKILL", ended_of("sleep 30") { Process.kill("KILL", _1) }
  end
end
