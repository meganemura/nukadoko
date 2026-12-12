# frozen_string_literal: true

require "hegel"
require "nukadoko"
require "tmpdir"

# A missing target names just the file in its refusal. Only a final
# colon and digits following a nonempty path are a line selection.
class SelectionTest < Minitest::Test
  include Hegel::Syntax::Methods

  def test_missing_targets_keep_their_path
    Dir.mktmpdir do |dir|
      Hegel.test(test_cases: 100, verbosity: :quiet) do |tc|
        separator = tc.draw(sampled_from(["\n", "\r", "\u2028", "\u2029", ":"]))
        path = "one#{separator}two.feature"
        line = tc.draw(integers(min_value: 1, max_value: 9999))
        { "#{path}:#{line}" => path, ":#{line}" => ":#{line}" }.each do |target, file|
          error = assert_raises(Nukadoko::Engine::Refusal) { Nukadoko::Engine::Selection.new(dir, [target], []) }
          assert_equal "target-not-found", error.code
          assert_equal "Feature file not found: #{file}", error.message
        end
      end
    end
  end
end
