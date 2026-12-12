# frozen_string_literal: true

require "hegel"
require "nukadoko"

class ClaimCheckTest < Minitest::Test
  include Hegel::Syntax::Methods

  Check = Nukadoko::Engine::ClaimCheck

  def place(*segments) = Check::Place.new(origin: "line:4", segments: segments, text: segments.join("."))

  def test_at_extends_the_schema_path_until_a_view
    Hegel.test(verbosity: :quiet) do |tc|
      index = tc.draw(integers(min_value: 0, max_value: 100)).to_s
      name = tc.draw(sampled_from(["name", "色", "01"]))
      tail = "#{index}.#{name}"
      path = ["entries", index, name]
      assert_equal path, Check.read_segments("entries", nil, tail)
      assert_equal path, Check.read_segments(path.join("."), nil, nil)
      assert_equal ["entries"], Check.read_segments("entries", "json", tail)
      assert_equal path, Check.shaped(place("entries"), nil, tail, false).segments
      gap = tc.draw(sampled_from(["", ".#{tail}", "#{tail}.", "#{index}..#{name}"]))
      assert_nil Check.segments_of(gap)
      assert_nil Check.read_segments("entries", nil, gap)
    end
  end

  def test_overlap_follows_segments_and_matches_only_decimal_indices_for_each
    Hegel.test(verbosity: :quiet) do |tc|
      index = tc.draw(integers(min_value: 0, max_value: 100)).to_s
      invalid = tc.draw(sampled_from(["0#{index}", "-#{index}", "+#{index}", "name"]))
      any = place("entries", Check::ANY, "name")
      entry = place("entries", index)
      assert Check.overlap?(any, entry)
      assert Check.overlap?(entry, any)
      refute Check.same_place?(any, place("entries", index, "name"))
      refute Check.overlap?(any, place("entries", invalid))
      refute Check.overlap?(any, place("entries", index, "names"))
      refute Check.overlap?(entry, entry.with(origin: "line:5"))
    end
  end
end
