# frozen_string_literal: true
# rbs_inline: enabled

# A claim step's reading of an earlier step's execution events, at the
# moment its claims are judged: the lines of that step's trace counted
# against each selection, as a range, written to READ_FILE beside the
# reading step's record. Boundary: what a line says and what a count says
# of a claim are Events'; which step produced the events, and the
# deadline, are the caller's; this module reads and waits.
#
# A reading starts at the byte the producer's slice began reading at, so
# it holds every line of the producer's trace, and the lines no step owns
# from then on: such a line may be the producer's, so it widens every
# count it could match. Lines another step owns do not.
#
# The reading waits while the producer's events may still become whole (a
# request with no line yet, a job not yet performed, no line at all). It
# stops once they are whole, once a gap no more lines can close is open,
# or when the deadline is near. It never waits until a claim would hold:
# waiting for "one row was written" would make "nothing was written" hold
# before the write arrived.
#
# A recorded producer (`nuka do --use`) is read from its record's
# directory: each service's slice and its late lines, read again with the
# same tally. Its lines no step owns were counted in its slice and not
# kept, so each one widens every count by one.
#
# A count may name one service, and then reads that service's lines alone;
# one that names none reads every service's, so "nothing was written"
# means nothing anywhere, and a kind none of them reported keeps it from
# being whole.
module Nukadoko
  module Engine
    module Events
      READ_FILE = "events-read.jsonl"

      # Gaps more lines can close: the reading waits only while every open
      # gap is one of these.
      CLOSABLE = %w[no-lines request-unreported jobs-pending].freeze

      NO_MAYBE = MAYBE_CAUSES.to_h { [_1, 0] }.freeze

      # One producer's lines, folded for every key that reads it.
      class Group
        attr_reader :producer #: Hash[Symbol, untyped]
        attr_reader :requests #: Array[Hash[Symbol, untyped]]
        attr_reader :tally #: Tally
        attr_accessor :unowned_not_kept #: Integer
        # What each service's file holds, as this reading knows it.
        attr_reader :files #: Hash[String, Hash[Symbol, bool]]

        #: (Hash[Symbol, untyped], Array[Hash[Symbol, untyped]], Tally, Array[String]) -> void
        def initialize(producer, requests, tally, services)
          @producer = producer
          @requests = requests
          @tally = tally
          @unowned_not_kept = 0
          @files = services.to_h { [_1, { truncated: false, replaced: false }] }
        end

        #: () -> String
        def trace_id = @producer[:source] == "live" ? @producer[:start][:trace_id] : @producer[:slice][:trace_id]

        # The services this group reads, in order.
        #: () -> Array[String]
        def services = @files.keys

        # `files` with `service`'s state changed.
        #: (String, Hash[Symbol, bool]) -> void
        def mark(service, change) = @files[service] = { truncated: false, replaced: false, **(@files[service] || {}), **change }

        # Whether more lines can no longer change whether the group is whole.
        #: () -> bool
        def settled?
          reading = @tally.reading(@files)
          reading[:whole] || reading[:open].any? { !CLOSABLE.include?(_1[:gap]) }
        end
      end

      #: () -> Float
      def self.clock = Process.clock_gettime(Process::CLOCK_MONOTONIC)

      # Reads each request's producer (`{ key:, producer:, selection:,
      # service: }`), waiting until every live producer's events are whole,
      # can no longer become whole, or `until_at` (monotonic seconds) is
      # near, and writes the lines it counted to READ_FILE in `dir`. Returns
      # each key's reading, as a step record's `events_read` holds it.
      # `tables` is what each service of the claim step's system says in its
      # tables list, which decides the lines a count leaves out.
      #: (Array[Hash[Symbol, untyped]], Float, String, Secrets, ?Hash[String, Hash[Symbol, untyped]]) -> Hash[String, Hash[Symbol, untyped]]
      def self.read(requests, until_at, dir, secrets, tables = {})
        started = clock
        by_producer = {} #: Hash[Hash[Symbol, untyped], Array[Hash[Symbol, untyped]]]
        requests.each { (by_producer[_1[:producer]] ||= []) << _1 unless _1[:producer][:source] == "unread" }
        groups = by_producer.to_h do |producer, keys|
          inputs = producer[:source] == "live" ? producer[:start][:inputs] : inputs_of_slice(producer[:slice])
          services = producer[:source] == "live" ? producer[:files].map(&:service) : services_of(producer[:slice])
          selections = keys.map { { selection: _1[:selection], **(_1[:service] ? { service: _1[:service] } : {}) } }
          [producer.object_id, Group.new(producer, keys, Tally.new(inputs.merge(selections: selections, tables: tables)), services)]
        end
        kept = Kept.new
        # A live line is kept once, by its service and byte, however many
        # groups counted it.
        live_kept = {} #: Hash[String, [Integer, String]]
        recorded_kept = [] #: Array[String]
        recorded_kinds = KindsSeen.new
        # Every live group of this process reads the same system, so its
        # services' files are read once, for all of them.
        live_groups = [] #: Array[Group]
        live_files = {} #: Hash[String, ServiceFile]
        groups.each_value do |group|
          if group.producer[:source] == "live"
            live_groups << group
            group.producer[:files].each { live_files[_1.service] = _1 }
          else read_recorded(group, recorded_kinds) { recorded_kept << kept_line(_1, _2, secrets) }
          end
        end
        if live_groups.any?
          read_live(live_groups, live_files.values, until_at) do |service, at, text, line|
            live_kept["#{service}:#{at}"] ||= [at, kept_line(text, line, secrets)]
          end
        end
        waited = ((clock - started) * 1000).round
        live_kept.values.sort_by(&:first).each { kept.keep(_1.last) }
        recorded_kept.each { kept.keep(_1) }
        file = kept.write(dir, READ_FILE)
        kinds_of = live_files.transform_values(&:kinds_seen)
        requests.to_h do |request|
          producer = request[:producer]
          selection = request[:selection]
          named = request[:service]
          if producer[:source] == "unread"
            next [request[:key], { of: producer[:of], trace_id: nil, count: selection, **(named ? { service: named } : {}),
                                   range: { at_least: 0, at_most: nil }, counted: [], whole: false,
                                   open: [{ gap: producer[:gap] }], maybe: NO_MAYBE.dup, lines: 0, unreadable: 0, unowned: 0, file: nil, waited_ms: 0 }]
          end

          group = groups.fetch(producer.object_id)
          live = producer[:source] == "live"
          # The lines of every service share one READ_FILE, so a cut of it
          # cuts every service's.
          files = kept.truncated ? group.files.transform_values { _1.merge(truncated: true) } : group.files
          truncated = files.values.any? { _1[:truncated] }
          reading = group.tally.reading(files)
          count = reading[:counts][group.requests.index(request) || 0]
          maybe = count[:maybe].merge("unowned" => count[:maybe]["unowned"] + group.unowned_not_kept)
          # A kind the count's own service never reported, or, for a count
          # over every service, one none of them did.
          kinds = if !live then recorded_kinds
                  elsif named then kinds_of[named] || KindsSeen.new
                  else AnyKindsSeen.new(group.services.map { kinds_of[_1] || KindsSeen.new })
                  end
          open = reading_gaps(reading[:open], selection["kind"], kinds)
          whole = open.empty?
          [request[:key], { of: producer[:of], trace_id: group.trace_id, count: selection, **(named ? { service: named } : {}),
                            range: Count.range_of(count[:yes], maybe, whole), counted: count[:counted],
                            **(count[:left_out].empty? ? {} : { left_out: count[:left_out] }), whole: whole, open: open, maybe: maybe,
                            lines: reading[:lines], unreadable: reading[:unreadable], unowned: live ? reading[:unowned] : group.unowned_not_kept,
                            file: file, waited_ms: live ? waited : 0, **(truncated ? { truncated: true } : {}) }]
        end
      end

      # Reads each service's file forward, feeding each group's tally, until
      # every group is settled or `until_at` is near. One loop over every
      # file: a line a service wrote for a request another service passed on
      # closes work the first service's file leaves open. The block keeps a
      # line some group counted, by its service and byte.
      #: (Array[Group], Array[ServiceFile], Float) { (String, Integer, String, Line) -> void } -> void
      def self.read_live(groups, files, until_at)
        starts = ->(file) { groups.map { _1.producer[:source] == "live" ? (_1.producer[:start][:from][file.service] || 0) : 0 } }
        offsets = files.to_h { [_1.service, starts.(_1).min || 0] }
        fold = lambda do |file, text, at|
          line = parse_line(text)
          text_owner = line.readable? ? nil : Trace.id_in(text, file.prefix)
          owner = owner_of(line, file.prefix)
          from = starts.(file)
          counted = false
          groups.each_with_index do |group, index|
            next if at < from[index]

            id = group.trace_id
            if !line.readable?
              next unless text_owner == id

              group.tally.damaged(file.service)
              counted = true
            elsif owner == id
              group.tally.owned(line, file.service)
              counted = true
            elsif owner.nil?
              group.tally.unowned(line, file.service)
              counted = true if group.requests.any? { Selection.match(_1[:selection], line) != "no" }
            end
          end
          yield file.service, at, text, line if counted
        end
        loop do
          files.each do |file|
            offset = offsets.fetch(file.service)
            unless file.readable?(offset)
              groups.each { _1.mark(file.service, { replaced: true }) }
              next
            end
            begin
              offsets[file.service] = each_line(file.path, offset) do |text, at|
                # A line that raised would end the read short of the offset
                # it reached, and the next read would count every line
                # before it again: the one line is left as far as it got.
                fold.(file, text, at)
              rescue StandardError
                nil
              end
            rescue SystemCallError
              nil
            end
          end
          break if groups.all?(&:settled?) || clock + POLL >= until_at

          sleep POLL
        end
      end

      # Waits until the step that `start` began is whole, can no longer
      # become whole, or `until_at` is near, and keeps nothing: `nuka do`
      # waits so before it stops its system. A system no service of which
      # has written a line yet is not waited for: a program that writes none
      # would cost every call the whole wait.
      #: (Reader, Hash[Symbol, untyped]?, Float) -> void
      def self.settle(reader, start, until_at)
        return unless start && reader.systems.any? { File.size?(_1.path) }

        producer = { source: "live", start: start, files: reader.systems }
        group = Group.new(producer, [], Tally.new(start[:inputs].merge(selections: [])), reader.systems.map(&:service))
        read_live([group], reader.systems, until_at) { nil }
      end

      # Folds a recorded producer's lines, one service's files at a time,
      # into its group's tally.
      #: (Group, KindsSeen) { (String, Line) -> void } -> void
      def self.read_recorded(group, kinds)
        producer = group.producer
        slice = producer[:slice]
        (slice[:services] || {}).each do |key, own|
          next if own.nil?

          service = key.to_s
          [own[:file], late_file(service)].compact.each do |name|
            each_line(File.join(producer[:dir], name), 0) do |text, _|
              line = parse_line(text)
              kinds.note(line)
              # A copy holds only the step's own lines, each written again
              # as JSON: one that no longer reads is still one of them.
              if !line.readable? then group.tally.damaged(service)
              elsif line.trace&.trace_id == slice[:trace_id] then group.tally.owned(line, service)
              else next
              end
              yield text, line
            end
          rescue SystemCallError
            nil
          end
          own[:unreadable].to_i.times { group.tally.damaged(service) }
          group.unowned_not_kept += own[:unowned].to_i
        end
        [*producer[:system]].each do |copy|
          each_line(copy, 0) { |text, _| kinds.note(parse_line(text)) }
        rescue SystemCallError
          nil
        end
        # A gap of the slice names the service whose file it is about; one
        # from a record written before a system could hold several names
        # none, and every service of that record is the one service it had.
        services = services_of(slice)
        slice[:open].to_a.each do |gap|
          next unless %w[truncated file-replaced].include?(gap[:gap])

          change = gap[:gap] == "truncated" ? { truncated: true } : { replaced: true }
          (gap[:service] ? [gap[:service].to_s] : services).each { group.mark(_1, change) }
        end
        services.each { group.mark(_1, { truncated: true }) } if producer[:late_truncated] == true
      end
    end
  end
end
