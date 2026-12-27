# frozen_string_literal: true
# rbs_inline: enabled

require "json"
require "socket"
require "shellwords"
require "net/http"
require "securerandom"
require "timeout"
require "tmpdir"
require "fileutils"
require "open3"
require "pathname"
require "digest"

# How the program under test starts, once per environment: an environment
# is a system of its own, with its own port, directory, and process, so one
# environment's state never reaches another's scenarios. A system goes
# through the TypeScript engine's phases in its order: build (once per
# tree per run), prepare, serve or url, then setup. Each phase has a limit,
# and a phase past it, or one that fails, stops the system and names itself.
module Nukadoko
  module Engine
    Environment = Data.define(
      :name, #: String
      :conditions, #: Hash[String, untyped]
      :env, #: Hash[untyped, untyped]
      :env_files, #: Array[String]
    )

    # One service of a system, its environment's layer applied and each
    # limit filled. `root` is the directory its commands run in, as the
    # program writes it: relative to the tree's root (`.` when it writes
    # none), or absolute; nil for a service with `external: true`. Whether
    # it is a directory of the tree or a checkout outside it is known
    # where the tree is (Program.service_code). `reach` is how the system
    # reaches it: `{ kind: "serve", serve: }`, `{ kind: "url", url:,
    # timeout_ms: }`, or `{ kind: "none" }`. `env` is the program's env with
    # the service's own over it, its placeholders not yet filled.
    ServiceRecipe = Data.define(
      :name, #: String
      :root, #: String?
      :build, #: Array[Hash[Symbol, untyped]]
      :prepare, #: Array[Hash[Symbol, untyped]]
      :reach, #: Hash[Symbol, untyped]
      :env, #: Hash[String, String]
      :lists, #: Array[Hash[Symbol, untyped]]
    )

    # One environment's program, its layer over the top level applied:
    # its services in the program's order, the one the steps reach, and
    # what the system runs once.
    Recipe = Data.define(
      :services, #: Array[ServiceRecipe]
      :primary, #: String
      :setup, #: Hash[Symbol, untyped]?
      :conditions, #: Hash[String, untyped]
      # How far the code that runs with the scenarios may reach into this
      # system's program: "url" refuses Nukadoko.run_command for every
      # process of the system's pass, "any" allows it. The environment's
      # stepsReach, else the top level's, else "any".
      :steps_reach, #: String
    )

    class Recipe
      # The service the steps reach.
      #: () -> ServiceRecipe
      def primary_service = services.find { _1.name == primary } || raise("no service #{primary} in the recipe")
    end

    class Program
      # How long a build or prepare command may run, and a setup or a url
      # function take, unless the program says otherwise: a phase with no
      # limit left a run waiting on a command that never ended.
      DEFAULT_COMMAND_TIMEOUT_MS = 600_000
      DEFAULT_SETUP_TIMEOUT_MS = 60_000
      DEFAULT_URL_TIMEOUT_MS = 60_000
      # How long a `lists` command may run: a list is read while the system
      # waits to run its first scenario.
      DEFAULT_LIST_TIMEOUT_MS = 60_000
      # The most a list command may print; past it the list is not read.
      LIST_OUTPUT_CAP_BYTES = 16 * 1024 * 1024
      # What a placeholder names, as the TypeScript engine names them.
      # `{service.<name>.url}` and `{service.<name>.port}` are another
      # service's address, which every service knows before any of them
      # runs a command, so two that call each other need no order.
      PLACEHOLDER = /\{(port|url|dir|root|system|token|events|condition\.[A-Za-z0-9_.-]+|service\.[a-z0-9_-]+\.(?:url|port))\}/
      # The placeholders an earlier release named differently, each old
      # name with the name it carries now. `{world}` became `{system}` when
      # one pass of a run against one program stopped sharing a word with
      # the compat World. Nothing fills a name nukadoko does not know, so a
      # config that still writes the old one would hand its program those
      # characters as they stand: it is refused by name instead.
      RENAMED_PLACEHOLDERS = { "world" => "system" }.freeze
      RENAMED_PLACEHOLDER = /\{(world)\}/
      # The name of the one service of a program that writes no services.
      MAIN_SERVICE = "main"

      # @rbs @options: Hash[Symbol, untyped]

      #: (Hash[Symbol, untyped]) -> void
      def initialize(options)
        @options = options
        # Each tree's build runs once however many systems it serves.
        @builds = {} #: Hash[String, [String, String?]]
      end

      # The builds this program already ran, by the directory and the
      # commands: the system that ran each one, as its lines name it, and
      # "failed" when it failed. A `--base` tree's pass runs in a process
      # of its own, so the run hands each pass what ran before it and takes
      # back what the pass ran: a checkout is the same directory in every
      # tree, and builds once a run.
      attr_reader :builds #: Hash[String, [String, String?]]

      # The systems a run starts: each --env in the order given; without one,
      # defaultEnvironments in its order, else every environment that
      # declares conditions, else the top level under the name default.
      # default is always a name, whether or not the file defines it.
      #: (?Array[String]) -> Array[Environment]
      def environments(selected = [])
        declared = self.declared
        (selected.any? ? selected : default_names).map do |name|
          unless name == "default" || declared.key?(name)
            add = "add environments.#{name} to the program in nukadoko.config.rb"
            fix = if declared.empty? then "Leave out --env or pass --env default (the program in nukadoko.config.rb defines no other environment), or #{add}."
                  else "Pass --env with a name it accepts (#{["default", *declared.keys].uniq.sort.join(", ")}), or #{add}."
                  end
            raise Refusal.new("unknown-environment", %(Unknown environment "#{name}": not defined in the environments of the program in nukadoko.config.rb), fix: fix)
          end

          environment(name)
        end
      end

      # Whether the config gave a program, so each step names its system.
      #: () -> bool
      def file? = !@options.empty?

      #: () -> Hash[String, untyped]
      def declared = (@options[:environments] || {}).transform_keys(&:to_s)

      #: (String) -> Environment
      def environment(name)
        e = declared[name] || {}
        Environment.new(name, (e[:conditions] || {}).transform_keys(&:to_s), e[:env] || {}, Program.env_files(e))
      end

      # A read-only environment refuses every step that declares it mutates.
      #: (String) -> String?
      def policy(name) = declared.dig(name, :policy)&.to_s

      # The environment's version function, whose answer each record names
      # as target_version.
      #: (String) -> option
      def version(name) = declared.dig(name, :version)

      # The environment's fields over the top level's, service by service.
      # A field the environment writes replaces the top level's, except
      # env, whose keys merge with the environment's winning; a service's
      # env is the program's with its own over it. serve and url are one
      # choice, and an environment that writes url keeps none of the top
      # level's build, prepare, or root (Program.layer_service). A program
      # that writes no services is one service, main, which its top level
      # and each environment write the fields of.
      #: (Environment) -> Recipe
      def recipe(environment)
        e = declared[environment.name] || {}
        env = (@options[:env] || {}).merge(environment.env)
        setup = Program.setup_of(e.key?(:setup) ? e[:setup] : @options[:setup])
        # stepsReach is the system's, not a service's: an environment that
        # writes it replaces the top level's.
        steps_reach = (e[:stepsReach] || @options[:stepsReach] || "any").to_s
        services = @options[:services]
        unless services.is_a?(Hash)
          # Its env is the program's, which `env` already layers.
          fields = ->(level) { level.slice(:build, :prepare, :serve, :url, :lists) }
          main = Program.layer_service(MAIN_SERVICE, fields.(@options), fields.(e), env)
          return Recipe.new(services: [main], primary: MAIN_SERVICE, setup: setup, conditions: environment.conditions, steps_reach: steps_reach)
        end
        overlays = (e[:services] || {}).transform_keys(&:to_s)
        layered = services.map { |name, service| Program.layer_service(name.to_s, service, overlays[name.to_s], env) }
        Recipe.new(services: layered, primary: (@options[:primary] || layered.first&.name || MAIN_SERVICE).to_s, setup: setup, conditions: environment.conditions,
                   steps_reach: steps_reach)
      end

      # One service, `overlay` (its environment's fields) over `top`, with
      # `env`, the program's env as its environment layers it, under both.
      # An environment that reaches the service at a url takes none of the
      # top level's build, prepare, or root: they are for the code the top
      # level starts, and a url reaches code nukadoko does not start, so an
      # environment that wants a build there writes its own.
      #: (String, Hash[Symbol, untyped], Hash[Symbol, untyped]?, Hash[untyped, untyped]) -> ServiceRecipe
      def self.layer_service(name, top, overlay, env)
        reach = (overlay && reach_of(overlay)) || reach_of(top) || { kind: "none" }
        return ServiceRecipe.new(name: name, root: nil, build: [], prepare: [], reach: reach, env: {}, lists: []) if top[:external] == true

        inherited = overlay&.key?(:url) ? {} : top
        pick = ->(key) { overlay&.key?(key) ? overlay[key] : inherited[key] }
        lists = overlay&.key?(:lists) ? overlay[:lists] : top[:lists]
        ServiceRecipe.new(
          name: name,
          root: (pick.(:root) || ".").to_s,
          build: Array(pick.(:build)).map { timed(_1, DEFAULT_COMMAND_TIMEOUT_MS) },
          prepare: Array(pick.(:prepare)).map { timed(_1, DEFAULT_COMMAND_TIMEOUT_MS) },
          reach: reach,
          env: env.merge(top[:env] || {}).merge(overlay&.[](:env) || {}).to_h { |k, v| [k.to_s, v.to_s] },
          # An environment's lists replace the top level's whole.
          lists: Events::LIST_KINDS.filter_map { |kind| (entry = (lists || {})[kind.to_sym]) && { kind: kind, **timed(entry, DEFAULT_LIST_TIMEOUT_MS) } }
        )
      end

      #: (option, Integer) -> Hash[Symbol, untyped]
      def self.timed(entry, timeout_ms)
        # @type var entry: untyped
        return { command: words(entry), timeout_ms: timeout_ms } unless entry.is_a?(Hash)

        { command: words(entry[:command]), timeout_ms: entry[:timeout_ms] || timeout_ms }
      end

      #: (Hash[Symbol, untyped]) -> Hash[Symbol, untyped]?
      def self.reach_of(fields)
        return { kind: "serve", serve: fields[:serve] } if fields[:serve]

        url = fields[:url]
        return nil if url.nil?
        return { kind: "url", url: url[:resolve], timeout_ms: url[:timeout_ms] || DEFAULT_URL_TIMEOUT_MS } if url.is_a?(Hash)

        { kind: "url", url: url, timeout_ms: DEFAULT_URL_TIMEOUT_MS }
      end

      #: (option) -> Hash[Symbol, untyped]?
      def self.setup_of(setup)
        # @type var setup: untyped
        return nil if setup.nil?
        return { run: setup[:run], timeout_ms: setup[:timeout_ms] || DEFAULT_SETUP_TIMEOUT_MS } if setup.is_a?(Hash)

        { run: setup, timeout_ms: DEFAULT_SETUP_TIMEOUT_MS }
      end

      # The config's envFiles, then the environment's own: later files win.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def self.env_files(environment) = [*Nukadoko.config_options[:envFiles], *environment[:envFiles]].map(&:to_s)

      #: () -> Array[String]
      def default_names
        return @options[:defaultEnvironments].map(&:to_s) if @options[:defaultEnvironments]

        conditioned = declared.select { |_, e| e[:conditions] }.keys
        conditioned.any? ? conditioned : ["default"]
      end

      # Why a run without --env starts the environments it starts.
      #: () -> String
      def chosen_by
        if @options[:defaultEnvironments] then "defaultEnvironments in nukadoko.config.rb"
        elsif default_names == ["default"] then "no environment declares conditions"
        else "the environments that declare conditions"
        end
      end

      # Each placeholder a system's program names that has no value there,
      # as `<where> names {<name>}, which has no value here: <why>`: build
      # runs before any system exists, a system with neither serve nor url has
      # no port or URL, and a condition must be one the environment declares.
      # `{events}` is the file nukadoko makes only for a system it serves.
      #: (Recipe) -> Array[String]
      def self.placeholder_gaps(recipe) = placeholder_gap_list(recipe).map { "#{_1[:where]} names {#{_1[:name]}}, which has no value here: #{_1[:why]}" }

      # The same gaps, each as the field, the placeholder, and why, service
      # by service. With more than one service, each gap's field names its
      # service (`services.shop.env.PORT`); a program of one service keeps
      # the field alone.
      #: (Recipe) -> Array[Hash[Symbol, String]]
      def self.placeholder_gap_list(recipe)
        named = recipe.services.size > 1
        peers = recipe.services.to_h { [_1.name, _1.reach[:kind].to_s] }
        recipe.services.flat_map do |service|
          service_gaps(service, recipe.conditions, peers).map { named ? _1.merge(where: "services.#{service.name}.#{_1[:where]}") : _1 }
        end
      end

      # Each field of every service of `recipe` that names a renamed
      # placeholder, each as the field, the name it writes, and the name it
      # has now, service by service, the field named the way a gap's is. A
      # name written twice in one field is one entry.
      #: (Recipe) -> Array[Hash[Symbol, String]]
      def self.renamed_placeholder_list(recipe)
        named = recipe.services.size > 1
        recipe.services.flat_map do |service|
          service_fields(service).flat_map do |where, texts, _reach|
            texts.flat_map { _1.scan(RENAMED_PLACEHOLDER).flatten }.uniq.map do |was|
              { where: named ? "services.#{service.name}.#{where}" : where, was: was, now: RENAMED_PLACEHOLDERS.fetch(was) }
            end
          end
        end
      end

      # One renamed placeholder as a sentence.
      #: (Hash[Symbol, String]) -> String
      def self.describe_renamed_placeholder(renamed) = "#{renamed[:where]} names {#{renamed[:was]}}, which is {#{renamed[:now]}} now"

      # The edit that closes one renamed placeholder.
      #: (Hash[Symbol, String], String) -> String
      def self.renamed_placeholder_fix(renamed, file) = "Write {#{renamed[:now]}} in #{renamed[:where]} of #{file}, in place of {#{renamed[:was]}}."

      # Every field of one service that holds text a placeholder can stand
      # in, in the order the system would reach them: build, prepare,
      # serve, lists, then env, each with the reach that decides what a
      # placeholder there can name.
      #: (ServiceRecipe) -> Array[[String, Array[String], String]]
      def self.service_fields(service)
        kind = service.reach[:kind]
        [
          *service.build.each_with_index.map { |entry, i| ["build[#{i}]", entry[:command], "build"] },
          *service.prepare.each_with_index.map { |entry, i| ["prepare[#{i}]", entry[:command], kind] },
          *(kind == "serve" ? [["serve.command", words(service.reach[:serve][:command]), kind]] : []),
          # A lists command runs only in a system nukadoko serves.
          *(kind == "serve" ? service.lists.map { ["lists.#{_1[:kind]}", _1[:command], kind] } : []),
          *service.env.map { |key, value| ["env.#{key}", [value], kind] }
        ]
      end

      # One service's gaps, in the order the system reaches its fields.
      # `peers` is every service of the system, this one among them, by
      # name, with its reach: what `{service.<name>.url}` can name.
      #: (ServiceRecipe, Hash[String, untyped], ?Hash[String, String]) -> Array[Hash[Symbol, String]]
      def self.service_gaps(service, conditions, peers = {})
        service_fields(service).flat_map do |where, texts, reach|
          texts.flat_map { _1.scan(PLACEHOLDER).flatten }.uniq.filter_map do |name|
            why = absence(name, reach, conditions, peers)
            { where: where, name: name, why: why } if why
          end
        end
      end

      URL_EVENTS_WHY = "nukadoko does not start this system's program, so it reads no file the program writes"

      # The edit that closes `gap` in system `system` of `file`: it names only
      # what the system lacks. Outside a build, only a system with neither
      # serve nor url lacks a value, so the edit offers either one; a system
      # that has one of them is never told to add the other, which the file
      # refuses beside it. A condition is declared on the system's
      # environment, and a system that is no entry of `environments` is sent
      # to one that declares it.
      #: (Hash[Symbol, String], String, String, Hash[untyped, untyped]) -> String
      def self.placeholder_gap_fix(gap, system, file, environments)
        where = gap[:where]
        name = gap[:name]
        condition = name.delete_prefix("condition.")
        named = environments.transform_keys(&:to_s)
        # A build field of any service, whose where names the service when
        # the system has more than one.
        in_build = where.match?(/(^|\.)build\[/)
        if name.start_with?("condition.") && !in_build
          unless named.key?(system)
            declaring = named.select { |_, environment| (environment[:conditions] || environment["conditions"] || {}).transform_keys(&:to_s).key?(condition) }.keys
            outside = "The default system declares no conditions, and only an environment can"
            return "#{outside}; none in #{file} declares #{condition}. Declare it under conditions of an environment, or remove {#{name}} from #{where}." if declaring.empty?

            return "#{outside}: #{declaring.join(", ")} #{declaring.size == 1 ? "declares" : "declare"} #{condition}. Name one with --env, or remove {#{name}} from #{where}."
          end
          return "Declare #{condition} under conditions of system #{system} in #{file}, or remove {#{name}} from #{where}."
        end
        return "Write only {root} in #{where} of #{file}, or move the command to prepare, which runs once per system." if in_build
        return "Remove {#{name}} from #{where} of #{file}, or name a service of system #{system} that has serve or url." if name.start_with?("service.")
        if name == "events"
          # A url system is told to serve in place of its url, never beside it.
          edit = gap[:why] == URL_EVENTS_WHY ? "serve system #{system} in place of its url" : "give system #{system} serve"
          return "Remove {events} from #{where} of #{file}, or #{edit}: nukadoko makes the events file only for a program it starts."
        end
        "Remove {#{name}} from #{where} of #{file}, or give system #{system} serve or url."
      end

      #: (String, String, Hash[String, untyped], ?Hash[String, String]) -> String?
      def self.absence(name, reach, conditions, peers = {})
        return name == "root" ? nil : "build runs once per tree, before any system exists" if reach == "build"
        if name.start_with?("condition.")
          condition = name.delete_prefix("condition.")
          return conditions.key?(condition) ? nil : %(its environment declares no condition "#{condition}" under conditions)
        end
        if name.start_with?("service.")
          service = name.delete_prefix("service.").sub(/\.(url|port)\z/, "")
          names = peers.keys
          return %(the program has no service "#{service}" (#{names.size == 1 ? "its one service is" : "its services are"} #{names.join(", ")})) unless peers.key?(service)
          return "service #{service} has neither serve nor url" if peers[service] == "none"

          return nil
        end
        return "this system has neither serve nor url" if %w[port url events].include?(name) && reach == "none"
        return URL_EVENTS_WHY if name == "events" && reach == "url"

        nil
      end

      # Whether a system of the environment writes execution events:
      # nukadoko serves a service of it, and that service names {events}.
      #: (Environment) -> bool
      def writes_events?(environment)
        recipe(environment).services.any? { _1.reach[:kind] == "serve" && Program.names_placeholder?(_1, "events") }
      end

      # Whether a field of the service's commands or env names `{name}`.
      #: (ServiceRecipe, String) -> bool
      def self.names_placeholder?(service, name)
        texts = [*service.prepare.flat_map { _1[:command] }, *(service.reach[:kind] == "serve" ? words(service.reach[:serve][:command]) : []), *service.env.values]
        texts.any? { _1.to_s.include?("{#{name}}") }
      end

      # The file a served system's program appends its execution events to,
      # made before its first command runs. The program writes it directly,
      # so it holds whatever the program wrote, secrets included, until
      # nukadoko reads and redacts it: it lives in a directory of its own
      # in the machine's temporary directory, made with mode 0700, and the
      # file with mode 0600, never in the run directory, which CI uploads.
      # Only the redacted copies reach the run directory. The file exists
      # before the program starts, so every reader opens the same file, and
      # a reader can tell when the program replaced it.
      #: () -> String
      def self.open_events
        dir = Dir.mktmpdir("nukadoko-events-")
        File.chmod(0o700, dir)
        path = File.join(dir, "events.jsonl")
        File.open(path, File::WRONLY | File::CREAT | File::EXCL, 0o600, &:close)
        EVENTS_DIRS << dir
        path
      end

      # What a step reads as the service's env: a variable whose value names
      # the events file is left out, and so is it for what `setup` reads
      # with it. A step that could find that file could append a line the
      # program never wrote, and a claim would read it as the program's.
      #: (Service) -> Hash[String, String]
      def self.step_env(service)
        service.env.reject { |_, value| service.events_path && value.to_s.include?(service.events_path.to_s) }
      end

      # The path of the first part of `value` that JSON cannot carry, or nil
      # when every part of it can. A setup's answer crosses a process
      # boundary as JSON (a `--concurrency` worker reads it from the system
      # it was handed), so a value that cannot make the crossing is named
      # where it sits, not at the top level.
      #: (untyped, ?String, ?Array[untyped]) -> String?
      def self.not_json_at(value, path = "", seen = [])
        case value
        when nil, true, false, String then nil
        when Integer then nil
        when Float then value.finite? ? nil : (path.empty? ? "its top level" : path)
        when Array, Hash
          here = path.empty? ? "its top level" : path
          return here if seen.any? { _1.equal?(value) }
          return here if value.is_a?(Hash) && value.keys.any? { !_1.is_a?(String) && !_1.is_a?(Symbol) }

          parts = if value.is_a?(Array)
                    value.each_with_index.map { |item, index| [item, "#{path}[#{index}]"] }
                  else
                    value.map { |key, item| [item, "#{path}#{key_step(key)}"] }
                  end
          parts.each do |item, at|
            found = not_json_at(item, at, [*seen, value])
            return found if found
          end
          nil
        else path.empty? ? "its top level" : path
        end
      end

      # `.key` for a name a reader can write back, `["..."]` for one it
      # cannot: the path is meant to be pasted into the setup that wrote it.
      #: (untyped) -> String
      def self.key_step(key)
        name = key.to_s
        name.match?(/\A[A-Za-z_$][A-Za-z0-9_$]*\z/) ? ".#{name}" : "[#{name.inspect}]"
      end

      # The message a setup gets when its answer is not JSON, or nil when it
      # is.
      #: (untyped) -> String?
      def self.setup_result_problem(value)
        at = not_json_at(value)
        at && "setup returned a value that is not JSON at #{at}"
      end

      # A copy of the setup's answer that no later write of the setup's own
      # object can change, in the shape a worker reads it in: the JSON round
      # trip is the crossing itself, so a step and a worker read one value.
      #: (untyped) -> json
      def self.frozen_setup_result(value) = JSON.parse(JSON.generate(value))

      # The events directories still to remove, however nukadoko ends.
      EVENTS_DIRS = [] #: Array[String]
      at_exit { EVENTS_DIRS.each { FileUtils.rm_rf(_1) } }

      # Started, or StartFailed with the system as far as it got, and the
      # message the run reports as program-start-failed. A base system that
      # has no URL of its own raises Unavailable.
      # `lists` reads the program's routes and flags lists in head's systems,
      # as `nuka run` does; `tables` reads its tables list in a system of any
      # tree, which `nuka do` leaves out when its step reads no events.
      # `progress` gets one line per phase as it starts, and one when the
      # system is ready, redacted, since a `{token}` can be in a command.
      # `secrets` are the environment's: each service's program.log, and
      # what setup and a url function print, are redacted with them and
      # with the system's own.
      # Each service keeps its state and its log in a directory of its own
      # under `dir`. Every service's port and URL are known before any of
      # them runs a command, so each can name the others in its env; every
      # served service starts at once, and each waits for its own ready.
      # `head_root` is head's project root, which a service's root is read
      # from in every tree: `project` when absent. A base or an old tree
      # sits in the run's own directory, so a checkout written as `../shop`
      # names head's neighbour there too, not a directory beside the tree.
      # `repository_root` is the root of the repository `head_root` is in,
      # which decides whether a service's root is a directory of the tree
      # or a checkout (Program.service_code): found with git when absent.
      # `env_vars` is what the environment's env files define, which setup
      # reads under the program's own env, so setup and a step read one env.
      # `head_urls` is the key (Program.url_key) of the URL each service of
      # head's system of this environment reached: a base service of the
      # tree whose url function answers with head's URL is unavailable, since
      # the base's code runs nowhere.
      #: (Environment, String, String, ?secrets: Secrets, ?tree: String, ?lists: bool, ?tables: bool, ?progress: Run::progress?, ?head_root: String?, ?repository_root: String?, ?env_vars: Hash[String, String], ?head_urls: Hash[String, String]) -> System
      def start(environment, dir, project, secrets: Secrets.new, tree: "head", lists: false, tables: true, progress: nil, head_root: nil, repository_root: nil, env_vars: {},
                head_urls: {})
        recipe = self.recipe(environment)
        head_root ||= project
        repository_root ||= Program.repository_root_of(head_root)
        label = tree == "head" ? environment.name : "#{environment.name} (#{tree})"
        token = SecureRandom.hex(16)
        prefix = Trace.new_prefix
        own = Secrets.new({ "SYSTEM_TOKEN" => token }, [prefix])
        shown = secrets.with(own)
        # A system of one service reads as a system: its lines and its errors
        # name no service.
        named = recipe.services.size > 1
        announce = lambda do |service, text|
          line = "system #{label}: #{"#{service.name}: " if named && service}#{text}"
          progress&.puts shown.redact_string(line).gsub("#{project}/", "")
        end
        runs = recipe.services.map do |service|
          service_dir = File.join(dir, service.name)
          FileUtils.mkdir_p(service_dir)
          # Read in head's terms whatever the tree, so a service is the
          # same kind in every system, and a checkout the same directory.
          code = Program.service_code(service.root, head_root, repository_root)
          # A checkout's commit, read as the system starts, before its
          # build: the code the system ran, which the run's own commit does
          # not name.
          code = code.merge(Program.checkout_state(code[:path].to_s)) if code[:kind] == "checkout"
          Service.new(name: service.name, code: code, root: Program.service_directory(code, project), dir: service_dir, base_url: nil, port: nil, pid: nil,
                      log: ProgramLog.new(File.join(service_dir, "program.log"), shown), env: {}, events_path: nil, commands: [], timings: {}, places: {}, listed: {},
                      tables: Events::NO_MARKED_TABLES, error: nil)
        end
        system = System.new(trace_prefix: prefix, timings: {}, secrets: own, primary: recipe.primary, services: runs, setup_result: nil, steps_reach: recipe.steps_reach)
        failing = nil #: Service?
        # A phase of one service: what fails names the service.
        # @type var in_service: ^(Service) { () -> untyped } -> untyped
        in_service = lambda do |service, &work|
          failing = service
          result = work.call
          failing = nil
          result
        end
        begin
          # A field that still writes a placeholder of an earlier release
          # has no gap, since nukadoko fills no such name, so the program
          # would be handed those characters as they stand.
          old = Program.renamed_placeholder_list(recipe).first
          raise StartError, Program.describe_renamed_placeholder(old) if old

          gap = Program.placeholder_gap_list(recipe).first
          raise StartError, "#{gap[:where]} names {#{gap[:name]}}, which has no value here: #{gap[:why]}" if gap

          recipe.services.each_with_index do |service, index|
            reach = service.reach
            next unless tree == "base" && runs[index].code[:kind] == "tree" && reach[:kind] == "url" && !reach[:url].respond_to?(:call)

            in_service.(runs[index]) do
              raise Unavailable, "its url is a fixed URL, where head's code runs, and only a url function can say where the base's code runs"
            end
          end

          recipe.services.each_with_index do |service, index|
            run = runs[index]
            in_service.(run) do
              built = build(service, run, label, ->(text) { announce.(run, text) })
              run.timings[:build_ms] = built if built
            end
          end

          # The address book: the free ports are held open together, so no
          # two services get the same one.
          autos = recipe.services.each_index.select { recipe.services[_1].reach[:kind] == "serve" && recipe.services[_1].reach[:serve][:port] == "auto" }
          autos.zip(Program.free_ports(autos.size)).each { |index, port| runs[index] = runs[index].with(port: port) }
          recipe.services.each_with_index do |service, index|
            next unless service.reach[:kind] == "serve"

            port = service.reach[:serve][:port]
            in_service.(runs[index]) { runs[index] = runs[index].with(port: Program.unanswered(port.to_i)) } unless port == "auto"
            runs[index] = runs[index].with(base_url: "http://localhost:#{runs[index].port}")
          end
          recipe.services.each_with_index do |service, index|
            next unless service.reach[:kind] == "url"

            run = runs[index]
            place = SetupSystem.new(name: environment.name, service: run.name, root: run.root, dir: run.dir, tree: tree, url: nil, port: nil, env: {}, services: {}, conditions: recipe.conditions.dup)
            in_service.(run) do
              url = reach_url(service.reach, place, tree, run.log, progress)
              # Only a service of the tree runs other code for the base: a
              # checkout's and an external service's are the same for both.
              if tree == "base" && run.code[:kind] == "tree" && head_urls[run.name] == Program.url_key(url)
                raise Unavailable, "the url function returned head's URL for the base tree; branch on `tree`"
              end

              runs[index] = run.with(base_url: url, port: Program.url_port(url))
            end
          end
          # Before prepare, which may name it too.
          recipe.services.each_with_index do |service, index|
            runs[index] = runs[index].with(events_path: Program.open_events) if service.reach[:kind] == "serve" && Program.names_placeholder?(service, "events")
          end
          # Every service's address, which {service.<name>.url} and .port
          # fill in any service's fields.
          addresses = {} #: Hash[String, String]
          runs.each do |run|
            url = run.base_url
            port = run.port
            addresses["service.#{run.name}.url"] = url if url
            addresses["service.#{run.name}.port"] = port.to_s if port
          end
          fills = recipe.services.each_with_index.map do |service, index|
            run = runs[index]
            values = addresses.merge({ "root" => run.root, "dir" => run.dir, "system" => environment.name, "token" => token, "port" => run.port&.to_s, "url" => run.base_url, "events" => run.events_path }.compact)
            fill = ->(text) { Program.filled(text.to_s, values, recipe.conditions) }
            runs[index] = run.with(env: service.env.transform_values { fill.(_1) }.freeze)
            fill
          end
          system = system.with(services: runs.dup)

          recipe.services.each_with_index do |service, index|
            next if service.prepare.empty?

            run = runs[index]
            in_service.(run) do
              started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
              prepares = service.prepare.map { [_1[:command].map { |word| fills[index].(word) }, _1[:timeout_ms]] }
              announce.(run, "prepare started: #{prepares.map { |argv, _| Program.display(argv) }.join("; ")}")
              prepares.each do |argv, timeout_ms|
                run.commands << { phase: "prepare", argv: argv }
                Program.run_to_end("prepare", argv, timeout_ms, run.env, run.root, run.log)
              end
              run.timings[:prepare_ms] = Request.since(started)
            end
          end

          # A command is an argv array, or a string split on whitespace, as
          # in the TypeScript engine; neither goes through a shell, so what
          # runs does not depend on the host's shell. A program that needs
          # one writes ["sh", "-c", "..."].
          served = recipe.services.each_index.select { recipe.services[_1].reach[:kind] == "serve" }
          started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
          served.each do |index|
            run = runs[index]
            serve = recipe.services[index].reach[:serve]
            argv = Program.words(serve[:command]).map { fills[index].(_1) }
            run.commands << { phase: "serve", argv: argv }
            run.log.note "$ #{Program.display(argv)}"
            announce.(run, "serve started: #{Program.display(argv)}, waiting for #{URI.join(run.base_url.to_s, serve[:ready].to_s)}")
            # The program's streams stay open until the system stops, which
            # waits for them.
            out, = run.log.pipe
            err, = run.log.pipe
            begin
              pid = Process.spawn(run.env, [argv.first, argv.first], *argv.drop(1), out: out, err: err, pgroup: true, chdir: run.root)
            rescue SystemCallError => e
              in_service.(run) { raise StartError, "serve command #{Program.display(argv)} could not start: #{e.message}" }
            ensure
              out.close
              err.close
            end
            runs[index] = run.with(pid: pid)
            system = system.with(services: runs.dup)
          end
          # Each served service waits for its own ready at once; the first
          # that fails stops the start, and the rest with it.
          waits = Queue.new
          threads = served.map do |index|
            run = runs[index]
            serve = recipe.services[index].reach[:serve]
            argv = Program.words(serve[:command]).map { fills[index].(_1) }
            Thread.new do
              run.wait_ready(serve[:ready], serve[:timeout_ms], argv)
              run.timings[:serve_ms] = Request.since(started)
              waits << [index, nil]
            rescue StandardError => e
              waits << [index, e]
            end
          end
          served.size.times do
            index, error = waits.pop
            next unless error

            threads.each(&:kill)
            in_service.(runs[index]) { raise error }
          end

          if (setup = recipe.setup)
            primary = system.primary_service
            started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
            announce.(nil, "setup started")
            primary.log.note "# setup"
            # The rule holds from the start of setup, the system's first
            # client, so a setup that reaches for the program's command
            # line is refused where a step would be. The pass that follows
            # declares it again, for the process that runs the steps.
            release_reach = Reach.declare(recipe.steps_reach, environment.name)
            setup_result = nil #: untyped
            begin
              within("setup", setup[:timeout_ms]) do
                printing_to(primary.log, progress) do
                  services = system.services.to_h { [_1.name, Address.new(url: _1.base_url, port: _1.port, root: _1.root, dir: _1.dir, env: _1.env.dup)] }
                  answer = Reach.at("in setup") do
                    setup[:run].call(SetupSystem.new(name: environment.name, service: primary.name, root: primary.root, dir: primary.dir, tree: tree, url: primary.base_url,
                                                    port: primary.port, env: env_vars.merge(Program.step_env(primary)), services: services,
                                                    conditions: recipe.conditions.dup))
                  end
                  next if answer.nil?

                  problem = Program.setup_result_problem(answer)
                  raise StartError, problem if problem

                  setup_result = Program.frozen_setup_result(answer)
                end
              rescue StartError, Timeout::Error
                raise
              rescue StandardError => e
                raise StartError, "setup threw: #{e.message}"
              end
            ensure
              release_reach.call
            end
            system = system.with(setup_result: setup_result)
            system.timings[:setup_ms] = Request.since(started)
          end

          # A list command that fails, passes its limit, or prints what is
          # not a list fails no system: the record names why its list was not
          # read, and nothing of it counts.
          recipe.services.each_with_index do |service, index|
            run = runs[index]
            wanted = service.lists.select { _1[:kind] == "tables" ? tables : lists && tree == "head" }
            next unless run.events_path && wanted.any?

            started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
            places = {} #: Hash[String, Array[Hash[Symbol, untyped]]]
            listed = {} #: Hash[String, Hash[Symbol, untyped]]
            announce.(run, "lists started: #{wanted.map { |list| Program.display(list[:command].map { fills[index].(_1) }) }.join("; ")}")
            wanted.each do |list|
              list_argv = list[:command].map { fills[index].(_1) }
              run.commands << { phase: "lists", argv: list_argv }
              read = Program.read_list(list[:kind], list_argv, list[:timeout_ms], run.env, run.root, run.log)
              if read[:problem]
                listed[list[:kind]] = { entries: nil, error: read[:problem] }
              else
                listed[list[:kind]] = { entries: read[:entries].size, error: nil }
                places[list[:kind]] = read[:entries]
              end
            end
            run.timings[:lists_ms] = Request.since(started)
            # A tables list the system did not read leaves every table's
            # holding unknown, never state.
            marked = if places["tables"] then Events::Lists.tables_of(places["tables"])
                     elsif listed["tables"] then { unread: true }
                     else Events::NO_MARKED_TABLES
                     end
            runs[index] = run.with(places: places, listed: listed, tables: marked)
          end
          system = system.with(services: runs.dup)
          if runs.any? { _1.commands.any? } || recipe.setup
            if named
              announce.(nil, "#{runs.map { "#{_1.name} #{_1.base_url || "with no url"}" }.join(", ")}  (#{dir.delete_prefix("#{project}/")})")
            else
              main = runs.first
              timings = main.timings.merge(system.timings)
              phases = %w[build prepare serve setup lists].filter_map { |phase| (ms = timings[:"#{phase}_ms"]) && format("%s %.1fs", phase, ms / 1000.0) }
              log_shown = ("  (log #{main.log.path.delete_prefix("#{project}/")})" if main.log.written?)
              announce.(nil, "#{[*phases, *main.base_url].join(", ")}#{log_shown}")
            end
          end
          system
        rescue Unavailable => e
          system = system.with(services: runs.dup)
          system.stop
          system.remove_events
          raise Unavailable, "#{"service #{failing.name}: " if named && failing}#{e.message}"
        rescue StartError, Timeout::Error => e
          system = system.with(services: runs.dup)
          system.stop
          # A system that did not start keeps no events: no step read any.
          system.remove_events
          # The log of the service that failed, or the primary's, which
          # holds what setup printed.
          log = (failing || system.primary_service).log
          tail = log.written? ? File.readlines(log.path).last(20).join.chomp : ""
          # A command the message names can hold the system's {token}.
          cause = shown.redact_string(e.message)
          if failing
            index = runs.index { _1.name == failing.name }.to_i
            runs[index] = runs[index].with(error: cause)
            system = system.with(services: runs.dup)
          end
          cause = "service #{failing.name}: #{cause}" if named && failing
          message = "the program did not start for system #{environment.name}: #{cause}#{". The end of #{log.path.delete_prefix("#{project}/")}:\n#{tail}" unless tail.empty?}"
          raise StartFailed.new(message, system, cause)
        end
      end

      # Where `root` puts a service's code, as the TypeScript engine says
      # it: a directory inside the repository is part of the tree, which
      # `nuka run --base` builds again from the base's tree, and one
      # outside it is a checkout, the same directory whichever tree a system
      # runs. Where the code is decides, rather than how the config is
      # written. `root` is as the program writes it, relative to
      # `tree_root` (head's project root, whichever tree a system runs, so
      # a checkout is head's directory and a tree directory keeps its place
      # in the tree: Program.service_directory) or absolute; nil is a
      # service with `external: true`. `repository_root` is in the same
      # terms as `tree_root`. A tree service's path is relative to
      # `tree_root`, "." for the root itself; a checkout's is absolute.
      # Pure.
      #: (String?, String, String) -> Hash[Symbol, untyped]
      def self.service_code(root, tree_root, repository_root)
        return { kind: "external" } if root.nil?

        absolute = File.expand_path(root, tree_root)
        from_repository = Pathname(absolute).relative_path_from(Pathname(repository_root)).to_s
        return { kind: "checkout", path: absolute } if from_repository == ".." || from_repository.start_with?("../")

        from_tree = Pathname(absolute).relative_path_from(Pathname(tree_root)).to_s
        { kind: "tree", path: from_tree }
      end

      # A checkout's commit and whether it had an uncommitted change, an
      # untracked file included, from `git status --porcelain=v2 --branch`
      # in it, as the TypeScript engine reads it: both nil in no
      # repository, before the first commit, or when git does not answer.
      # A dirty checkout fails nothing; the summary says so.
      #: (String) -> Hash[Symbol, untyped]
      def self.checkout_state(dir)
        status, ok = Open3.capture2("git", "-C", dir, "status", "--porcelain=v2", "--branch", "--untracked-files=normal", err: File::NULL)
        ok.success? ? checkout_state_of(status) : { commit: nil, dirty: nil }
      rescue SystemCallError
        { commit: nil, dirty: nil }
      end

      # The commit git's status header names, and whether a line other than
      # a header follows. Pure.
      #: (String) -> Hash[Symbol, untyped]
      def self.checkout_state_of(status)
        lines = status.lines.map(&:chomp).reject(&:empty?)
        oid = lines.find { _1.start_with?("# branch.oid ") }&.delete_prefix("# branch.oid ")&.strip
        return { commit: nil, dirty: nil } if oid.nil? || oid == "(initial)"

        { commit: oid, dirty: lines.any? { !_1.start_with?("#") } }
      end

      # The directory a service's commands run in, absolute, in the tree at
      # `tree_root`: a tree service's place in it, or the checkout every
      # tree shares. A service nukadoko only reaches runs no command, so
      # the tree's root stands in.
      #: (Hash[Symbol, untyped], String) -> String
      def self.service_directory(code, tree_root)
        case code[:kind]
        when "checkout" then code[:path].to_s
        when "tree" then File.expand_path(code[:path].to_s, tree_root)
        else tree_root
        end
      end

      # The root of the git repository `tree_root` is in, in `tree_root`'s
      # own terms (not resolved through a link where `tree_root` is not), or
      # `tree_root` when it is in none: then every directory outside the
      # tree is a checkout.
      #: (String) -> String
      def self.repository_root_of(tree_root)
        top, status = Open3.capture2("git", "rev-parse", "--show-toplevel", chdir: tree_root, err: File::NULL)
        top = top.strip
        return tree_root if !status.success? || top.empty?

        real = File.realpath(tree_root)
        File.expand_path(Pathname(top).relative_path_from(Pathname(real)).to_s, tree_root)
      rescue SystemCallError
        tree_root
      end

      # A service of a system whose root names no directory: a checkout a
      # run needs and does not have is named before anything builds, so a
      # missing clone reads as one rather than as a build that failed in a
      # directory that is not there.
      #: (Array[[String, Recipe]], String) -> Array[Hash[Symbol, String]]
      def self.missing_service_roots(systems, tree_root)
        systems.flat_map do |name, recipe|
          recipe.services.filter_map do |service|
            root = service.root
            next if root.nil? || root == "." || File.directory?(File.expand_path(root, tree_root))

            { system: name, service: service.name, root: root }
          end
        end
      end

      #: (Hash[Symbol, String]) -> String
      def self.describe_missing_service_root(missing) = "system #{missing[:system]}: service #{missing[:service]} runs in #{missing[:root]}, which is no directory"

      #: (Hash[Symbol, String], String) -> String
      def self.missing_service_root_fix(missing, file)
        "Check out service #{missing[:service]}'s code at #{missing[:root]}, or point its root in #{file} at the directory that holds it."
      end

      # The refusal for the systems a command is about to start, before any
      # of them builds: every missing root in one message, and the edit for
      # the first. nil when every root is there.
      #: (Array[[String, Recipe]], String, String) -> Refusal?
      def self.service_root_refusal(systems, tree_root, file)
        missing = missing_service_roots(systems, tree_root)
        return nil if missing.empty?

        Refusal.new("program-service-root-missing", "#{missing.map { describe_missing_service_root(_1) }.join("; ")}; nothing ran",
                    fix: missing_service_root_fix(missing.first, file))
      end

      # One service as setup and a step's `services` read it, its entry in
      # the system's address book: where it answers, the directory its
      # commands run in, its own directory, and its env, placeholders
      # filled. The TypeScript engine names it ProgramService.
      Address = Data.define(
        :url, #: String?
        :port, #: Integer?
        :root, #: String
        :dir, #: String
        :env, #: Hash[String, String]
      )

      # What setup receives once its program answers, and a url function
      # as it is asked, as the TypeScript engine's ProgramSystem names it.
      # `service` is the service it answers for: the primary for setup.
      # `services` is every service of the system by name, empty for a url
      # function, which runs before every address is known.
      # `env` is what the steps' env fixture holds: the environment's env
      # files, then the primary service's env with its placeholders filled,
      # minus the variables whose value names {events}. setup is the
      # program's first client, so it reads what a step reads, down to a
      # test API key an env file keeps for a shared environment.
      # `conditions` are the facts a scenario's @with: and @without: tags
      # name, which setup switches for the system it is making, so a
      # scenario names a switch with a tag and no step branches on the
      # environment.
      SetupSystem = Data.define(
        :name, #: String
        :service, #: String
        :root, #: String
        :dir, #: String
        :tree, #: String
        :url, #: String?
        :port, #: Integer?
        :env, #: Hash[String, String]
        :services, #: Hash[String, Address]
        :conditions, #: Hash[String, untyped]
      )

      # Why a system did not start, in the TypeScript engine's words.
      class StartError < StandardError; end

      # A base system with no URL to reach: it runs no cell, and nothing failed.
      class Unavailable < StandardError; end

      # A system that did not start: the message program-start-failed
      # carries, and the system as far as it got, which run.json names with
      # its cause.
      class StartFailed < StandardError
        attr_reader :system #: System
        attr_reader :cause_text #: String

        #: (String, System, String) -> void
        def initialize(message, system, cause_text)
          super(message)
          @system = system
          @cause_text = cause_text
        end
      end

      # argv as a shell would read it back, for a message and the log.
      #: (Array[String]) -> String
      def self.display(argv) = argv.map { Selection.shell_word(_1) }.join(" ")

      # A command's words: an Array as written, a String split on whitespace.
      #: (String | Array[String]) -> Array[String]
      def self.words(command) = command.is_a?(Array) ? command.map(&:to_s) : command.to_s.split

      # Each placeholder with its value; one with none is left as written,
      # which placeholder_gaps has already refused.
      #: (String, Hash[String, String], Hash[String, untyped]) -> String
      def self.filled(text, values, conditions)
        text.gsub(PLACEHOLDER) do
          name = Regexp.last_match(1).to_s
          name.start_with?("condition.") ? conditions.fetch(name.delete_prefix("condition."), "").to_s : values.fetch(name, "{#{name}}")
        end
      end

      # Runs one list command to its end and reads what it printed: the
      # list's entries (`{ entries: }`), or why it was not read
      # (`{ problem: }`). A failure is the list's and never the system's.
      #: (String, Array[String], Integer, Hash[String, String], String, ProgramLog) -> Hash[Symbol, untyped]
      def self.read_list(kind, argv, timeout_ms, env, root, log)
        phase = "lists.#{kind}"
        reader, writer = IO.pipe
        bytes = 0
        chunks = [] #: Array[String]
        drain = Thread.new do
          loop do
            chunk = reader.readpartial(65_536)
            bytes += chunk.bytesize
            chunks << chunk if bytes <= LIST_OUTPUT_CAP_BYTES
          end
        rescue EOFError, IOError
          nil
        end
        begin
          run_to_end(phase, argv, timeout_ms, env, root, log, out: writer)
        rescue StartError => e
          return { problem: e.message }
        ensure
          writer.close
          drain.join
          reader.close
        end
        return { problem: "#{phase} command #{display(argv)} printed more than 16 MiB" } if bytes > LIST_OUTPUT_CAP_BYTES

        read = Events::Lists.parse(kind, chunks.join.force_encoding(Encoding::UTF_8).scrub)
        read[:problem] ? { problem: "#{phase} command #{display(argv)} printed a line that is not one entry of the list: #{read[:problem]}" } : read
      end

      # Runs one build, prepare, or list command to its end in the tree's
      # root, its stderr in the system's log and its stdout in `out` (the
      # log unless a list reads it), its process group stopped at its limit.
      # It returns once what it printed is in the log, so the next
      # command's line comes after it.
      #: (String, Array[String], Integer, Hash[String, String], String, ProgramLog, ?out: IO?) -> void
      def self.run_to_end(phase, argv, timeout_ms, env, root, log, out: nil)
        shown = display(argv)
        log.note "$ #{shown}"
        stdout, stdout_drain = out ? [out, nil] : log.pipe
        stderr, stderr_drain = log.pipe
        begin
          begin
            pid = Process.spawn(env, [argv.first, argv.first], *argv.drop(1), out: stdout, err: stderr, pgroup: true, chdir: root)
          rescue SystemCallError => e
            raise StartError, "#{phase} command #{shown} could not start: #{e.message}"
          ensure
            stdout.close unless out
            stderr.close
          end
          deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + (timeout_ms / 1000.0)
          loop do
            _, status = Process.waitpid2(pid, Process::WNOHANG)
            if status
              return if status.success?

              exit = status.signaled? ? "on SIG#{Signal.signame(status.termsig.to_i)}" : "with code #{status.exitstatus}"
              raise StartError, "#{phase} command #{shown} exited #{exit}"
            end
            if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
              begin
                Process.kill("TERM", -pid)
                Process.wait(pid)
              rescue Errno::ESRCH, Errno::ECHILD, Errno::EPERM
                nil
              end
              raise StartError, "#{phase} command #{shown} did not finish within #{timeout_ms} ms (timeout_ms)"
            end
            sleep 0.05
          end
        ensure
          log.settle([stdout_drain, stderr_drain].compact)
        end
      end

      # The port a request to `url` goes to: the one it writes, or its scheme's.
      #: (String) -> Integer
      def self.url_port(url) = URI(url).port || (url.start_with?("https:") ? 443 : 80)

      # Why `url` cannot be a system's URL: only http: and https: reach the
      # system, and a user or a password in it would print in every record.
      # The reason never quotes the URL, for that password.
      #: (String) -> String?
      def self.url_problem(url)
        http = 'must be an http: or https: URL, such as "http://localhost:3000"'
        parsed = URI.parse(url)
        return http unless %w[http https].include?(parsed.scheme) && parsed.host && !parsed.host.empty?
        return nil unless parsed.userinfo

        "must not hold a user or a password: every record names the system's URL; a step sends credentials itself, from an env file"
      rescue URI::InvalidURIError
        http
      end

      # A URL as another tree's pass compares it: the same URL written two
      # ways reads as one key, and the key says nothing of what the URL
      # holds. A base tree learns head's URLs through a file in the run
      # directory, and a URL can carry a token in its query, which every
      # record redacts, so the key is a digest: the base needs only to know
      # whether its own url function answered with head's.
      #: (String) -> String
      def self.url_key(url)
        Digest::SHA256.hexdigest(URI.parse(url).normalize.to_s)
      rescue URI::InvalidURIError
        Digest::SHA256.hexdigest(url)
      end

      # `count` free ports, each held open until all are taken, so no two
      # are the same.
      #: (Integer) -> Array[Integer]
      def self.free_ports(count)
        servers = Array.new(count) { TCPServer.new("127.0.0.1", 0) }
        servers.map { _1.addr[1] }.tap { servers.each(&:close) }
      end

      # A port the program names is checked before it starts: one something
      # already answers on would send every request to a server nukadoko
      # did not start.
      #: (Integer) -> Integer
      def self.unanswered(port)
        begin
          TCPSocket.new("localhost", port).close
        rescue SystemCallError
          return port
        end
        raise StartError, %(something already answers on port #{port}, so every request would reach a server nukadoko did not start; stop it, or write port: "auto")
      end

      private

      # A service's build, once per run for its root and commands: a system
      # whose build already ran for another system waits on nothing and
      # notes it in the service's log.
      #: (ServiceRecipe, Service, String, ^(String) -> void) -> Integer?
      def build(service, run, name, announce)
        return if service.build.empty?

        commands = service.build.map { |entry| [entry[:command].map { Program.filled(_1, { "root" => run.root }, {}) }, entry[:timeout_ms]] }
        key = JSON.generate([run.root, commands.map(&:first)])
        if (earlier = @builds[key])
          run.log.note "# build: the same commands already ran for system #{earlier[0]}"
          raise StartError, "the build failed in system #{earlier[0]}" if earlier[1]

          return
        end
        started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        announce.("build started: #{commands.map { |argv, _| Program.display(argv) }.join("; ")}")
        begin
          commands.each do |argv, timeout_ms|
            run.commands << { phase: "build", argv: argv }
            Program.run_to_end("build", argv, timeout_ms, ENV.to_h, run.root, run.log)
          end
        rescue StartError
          @builds[key] = [name, "failed"]
          raise
        end
        @builds[key] = [name, nil]
        Request.since(started)
      end

      # A url function's answer, under its limit, checked by the rule a
      # written url is checked by when the file is read. What it prints
      # goes to the log and to `progress`.
      #: (Hash[Symbol, untyped], SetupSystem, String, ProgramLog, Run::progress?) -> String
      def reach_url(reach, place, tree, log, progress)
        url = reach[:url]
        return url.to_s unless url.respond_to?(:call)

        answer = within("the url function", reach[:timeout_ms]) { printing_to(log, progress) { url.call(place) } }
        if answer.nil? || answer.to_s.empty?
          raise Unavailable, "its url function gave no URL for the base" if tree == "base"

          raise StartError, "the url function gave no URL"
        end
        problem = Program.url_problem(answer.to_s)
        raise StartError, "the url function's answer #{problem}" if problem

        answer.to_s
      end

      # Runs a setup or a url function under its limit. Ruby's Timeout stops
      # it where it is, which the TypeScript engine cannot do.
      #: [T] (String, Integer) { (Numeric) -> T } -> T
      def within(what, timeout_ms, &)
        Timeout.timeout(timeout_ms / 1000.0, &)
      rescue Timeout::Error
        raise StartError, "#{what} did not finish within #{timeout_ms} ms (timeout_ms)"
      end

      # Runs a setup or a url function with what it prints on $stdout and
      # $stderr sent to the log and to `progress`, line by line and
      # redacted, as the TypeScript engine sends it: the function runs in
      # nukadoko's own process, where a `{token}` it prints would reach the
      # terminal as it is, and `nuka run --json`'s stdout is the envelope.
      # A write straight to STDOUT or STDERR is not seen.
      #: [T] (ProgramLog, Run::progress?) { () -> T } -> T
      def printing_to(log, progress)
        writer, drain = log.pipe(echo: progress)
        out = $stdout
        err = $stderr
        $stdout = writer
        $stderr = writer
        yield
      ensure
        $stdout = out if out
        $stderr = err if err
        writer&.close
        log.settle([drain]) if drain
      end
    end

    # One started service of a system: where it answers, its env, its log,
    # and what it ran. `timings` gains each phase as it ends. `pid` is the
    # process group nukadoko serves; `events_path` the file it appends its
    # execution events to when it names {events}.
    Service = Data.define(
      :name, #: String
      :code, #: Hash[Symbol, untyped]
      :root, #: String
      :dir, #: String
      :base_url, #: String?
      :port, #: Integer?
      :pid, #: Integer?
      :log, #: ProgramLog
      :env, #: Hash[String, String]
      :events_path, #: String?
      :commands, #: Array[Hash[Symbol, untyped]]
      :timings, #: Hash[Symbol, Integer]
      :places, #: Hash[String, Array[Hash[Symbol, untyped]]]
      :listed, #: Hash[String, Hash[Symbol, untyped]]
      :tables, #: Hash[Symbol, untyped]
      :error, #: String?
    )

    class Service
      # The service's program.log, once anything was written to it.
      #: () -> String?
      def log_path = (log.path if log.written?)

      # Ready once `path` answers 2xx, as in the TypeScript engine: a 404 or
      # a 503 from a server still starting is not a program that can take
      # requests. A program that exits first, or never answers 2xx within
      # `timeout_ms`, stops the system.
      # A redirect is an answer, not ready: following one would let a ready
      # path that sends the check elsewhere answer for the program.
      #: (String, Integer, Array[String]) -> void
      def wait_ready(path, timeout_ms, argv)
        uri = URI.join(base_url.to_s, path)
        deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + (timeout_ms / 1000.0)
        last = nil #: String?
        shown = Program.display(argv)
        loop do
          if pid && (status = Process.waitpid2(pid, Process::WNOHANG)&.last)
            exit = status.signaled? ? "on #{Signal.signame(status.termsig.to_i).then { "SIG#{_1}" }}" : "with code #{status.exitstatus}"
            raise Program::StartError, "serve command #{shown} exited #{exit} before #{uri} answered"
          end
          remaining = deadline - Process.clock_gettime(Process::CLOCK_MONOTONIC)
          if remaining <= 0
            raise Program::StartError, "serve command #{shown} did not answer #{uri} with a 2xx status within #{timeout_ms} ms (timeout_ms)#{"; #{last}" if last}"
          end
          begin
            response = Net::HTTP.start(uri.host.to_s, uri.port, open_timeout: [remaining, 2].min, read_timeout: [remaining, 2].min) { _1.get("#{uri.path}#{"?#{uri.query}" if uri.query}") }
            return if response.code.start_with?("2")

            location = response["location"]
            last = if response.code.start_with?("3") && location
                     "the last answer was #{response.code}, a redirect to #{location}, which the ready check does not follow"
                   else "the last answer was #{response.code}"
                   end
          rescue SystemCallError, IOError, Net::OpenTimeout, Net::ReadTimeout
            nil
          end
          sleep 0.1
        end
      end

      # Sends the service's process group SIGTERM, the first half of a stop.
      #: () -> void
      def terminate
        Process.kill("TERM", -pid) if pid
      rescue Errno::ESRCH, Errno::EPERM
        nil
      end

      # Waits for the service's process, then puts what it printed last in
      # the log before anything reads it, and closes the log.
      #: () -> void
      def finish
        begin
          Process.wait(pid) if pid
        rescue Errno::ECHILD
          nil
        end
        log.settle
        log.close
      end

      # Removes the events file and its directory, once its lines are read.
      #: () -> void
      def remove_events
        return unless events_path

        dir = File.dirname(events_path.to_s)
        Program::EVENTS_DIRS.delete(dir)
        FileUtils.rm_rf(dir)
      end
    end

    # A started program: the prefix of every trace id its steps carry, its
    # services, and the one the steps reach. `timings` gains setup_ms, and
    # stop_ms at its stop. `secrets` are the system's own, its {token} as
    # SYSTEM_TOKEN and its trace ids kept, which every record redacts with.
    System = Data.define(
      :trace_prefix, #: String
      :timings, #: Hash[Symbol, Integer]
      :secrets, #: Secrets
      :primary, #: String
      :services, #: Array[Service]
      # What the system's setup gave back, which the setup_result fixture
      # hands a step; nil for a system whose program declares no setup, or
      # whose setup gave nothing back. One value per system.
      :setup_result, #: untyped
      # What the system declares with stepsReach, which the pass holds every
      # step, fixture, and hook to: "url" or "any".
      :steps_reach, #: String
    )

    class System
      # The service the steps reach.
      #: () -> Service
      def primary_service = services.find { _1.name == primary } || raise("no service #{primary} in the system")

      # Each service with a URL as a step's trace reaches it, in the
      # program's order: a request to a stamped one gets the step's
      # traceparent. A service with `external: true` is a third party's,
      # which nukadoko sends no header it did not expect.
      #: () -> Array[Hash[Symbol, untyped]]
      def trace_origins = services.select(&:base_url).map { { url: _1.base_url.to_s, service: _1.name, stamped: _1.code[:kind] != "external" } }

      # Each service with a URL by name: the reader of its log, or nil for
      # one at a `url`, whose log nukadoko does not read.
      #: () -> Hash[String, Trace::Log?]
      def program_logs
        services.select(&:base_url).to_h do |service|
          path = service.pid && service.log_path
          [service.name, path ? Trace::Log.new(path, trace_prefix, service.name) : nil]
        end
      end

      # Every service's process group gets SIGTERM at once, and the stop
      # waits for each.
      #: () -> void
      def stop
        started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        services.each(&:terminate)
        services.each(&:finish)
        timings[:stop_ms] = Request.since(started) if services.any?(&:pid)
      end

      #: () -> void
      def remove_events = services.each(&:remove_events)
    end
  end
end
