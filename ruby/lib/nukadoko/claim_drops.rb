# frozen_string_literal: true
# rbs_inline: enabled

# Responsibility: why a comparison that came out one way on the values a
# step's `returns` parsed may have come out otherwise on the values the
# step returned. A `returns` schema keeps the keys it declares and drops
# the rest, so a claim that reads such a value judges a copy with keys
# missing, and a comparison that turns on one of them measures the schema
# rather than the behaviour. The step record names those keys
# (`returns_dropped`), and a claim whose answer turns on one is left
# unjudged with the keys named. The same as the TypeScript engine.
#
# Boundary: it reads what a record says and compares the two values it is
# handed. It takes no value from a step, and it never turns an unjudged
# claim into a judged one.
module Nukadoko
  module Engine
    module ClaimDrops
      # One side of a comparison: where its value sits, the args path it
      # sits at, or none (`nil`) for a value the line states, `observe`
      # returned, or a view or a count made, and what the producers of this
      # step's `from` values had their returns drop (`filled`).
      Side = Data.define(
        :place, #: ClaimSides::Place
        :path, #: Array[String]?
        :filled, #: Hash[String, Hash[Symbol, untyped]]
      )

      # A Data block's methods are its own, but rbs-inline reads only a
      # class body, so they are written in one.
      class Side
        # What was dropped from the object at `rel` inside this side's value.
        #: (Array[String]) -> Hash[Symbol, untyped]?
        def drops(rel)
          at = path
          at && ClaimDrops.dropped_keys_at(filled, [*at, *rel])
        end
      end

      #: (ClaimSides::Place, Array[String]?, Hash[String, Hash[Symbol, untyped]]) -> Side
      def self.side(place, path, filled) = Side.new(place: place, path: path, filled: filled)

      # What the producer of a `from` value had its returns drop from the
      # object at the args path `segments`: the entry of its
      # `returns_dropped` at the place, or nil for a key no earlier step
      # filled and for a place where nothing was dropped. A Ruby returns
      # schema is a declaration this engine walks itself, so there is no
      # place it could not see which keys were dropped.
      #: (Hash[String, Hash[Symbol, untyped]], Array[String]) -> Hash[Symbol, untyped]?
      def self.dropped_keys_at(filled, segments)
        key, *path = segments
        found = key && filled[key]
        return nil unless found

        at = [found[:key].to_s, *path]
        entry = (found[:dropped] || []).find { _1[:at].map(&:to_s) == at }
        entry && { step: found[:step].to_s, keys: entry[:keys].map(&:to_s) }
      end

      # What was dropped from one object, and where the object sits:
      # `place` and `dropped`.
      #: (Side, Array[String], Hash[Symbol, untyped]) -> Hash[Symbol, untyped]
      def self.found_at(side, rel, dropped)
        { place: ClaimSides.place_at(side.place, rel.join(".")), dropped: dropped }
      end

      # Whether `key` is one of the keys `dropped` names.
      #: (Hash[Symbol, untyped], String) -> bool
      def self.dropped?(dropped, key) = dropped[:keys].include?(key)

      # The first object inside `value`, itself included, that had a key
      # dropped, with where it sits.
      #: (json, Side, ?Array[String]) -> Hash[Symbol, untyped]?
      def self.first_drop(value, side, rel = [])
        return nil unless value.is_a?(Hash) || value.is_a?(Array)

        if value.is_a?(Hash)
          dropped = side.drops(rel)
          return found_at(side, rel, dropped) if dropped
        end
        pairs(value).each do |key, item|
          found = first_drop(item, side, [*rel, key])
          return found if found
        end
        nil
      end

      # An object's keys, or an array's indexes, with their values.
      #: (Array[json] | Hash[String, json]) -> Array[[String, json]]
      def self.pairs(value)
        return value.each_with_index.map { [_2.to_s, _1] } if value.is_a?(Array)

        value.map { [_1.to_s, _2] }
      end

      EQUAL = { answer: "equal", via: nil }.freeze #: Hash[Symbol, untyped]
      UNEQUAL = { answer: "unequal", via: nil }.freeze #: Hash[Symbol, untyped]

      # Whether two values were equal as the steps returned them, before any
      # key was dropped: `equal` or `unequal` for certain, or `unknown`,
      # with the drop the answer turns on (`via`, nil when none does). A
      # dropped key never changes a value's JSON type or an array's length,
      # and a dropped key's value is not known, so two objects can be equal
      # as returned only where each key one of them holds or dropped is a
      # key the other holds or dropped too.
      #: (json, json, Side, Side, ?Array[String], ?Array[String]) -> Hash[Symbol, untyped]
      def self.raw_equality(a, b, side_a, side_b, rel_a = [], rel_b = [])
        # @type var a: untyped
        # @type var b: untyped
        type = Claims.json_type(a)
        return UNEQUAL if type != Claims.json_type(b)
        return array_equality(a, b, side_a, side_b, rel_a, rel_b) if type == "array"
        return a == b ? EQUAL : UNEQUAL if type != "object"

        object_equality(a, b, side_a, side_b, rel_a, rel_b)
      end

      #: (Array[untyped], Array[untyped], Side, Side, Array[String], Array[String]) -> Hash[Symbol, untyped]
      def self.array_equality(a, b, side_a, side_b, rel_a, rel_b)
        return UNEQUAL if a.size != b.size

        open = nil #: Hash[Symbol, untyped]?
        a.each_with_index do |item, index|
          found = raw_equality(item, b[index], side_a, side_b, [*rel_a, index.to_s], [*rel_b, index.to_s])
          return found if found[:answer] == "unequal"

          open ||= found[:via] if found[:answer] == "unknown"
        end
        open.nil? ? EQUAL : { answer: "unknown", via: open }
      end

      #: (Hash[String, untyped], Hash[String, untyped], Side, Side, Array[String], Array[String]) -> Hash[Symbol, untyped]
      def self.object_equality(a, b, side_a, side_b, rel_a, rel_b)
        dropped_a = side_a.drops(rel_a)
        dropped_b = side_b.drops(rel_b)
        open = nil #: Hash[Symbol, untyped]?
        (a.keys | b.keys).each do |key|
          if a.key?(key) && b.key?(key)
            found = raw_equality(a[key], b[key], side_a, side_b, [*rel_a, key], [*rel_b, key])
            return found if found[:answer] == "unequal"

            open ||= found[:via] if found[:answer] == "unknown"
            next
          end

          # A key one side holds was in the other side's value only if that
          # side's object dropped it.
          side, rel, dropped = a.key?(key) ? [side_b, rel_b, dropped_b] : [side_a, rel_a, dropped_a]
          return UNEQUAL if dropped.nil? || !dropped?(dropped, key)

          open ||= found_at(side, rel, dropped)
        end
        # Each key an object is known to have dropped was in its value, so
        # the other side's value held it too, or the two differ.
        answer, found = known_drops(dropped_a, b, dropped_b, side_a, rel_a)
        return { answer: "unequal", via: found } if answer

        open ||= found
        answer, found = known_drops(dropped_b, a, dropped_a, side_b, rel_b)
        return { answer: "unequal", via: found } if answer

        open ||= found
        open.nil? ? EQUAL : { answer: "unknown", via: open }
      end

      # Whether the keys one object dropped make the two differ for
      # certain: "unequal" with the drop, or nil with the drop the answer
      # turns on, if any.
      #: (Hash[Symbol, untyped]?, Hash[String, untyped], Hash[Symbol, untyped]?, Side, Array[String]) -> [String?, Hash[Symbol, untyped]?]
      def self.known_drops(dropped, other, other_dropped, side, rel)
        return [nil, nil] if dropped.nil?

        via = nil #: Hash[Symbol, untyped]?
        dropped[:keys].each do |key|
          return ["unequal", found_at(side, rel, dropped)] if !other.key?(key) && (other_dropped.nil? || !dropped?(other_dropped, key))

          via ||= found_at(side, rel, dropped)
        end
        [nil, via]
      end

      # Why a comparison that came out `holds` on the values the steps'
      # returns parsed may come out otherwise on the values the steps
      # returned, or nil. A dropped key never changes a text, a number, a
      # kind, or an array's length, so only these compares turn on one:
      # `lacks-field` on a field the object dropped, `equal`, `not-equal`,
      # `has-item`, and `has-same-items` where the values as returned may
      # differ in such a key, and `has-fields`, which holds on an actual
      # object with more keys, where the expected object had a key dropped.
      # A broken comparison stays broken, except in a `where` clause, where
      # it decides which items an `each` selects.
      #: (String, bool, Hash[Symbol, untyped], Hash[Symbol, untyped], bool) -> String?
      def self.change(compare, holds, actual, expected, where)
        return nil if !holds && !where

        case compare
        when "lacks-field" then lacks_field_change(holds, actual, expected)
        when "equal", "not-equal" then equality_change(compare, holds, actual, expected)
        when "has-item" then has_item_change(holds, actual, expected)
        when "has-same-items" then same_items_change(holds, actual, expected)
        when "has-fields" then has_fields_change(holds, actual, expected)
        end
      end

      #: (bool, Hash[Symbol, untyped], Hash[Symbol, untyped]) -> String?
      def self.lacks_field_change(holds, actual, expected)
        # A key the parsed object holds is no key its returns dropped.
        return nil unless holds

        field = expected[:value].to_s
        dropped = actual[:side].drops([])
        return nil if dropped.nil? || !dropped?(dropped, field)

        reason(found_at(actual[:side], [], dropped), "the #{field} field was there")
      end

      #: (String, bool, Hash[Symbol, untyped], Hash[Symbol, untyped]) -> String?
      def self.equality_change(compare, holds, actual, expected)
        parsed_equal = compare == "equal" ? holds : !holds
        equality = raw_equality(actual[:value], expected[:value], actual[:side], expected[:side])
        return nil if equality[:answer] == (parsed_equal ? "equal" : "unequal") || equality[:via].nil?

        consequence = if !parsed_equal then "the two values may have been equal as returned"
                      elsif equality[:answer] == "unequal" then "the two values differed as returned"
                      else "the two values may have differed as returned"
                      end
        reason(equality[:via], consequence)
      end

      #: (bool, Hash[Symbol, untyped], Hash[Symbol, untyped]) -> String?
      def self.has_item_change(holds, actual, expected)
        via = nil #: Hash[Symbol, untyped]?
        actual[:value].each_with_index do |item, index|
          next if holds && item != expected[:value]

          equality = raw_equality(item, expected[:value], actual[:side], expected[:side], [index.to_s], [])
          return nil if holds && equality[:answer] == "equal"

          unless holds || equality[:answer] == "unequal"
            return equality[:via].nil? ? nil : reason(equality[:via], "an item may have equaled the expected value as returned")
          end

          via ||= equality[:via]
        end
        holds && via ? reason(via, "no item is known to have equaled the expected value as returned") : nil
      end

      #: (bool, Hash[Symbol, untyped], Hash[Symbol, untyped]) -> String?
      def self.same_items_change(holds, actual, expected)
        return nil if !holds && actual[:value].size != expected[:value].size

        via = first_drop(actual[:value], actual[:side]) || first_drop(expected[:value], expected[:side])
        via && reason(via, holds ? "the items may have differed as returned" : "the items may have been the same as returned")
      end

      #: (bool, Hash[Symbol, untyped], Hash[Symbol, untyped]) -> String?
      def self.has_fields_change(holds, actual, expected)
        via = holds ? first_drop(expected[:value], expected[:side]) : first_drop(actual[:value], actual[:side])
        via && reason(via, holds ? "the expected value may have held a field the actual value lacks" : "the actual value may have held the expected fields as returned")
      end

      # The reason a claim is not judged, naming the step, the place, and
      # what it dropped there, then `consequence`.
      #: (Hash[Symbol, untyped], String) -> String
      def self.reason(found, consequence)
        place = found[:place]
        dropped = found[:dropped]
        what = %(step "#{dropped[:step]}" returned #{dropped[:keys].join(", ")} at #{place.label}, and its returns dropped #{dropped[:keys].size == 1 ? "it" : "them"})
        "#{what}, so #{consequence}, and the claim was not judged"
      end
    end
  end
end
