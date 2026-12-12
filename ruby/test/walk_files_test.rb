# frozen_string_literal: true

require "nukadoko"
require "tmpdir"

# The two sides of a walk share the run directory. Answer from the
# announcement so the pause is on disk and no background process is needed.
class WalkFilesTest < Minitest::Test
  Files = Nukadoko::Engine::WalkFiles

  def test_a_walk_records_only_the_captures_still_on_disk
    Dir.mktmpdir do |project|
      assert_nil Files.live_run(project)
      run_dir = ".nukadoko/runs/run-1"
      answer = lambda do |lines|
        assert_includes lines, "nuka step next 1 --walk 1"
        call = { kind: "answer", walk: 1, pause: 1, answer: "next" }
        assert_equal "report", Files.step_call(project, call, 0)[:kind]
        assert_equal "next", Files.read_answer(File.join(project, run_dir, "answers/1.json"))&.fetch(:answer)
      end
      walk = Files.open(project, "features/a.feature:3", announce: answer)
      assert_equal({ walk: 1, run_dir: "starting" }, Files.live_run(project))
      refute Files.link_whole(File.join(project, ".nukadoko/walk.lock/1"), "other")
      walk.begin(run_id: "run-1", run_dir: run_dir, scenario: { feature: "features/a.feature", line: 3, name: "a", environment: "default" })
      assert_equal({ walk: 1, run_dir: run_dir }, Files.live_run(project))
      facts = { step: 1, of: 1, line: 4, text: "a step", step_name: "a", step_record_id: 1, record: "steps/1", status: "passed", remaining: 0 }
      result = walk.pause_after(facts) do |dir, relative|
        File.write(File.join(dir, "http.jsonl"), "")
        File.write(File.join(dir, "aria.txt"), "")
        [{ page: 1, screenshot: "#{relative}/screen.png", aria: "#{relative}/aria.txt" }]
      end
      assert_equal "next", result
      entry = walk.record.fetch(:pauses).fetch(0)
      assert_equal "pauses/1/http.jsonl", entry.fetch(:http)
      assert_equal [{ page: 1, screenshot: nil, aria: "pauses/1/aria.txt" }], entry.fetch(:views)
      File.unlink(File.join(project, run_dir, entry.fetch(:http)))
      refute walk.record.fetch(:pauses).fetch(0).key?(:http)
      walk.end(how: "finished", exit_code: 0, findings: [])
      walk.end(how: "interrupted", exit_code: 1)
      assert_nil Files.live_run(project)
      assert_equal 0, Files.step_call(project, { kind: "wait", walk: 1 }, 0).dig(:report, :exit_code)
    end
  end
end
