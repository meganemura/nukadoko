# frozen_string_literal: true
# rbs_inline: enabled

require "open3"
require "tmpdir"
require "fileutils"
require "securerandom"
require "timeout"

# What a command-line scenario needs: scratch directories that live as long
# as one scenario, and a way to run the program under test that keeps every
# run for the step record. Both are engine-built, so a step never removes a
# directory it made or forgets to note a process it started.
module Nukadoko
  # Runs a command and gives what it left: the exit code (nil when a signal
  # ended it), the signal, stdout, and stderr. Inside a step the run is
  # noted in the step record's processes, with what changed under `cwd`
  # while it ran, which the result gives as `files` too; `files: true`
  # measures that outside a step as well. `env` is added to the runner's
  # environment. A run that `timeout` seconds stopped raises, since it has
  # no exit code to read. `input` (or `stdin`) is written to the program's
  # stdin. `redact` names secrets the step holds itself, which the record
  # writes as `{{secret.NAME}}` while the program still gets the real value.
  # `unbundled: true` runs the command with the environment from before
  # Bundler set up nuka (no BUNDLE_GEMFILE, no -rbundler/setup in RUBYOPT),
  # for a command in another Ruby project, which has a Gemfile of its own.
  # A system whose program declares stepsReach: "url" refuses the call
  # before anything starts, with CommandRefused: there, a service URL is
  # the only way the code that runs with the scenarios reaches the program.
  #: (String, ?Array[String], ?cwd: String, ?env: Hash[String | Symbol, String], ?input: String?, ?stdin: String?, ?timeout: Numeric?, ?redact: Hash[String | Symbol, String], ?files: bool, ?unbundled: bool) -> Hash[Symbol, untyped]
  def self.run_command(command, args = [], cwd: Dir.pwd, env: {}, input: nil, stdin: nil, timeout: nil, redact: {}, files: false, unbundled: false)
    stdin = input.nil? ? stdin : input
    held = Engine::Secrets.new(redact.to_h { |name, value| [name.to_s, value.to_s] })
    recording = Engine::Processes.current
    cwd = File.expand_path(cwd)
    # Refused before the spawn, in a system that declares stepsReach: "url".
    # The entry is pushed even so, and with no exit code: a step that
    # rescues the error still leaves the reason in its record, so no
    # refusal passes silently.
    if (refused = Engine::Reach.refusal("Nukadoko.run_command"))
      recording&.push({ command: held.redact([command, *args]), cwd: cwd, refused: "steps-reach-url" })
      raise refused
    end
    # A tool that copies TRACEPARENT into its requests makes the program's
    # log lines for them the step's. A value the step chose is kept.
    env = env.transform_keys(&:to_s)
    traceparent = (Engine::Trace.current&.process_traceparent unless env.key?("TRACEPARENT"))
    chosen = env
    env = env.merge("TRACEPARENT" => traceparent) if traceparent
    env = Engine::Processes.unbundled(env) if unbundled
    before = Engine::FileWalk.snapshot(cwd) if recording || files
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    # A group of its own, so its close tells whether anything it started still runs.
    stdout, stderr, status, timed_out = Engine::Processes.spawn(env, [command, *args], cwd, stdin, timeout, group: !recording.nil?)
    duration = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000).round
    changes = Engine::FileWalk.difference(before, Engine::FileWalk.snapshot(cwd)) if before
    signal = (number = status.termsig) && "SIG#{Signal.signame(number)}"
    recording&.push(
      { command: held.redact([command, *args]), cwd: cwd, exit_code: status.exitstatus, signal: signal, timed_out: timed_out || nil,
        group: (Engine::Processes.group_state(status.pid) if Engine::Processes.groups?), duration_ms: duration, files: changes,
        env: Engine::Processes.env_entry(chosen), traceparent: traceparent }.compact.merge(output: held.redact({ stdout: stdout, stderr: stderr, stdin: stdin }))
    )
    raise Timeout::Error, "#{command} did not finish in #{timeout} seconds, so it has no exit code" if timed_out

    { exitCode: status.exitstatus, signal: signal, stdout: stdout, stderr: stderr, **(changes ? { files: changes } : {}) }
  end

  # Raised instead of starting a process, in a system whose program declares
  # stepsReach: "url". There, a service URL is the only way the code that
  # runs with the scenarios reaches the program, so one set of steps runs
  # against services nukadoko starts and against services that are only
  # URLs. `code` is the finding a run reports for it, so a step that
  # rescues the error can tell it from a program that failed.
  class CommandRefused < StandardError
    #: () -> String
    def code = "command-refused"

    attr_reader :environment #: String
    attr_reader :place #: String?

    #: (String, String, String?) -> void
    def initialize(helper, environment, place)
      @environment = environment
      @place = place
      super(Engine::Reach.refusal_text(helper, environment, place))
    end
  end

  # A step or a fixture read setup_result where nothing made a value for it.
  class SetupResultMissing < StandardError; end

  module Engine
    # The rule a system declares with stepsReach, and where in the pass the
    # code that called runs, which together decide whether
    # Nukadoko.run_command may start a process. The rule is the system's, so
    # it is held for the process that runs its steps; the place is per
    # thread, like the processes a step records.
    #
    # Only the helper that starts a process is refused. A step's browser is
    # how it reaches a URL, and a bare Kernel#system is out of this
    # module's sight: nukadoko never saw it, so it can neither refuse nor
    # record it.
    module Reach
      @rule = nil #: Hash[Symbol, String]?

      #: () -> Hash[Symbol, String]?
      def self.rule = @rule

      # Declares `reach` for `environment` from the start of the system's
      # setup until it stops, and gives back what takes it away again.
      #: (String, String) -> ^() -> void
      def self.declare(reach, environment)
        previous = @rule
        @rule = { reach: reach, environment: environment }
        -> { @rule = previous }
      end

      #: () -> String?
      def self.place = Thread.current[:nukadoko_reach_place]

      # Runs the block so that a refusal in it names `place`: `setup`,
      # `step "..."`, `fixture "..."`, or a hook.
      #: [T] (String) { () -> T } -> T
      def self.at(place)
        previous = Thread.current[:nukadoko_reach_place]
        Thread.current[:nukadoko_reach_place] = place
        yield
      ensure
        Thread.current[:nukadoko_reach_place] = previous
      end

      # The error that refuses `helper` here, or nil where it may run: no
      # system, or a system whose stepsReach is "any".
      #: (String) -> CommandRefused?
      def self.refusal(helper)
        held = @rule
        return nil unless held && held[:reach] == "url"

        CommandRefused.new(helper, held[:environment].to_s, place)
      end

      # What a refusal says: the helper, where it was called, the
      # environment that declared the rule, and the request to send
      # instead. The TypeScript engine's words, with its own helper name.
      #: (String, String, String?) -> String
      def self.refusal_text(helper, environment, place)
        where = place || "in code that runs with the scenarios"
        %(#{helper} is refused #{where}: environment "#{environment}" declares stepsReach: "url", ) +
          "so code that runs with the scenarios reaches the program only through a service URL. " \
          "Send the request to the service's URL instead (base_url, or services[:<name>].url), such as its test API."
      end
    end

    # The processes the running step started, kept per thread so a step
    # that calls run_command from a helper is still measured.
    module Processes
      #: () -> Array[untyped]?
      def self.current = Thread.current[:nukadoko_processes]

      # Fills `into` even when the step raises, so a failed step still names
      # the processes it ran.
      #: [T] (Array[untyped]) { () -> T } -> T
      def self.collect(into)
        Thread.current[:nukadoko_processes] = into
        yield
      ensure
        Thread.current[:nukadoko_processes] = nil
      end

      #: () -> bool
      def self.groups? = !Gem.win_platform?

      # `env` on top of the environment Bundler found when it set up nuka:
      # each variable Bundler added is unset and each one it changed is put
      # back. Without Bundler loaded there is nothing to undo.
      #: (Hash[String, String?]) -> Hash[String, String?]
      def self.unbundled(env)
        return env unless defined?(::Bundler) && ::Bundler.respond_to?(:unbundled_env)

        original = ::Bundler.unbundled_env
        added = (ENV.keys - original.keys).to_h { [_1, nil] }
        changed = original.reject { |key, value| ENV[key] == value }
        added.merge(changed).merge(env)
      end

      # Runs the command to its close, its stdin closed after `input`.
      #: (Hash[String, String?], Array[String], String, String?, Numeric?, group: bool) -> [String, String, Process::Status, bool?]
      def self.spawn(env, argv, cwd, input, timeout, group:)
        options = { chdir: cwd } #: Hash[Symbol, untyped]
        options[:pgroup] = true if group && groups?
        # A nil value unsets the variable, which Open3's signature leaves out.
        Open3.popen3(_ = env, *argv, **options) do |stdin, out, err, thread|
          readers = [] #: Array[Thread]
          begin
            stdin.write(input.to_s)
            stdin.close
            readers = [Thread.new { out.read }, Thread.new { err.read }]
            timed_out = timeout && !thread.join(timeout)
            stop(thread, group) if timed_out
            status = thread.value
            [readers[0].value.to_s.force_encoding("UTF-8"), readers[1].value.to_s.force_encoding("UTF-8"), status, timed_out]
          rescue Exception # rubocop:disable Lint/RescueException
            # A deadline around the call (the step's own timeout) lands here.
            # Open3 then waits for the program to close, so without the stop
            # a program that hangs holds the step past its deadline.
            stop(thread, group)
            readers.each(&:join)
            raise
          end
        end
      end

      #: (Process::Waiter, bool) -> void
      def self.stop(thread, group)
        Process.kill("TERM", group && groups? ? -thread.pid : thread.pid)
      rescue Errno::ESRCH
        nil
      end

      # `ended` when no process of the group still runs as the leader closed.
      #: (Integer) -> String
      def self.group_state(pid)
        Process.kill(0, -pid)
        "running"
      rescue Errno::ESRCH, Errno::EPERM
        "ended"
      end

      # The child's environment against the runner's: every name the step
      # set, and a value only when it cannot be a credential.
      #: (Hash[untyped, untyped]) -> Hash[Symbol, untyped]
      def self.env_entry(env)
        return { inherited: true } if env.empty?

        added = {}
        changed = {}
        env.each do |name, value|
          name = name.to_s
          (ENV.key?(name) ? changed : added)[name] = shown_value(value.to_s)
        end
        { added: added, changed: changed, removed: [] }
      end

      #: (String) -> (String | Hash[Symbol, Integer])
      def self.shown_value(value)
        safe = (value.start_with?("/") && !value.match?(/[[:cntrl:]]/) && File.exist?(value)) || value.match?(/\A-?\d+\z/) || %w[true false].include?(value)
        safe ? value : { hidden_bytes: value.bytesize }
      end
    end

    # A directory's files as their identities, before and after something
    # wrote there, and the difference as the record names it.
    module FileWalk
      SKIPPED = %w[node_modules .git .nukadoko].freeze
      LIMIT = 20_000

      #: (String) -> Hash[Symbol, untyped]
      def self.snapshot(dir)
        entries = {}
        skipped = []
        walk = lambda do |at, relative|
          Dir.each_child(at) do |name|
            path = File.join(at, name)
            stat = File.lstat(path)
            if stat.directory? && SKIPPED.include?(name)
              skipped << "#{relative}#{name}/"
              next
            end
            key = "#{relative}#{name}#{"/" if stat.directory?}"
            entries[key] = [stat.size, stat.mtime.to_r, stat.ctime.to_r, stat.ino]
            throw :too_many if entries.size > LIMIT

            walk.(path, key) if stat.directory?
          rescue Errno::ENOENT
            nil
          end
        end
        whole = catch(:too_many) do
          walk.(dir, "")
          true
        end
        return { unmeasured: "#{dir} holds more than #{LIMIT} entries" } unless whole

        { entries: entries, skipped: skipped.sort }
      rescue SystemCallError => e
        { unmeasured: "#{dir} could not be read: #{e.message}" }
      end

      #: (Hash[Symbol, untyped], Hash[Symbol, untyped]) -> Hash[Symbol, untyped]
      def self.difference(before, after)
        return { unmeasured: before[:unmeasured] || after[:unmeasured] } if before[:unmeasured] || after[:unmeasured]

        b = before[:entries]
        a = after[:entries]
        { added: (a.keys - b.keys).sort, changed: (a.keys & b.keys).reject { a[_1] == b[_1] || _1.end_with?("/") }.sort,
          removed: (b.keys - a.keys).sort, **(after[:skipped].any? ? { skipped: after[:skipped] } : {}) }
      end
    end

    # The `scratch` fixture: `dir` makes a fresh directory, and the engine
    # removes every one of them when the scenario ends, passed or failed.
    class Scratch
      # @rbs @root: String
      # @rbs @dirs: Array[String]

      # `root` is what a relative `copy` source resolves against: the
      # project's directory.
      #: (?String) -> void
      def initialize(root = Dir.pwd)
        @root = root
        @dirs = []
      end

      # A directory under the machine's temporary directory, named
      # `<prefix>-` and six characters, as the TypeScript engine names it.
      #: (?String) -> String
      def dir(prefix = "nukadoko-scratch")
        raise ArgumentError, "a scratch prefix cannot hold a path separator: #{prefix}" if prefix.match?(%r{[/\\]})

        path = File.join(File.realpath(Dir.tmpdir), "#{prefix}-#{SecureRandom.alphanumeric(6)}")
        Dir.mkdir(path, 0o700)
        @dirs << path
        path
      rescue Errno::EEXIST
        retry
      end

      # A fresh scratch directory holding a copy of `source`: a directory's
      # contents, or a file under its own name. The source is read before
      # the directory is made, so a missing one raises without leaving an
      # empty directory in the step record.
      #: (String) -> String
      def copy(source)
        from = File.expand_path(source, @root)
        file = File.file?(from)
        raise Errno::ENOENT, from unless file || File.directory?(from)

        target = dir
        FileUtils.cp_r(file ? from : File.join(from, "."), target)
        target
      end

      #: () -> Array[String]
      def dirs = @dirs.dup

      FILE_TEXT = 8 * 1024
      STEP_TEXT = 64 * 1024

      # Each scratch directory's paths as identities, to compare a step's
      # start with its end.
      #: () -> Hash[String, Hash[Symbol, untyped]]
      def snapshot = @dirs.to_h { [_1, FileWalk.snapshot(_1)] }

      # What the step changed in the scratch directories, absolute and
      # sorted, each file with its size and text after the step: a
      # directory made during the step is compared with an empty one. The
      # step reads at most 64 KiB of content in all, 8 KiB of each file.
      #: (Hash[String, Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def changes(before)
        budget = STEP_TEXT
        @dirs.flat_map do |dir|
          after = FileWalk.snapshot(dir)
          earlier = before.fetch(dir, { entries: {}, skipped: [] })
          next [] if after[:unmeasured] || earlier[:unmeasured]

          diff = FileWalk.difference(earlier, after)
          root = dir.end_with?("/") ? dir : "#{dir}/"
          own = before.key?(dir) ? [] : [{ path: root, change: "added" }]
          own + %i[added changed removed].flat_map { |change| diff[change].map { [_1, change] } }.map do |relative, change|
            path = "#{root}#{relative}"
            next { path: path, change: change.to_s } if change == :removed || relative.end_with?("/")

            size = File.size(path)
            read = [size, FILE_TEXT, budget].min
            budget -= read
            bytes = File.binread(path, read).to_s
            text = bytes.dup.force_encoding("UTF-8")
            content = if read < [size, FILE_TEXT].min then { text: "", bytes: size, truncated: true }
                      elsif !text.valid_encoding? then { bytes: size, binary: true }
                      else { text: text, bytes: size, **(size > read ? { truncated: true } : {}) }
                      end
            { path: path, change: change.to_s, bytes: size, content: content }
          end
        end.sort_by { _1[:path] } # steep:ignore
      end

      #: () -> void
      def remove_all
        @dirs.each { FileUtils.rm_rf(_1) }
      end
    end
  end
end
