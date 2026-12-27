# frozen_string_literal: true
# rbs_inline: enabled

require "securerandom"
require "fileutils"
require "time"
require "timeout"

# One run: for each environment, start its system, play every scenario's steps
# in order, and write a record per step. A scenario stops at its first step
# that does not pass and skips the rest. A control that fails at a Then runs
# again for proof. The table and the summary come last.
module Nukadoko
  module Engine
    class Run
      # @rbs @project: String
      # @rbs @steps: Array[singleton(Step)]
      # @rbs @scenarios: Array[Scenario]
      # @rbs @program: Program
      # @rbs @environments: Array[Environment]
      # @rbs @left_out: Integer
      # @rbs @out: IO | StringIO | WorkerOut
      # @rbs @system: String
      # @rbs @base: Base?
      # @rbs @env_flags: Array[String]
      # @rbs @repeat: Integer
      # @rbs @concurrency: Integer
      # @rbs @order: Hash[Symbol, untyped]
      # @rbs @records: (IO | StringIO)?
      # @rbs @rerun: Hash[Symbol, Array[String]]
      # @rbs @walk: WalkFiles::Handle?
      # @rbs @head: Hash[Symbol, untyped]?
      # @rbs @headed: bool
      # @rbs @id: String
      # @rbs @dir: String
      # @rbs @started_at: String
      # @rbs @commit: Hash[Symbol, untyped]?
      # @rbs @incomplete: Array[Hash[Symbol, untyped]]
      # @rbs @warnings: Array[Hash[Symbol, untyped]]
      # @rbs @process_teardown: Array[Hash[Symbol, untyped]]
      # @rbs @target_versions: Hash[String, String]
      # @rbs @judged_early: Hash[String, Hash[Symbol, untyped]]
      # @rbs @state_writes: Hash[String, untyped]
      # @rbs @change_intent: Hash[Symbol, untyped]?
      # @rbs @intent_unread: String?
      # @rbs @base_urls: Hash[String, String?]
      # @rbs @service_url_keys: Hash[String, Hash[String, String]]
      # @rbs @listed_places: Hash[String, Hash[String, Array[Hash[Symbol, untyped]]]]
      # @rbs @listed_by: Hash[String, String]
      # @rbs @system_tables: Hash[String, Hash[Symbol, untyped]]
      # @rbs @played: Integer
      # @rbs @to_play: Integer
      # @rbs @worker: Integer?
      # @rbs @environment: Environment?
      # @rbs @env_vars: Hash[String, String]?
      # @rbs @secrets: Secrets?
      # @rbs @program_logs: Hash[String, Trace::Log?]?
      # @rbs @primary_logged: bool
      # @rbs @events: Events::Reader?
      # @rbs @browser: Browser?
      # @rbs @scratch: Scratch?
      # @rbs @process_fixtures: FixtureCache?
      # @rbs @scenario_fixtures: FixtureCache?
      # @rbs @fixture_usage: Array[Hash[Symbol, untyped]]?
      # @rbs @files_source: (^(String, untyped) -> Hash[Symbol, untyped])?
      # @rbs @events_source: (^(String, untyped) -> Hash[Symbol, untyped])?
      # @rbs @events_producers: Hash[String, Hash[Symbol, untyped]]?
      # @rbs @ran: Hash[untyped, Hash[Symbol, untyped]]?
      # @rbs @step_file: (^(Hash[Symbol, untyped]) -> Hash[Symbol, untyped])?
      # @rbs @compat_world: Compat::WorldMethods?
      # @rbs @compat_tags: Array[String]?
      # @rbs @compat_built: Hash[Symbol, untyped]?
      # @rbs @compat_open: (^(Symbol) -> untyped)?
      # @rbs @request_log: Request?

      # `system` is head for a run, or base or old for a tree's pass, which
      # writes into the head run's directory `dir`, and reads its env files
      # from `head`'s root, with head's secrets as well as its own. `base` is the
      # comparison a `--base` run judges its rows by. `scenarios` are in the
      # run's order, which every round of every pass keeps; `records`, when
      # given, gets each scenario's run.json entry as one line as it ends,
      # and `rerun` is what a shuffled run's rerun lines name.
      #: (String, Array[singleton(Step)], Array[Scenario], Hash[Symbol, untyped], ?environments: Array[Environment]?, ?left_out: Integer, ?out: IO | StringIO | WorkerOut, ?system: String, ?dir: String?, ?base: Base?, ?env_flags: Array[String], ?repeat: Integer, ?concurrency: Integer, ?order: Hash[Symbol, untyped], ?records: (IO | StringIO)?, ?rerun: Hash[Symbol, Array[String]]?, ?walk: WalkFiles::Handle?, ?head: Hash[Symbol, untyped]?, ?headed: bool) -> void
      def initialize(project, steps, scenarios, program, environments: nil, left_out: 0, out: $stdout, system: "head", dir: nil, base: nil, env_flags: [],
                     repeat: 1, concurrency: 1, order: Order::FILE, records: nil, rerun: nil, walk: nil, head: nil, headed: false)
        @head = head
        # Under --headed, the browser opens in a window; a tree's pass
        # learns it from head's plan.
        @headed = headed || @head&.dig(:headed) == true
        @project = project
        @steps = steps
        @scenarios = scenarios
        @program = Program.new(program)
        # A tree's pass builds nothing head's pass or an earlier pass of
        # this run already built (Program#builds).
        @head&.dig(:builds)&.each { |key, (system, failed)| @program.builds[key.to_s] = [system, failed] }
        @environments = environments || @program.environments
        @left_out = left_out
        @out = out
        @system = system
        @base = base
        @env_flags = env_flags
        @repeat = repeat
        @concurrency = concurrency
        @incomplete = []
        @target_versions = {} #: Hash[String, String]
        # Findings that are told and never fail the run.
        @warnings = [] #: Array[Hash[Symbol, untyped]]
        # A process fixture's teardown errors, which no scenario record holds.
        @process_teardown = [] #: Array[Hash[Symbol, untyped]]
        @judged_early = {} #: Hash[String, Hash[Symbol, untyped]]
        @state_writes = {} #: Hash[String, untyped]
        @system_entries = []
        @order = order
        @records = records
        @rerun = rerun || { targets: [], tags: [], whole_files: [] }
        # Under --step, the walk this run's one scenario pauses for.
        @walk = walk
        @id = dir ? File.basename(dir) : new_id("run")
        @dir = dir || File.join(project, ".nukadoko", "runs", @id)
      end

      #: () -> Hash[Symbol, untyped]
      def call
        # @type ivar @base: Base
        # @type ivar @out: IO | StringIO
        # An env file that cannot be read stops the run before anything starts.
        @environments.each { read_env(_1) }
        FileUtils.mkdir_p(File.join(@dir, "steps"))
        @started_at = now
        write_sources
        @commit = RunRecord.commit(@project)
        # Said before any scenario, so a run a signal stops still names its seed.
        @out.puts "order #{Order.text(@order)}" unless @order[:kind] == "file"
        read_intent
        executions, cells = pass
        tree_cells = {}
        if @base
          begin
            trees = TreePasses.new(@base, @scenarios, cells, @environments, @dir, @out, ->(scenario) { Run.then_judged_by(scenario, executions) }, head_root: @project, headed: @headed,
                                    writes_events: ->(environment) { @program.writes_events?(environment) }, own_fields: own_fields, builds: @program.builds,
                                    urls: service_url_keys)
            tree_cells = trees.call(executions)
            @system_entries.concat(trees.systems)
          ensure
            @base.cleanup
          end
        end
        finish(executions, cells, tree_cells)
      end

      # One pass of a tree: each scenario in the one environment, as base or
      # old, its executions and its cell.
      #: () -> Array[Hash[Symbol, untyped]]
      def tree_pass
        FileUtils.mkdir_p(File.join(@dir, "steps"))
        executions, cells = pass
        @scenarios.map do |scenario|
          { feature: scenario.uri, line: scenario.line, cell: cells[scenario].first,
            executions: executions.select { _1[:json][:feature] == scenario.uri && _1[:json][:line] == scenario.line }.map { _1[:json] } }
        end
      end

      # Each system this run started, as run.json's systems holds it.
      attr_reader :system_entries #: Array[Hash[Symbol, untyped]]

      # The builds this run's program ran or was handed, for the next tree
      # pass (Program#builds).
      #: () -> Hash[String, [String, String?]]
      def builds = @program.builds

      # The key of the URL each service of each of this pass's systems
      # reached (Program.url_key), by environment and then by service: a
      # base service of the tree whose url function answers with head's URL
      # is unavailable (Program#start).
      #: () -> Hash[String, Hash[String, String]]
      def service_url_keys = @service_url_keys || {}

      #: (Scenario, Environment) -> String
      def role_of(scenario, environment) = Table.role(Table.condition_tags(scenario.tags), environment.conditions)

      private

      # The intent the change declares (docs/intent.md), read before any
      # system starts, since a step's path counts a writer's own kinds by
      # the fields it names, and the base's system and head's must count
      # them alike.
      #: () -> void
      def read_intent
        # @type ivar @base: Base
        return unless @base && @system == "head"

        @change_intent = IntentFile.read(@project, @base.commit)
      rescue IntentFile::GitFailed => e
        @intent_unread = e.message
      end

      # The key of the URL each service of head's system of `environment`
      # reached, which head's run sent with this tree's plan, by service.
      # Empty in head's own pass, which is what the keys are read from.
      #: (Environment) -> Hash[String, String]
      def head_url_keys(environment)
        ((@head&.dig(:urls) || {})[environment.name.to_sym] || {}).to_h { |service, key| [service.to_s, key.to_s] }
      end

      # The fields a path counts each writer's own kind by: the intent's,
      # or, in a tree's pass, the ones head's run sent with it.
      #: () -> Hash[String, Array[String]]
      def own_fields
        # @type ivar @head: Hash[Symbol, untyped]
        # @type ivar @change_intent: Hash[Symbol, untyped]
        return (@head[:own_fields] || {}).to_h { |kind, fields| [kind.to_s, fields] } if @head

        @change_intent ? Intent.own_fields(@change_intent[:intent]) : {}
      end

      # run.json's `paths` and `intent`, and the findings an intent adds:
      # each row judged against the base pairs of the paths.
      #: (Array[Hash[Symbol, untyped]], Hash[Symbol, untyped], Array[Hash[Symbol, untyped]]) -> [Array[Hash[Symbol, untyped]], Hash[Symbol, untyped]?, Array[Hash[Symbol, untyped]]]
      def paths_and_intent(scenarios, table, environments)
        # @type ivar @base: Base
        compared = PathView.compare({ scenarios: scenarios, table: table, environments: environments, systems: @system_entries })
        found = [] #: Array[Hash[Symbol, untyped]]
        if @intent_unread
          found << { severity: "failed", code: "intent-unread", message: "the change's intent was not read: #{@intent_unread}" }
        end
        change = @change_intent
        return [compared, nil, found] unless change && @base

        tags_of = ->(place) { @scenarios.find { _1.uri == place[:feature] && _1.line == place[:line] }&.tags || [] }
        judged = IntentView.judge(change[:intent], compared, scenarios, table[:rows], tags_of)
        intent = { **change[:record], problems: change[:intent][:problems],
                   rows: change[:intent][:rows].each_with_index.map do |row, index|
                     came = judged[:rows].fetch(index)
                     { row: row[:row], line: row[:line], **row[:cells], result: came[:result], as_intended: came[:as_intended], not_happening: came[:not_happening] }
                   end }
        base = @base
        rerun = ->(place) { ["nuka", "run", "#{place[:feature]}:#{place[:line]}", "--base", base.commit, *@env_flags].map { Selection.shell_word(_1) }.join(" ") }
        [judged[:paths], intent, found + IntentView.findings(intent, judged[:paths], rerun)]
      end

      #: () -> [Array[Hash[Symbol, untyped]], Hash[Scenario, Array[Hash[Symbol, untyped]]]]
      def pass
        # @type ivar @program_logs: Hash[String, Trace::Log?]
        @base_urls = {}
        # The URL each service of each system reached, as another tree
        # compares it (Program.url_key).
        @service_url_keys = {} #: Hash[String, Hash[String, String]]
        # What each of head's systems read of the program's lists, by
        # environment, for run.json's flags and routes.
        @listed_places = {} #: Hash[String, Hash[String, Array[Hash[Symbol, untyped]]]]
        # The service that printed them, which is the primary: a flags list
        # is one service's, so the sides it declares are rows of that service.
        @listed_by = {} #: Hash[String, String]
        @system_tables = {} #: Hash[String, Hash[Symbol, untyped]]
        executions = []
        cells = Hash.new { |h, k| h[k] = [] }
        # Each scenario line is numbered across every environment and
        # --repeat round, as the TypeScript engine numbers it; a proof run
        # has a line of its own, so it is never one scenario more.
        @played = 0
        @to_play = @scenarios.size * @repeat * @environments.size
        @environments.each do |environment|
          # One environment needs no line of its own: every scenario is in it.
          if @system != "head" then @out.puts "#{@system} #{environment.name}"
          elsif @environments.size > 1 then @out.puts "environment #{environment.name}"
          end
          system_dir = File.join(@dir, "systems", @system == "head" ? environment.name : "#{environment.name}@#{@system}")
          FileUtils.mkdir_p(system_dir)
          read_env(environment)
          @environment = environment
          probe_version(environment)
          roles = @scenarios.to_h { [_1, @system == "head" ? role_of(_1, environment) : "required"] }
          begin
            system = @program.start(environment, system_dir, @project, secrets: secrets, tree: @system, lists: true, progress: @out, head_root: head_root,
                                   env_vars: @env_vars || {}, head_urls: head_url_keys(environment))
          rescue Program::Unavailable => e
            # A base with no URL of its own runs no cell, and nothing failed.
            @scenarios.each { cells[_1] << cell([], environment, roles[_1], _1).merge(reason: "the #{@system} system has no URL to reach: #{e.message}") }
            system = nil
            next
          rescue Program::StartFailed => e
            # No scenario runs in a system whose program did not start: each
            # cell is not run, saying why. Head's run fails outside them; a
            # base that did not start is a warning, as nothing of head failed.
            head = @system == "head"
            # The system's {token} can be in a command and in what it printed.
            shown = secrets.with(e.system.secrets)
            (head ? @incomplete : @warnings) << { severity: head ? "failed" : "warning", code: "program-start-failed", message: shown.redact(e.message), fix: Codes.fix("program-start-failed") }
            @system_entries << { name: environment.name, tree: @system, primary: e.system.primary, url: shown.redact(e.system.primary_service.base_url), error: shown.redact(e.cause_text),
                                timings: e.system.timings, services: e.system.services.map { shown.redact(service_entry(_1, system_dir)) } }
            reason = head ? "the program did not start for its system" : "the program did not start for the #{@system} system"
            @scenarios.each { cells[_1] << cell([], environment, roles[_1], _1).merge(reason: reason) }
            system = nil
            next
          end
          @secrets = secrets.with(system.secrets)
          # What the system declared with stepsReach, for every step,
          # fixture, and hook of this pass. A --concurrency worker is forked
          # from this process, so it holds the same rule.
          release_reach = Reach.declare(system.steps_reach, environment.name)
          @program_logs = system.program_logs
          @primary_logged = !@program_logs[system.primary].nil?
          @events = events_reader(system)
          @base_urls[environment.name] = redact(system.primary_service.base_url)
          @service_url_keys[environment.name] = system.services.to_h { [_1.name, _1.base_url && Program.url_key(_1.base_url)] }.compact
          @system_tables = system.services.to_h { [_1.name, _1.tables] }
          if @system == "head"
            @listed_places[environment.name] = system.primary_service.places
            @listed_by[environment.name] = system.primary
          end
          warn_lists_unread(environment, system, system_dir)
          runs = Hash.new { |h, k| h[k] = [] }
          ran = lambda do |scenario, execution|
            runs[scenario] << execution
            executions << execution
            @records&.puts JSON.generate(execution[:json])
          end
          # Each control that broke a Then runs again, one round at a time,
          # until it has broken the same claim at the same line --proof-runs
          # times or a run disagrees.
          due = -> { @scenarios.select { proving?(roles[_1], runs[_1]) } }
          # BeforeAll brackets the pass with AfterAll, in this process, which
          # each worker forks from; a BeforeAll that failed plays nothing.
          all_hooks = @scenarios.any?
          before_all_failed = all_hooks && !run_hooks(:before_all, environment)
          if before_all_failed then nil
          elsif @concurrency > 1
            play_in_workers(environment, roles, system, due, ran, runs)
          else
            @process_fixtures = FixtureCache.new
            @browser = browser_of(system)
            play_one = lambda do |scenario|
              @out.puts boundary(scenario.uri, scenario.line, scenario.name, roles[scenario])
              ran.(scenario, play(scenario, environment, roles[scenario], system))
            end
            # The whole selection once, then again, so a failure that depends
            # on what ran before it meets the same neighbours every round.
            @repeat.times { @scenarios.each(&play_one) }
            until (round = due.()).empty?
              round.each do |scenario|
                @out.puts proof_boundary(scenario.uri, scenario.line, scenario.name, environment.name, runs[scenario].size + 1)
                ran.(scenario, play(scenario, environment, roles[scenario], system))
              end
            end
          end
        ensure
          run_hooks(:after_all, environment) if all_hooks
          @browser&.close
          process_teardown_failed(@process_fixtures&.teardown(runs && !$! && runs.values.flatten.all? { _1[:json][:status] == "passed" } ? "passed" : "failed") || [])
          system&.stop
          @system_entries << system_entry(environment, system, system_dir, (runs&.values || []).flatten) if system && @program.file?
          # Cells are folded once the system stopped, so a claim its stop judged
          # otherwise turns its execution broke.
          if system && runs && !$!
            @scenarios.each do |scenario|
              cells[scenario] << cell(runs[scenario], environment, roles[scenario], scenario).merge(before_all_failed ? { reason: "a BeforeAll hook failed" } : {})
            end
          end
          system&.remove_events
          release_reach&.call
          @browser = @process_fixtures = @program_logs = @events = nil
          @primary_logged = false
        end
        [executions, cells]
      end

      # Runs each BeforeAll or AfterAll hook once, with no World, as the
      # run's own: a failure is a finding of the run, naming the
      # environment, and stops the BeforeAll hooks after it. False when one
      # failed.
      #: (Symbol, Environment) -> bool
      def run_hooks(type, environment)
        label = type == :before_all ? "BeforeAll" : "AfterAll"
        ok = true
        Compat.hooks_of(type).each do |hook|
          hook.block.call
        rescue StandardError => e
          title = hook.name && !hook.name.empty? ? hook.name : label
          message = e.is_a?(Compat::Pending) ? %(Hook "#{title}" called pending, which nukadoko does not interpret as pending or skipped (unlike cucumber-ruby). See docs/ruby/reference.md "Compat steps") : e.message
          words = [*@rerun[:targets], *@rerun[:tags], *Order.flags(@order), *@env_flags]
          @incomplete << { severity: "failed", code: "hook-failed", message: redact(%(#{title} failed in environment "#{environment.name}": #{message})),
                           do: ["nuka", "run", *words].map { Selection.shell_word(_1) }.join(" ") }
          ok = false
          break if type == :before_all
        end
        ok
      end

      # A list a started system did not read, as a warning: head's routes and
      # flags, and the tables list of a system of any tree. A system of more
      # than one service names the service.
      #: (Environment, System, String) -> void
      def warn_lists_unread(environment, system, system_dir)
        named = @system == "head" ? environment.name : "#{environment.name} (#{@system})"
        system.services.each do |service|
          where = system.services.size > 1 ? "system #{named}, service #{service.name}" : "system #{named}"
          service.listed.each do |kind, list|
            next unless list[:error]

            log = service.log_path ? "; see #{File.join(@dir, "systems", File.basename(system_dir), service.name, "program.log").delete_prefix("#{@project}/")}" : ""
            @warnings << { severity: "warning", code: "program-list-unread", message: redact("#{where}: the #{kind} list was not read: #{list[:error]}#{log}"),
                          fix: Codes.fix("program-list-unread") }
          end
        end
      end

      # Under `nuka do`, a tables list the system did not read leaves the
      # step's counts unjudged, and the warning says why, as a run's does.
      #: (System) -> void
      def warn_do_lists_unread(system)
        # @type ivar @out: IO | StringIO
        system.services.each do |service|
          where = system.services.size > 1 ? "system #{@environment&.name}, service #{service.name}" : "system #{@environment&.name}"
          service.listed.each do |kind, list|
            next unless list[:error]

            log = service.log_path ? "; see #{service.log_path.to_s.delete_prefix("#{@project}/")}" : ""
            message = redact("#{where}: the #{kind} list was not read: #{list[:error]}#{log}")
            fix = Codes.fix("program-list-unread")
            @out.puts ["warning", "program-list-unread", "-", message].join("\t"), *("  fix: #{fix}" if fix) # steep:ignore
          end
        end
      end

      # A stopped system as run.json names it. The lines of each service's
      # log that came after their step's record was read go beside that
      # record, and its run.json entry names them by service: a request one
      # service passed on to another carries the step's one trace.
      #: (Environment, System, String, Array[Hash[Symbol, untyped]]) -> Hash[Symbol, untyped]
      def system_entry(environment, system, system_dir, executions)
        primary = system.primary_service
        steps = executions.flat_map { _1[:json][:steps] || [] }.select { _1.dig(:observed, :program_log) }
        # Every service's events file is read in one pass, so a step's path
        # and its counts hold what each of them reported of its one trace.
        events = system_events(system, system_dir, executions)
        services = system.services.map do |service|
          entry = service_entry(service, system_dir)
          if service.base_url && service.pid && service.log_path
            own = ->(step) { step[:observed][:program_log][:services][service.name] }
            traced = steps.to_h { |step| [step[:observed][:program_log][:trace_id], [own.(step)&.dig(:lines) || 0, File.join(@dir, step[:record])]] }
            found = Trace::Log.new(service.log_path.to_s, system.trace_prefix, service.name).late(traced)
            steps.each do |step|
              late = found[:late][step[:observed][:program_log][:trace_id]]
              (step[:program_log_late] ||= {})[service.name] = late if late
            end
            sum = ->(key) { steps.sum { own.(_1)&.dig(key) || 0 } }
            entry = entry.merge(program_log: { stamped: sum.(:stamped), lines: sum.(:lines), late: found[:late].values.sum { _1[:lines] }, tagged: found[:tagged] })
          end
          events[service.name] ? entry.merge(events: events.fetch(service.name)) : entry
        end
        # Which test tenant, or whatever else setup made, this system ran
        # against: the one fact that says what a failed run was looking at
        # on a shared environment. Redacted like every other recorded
        # value, so a {token} in it reads as its name.
        { name: environment.name, tree: @system, primary: system.primary, url: redact(primary.base_url), error: nil, timings: system.timings,
          **(system.setup_result.nil? ? {} : { setup_result: redact(system.setup_result) }), services: services }
      end

      # The reader of every service's events file of a system, or nil when
      # no service of it writes one: a step's trace runs across the
      # services, so one reader reads them all. A service with a URL whose
      # events nukadoko does not read is named, so the steps that sent it a
      # request say so (`service-unrecorded`).
      #: (System) -> Events::Reader?
      def events_reader(system)
        services = system.services.select(&:base_url)
        return nil if services.none? { _1.pid && _1.events_path }

        Events::Reader.new(services.map { { service: _1.name, path: _1.pid && _1.events_path } }, system.trace_prefix, -> { secrets })
      end

      # The browser of a system's pass: its pages resolve against the
      # primary, and a page's request to any stamped service carries the
      # step's traceparent.
      #: (System) -> Browser
      def browser_of(system)
        Browser.new(system.primary_service.base_url, Headed.launch_options(Nukadoko.config_options.fetch(:browser, {}), @headed), secrets: -> { secrets },
                                                                                                 stamped: system.trace_origins.select { _1[:stamped] }.map { _1[:url] })
      end

      # One service of a system as run.json names it, before its stop reads
      # its log: a service at a URL has a log and events nukadoko does not
      # read, so both are null.
      #: (Service, String) -> Hash[Symbol, untyped]
      def service_entry(service, system_dir)
        code = service.code[:kind]
        root = case code
               when "tree" then { root: service.code[:path] }
               # Named from head's project in every tree, where the program
               # wrote it, with the commit it had when the system started.
               when "checkout" then { root: Pathname(service.root).relative_path_from(Pathname(head_root)).to_s, commit: service.code[:commit], dirty: service.code[:dirty] }
               else {}
               end
        entry = { name: service.name, code: code, **root, url: redact(service.base_url), commands: redact(service.commands), timings: service.timings,
                  log: service.log_path && File.join("systems", File.basename(system_dir), service.name, "program.log"), error: redact(service.error),
                  **(service.listed.empty? ? {} : { lists: redact(service.listed) }) }
        return entry if service.base_url.nil? || service.pid

        entry.merge(program_log: nil, events: nil)
      end

      # The stopped system's events as run.json names them, by service:
      # each service's redacted copy beside its program.log, and each step's
      # lines that came after its record beside that record, which each
      # service's run.json entry names. Every service's file is read in one
      # pass: a step's trace runs across them.
      #: (System, String, Array[Hash[Symbol, untyped]]) -> Hash[String, Hash[Symbol, untyped]]
      def system_events(system, system_dir, executions)
        inlets = system.services.select { _1.pid && _1.events_path }
        reader = events_reader(system)
        return {} if inlets.empty? || reader.nil?

        steps = executions.flat_map { _1[:json][:steps] || [] }.select { _1.dig(:observed, :events) }
        traced = steps.to_h do |step|
          slice = step[:observed][:events]
          lines = (slice[:services] || {}).to_h { |service, own| [service.to_s, own&.dig(:lines) || 0] }
          [slice[:trace_id], [lines, File.join(@dir, step[:record]), Events.inputs_of_slice(slice), Events.replaced_services(slice[:open] || [])]]
        end #: Hash[String, Array[untyped]]
        places, recounts = readings_to_recount(executions)
        copies = inlets.to_h { [_1.name, File.join(system_dir, _1.name, Events::SYSTEM_FILE)] }
        # Each service reads its own tables list: a db line is placed by the
        # list of the service that wrote it.
        tables = system.services.to_h { [_1.name, _1.tables] }
        found = reader.collect(copies, traced, recounts: recounts, tables: tables, own_fields: own_fields)
        steps.each do |step|
          id = step[:observed][:events][:trace_id]
          late = found[:late][id]
          step[:events_late] = late if late
          step[:path] = found[:paths][id] if found[:paths][id]
        end
        @state_writes.merge!(found[:state_writes])
        places.zip(found[:recounted]).each { |(step, claim, read), recounted| after_system_stop(step, claim, read, recounted) }
        executions.each { judged_too_early(_1) }
        # An unhandled error on a step's path, which the stop just
        # attached, can turn a pass broke too.
        executions.each { _1[:execution] = demoted(_1[:execution], _1[:json]) }
        inlets.to_h do |service|
          own = found[:services].fetch(service.name)
          [service.name,
           { file: own[:copied] ? File.join("systems", File.basename(system_dir), service.name, Events::SYSTEM_FILE) : nil, lines: own[:lines], owned: own[:owned],
             late: found[:late].values.sum { _1[service.name]&.dig(:lines) || 0 }, unowned: own[:unowned], unreadable: own[:unreadable],
             undefined_kinds: own[:undefined_kinds] }]
        end
      end

      # The claims of `executions` measured on a reading whose producer is
      # a step of the same pass, each with the recount its system's stop
      # makes. A reading of a finished record (`nuka do --use`) has its
      # producer in another system, and a reading of nothing has none.
      #: (Array[Hash[Symbol, untyped]]) -> [Array[[Hash[Symbol, untyped], Hash[Symbol, untyped], Hash[Symbol, untyped]]], Array[Hash[Symbol, untyped]]]
      def readings_to_recount(executions)
        steps = executions.flat_map { _1[:json][:steps] || [] }
        producers = steps.filter_map { (slice = _1.dig(:observed, :events)) && [slice[:trace_id], slice] }.to_h
        places = [] #: Array[[Hash[Symbol, untyped], Hash[Symbol, untyped], Hash[Symbol, untyped]]]
        recounts = [] #: Array[Hash[Symbol, untyped]]
        steps.each do |step|
          (step[:claims] || []).each do |claim|
            channel = claim[:measured].is_a?(Hash) && claim[:measured][:step_record_id] == step[:step_record_id] ? claim[:measured][:channel].to_s : ""
            next unless channel.start_with?("events_read.")

            read = (step[:events_read] || {})[channel.delete_prefix("events_read.")]
            slice = read && read[:trace_id] && producers[read[:trace_id]]
            next unless slice

            places << [step, claim, read]
            recounts << { trace_id: slice[:trace_id], inputs: Events.inputs_of_slice(slice), selection: read[:count],
                          **(read[:service] ? { service: read[:service] } : {}), replaced: Events.replaced_services(read[:open]) }
          end
        end
        [places, recounts]
      end

      # A claim on a count, judged again over every line of the producer's
      # trace once its system stopped: `after_system_stop` on the claim when
      # a line arrived after it was judged. A claim the whole count would
      # have judged otherwise was judged on lines still on their way.
      #: (Hash[Symbol, untyped], Hash[Symbol, untyped], Hash[Symbol, untyped], Hash[Symbol, untyped]) -> void
      def after_system_stop(_step, claim, read, recounted)
        return if claim[:each] || claim[:outcome] == "unobserved"
        return unless Events::Count::COMPARES.include?(claim[:compare]) && claim[:expected].is_a?(Numeric)

        judged = read[:lines] + read[:unreadable]
        all = recounted[:lines] + recounted[:unreadable]
        return if all <= judged

        # The reading's window closed when it read: the lines no step owns
        # in it may still be the producer's, and the stop counts none.
        maybe = recounted[:count][:maybe].merge("unowned" => recounted[:count][:maybe]["unowned"] + read[:maybe]["unowned"].to_i)
        whole = recounted[:open].empty?
        range = Events::Count.range_of(recounted[:count][:yes], maybe, whole)
        judgment = Events::Count.judge({ range: range, whole: whole, open: recounted[:open], maybe: maybe }, claim[:compare], claim[:expected])
        added = Events::Counted.describe(Events::Counted.added(read[:counted], recounted[:count][:counted]), true)
        lines = ->(count) { count == 1 ? "1 line" : "#{count} lines" }
        late = %(#{lines.(all - judged)} of the trace of step "#{read.dig(:of, :step) || "unknown"}" arrived after this claim was judged on #{lines.(judged)}) +
               (added.empty? ? "" : ", and the stop counted #{added}")
        reason = if judgment[:outcome] == :unjudged then "#{late}; #{judgment[:reason]}"
                 else "#{late}; over all #{lines.(all)}, the count is #{Events::Count.describe_range(range)}, so the claim #{judgment[:outcome] == :held ? "holds" : "breaks"}"
                 end
        claim[:after_system_stop] = { lines: recounted[:lines], range: range, outcome: judgment[:outcome].to_s, reason: reason }
      end

      # An execution with a claim the system's stop judged otherwise was
      # judged on lines still on their way: its cell is broke, and a
      # claim-judged-early finding names the first such claim.
      #: (Hash[Symbol, untyped]) -> void
      def judged_too_early(execution)
        # @type ivar @environment: Environment
        json = execution[:json]
        index = (json[:steps] || []).index { |step| (step[:claims] || []).any? { _1[:after_system_stop] && _1[:after_system_stop][:outcome] != _1[:outcome] } }
        return unless index

        step = json[:steps][index]
        line = step[:line] || json[:line]
        execution[:execution] = [:broke, line, "a claim at line #{line} was judged before every execution event it counts had arrived"]
        claim = step[:claims].find { _1[:after_system_stop] && _1[:after_system_stop][:outcome] != _1[:outcome] }
        # One per scenario and environment, since --repeat would say it again.
        key = "#{json[:feature]}:#{json[:line]}:#{json[:environment]}"
        scenario = @scenarios.find { _1.uri == json[:feature] && _1.line == json[:line] }
        return if @system != "head" || @judged_early.key?(key) || scenario.nil? || @environment.nil?

        @judged_early[key] = { severity: "failed", code: "claim-judged-early", file: json[:feature], line: line,
                               message: "#{label(json[:scenario], json[:environment])}: a claim at line #{line} #{claim[:outcome]} before every execution event it counts " \
                                        "had arrived, so its cell is broke: #{claim[:after_system_stop][:reason]}",
                               do: again(scenario, @environment) }
      end

      # Under --concurrency the files go to worker processes in the run's
      # order, round-robin, and each worker plays its own files --repeat
      # times. A file whose Feature line is @nukadoko:serial runs after
      # them, alone, and each round of proof runs is one worker of its own.
      # The parent keeps the system each worker reaches, and takes each
      # execution as it arrives.
      #: (Environment, Hash[Scenario, String], System, ^() -> Array[Scenario], ^(Scenario, Hash[Symbol, untyped]) -> void, Hash[Scenario, Array[Hash[Symbol, untyped]]]) -> void
      def play_in_workers(environment, roles, system, due, ran, runs)
        files = @scenarios.group_by(&:uri).values
        parallel, serial = files.partition { !_1.first.serial }
        buckets = Array.new([@concurrency, parallel.size].min) { [] }
        parallel.each_with_index { |file, i| buckets[i % buckets.size] << file } unless buckets.empty?
        groups = buckets.map(&:flatten)
        # The parent numbers a scenario's line when its execution arrives:
        # the Nth to finish, since workers end in no fixed order.
        line_for = lambda do |scenario, proof|
          proof ? proof_boundary(scenario.uri, scenario.line, scenario.name, environment.name, runs[scenario].size + 1)
                : boundary(scenario.uri, scenario.line, scenario.name, roles[scenario])
        end
        main = ->(scenario) { line_for.(scenario, false) }
        unplayed = workers(groups.map { |group| @repeat.times.flat_map { group } }, environment, roles, system, ran, main)
        serial.each { |file| unplayed += workers([@repeat.times.flat_map { file }], environment, roles, system, ran, main) }
        until (round = due.()).empty?
          break unless workers([round], environment, roles, system, ran, ->(scenario) { line_for.(scenario, true) }).empty?
        end
        return if unplayed.empty?

        where = unplayed.uniq.sort.map { @environments.size > 1 ? "#{_1} (#{environment.name})" : _1 }
        @incomplete << { severity: "failed", code: "run-incomplete",
                         message: "A worker exited without writing any record for: #{where.join(", ")}. This run is incomplete and cannot be treated as a pass" }
      end

      # A process fixture's teardown errors, from this process or a worker:
      # printed as warnings, and kept for the envelope's findings.
      #: (Array[{ fixture: String, message: String }]) -> void
      def process_teardown_failed(errors)
        FixtureCache.warnings(errors) { redact(_1) }.each { @out.puts _1 }
        @process_teardown.concat(FixtureCache.findings(errors) { redact(_1) })
      end

      # Each list is one worker's scenarios in the order it plays them. A
      # worker sends each line it prints and each execution down a pipe of
      # its own, one Marshal frame at a time, so no line or record is ever
      # spliced from two workers. Returns the files a worker that failed
      # left without any execution.
      #: (Array[Array[Scenario]], Environment, Hash[Scenario, String], System, ^(Scenario, Hash[Symbol, untyped]) -> void, ^(Scenario) -> String) -> Array[String]
      def workers(lists, environment, roles, system, ran, line_for)
        live = lists.each_with_index.map do |list, index|
          reader, writer = IO.pipe
          pid = fork do
            reader.close
            exit!(play_as_worker(index + 1, list, environment, roles, system, writer))
          end
          writer.close
          worker = { pid: pid, reader: reader, list: list, played: Set.new } #: Hash[Symbol, untyped]
          worker
        end
        by_key = @scenarios.to_h { [[_1.uri, _1.line], _1] }
        until (open = live.reject { _1[:done] }).empty?
          IO.select(open.map { _1[:reader] })&.first.to_a.each do |reader|
            worker = open.find { _1[:reader] == reader } #: Hash[Symbol, untyped]
            kind, *value = Marshal.load(reader)
            if kind == :line then @out.puts value.first
            elsif kind == :secret then RunSecrets.add(value[0].to_s, value[1].to_s)
            elsif kind == :teardown then process_teardown_failed(value.first)
            else
              scenario = by_key.fetch(value[0])
              @out.puts line_for.(scenario)
              value[2].each { @out.puts _1 }
              worker[:played] << scenario.uri
              ran.(scenario, value[1])
            end
          rescue EOFError
            reader.close
            ended = open.find { _1[:reader] == reader } #: Hash[Symbol, untyped]
            ended[:done] = true
            ended[:status] = Process.wait2(ended[:pid])[1]
          end
        end
        live.reject { _1[:status].success? }.flat_map { |worker| worker[:list].map(&:uri).uniq - worker[:played].to_a }
      end

      #: (Integer, Array[Scenario], Environment, Hash[Scenario, String], System, IO) -> Integer
      def play_as_worker(number, list, environment, roles, system, pipe)
        # @type ivar @out: WorkerOut
        @worker = number
        @out = WorkerOut.new(pipe)
        # A value a step here registers, or a redactFields field carries,
        # goes to the parent too: it writes the system's program.log, and
        # redacts it with its own list (RunSecrets). The value crosses the
        # pipe only, never a file.
        RunSecrets.listen { |name, value| Marshal.dump([:secret, name, value], pipe) }
        @records = nil
        @process_fixtures = FixtureCache.new
        @browser = browser_of(system)
        passed = true
        list.each do |scenario|
          execution = play(scenario, environment, roles[scenario], system)
          passed &&= execution[:json][:status] == "passed"
          Marshal.dump([:execution, [scenario.uri, scenario.line], execution, @out.take], pipe)
        end
        0
      rescue Exception => e # rubocop:disable Lint/RescueException
        passed = false
        Marshal.dump([:line, "worker #{number} stopped: #{e.class}: #{e.message}"], pipe) rescue nil
        1
      ensure
        @browser&.close
        # The parent reports these, so they reach the envelope's findings as
        # a serial run's do, not only stderr.
        Marshal.dump([:teardown, @process_fixtures&.teardown(passed ? "passed" : "failed") || []], pipe) rescue nil
        pipe.close
      end

      # A worker's progress: the line that a scenario starts goes to the
      # parent at once, and the scenario's other lines go with its
      # execution, so one scenario's lines are never split by another's.
      class WorkerOut
        # @rbs @pipe: IO
        # @rbs @held: Array[String]

        #: (IO) -> void
        def initialize(pipe)
          @pipe = pipe
          @held = []
        end

        #: (?String) -> void
        def puts(text = "")
          text = text.to_s
          text.start_with?("scenario start  ") ? Marshal.dump([:line, text], @pipe) : @held << text
        end

        #: () -> Array[String]
        def take = @held.slice!(0..) # steep:ignore
      end

      # A head control and a base cell stand where the behaviour is absent,
      # so a Then failing there the same way in each proof run is proof.
      #: (String, Array[Hash[Symbol, untyped]]) -> bool
      def proving?(role, runs)
        absent = @system == "base" || (@system == "head" && role == "control")
        absent && runs.size < Table.proof_runs && runs.all? { _1[:execution].first == :fail } && runs.map { _1[:execution] }.uniq.size == 1
      end

      # A cell is what one scenario's executions in one environment came to;
      # a cell whose first execution broke a claim names it and what it read.
      # Its conditions are the ones the row's tags name, as the environment
      # gives them.
      #: (Array[Hash[Symbol, untyped]], Environment, String, Scenario) -> Hash[Symbol, untyped]
      def cell(runs, environment, role, scenario)
        executions = runs.map { _1[:execution] }
        cell = Table.cell(executions)
        entry = { system: @system, environment: environment.name, role: role, conditions: Table.conditions_of(scenario.tags, environment.conditions),
                  outcome: cell[:outcome], line: cell[:line], runs: cell[:runs], reason: cell[:reason] }.compact
        if cell[:outcome] == "fail"
          entry[:claim] = executions.first[2]
          entry[:actuals] = runs.map { { value: _1[:actual] } }
        end
        entry
      end

      # run.json is the --json envelope as a file: the commit and systems the
      # run judged, the counts, each execution, and the verdict table.
      # `tree_cells` holds each row's base and old cells, by its scenario,
      # under `--base`; each row is judged with what changed since the base.
      #: (Array[Hash[Symbol, untyped]], Hash[Scenario, Array[Hash[Symbol, untyped]]], ?Hash[Scenario, Array[Hash[Symbol, untyped]]]) -> Hash[Symbol, untyped]
      def finish(executions, cells, tree_cells = {})
        # @type ivar @base: Base
        # @type ivar @walk: WalkFiles::Handle
        rows = @scenarios.map do |scenario|
          change = @base&.changes&.[](Criteria.key(scenario.uri, scenario.line))
          row_cells = cells[scenario] + tree_cells.fetch(scenario, [])
          verdict, reason = RunRecord.judge_row(row_cells, context_of(scenario, change, executions))
          row = { feature: scenario.uri, line: scenario.line, name: scenario.name, change: change&.dig(:change) }
          row[:renamed_from] = change[:renamed_from] if change&.dig(:renamed_from)
          row[:retagged] = true if change&.dig(:retagged)
          expects = Underneath.tags_of(scenario.tags)
          row.merge(conditions: Table.row_tags(scenario.tags), **(expects.empty? ? {} : { expects: expects }), cells: row_cells, verdict: verdict, reason: reason)
        end
        rows.sort_by! { [_1[:feature], _1[:line]] }
        rows.concat(removed_rows) if @base
        scenarios = executions.map { _1[:json] }
        systems = %w[head base old].flat_map do |system|
          environments = system == "old" ? (@base&.old_environments || @environments) : @environments
          environments.map(&:name).select { |name| system == "head" || rows.any? { |row| row[:cells].any? { _1[:system] == system && _1[:environment] == name } } }
                      .map { { system: system, environment: _1 } }
        end
        # An unproven or moved row has no failed execution to carry its
        # finding, so it gets one of its own, listed before the findings
        # set beside an execution's steps, as the TypeScript engine lists it.
        judged_rows = @base ? judged_findings(rows) : []
        # Judgments sit beside the verdicts, read after the table is built
        # and never folded into a row's verdict. A file that cannot be read
        # is a failed finding of its own, and its rows read as judged by
        # nothing.
        problems = [] #: Array[Hash[Symbol, untyped]]
        entries = {} #: Hash[String, Array[Hash[Symbol, untyped]]]
        entries_of = lambda do |feature|
          entries[feature] ||= begin
            read = JudgmentFile.read(@project, feature)
            if read[:problem]
              problems << { severity: "failed", code: "judgments-unread", file: JudgmentFile.of(feature),
                            message: "the judgments of #{feature} were not read: #{read[:problem]}, so its criteria read as judged by nothing",
                            fix: "repair #{JudgmentFile.of(feature)} by hand, or remove it and judge the criteria again with nuka judge" }
            end
            read[:entries] || []
          end
        end
        rows = Judgments.with_judgments(rows, scenarios, entries_of)
        # Under --base a reviewer reads which judgments the change added or
        # replaced, as the summary lists the mapping files that changed.
        warnings = [] #: Array[Hash[Symbol, untyped]]
        changed = @base && JudgmentFile.changed(@project, @base.commit)
        if @base && changed.nil?
          warnings << { severity: "warning", code: "judgments-not-compared", message: "the judgment files were not compared with the base: git did not answer" }
        end
        # And per row, which judgment the change brought: a row that stands
        # on a judgment the change made of its own output.
        if (base = @base) && changed
          at_base = {} #: Hash[String, Array[Hash[Symbol, untyped]]?]
          rows = Judgments.with_base_judgments(rows, lambda do |feature|
            at_base.fetch(feature) { at_base[feature] = JudgmentFile.at_commit(@project, base.commit, feature)&.dig(:entries) }
          end)
        end
        judged = Judgments.findings(rows, @id) + problems
        listed = lambda do |kind|
          @environments.filter_map do |e|
            entries = @listed_places.dig(e.name, kind) or next nil

            { environment: e.name, **(@listed_by[e.name] ? { service: @listed_by[e.name] } : {}), kind.to_sym => entries }
          end
        end
        flags = PlaceRows.flag_rows(scenarios, rows, listed.("flags"))
        # With no routes list read, a run has no routes at all, never one
        # that reads as nothing listed.
        routes = listed.("routes").then { _1.empty? ? nil : PlaceRows.route_rows(scenarios, rows, _1) }
        environments = @environments.map { environment_entry(_1) }
        table = { base: @base && { ref: @base.ref, commit: @base.commit }, mapping_changed: @base&.mapping&.dig(:changed),
                  mapping_changes: @base&.mapping_changes, **(changed ? { judgments_changed: changed } : {}),
                  systems: systems, rows: rows, left_out: @left_out, proof_runs: Table.proof_runs }
        paths, intent, intent_found = paths_and_intent(scenarios, table, environments)
        { run_id: @id, run_dir: File.join(".nukadoko/runs", @id), started_at: @started_at, finished_at: now, commit: @commit,
          environments: environments, systems: @system_entries, order: @order, **(@headed ? { headed: true } : {}),
          counts: RunRecord.counts(scenarios.reject { _1[:system] }, rows), scenarios: scenarios,
          table: table,
          **(flags.empty? ? {} : { flags: flags }),
          **(routes.nil? ? {} : { routes: routes }),
          **(paths.empty? ? {} : { paths: paths }),
          **(intent.nil? ? {} : { intent: intent }),
          failures: @warnings + warnings + executions.filter_map { _1[:failure] } + judged_rows + @judged_early.values + underneath_findings(scenarios) + undeclared_writes(scenarios) +
                    refused_commands(scenarios) + judged + intent_found + @incomplete +
                    # Last, as in the TypeScript engine. Read from the run's
                    # own scenario entries and the step records they cite,
                    # which are on disk by now, so the notes reach run.json
                    # in its one write. Head's executions only: a tree ran
                    # other code or other steps.
                    RepeatedPrefix.findings(@dir, scenarios.reject { _1[:system] }, @scenarios),
          # A criterion whose Then asks for a judgment holds only once one
          # cites what it read: the judgment column has a gate of its own.
          # A change that declares its intent opts into one more gate: a
          # difference it does not declare, or a row that did not happen.
          passed: @incomplete.empty? && rows.none? { Summary::RED.include?(_1[:verdict]) } && !Judgments.open?(rows) && problems.empty? &&
                  intent_found.none? { _1[:severity] == "failed" },
          **(@walk ? { walk: @walk.record } : {}),
          # Printed as they happened; a --json envelope lists them instead.
          teardown_warnings: scenarios.flat_map { FixtureCache.findings(_1[:teardown_errors] || []) { |text| text } } + @process_teardown }
      end

      # The cells a failure underneath made broke, and each tag that
      # accepts a failure that no longer happens.
      #: (Array[Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def underneath_findings(scenarios)
        name = ->(scenario) { label(scenario[:scenario], scenario[:environment]) }
        rerun = lambda do |scenario|
          criterion = @scenarios.find { _1.uri == scenario[:feature] && _1.line == scenario[:line] }
          environment = @environments.find { _1.name == scenario[:environment] }
          criterion && environment ? again(criterion, environment) : nil
        end
        Underneath.unexpected_findings(scenarios, label: name, rerun: rerun) + Underneath.unseen_notes(scenarios, label: name)
      end

      # A step that declares mutates: false and whose trace holds a write
      # the program committed to a table that holds state: one note per
      # step line of each scenario and environment, the first execution's
      # writes named, since the runs of --repeat would say it again. Only
      # head's executions: another tree's declarations are not the change.
      #: (Array[Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def undeclared_writes(scenarios)
        found = {} #: Hash[String, Hash[Symbol, untyped]]
        scenarios.each do |scenario|
          next if scenario[:system]

          (scenario[:steps] || []).each_with_index do |step, index|
            next unless step[:mutates] == false

            writes = @state_writes[step.dig(:observed, :events, :trace_id)]
            next if writes.nil? || writes.empty?

            line = step[:line] || scenario[:line]
            found["#{scenario[:feature]}:#{scenario[:line]}:#{scenario[:environment]}:#{index}"] ||= {
              severity: "note", code: "undeclared-write", file: scenario[:feature], line: line,
              message: "#{label(scenario[:scenario], scenario[:environment])}: the step at line #{line}, #{step[:step] || step[:text]}, declares mutates: false, " \
                       "and its trace holds writes the program committed to tables that hold state, #{Events::Counted.describe(writes)}",
              fix: Codes.fix("undeclared-write")
            }.compact
          end
        end
        found.values
      end

      # A system that declares stepsReach: "url" refused a command: one
      # finding per scenario and environment, naming every refused place of
      # it, since a suite that reaches for the command line in several steps
      # reads one line per scenario rather than one per call. It reads the
      # step records, not the error a step raised, so a step that rescued
      # the refusal and went on is reported too. Head's executions only: a
      # row of another tree carries a finding of its own.
      #: (Array[Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def refused_commands(scenarios)
        found = {} #: Hash[String, Hash[Symbol, untyped]]
        scenarios.each do |scenario|
          next if scenario[:system]

          key = "#{scenario[:feature]}:#{scenario[:line]}:#{scenario[:environment]}"
          next if found.key?(key)

          places = (scenario[:steps] || []).filter_map do |step|
            commands = (step.dig(:observed, :processes) || []).select { _1[:refused] }
            next if commands.empty?

            line = step[:line] || scenario[:line]
            [line, %(the step at line #{line}, "#{step[:text] || step[:step]}" (#{commands.map { _1[:command]&.first }.join(", ")}))]
          end
          next if places.empty?

          criterion = @scenarios.find { _1.uri == scenario[:feature] && _1.line == scenario[:line] }
          environment = @environments.find { _1.name == scenario[:environment] }
          found[key] = {
            severity: "failed", code: "command-refused", file: scenario[:feature], line: places.first.first,
            message: %(#{label(scenario[:scenario], scenario[:environment])}: environment "#{scenario[:environment]}" declares stepsReach: "url", ) +
                     "and Nukadoko.run_command was called, so nothing ran and the cell is broke: #{places.map(&:last).join("; ")}",
            fix: Codes.fix("command-refused"),
            do: criterion && environment ? again(criterion, environment) : nil
          }.compact
        end
        found.values
      end

      # A scenario's name, and its environment in a run over several.
      #: (String, String) -> String
      def label(name, environment) = @environments.size > 1 ? "#{name} (#{environment})" : name

      # What `--base` knows of one row: its change, whether it carries
      # @held, whether the mapping changed, whether its tags or its name or
      # file changed, and whether its passing executions judged no claim in
      # Then position.
      #: (Scenario, Hash[Symbol, untyped]?, Array[Hash[Symbol, untyped]]) -> Hash[Symbol, untyped]?
      def context_of(scenario, change, executions)
        # @type ivar @base: Base
        return nil unless change

        no_claim = Run.then_judged_by(scenario, executions)
        { change: change[:change], held: scenario.tags.include?(Criteria::HELD), mapping_changed: @base.mapping[:changed],
          retagged: change[:retagged] == true, renamed: !change[:renamed_from].nil?, then_judges_no_claim: no_claim }
      end

      # sources.json: the feature text this run parsed its scenarios from,
      # so `nuka report` renders the scenarios as they ran, long after the
      # files moved on. The project name rides along: it is part of an
      # Allure result's full name, and a copied run directory has no
      # package.json beside it.
      #: () -> void
      def write_sources
        package = File.join(@project, "package.json")
        name = begin
          (JSON.parse(File.read(package))["name"] if File.file?(package))
        rescue JSON::ParserError
          nil
        end
        features = @scenarios.map(&:uri).uniq.filter_map do |uri|
          file = File.join(@project, uri)
          { path: uri, source: File.read(file, encoding: "UTF-8") } if File.file?(file)
        end
        document = { schema_version: 1, project: name.is_a?(String) ? name : nil, features: features }
        File.write(File.join(@dir, "sources.json"), "#{JSON.pretty_generate(document)}\n")
      end

      # Why head's passing required executions of a row judged no claim in
      # Then position, from the first that says: `nothing`, or `judgment`
      # when its only claims there are judged-as claims.
      #: (Scenario, Array[Hash[Symbol, untyped]]) -> String?
      def self.then_judged_by(scenario, executions)
        executions.lazy.map { _1[:json] }.filter_map do |json|
          json[:judged_by] if json[:feature] == scenario.uri && json[:line] == scenario.line && !json[:system] && json[:role] == "required" && json[:status] == "passed"
        end.first
      end

      #: () -> Array[Hash[Symbol, untyped]]
      def removed_rows
        # @type ivar @base: Base
        @base.removed.sort_by { [_1.feature, _1.line] }.map do |criterion|
          { feature: criterion.feature, line: criterion.line, name: criterion.name, change: "removed",
            conditions: Table.row_tags(criterion.tags), cells: [], verdict: "removed",
            reason: "the base holds this criterion, and head no longer does", lines: criterion.lines }
        end
      end

      # A finding for each unproven and moved row, which has no failed
      # execution to carry one, with the command that judges it again
      # against the commit the run compared with.
      #: (Array[Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def judged_findings(rows)
        # @type ivar @base: Base
        rows.filter_map do |row|
          next unless %w[unproven moved].include?(row[:verdict])

          command = ["nuka", "run", "#{row[:feature]}:#{row[:line]}", "--base", @base.commit, *@env_flags].map { Selection.shell_word(_1) }.join(" ")
          { severity: "failed", code: row[:verdict] == "unproven" ? "criterion-unproven" : "criterion-moved", file: row[:feature], line: row[:line],
            message: %(Scenario "#{row[:name]}" is #{row[:verdict]}: it #{row[:reason]}), do: command }
        end
      end

      #: (Environment) -> Hash[Symbol, untyped]
      def environment_entry(environment)
        version = @target_versions[environment.name]
        { name: environment.name, conditions: environment.conditions.empty? ? nil : environment.conditions }.compact
          .merge(target_version: version && redact(version), base_url: @base_urls[environment.name])
      end

      # The environment's version function, under ten seconds: its answer
      # goes into run.json and every record of the environment as
      # target_version, and a probe that fails is a warning, never a reason
      # the run fails.
      #: (Environment) -> void
      def probe_version(environment)
        # @type var probe: untyped
        probe = @program.version(environment.name)
        return unless probe

        answer = Timeout.timeout(10, Timeout::Error, "version probe timed out after 10000ms") { probe.call }
        raise TypeError, "version probe must resolve to a string, got #{answer.nil? ? "undefined" : answer.class.name.downcase}" unless answer.is_a?(String)

        @target_versions[environment.name] = answer
      rescue StandardError => e
        @warnings << { severity: "warning", code: "version-probe-failed", message: redact(%(version probe for environment "#{environment.name}" failed: #{e.message})) }
      end

      # The line before a scenario's execution, numbered across the run, in
      # the TypeScript engine's words so a log reads the same from either.
      #: (String, Integer, String, String) -> String
      def boundary(uri, line, name, role)
        @played += 1
        "scenario #{@played}/#{@to_play}  #{uri}:#{line}  #{name}#{role == "control" ? "  (control)" : ""}"
      end

      # The line before a control runs again for proof: which run of its cell
      # this is, of how many --proof-runs asks.
      #: (String, Integer, String, String, Integer) -> String
      def proof_boundary(uri, line, name, environment, run)
        "proof run #{run}/#{Table.proof_runs}  #{uri}:#{line}  #{name}  (control in #{environment})"
      end

      # Why a step failed, one line each: its error's first line, each step
      # it read from whose program exited nonzero, and where its record is.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def step_failure(record)
        lines = [Summary.first_error_line(record[:error].to_s)]
        Summary.exited_producers(record[:used]).each { |step, code, output| lines << "used    #{step}  exit #{code}  #{output}" }
        lines << "record  #{File.join(".nukadoko", "runs", @id, "steps", record[:step_record_id])}" if record[:step_record_id]
        lines
      end

      # Where a scenario's run starts again: its line, and its environment
      # unless that is the only one a run without --env would start.
      # In a shuffled order what ran before a scenario is part of what it
      # met, so the line names those scenarios, then it, with the order and
      # the run's --env flags. Under --repeat no one part of the order ran
      # before it, so the line is the run's own targets and flags.
      #: (Scenario, Environment) -> String
      def again(scenario, environment)
        if @order[:kind] == "file"
          env = @environments.map(&:name) == ["default"] ? "" : " --env #{environment.name}"
          return "nuka run #{scenario.uri}:#{scenario.line}#{env}"
        end

        # Under --concurrency, what ran before it ran in other workers too.
        # @type var words: Array[String]
        words = if @repeat > 1 || @concurrency > 1
                  [*@rerun[:targets], *@rerun[:tags], *Order.flags(@order), *(["--repeat", @repeat.to_s] if @repeat > 1),
                   *(["--concurrency", @concurrency.to_s] if @concurrency > 1), *@env_flags]
                else [*Order.replay_targets(@scenarios, @rerun[:whole_files], scenario), *Order.flags(@order), *@env_flags]
                end
        ["nuka", "run", *words].map { Selection.shell_word(_1) }.join(" ")
      end

      #: (Scenario, Environment, String, System) -> Hash[Symbol, untyped]
      def play(scenario, environment, role, system)
        # @type ivar @scratch: Scratch
        # @type ivar @scenario_fixtures: FixtureCache
        # @type ivar @browser: Browser
        # The numbered line is the caller's: a worker's goes out with its
        # execution, numbered by the parent.
        @out.puts "scenario start  worker #{@worker}  #{scenario.uri}:#{scenario.line}  #{scenario.name}" if @worker
        started_at = now
        results = []
        stopped = nil #: Array[untyped]?
        @scratch = Scratch.new(@project)
        # Each step that passed in this scenario, its latest line, for a files key.
        ran = {} #: Hash[untyped, Hash[Symbol, untyped]]
        @files_source = ->(key, entry) { scenario_files_source(ran, key, entry) }
        @events_source = ->(key, entry) { scenario_events_source(ran, key, entry) }
        @events_producers = {}
        @ran = ran
        @scenario_fixtures = FixtureCache.new
        scenario_record_id = new_id("scn")
        @step_file = lambda do |record|
          RunRecord.step_file(record, environment: environment.name, system_name: @program.file? ? environment.name : nil, run_id: @id, target_version: @target_versions[environment.name],
                                      scenario_record_id: scenario_record_id, evidence_dir: File.join(".nukadoko", "runs", @id, "steps", record[:step_record_id]))
        end
        # Where a person stopped the walk, as run.json's `stopped` says it.
        walk_stopped = nil #: Hash[Symbol, untyped]?
        @walk&.begin({ run_id: @id, run_dir: File.join(".nukadoko", "runs", @id),
                       scenario: { feature: scenario.uri, line: scenario.line, name: scenario.name, environment: environment.name },
                       system: system.primary_service.base_url ? { url: system.primary_service.base_url } : nil })
        # A line the steps before it can only reach without a state it
        # requires fails the scenario before any step runs, --no-check
        # included, as nuka check reports it: each such line carries its
        # message and every other line is skipped.
        refusals = States.refusals(@steps, scenario)
        # A scenario of a suite that came in through the compat door gets a
        # World of its own, which its hooks and compat steps share.
        hooks = [] #: Array[Hash[Symbol, untyped]]
        compat = (Compat::Scenario.new(scenario.name, scenario.tags, "#{scenario.uri}:#{scenario.line}") if Compat.steps.any? || Compat.hooks.any?)
        @compat_world = compat ? Compat.new_world : nil
        @compat_tags = scenario.tags
        hook_failed = compat && !compat_hooks(:before, hooks, [compat])
        records = scenario.steps.each_with_index.map do |line, index|
          began = Process.clock_gettime(Process::CLOCK_MONOTONIC)
          record = if refusals.any?
                     if (messages = refusals[index])
                       { status: "failed", outcome: :broke, step_record_id: nil, step: Engine.matches(@steps, line.text).first&.first&.step_name, error: messages.join("; "), refused: true }
                     else skipped(line)
                     end
                   elsif stopped || walk_stopped || hook_failed then skipped(line)
                   else play_step(line, results, system)
                   end
          stopped ||= [record[:outcome], line.line, record[:claim], record[:broken_actual]] if record[:status] == "failed"
          # AfterStep runs after each step that began, and its failure
          # stops the scenario as the step's own would.
          if compat && record[:step_record_id] && record[:status] != "skipped"
            result = Compat::StepResult.new(status: record[:status].to_sym, exception: nil)
            unless compat_hooks(:after_step, hooks, [result, line], step_index: index)
              stopped ||= [:broke, scenario.line, "an AfterStep hook failed after the step at line #{line.line} passed"]
            end
          end
          seconds = format("%.1f", Process.clock_gettime(Process::CLOCK_MONOTONIC) - began)
          @out.puts "  step #{index + 1}/#{scenario.steps.size}  #{record[:status]}  #{seconds}s  #{line.text}"
          step_failure(record).each { @out.puts "      #{_1}" } if record[:status] == "failed"
          # A step with a written record ran, so a walk pauses after it.
          if @walk && record[:step_record_id] && record[:status] != "skipped"
            remaining = stopped ? 0 : scenario.steps.size - index - 1
            answer = pause(record, line, index + 1, scenario.steps.size, remaining)
            walk_stopped = { after_step: index + 1, line: line.line } if answer == "stop" && remaining.positive?
          end
          record
        end
        if compat
          compat.status = stopped || hook_failed ? :failed : :passed
          unless compat_hooks(:after, hooks, [compat])
            stopped ||= [:broke, scenario.line, walk_stopped ? "an After hook failed after the walk was stopped" : "an After hook failed after its steps passed"] unless hook_failed
          end
          stopped ||= [:broke, scenario.line, "a Before hook failed before its steps ran"] if hook_failed
        end
        @compat_world = nil
        browser = @browser.scenario_browser
        final = @browser.end_scenario(File.join(@dir, "scenarios", scenario_record_id))
        teardown_errors = @scenario_fixtures.teardown(stopped || walk_stopped ? "failed" : "passed")
        FixtureCache.warnings(teardown_errors) { redact(_1) }.each { @out.puts _1 }
        @scratch.remove_all
        execution = if stopped then stopped[0, 3].to_a.compact
                    elsif walk_stopped then [:stopped, walk_stopped[:line]]
                    else [:pass]
                    end
        failed = records.find { _1[:status] == "failed" }
        # A hook that failed with every step passed or skipped is the
        # failure the scenario reports, by its message's first line.
        hook_failure = hooks.find { _1[:status] == "failed" }
        failed ||= { error: hook_failure[:error][:message].lines.first.to_s.chomp } if hook_failure
        status = if stopped then "failed"
                 elsif walk_stopped then "stopped"
                 else "passed"
                 end
        json = { scenario_record_id: scenario_record_id, feature: scenario.uri, line: scenario.line, scenario: scenario.name,
                 environment: environment.name, status: status, **(walk_stopped && !stopped ? { stopped: walk_stopped } : {}),
                 started_at: started_at, finished_at: now, **(browser ? { browser: browser } : {}),
                 steps: scenario.steps.zip(records).map { |line, record| step_entry(line, record) }, hooks: hooks } #: Hash[Symbol, untyped]
        json[:evidence] = { dir: File.join("scenarios", scenario_record_id), screenshots: final } if final.any?
        json[:teardown_errors] = redact(teardown_errors) if teardown_errors.any?
        json[:do] = again(scenario, environment) if (failed || status == "stopped") && role != "control"
        expects = Underneath.tags_of(scenario.tags)
        json[:expects] = expects if expects.any?
        json[:claims] = RunRecord.claim_counts(records)
        # A scenario in which no claim on a Then line was judged says so,
        # since a pass there shows only that nothing raised. A Then whose
        # only claims a reader judges compared nothing: its judgment is
        # what decides it.
        then_claims = scenario.steps.zip(records).select { |line, _| line_kind(line) == :then }.flat_map { _2[:claim_records] || [] }
        unless then_claims.any? { !%w[unobserved for-judgment].include?(_1[:outcome]) }
          # A compat step in Then position may have judged by raising.
          compat_then = scenario.steps.zip(records).any? { |line, record| line_kind(line) == :then && @steps.any? { _1.step_name == record[:step] && Vocabulary.compat?(_1) } }
          json[:judged_by] = if then_claims.any? { _1[:outcome] == "for-judgment" } then "judgment"
                             elsif compat_then then "compat"
                             else "nothing"
                             end
        end
        json[:role] = role
        failure = if failed && role != "control"
                    { severity: "failed", code: "scenario-failed", file: scenario.uri, line: scenario.line,
                      message: "#{scenario.name}: #{failed[:error]}", do: json[:do] }
                  elsif (where = walk_stopped) && status == "stopped" && role != "control"
                    at = where[:line] ? " (line #{where[:line]})" : ""
                    { severity: "failed", code: "walk-stopped", file: scenario.uri, line: scenario.line,
                      message: "#{scenario.name}: the walk was stopped after step #{where[:after_step]}#{at} with nuka step stop, so the steps after it did not run; it did not fail, and the run exits 1 since nothing shows it holds",
                      do: json[:do] }
                  end
        { execution: refused_command(json) || demoted(execution, json), actual: stopped && stopped[3], json: json, failure: failure }
      end

      # A system that declares stepsReach: "url" refused a command the
      # execution tried to run. Whatever the execution came to, nothing it
      # did reached the program the way the system says it must, and a step
      # that rescued the refusal would otherwise pass, so its cell is broke.
      #: (Hash[Symbol, untyped]) -> Array[untyped]?
      def refused_command(json)
        step = (json[:steps] || []).find { |entry| (entry.dig(:observed, :processes) || []).any? { _1[:refused] } }
        return nil unless step

        line = step[:line] || json[:line]
        [:broke, line, %(the step at line #{line} was refused a command: the environment declares stepsReach: "url")]
      end

      # What a pass comes to once a failure underneath it that no tag of its
      # scenario accepts is known: broke, at that failure's step. Claims
      # that held over a program that failed underneath them prove nothing
      # about the criterion.
      #: (Array[untyped], Hash[Symbol, untyped]) -> Array[untyped]
      def demoted(execution, json)
        return execution unless execution == [:pass]

        failure = Underneath.demoting(json)
        failure ? [:broke, failure[:line], Underneath.reason(failure)] : execution
      end

      # Runs a compat hook kind on the scenario's World, each that its tags
      # select, and adds an entry for each to `hooks`. Before stops at the
      # first that fails, since nothing is left to prepare into; After runs
      # in reverse order, as teardown unwinds setup. False when one failed.
      #: (Symbol, Array[Hash[Symbol, untyped]], Array[untyped], ?step_index: Integer?) -> bool
      def compat_hooks(type, hooks, given, step_index: nil)
        # @type ivar @compat_world: Compat::WorldMethods & Object
        # @type ivar @compat_tags: Array[String]
        chosen = Compat.hooks_of(type)
        chosen = chosen.reverse if type == :after
        ok = true
        chosen.each do |hook|
          entry = { type: type.to_s, **(step_index ? { step_index: step_index } : {}), status: "passed" } #: Hash[Symbol, untyped]
          title = hook.name && !hook.name.empty? ? hook.name : { before: "Before", after: "After", after_step: "AfterStep hook (step #{step_index.to_i + 1})" }.fetch(type)
          begin
            next unless Compat.applies?(hook, @compat_tags)

            Reach.at("in #{title}") { @compat_world.instance_exec(*given, &hook.block) }
          rescue Compat::Pending
            entry.merge!(status: "failed", error: { message: %(Hook "#{title}" called pending, which nukadoko does not interpret as pending or skipped (unlike cucumber-ruby). See docs/ruby/reference.md "Compat steps"), kind: "unsupported" })
          rescue Compat::Unsupported => e
            entry.merge!(status: "failed", error: { message: redact(e.message), kind: "unsupported" })
          rescue StandardError => e
            entry.merge!(status: "failed", error: { message: redact(e.message), kind: "step_error" })
          end
          entry[:name] = hook.name if hook.name && !hook.name.empty?
          hooks << entry
          next if entry[:status] == "passed"

          ok = false
          break if type == :before
        end
        ok
      end

      # The pause after the step that ran `number`th, under --step. Before
      # the walk waits, the open page's traffic moves to the pause's own
      # directory: a page that polls while the person reads is not the
      # step's work, and the step's record is already written. After a
      # failure nothing runs on `next` either, so nothing remains and a
      # `stop` there stops nothing.
      #: (Hash[Symbol, untyped], PickleStep, Integer, Integer, Integer) -> String?
      def pause(record, line, number, of, remaining)
        # @type ivar @browser: Browser
        # @type ivar @walk: WalkFiles::Handle
        facts = { step: number, of: of, line: line.line, text: line.text, step_name: record[:step], status: record[:status] == "passed" ? "passed" : "failed",
                  step_record_id: record[:step_record_id], record: "steps/#{record[:step_record_id]}",
                  **(record[:error] ? { failure: { by: "step", message: record[:error] } } : {}), remaining: remaining }
        @walk.pause_after(facts) { |dir, recorded_as| @browser.hold(dir, recorded_as) }
      ensure
        @browser&.release
      end

      # One step as run.json's scenarios[].steps[] holds it.
      #: (PickleStep, Hash[Symbol, untyped]) -> Hash[Symbol, untyped]
      def step_entry(line, record)
        # A line no step matches is `undefined`, and one more than one step
        # matches is `ambiguous`, as cucumber names them, so a messages
        # stream says the same of it as the TypeScript engine's.
        entry = { line: line.line, text: line.text, step: record[:step], status: record[:never_began] || record[:status],
                  step_record_id: record[:step_record_id], record: record[:step_record_id] && "steps/#{record[:step_record_id]}" }
        return entry if record[:status] == "skipped"

        entry[:mutates] = record[:mutates]
        processes = record[:processes]
        # run.json keeps the record's observed without file content, so it stays small.
        entry[:observed] = { processes: processes&.any? ? processes : nil, http: record[:http_count]&.positive? ? record[:http_count] : nil,
                             **(record[:page_http_count] ? { page_http: record[:page_http_count] } : {}),
                             files: record[:files]&.map { _1.except(:content) }, unmeasured: [],
                             **(record[:mcp_count] ? { mcp: record[:mcp_count] } : {}),
                             **(record.key?(:program_log) ? { program_log: record[:program_log] } : {}),
                             **(record.key?(:events) ? { events: record[:events] } : {}) }
        # A refused line never began, so its error has no kind, as the
        # TypeScript engine writes it.
        entry[:error] = record[:refused] ? { kind: nil, message: record[:error] } : { kind: record[:error_kind], message: record[:error] }.compact if record[:error]
        # Only a failed step names what it read: a reader then sees the value it broke on.
        entry[:used] = record[:used] if record[:used]&.any? && record[:status] == "failed"
        if record[:claim_records]
          # A judgment cites a judged-as value by the digest of the whole value.
          entry[:claims] = record[:claim_records].map do |claim|
            claim[:outcome] == "for-judgment" && claim.key?(:actual) && !claim[:each] ? { **claim, value_digest: Judgments.value_digest(claim[:actual]) } : claim
          end
          entry[:observation] = record[:observation] || "observed"
          entry.merge!(RunRecord.poll_fields(record).except(:readings), **RunRecord.read_fields(record, File.join("steps", record[:step_record_id].to_s)))
        end
        entry[:underneath] = record[:underneath] if record[:underneath]
        entry
      end

      #: (PickleStep) -> Hash[Symbol, untyped]
      def skipped(line)
        { step: Engine.matches(@steps, line.text).first&.first&.step_name, status: "skipped", step_record_id: nil }
      end

      #: (PickleStep, Array[untyped], System) -> Hash[Symbol, untyped]
      def play_step(line, results, system)
        # @type ivar @ran: Hash[untyped, Hash[Symbol, untyped]]
        matched = Engine.matches(@steps, line.text)
        step, captures = matched.first
        unless step
          return { status: "failed", outcome: :broke, step_record_id: nil, error_kind: "step_error", error: %(No step definition matches "#{line.text}"), never_began: "undefined" }
        end
        # Under --no-check nothing refused the line before it ran, and
        # running the first match would pass a line the author meant for
        # another step.
        names = matched.map { _1.first.step_name }.uniq.sort
        if names.size > 1
          return { status: "failed", outcome: :broke, step_record_id: nil, error_kind: "step_error",
                   error: %("#{line.text}" matches more than one step: #{names.join(", ")}), never_began: "ambiguous" }
        end

        if (refused = read_only_refusal(step))
          return { status: "failed", outcome: :broke, step_record_id: nil, step: step.step_name, error: refused }
        end

        id = new_id("step")
        dir = File.join(@dir, "steps", id)
        record = { step_record_id: id, step: step.step_name, text: line.text, started_at: Time.now.utc.iso8601(3) }
        origins = {}
        drops = {}
        execute(step, record, dir, system, then_line: line_kind(line) == :then, at_line: line.line, results: results, origins: origins, drops: drops) do
          # A compat step takes its matched values in order, then the line's
          # table or docstring, as cucumber-ruby passes them.
          compat = step #: untyped
          next [compat.values(captures, @compat_world) + [line.table ? Compat::DataTable.new(line.table) : line.doc_string].compact, {}] if Vocabulary.compat?(step)

          args = bind_args(step, captures, line, results, origins, record, drops)
          [args, (step.patterns.lazy.filter_map { Pattern.new(_1).texts(line.text) }.first || {}).merge(attachment_texts(step, captures, line))]
        end
        @ran[step] = { step: step.step_name, line: line.line, record: record } if @ran && record[:status] == "passed"
        record
      end

      # The step a files key reads the changed paths of: the one of its
      # `of` steps that passed on an earlier line, as nuka check reports a
      # line where none or two did (files-producer-missing,
      # files-producer-ambiguous); under --no-check the claim is unjudged.
      #: (Hash[untyped, Hash[Symbol, untyped]], String, Hash[untyped, untyped]) -> Hash[Symbol, untyped]
      def scenario_files_source(ran, key, entry)
        candidates = ChangedFiles.producers(entry)
        names = candidates.map(&:step_name)
        present = candidates.filter_map { ran[_1] }
        of = names.join(" or ")
        if present.empty?
          return { of: of, unchosen: "files.#{key}.of names #{names.map { %("#{_1}") }.join(" or ")}, and no earlier line in this scenario ran it, so there is no list of the files it changed" }
        end
        if present.size > 1
          return { of: of, unchosen: "files.#{key}.of names #{present.map { %("#{_1[:step]}") }.join(" and ")}, and each ran earlier in this scenario, so the step cannot choose whose files to read" }
        end

        found = present.first
        { of: "#{found[:step]}@#{found[:line]}", record: { step_record_id: found[:record][:step_record_id], processes: found[:record][:processes] } }
      end

      # Each files key of a claim step: the list read from its producer's
      # record, or why there is none.
      #: (singleton(Step)) -> Hash[String, Hash[Symbol, untyped]]
      def files_sides(step)
        # @type ivar @files_source: ^(String, untyped) -> Hash[Symbol, untyped]
        step.files.to_h do |key, entry|
          source = @files_source ? @files_source.(key, entry) : { of: "files.#{key}.of", unchosen: "nukadoko was given no step whose files this key reads" }
          [key, ChangedFiles.side(entry, source)]
        end
      end

      # The step an events key counts the execution events of, chosen as a
      # files key's producer is (events-producer-missing,
      # events-producer-ambiguous); under --no-check the claim is unjudged.
      #: (Hash[untyped, Hash[Symbol, untyped]], String, Hash[untyped, untyped]) -> Hash[Symbol, untyped]
      def scenario_events_source(ran, key, entry)
        names = ChangedFiles.producers(entry).map(&:step_name)
        present = ChangedFiles.producers(entry).filter_map { ran[_1] }
        of = names.join(" or ")
        return { of: of, producer: { source: "unread", of: nil, gap: "producer-not-run" } } if present.empty?
        if present.size > 1
          return { of: of, unchosen: "events.#{key}.of names #{present.map { %("#{_1[:step]}") }.join(" and ")}, and each ran earlier in this scenario, so the step cannot choose whose events to count" }
        end

        found = present.first
        record = found[:record]
        # A step with no events trace is read by its record id, which names
        # no trace: the producer then says why there is nothing to read.
        producer = events_producer({ step_record_id: record[:step_record_id], step: found[:step], line: found[:line] }, record.dig(:events, :trace_id) || record[:step_record_id])
        { of: "#{found[:step]}@#{found[:line] || record[:step_record_id]}", producer: producer }
      end

      # One producer per trace, so the keys that read it share one reading.
      #: (Hash[Symbol, untyped], String) -> Hash[Symbol, untyped]
      def events_producer(of, trace_id)
        # @type ivar @events: Events::Reader
        # @type ivar @events_producers: Hash[String, Hash[Symbol, untyped]]
        @events_producers ||= {}
        @events_producers[trace_id] ||=
          if @events.nil?
            # A system nukadoko serves has a log; one whose program names no
            # {events} has no events file to read.
            { source: "unread", of: of, gap: @primary_logged ? "inlet-unnamed" : "system-unread" }
          elsif (start = @events.producer(trace_id))
            { source: "live", of: of, start: start, files: @events.systems }
          else { source: "unread", of: of, gap: "producer-not-run" }
          end
      end

      # How long a claim step waits for the events it reads to be whole
      # when it names no timeout.
      EVENTS_WAIT_MS = 10_000

      # Each events key of a claim step: the reading of its producer's
      # events, or why there is none. The step waits for the readings
      # before it observes, so the steps between the producer and the
      # claim run where they ran. `record[:events_read]` gets each reading.
      #: (singleton(Step), Hash[untyped, untyped], Hash[Symbol, untyped], String) -> Hash[String, Hash[Symbol, untyped]]
      def events_sides(step, args, record, dir)
        # @type ivar @events_source: ^(String, untyped) -> Hash[Symbol, untyped]
        # @type var args: untyped
        return {} if step.events.empty?

        values = args.is_a?(Hash) ? args.transform_keys(&:to_s) : {}
        # @type var plans: Array[Hash[Symbol, untyped]]
        plans = step.events.map do |key, entry|
          # @type var source: Hash[Symbol, untyped]
          # @type var count: untyped
          source = @events_source ? @events_source.(key, entry) : { of: "events.#{key}.of", producer: { source: "unread", of: nil, gap: "producer-not-run" } }
          count = Events::Selection.normalize(entry[:count] || entry["count"])
          resolved = Events::Selection.resolve(count, ->(name) { values[name] }, "events.#{key}.count")
          service = entry[:service] || entry["service"]
          where = service ? " in service #{service}" : ""
          { key: key, source: source, resolved: resolved, service: service,
            label: "events:#{source[:of]} count #{Events::Selection.describe(resolved[:selection] || count)}#{where}" }
        end
        wait = step.timeout || [EVENTS_WAIT_MS, Nukadoko.config_options.fetch(:stepTimeout, EVENTS_WAIT_MS)].min
        requests = plans.filter_map do |plan|
          next unless plan[:resolved][:selection] && plan[:source][:producer]

          { key: plan[:key], producer: plan[:source][:producer], selection: plan[:resolved][:selection], **(plan[:service] ? { service: plan[:service] } : {}) }
        end
        read = {} #: Hash[String, Hash[Symbol, untyped]]
        failure = "nukadoko read no execution events for this key"
        begin
          read = Events.read(requests, Events.clock + (Float(wait) / 1000), dir, secrets, @system_tables) if requests.any?
        rescue StandardError => e
          failure = "nukadoko could not read the execution events: #{e.message}"
        end
        record[:events_read] = read if read.any?
        plans.to_h do |plan|
          label = plan[:label]
          next [plan[:key], { label: label, broken: plan[:resolved][:problems].join("; ") }] if plan[:resolved][:problems]
          next [plan[:key], { label: label, unjudged: plan[:source][:unchosen] }] if plan[:source][:unchosen]

          found = read[plan[:key]]
          next [plan[:key], { label: label, unjudged: failure }] unless found

          [plan[:key], { label: label, of: plan[:source][:of], reading: found.slice(:range, :whole, :open, :maybe), counted: found[:counted], **found.slice(:left_out) }]
        end
      end

      # A step that declares it mutates does not run in a read-only
      # environment: the declaration is trusted, not checked against what
      # the step does.
      #: (singleton(Step)) -> String?
      def read_only_refusal(step)
        name = @environment&.name
        return nil unless name && step.mutating? && @program.policy(name) == "read-only"

        %(Step "#{step.step_name}" mutates state but environment "#{name}" has policy "read-only")
      end

      public

      # One step alone, as `nuka do` runs it: its args given on the command
      # line or by earlier records (`origins` says which), in a system
      # started for this one execution, its evidence in this run's
      # directory, which is the record's own.
      #: (singleton(Step), Hash[String, untyped], Hash[String, String], Hash[String, String], Environment, ?(^(String, untyped) -> Hash[Symbol, untyped])?, ?(^(String, untyped) -> Hash[Symbol, untyped])?, ?Hash[String, Hash[Symbol, untyped]]) -> Hash[Symbol, untyped]
      def do_step(step, args, origins, texts, environment, files_source = nil, events_source = nil, drops = {})
        # @type ivar @program_logs: Hash[String, Trace::Log?]
        # @type ivar @events: Events::Reader
        @files_source = files_source
        @events_source = events_source
        @events_producers = {}
        @ran = nil
        FileUtils.mkdir_p(@dir)
        read_env(environment)
        @environment = environment
        probe_version(environment)
        # The system's own files go in a directory beside the record's.
        system_dir = File.join(@dir, "system")
        FileUtils.mkdir_p(system_dir)
        # Its tables list is read only for a step that counts execution events.
        system = @program.start(environment, system_dir, @project, secrets: secrets, tables: step.events.any?, progress: $stderr, env_vars: @env_vars || {})
        # One step of a system is held to its rule as a whole pass is.
        release_reach = Reach.declare(system.steps_reach, environment.name)
        @system_tables = system.services.to_h { [_1.name, _1.tables] }
        warn_do_lists_unread(system)
        @secrets = secrets.with(system.secrets)
        @program_logs = system.program_logs
        @primary_logged = !@program_logs[system.primary].nil?
        @events = events_reader(system)
        @scratch = Scratch.new(@project)
        @scenario_fixtures = FixtureCache.new
        @process_fixtures = FixtureCache.new
        @browser = browser_of(system)
        record = { step_record_id: @id, step: step.step_name, started_at: now }
        version = @target_versions[environment.name]
        execute(step, record, @dir, system, then_line: true, at_line: nil, results: [], origins: origins, drops: drops) { [args, texts] }
        record[:target_version] = version if version
        record
      ensure
        # The step's own lines still on their way land beside its record
        # when the system stops, where a later --use reads them, so the stop
        # waits for them first: no later step's timing can change here.
        own = record&.dig(:events)
        Events.settle(@events, @events.producer(own[:trace_id]), Events.clock + (EVENTS_WAIT_MS / 1000.0)) if @events && own && !own[:whole]
        @browser&.close
        outcome = record&.dig(:status) == "passed" ? "passed" : "failed"
        # @type var errors: Array[{ fixture: String, message: String }]
        errors = [*@scenario_fixtures&.teardown(outcome), *@process_fixtures&.teardown(outcome)]
        FixtureCache.warnings(errors) { redact(_1) }.each { $stderr.puts _1 }
        @scratch&.remove_all
        system&.stop
        # The record is written after this stop, so it names its own late
        # lines: the step's lines of each service's log that came after its
        # slice read, which a note on stderr then names.
        if (log_slice = record&.dig(:program_log))
          (@program_logs || {}).each do |name, log|
            next unless log

            found = log.late({ log_slice[:trace_id] => [log_slice[:services][name]&.dig(:lines) || 0, @dir] })
            late = found[:late][log_slice[:trace_id]]
            (record[:program_log_late] ||= {})[name] = late if late
          end
        end
        if system && record&.dig(:events) && (reader = events_reader(system))
          inlets = system.services.select { _1.pid && _1.events_path }
          copies = inlets.to_h { [_1.name, File.join(@dir, "system", _1.name, Events::SYSTEM_FILE)] }
          lines = (record[:events][:services] || {}).to_h { |service, own| [service.to_s, own&.dig(:lines) || 0] }
          found = reader.collect(copies, { record[:events][:trace_id] => [lines, @dir] })
          late = found[:late].values.first
          record[:events_late] = late if late
        end
        system&.remove_events
        release_reach&.call
      end

      # What `nuka do` writes its stdout and its record through.
      #: [T] (T) -> T
      def redact(value) = secrets.redact(value)

      # The step's own files under `dir`, redacted with what the run
      # registered while it ran (WrittenFiles).
      #: (String) -> void
      def redact_written(dir) = WrittenFiles.redact(dir, secrets)

      private

      # A value as a record stores it: JSON has no NaN or Infinity, and
      # JavaScript writes either as null, so an arg a {float} read as "-"
      # reaches the record the TypeScript engine writes.
      #: [T] (T) -> T
      def stored(value) # steep:ignore
        # @type var value: untyped
        case value
        when Float then value.finite? ? value : nil
        when Hash then value.transform_values { stored(_1) }
        when Array then value.map { stored(_1) }
        else value
        end
      end

      # stepTimeout's default: long enough for any step that is working, short
      # enough that one that never returns does not hold the run all day.
      DEFAULT_STEP_TIMEOUT_MS = 1_200_000

      # A step past its deadline fails as timed out, naming the knob that set it.
      class StepTimeout < StandardError; end

      #: (singleton(Step)) -> Integer
      def step_timeout_ms(step) = step.timeout || Nukadoko.config_options.fetch(:stepTimeout, DEFAULT_STEP_TIMEOUT_MS)

      # Runs the step's body under its own timeout, or the config's
      # stepTimeout. Ruby's Timeout stops the body where it is, which the
      # TypeScript engine cannot do; either way the step is failed and the
      # scenario moves on.
      #: [T] (singleton(Step), Hash[Symbol, untyped]) { (Numeric) -> T } -> T
      def within_deadline(step, record, &)
        ms = step_timeout_ms(step)
        where = step.timeout ? "the step's own timeout" : "stepTimeout in nukadoko.config.rb; raise it, or give this step its own timeout"
        Timeout.timeout(ms / 1000.0, StepTimeout, %(Step "#{step.step_name}" timed out after #{ms}ms (#{where})), &)
      rescue StepTimeout
        record[:error_kind] = "timeout"
        raise
      end

      # Runs one step whose args the block binds, and writes its record and
      # HTTP log into `dir`.
      #: (singleton(Step), Hash[Symbol, untyped], String, System, then_line: bool, at_line: Integer?, results: Array[untyped], origins: Hash[String, String], ?drops: Hash[String, Hash[Symbol, untyped]]) { () -> [Hash[String, untyped], Hash[String, String]] } -> Hash[Symbol, untyped]
      def execute(step, record, dir, system, then_line:, at_line:, results:, origins:, drops: {})
        # @type ivar @request_log: Request
        # @type ivar @events: Events::Reader
        # @type ivar @step_file: ^(Hash[Symbol, untyped]) -> Hash[Symbol, untyped]
        # @type ivar @compat_built: Hash[Symbol, untyped]
        # @type ivar @compat_open: ^(Symbol) -> untyped
        # @type ivar @scratch: Scratch
        # @type ivar @browser: Browser
        FileUtils.mkdir_p(dir)
        log = []
        mcp_log = [] #: Array[Hash[Symbol, untyped]]
        fixtures = {}
        finish = nil #: Proc?
        processes = []
        scratch_dirs = @scratch&.dirs || []
        scratch_before = @scratch&.snapshot || {}
        # A system with a service a request gets a traceparent at is one the
        # step's requests can be traced into.
        traced = system.trace_origins
        boundary = traced.any? { _1[:stamped] } ? Trace::Boundary.new(Trace.new_id(system.trace_prefix), traced) : nil
        begin
          compat = Vocabulary.compat?(step)
          # A compat step declares nothing about what it changes.
          record[:mutates] = compat ? nil : step.mutating?
          args, texts = yield
          record[:args] = stored(compat ? args.map { _1.is_a?(Compat::DataTable) ? _1.raw : _1 } : args)
          problems = compat ? [] : step.args.problems(args, strict: true)
          if problems.any?
            record[:error_kind] = "args_invalid"
            raise TypeError, "args validation failed: #{problems.join("; ")}"
          end

          @browser&.step = { step_record_id: record[:step_record_id], step: record[:step], line: at_line }
          @browser&.begin_step
          began = true
          Trace.within(boundary) do
            fixtures, finish = build_fixtures(step, dir, log, system, record, results)
            if compat
              open = @compat_open
              Compat.opener = ->(kind) { open.(kind).tap { @request_log = @compat_built[:request] } }
              Compat.evidence = lambda do |kind, values|
                evidence = (record[:evidence_log] ||= Evidence.new(dir))
                if kind == :log then evidence.attach("log.txt", values.join("\n"))
                else
                  data, _media_type, filename = values
                  evidence.attach(filename || "attachment", data.to_s)
                end
              end
            end
            HttpRecording.collect(log) do
              McpCalls.collect(mcp_log) do
                Processes.collect(processes) do
                  Reach.at(%(in step "#{step.step_name}")) do
                    RedactedOutput.around(secrets) { within_deadline(step, record) { body(step, fixtures, args, [then_line, at_line], record, results, origins, drops, texts, dir) } }
                  end
                end
              end
            end
          end
          record[:page_view] = @browser.judged(dir, record[:step_record_id], aria_in_claims: step.claims.to_a.any? { !_1[:each] && _1[:compare] == "fits-aria-snapshot" }) if step.claims && (fixtures[:page] || fixtures[:context]) && record[:observation] != "unobserved"
          record[:status] ||= "passed"
        rescue StandardError => e
          record.merge!(status: "failed", outcome: :broke, error: e.message)
          record[:error_kind] ||= "step_error"
          record[:error_at] = ErrorFrames.of(e, @project).map { redact(_1) } if record[:error_kind] == "step_error"
        ensure
          @browser&.step = nil
          Compat.opener = Compat.evidence = nil
          finish&.call
          if began && (browser = @browser)
            page_events = browser.page_events
            record[:page_events] = page_events if page_events
            omitted = browser.http_omitted
            record[:http_omitted] = omitted if omitted
          end
          log.concat(@request_log.log) if @request_log
          @request_log = nil
          if boundary
            # Every slice waits at once, so a step that stamped a request
            # waits for the slowest, not for each in turn: a line one
            # service writes for a request another passed on can come after
            # the first one's lines.
            events = @events && Thread.new { @events.slice(dir, boundary, processes) }
            # A service at a URL has a log nukadoko does not read: null.
            logs = (@program_logs || {}).transform_values { |log| log && Thread.new { log.slice(dir, boundary) } }
            record[:program_log] = { trace_id: boundary.trace_id, stamped: boundary.stamped, services: logs.transform_values { _1&.value } } unless logs.empty?
            record[:events] = events.value if events
            record[:events] = nil if !events && !system.primary_service.pid
          end
          record[:finished_at] = Time.now.utc.iso8601(3)
          # Each process's output is a file of the step's own, named by its number.
          processes.each.with_index(1) do |process, n|
            output = process.delete(:output) || {}
            %i[stdout stderr stdin].each do |stream|
              next if output[stream].to_s.empty?

              File.write(File.join(dir, "process-#{n}.#{stream}.txt"), secrets.redact(output[stream]))
              process[stream] = "process-#{n}.#{stream}.txt"
            end
          end
          record[:processes] = processes if processes&.any?
          if @scratch
            changes = @scratch.changes(scratch_before)
            record[:files] = changes if changes.any?
            made = @scratch.dirs - scratch_dirs
            record[:scratch] = made if made.any?
          end
          record[:calls] = fixtures[:call].calls if fixtures[:call]&.calls&.any?
          # The step's own marks, waits, and files, as plain values for the record.
          sections = record.delete(:section_log)&.entries
          record[:sections] = sections if sections&.any?
          polls = record.delete(:poll_log)&.entries
          record[:polls] = polls if polls&.any?
          if (evidence = record.delete(:evidence_log))
            attachments, total = evidence.snapshot
            record[:attachments] = attachments if attachments.any?
            record[:attachments_total] = total if total
          end
          record.delete(:required_env) if record[:required_env] && record[:required_env].empty?
          # A page's own traffic is in http.jsonl and the trace, not counted as
          # the step's: `page_http` counts its lines, so a browser step whose
          # page did all the talking does not read as one that measured nothing.
          record[:http_count] = log.count { _1[:via] != "page" }
          page_http = log.count { _1[:via] == "page" }
          record[:page_http_count] = page_http if page_http.positive?
          underneath = Underneath.of_record(record[:page_events], log, nil, record[:http_omitted])
          record[:underneath] = underneath if underneath
          File.write(File.join(dir, "http.jsonl"), "#{log.map { JSON.generate(secrets.redact(_1)) }.join("\n")}\n") if log.any?
          record[:http_file] = log.any?
          File.write(File.join(dir, McpCalls::FILE), mcp_log.map { "#{JSON.generate(secrets.redact(_1))}\n" }.join) if mcp_log.any?
          record[:mcp_count] = mcp_log.size if mcp_log.any?
          if (traced = TraceActions.read(File.join(dir, "trace.zip")))
            record[:trace] = "trace.zip"
            record[:actions] = traced[:actions] if traced[:actions].any?
            record[:actions_truncated] = traced[:truncated] if traced[:truncated]
          end
          measure(step, record, dir) if record[:claim_records]
          WrittenFiles.redact(dir, secrets)
          File.write(File.join(dir, "record.json"), JSON.pretty_generate(secrets.redact(@step_file ? @step_file.(record) : record)))
        end
        record
      end

      # The args keys the line fills through a parameter type with a
      # transformer, each with why a claim does not compare with it: code
      # made the value, while the record would name the sentence. nuka check
      # reports such a pattern; a run under --no-check agrees with it.
      #: (singleton(Step), Hash[String, String]) -> Hash[String, String]
      def transformed_fills(step, origins)
        step.patterns.flat_map { |pattern| pattern.scan(Pattern::NAMED).map { [pattern, *_1] } }.each_with_object({}) do |(pattern, key, type), found|
          next unless Pattern.transformed.include?(type.to_s) && !origins.key?(key.to_s)

          found[key.to_s] = %(the pattern "#{pattern}" fills args.#{key} with the parameter type {#{type}}, whose transformer rewrites the line's text before the claim reads it, ) +
                            "so code would decide what the claim compares, and the claim was not judged"
        end
      end

      # A Then step's claims are judged on what it observed, or on its args
      # when it reads nothing itself; any other step runs and returns.
      # `step` is a step class whose observe or run its own file defines.
      #: (singleton(Step), Hash[Symbol, untyped], Hash[String, untyped] | Array[untyped], [bool, Integer?], Hash[Symbol, untyped], Array[untyped], Hash[String, String], Hash[String, Hash[Symbol, untyped]], Hash[String, String?], String) -> void
      def body(step, fixtures, args, position, record, results, origins, drops, texts, dir)
        # @type var read: untyped
        # @type var step: untyped
        # @type ivar @compat_world: Compat::WorldMethods & Object
        # @type var args: untyped
        # @type ivar @browser: Browser
        then_line, at_line = position
        if Vocabulary.compat?(step)
          block = step.registration.block
          # cucumber-ruby refuses a block whose parameters the match does
          # not fill, rather than leaving one nil.
          if block.arity >= 0 && block.arity != args.size
            raise ArgumentError, "Your block takes #{block.arity} argument#{"s" unless block.arity == 1}, but the step \"#{record[:text]}\" passes #{args.size}"
          end

          begin
            @compat_world.instance_exec(*args, &block)
          rescue Compat::Pending
            record[:error_kind] = "unsupported"
            raise Compat::Unsupported, %(Step "#{step.step_name}" called pending, which nukadoko does not interpret as pending or skipped (unlike cucumber-ruby). See docs/ruby/reference.md "Compat steps")
          rescue Compat::Unsupported
            record[:error_kind] = "unsupported"
            raise
          end
          record[:result] = nil
        elsif step.claims
          own = fixtures.slice(*step.fixtures)
          observes = step.method_defined?(:observe)
          # A claim's actual that starts with a from key reads the value an
          # earlier step returned, which wins over a key observe returns
          # under the same name.
          from_values = args.transform_keys(&:to_s).slice(*step.from.keys.map(&:to_s))
          files = files_sides(step)
          files.each { |key, side| origins[key] = side[:label] }
          events = events_sides(step, args, record, dir)
          events.each { |key, side| origins[key] = side[:label] }
          read = lambda do
            # @type var observed: untyped
            next args unless observes

            observed = step.new.observe(**step.keywords(own, step.inputs.load(args)))
            observed = observed.is_a?(Hash) ? observed.transform_keys(&:to_s).merge(from_values) : observed
            Claims.take_aria_snapshots(step.claims, observed)
          end
          sides = lambda do |observed|
            ClaimSides::Inputs.new(observed: observed, args: args, observes: observes, from_keys: step.from.keys.map(&:to_s),
                                   labels: ->(key) { origins.fetch(key, "sentence:#{key}") },
                                   received: observes ? step.inputs.fields.map { _1.name.to_s } : [], transformed: transformed_fills(step, origins), files: files, events: events,
                                   from_drops: drops)
          end
          # A reading with a page open is timed, so the record can say what the page had received by then.
          read = (plain = read; -> { @browser.reading(&plain) }) if own[:page] || own[:context]
          observed = begin
            if step.poll
              Poll.new(step.poll, step.claims, args, sides, step_timeout_ms: step_timeout_ms(step)).call(record, &read)
            else
              read.()
            end
          rescue StandardError => e
            raise unless observes && !step.poll

            # observe failing is no claim breaking: nothing was read to judge.
            record[:observation] = "unobserved"
            record[:claim_records] = step.claims.reject { _1[:each] }.map { RunRecord.unobserved_claim(_1, origins, texts, patterns: step.patterns) }
            record[:error_kind] = "unobserved"
            raise e.class, "the step observed nothing, so no claim was judged: #{e.message}"
          end
          judged = Claims.judge(step.claims, observed, args, sides.(observed))
          record[:claims] = judged
          # A files claim's list was measured in its producer's record.
          record[:files_measured] = step.claims.zip(judged).map { |declared, result| files[declared[:actual].to_s]&.[](:measured) if !declared[:each] && result[:files_read] }
          # An events claim's count was measured in this step's events_read.
          record[:events_measured] = step.claims.zip(judged).map { |declared, result| declared[:actual].to_s if !declared[:each] && result[:events_read] }
          # The value each claim read before its view, for `measured`.
          record[:raw_actuals] = step.claims.map do |declared|
            next nil if declared[:each] || files.key?(declared[:actual].to_s) || events.key?(declared[:actual].to_s)

            # Under a view the raw value is the text the view read; else the value at `at`.
            read = Claims.read(observed, declared[:actual])
            next nil if declared[:compare] == "fits-aria-snapshot"

            declared[:view] ? read : Claims.dig(read, declared[:at])
          rescue StandardError
            nil
          end
          patterns = step.patterns
          record[:claim_records] = step.claims.zip(judged).map do |declared, result|
            if declared[:each]
              RunRecord.each_claim(declared, sides.(observed), origins, texts, patterns: patterns)
            else
              RunRecord.claim(declared, result, origins, texts, observed: observes && !from_values.key?(declared[:actual].to_s.split(".").first) && !files.key?(declared[:actual].to_s) && !events.key?(declared[:actual].to_s), patterns: patterns)
            end
          end
          broken = record[:claim_records].index { !%w[held for-judgment].include?(_1[:outcome]) }
          return unless broken

          message = RunRecord.broken_message(record[:claim_records])
          first, *rest = message.split("\n", -1)
          message = ["#{first}#{RunRecord.poll_end(record)}", *rest].join("\n")
          # A claim nukadoko could not judge is never the criterion failing, so
          # it decides the kind even when another claim broke.
          unjudged = record[:claim_records].any? { _1[:outcome] == "unjudged" }
          record.merge!(status: "failed", outcome: then_line && !unjudged ? :fail : :broke, claim: broken,
                        broken_actual: judged[broken][:actual], error_kind: unjudged ? "claim_unjudged" : "claim_broken", error: message)
        else
          value, problems = step.returned(step.new.run(**step.keywords(fixtures.slice(*step.fixtures), step.inputs.load(args))))
          if problems.any?
            record[:error_kind] = "result_invalid"
            raise TypeError, "returns validation failed: #{problems.join("; ")}"
          end

          record[:returns_dropped] = step.returns ? step.returns.drops(value) : []
          value = step.returns.strip(value) if step.returns
          results << [step, value.transform_keys(&:to_s), at_line, record[:step_record_id], record[:returns_dropped]]
          record[:result] = value
        end
      end

      # Captures first, then each `from` key from the nearest earlier step that
      # gave it, then a table or docstring for the one required key still open.
      # `origins` gets each from key's label, `from:<step>@<line>.<key>`, and
      # `record[:used]` each earlier step a from key read, with its result.
      # Each claim record's `measured`: the channel that holds the raw value
      # it read, in the record of the step a `from` value came from, or in
      # its own; and an expected value an earlier step gave, the same way.
      #: (singleton(Step), Hash[Symbol, untyped], String) -> void
      def measure(step, record, dir)
        own = record[:step_record_id]
        own_channels = Measured.channels(dir, { processes: record[:processes], files: record[:files] }, record[:http_count].to_i.positive? ? "http.jsonl" : nil)
        cache = {}
        channels_of = lambda do |id|
          next own_channels if id == own

          cache[id] ||= begin
            found = [File.join(@dir, "steps", id), File.join(@project, ".nukadoko", "do", id)].find { File.exist?(File.join(_1, "record.json")) }
            other = found && JSON.parse(File.read(File.join(found, "record.json")), symbolize_names: true)
            other && found ? Measured.channels(found, other[:observed] || {}, other.dig(:evidence, :http)) : [{ channel: "record", unknown: true }]
          end
        end
        from_of = ->(key) { (origin = (record[:args_origin] || {})[key.to_s.split(".").first]).is_a?(Hash) ? origin.dig(:from, :step_record_id) : nil }
        files_measured = record.delete(:files_measured) || []
        events_measured = record.delete(:events_measured) || []
        (step.claims || []).zip(record[:claim_records], record[:raw_actuals] || []).each_with_index do |(declared, claim, raw), index|
          next if claim.nil? || claim[:outcome] == "unobserved" || declared[:each]
          # A tree nukadoko took is a measurement of the page, not a value a channel carried.
          next claim[:measured] = nil if declared[:compare] == "fits-aria-snapshot" || claim[:actual_from].to_s.start_with?(Judgments::ARIA_LABEL)

          # A list of paths was read from its producer's record, so that
          # record's channel is where it was measured, and no expected
          # value is told apart from it.
          files = step.files.key?(declared[:actual].to_s)
          events = step.events.key?(declared[:actual].to_s)
          measured = if files then files_measured[index]
                     elsif events then (key = events_measured[index]) && { step_record_id: own, channel: "events_read.#{key}" }
                     else Measured.channel_for(from_of.(declared[:actual]) || own, raw, channels_of)
                     end
          claim[:measured] = measured
          key = declared[:expected].is_a?(String) ? declared[:expected] : declared[:expected].is_a?(Hash) && declared[:expected][:from]
          source = declared[:expected].is_a?(Hash) && declared[:expected].key?(:observe) ? own : key && from_of.(key)
          next unless source && claim.key?(:expected)

          # The expected side's channel comes before the actual's, as the TypeScript engine writes it.
          claim.delete(:measured)
          claim.merge!(expected_measured: Measured.channel_for(source, claim[:expected], channels_of, files || events ? nil : measured), measured: measured)
        end
        record.delete(:raw_actuals)
      end

      #: (singleton(Step), Hash[String, untyped], PickleStep, Array[untyped], Hash[String, String], Hash[Symbol, untyped], Hash[String, Hash[Symbol, untyped]]) -> Hash[String, untyped]
      def bind_args(step, captures, line, results, origins, record, from_drops)
        args = captures.dup
        record[:args_origin] = captures.keys.to_h { [_1, "capture"] }
        used = []
        step.from.each do |key, sources|
          cls, value, at_line, record_id, dropped = results.reverse_each.find { |c, _| sources.any? { _1.first == c } }
          # An optional key stays absent when no producer ran, as zod leaves it.
          next if !cls && step.args[key]&.absent_ok?
          unless cls
            record[:error_kind] = "binding_invalid"
            raise ArgumentError, %(no earlier step in this scenario gave "#{key}")
          end

          source_key = sources.find { _1.first == cls }[1].to_s
          args[key] = value.fetch(source_key)
          origins[key] = "from:#{cls.step_name}@#{at_line}.#{source_key}"
          record[:args_origin][key] = { from: { step_record_id: record_id, step: cls.step_name, key: source_key } }
          from_drops[key.to_s] = { step: cls.step_name, key: source_key, dropped: dropped }
          used << { step: cls.step_name, record: "steps/#{record_id}", result: value } unless used.any? { _1[:record] == "steps/#{record_id}" }
        end
        record[:used] = used
        open = step.args.required_names - args.keys
        attachment = line.table || line.doc_string
        if attachment && open.any?
          args[open.first] = attachment
          record[:args_origin][open.first] = line.table ? "table" : "docstring"
        end
        # In the order the args schema declares, as the record shows them.
        rank = step.args.fields.each_with_index.to_h { [_1.name.to_s, _2] }
        record[:args_origin] = record[:args_origin].sort_by { |key, _| rank.fetch(key.to_s, rank.size) }.to_h
        args.sort_by { |key, _| rank.fetch(key.to_s, rank.size) }.to_h
      end

      # The docstring or table a line attaches is the sentence's own text
      # for the one key it fills.
      #: (singleton(Step), Hash[String, untyped], PickleStep) -> Hash[String, String]
      def attachment_texts(step, captures, line)
        open = step.args.required_names - captures.keys - step.from.keys
        return {} if open.empty?
        return { open.first => line.doc_string } if line.doc_string
        return { open.first => line.table.map { |row| "| #{row.join(" | ")} |" }.join("\n") } if line.table

        {}
      end

      #: (PickleStep) -> Symbol
      def line_kind(line) = line.kind == "Outcome" ? :then : :other

      # A project fixture is built the first time a step of its scope names
      # it, directly or through another fixture, and kept until the scope ends.
      #: (Symbol, System, Array[Symbol], ?(^(Symbol) -> untyped)?) -> untyped
      def project_fixture(name, system, chain, builtin = nil)
        # @type var cache: FixtureCache
        fixture = Nukadoko.project_fixtures[name] or raise ArgumentError, "the Ruby engine has no fixture #{name} yet"
        raise ArgumentError, "fixtures depend on each other in a cycle: #{[*chain, name].join(" -> ")}" if chain.include?(name)

        cache = fixture.scope == :process ? @process_fixtures : @scenario_fixtures
        # A fixture that names itself wraps the builtin of that name, as a
        # page override in the TypeScript config does, so it is no cycle.
        deps = fixture.dependencies.to_h do |dep|
          if BUILTINS.include?(dep) && (dep == name || !Nukadoko.project_fixtures.key?(dep))
            raise ArgumentError, %(fixture "#{name}" names "#{dep}", which only a step's own fixtures can give) unless builtin

            [dep, builtin.(dep)]
          else [dep, project_fixture(dep, system, [*chain, name], builtin)]
          end
        end
        return cache[name].tap { note_fixture(name, fixture.scope, nil, nil) } if cache.key?(name)

        at = now
        started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        # A refusal in the fixture's own body names the fixture, not the
        # step that asked for it: that is where the edit goes.
        Reach.at(%(in fixture "#{name}")) { cache.build(fixture, deps) }.tap { note_fixture(name, fixture.scope, Request.since(started), at) }
      end

      # Each project fixture a step's bag touched, once, as the step record
      # lists it: built here with its setup time, or reused from its scope.
      #: (Symbol, Symbol, Integer?, String?) -> void
      def note_fixture(name, scope, setup_ms, at)
        # @type ivar @fixture_usage: Array[Hash[Symbol, untyped]]
        return if @fixture_usage.nil? || @fixture_usage.any? { _1[:name] == name.to_s }

        @fixture_usage << { name: name.to_s, scope: scope.to_s, reused: setup_ms.nil?, setup_ms: setup_ms, at: at }.compact
      end

      # The secrets of the environment running now, which every record
      # surface is written through.
      #: () -> Secrets
      def secrets = @secrets || Secrets.new

      # What the env fixture holds: the env files, then the system's own env,
      # minus a variable that names the events file, which only the program
      # may write. The system's `setup` reads the same thing.
      #: (System) -> Hash[String, String]
      def step_env(system) = (@env_vars || {}).merge(Program.step_env(system.primary_service))

      # The `setup_result` fixture of `system`: what the system's setup gave
      # back, read from the system the pass was handed, so a worker reads the
      # same value the parent made. Its keys are strings, as every value the
      # project hands the engine is, because the value crosses to a worker
      # as JSON. Nothing made a value for it is a mistake in the step or the
      # program, not an empty value: a step that reads it needs a tenant.
      #: (System) -> json
      def setup_result_of(system)
        value = system.setup_result
        raise SetupResultMissing, setup_result_missing_message if value.nil?

        value
      end

      # Names which of the two mistakes it is: a run with no program at all
      # cannot have a setup, and one with a program may have no setup or a
      # setup that returned nothing.
      #: () -> String
      def setup_result_missing_message
        return "setup_result: this run has no program, so no setup made a value for it" unless @program.file?

        "setup_result: nothing made a value for it in this system: the program declares no setup, or its setup returned nothing. " \
          "Write setup in the program in nukadoko.config.rb and return what the steps read, such as { tenant: tenant }."
      end

      # The `services` fixture of `system`: none without a program file, as
      # in the TypeScript engine, and each service's env leaves out a
      # variable that names its events file, which only the program may
      # write.
      #: (System) -> Services
      def services_of(system)
        return Services.new({}) unless @program.file?

        Services.new(system.services.to_h do |service|
          env = Program.step_env(service)
          [service.name, Program::Address.new(url: service.base_url, port: service.port, root: service.root, dir: service.dir, env: env.freeze)]
        end)
      end

      # Head's project root: a tree's pass reads a service's root and names
      # a checkout from there, as head's pass does.
      #: () -> String
      def head_root = @head ? @head[:root].to_s : @project # steep:ignore

      # Reads an environment's env files into the env fixture and the secret
      # set, from the same read, so the two agree on what was loaded.
      #: (Environment) -> void
      def read_env(environment)
        # @type ivar @head: Hash[Symbol, untyped]
        # @type ivar @secrets: Secrets
        EnvCheck.validate!
        config = Nukadoko.config_options.fetch(:secrets, {}) #: Hash[Symbol, untyped]
        # A tree's checkout holds no env file git ignores, and head's are
        # the ones the person keeps.
        root = @head ? @head[:root].to_s : @project
        @env_vars = EnvFile.load(root, environment.env_files)
        @secrets = Secrets.of(root, environment.env_files, public_keys: (config[:public] || []).map(&:to_s), redact_keys: (config[:redact] || []).map(&:to_s))
        head = @head
        return unless head

        @secrets = @secrets.with(Secrets.of(root, head[:env_files], public_keys: head[:public], redact_keys: head[:redact]))
      rescue EnvFile::Unreadable => e
        raise Refusal.new("env-file-unreadable", e.message)
      end

      BUILTINS = %i[request baseURL env requireEnv scratch page context pageAs section poll evidence resultOf services setupResult
                    base_url require_env page_as result_of setup_result].freeze

      # The snake_case spelling of each builtin a Ruby step may name instead,
      # so a body passes RuboCop's naming cops. Both reach the same fixture.
      ALIASES = { base_url: :baseURL, require_env: :requireEnv, page_as: :pageAs, result_of: :resultOf, setup_result: :setupResult }.freeze

      #: (singleton(Step), String, Array[Hash[Symbol, untyped]], System, Hash[Symbol, untyped], Array[untyped]) -> [Hash[Symbol, untyped], (^() -> void)?]
      def build_fixtures(step, dir, log, system, record, results)
        # @type ivar @fixture_usage: Array[Hash[Symbol, untyped]]
        # @type ivar @browser: Browser
        finishes = [] #: Array[^() -> void]
        @fixture_usage = []
        built = @compat_built = {} #: Hash[Symbol, untyped]
        builtin = lambda do |name|
          name = ALIASES.fetch(name, name)
          next built[name] if built.key?(name)

          built[name] =
            case name
            when :request then Request.new(system.primary_service.base_url)
            when :baseURL then system.primary_service.base_url
            when :services then services_of(system)
            when :setupResult then setup_result_of(system)
            when :env then step_env(system)
            when :requireEnv then require_env(system, record)
            when :scratch then @scratch
            when :page
              page, finish = @browser.page_for(dir, log)
              finishes << finish
              page
            when :context then builtin.(:page).context
            when :pageAs
              finishes << lambda do
                traces = @browser.finish_named
                record[:named_traces] = traces if traces.any?
              end
              ->(as, options = nil) { @browser.page_as(as, options, dir, log) }
            when :section then (record[:section_log] = Sections.new)
            when :poll then (record[:poll_log] = Polls.new)
            when :evidence then (record[:evidence_log] = Evidence.new(dir))
            when :resultOf then result_of(step, results, record)
            end
        end
        # A project fixture of a builtin's name replaces it for the step.
        fixtures = {} #: Hash[Symbol, untyped]
        (step.bag - [:call]).each do |name|
          fixtures[name] = Nukadoko.project_fixtures.key?(name) || !BUILTINS.include?(name) ? project_fixture(name, system, [], builtin) : builtin.(name)
        end
        # A compat step opens the page or the request when its glue asks.
        @compat_open = builtin
        # Requests a wrapped request fixture sends are the builtin's, so the record keeps them.
        @request_log = built[:request]
        fixtures[:call] = Caller.new(step, fixtures, refuse: ->(part) { read_only_refusal(part) }) if step.fixtures.include?(:call)
        record[:fixtures] = @fixture_usage if @fixture_usage.any?
        @fixture_usage = nil
        # Read when the step ends, so a page a compat step opened later is finished too.
        finish = -> { finishes.reverse_each(&:call) }
        [fixtures, finish]
      end

      # requireEnv: the env fixture's value for a key, or a raise that names
      # only the key. An empty value counts as missing, since a step that
      # requires it is broken either way. Every name asked for is kept, in
      # the order asked, whether the read found a value or not.
      #: (System, Hash[Symbol, untyped]) -> ^(String | Symbol) -> String
      def require_env(system, record)
        asked = record[:required_env] = [] #: Array[String]
        lambda do |key|
          key = key.to_s
          asked << key unless asked.include?(key)
          value = step_env(system)[key]
          raise %(requireEnv("#{key}") found no value: set "#{key}" in one of the environment's env files, or in the system's env) if value.nil? || value.empty?

          value
        end
      end

      # resultOf: the result an earlier step of the scenario last gave when
      # it passed, or nil when it has not. A claim step takes an earlier
      # value through `from` alone, so its record names where the value
      # came from. A read that found a result names its step in `used`, as
      # a from key does.
      #: (singleton(Step), Array[untyped], Hash[Symbol, untyped]) -> ^(untyped) -> untyped
      def result_of(step, results, record)
        lambda do |source|
          unless source.is_a?(Class) && source < Step && @steps.include?(source)
            raise ArgumentError, "resultOf(#{source.inspect}): that is not a step this project registered, so no step record could hold its result"
          end
          if step.claims
            raise ArgumentError, %(Step "#{step.step_name}" declares claims, so it takes an earlier step's value through "from" alone, ) +
                                 %(which names where the value came from; resultOf(#{source.step_name}) is not available in a claim step.)
          end

          _, value, _, record_id = results.reverse_each.find { |cls, *| cls == source }
          next nil unless value

          used = (record[:used] ||= []) #: Array[Hash[Symbol, untyped]]
          used << { step: source.step_name, record: "steps/#{record_id}", result: value } unless used.any? { _1[:record] == "steps/#{record_id}" }
          (schema = source.returns) ? schema.load(value) : value
        end
      end

      #: (String) -> String
      def new_id(kind) = "#{kind}-#{Time.now.utc.strftime("%Y%m%d-%H%M%S")}-#{SecureRandom.alphanumeric(4).downcase}"

      #: () -> String
      def now = Time.now.utc.iso8601(3)
    end
  end
end
