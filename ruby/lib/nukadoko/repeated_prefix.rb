# frozen_string_literal: true
# rbs_inline: enabled

require "json"
require "time"

# The `repeated-scenario-prefix` notes of a finished run: the scenarios of
# this run that open with the same steps. It reads the run's own scenario
# entries and the step records they cite, and writes nothing; `nuka run`
# adds the notes to the run's findings before run.json is written, so
# run.json, the summary, and `--json` carry the same notes. A note never
# changes the exit code. Boundary: it judges nothing about a verdict.
#
# It reports measured repetition, and names a process-scope fixture as the
# place to lift an opening only when every shared step declares `mutates
# false`. An opening ends at the first When or Then, since a step there is
# what the scenario exercises, not its setup; and two steps are the same
# step only when their docstring or table is the same too. Both facts come
# from the scenario as the run's features hold it. An entry whose scenario
# the features do not hold with the same step texts is keyed by its texts
# alone.
#
# Which opening a note names depends on the scenarios alone: within one
# family of nested openings, the one that covers the most step executions,
# then the longer one, then the one that comes first in the feature files.
# Measured time only decides whether an opening clears the 2% floor.
# Ranking by time named a different opening from run to run on a fast
# suite, where the differences were timing noise. The same as the
# TypeScript engine.
module Nukadoko
  module Engine
    module RepeatedPrefix
      # Under this share of the run's summed scenario time an opening is noise.
      FLOOR = 0.02

      # A step that exercises what the scenario is about, where an opening ends.
      EXERCISES = %w[Action Outcome].freeze

      # Where a scenario is written, as the note names the earliest one.
      Place = Data.define(:feature, :line)

      # One opening, and what the records that walked it add up to.
      class Node
        attr_reader :texts #: Array[String]
        attr_reader :parent #: Node?
        attr_reader :children #: Hash[String, Node]
        # True once a step on the way to this node carries a docstring or table.
        attr_accessor :with_argument #: bool
        attr_accessor :count #: Integer
        attr_accessor :ms #: Integer
        # True once a record reached this node's own step from a scenario's
        # own steps, not from a Background, or from a scenario the features
        # do not hold.
        attr_accessor :outside_background #: bool
        # The earliest scenario, in source order, that opens with this prefix.
        attr_accessor :first #: Place?
        # True once a record of this node's own step lacks `mutates false`:
        # it declares `mutates true`, is a compat step with no declaration,
        # or has no step record to read the declaration from.
        attr_accessor :may_write #: bool

        #: (Array[String], bool, Node?) -> void
        def initialize(texts, with_argument, parent)
          @texts = texts
          @with_argument = with_argument
          @parent = parent
          @children = {}
          @count = 0
          @ms = 0
          @outside_background = false
          @first = nil
          @may_write = false
        end
      end

      # The run's notes. `dir` is the run directory, which each step entry's
      # `record` is relative to; `scenarios` are head's own executions, and
      # `features` the scenarios the run selected.
      #: (String, Array[Hash[Symbol, untyped]], Array[Scenario]) -> Array[Hash[Symbol, untyped]]
      def self.findings(dir, scenarios, features)
        records = one_per_scenario(scenarios)
        return [] if records.empty?

        total = records.sum { elapsed(_1[:started_at], _1[:finished_at]) }
        return [] if total.zero?

        without_overlaps(candidates(trie(dir, records, features), total * FLOOR)).map { note(_1, total) }
      end

      # One record per scenario, the latest started: a `--repeat` run holds
      # several records for one scenario, and a run over several
      # environments one per environment. Counting them would report the
      # scenario's own repetition as an opening shared between scenarios
      # that are the same one, and a process fixture is built once per
      # environment anyway, so lifting it would save nothing across them.
      #: (Array[Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def self.one_per_scenario(scenarios)
        latest = {} #: Hash[Array[untyped], Hash[Symbol, untyped]]
        scenarios.each do |record|
          key = [record[:feature], record[:line]]
          kept = latest.fetch(key, nil)
          next latest[key] = record unless kept

          started = moment(record[:started_at])
          before = moment(kept[:started_at])
          latest[key] = record if started && before && started >= before
        end
        latest.values
      end

      #: (untyped) -> Float?
      def self.moment(text)
        Time.iso8601(text.to_s).to_f
      rescue ArgumentError
        nil
      end

      #: (untyped, untyped) -> Integer
      def self.elapsed(started_at, finished_at)
        from = moment(started_at)
        to = moment(finished_at)
        return 0 unless from && to

        ms = ((to - from) * 1000).round
        ms.positive? ? ms : 0
      end

      # Every opening the records walked, each with how many scenarios
      # walked it and how long their steps up to it took.
      #: (String, Array[Hash[Symbol, untyped]], Array[Scenario]) -> Node
      def self.trie(dir, records, features)
        root = Node.new([], false, nil)
        held = features.to_h { [[_1.uri, _1.line], _1] }
        records.each do |record|
          node = root
          prefix_ms = 0
          place = Place.new(feature: record[:feature], line: record[:line])
          lines = opening_lines(record, held[[record[:feature], record[:line]]])
          (record[:steps] || []).each_with_index do |step, index|
            line = lines&.[](index)
            break if line && EXERCISES.include?(line.kind.to_s)

            read = step[:record] ? step_record(File.join(dir, step[:record].to_s)) : nil
            prefix_ms += elapsed(read[:started_at], read[:finished_at]) if read
            node = reached(node, step, line, place, prefix_ms, read)
          end
        end
        root
      end

      # The node one record reached through one step, with that record counted.
      #: (Node, Hash[Symbol, untyped], PickleStep?, Place, Integer, Hash[Symbol, untyped]?) -> Node
      def self.reached(node, step, line, place, prefix_ms, read)
        argument = !line.nil? && !(line.doc_string.nil? && line.table.nil?)
        key = JSON.generate([step[:text], line&.doc_string, line&.doc_string_media_type, line&.table])
        child = node.children[key] ||= Node.new([*node.texts, step[:text].to_s], node.with_argument || argument, node)
        child.count += 1
        child.ms += prefix_ms
        first = child.first
        child.first = place if first.nil? || before?(place, first)
        child.may_write = true if read.nil? || read[:mutates] != false
        child.outside_background = true unless line&.background
        child
      end

      # The steps of the scenario a record ran, when the run's features hold
      # that scenario with the same step texts.
      #: (Hash[Symbol, untyped], Scenario?) -> Array[PickleStep]?
      def self.opening_lines(record, scenario)
        entries = (record[:steps] || []) #: Array[Hash[Symbol, untyped]]
        return nil unless scenario && scenario.steps.size == entries.size
        return nil unless scenario.steps.each_with_index.all? { |line, index| line.text == entries[index][:text] }

        scenario.steps
      end

      # A record that is not there, or not readable, says nothing about the
      # step's own time or what it declares; the node reads as a step that
      # may write, so no fixture is named for it.
      #: (String) -> Hash[Symbol, untyped]?
      def self.step_record(dir)
        JSON.parse(File.read(File.join(dir, "record.json"), encoding: "UTF-8"), symbolize_names: true)
      rescue StandardError
        nil
      end

      #: (Place, Place) -> bool
      def self.before?(one, other)
        one.feature < other.feature || (one.feature == other.feature && one.line < other.line)
      end

      # Each opening two or more scenarios walked that clears the floor.
      #: (Node, Float, ?Array[Node]) -> Array[Node]
      def self.candidates(node, minimum, found = [])
        node.children.each_value do |child|
          found << child if child.count >= 2 && child.ms >= minimum
          candidates(child, minimum, found)
        end
        found
      end

      #: (Node, Node) -> bool
      def self.ancestor?(ancestor, descendant)
        node = descendant.parent #: Node?
        loop do
          current = node
          break unless current
          return true if current.equal?(ancestor)

          node = current.parent
        end
        false
      end

      # True when `one` names a better opening than `other`: it covers more
      # step executions, or as many with more steps, or comes first in
      # source order. Every candidate has a place, since a record reached it.
      #: (Node, Node) -> bool
      def self.ranks_above?(one, other)
        executions = [one, other].map { _1.count * _1.texts.size }
        return executions[0] > executions[1] if executions[0] != executions[1]
        return one.texts.size > other.texts.size if one.texts.size != other.texts.size

        place = one.first
        place_of_other = other.first
        !place.nil? && !place_of_other.nil? && before?(place, place_of_other)
      end

      # One note per family of nested openings: the best of the family, and
      # none of the openings it holds or sits inside.
      #: (Array[Node]) -> Array[Node]
      def self.without_overlaps(found)
        remaining = found.dup
        selected = [] #: Array[Node]
        until remaining.empty?
          best = remaining.fetch(0)
          remaining.drop(1).each { best = _1 if ranks_above?(_1, best) }
          selected << best
          remaining.reject! { _1.equal?(best) || ancestor?(_1, best) || ancestor?(best, _1) }
        end
        selected
      end

      # The first shared step, in order, that may write.
      #: (Node) -> String?
      def self.first_writing_step(node)
        chain(node).find(&:may_write)&.texts&.last
      end

      # True when every record reached every shared step from a Background.
      #: (Node) -> bool
      def self.all_from_background?(node)
        chain(node).none?(&:outside_background)
      end

      # The shared steps, in order, as the nodes that hold them.
      #: (Node) -> Array[Node]
      def self.chain(node)
        steps = [] #: Array[Node]
        current = node #: Node?
        while current && current.parent
          steps.unshift(current)
          current = current.parent
        end
        steps
      end

      # A number with at most `digits` after the point and no trailing zero,
      # as JavaScript writes one.
      #: (Float, Integer) -> String
      def self.number(value, digits)
        rounded = value.round(digits)
        rounded == rounded.to_i ? rounded.to_i.to_s : rounded.to_s
      end

      #: (Node, Integer) -> Hash[Symbol, untyped]
      def self.note(node, total)
        # One decimal on the seconds: a wall-clock measurement of a whole
        # scenario opening carries nowhere near millisecond accuracy, and
        # three decimals would claim it does.
        seconds = number(node.ms / 1000.0, 1)
        share = number(node.ms.to_f / total * 100, 1)
        steps = node.texts.map { %("#{_1}") }.join(", ")
        # Advice to move steps into a Background they already sit in sends
        # the reader to change nothing.
        in_background = all_from_background?(node)
        { severity: "note", code: "repeated-scenario-prefix", **(node.first ? { file: node.first.feature } : {}),
          message: "#{node.count} scenarios begin with the same #{node.texts.size} step#{"s" unless node.texts.size == 1}, " \
                   "which took #{seconds} seconds across them, #{share}% of this run's summed scenario time. " \
                   "The shared steps: #{steps}. " \
                   "#{"The shared steps take the same docstring or table. " if node.with_argument}#{lift(node, in_background)}",
          fix: in_background ? IN_BACKGROUND : Codes.fix("repeated-scenario-prefix").to_s }
      end

      IN_BACKGROUND = "No change is necessary. The shared steps already sit in a Background. " \
                      "A process-scope fixture fits only an opening whose steps all declare mutates: false."

      # Where the opening can go. `mutates` is the step's own declaration,
      # so this trusts it rather than guessing from the trace whether the
      # opening wrote anything.
      #: (Node, bool) -> String
      def self.lift(node, in_background)
        writer = first_writing_step(node)
        return %(Every shared step declares mutates: false, so a "process"-scope fixture (nukadoko.config.rb fixtures) can build this opening once for all of them.) unless writer

        %("#{writer}" does not declare mutates: false, so a later scenario may read what this opening writes: ) +
          %(a "process"-scope fixture would share that state between scenarios.) +
          (in_background ? " The shared steps already sit in a Background." : " A Background keeps the shared steps in one place and still runs them for each scenario.")
      end
    end
  end
end
