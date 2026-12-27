# frozen_string_literal: true
# rbs_inline: enabled

require "net/http"
require "json"
require "fileutils"
require "time"
require "timeout"

# Fixtures are built by the engine, not the step, so what they record is
# measured: every request a step sends goes through Request and lands in the
# step's http.jsonl as it was sent and answered.
module Nukadoko
  module Engine
    Response = Data.define(
      :status, #: Integer
      :headers, #: Hash[String, Array[String]]
      :body, #: String
    )

    class Response
      #: () -> json
      def json = JSON.parse(body)
      #: () -> bool
      def ok? = status.between?(200, 299)
    end

    class Request
      attr_reader :log #: Array[Hash[Symbol, untyped]]

      # `base_url` is the system's URL, which a path joins onto; a project with
      # no program has none. An absolute URL, http or https, goes where it
      # names, so a step can call a third-party API and still have its
      # requests recorded.
      # @rbs @base: URI::Generic?

      #: (String?) -> void
      def initialize(base_url)
        @base = base_url && URI(base_url)
        @log = []
      end

      #: (String) -> URI::Generic
      def target(path)
        named = URI(path.to_s)
        return named if named.absolute?
        raise ArgumentError, %(The request fixture needs an absolute URL for "#{path}": this system has no program, so there is no base URL to join a path onto) unless @base

        URI.join(@base.to_s, path.to_s)
      end

      BODY_TEXT = 16 * 1024

      #: (Float) -> Integer
      def self.since(started) = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000).round

      # The longest body whose `secrets.redactFields` fields are read: the
      # TypeScript engine reads twice the kept text, and parses no body
      # longer than that, so the two engines find the same fields.
      FIELDS_WINDOW = 2 * BODY_TEXT

      # A body as http.jsonl keeps it: its text, at most 16 KiB, and its
      # size; none when there was none. Every body http.jsonl keeps comes
      # through here, so the value of a `secrets.redactFields` field joins
      # the run's secrets (RunSecrets) before the line is redacted;
      # `fields: false` keeps a value that is not an HTTP body (an MCP
      # call's params) out of that, as the TypeScript engine does.
      #: (Symbol, String?, ?fields: bool) -> Hash[Symbol, untyped]
      def self.body(name, bytes, fields: true)
        return {} if bytes.nil? || bytes.empty?

        raw = bytes.b
        whole = raw.dup.force_encoding("UTF-8")
        RunSecrets.from_body(whole) if fields && raw.bytesize <= FIELDS_WINDOW && whole.valid_encoding?
        text = raw.byteslice(0, BODY_TEXT).to_s.force_encoding("UTF-8")
        text = text.scrub("") if raw.bytesize > BODY_TEXT
        return { name => { bytes: raw.bytesize, binary: true } } unless text.valid_encoding?

        { name => { text: text, bytes: raw.bytesize, **(raw.bytesize > BODY_TEXT ? { truncated: true } : {}) } }
      end

      %w[get post put patch delete].each do |verb|
        # `data:` is sent as JSON; `body:` is sent as it is, for a request
        # whose body is meant to be wrong.
        define_method(verb) do |path, data: nil, body: nil, headers: {}|
          # @type self: Request
          # @type var data: untyped
          # @type var body: String?
          # @type var headers: Hash[String, String]
          uri = target(path)
          klass = Net::HTTP.const_get(verb.capitalize)
          req = klass.new(uri, headers)
          if data
            req["content-type"] = "application/json"
            req.body = JSON.generate(data)
          end
          req.body = body if body
          # The system's origin gets the step's traceparent, so the program's
          # log says which step a request came from.
          traceparent = req["traceparent"] ? nil : Trace.current&.stamp(uri)
          req["traceparent"] = traceparent if traceparent
          started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
          entry = { method: verb.upcase, url: uri.to_s, **(path.to_s == uri.to_s ? {} : { declared_url: path.to_s }) }
          stamp = traceparent ? { traceparent: traceparent, traceparent_sent_to: [Trace.origin(uri)] } : {}
          # The service of the system whose origin answers, stamped or not;
          # a request to no service's origin names none.
          reached = Trace.current&.service_at(uri)
          stamp = stamp.merge(service: reached) if reached
          begin
            res = HttpRecording.unrecorded { Net::HTTP.start(uri.host.to_s, uri.port, use_ssl: uri.scheme == "https") { _1.request(req) } }
          rescue StandardError => e
            @log << entry.merge(status: 0, duration_ms: Request.since(started), via: "request", **stamp, **Request.body(:request_body, req.body),
                                error: e.message.lines.first.to_s.chomp)
            ::Kernel.raise e
          end
          @log << entry.merge(status: res.code.to_i, duration_ms: Request.since(started), via: "request", **stamp,
                              **Request.body(:request_body, req.body), **Request.body(:response_body, res.body))
          Response.new(res.code.to_i, res.to_hash, res.body.to_s)
        end
      end
    end

    # Opened only for a step whose body names page or context, as in the
    # TypeScript engine. Requests the page sends are recorded by the engine's
    # own listener, and each step gets a trace chunk.
    class Browser
      # The driver Playwright.create starts, whose class the gem's signature does
      # not name.
      # @rbs!
      #   interface _Execution
      #     def playwright: () -> Playwright::Playwright
      #     def stop: () -> void
      #   end

      # @rbs @base_url: String?
      # @rbs @launch_options: Hash[Symbol, untyped]
      # @rbs @secrets: ^() -> Secrets
      # @rbs @stamped: Array[String]
      # @rbs @execution: _Execution?
      # @rbs @browser: Playwright::Browser?
      # @rbs @context: Playwright::BrowserContext?
      # @rbs @page: Playwright::Page?
      # @rbs @boundary: Trace::Boundary?
      # @rbs @requests: Array[Hash[Symbol, untyped]]
      # @rbs @by_request: Hash[Integer, Hash[Symbol, untyped]]
      # @rbs @reading: [Float, Float]?
      # @rbs @page_events: Hash[Symbol, [Integer, Array[Hash[Symbol, untyped]]]]?
      # @rbs @http_omitted: Hash[String, Integer]?
      # @rbs @held: (^(untyped) -> void)?
      # @rbs @named: Hash[String, Hash[Symbol, untyped]]?
      # @rbs @step_named: Hash[String, [String, untyped]]?
      # @rbs @page_stamps: Hash[[String, String], Array[String]]?
      # @rbs @page_started: Hash[untyped, Float]?

      # `secrets` gives the run's loaded secrets when a screenshot is taken,
      # since an environment's env files are read after the browser is made.
      # `stamped` are the URLs of the system's services a page's request to
      # gets the step's traceparent (System#trace_origins); the primary's by
      # default.
      #: (String?, ?Hash[Symbol, untyped], ?secrets: ^() -> Secrets, ?stamped: Array[String]?) -> void
      def initialize(base_url, launch_options = {}, secrets: -> { Secrets.new }, stamped: nil)
        @base_url = base_url
        @launch_options = launch_options
        @secrets = secrets
        @stamped = stamped || (base_url ? [base_url] : [])
        @requests = []
        @by_request = {}
      end

      # Opaque, so a masked secret leaves no trace of its glyphs.
      MASK_COLOR = "#000000"

      # Locators for every element of `page`, in every frame, that shows a
      # loaded secret: as text, or as the value of an input or textarea, which
      # is not text `get_by_text` reads, and a step may have typed the secret
      # there. The text redaction of a record cannot reach pixels, and
      # marking or rewriting the elements would change the page the next step
      # reads. Only the value as written is found, not an encoded spelling;
      # `get_by_text` ignores case, which costs pixels, never a leak.
      #: (Playwright::Page) -> Array[untyped]
      def secret_masks(page)
        values = @secrets.call.shown_values.select { _1.length >= Secrets::MIN_LENGTH }
        return [] if values.empty?

        page.frames.flat_map do |frame|
          fields = frame.locator("input, textarea")
          held = fields.evaluate_all("(elements) => elements.map((element) => String(element.value ?? ''))") #: Array[String]
          values.map { frame.get_by_text(_1) } + held.each_index.select { |index| values.any? { held[index].include?(_1) } }.map { fields.nth(_1) }
        end
      end

      # A screenshot of `page` at `path` with what shows a secret covered,
      # true once written. No screenshot rather than one that shows a
      # secret: masks not found by `deadline` (a monotonic time) give none,
      # and the image is written only once it arrived. `bounded` holds the
      # screenshot to the deadline too, as a pause and a judged view do.
      #: (Playwright::Page, String, Float, ?caret: String?, ?bounded: bool) -> bool
      def masked_shot(page, path, deadline, caret: nil, bounded: true)
        masks = Timeout.timeout([deadline - monotonic, 0.001].max) { secret_masks(page) }
        left = ((deadline - monotonic) * 1000).floor
        return false if bounded && left <= 0

        image = page.screenshot(mask: masks, maskColor: MASK_COLOR, **(bounded ? { timeout: left } : {}), **(caret ? { caret: caret } : {}))
        File.binwrite(path, image)
        true
      rescue StandardError, Timeout::Error
        false
      end

      #: () -> Playwright::Browser
      def launch
        # @type ivar @execution: _Execution
        require "playwright"
        # playwright-ruby-client parses each driver message from a buffer in
        # the default external encoding. Under US-ASCII (LANG unset) its reader
        # thread dies on the first non-ASCII byte and the step waits forever.
        # exe/nuka sets UTF-8, but a run started another way (a Rake task, a
        # script that calls the CLI) reaches here without it.
        Encoding.default_external = Encoding::UTF_8 unless @execution
        @execution ||= Playwright.create(playwright_cli_executable_path: ENV.fetch("PLAYWRIGHT_CLI", "npx playwright"))
        @browser ||= @execution.playwright.chromium.launch(**@launch_options)
      end

      #: (String, Array[Hash[Symbol, untyped]]) -> [untyped, ^() -> void]
      def page_for(step_dir, log)
        # @type ivar @page: Playwright::Page
        # @type ivar @context: Playwright::BrowserContext
        # @type ivar @browser: Playwright::Browser
        launch
        @context ||= @browser.new_context(baseURL: @base_url).tap do |context| # steep:ignore
          context.tracing.start(screenshots: true, snapshots: true)
          watch_requests(context)
          watch_page(context, nil)
        end
        @page ||= @context.new_page.tap { stamp(_1, @context) }
        @context.tracing.start_chunk
        @boundary = Trace.current
        opened = monotonic
        listener = page_logger(log, nil)
        @page.on("response", listener)
        finish = lambda do
          settle_page_requests(opened)
          @page.off("response", listener)
          @boundary = nil
          @context.tracing.stop_chunk(path: File.join(step_dir, "trace.zip"))
        end
        [@page, finish]
      end

      # Playwright can deliver a page response's event after the step's own
      # call returned: a fetch the page awaited is done in the browser before
      # the driver reports it. Removing the listener then drops that line
      # from http.jsonl and from `page_http`, so wait a short while for the
      # document, fetch, and XHR requests this step opened that are still
      # open. A request that never ends (long polling) costs at most
      # SETTLE_SECONDS and stays unlogged, as it would have before.
      SETTLE_SECONDS = 0.5

      #: (Float) -> void
      def settle_page_requests(since)
        deadline = monotonic + SETTLE_SECONDS
        sleep 0.01 while monotonic < deadline && page_started.any? { |request, at| at >= since && PAGE_LOGGED_TYPES.include?(request.resource_type) }
      end

      STAMPED_TYPES = %w[Document Fetch XHR].freeze
      ORDERED_KINDS = %w[document fetch xhr].freeze

      # The step that runs now, as a page request names it: set for every
      # step, a page or not, so a request a page sends during a step is
      # that step's.
      attr_writer :step #: Hash[Symbol, untyped]?

      # Which requests to the system the page had finished receiving the
      # response of, and which were in flight, around a claim step's
      # reading: an order of the events this process received, never a
      # claim that the page drew from a response. Only a document, a
      # fetch, and an XMLHttpRequest count; an EventSource stays open, so
      # it would be in flight on every reading.
      #: (Playwright::BrowserContext) -> void
      def watch_requests(context)
        @requests = []
        @by_request = {}
        context.on("request", lambda do |request|
          next unless ORDERED_KINDS.include?(request.resource_type) && @stamped.any? { Trace.stamps?(_1, request.url) }

          entry = { request: request, method: request.method, url: request.url, sent: monotonic, sent_at: Time.now.utc.iso8601(3), step: @step }
          @requests << entry
          @by_request[request.object_id] = entry
        end)
        context.on("requestfinished", lambda do |request|
          entry = @by_request[request.object_id] or next
          entry.merge!(finished: monotonic, finished_at: Time.now.utc.iso8601(3))
        end)
        context.on("requestfailed", lambda do |request|
          entry = @by_request[request.object_id] or next
          entry.merge!(ended: monotonic, failed_at: Time.now.utc.iso8601(3))
        end)
      end

      # Runs one reading of a claim step and keeps when it began and ended.
      #: [T] () { () -> T } -> T
      def reading
        started = monotonic
        begin
          value = yield
          @reading = [started, monotonic]
          value
        ensure
          @reading = [started, monotonic] unless @reading
        end
      end

      # A step's page events start empty, and so does its tally of the
      # page's requests left out of http.jsonl.
      #: () -> void
      def begin_step
        @reading = nil
        @page_events = PAGE_EVENT_KINDS.to_h { [_1, [0, []]] }
        @http_omitted = Hash.new(0)
      end

      PAGE_EVENT_KINDS = %i[console_errors page_errors failed_requests].freeze
      # A redirect loop or a chatty page can emit thousands of these in one
      # step, so each kind keeps 100 entries and counts the rest under
      # `truncated`, never by changing the kind's own shape.
      PAGE_EVENTS_CAP = 100
      # The page's requests that land in http.jsonl, with their status; a
      # script, a stylesheet, or an image is only counted, by its type.
      PAGE_LOGGED_TYPES = %w[document xhr fetch].freeze

      # What the page of `context` did that no step asked about: each
      # console.error call, each error it threw that nothing caught (the
      # name an @expects:page-error= tag accepts), and each request that
      # failed at the network level, each with `as` for a named context.
      #: (Playwright::BrowserContext, String?) -> void
      def watch_page(context, as)
        named_as = as ? { as: as } : {}
        context.on("request", ->(request) { page_started[request] = monotonic })
        context.on("console", lambda do |message|
          next unless message.type == "error"

          location = message.location || {}
          note_page_event(:console_errors, { text: message.text, location: { url: location["url"], lineNumber: location["lineNumber"], columnNumber: location["columnNumber"] },
                                             **named_as })
        end)
        context.on("weberror", lambda do |web_error|
          error = web_error.error
          name = error.respond_to?(:name) ? error.name.to_s : ""
          note_page_event(:page_errors, { **(name.empty? ? {} : { name: name }), message: error.respond_to?(:message) ? error.message.to_s : error.to_s, **named_as })
        end)
        context.on("requestfailed", lambda do |request|
          page_started.delete(request)
          failure = request.failure
          note_page_event(:failed_requests, { method: request.method, url: request.url, **(failure ? { failure: failure } : {}), **named_as })
        end)
      end

      #: (Symbol, Hash[Symbol, untyped]) -> void
      def note_page_event(kind, entry)
        tally = @page_events&.[](kind) or return
        tally[0] += 1
        tally[1] << entry.merge(at: Time.now.utc.iso8601(3)) if tally[1].size < PAGE_EVENTS_CAP
      end

      # The step's page events as its record holds them, nil when there
      # were none: each kind a bare array, and `truncated` naming each kind
      # that hit the cap with its true total.
      #: () -> Hash[Symbol, untyped]?
      def page_events
        tallies = (@page_events || {}).reject { |_, (total, _)| total.zero? }
        return nil if tallies.empty?

        truncated = tallies.select { |_, (total, _)| total > PAGE_EVENTS_CAP }.transform_values(&:first)
        { **tallies.transform_values { _1[1].dup }, **(truncated.empty? ? {} : { truncated: truncated }) }
      end

      # The page's requests the step's http.jsonl left out, by type, nil
      # when there were none.
      #: () -> Hash[String, Integer]?
      def http_omitted = @http_omitted&.any? ? @http_omitted.to_h : nil

      # A listener that writes each response the page received to `log`:
      # a document, a fetch, or an XMLHttpRequest with its status, so a
      # failure underneath a step is the server's own answer; any other
      # request is counted by its type.
      #: (Array[Hash[Symbol, untyped]], String?) -> ^(untyped) -> void
      def page_logger(log, as)
        lambda do |response|
          request = response.request
          type = request.resource_type
          unless PAGE_LOGGED_TYPES.include?(type)
            omitted = @http_omitted
            omitted[type] += 1 if omitted
            next
          end
          started = page_started.delete(request)
          traceparent = page_stamps[[request.method, request.url]]&.shift
          # Each hop of a redirect is a request and a line of its own, so
          # the service that answered this one is the one at its URL.
          reached = Trace.current&.service_at(request.url)
          log << { method: request.method, url: request.url, status: response.status, duration_ms: started ? Request.since(started) : 0, via: "page",
                   **(as ? { as: as } : {}),
                   **(traceparent ? { traceparent: traceparent, traceparent_sent_to: [Trace.origin(URI(request.url))] } : {}),
                   **(reached ? { service: reached } : {}) }
        end
      end

      # A claim step's `pages`, `page_requests`, and `judged_view`, after
      # the reading its claims were judged on, when a page was open.
      #: (String, String, ?aria_in_claims: bool) -> Hash[Symbol, untyped]
      def judged(dir, step_record_id, aria_in_claims: false)
        # @type ivar @page: Playwright::Page
        reading = @reading
        return {} unless @page && reading

        started = reading[0]
        ended = reading[1]
        listed = []
        index = lambda do |entry|
          at = listed.index(entry) || (listed << entry).size - 1
          at
        end
        before = @requests.select { _1[:finished] && _1[:finished] < started }.max_by { _1[:finished] }
        open = @requests.select { _1[:sent] <= ended && !(_1[:finished] && _1[:finished] < started) && !(_1[:ended] && _1[:ended] < started) }
        page = { as: nil, page: 1, url: @page.url, last_response: before && index.(before), in_flight: open.map { index.(_1) } }
        # What the pages had received is of requests to a system, so a run
        # with none keeps the view alone.
        received = @base_url ? { pages: [page], page_requests: listed.map { request_record(_1, step_record_id) } } : {}
        { **received, judged_view: view(dir, ended, aria_in_claims) }
      rescue StandardError
        {}
      end

      #: (Hash[Symbol, untyped], String) -> Hash[Symbol, untyped]
      def request_record(entry, step_record_id)
        # @type var trace: String?
        trace = begin
          entry[:request].header_value("traceparent") if entry[:finished] || entry[:failed_at]
        rescue StandardError
          nil
        end
        ids = trace&.match(/\A00-(\h{32})-(\h{16})-\h{2}\z/)
        during = if entry[:step].nil? then "pause"
                 elsif entry[:step][:step_record_id] == step_record_id then "this-step"
                 else "earlier-step"
                 end
        { method: entry[:method], url: entry[:url],
          **(entry[:finished] || entry[:failed_at] ? { trace_id: ids && ids[1], span_id: ids && ids[2] } : {}),
          sent_at: entry[:sent_at], finished_at: entry[:finished_at], **(entry[:failed_at] ? { failed_at: entry[:failed_at] } : {}),
          sent_during: during, **(during == "earlier-step" ? { step: entry[:step] } : {}) }
      end

      # What the page showed right after the judged reading: its title, a
      # viewport screenshot, and its ARIA snapshot, each with how long after
      # the reading it was taken. The claims judged what observe returned,
      # not these files.
      # In a trace group of its own, so the step's actions leave these calls out.
      #: (String, Float, bool) -> Hash[Symbol, untyped]
      def view(dir, ended, aria_in_claims)
        # @type ivar @context: Playwright::BrowserContext
        @context.tracing.group(TraceActions::JUDGED_VIEW_GROUP)
        view_files(dir, ended, aria_in_claims)
      ensure
        @context.tracing.group_end rescue nil
      end

      # A step whose claims judge a tree nukadoko took keeps that tree in its
      # claims, so the view takes no second one.
      #: (String, Float, bool) -> Hash[Symbol, untyped]
      def view_files(dir, ended, aria_in_claims)
        # @type ivar @page: Playwright::Page
        FileUtils.mkdir_p(File.join(dir, "judged"))
        title = (@page.title rescue nil)
        shot = if masked_shot(@page, File.join(dir, "judged", "page.png"), monotonic + VIEW_TIMEOUT_MS / 1000.0, caret: "initial")
                 { file: "judged/page.png", after_reading_ms: ((monotonic - ended) * 1000).round }
               end
        aria = aria_in_claims ? nil : begin
          tree = @page.aria_snapshot(mode: "ai")
          File.write(File.join(dir, "judged", "page.aria.yml"), tree.end_with?("\n") ? tree : "#{tree}\n")
          { file: "judged/page.aria.yml", after_reading_ms: ((monotonic - ended) * 1000).round }
        rescue StandardError
          nil
        end
        { pages: [{ as: nil, page: 1, url: @page.url, title: title, screenshot: shot, aria: aria }], **(aria_in_claims ? { aria_in_claims: true } : {}) }
      end

      #: () -> Float
      def monotonic = Process.clock_gettime(Process::CLOCK_MONOTONIC)


      # A page's documents, fetches, and XMLHttpRequests to a stamped
      # service of the system get
      # the running step's traceparent through the Chrome DevTools
      # Protocol's Fetch domain, on a session of the page's own: a header set
      # on the whole context would reach other origins too, and a route
      # turns the browser's cache off. Images, scripts, and stylesheets are
      # left out, since each paused request costs a round trip. A session
      # that cannot be opened leaves the page's requests unstamped, and so
      # does a system with no service to stamp.
      #: (Playwright::Page, Playwright::BrowserContext) -> void
      def stamp(page, context)
        return if @stamped.empty?

        session = context.new_cdp_session(page)
        session.on("Fetch.requestPaused", lambda do |event|
          request = event["request"]
          headers = nil
          own = request["headers"].find { |name, _| name.downcase == "traceparent" }&.last
          traceparent = own || @boundary&.stamp(request["url"])
          headers = [*request["headers"].map { |name, value| { name: name, value: value } }, { name: "traceparent", value: traceparent }] if traceparent && !own
          # The page's http.jsonl line for this request names the value it
          # went out with, matched by method and URL in the order sent.
          (page_stamps[[request["method"], request["url"]]] ||= []) << traceparent if traceparent
          # Answered off the thread that delivers the event, which also
          # reads the answer.
          Thread.new do
            session.send_message("Fetch.continueRequest", params: { requestId: event["requestId"], **(headers ? { headers: headers } : {}) })
          rescue StandardError
            nil
          end
        end)
        patterns = @stamped.flat_map do |url|
          service = URI(url)
          ["#{Trace.origin(service).gsub(/[\\*?]/) { "\\#{_1}" }}/*", *("#{service.scheme}://*.localhost:#{service.port}/*" if service.host == "localhost")]
        end
        session.send_message("Fetch.enable", params: { patterns: patterns.product(STAMPED_TYPES).map { |url, type| { urlPattern: url, resourceType: type, requestStage: "Request" } } })
      rescue StandardError
        nil
      end

      # How long a pause waits for each capture of the page's view. A page
      # whose main thread is stuck answers none of them, and without a
      # deadline the pause would never reach the person.
      VIEW_TIMEOUT_MS = 5_000

      # What `nuka run --step` shows at a pause, taken while the run waits:
      # a viewport screenshot and an ARIA snapshot of the open page, named
      # under `recorded_as` as run.json names them. From now until
      # `release`, the requests the page sends go to the pause's own
      # http.jsonl, never to the step's record. `[]` when no page is open.
      #: (String, String) -> Array[Hash[Symbol, untyped]]
      def hold(dir, recorded_as)
        # @type ivar @held: ^(untyped) -> void
        # @type ivar @page: Playwright::Page
        return [] unless @page

        log = File.join(dir, "http.jsonl")
        @held = lambda do |response|
          request = response.request
          next unless PAGE_LOGGED_TYPES.include?(request.resource_type)

          File.open(log, "a") { _1.puts JSON.generate({ method: request.method, url: response.url, status: response.status, via: "page" }) }
        rescue StandardError
          nil
        end
        @page.on("response", @held)
        # The caret shows, as the person would see the field they type in.
        shot = masked_shot(@page, File.join(dir, "page.png"), monotonic + VIEW_TIMEOUT_MS / 1000.0, caret: "initial") ? "#{recorded_as}/page.png" : nil
        aria = begin
          tree = @page.aria_snapshot(mode: "ai", timeout: VIEW_TIMEOUT_MS) # steep:ignore
          File.write(File.join(dir, "page.aria.yml"), tree.end_with?("\n") ? tree : "#{tree}\n")
          "#{recorded_as}/page.aria.yml"
        rescue StandardError
          nil
        end
        title = (@page.title rescue nil)
        [{ as: nil, page: 1, url: @page.url, title: title, screenshot: shot, aria: aria }]
      end

      # The pause is answered: the page's requests are the next step's again.
      #: () -> void
      def release
        # @type ivar @held: ^(untyped) -> void
        # @type ivar @page: Playwright::Page
        @page.off("response", @held) if @page && @held
        @held = nil
      end

      # Each scenario gets a browser context of its own, so cookies and storage
      # never carry from one scenario to the next.
      # The browser the scenario opened a page in, as run.json names it, or
      # nil when it opened none.
      #: () -> Hash[Symbol, untyped]?
      def scenario_browser
        # @type ivar @browser: Playwright::Browser
        (@context || named.any?) && @browser ? { type: "chromium", version: @browser.version } : nil
      end

      # Closes the scenario's context, and returns the screenshot of its
      # page as the scenario ended, `final.png` in `dir`, when it opened
      # one. A page a failed step left unusable has none, and that costs
      # the screenshot only.
      #: (?String?) -> Array[Hash[Symbol, untyped]]
      def end_scenario(dir = nil)
        # @type ivar @page: Playwright::Page
        shots = [] #: Array[Hash[Symbol, untyped]]
        if dir && @page
          FileUtils.mkdir_p(dir)
          shots << { file: "final.png", at: Time.now.utc.iso8601(3) } if masked_shot(@page, File.join(dir, "final.png"), monotonic + VIEW_TIMEOUT_MS / 1000.0, bounded: false)
        end
        named.each do |name, held|
          if dir
            FileUtils.mkdir_p(dir)
            file = "final.#{name}.png"
            shots << { file: file, at: Time.now.utc.iso8601(3), as: name } if masked_shot(held[:page], File.join(dir, file), monotonic + VIEW_TIMEOUT_MS / 1000.0, bounded: false)
          end
          held[:context].tracing.stop rescue nil
          held[:context].close rescue nil
        end
        @named = {}
        @page_stamps = {}
        @page_started = nil
        @context&.tracing&.stop
        @context&.close
        @context = @page = nil
        shots
      end

      CONTEXT_NAME = /\A[a-z0-9][a-z0-9-]{0,63}\z/

      # The page of a browser context of its own, named `name`, so a second
      # person in the scenario has cookies and storage of their own. The
      # context opens on the first call for the name in the scenario, with
      # `options` over the system's base URL, and a later call gets the same
      # page. Each step that calls it gets a trace chunk, trace.<name>.zip,
      # and the page's requests go to the step's log with `as`.
      #: (String, Hash[untyped, untyped]?, String, Array[Hash[Symbol, untyped]]) -> Playwright::Page
      def page_as(name, options, step_dir, log)
        # @type ivar @browser: Playwright::Browser
        unless name.is_a?(String) && name.match?(CONTEXT_NAME)
          raise InvalidContextNameError, "pageAs name #{name.inspect} is not valid. Use 1 to 64 lowercase letters, digits, and hyphens, " \
                                         "starting with a letter or a digit: the name becomes part of evidence file names such as trace.<name>.zip."
        end
        asked = options&.to_h { |key, value| [key.to_sym, value] }&.compact
        held = named.fetch(name, nil)
        if held
          if asked && asked != held[:options]
            raise ContextOptionsConflictError, "pageAs(#{name.inspect}) already opened that context in this scenario with other options. " \
                                               "A context keeps the options it was created with: pass the same options, or none, on a later call."
          end
        else
          launch
          context = @browser.new_context(baseURL: @base_url, **(asked || {})) # steep:ignore
          context.tracing.start(screenshots: true, snapshots: true)
          watch_page(context, name)
          held = named[name] = { context: context, page: context.new_page.tap { stamp(_1, context) }, options: asked || {} }
        end
        @boundary = Trace.current
        unless step_named.key?(name)
          held[:context].tracing.start_chunk
          listener = page_logger(log, name)
          held[:page].on("response", listener)
          step_named[name] = [step_dir, listener]
        end
        held[:page]
      end

      # Ends the step's chunk of each named context it reached, and names
      # the files, in the order the contexts opened.
      #: () -> Array[Hash[Symbol, String]]
      def finish_named
        traces = [] #: Array[Hash[Symbol, String]]
        named.each do |name, held|
          pair = step_named.fetch(name, nil)
          next unless pair

          step_dir, listener = pair

          held[:page].off("response", listener)
          file = "trace.#{name}.zip"
          held[:context].tracing.stop_chunk(path: File.join(step_dir, file))
          traces << { as: name, file: file }
        rescue StandardError
          nil
        end
        @step_named = {}
        @boundary = nil
        traces
      end

      private

      #: () -> Hash[String, Hash[Symbol, untyped]]
      def named = (@named ||= {})

      #: () -> Hash[String, [String, untyped]]
      def step_named = (@step_named ||= {})

      # When each page request started, by the request itself, for its
      # http.jsonl line's duration.
      #: () -> Hash[untyped, Float]
      def page_started = (@page_started ||= {}.compare_by_identity)

      # The traceparents page requests went out with, by method and URL,
      # oldest first.
      #: () -> Hash[[String, String], Array[String]]
      def page_stamps = (@page_stamps ||= {})

      public

      #: () -> void
      def close
        @browser&.close
        @execution&.stop
      end
    end
  end
end
