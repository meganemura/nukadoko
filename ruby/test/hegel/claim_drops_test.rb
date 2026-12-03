# frozen_string_literal: true

require "hegel"
require "nukadoko"

# How a claim is judged on a value whose producer's returns dropped keys of
# it, as properties over a drawn value as the step returned it and the keys
# a parse dropped from it: a claim that holds on the parsed copy holds on
# the value as returned, a claim comes out otherwise than on the parsed copy
# alone only as unjudged with a reason that names the drop, and nothing
# changes where nothing was dropped. The same properties the TypeScript
# engine holds.
class ClaimDropsPropertiesTest < Minitest::Test
  include Hegel::Syntax::Methods

  S = Nukadoko::Engine::ClaimSides
  D = Nukadoko::Engine::ClaimDrops
  R = Nukadoko::Engine::RunRecord

  # Compares a dropped key can change, then compares it cannot: a text, a
  # number, or a kind.
  DROP_COMPARES = %w[equal not-equal has-item has-same-items has-fields lacks-field].freeze
  OTHER_COMPARES = %w[is-a contains-text at-least].freeze
  DROP_REASON = /its returns dropped (it|them).*, and the claim was not judged/

  def check(cases = 300, &) = Hegel.test(test_cases: cases, verbosity: :quiet, &)

  def leaf(tc)
    case tc.draw(integers(min_value: 0, max_value: 3))
    when 0 then nil
    when 1 then tc.draw(booleans)
    when 2 then tc.draw(integers(min_value: 0, max_value: 3))
    else tc.draw(text(alphabet: "ab", max_size: 2))
    end
  end

  def json_value(tc, depth)
    return leaf(tc) if depth.zero? || tc.draw(integers(min_value: 0, max_value: 2)).zero?

    container(tc, depth)
  end

  # An object or an array, since only an object can have a key dropped.
  def container(tc, depth)
    size = tc.draw(integers(min_value: 1, max_value: 3))
    return Array.new(size) { json_value(tc, depth - 1) } if tc.draw(booleans)

    Array.new(size) { [tc.draw(text(alphabet: "ab", min_size: 1, max_size: 2)), json_value(tc, depth - 1)] }.to_h
  end

  # `value` as the step returned it, the copy a returns schema parsed, and
  # the entries the step record names: each object keeps the keys the draw
  # leaves it and drops the rest.
  def produce(tc, value, drops, at = ["v"])
    return [value, value, []] unless value.is_a?(Hash) || value.is_a?(Array)

    if value.is_a?(Array)
      parts = value.each_with_index.map { produce(tc, _1, drops, [*at, _2.to_s]) }
      return [parts.map { _1[0] }, parts.map { _1[1] }, parts.flat_map { _1[2] }]
    end

    dropped = drops ? value.keys.select { tc.draw(booleans) } : []
    parsed = {}
    entries = []
    value.each do |key, item|
      next if dropped.include?(key)

      raw_item, parsed_item, inner = produce(tc, item, drops, [*at, key])
      value[key] = raw_item
      parsed[key] = parsed_item
      entries.concat(inner)
    end
    [value, parsed, (dropped.empty? ? [] : [{ at: at, keys: dropped }]) + entries]
  end

  # Every path inside `value`, its own empty path first.
  def paths_in(value, path = [])
    inner = case value
            when Hash then value.flat_map { paths_in(_2, [*path, _1]) }
            when Array then value.each_with_index.flat_map { paths_in(_1, [*path, _2.to_s]) }
            else []
            end
    [path, *inner]
  end

  READS = { "lacks-field" => Hash, "has-fields" => Hash, "has-item" => Array, "has-same-items" => Array }.freeze

  # A path inside `value` to a value of the type `compare` reads.
  def path_for(tc, compare, value)
    reads = READS[compare]
    all = paths_in(value)
    fitting = reads ? all.select { S.value_at(value, _1)[:found].is_a?(reads) } : all
    tc.draw(sampled_from(fitting.empty? ? all : fitting))
  end

  def at(value, path) = S.value_at(value, path)[:found]

  # Some of the fields of a value, at any depth.
  def some_fields(tc, value)
    return value.map { some_fields(tc, _1) } if value.is_a?(Array)
    return value unless value.is_a?(Hash)

    value.select { tc.draw(booleans) }.to_h { [_1, some_fields(tc, _2)] }
  end

  def keys_of(value) = value.is_a?(Hash) ? value.keys : []

  # A value to compare with: most often one the claim holds on, otherwise any.
  def expected_for(tc, compare, raw, parsed)
    roll = tc.draw(integers(min_value: 0, max_value: 4))
    case compare
    when "lacks-field" then (keys_of(raw) - keys_of(parsed)).then { roll < 2 && _1.any? ? tc.draw(sampled_from(_1)) : tc.draw(sampled_from(["a", "zz", *keys_of(parsed)])) }
    when "equal" then roll < 3 ? deep_copy(parsed) : roll == 3 ? deep_copy(raw) : json_value(tc, 2)
    when "not-equal" then roll < 2 ? deep_copy(raw) : roll == 2 ? some_fields(tc, deep_copy(parsed)) : roll == 3 ? deep_copy(parsed) : json_value(tc, 2)
    when "has-item" then item_of(tc, roll < 3 ? parsed : raw)
    when "has-same-items" then (roll < 4 ? parsed : raw).then { _1.is_a?(Array) ? deep_copy(_1).reverse : json_value(tc, 2) }
    when "has-fields" then some_fields(tc, deep_copy(roll < 3 ? parsed : raw))
    else json_value(tc, 2)
    end
  end

  def item_of(tc, value) = value.is_a?(Array) && value.any? ? deep_copy(tc.draw(sampled_from(value))) : tc.draw(text(alphabet: "ab", max_size: 2))

  def deep_copy(value) = Marshal.load(Marshal.dump(value))

  def inputs(args, drops)
    S::Inputs.new(observed: args, args: args, observes: false, from_keys: args.keys,
                  labels: ->(key) { "from:make@3.#{key}" }, received: [], from_drops: drops)
  end

  def judge(claim, args, entries = nil)
    given = inputs(args, entries.nil? ? {} : { "v" => { step: "make", key: "v", dropped: entries } })
    return R.each_claim(claim, given, {}, {}) if claim[:each]

    judged = S.judge(claim, given)
    { outcome: R.outcome(judged)[:outcome], reason: judged[:reason] }
  end

  # A claim on the value at a path of `raw` and `parsed`, with the expected
  # value the sentence states.
  def draw_claim(tc, raw, parsed, each)
    compare = tc.draw(sampled_from(DROP_COMPARES + OTHER_COMPARES))
    if each
      items = parsed.is_a?(Array) ? parsed : []
      index = items.empty? ? 0 : tc.draw(integers(min_value: 0, max_value: items.size - 1))
      path = path_for(tc, compare, items[index])
      expected = expected_for(tc, compare, at(raw.is_a?(Array) ? raw[index] : nil, path), at(items[index], path))
      entry = { **(path.empty? ? {} : { actual: path.join(".") }), compare: compare, expected: "want" }
      return [{ actual: "v", each: { claims: [entry] } }, expected]
    end
    path = path_for(tc, compare, parsed)
    expected = expected_for(tc, compare, at(raw, path), at(parsed, path))
    [{ actual: ["v", *path].join("."), compare: compare, expected: "want" }, expected]
  end

  def drawn(tc, drops: true)
    each = tc.draw(booleans)
    raw, parsed, entries = produce(tc, container(tc, 3), drops)
    claim, expected = draw_claim(tc, raw, parsed, each)
    [claim, { "v" => raw, "want" => expected }, { "v" => parsed, "want" => deep_copy(expected) }, entries]
  end

  def test_a_claim_holds_only_where_it_holds_on_the_value_as_the_steps_returned_it
    check do |tc|
      claim, as_returned, as_parsed, entries = drawn(tc)
      judged = judge(claim, as_parsed, entries)
      next unless judged[:outcome] == "held"

      assert_equal "held", judge(claim, as_returned)[:outcome], [claim, as_returned, entries].inspect
    end
  end

  def test_a_claim_comes_out_otherwise_than_on_the_parsed_copy_alone_only_as_unjudged
    check do |tc|
      claim, _as_returned, as_parsed, entries = drawn(tc)
      judged = judge(claim, as_parsed, entries)
      alone = judge(claim, as_parsed)
      next if judged[:outcome] == alone[:outcome]

      assert_equal "unjudged", judged[:outcome], [claim, as_parsed, entries].inspect
      assert_match DROP_REASON, JSON.generate(judged), [claim, as_parsed, entries].inspect
    end
  end

  # The record names each key and the sentence states the expected value,
  # so a value the step could have returned is the parsed copy with each
  # dropped key put back: a fresh value no sentence states, or, for a
  # not-equal, the one the expected value holds there, so the sides may
  # meet.
  def test_a_claim_is_left_unjudged_only_where_some_value_the_step_could_have_returned_breaks_it
    check do |tc|
      claim, _as_returned, as_parsed, entries = drawn(tc)
      judged = judge(claim, as_parsed, entries)
      next unless judged[:outcome] == "unjudged" && DROP_REASON.match?(JSON.generate(judged))

      witness = witness_for(claim, as_parsed, entries)
      refute_equal "held", judge(claim, as_parsed.merge("v" => witness))[:outcome], [claim, as_parsed, entries, witness].inspect
    end
  end

  def witness_for(claim, args, entries)
    judged_on = claim[:each] ? claim[:each][:claims].first : claim
    start = claim[:each] ? 2 : 1
    claim_path = judged_on[:actual].to_s.split(".").reject(&:empty?).drop(claim[:each] ? 0 : 1)
    fresh = 0
    witness = deep_copy(args["v"])
    entries.each do |entry|
      object = at(witness, entry[:at].drop(1))
      prefix = entry[:at][start, claim_path.size] || []
      rel = judged_on[:compare] == "not-equal" && prefix == claim_path ? entry[:at].drop(start + claim_path.size) : nil
      entry[:keys].each do |key|
        # nil is JSON's null, which is a value the expected side may hold
        # there, so an absent key is told from one.
        found = rel && S.value_at(args["want"], [*rel, key])
        object[key] = found&.key?(:found) ? deep_copy(found[:found]) : "fresh #{fresh += 1}"
      end
    end
    witness
  end

  def test_a_claim_is_judged_on_the_parsed_copy_alone_where_the_producer_dropped_nothing
    check(200) do |tc|
      claim, _as_returned, as_parsed, entries = drawn(tc, drops: false)
      assert_empty entries
      assert_equal judge(claim, as_parsed), judge(claim, as_parsed, entries), claim.inspect
    end
  end
end
