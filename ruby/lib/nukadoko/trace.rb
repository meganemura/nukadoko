# frozen_string_literal: true
# rbs_inline: enabled

require "securerandom"
require "uri"

# The W3C trace context the engine puts on what a step sends to the system,
# and each service's log read back by it, as the TypeScript engine does it.
# Each step gets one trace id; each request to the origin of a service of
# the system, and each process run_command starts, gets a span id of its
# own under it. A line of a service's program.log belongs to the step whose
# trace id it carries, wherever it appears, a line a service wrote for a
# request another service passed on included: every trace id of one system
# starts with the same eight characters, so the id a line carries is the
# first place where those begin 32 hexadecimal ones, and no list of ids is
# needed to read it.
module Nukadoko
  module Engine
    module Trace
      PREFIX_LENGTH = 8
      ID_LENGTH = 32
      MAX_SPANS = 1000

      #: () -> String
      def self.new_prefix = SecureRandom.hex(PREFIX_LENGTH / 2)

      # W3C reserves an id of all zeros as invalid, so one is drawn again.
      #: (String) -> String
      def self.new_id(prefix)
        loop do
          id = prefix + SecureRandom.hex((ID_LENGTH - prefix.size) / 2)
          return id unless id.match?(/\A0+\z/)
        end
      end

      #: () -> String
      def self.new_span
        loop do
          span = SecureRandom.hex(8)
          return span unless span.match?(/\A0+\z/)
        end
      end

      #: (String, String) -> String
      def self.traceparent(trace_id, span) = "00-#{trace_id}-#{span}-01"

      # The trace id of the system `prefix` names that `line` carries, or nil.
      #: (String, String) -> String?
      def self.id_in(line, prefix)
        text = line.downcase
        at = text.index(prefix) #: Integer?
        loop do
          break unless at
          return nil if at + ID_LENGTH > text.size

          id = text[at, ID_LENGTH].to_s
          return id if id.match?(/\A\h{#{ID_LENGTH}}\z/)

          at = text.index(prefix, at + 1)
        end
        nil
      end

      #: (URI::Generic) -> String
      def self.origin(uri) = "#{uri.scheme}://#{uri.host}#{":#{uri.port}" unless uri.port == uri.default_port}"

      # Only the origins of the system's own services get the header: a
      # third party's server, a service with `external: true` among them,
      # may answer a header it did not expect differently. A service at
      # localhost also answers at each name below localhost on the same port.
      #: (String | URI::Generic, (String | URI::Generic)?) -> bool
      def self.stamps?(system, target)
        target = URI(target.to_s)
        system = URI(system.to_s)
        return true if origin(target) == origin(system)

        system.host == "localhost" && target.host.to_s.end_with?(".localhost") && target.scheme == system.scheme && target.port == system.port
      rescue URI::Error
        false
      end

      # The service of the system a request to `target` reaches: the first
      # of `origins` (System#trace_origins) whose URL `stamps?` accepts, or
      # nil for a request to no service's origin.
      #: (Array[Hash[Symbol, untyped]], (String | URI::Generic)?) -> Hash[Symbol, untyped]?
      def self.service_at(origins, target) = origins.find { stamps?(_1[:url], target) }

      # The step that runs now, kept per thread as the processes are.
      #: () -> Boundary?
      def self.current = Thread.current[:nukadoko_trace]

      #: [T] (Boundary?) { () -> T } -> T
      def self.within(boundary)
        Thread.current[:nukadoko_trace] = boundary
        yield
      ensure
        Thread.current[:nukadoko_trace] = nil
      end

      # One step's trace: what it stamped, at which service, and when it
      # last did.
      class Boundary
        attr_reader :trace_id #: String
        attr_reader :origins #: Array[Hash[Symbol, untyped]]
        attr_reader :stamped #: Integer
        attr_reader :stamped_by #: Hash[String, Integer]
        # The span ids of the requests the step stamped, by the service each
        # went to, in the order sent: each service's events file reports the
        # requests it served, so a request with no line is told from one
        # another service has yet to report.
        attr_reader :spans #: Hash[String, Array[String]]
        # Stamped requests past MAX_SPANS, whose span ids are not kept, by
        # service.
        attr_reader :spans_not_kept #: Hash[String, Integer]
        attr_reader :process_spans #: Array[String]
        attr_reader :mcp_spans #: Array[String]
        attr_reader :last_stamp_at #: Float?

        # @rbs @spans_kept: Integer

        # `origins` are the system's services with a URL, each with whether a
        # request there gets the step's traceparent.
        #: (String, Array[Hash[Symbol, untyped]]) -> void
        def initialize(trace_id, origins)
          @trace_id = trace_id
          @origins = origins
          @stamped = 0
          @stamped_by = {}
          @spans = {}
          @spans_not_kept = {}
          @spans_kept = 0
          @process_spans = []
          @mcp_spans = []
          @last_stamp_at = nil
        end

        # The service a request to `url` gets the step's traceparent at, or
        # nil when it is no stamped service's.
        #: ((String | URI::Generic)?) -> Hash[Symbol, untyped]?
        def stamped_at(url)
          at = Trace.service_at(@origins, url)
          at if at && at[:stamped]
        end

        #: ((String | URI::Generic)?) -> bool
        def stamps?(url) = !stamped_at(url).nil?

        # The name of the service of the system a request to `url` reaches,
        # stamped or not, or nil when it is no service's origin: what an
        # http.jsonl line names.
        #: ((String | URI::Generic)?) -> String?
        def service_at(url) = Trace.service_at(@origins, url)&.dig(:service)&.to_s

        # The URL of each service a request to gets the traceparent.
        #: () -> Array[String]
        def stamped_urls = @origins.select { _1[:stamped] }.map { _1[:url].to_s }

        # The traceparent an MCP call carries in `params._meta`, with a
        # span of its own.
        #: () -> String
        def mcp_traceparent
          span = Trace.new_span
          @last_stamp_at = Process.clock_gettime(Process::CLOCK_MONOTONIC)
          @mcp_spans << span if @mcp_spans.size < MAX_SPANS
          Trace.traceparent(@trace_id, span)
        end

        # An MCP call's HTTP request to a stamped service goes out with the
        # call's traceparent, and counts as one stamped request with the
        # call's span however many requests its send makes.
        #: (Hash[Symbol, untyped], String) -> void
        def mcp_sent(call, url)
          at = stamped_at(url) or return
          origin = Trace.origin(URI(url))
          sent_to = call[:sent_to] #: Array[String]
          sent_to << origin unless sent_to.include?(origin)
          @last_stamp_at = Process.clock_gettime(Process::CLOCK_MONOTONIC)
          return if call[:counted]

          call[:counted] = true
          count(at[:service].to_s)
          keep_span(at[:service].to_s, call[:span])
        end

        # The traceparent a request to `url` goes out with, or nil when it
        # is no stamped service's.
        #: ((String | URI::Generic)?) -> String?
        def stamp(url)
          at = stamped_at(url) or return nil

          span = Trace.new_span
          count(at[:service].to_s)
          keep_span(at[:service].to_s, span)
          Trace.traceparent(@trace_id, span)
        end

        # A process's TRACEPARENT is not a stamped request: nothing waits
        # for the request it may send, but the log is read a little longer.
        #: () -> String
        def process_traceparent
          span = Trace.new_span
          @last_stamp_at = Process.clock_gettime(Process::CLOCK_MONOTONIC)
          @process_spans << span if @process_spans.size < MAX_SPANS
          Trace.traceparent(@trace_id, span)
        end

        private

        #: (String) -> void
        def count(service)
          @stamped += 1
          @stamped_by[service] = @stamped_by.fetch(service, 0) + 1
          @last_stamp_at = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        end

        # The span id of a request to `service`, under one cap over every
        # service: a step that sends more requests than the cap is rare, and
        # its events count the rest.
        #: (String, String) -> void
        def keep_span(service, span)
          if @spans_kept < MAX_SPANS
            (@spans[service] ||= []) << span
            @spans_kept += 1
          else
            @spans_not_kept[service] = @spans_not_kept.fetch(service, 0) + 1
          end
        end
      end

      # A service's program.log read forward as the steps run: each step
      # takes the complete lines written since the last step read, keeps
      # those that carry its trace id, and, when it stamped anything, waits
      # until the log has been quiet for 30 ms (at most 300 ms) for lines
      # still on their way. Its slice goes beside the step record in
      # program-log.<service>.txt, and its lines that arrived later in
      # program-log-late.<service>.txt.
      class Log
        QUIET = 0.03
        SETTLE = 0.3
        POLL = 0.01
        KEPT = 16 * 1024 * 1024

        attr_reader :path #: String
        attr_reader :prefix #: String
        attr_reader :service #: String

        # @rbs @offset: Integer

        #: (String) -> String
        def self.slice_file(service) = "program-log.#{service}.txt"

        #: (String) -> String
        def self.late_file(service) = "program-log-late.#{service}.txt"

        # Whether `name` is a file a service's slice or late lines take
        # beside a step record, whatever the service's name, in any case.
        #: (String) -> bool
        def self.file?(name) = name.match?(/\Aprogram-log(-late)?\.[a-z0-9_-]+\.txt\z/i)

        #: (String, String, String) -> void
        def initialize(path, prefix, service)
          @path = path
          @prefix = prefix
          @service = service
          @offset = File.size?(path).to_i
        end

        #: (String, Boundary) -> Hash[Symbol, untyped]
        def slice(dir, boundary)
          kept = [] #: Array[String]
          bytes = 0
          truncated = false
          last_own = nil #: Float?
          read = lambda do
            each_new_line do |line|
              next unless Trace.id_in(line, @prefix) == boundary.trace_id

              last_own = now
              if bytes + line.bytesize + 1 > KEPT
                truncated = true
              else
                bytes += line.bytesize + 1
              end
              kept << line
            end
          end
          read.()
          if boundary.last_stamp_at
            ended = now
            loop do
              quiet_since = [ended, last_own || 0].max
              break if now - quiet_since >= QUIET || now >= ended + SETTLE

              sleep POLL
              read.()
            end
          end
          lines = kept.size
          file = nil
          if lines.positive?
            text = +""
            kept.each do |line|
              break kept if text.bytesize + line.bytesize + 1 > KEPT

              text << line << "\n"
            end
            file = Log.slice_file(@service)
            File.write(File.join(dir, file), text)
          end
          { lines: lines, file: file, stamped: boundary.stamped_by.fetch(@service, 0), **(truncated ? { truncated: true } : {}) }
        end

        # Once the system stopped: how many lines carry a trace id of the
        # system, and each step's lines that its slice did not read, written
        # beside its record. `steps` maps a trace id to [lines read, dir].
        #: (Hash[String, Array[untyped]]) -> Hash[Symbol, untyped]
        def late(steps)
          tagged = 0
          seen = Hash.new(0)
          late = {}
          File.foreach(@path) do |line|
            line = line.chomp
            id = Trace.id_in(line, @prefix) or next
            tagged += 1
            step = steps[id] or next
            seen[id] += 1
            next if seen[id] <= step[0]

            File.open(File.join(step[1], Log.late_file(@service)), "a") { _1.puts(line) }
            late[id] ||= { lines: 0, file: Log.late_file(@service) }
            late[id][:lines] += 1
          end
          { tagged: tagged, late: late }
        rescue SystemCallError
          { tagged: tagged, late: late }
        end

        private

        #: () -> Float
        def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)

        # A line still being written, after the last newline, is left for
        # the next read.
        #: () { (String) -> void } -> void
        def each_new_line
          size = File.size?(@path).to_i
          return if size <= @offset

          chunk = File.binread(@path, size - @offset, @offset)
          stop = chunk.rindex("\n") or return
          @offset += stop + 1
          chunk.byteslice(0, stop).to_s.force_encoding("UTF-8").scrub.split("\n", -1).each { yield _1 }
        rescue SystemCallError
          nil
        end
      end
    end
  end
end
