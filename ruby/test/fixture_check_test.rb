# frozen_string_literal: true

require "hegel"
require "nukadoko"

class FixtureCheckTest < Minitest::Test
  include Hegel::Syntax::Methods

  def test_each_fixture_has_its_own_source_even_on_the_same_line
    Hegel.test(verbosity: :quiet) do |tc|
      gap = tc.draw(sampled_from(["; ", "\n", "\n\n"]))
      one = '{ |use| use.("雪") }'
      two = 'do |use| use.(Nukadoko.run_command("echo")) end'
      text = "Nukadoko.fixture(:quiet) #{one}#{gap}Nukadoko.fixture('command') #{two}#{gap}def helper = :other"
      blocks = Nukadoko::Engine::Check.fixture_blocks(Prism.parse(text).value)
      assert_equal one, blocks.fetch([1, "quiet"]).slice
      assert_equal two, blocks.fetch([1 + gap.count("\n"), "command"]).slice
    end
  end
end
