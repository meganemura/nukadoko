# frozen_string_literal: true

require "nukadoko"

# A claim on a value whose producer's returns dropped keys of it: the
# reason it names, and the claims a dropped key cannot change. The cases
# and their words are the TypeScript engine's.
class ClaimDropsTest < Minitest::Test
  S = Nukadoko::Engine::ClaimSides
  D = Nukadoko::Engine::ClaimDrops
  R = Nukadoko::Engine::RunRecord

  USER = { "name" => "aki" }.freeze

  # What the producer of one args key's value says its returns dropped.
  def drops_of(entries)
    { "user" => { step: "a-user-signs-up", key: "out", dropped: entries } }
  end

  def inputs(args, drops)
    S::Inputs.new(observed: args, args: args, observes: false, from_keys: args.keys,
                  labels: ->(key) { "from:make-user@3.#{key == "user" ? "out" : key}" }, received: [], from_drops: drops)
  end

  def judge(claim, args, drops = drops_of([]))
    given = inputs(args, drops)
    return R.each_claim(claim, given, {}, {}) if claim[:each]

    judged = S.judge(claim, given)
    { outcome: R.outcome(judged)[:outcome], reason: judged[:reason] }
  end

  def test_the_reason_names_the_step_the_place_and_the_key_the_record_names
    drops = drops_of([{ at: %w[out], keys: %w[password] }])
    assert_equal({ outcome: "unjudged",
                   reason: 'step "a-user-signs-up" returned password at from:make-user@3.out, and its returns dropped it, ' \
                           "so the password field was there, and the claim was not judged" },
                 judge({ actual: "user", compare: "lacks-field", expected: { literal: "password" } }, { "user" => USER }, drops))
    assert_equal({ outcome: "unjudged",
                   reason: 'step "a-user-signs-up" returned password at from:make-user@3.out, and its returns dropped it, ' \
                           "so the two values differed as returned, and the claim was not judged" },
                 judge({ actual: "user", compare: "equal", expected: "want" }, { "user" => USER, "want" => { "name" => "aki" } }, drops))
    assert_equal({ outcome: "unjudged",
                   reason: 'step "a-user-signs-up" returned password at from:make-user@3.out, and its returns dropped it, ' \
                           "so the two values may have been equal as returned, and the claim was not judged" },
                 judge({ actual: "user", compare: "not-equal", expected: "want" }, { "user" => USER, "want" => { "name" => "aki", "password" => "x" } }, drops))
  end

  # The expected side's producer dropped keys too.
  def drops_of_both(user_entries, want_entries)
    drops_of(user_entries).merge("want" => { step: "a-list-is-read", key: "out", dropped: want_entries })
  end

  def test_each_reason_names_what_the_value_as_returned_may_have_done
    pw = [{ at: %w[out], keys: %w[password] }]
    because = ->(step, place, so) { %(step "#{step}" returned password at #{place}, and its returns dropped it, so #{so}, and the claim was not judged) }
    # Only the expected side held the key, and the actual side kept every key.
    assert_equal({ outcome: "unjudged", reason: because.("a-list-is-read", "from:make-user@3.want", "the two values differed as returned") },
                 judge({ actual: "user", compare: "equal", expected: "want" }, { "user" => USER, "want" => USER }, drops_of_both([], pw)))
    # Both sides dropped the key, so either may have held it.
    assert_equal({ outcome: "unjudged", reason: because.("a-user-signs-up", "from:make-user@3.out", "the two values may have differed as returned") },
                 judge({ actual: "user", compare: "equal", expected: "want" }, { "user" => USER, "want" => USER }, drops_of_both(pw, pw)))
    assert_equal({ outcome: "unjudged", reason: because.("a-list-is-read", "from:make-user@3.want", "the expected value may have held a field the actual value lacks") },
                 judge({ actual: "user", compare: "has-fields", expected: "want" }, { "user" => USER, "want" => USER }, drops_of_both([], pw)))
    assert_equal({ outcome: "unjudged", reason: because.("a-user-signs-up", "from:make-user@3.out.0", "no item is known to have equaled the expected value as returned") },
                 judge({ actual: "user", compare: "has-item", expected: "want" }, { "user" => [USER], "want" => USER }, drops_of([{ at: %w[out 0], keys: %w[password] }])))
  end

  def test_a_where_clause_names_what_an_item_as_returned_may_have_done
    is_text = [{ actual: "name", compare: "is-a", expected: { literal: "text" } }]
    role = drops_of([{ at: %w[out 0], keys: %w[role] }])
    fields = judge({ actual: "user", each: { where: [{ compare: "has-fields", expected: "item" }], claims: is_text } },
                   { "user" => [{ "name" => "aki" }], "item" => { "role" => "admin" } }, role)
    assert_equal 'where could not judge item 0: step "a-user-signs-up" returned role at from:make-user@3.out.0, and its returns dropped it, ' \
                 "so the actual value may have held the expected fields as returned, and the claim was not judged", fields[:reason]
    item = judge({ actual: "user", each: { where: [{ actual: "tags", compare: "has-item", expected: "item" }], claims: is_text } },
                 { "user" => [{ "name" => "aki", "tags" => [{ "id" => 1 }] }], "item" => { "id" => 1, "x" => 2 } }, drops_of([{ at: %w[out 0 tags 0], keys: %w[x] }]))
    assert_equal 'where could not judge item 0: step "a-user-signs-up" returned x at from:make-user@3.out.0.tags.0, and its returns dropped it, ' \
                 "so an item may have equaled the expected value as returned, and the claim was not judged", item[:reason]
    # A field the parsed item holds is no field its returns dropped, so the
    # where clause leaves the item out.
    held = judge({ actual: "user", each: { where: [{ compare: "lacks-field", expected: { literal: "name" } }], claims: is_text } }, { "user" => [{ "name" => "aki" }] }, role)
    assert_equal ["broken", "where selected none of the 1 items, and a claim on none of them measures nothing"], held.values_at(:outcome, :reason)
    # No key dropped from the item's tags, so no tag equaled the item.
    other = judge({ actual: "user", each: { where: [{ actual: "tags", compare: "has-item", expected: "item" }], claims: is_text } },
                  { "user" => [{ "name" => "aki", "tags" => [{ "id" => 2 }] }], "item" => { "id" => 1 } }, role)
    assert_equal ["broken", "where selected none of the 1 items, and a claim on none of them measures nothing"], other.values_at(:outcome, :reason)
  end

  def test_a_claim_no_dropped_key_could_change_is_judged
    drops = drops_of([{ at: %w[out], keys: %w[password] }])
    [
      [{ actual: "user", compare: "lacks-field", expected: { literal: "email" } }, { "user" => USER }, "held"],
      [{ actual: "user", compare: "has-fields", expected: "want" }, { "user" => USER, "want" => { "name" => "aki" } }, "held"],
      [{ actual: "user", compare: "not-equal", expected: "want" }, { "user" => USER, "want" => { "name" => "kei", "password" => "x" } }, "held"],
      [{ actual: "user", compare: "not-equal", expected: "want" }, { "user" => USER, "want" => { "name" => "aki", "email" => "x" } }, "held"],
      [{ actual: "user.name", compare: "equal", expected: "want" }, { "user" => USER, "want" => "aki" }, "held"],
      [{ actual: "user", compare: "is-a", expected: { literal: "object" } }, { "user" => USER }, "held"],
      [{ actual: "user", compare: "equal", expected: "want" }, { "user" => USER, "want" => { "name" => "kei" } }, "broken"]
    ].each { |claim, args, outcome| assert_equal outcome, judge(claim, args, drops)[:outcome], claim.inspect }
  end

  def test_a_not_equal_the_dropped_keys_could_not_make_equal_holds
    items = drops_of([{ at: %w[out 0], keys: %w[password] }])
    # One item equal to the expected value is enough, whichever other item
    # had a key dropped.
    assert_equal "held", judge({ actual: "user", compare: "has-item", expected: "want" }, { "user" => [USER, USER], "want" => USER }, items)[:outcome]
    assert_equal "unjudged", judge({ actual: "user", compare: "has-item", expected: "want" }, { "user" => [USER, { "name" => "kei" }], "want" => USER }, items)[:outcome]
    # Two arrays of other lengths are never equal, whatever was dropped.
    assert_equal "held", judge({ actual: "user", compare: "not-equal", expected: "want" },
                               { "user" => [USER], "want" => [{ "name" => "aki", "password" => "x" }, { "name" => "kei" }] }, items)[:outcome]
    # A key dropped below accounts for the one difference there; a second
    # key dropped at the top leaves another difference open.
    nested = drops_of([{ at: %w[out], keys: %w[password] }, { at: %w[out profile], keys: %w[bio] }])
    assert_equal "held", judge({ actual: "user", compare: "not-equal", expected: "want" },
                               { "user" => { "profile" => {} }, "want" => { "profile" => { "bio" => "b" } } }, nested)[:outcome]
    assert_equal "unjudged", judge({ actual: "user", compare: "not-equal", expected: "want" },
                                   { "user" => { "profile" => {} }, "want" => { "profile" => { "bio" => "b" }, "password" => "p" } }, nested)[:outcome]
    # An object, whatever keys were dropped from it, is not an array.
    tags = drops_of([{ at: %w[out tags], keys: %w[x] }])
    assert_equal "held", judge({ actual: "user", compare: "not-equal", expected: "want" },
                               { "user" => { "tags" => {} }, "want" => { "tags" => [] } }, tags)[:outcome]
  end

  def test_no_drop_is_read_past_a_view_or_a_count_which_make_a_value_of_their_own
    drops = drops_of([{ at: %w[out tags 0], keys: %w[x] }])
    args = { "user" => { "tags" => [{ "id" => 1 }], "bio" => '{"id":1}' } }
    assert_equal "held", judge({ actual: "user.tags", count: true, compare: "equal", expected: { literal: 1 } }, args, drops)[:outcome]
    assert_equal "unjudged", judge({ actual: "user.tags", compare: "equal", expected: "want" }, args.merge("want" => [{ "id" => 1 }]), drops)[:outcome]
    assert_equal "held", judge({ actual: "user.bio", view: "json", compare: "equal", expected: "want" }, args.merge("want" => { "id" => 1 }), drops)[:outcome]
  end

  def test_an_each_stops_at_the_item_whose_where_clause_a_dropped_key_could_change
    users = [{ "name" => "aki" }, { "name" => "kei" }]
    drops = drops_of([{ at: %w[out 0], keys: %w[role] }])
    why = 'step "a-user-signs-up" returned role at from:make-user@3.out.0, and its returns dropped it, ' \
          "so the role field was there, and the claim was not judged"
    where = judge({ actual: "user",
                    each: { where: [{ compare: "lacks-field", expected: { literal: "role" } }],
                            claims: [{ actual: "name", compare: "is-a", expected: { literal: "text" } }] } },
                  { "user" => users }, drops)
    assert_equal "unjudged", where[:outcome]
    assert_equal "where could not judge item 0: #{why}", where[:reason]
    items = judge({ actual: "user", each: { claims: [{ compare: "lacks-field", expected: { literal: "role" } }] } }, { "user" => users }, drops)
    assert_equal "unjudged", items[:outcome]
    assert_equal [%w[0 unjudged], %w[1 held]], items[:each][:results].map { [_1[:index].to_s, _1[:outcome]] }
    assert_equal why, items[:each][:results].first[:claims].first[:reason]
    broken = judge({ actual: "user", each: { claims: [{ compare: "lacks-field", expected: { literal: "name" } }] } }, { "user" => users }, drops)
    assert_equal "broken", broken[:outcome]
  end

  def test_an_item_no_dropped_key_could_have_selected_is_left_out
    drops = drops_of([{ at: %w[out 0 tags 0], keys: %w[x] }])
    args = { "user" => [{ "name" => "aki", "tags" => [{ "id" => 1 }] }], "want" => [{ "id" => 1, "x" => 2 }], "item" => { "id" => 1, "x" => 2 } }
    is_text = [{ actual: "name", compare: "is-a", expected: { literal: "text" } }]
    # Two arrays of other lengths are never the same items.
    none = judge({ actual: "user", each: { where: [{ actual: "tags", compare: "has-same-items", expected: "want" }], claims: is_text } },
                 args.merge("want" => [{ "id" => 1 }, { "id" => 2 }]), drops)
    assert_equal "broken", none[:outcome]
    assert_equal "where selected none of the 1 items, and a claim on none of them measures nothing", none[:reason]
    [{ actual: "tags", compare: "has-same-items", expected: "want" },
     { actual: "tags", compare: "has-item", expected: "item" },
     { actual: "tags.0", compare: "has-fields", expected: "item" },
     { actual: "tags.0", compare: "equal", expected: "item" }].each do |where|
      judged = judge({ actual: "user", each: { where: [where], claims: is_text } }, args, drops)
      assert_equal "unjudged", judged[:outcome], where.inspect
      assert_match(/\Awhere could not judge item 0: step "a-user-signs-up" returned x at from:make-user@3\.out\.0\.tags\.0, and its returns dropped it/,
                   judged[:reason].to_s, where.inspect)
    end
  end

  def test_a_record_that_dropped_nothing_there_holds_back_no_claim
    [[], [{ at: %w[out name], keys: %w[x] }], [{ at: %w[out ab], keys: %w[x] }]].each do |entries|
      assert_equal "held", judge({ actual: "user", compare: "lacks-field", expected: { literal: "password" } }, { "user" => USER }, drops_of(entries))[:outcome], entries.inspect
    end
    # Two paths whose segments spell the same text are two places.
    assert_nil D.dropped_keys_at({ "user" => { step: "s", key: "out", dropped: [{ at: %w[out ab], keys: %w[x] }] } }, %w[user a b])
    assert_nil D.dropped_keys_at({ "user" => { step: "s", key: "out", dropped: [{ at: %w[out], keys: %w[x] }] } }, %w[other])
    assert_equal({ step: "s", keys: %w[x] }, D.dropped_keys_at({ "user" => { step: "s", key: "out", dropped: [{ at: %w[out], keys: %w[x] }] } }, %w[user]))
  end

  # A record written before the engine measured its drops says nothing, and
  # a claim on it is judged as it was before.
  def test_a_record_that_does_not_say_holds_back_no_claim
    assert_equal "held", judge({ actual: "user", compare: "lacks-field", expected: { literal: "password" } }, { "user" => USER }, drops_of(nil))[:outcome]
  end
end
