# frozen_string_literal: true
# rbs_inline: enabled

# What the lines of one trace say about the work they report, folded in
# the order each service's file holds them: how many there are of each
# kind, whether every request the step sent and every job it enqueued has
# reported its end, and, for each selection a count names, how many lines
# match, what they were (Counted), and how many may. Pure. Which lines are
# the trace's, and reading and redacting them, are the caller's.
#
# A step's trace is one across the services of its system, and each
# service nukadoko serves writes its own file, so every line the tally
# folds names the service whose file holds it. What the step did is one
# count; what a service reported is counted under its name, and so is
# every gap that one service's lines leave open. A count may name one
# service, and then counts that service's lines alone; one that names none
# counts every service's, so "nothing was written" means nothing anywhere.
#
# The format writes an operation's line when the operation ends, after the
# lines of everything inside it. So a request's line closes what the
# request did, and a job's `perform` line closes that run of the job: the
# work a trace reports is whole once every request the step stamped has
# its line and every job enqueued in the trace has performed. A request's
# line names the span the step put in its `traceparent`, so each one is
# matched to the request that sent it, whichever service's file holds the
# line; a line with a bare trace id stands for one request to the service
# whose file holds it. A job is matched under the service that reported
# it, since a job id is the program's own and two programs can write the
# same one. Lines of several processes are in write order, so the counts
# per job are compared, never their order. A run_command process is work
# no count bounds while it may still run, so a trace whose step ran one is
# not whole until it closed with no process of its group left.
#
# A service the step sent a request to whose events nukadoko does not read
# (one that names no `{events}`, or one at a `url`) leaves the trace open
# under its name: no line says where that service's work ended.
#
# A count never drops a line it cannot read as a match or a miss: a line
# that may be any line is counted as one that may match, by its cause, and
# so is a readable line no step owns in the step's window, when it could
# match. A db line whose match depends on its commit state is kept until
# the reading, since a later `tx` line of the trace decides it.
#
# Whether a db line's change persisted is decided from the lines of the
# service that wrote it alone, as the format states it: a `tx` of one
# program holds no statement of another, and two programs can write the
# same id. A line with `committed` is in that state unless a `tx` on its
# parent chain rolled back, which makes it unknown; otherwise the change
# persisted when every `tx` on its parent chain committed and did not when
# one rolled back; anything else is unknown.
#
# Each service reads its own tables list, so a line a db selection leaves
# out is placed by the list of the service that wrote it.
module Nukadoko
  module Engine
    module Events
      # Why a reading of a step's events may not hold everything its work
      # did, in the order a record lists them.
      GAP_WORDS = %w[inlet-unnamed system-unread producer-not-run no-requests processes-unbounded mcp-unbounded service-unrecorded no-lines
                     request-unreported jobs-pending kind-unreported unreadable truncated file-replaced].freeze

      # Why a line may match a selection, as a count's `maybe` names it.
      MAYBE_CAUSES = %w[unreadable undefined_kind unknown_version field_unknown holds_unknown commit_unknown unowned].freeze

      TABLE_HOLDS = %w[state bookkeeping infrastructure].freeze

      # The tables of a system whose program names no tables list.
      NO_MARKED_TABLES = { marked: {} }.freeze #: Hash[Symbol, untyped]


      # What `table` holds by `tables`, when it is marked; nil for a table
      # that holds state, or when the list was not read.
      #: (Hash[Symbol, untyped], untyped) -> String?
      def self.mark_of(tables, table)
        return nil if tables[:unread] || !table.is_a?(String)

        tables[:marked][table]
      end

      # What `tables` says of a line a count of `selection` would count:
      # "counted", a holding the count leaves out, or "unknown". Only a db
      # selection that names no table leaves a line out.
      #: (Hash[String, untyped], Line, Hash[Symbol, untyped]) -> String
      def self.table_rule(selection, line, tables)
        return "counted" if selection["kind"] != "db" || selection.key?("table")
        return "counted" unless line.event? && line.kind == "db"
        return "unknown" if tables[:unread]

        table = (line.object || {})["table"]
        return tables[:marked].any? ? "unknown" : "counted" if table == "unknown"

        mark_of(tables, table) || "counted"
      end

      # The order a record lists gaps in: GAP_WORDS, then the service a gap
      # names.
      #: (Hash[Symbol, untyped]) -> [Integer, String]
      def self.gap_order(gap) = [GAP_WORDS.index(gap[:gap]) || GAP_WORDS.size, gap[:service].to_s]

      # The gaps of a reading of a selection of `kind`: the trace's, and
      # `kind-unreported` when the system's program reported no line of it.
      #: (Array[Hash[Symbol, untyped]], String, (KindsSeen | AnyKindsSeen)) -> Array[Hash[Symbol, untyped]]
      def self.reading_gaps(open, kind, kinds)
        gaps = kinds.has?(kind) ? open.dup : [*open, { gap: "kind-unreported", kind: kind }]
        gaps.sort_by { gap_order(_1) }
      end

      # Each service whose file a reading found replaced or made shorter, as
      # its gaps say: the file a later pass reads is not the one it read.
      #: (Array[Hash[Symbol, untyped]]) -> Hash[String, bool]
      def self.replaced_services(open)
        open.filter_map { [_1[:service].to_s, true] if _1[:gap] == "file-replaced" && _1[:service] }.to_h
      end

      # The kinds a system's program has reported so far.
      class KindsSeen
        # @rbs @seen: Hash[String, bool]

        #: () -> void
        def initialize
          @seen = {} #: Hash[String, bool]
        end

        #: (Line) -> void
        def note(line) = (@seen[line.kind.to_s] = true if line.event?)

        #: (String) -> bool
        def has?(kind) = @seen.key?(kind)
      end

      # The kinds any of several services' programs has reported: what a
      # count that names no service reads, since one service reporting a
      # kind is enough for its absence elsewhere to mean something. `note`
      # goes to none of them: each is noted where its own lines are read.
      class AnyKindsSeen
        # @rbs @seen: Array[KindsSeen]

        #: (Array[KindsSeen]) -> void
        def initialize(seen)
          @seen = seen
        end

        #: (Line) -> void
        def note(line) = nil

        #: (String) -> bool
        def has?(kind) = @seen.any? { _1.has?(kind) }
      end

      # Whether a db line's change persisted, from the lines noted so far.
      class CommitIndex
        # @rbs @by_id: Hash[String, Symbol]
        # @rbs @parents: Hash[String, [bool, untyped]]
        # @rbs @repeated: Hash[String, bool]

        #: () -> void
        def initialize
          @by_id = {} #: Hash[String, Symbol]
          @parents = {} #: Hash[String, [bool, untyped]]
          @repeated = {} #: Hash[String, bool]
        end

        #: (Line) -> void
        def note(line)
          id = (line.object || {})["id"]
          return unless id.is_a?(String)
          return @repeated[id] = true if @by_id.key?(id)

          @by_id[id] = if %w[undefined-kind unknown-version].include?(line.state) then :unknown
                       elsif line.event? && line.kind == "tx" then (line.object || {})["phase"] == "rollback" ? :rolled_back : :committed
                       else :other
                       end
          object = line.object || {}
          @parents[id] = [object.key?("parent"), object["parent"]]
        end

        # "persisted", "not-persisted", or "unknown".
        #: (Hash[String, untyped]) -> String
        def state_of(object)
          own = object["committed"]
          return "unknown" if object.key?("committed") && ![true, false].include?(own)

          ends = :no_tx
          seen = {} #: Hash[String, bool]
          has_next = object.key?("parent")
          after = object["parent"]
          txs = 0
          loop do
            unless has_next
              ends = txs.positive? ? :committed : :no_tx
              break
            end
            if !after.is_a?(String) || seen[after] || @repeated[after]
              ends = :ambiguous
              break
            end
            seen[after] = true
            found = @by_id.fetch(after, nil)
            if found.nil?
              ends = :dangling
              break
            end
            if found == :unknown
              ends = :ambiguous
              break
            end
            if found == :other
              ends = txs.positive? ? :committed : :no_tx
              break
            end
            if found == :rolled_back
              ends = :rolled_back
              break
            end
            txs += 1
            parent = @parents.fetch(after, nil)
            has_next = parent ? parent[0] : false
            after = parent ? parent[1] : nil
          end
          if object.key?("committed")
            return "unknown" if %i[rolled_back ambiguous].include?(ends)

            return own ? "persisted" : "not-persisted"
          end
          return "not-persisted" if ends == :rolled_back
          return "persisted" if ends == :committed

          "unknown"
        end
      end

      # Every span id the step stamped, in no particular service's order.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def self.spans_of(inputs) = inputs[:spans].values.flatten

      # How many requests the step stamped, the ones whose span id was not
      # kept included.
      #: (Hash[Symbol, untyped]) -> Integer
      def self.stamped_count(inputs) = spans_of(inputs).size + (inputs[:spans_not_kept] || {}).values.sum

      # What one service's lines said, as the fold counts them. A service
      # holds the commit chains of its own lines, since a `tx` of one
      # process holds no statement of another.
      class ServiceState
        attr_accessor :lines #: Integer
        attr_accessor :unreadable #: Integer
        attr_accessor :unowned #: Integer
        attr_accessor :process_requests #: Integer
        attr_accessor :bare #: Integer
        attr_reader :kinds #: Hash[String, Integer]
        attr_reader :jobs #: Hash[String, [Integer, Integer]]
        attr_reader :commits #: CommitIndex

        #: () -> void
        def initialize
          @lines = 0
          @unreadable = 0
          @unowned = 0
          @process_requests = 0
          @bare = 0
          @kinds = Hash.new(0) #: Hash[String, Integer]
          @jobs = {} #: Hash[String, [Integer, Integer]]
          @commits = CommitIndex.new
        end
      end

      # One trace's lines, folded in each service's file order.
      class Tally
        # @rbs @inputs: Hash[Symbol, untyped]
        # @rbs @stamped: Hash[String, bool]
        # @rbs @reported: Hash[String, bool]
        # @rbs @process_spans: Hash[String, bool]
        # @rbs @mcp_spans: Array[String]
        # @rbs @selections: Array[Hash[Symbol, untyped]]
        # @rbs @tables: Hash[String, Hash[Symbol, untyped]]
        # @rbs @states: Hash[String, ServiceState]
        # @rbs @counts: Array[Hash[Symbol, untyped]]
        # @rbs @grouped: Array[Counted::Groups]
        # @rbs @left_out: Array[Counted::Groups]
        # @rbs @awaiting: Array[Array[[Hash[String, untyped], String, String]]]

        # `inputs`: `spans` (the span ids of the requests the step stamped,
        # by the service each went to), `spans_not_kept` (by service),
        # `processes` ("none", "ended", or "unbounded"), `process_spans`,
        # `mcp_spans`, `selections` (each `selection` with the one `service`
        # it counts, if it names one), `tables` (by service), and
        # `unrecorded` (each service whose events nukadoko does not read).
        #: (Hash[Symbol, untyped]) -> void
        def initialize(inputs)
          @inputs = inputs
          @stamped = Events.spans_of(inputs).to_h { [_1, true] } #: Hash[String, bool]
          @reported = {} #: Hash[String, bool]
          @process_spans = (inputs[:process_spans] || []).to_h { [_1, true] } #: Hash[String, bool]
          @mcp_spans = (inputs[:mcp_spans] || []).uniq #: Array[String]
          @selections = inputs[:selections] || [] #: Array[Hash[Symbol, untyped]]
          @tables = inputs[:tables] || {} #: Hash[String, Hash[Symbol, untyped]]
          @states = {} #: Hash[String, ServiceState]
          @counts = @selections.map { { yes: 0, maybe: MAYBE_CAUSES.to_h { [_1, 0] } } }
          @grouped = @selections.map { Counted::Groups.new(_1[:selection]["kind"]) }
          @left_out = @selections.map { Counted::Groups.new(_1[:selection]["kind"]) }
          @awaiting = @selections.map { [] } #: Array[Array[[Hash[String, untyped], String, String]]]
        end

        # A readable line of `service`'s file whose trace is the tally's, in
        # file order.
        #: (Line, String) -> void
        def owned(line, service)
          state = state_of(service)
          tables = tables_of(service)
          state.lines += 1
          state.kinds[line.kind.to_s] += 1
          state.commits.note(line)
          object = line.object || {}
          @selections.each_with_index do |counted, index|
            next unless counting?(index, service)

            selection = counted[:selection]
            match = Selection.match(selection, line)
            next if match == "no"

            rule = Events.table_rule(selection, line, tables)
            count = @counts[index]
            if match == "commit-state"
              @awaiting[index] << [object, %w[counted unknown].include?(rule) ? rule : "left-out", service]
            elsif rule == "counted"
              if match == "yes"
                count[:yes] += 1
                @grouped[index].add(object)
              else count[:maybe][match] += 1
              end
            elsif rule == "unknown" then count[:maybe][match == "yes" ? "holds_unknown" : match] += 1
            elsif match == "yes" then @left_out[index].add(object)
            end
          end
          return unless line.event?

          span = line.trace&.span
          if line.kind == "request"
            if span.nil? then state.bare += 1
            elsif @stamped.key?(span) then @reported[span] = true
            elsif @process_spans.key?(span) then state.process_requests += 1
            end
          elsif line.kind == "job"
            pair = state.jobs.fetch(object["job_id"], nil)
            enqueues = pair ? pair[0] : 0
            performs = pair ? pair[1] : 0
            state.jobs[object["job_id"]] = object["phase"] == "enqueue" ? [enqueues + 1, performs] : [enqueues, performs + 1]
          end
        end

        # An unreadable line of `service`'s file whose text carries the
        # tally's trace id.
        #: (String) -> void
        def damaged(service)
          state_of(service).unreadable += 1
          @counts.each_with_index { |count, index| count[:maybe]["unreadable"] += 1 if counting?(index, service) }
        end

        # A readable line of `service`'s file that no step owns, written in
        # the step's window.
        #: (Line, String) -> void
        def unowned(line, service)
          state_of(service).unowned += 1
          @selections.each_with_index do |counted, index|
            next unless counting?(index, service)
            next if Selection.match(counted[:selection], line) == "no"

            @counts[index][:maybe]["unowned"] += 1 if %w[counted unknown].include?(Events.table_rule(counted[:selection], line, tables_of(service)))
          end
        end

        # What the lines folded so far say, with what each service's reader
        # knows of its file: `files` is `truncated` and `replaced` by
        # service. A service with no entry in `files` has none in the
        # reading.
        #: (Hash[String, Hash[Symbol, bool]]) -> Hash[Symbol, untyped]
        def reading(files)
          read = files.map { |service, file| [service, state_of(service), file] } #: Array[[String, ServiceState, Hash[Symbol, bool]]]
          requests = Events.stamped_count(@inputs)
          mcp_unbounded = @mcp_spans.count { !@stamped.key?(_1) }
          processes = @inputs[:processes]
          open = [] #: Array[Hash[Symbol, untyped]]
          open << { gap: "no-requests" } if requests.zero? && processes == "none" && @mcp_spans.empty?
          open << { gap: "processes-unbounded" } if processes == "unbounded"
          open << { gap: "mcp-unbounded", calls: mcp_unbounded } if mcp_unbounded.positive?
          (@inputs[:unrecorded] || []).each { open << { gap: "service-unrecorded", service: _1 } }
          read.each { |service, state, file| open.concat(service_gaps(service, state, file)) }
          open = open.sort_by { Events.gap_order(_1) }
          counts = @selections.each_with_index.map { |counted, index| decided(counted[:selection], index, read) }
          { lines: read.sum { _2.lines }, unreadable: read.sum { _2.unreadable }, unowned: read.sum { _2.unowned },
            services: read.to_h { |service, state, _file|
              [service, { lines: state.lines, kinds: state.kinds.dup, unreadable: state.unreadable,
                          unowned: state.unowned, process_requests: state.process_requests }]
            },
            whole: open.empty?, open: open, counts: counts }
        end

        private

        #: (String) -> ServiceState
        def state_of(service) = @states[service] ||= ServiceState.new

        #: (String) -> Hash[Symbol, untyped]
        def tables_of(service) = @tables[service] || NO_MARKED_TABLES

        # Whether the count at `index` counts what `service`'s file holds:
        # every service's, unless the count names one.
        #: (Integer, String) -> bool
        def counting?(index, service)
          named = @selections[index][:service]
          named.nil? || named == service
        end

        # What one service's lines leave open.
        #: (String, ServiceState, Hash[Symbol, bool]) -> Array[Hash[Symbol, untyped]]
        def service_gaps(service, state, file)
          sent = (@inputs[:spans][service] || []).size + ((@inputs[:spans_not_kept] || {})[service] || 0)
          matched = (@inputs[:spans][service] || []).count { @reported.key?(_1) }
          unmatched = [0, sent - matched - state.bare].max
          silent = sent.positive? && state.lines.zero? && state.unreadable.zero? && !file[:replaced]
          pending = state.jobs.select { |_, (enqueues, performs)| performs < enqueues }.keys
          gaps = [] #: Array[Hash[Symbol, untyped]]
          gaps << { gap: "no-lines", service: service } if silent
          gaps << { gap: "request-unreported", service: service, requests: unmatched } if !silent && unmatched.positive?
          gaps << { gap: "jobs-pending", service: service, job_ids: pending } if pending.any?
          gaps << { gap: "unreadable", service: service, lines: state.unreadable } if state.unreadable.positive?
          gaps << { gap: "truncated", service: service } if file[:truncated]
          gaps << { gap: "file-replaced", service: service } if file[:replaced]
          gaps
        end

        #: (Hash[String, untyped], Integer, Array[untyped]) -> Hash[Symbol, untyped]
        def decided(selection, index, read)
          count = @counts[index]
          wanted = selection["committed"] == true ? "persisted" : "not-persisted"
          matched = [] #: Array[Hash[String, untyped]]
          out = [] #: Array[Hash[String, untyped]]
          unknown = 0
          holds_unknown = 0
          @awaiting[index].each do |object, as, service|
            state = state_of(service).commits.state_of(object)
            if state == "unknown"
              unknown += 1 unless as == "left-out"
            elsif state == wanted
              case as
              when "counted" then matched << object
              when "unknown" then holds_unknown += 1
              else out << object
              end
            end
          end
          maybe = count[:maybe].merge("holds_unknown" => count[:maybe]["holds_unknown"] + holds_unknown, "commit_unknown" => count[:maybe]["commit_unknown"] + unknown)
          { yes: count[:yes] + matched.size, maybe: maybe, counted: @grouped[index].groups(matched),
            left_out: @left_out[index].groups(out).map { _1.merge(holds: Events.mark_of(marking_tables(read, _1[:fields]["table"]), _1[:fields]["table"])) } }
        end

        # The tables list that marks `table`, among the services read: a
        # table one service's list marks is that service's.
        #: (Array[untyped], untyped) -> Hash[Symbol, untyped]
        def marking_tables(read, table)
          return NO_MARKED_TABLES unless table.is_a?(String)

          found = read.find { |service, _state, _file| Events.mark_of(tables_of(service), table) }
          found.nil? ? NO_MARKED_TABLES : tables_of(found.first)
        end
      end
    end
  end
end
