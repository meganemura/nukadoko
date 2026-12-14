# frozen_string_literal: true
# rbs_inline: enabled

require "json"
require "fileutils"

# The execution events each service of a served system appends to the file
# `{events}` names (docs/execution-events.md, docs/spec.md "Execution
# events"): each step's slice of them, written beside its record when the
# step ends, and, once the system has stopped, each service's redacted copy
# and each step's lines that arrived after its record. Boundary: owns no
# file (the program writes it, Program makes and removes it), and decides
# nothing a line says (Events, Selection, Tally do).
#
# One reader over every service: a step's trace runs across them, and one
# wait reads them all, so a line one service wrote for a request another
# service passed on closes work the first service's file leaves open. A
# service whose events nukadoko does not read (one that names no
# `{events}`, or one at a `url`) has no file here, and the steps that sent
# it a request say so (`service-unrecorded`).
#
# A line belongs to the step whose trace id its parsed `trace` field
# holds, never to one whose id merely appears in its text: a value inside
# an event can hold an id too. An unreadable line has no owner, so no
# step's events take data from it; when its text carries a step's trace
# id by the program log's rule, the step's slice counts it as damage to
# its trace, and the line is kept only in the system's copy.
#
# The program writes the file directly, not through a pipe nukadoko
# redacts, so only redacted copies reach the run directory: each line is
# parsed, redacted with the step's secrets, and written again as JSON, so
# a copy is JSON wherever a secret was, and a record shows exactly what
# was read. An unreadable line has no object to redact, so its text is
# redacted as the program log's is.
#
# The file nukadoko made is the one read. A file that is replaced, or made
# shorter, while the scenarios run is no longer read, and every step from
# then on says so (`file-replaced`), since what it read may be incomplete.
#
# A step that stamped a request, or gave a process its trace, reads the
# file as it waits, as the program log's slice does (Trace::Log): until no
# line of its own has arrived for QUIET seconds after the later of its
# last such line and the moment it ended, and no longer than SETTLE.
module Nukadoko
  module Engine
    module Events
      SYSTEM_FILE = "events.jsonl"
      # The most one of a step's files holds; a step whose lines come to
      # more keeps the first of them, marked `truncated`.
      SLICE_CAP = 16 * 1024 * 1024
      QUIET = 0.03
      SETTLE = 0.3
      POLL = 0.01
      READ_CHUNK = 1024 * 1024

      # The file beside the step record that holds a service's lines of the
      # step.
      #: (String) -> String
      def self.slice_file(service) = "events.#{service}.jsonl"

      # The file beside the step record for a service's lines of the step
      # that arrived after its record was written.
      #: (String) -> String
      def self.late_file(service) = "events-late.#{service}.jsonl"

      # Whether `name` is a file a service's slice or late lines take beside
      # a step record, whatever the service's name, in any case: a step may
      # not attach one.
      #: (String) -> bool
      def self.events_file?(name) = name.match?(/\Aevents(-late)?\.[a-z0-9_-]+\.jsonl\z/i)

      # The line as a copy keeps it: the parsed object redacted and written
      # again, or the text redacted when there is no object.
      #: (String, Line, Secrets) -> String
      def self.kept_line(text, line, secrets)
        return secrets.redact_string(text) unless line.readable?

        JsJson.generate(secrets.redact(line.object))
      rescue ArgumentError
        # Two keys that redact to one: the text, redacted, loses neither.
        secrets.redact_string(text)
      end

      # Hands each complete line of `path` from byte `from` to the block,
      # with the byte it starts at, a chunk at a time, and returns the byte
      # after the last complete line: a line still being written is read by
      # the next call. A file that does not exist yet has no lines.
      #: (String, Integer) { (String, Integer) -> void } -> Integer
      def self.each_line(path, from)
        File.open(path, "rb") do |file|
          offset = from
          carry = "".b
          loop do
            chunk = file.pread(READ_CHUNK, offset + carry.bytesize)
            bytes = carry + chunk
            stop = bytes.rindex("\n")
            if stop.nil?
              carry = bytes
              next
            end
            start = 0
            bytes.byteslice(0, stop + 1).to_s.each_line("\n") do |raw|
              yield raw.chomp("\n").force_encoding("UTF-8").scrub, offset + start
              start += raw.bytesize
            end
            offset += stop + 1
            carry = bytes.byteslice(stop + 1, bytes.bytesize).to_s
          rescue EOFError
            return offset
          end
        end
      rescue SystemCallError
        from
      end

      # A step's process count as a tally reads it: none, all ended, or one
      # that may still send.
      #: (Array[Hash[Symbol, untyped]]?) -> String
      def self.processes_state(processes)
        return "none" if processes.nil? || processes.empty?

        processes.all? { _1[:group] == "ended" } ? "ended" : "unbounded"
      end

      # What a tally needs of a step's trace. `unread` names the services
      # whose events nukadoko does not read, of which the ones the step sent
      # a request to leave the trace open under their name.
      #: (Trace::Boundary, Array[Hash[Symbol, untyped]]?, ?Array[String]) -> Hash[Symbol, untyped]
      def self.inputs_of(boundary, processes, unread = [])
        unrecorded = unread.select { boundary.stamped_by.fetch(_1, 0).positive? }
        { spans: boundary.spans.dup, spans_not_kept: boundary.spans_not_kept.dup, processes: processes_state(processes),
          process_spans: boundary.process_spans.dup, mcp_spans: boundary.mcp_spans.dup,
          **(unrecorded.empty? ? {} : { unrecorded: unrecorded }) }
      end

      # The tally inputs of a recorded slice: each service's stamped spans
      # as its entry holds them. The slice's own gaps say what its processes
      # left open: `processes-unbounded` names one that may still send, and
      # `no-requests` a step that ran none and stamped nothing. A step with
      # no gap of either kind that stamped nothing ran processes that all
      # ended. A service whose events the run did not read is named by the
      # slice's own `service-unrecorded`, since its entry is nil.
      #: (Hash[Symbol, untyped]) -> Hash[Symbol, untyped]
      def self.inputs_of_slice(slice)
        read = (slice[:services] || {}).reject { |_, own| own.nil? }
        has = ->(word) { (slice[:open] || []).any? { _1[:gap] == word } }
        processes = if has.("processes-unbounded") then "unbounded"
                    elsif has.("no-requests") || slice[:stamped].to_i.positive? then "none"
                    else "ended"
                    end
        unrecorded = (slice[:open] || []).filter_map { _1[:service] if _1[:gap] == "service-unrecorded" }
        { spans: read.to_h { |service, own| [service.to_s, own[:stamped_spans] || []] },
          spans_not_kept: read.to_h { |service, own| [service.to_s, [0, own[:stamped].to_i - (own[:stamped_spans] || []).size].max] },
          processes: processes, process_spans: slice[:process_spans] || [], mcp_spans: slice[:mcp_spans] || [],
          **(unrecorded.empty? ? {} : { unrecorded: unrecorded }) }
      end

      # Every service of a slice whose lines the run read, in its order.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def self.services_of(slice) = (slice[:services] || {}).filter_map { |service, own| service.to_s unless own.nil? }

      # What one of a step's files may still hold, out of SLICE_CAP.
      class Kept
        attr_reader :lines #: Array[String]
        attr_reader :truncated #: bool

        # @rbs @bytes: Integer

        #: () -> void
        def initialize
          @lines = []
          @bytes = 0
          @truncated = false
        end

        #: (String) -> void
        def keep(text)
          size = text.bytesize + 1
          if @truncated || @bytes + size > SLICE_CAP
            @truncated = true
            return
          end
          @bytes += size
          @lines << text
        end

        # Writes the kept lines to `name` in `dir` and returns `name`, or
        # nil when none were kept or the file could not be written.
        #: (String, String) -> String?
        def write(dir, name)
          return nil if @lines.empty?

          FileUtils.mkdir_p(dir)
          File.write(File.join(dir, name), "#{@lines.join("\n")}\n")
          name
        rescue SystemCallError
          nil
        end
      end

      # One service's events file, as a claim step's reading reads it
      # (Events.read).
      class ServiceFile
        attr_reader :service #: String
        attr_reader :path #: String
        attr_reader :prefix #: String

        # @rbs @made: [Integer, Integer, Integer]?
        # @rbs @replaced: bool
        # @rbs @kinds: KindsSeen
        # @rbs @kinds_read: Integer

        #: (String, String, String) -> void
        def initialize(service, path, prefix)
          @service = service
          @path = path
          @prefix = prefix
          made = identity
          @made = made
          @replaced = made.nil?
          @offset = made ? made[2] : 0
          # The service's kinds, read forward from the file's start the
          # first time a reading asks: earlier scenarios' lines say what
          # the program reports.
          @kinds = KindsSeen.new
          @kinds_read = 0
        end

        attr_accessor :offset #: Integer

        # Whether the file is still the one nukadoko made, asked before each
        # read from `offset`: once it answers false, it always does.
        #: (Integer) -> bool
        def readable?(offset)
          return false if @replaced

          now = identity
          @replaced = now.nil? || now[0] != @made&.[](0) || now[1] != @made&.[](1) || now[2] < offset
          !@replaced
        end

        #: () -> bool
        def replaced? = @replaced

        # The kinds this service's program has reported, through the end of
        # the file as it stands now.
        #: () -> KindsSeen
        def kinds_seen
          @kinds_read = Events.each_line(@path, @kinds_read) { |text, _| @kinds.note(Events.parse_line(text)) } if readable?(@kinds_read)
          @kinds
        end

        private

        #: () -> [Integer, Integer, Integer]?
        def identity
          stat = File.stat(@path)
          [stat.dev, stat.ino, stat.size]
        rescue SystemCallError
          nil
        end
      end

      # Every service's events file of one system, read forward as its steps
      # end.
      class Reader
        attr_reader :prefix #: String
        # One per service whose file this reader reads, in the program's
        # order.
        attr_reader :systems #: Array[ServiceFile]

        # @rbs @secrets: ^() -> Secrets
        # @rbs @unread: Array[String]
        # @rbs @producers: Hash[String, Hash[Symbol, untyped]]

        # `services` is each service of the system with a URL: `service` and
        # `path`, the file it appends its events to, or nil for a service
        # whose events nukadoko does not read.
        #: (Array[Hash[Symbol, untyped]], String, ^() -> Secrets) -> void
        def initialize(services, prefix, secrets)
          @prefix = prefix
          @secrets = secrets
          @unread = services.filter_map { _1[:service].to_s if _1[:path].nil? }
          @systems = services.filter_map { ServiceFile.new(_1[:service].to_s, _1[:path].to_s, prefix) if _1[:path] }
          @producers = {} #: Hash[String, Hash[Symbol, untyped]]
        end

        # Where the step whose trace is `trace_id` began, nil when this
        # reader sliced no such step.
        #: (String) -> Hash[Symbol, untyped]?
        def producer(trace_id) = @producers[trace_id]

        # Reads what every service's file gained since the last call and
        # writes the slice of `boundary`'s trace into `dir`.
        #: (String, Trace::Boundary, Array[Hash[Symbol, untyped]]?) -> Hash[Symbol, untyped]
        def slice(dir, boundary, processes)
          inputs = Events.inputs_of(boundary, processes, @unread)
          @producers[boundary.trace_id] = { trace_id: boundary.trace_id, from: @systems.to_h { [_1.service, _1.offset] }, inputs: inputs }
          tally = Tally.new(inputs)
          kept = @systems.to_h { [_1.service, Kept.new] }
          secrets = @secrets.()
          fold = lambda do |service, text|
            line = Events.parse_line(text)
            if !line.readable?
              next false unless Trace.id_in(text, @prefix) == boundary.trace_id

              tally.damaged(service)
              next true
            end
            owner = Events.owner_of(line, @prefix)
            tally.unowned(line, service) if owner.nil?
            next false unless owner == boundary.trace_id

            tally.owned(line, service)
            kept.fetch(service).keep(Events.kept_line(text, line, secrets))
            true
          end
          read_step(boundary.last_stamp_at, fold)
          reading = tally.reading(@systems.to_h { [_1.service, { truncated: kept.fetch(_1.service).truncated, replaced: _1.replaced? }] })
          services = @systems.to_h do |file|
            own = reading[:services].fetch(file.service)
            [file.service, { lines: own[:lines], file: kept.fetch(file.service).write(dir, Events.slice_file(file.service)), kinds: own[:kinds],
                             stamped: boundary.stamped_by.fetch(file.service, 0), stamped_spans: boundary.spans[file.service] || [],
                             unreadable: own[:unreadable], unowned: own[:unowned], process_requests: own[:process_requests] }]
          end
          { trace_id: boundary.trace_id, stamped: boundary.stamped, services: services.merge(@unread.to_h { [_1, nil] }),
            process_spans: boundary.process_spans.dup, **(boundary.mcp_spans.empty? ? {} : { mcp_spans: boundary.mcp_spans.dup }),
            whole: reading[:whole], open: reading[:open] }
        end

        # Once the system stopped: each service's redacted copy at
        # `copies[service]`, each step's lines past its slice in its
        # `Events.late_file(service)`, and what each file holds. `steps`
        # maps a trace id to [lines its slice read per service, its record's
        # directory, its tally inputs]. With inputs, a step's path and its
        # writes that persisted to a table that holds state are folded from
        # every line of its trace, across every service, and each of
        # `recounts` (`{ trace_id:, inputs:, selection:, service:,
        # replaced: }`) is counted again over every line of its trace,
        # leaving out what `tables`, each service's tables list, leaves out.
        # A writer's own kind counts in a path by `own_fields`, the fields
        # the change's intent reads on it.
        #: (Hash[String, String], Hash[String, Array[untyped]], ?recounts: Array[Hash[Symbol, untyped]], ?tables: Hash[String, Hash[Symbol, untyped]], ?own_fields: Hash[String, Array[String]]) -> Hash[Symbol, untyped]
        def collect(copies, steps, recounts: [], tables: {}, own_fields: {})
          own = { fields: own_fields, redact: ->(value) { @secrets.().redact(value) } }
          folds = steps.filter_map { |id, (_, _, inputs)| [id, PathFold.new(inputs.merge(tables: tables), own)] if inputs }.to_h
          writes = steps.filter_map { |id, (_, _, inputs)| [id, Tally.new(inputs.merge(selections: [{ selection: Selection::PERSISTED_WRITES }], tables: tables))] if inputs }.to_h
          # One per service: a kind one service reports says nothing about
          # another's program.
          kinds = @systems.to_h { [_1.service, KindsSeen.new] }
          tallies = recounts.map do
            Tally.new(_1[:inputs].merge(selections: [{ selection: _1[:selection], **(_1[:service] ? { service: _1[:service] } : {}) }], tables: tables))
          end
          tallies_of = Hash.new { |h, k| h[k] = [] } #: Hash[String, Array[Tally]]
          recounts.each_with_index { |recount, index| tallies_of[recount[:trace_id]] << tallies.fetch(index) }
          read = {} #: Hash[String, Hash[Symbol, untyped]]
          late = {} #: Hash[String, Hash[String, Hash[Symbol, untyped]]]
          @systems.each do |file|
            found = collect_service(file, copies[file.service], steps, folds: folds, writes: writes, kinds: kinds.fetch(file.service), tallies_of: tallies_of)
            read[file.service] = found[:counted]
            found[:late].each { |id, slice| (late[id] ||= {})[file.service] = slice }
          end
          # Nothing is kept, so nothing is cut.
          files_of = lambda do |replaced|
            @systems.to_h { [_1.service, { truncated: false, replaced: replaced[_1.service] == true }] }
          end
          paths = folds.to_h { |id, fold| [id, fold.path(files_of.((steps.fetch(id)[3] || {})))] }
          # Only a write the lines say persisted counts.
          secrets = @secrets.()
          state_writes = writes.filter_map do |id, tally|
            counted = tally.reading(files_of.((steps.fetch(id)[3] || {})))[:counts][0][:counted]
            [id, secrets.redact(counted)] if counted.any?
          end.to_h
          recounted = recounts.each_with_index.map do |recount, index|
            reading = tallies.fetch(index).reading(files_of.(recount[:replaced] || {}))
            count = reading[:counts][0]
            # The kinds of the service the claim counted, or of every
            # service it counted lines of.
            seen = recount[:service] ? (kinds[recount[:service]] || KindsSeen.new) : AnyKindsSeen.new(kinds.values)
            { lines: reading[:lines], unreadable: reading[:unreadable], count: count.merge(counted: secrets.redact(count[:counted])),
              open: Events.reading_gaps(reading[:open], recount[:selection]["kind"], seen) }
          end
          { services: read, late: late, paths: paths, state_writes: state_writes, recounted: recounted }
        end

        private

        # Reads one service's whole file into the folds and tallies the stop
        # shares across its services, and writes its copy and its steps'
        # late lines.
        #: (ServiceFile, String?, Hash[String, Array[untyped]], folds: Hash[String, PathFold], writes: Hash[String, Tally], kinds: KindsSeen, tallies_of: Hash[String, Array[Tally]]) -> Hash[Symbol, untyped]
        def collect_service(file, copy, steps, folds:, writes:, kinds:, tallies_of:)
          service = file.service
          secrets = @secrets.()
          counts = { lines: 0, owned: 0, unowned: 0, unreadable: 0 }
          undefined_kinds = Hash.new(0) #: Hash[String, Integer]
          seen = Hash.new(0) #: Hash[String, Integer]
          late = {} #: Hash[String, Hash[Symbol, untyped]]
          late_kept = {} #: Hash[String, Kept]
          copied = !copy.nil?
          out = if copy.nil?
                  nil
                else
                  begin
                    FileUtils.mkdir_p(File.dirname(copy))
                    File.open(copy, "w")
                  rescue SystemCallError
                    copied = false
                    nil
                  end
                end
          Events.each_line(file.path, 0) do |text, _|
            line = Events.parse_line(text)
            counts[:lines] += 1
            owner = Events.owner_of(line, @prefix)
            if !line.readable? then counts[:unreadable] += 1
            elsif owner.nil? then counts[:unowned] += 1
            end
            undefined_kinds[line.kind.to_s] += 1 if line.state == "undefined-kind"
            kinds.note(line)
            # Ownership as the slice reads it: a damaged line by the id its
            # text carries, a readable one by its `trace` field.
            if !line.readable?
              if (id = Trace.id_in(text, @prefix))
                folds[id]&.damaged(service)
                writes[id]&.damaged(service)
                tallies_of.fetch(id, []).each { _1.damaged(service) }
              end
            elsif owner
              folds[owner]&.owned(line, service)
              writes[owner]&.owned(line, service)
              tallies_of.fetch(owner, []).each { _1.owned(line, service) }
            end
            shown = Events.kept_line(text, line, secrets)
            begin
              out&.puts(shown)
            rescue SystemCallError
              copied = false
            end
            next unless owner

            counts[:owned] += 1
            step = steps[owner] or next
            seen[owner] += 1
            next if seen[owner] <= (step[0].is_a?(Hash) ? (step[0][service] || 0) : step[0].to_i)

            (late_kept[owner] ||= Kept.new).keep(shown)
            late[owner] = { lines: (late.dig(owner, :lines) || 0) + 1 }
          end
          out&.close
          late.each do |id, entry|
            kept = late_kept.fetch(id)
            entry[:file] = kept.lines.empty? ? nil : append(File.join(steps.fetch(id)[1], Events.late_file(service)), kept.lines, service)
            entry[:truncated] = true if kept.truncated
          end
          { counted: { copied: copied, **counts, undefined_kinds: undefined_kinds }, late: late }
        end

        #: (String, Array[String], String) -> String?
        def append(path, lines, service)
          FileUtils.mkdir_p(File.dirname(path))
          File.open(path, "a") { _1.write("#{lines.join("\n")}\n") }
          Events.late_file(service)
        rescue SystemCallError
          nil
        end

        #: () -> Float
        def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        # Reads what every service's file gained and hands each line to
        # `own`, which answers whether it is the ending step's; then, when
        # the step stamped anything, keeps reading as it waits for the
        # step's lines still on their way (module header). One wait over
        # every file: a line a service wrote for a request another service
        # passed on closes work the first service's file leaves open.
        #: (Float?, ^(String, String) -> bool) -> void
        def read_step(last_stamp_at, own)
          last_own = nil #: Float?
          read = lambda do
            @systems.each do |file|
              next unless file.readable?(file.offset)

              file.offset = Events.each_line(file.path, file.offset) { |text, _| last_own = now if own.(file.service, text) }
            end
          end
          read.()
          return unless last_stamp_at

          ended = now
          loop do
            quiet_since = [ended, last_own || 0].max
            break if now - quiet_since >= QUIET || now >= ended + SETTLE

            sleep POLL
            read.()
          end
        end
      end
    end
  end
end
