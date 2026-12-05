# frozen_string_literal: true

require "hegel"
require "nukadoko"

# Properties of what a system's setup may give back. The value has to cross
# to run.json and to a worker as JSON, so the check accepts exactly what
# JSON carries, and names the path of the first part it does not: a round
# trip would say only that the two values differ. The TypeScript engine
# checks the same values the same way
# (typescript/tests/setup-result.test.ts).
class SetupResultPropertiesTest < Minitest::Test
  include Hegel::Syntax::Methods

  P = Nukadoko::Engine::Program
  LEAVES = [nil, true, false, 0, -1, 1.5, "", "x", "a b"].freeze
  NOT_JSON = [Float::NAN, Float::INFINITY, :tenant, Object.new, Time.at(0), (1..2), 1i].freeze
  KEYS = %w[tenant customer a\ b $id].freeze

  def check(&) = Hegel.test(test_cases: 200, verbosity: :quiet, &)

  def key_step(key) = key.match?(/\A[A-Za-z_$][A-Za-z0-9_$]*\z/) ? ".#{key}" : "[#{key.inspect}]"

  # A value JSON carries, with the path of each place in it and the write
  # that puts another value there.
  def build(tc, depth)
    return [tc.draw(sampled_from(LEAVES)), []] if depth.zero? || tc.draw(integers(min_value: 0, max_value: 2)).zero?

    size = tc.draw(integers(min_value: 1, max_value: 3))
    slots = []
    if tc.draw(booleans)
      array = []
      size.times do |index|
        value, inner = build(tc, depth - 1)
        array << value
        slots << ["[#{index}]", ->(put) { array[index] = put }]
        inner.each { |path, place| slots << ["[#{index}]#{path}", place] }
      end
      return [array, slots]
    end
    hash = {}
    from = tc.draw(integers(min_value: 0, max_value: KEYS.size - size))
    KEYS[from, size].each do |key|
      value, inner = build(tc, depth - 1)
      hash[key] = value
      slots << [key_step(key), ->(put) { hash[key] = put }]
      inner.each { |path, place| slots << ["#{key_step(key)}#{path}", place] }
    end
    [hash, slots]
  end

  def test_every_value_json_carries_is_accepted_and_round_trips_unchanged
    check do |tc|
      value, = build(tc, tc.draw(integers(min_value: 0, max_value: 3)))
      assert_nil P.setup_result_problem(value)
      if value.nil? then assert_nil P.frozen_setup_result(value)
      else assert_equal value, P.frozen_setup_result(value)
      end
    end
  end

  def test_the_path_of_the_one_part_json_does_not_carry_is_named
    check do |tc|
      value, slots = build(tc, tc.draw(integers(min_value: 1, max_value: 3)))
      next if slots.empty?

      path, place = slots[tc.draw(integers(min_value: 0, max_value: slots.size - 1))]
      place.call(tc.draw(sampled_from(NOT_JSON)))
      assert_equal "setup returned a value that is not JSON at #{path}", P.setup_result_problem(value)
    end
  end

  def test_a_value_json_does_not_carry_is_named_at_its_top_level
    NOT_JSON.each do |value|
      assert_equal "setup returned a value that is not JSON at its top level", P.setup_result_problem(value)
    end
  end

  def test_the_part_that_closes_a_loop_is_named_rather_than_walked_forever
    value = { "tenant" => "t-1" }
    value["self"] = value
    assert_equal "setup returned a value that is not JSON at .self", P.setup_result_problem(value)
    array = ["t-1"]
    array << [array]
    assert_equal "setup returned a value that is not JSON at [1][0]", P.setup_result_problem(array)
  end

  def test_a_frozen_result_holds_nothing_the_setup_can_still_write_into
    check do |tc|
      value, slots = build(tc, tc.draw(integers(min_value: 1, max_value: 3)))
      next if slots.empty?

      frozen = P.frozen_setup_result(value)
      _, place = slots[tc.draw(integers(min_value: 0, max_value: slots.size - 1))]
      place.call("written after the setup returned")
      refute_equal value, frozen
    end
  end

  # A setup may write symbol keys, which JSON carries as strings: the value
  # a step reads is the one a worker reads, so the keys are strings there
  # too.
  def test_a_symbol_key_is_accepted_and_read_back_as_a_string
    assert_nil P.setup_result_problem({ tenant: "t-1" })
    assert_equal({ "tenant" => "t-1" }, P.frozen_setup_result({ tenant: "t-1" }))
  end
end
