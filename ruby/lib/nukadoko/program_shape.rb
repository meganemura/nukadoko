# frozen_string_literal: true
# rbs_inline: enabled

# The shape of what the program lambda of nukadoko.config.rb returns, as
# the TypeScript engine's program schema reads it: every key is one this
# engine reads, every value is one it can use, and `serve` gets its
# defaults. A key the program does not know is refused, never skipped: a
# misspelt `ready` left the system ready on any answer from "/", which no
# record would show. A key the TypeScript engine reads and this one does
# not yet is refused too, naming it, so a program never describes a step
# that silently does not happen. Boundary: shape only; starting the
# program is Program's.
module Nukadoko
  module Engine
    module ProgramShape
      MAX_TIMEOUT_MS = 2_147_483_647
      DEFAULT_SERVE_TIMEOUT_MS = 60_000
      ENVIRONMENT_NAME = /\A[a-z0-9_-]+\z/
      CONDITION_NAME = /\A[A-Za-z0-9_.-]+\z/
      CONDITION_VALUE = /\A[^\s@]+\z/
      SERVICE_NAME = /\A[a-z0-9_-]+\z/

      SERVE_KEYS = %i[command port ready timeout_ms].freeze
      PROGRAM_KEYS = %i[build prepare serve url env setup lists stepsReach].freeze
      # How far the code that runs with the scenarios may reach into the
      # program: a service URL only, or the program's command line too.
      STEPS_REACH = %w[url any].freeze
      LIST_KEYS = %i[routes flags tables].freeze
      TOP_KEYS = [*PROGRAM_KEYS, :services, :primary, :environments, :defaultEnvironments].freeze
      ENVIRONMENT_KEYS = [*PROGRAM_KEYS, :conditions, :policy, :envFiles, :version, :services].freeze
      COMMAND_KEYS = %i[command timeout_ms].freeze
      # What one service is, under services: how nukadoko builds, prepares,
      # and starts it, or where it reaches it.
      SERVICE_KEYS = %i[build prepare serve url env lists root external].freeze
      # What an environment changes of one service.
      ENVIRONMENT_SERVICE_KEYS = %i[build prepare serve url env lists root].freeze
      # The fields that belong to one service alone: env is the program's
      # too, under every service's own.
      SERVICE_ONLY_KEYS = %i[build prepare serve url lists].freeze
      # The fields external: true leaves a service without.
      NOT_EXTERNAL_KEYS = %i[root build prepare serve env lists].freeze
      EXTERNAL_WHY = "is not a field of a service with external: true, which nukadoko only reaches at its url and runs nothing of"

      # The program with `serve`'s defaults filled, or a Refusal naming
      # each problem, as `Invalid program at <file>: program.<path>: <why>`.
      #: (Hash[Symbol, untyped], String) -> Hash[Symbol, untyped]
      def self.read(program, file)
        issues = [] #: Array[String]
        read = fields(program, TOP_KEYS, [], issues)
        read[:services] = services(program[:services], SERVICE_KEYS, ["services"], issues) if program.key?(:services)
        environments = program[:environments]
        if environments.is_a?(Hash)
          read[:environments] = environments.to_h do |name, environment|
            issues << "environments.#{name}: must be a name of lowercase letters, digits, \"_\", or \"-\"" unless name.to_s.match?(ENVIRONMENT_NAME)
            next [name, environment] unless environment.is_a?(Hash)

            at = ["environments", name.to_s]
            level = fields(environment, ENVIRONMENT_KEYS, at, issues)
            level[:services] = services(environment[:services], ENVIRONMENT_SERVICE_KEYS, [*at, "services"], issues) if environment.key?(:services)
            [name, level]
          end
        elsif !environments.nil?
          issues << "environments: must be a Hash of environment names to environments"
        end
        default_environments(program, issues)
        services_shaped(read, issues)
        return read if issues.empty?

        message = issues.map { _1.start_with?("unknown key") ? _1 : "program.#{_1}" }.join("; ")
        raise Refusal.new("config-invalid", "Invalid program at #{file}: #{message}", fix: "Correct the fields the message names in #{file}.")
      end

      # One level's fields: the keys it may hold, each value checked, and
      # `serve` with its defaults.
      #: (Hash[Symbol, untyped], Array[Symbol], Array[String], Array[String]) -> Hash[Symbol, untyped]
      def self.fields(level, keys, path, issues)
        at = ->(key) { [*path, key.to_s].join(".") }
        unknown = level.keys.map(&:to_sym) - keys
        issues << "unknown key(s): #{unknown.map { described(_1, keys) }.join(", ")}" if unknown.any?
        read = level.dup
        read[:serve] = serve(level[:serve], at.(:serve), issues) if level.key?(:serve)
        %i[build prepare].each { commands(level[_1], at.(_1), issues) if level.key?(_1) }
        url(level[:url], at.(:url), issues) if level.key?(:url)
        lists(level[:lists], at.(:lists), issues) if level.key?(:lists)
        setup(level[:setup], at.(:setup), issues) if level.key?(:setup)
        if level.key?(:serve) && level.key?(:url)
          issues << "#{at.(:url)}: serve and url are two ways to reach the program: serve starts it, url names one nukadoko does not start. Keep one."
        end
        issues << %(#{at.(:policy)}: must be "read-only") if level.key?(:policy) && level[:policy].to_s != "read-only"
        if level.key?(:stepsReach) && !STEPS_REACH.include?(level[:stepsReach].to_s)
          issues << %(#{at.(:stepsReach)}: must be "url" (a step reaches each service only at its URL) or "any")
        end
        issues << "#{at.(:version)}: must be a lambda returning a String" if level.key?(:version) && !level[:version].respond_to?(:call)
        env(level[:env], at.(:env), issues) if level.key?(:env)
        conditions(level[:conditions], at.(:conditions), issues) if level.key?(:conditions)
        if level.key?(:envFiles) && !(level[:envFiles].is_a?(Array) && level[:envFiles].all?(String))
          issues << "#{at.(:envFiles)}: must be an Array of file names"
        end
        read
      end

      # Each service's fields, by name, as `keys` allows them: a service of
      # the top level, or what an environment changes of one.
      #: (option, Array[Symbol], Array[String], Array[String]) -> option
      def self.services(services, keys, path, issues)
        # @type var services: untyped
        unless services.is_a?(Hash)
          issues << "#{path.join(".")}: must be a Hash of service names to services"
          return services
        end

        services.to_h do |name, service|
          where = [*path, name.to_s]
          unless service.is_a?(Hash)
            issues << "#{where.join(".")}: must be a Hash of the service's fields"
            next [name, service]
          end

          read = fields(service, keys, where, issues)
          if service.key?(:root) && !(service[:root].is_a?(String) && !service[:root].empty?)
            issues << "#{where.join(".")}.root: must name a directory; leave it out for the tree's root"
          end
          external(service, where.join("."), issues) if service.key?(:external)
          [name, read]
        end
      end

      # A service nukadoko only reaches has a url and nothing else: it runs
      # none of its commands and starts no process to give an env.
      #: (Hash[Symbol, untyped], String, Array[String]) -> void
      def self.external(service, at, issues)
        return issues << "#{at}.external: must be true, or left out" unless service[:external] == true

        NOT_EXTERNAL_KEYS.each { issues << "#{at}.#{_1}: #{EXTERNAL_WHY}" if service.key?(_1) }
        issues << "#{at}.url: is required for a service with external: true: it is where nukadoko reaches the service" unless service.key?(:url)
      end

      # services replaces the top level's service fields, never sits beside
      # them, so one system has one way to be written; with more than one
      # service, primary names the one the steps reach; an environment
      # changes only services the top level names; and no two services of
      # one system take the same fixed port.
      #: (Hash[Symbol, untyped], Array[String]) -> void
      def self.services_shaped(program, issues)
        services = program[:services]
        environments = (program[:environments].is_a?(Hash) ? program[:environments] : {}).select { _2.is_a?(Hash) }.to_h { [_1.to_s, _2] }
        unless services.is_a?(Hash)
          return if program.key?(:services)

          issues << "primary: names one of services, and this program writes none: leave it out, or write services" if program.key?(:primary)
          environments.each do |name, environment|
            next unless environment.key?(:services)

            issues << "environments.#{name}.services: changes services, and this program writes none: write the fields the environment changes beside it"
          end
          return
        end
        SERVICE_ONLY_KEYS.each do |key|
          issues << "#{key}: is a field of one service, and this program writes services: move it under services.<name>" if program.key?(key)
        end
        names = services.keys.map(&:to_s)
        issues << "services: must name at least one service; leave it out for a program of one" if names.empty?
        names.each { issues << %(services.#{_1}: must be a service name of lowercase letters, digits, "_", or "-") unless _1.match?(SERVICE_NAME) }
        listed = names.map { %("#{_1}") }.join(", ")
        if !program.key?(:primary)
          issues << "primary: must name the service the steps reach, one of #{listed}, since services names more than one" if names.size > 1
        elsif !names.include?(program[:primary].to_s)
          issues << %(primary: names "#{program[:primary]}", which is no service of this program (it has #{listed}))
        end
        environments.each do |environment_name, environment|
          SERVICE_ONLY_KEYS.each do |key|
            next unless environment.key?(key)

            issues << "environments.#{environment_name}.#{key}: is a field of one service, and this program writes services: move it under environments.#{environment_name}.services.<name>"
          end
          overlays = environment[:services].is_a?(Hash) ? environment[:services] : {}
          overlays.each do |name, overlay|
            at = "environments.#{environment_name}.services.#{name}"
            service = services.find { |key, _| key.to_s == name.to_s }&.last
            next issues << %(#{at}: names "#{name}", which is no service of this program (it has #{listed})) unless service
            next unless service.is_a?(Hash) && service[:external] == true && overlay.is_a?(Hash)

            overlay.each_key { issues << "#{at}.#{_1}: #{EXTERNAL_WHY}" unless _1.to_sym == :url }
          end
        end
        ports_shared(services, environments, issues)
      end

      # No two services of one system take the same fixed port. The top
      # level's ports are checked once, for the default system; an
      # environment's only where it writes a port of its own, so a clash
      # the top level makes is named once.
      #: (Hash[untyped, untyped], Hash[String, Hash[Symbol, untyped]], Array[String]) -> void
      def self.ports_shared(services, environments, issues)
        systems = [["default", nil], *environments.map { |name, environment| [name, environment[:services].is_a?(Hash) ? environment[:services].transform_keys(&:to_s) : {}] }] #: Array[[String, Hash[String, untyped]?]]
        systems.each do |system, overlays|
          # Reserve inherited ports before checking any override, regardless
          # of where the service appears in the build order.
          taken = {} #: Hash[Integer, String]
          to_check = {} #: Hash[String, Integer]
          services.each do |key, service|
            name = key.to_s
            overlay = overlays&.[](name)
            own = overlay.is_a?(Hash) && (overlay.key?(:serve) || overlay.key?(:url))
            serve = own ? overlay[:serve] : (service.is_a?(Hash) ? service[:serve] : nil)
            port = serve.is_a?(Hash) ? serve[:port] : nil #: untyped
            next unless port.is_a?(Integer)

            if overlays && !own
              taken[port] ||= name
            else
              to_check[name] = port
            end
          end
          to_check.each do |name, port|
            other = taken[port]
            if other
              at = overlays.nil? ? "services.#{name}.serve.port" : "environments.#{system}.services.#{name}.serve.port"
              issues << %(#{at}: is #{port}, which service #{other} takes too in system #{system}: two services cannot answer on one port; write port: "auto" for one of them)
            end
            taken[port] ||= name
          end
        end
      end

      # A key it does not know, with the known key it matches when only its
      # case differs: that is a fact about the shape, not a guess.
      #: (Symbol, Array[Symbol]) -> String
      def self.described(key, known)
        match = known.find { _1.to_s.casecmp?(key.to_s) }
        match ? %(#{key} (did you mean "#{match}"?)) : key.to_s
      end

      #: (option, String, Array[String]) -> option
      def self.serve(serve, at, issues)
        # @type var serve: untyped
        unless serve.is_a?(Hash)
          issues << "#{at}: must be a Hash with command, and port, ready, and timeout_ms when they differ from the defaults"
          return serve
        end
        unknown = serve.keys.map(&:to_sym) - SERVE_KEYS
        issues << "unknown key(s): #{unknown.map { described(_1, SERVE_KEYS) }.join(", ")}" if unknown.any?
        issues << "#{at}.command: must name a program to run, as a String or an Array of words" unless command?(serve[:command])
        port = serve.fetch(:port, "auto")
        unless port == "auto" || (port.is_a?(Integer) && port.between?(1, 65_535))
          issues << %(#{at}.port: must be "auto" or a port number from 1 to 65535)
        end
        ready = serve.fetch(:ready, "/")
        problem = ready.is_a?(String) ? ready_problem(ready) : 'must be a path starting with "/"'
        issues << "#{at}.ready: #{problem}" if problem
        timeout = serve.fetch(:timeout_ms, DEFAULT_SERVE_TIMEOUT_MS)
        problem = timeout_problem(timeout)
        issues << "#{at}.timeout_ms: #{problem}" if problem
        { **serve, port: port, ready: ready, timeout_ms: timeout }
      end

      # A build or prepare list: each entry a command, or a command with a
      # timeout_ms of its own.
      #: (option, String, Array[String]) -> void
      def self.commands(list, at, issues)
        # @type var list: untyped
        return issues << "#{at}: must be an Array of commands" unless list.is_a?(Array)

        list.each_with_index do |entry, index|
          where = "#{at}.#{index}"
          if entry.is_a?(Hash)
            unknown = entry.keys.map(&:to_sym) - COMMAND_KEYS
            issues << "unknown key(s): #{unknown.map { described(_1, COMMAND_KEYS) }.join(", ")}" if unknown.any?
            problem = entry.key?(:timeout_ms) ? timeout_problem(entry[:timeout_ms]) : nil
            issues << "#{where}.timeout_ms: #{problem}" if problem
            entry = entry[:command]
            where = "#{where}.command"
          end
          issues << "#{where}: must name a program to run, as a String or an Array of words" unless command?(entry)
        end
      end

      # `lists`: one command per kind of list the program prints, each a
      # build entry's shape.
      #: (option, String, Array[String]) -> void
      def self.lists(lists, at, issues)
        # @type var lists: untyped
        return issues << "#{at}: must be a Hash of routes, flags, or tables to a command" unless lists.is_a?(Hash)

        unknown = lists.keys.map(&:to_sym) - LIST_KEYS
        issues << "unknown key(s): #{unknown.map { described(_1, LIST_KEYS) }.join(", ")}" if unknown.any?
        lists.each { |kind, entry| commands([entry], "#{at}.#{kind}", issues) if LIST_KEYS.include?(kind.to_sym) }
      end

      #: (option) -> bool
      def self.command?(command)
        # @type var command: untyped
        words = command.is_a?(Array) ? command : command.to_s.split
        (command.is_a?(String) || (command.is_a?(Array) && command.all?(String))) && !words.first.to_s.empty?
      end

      # A program nukadoko does not start: a URL, a lambda that returns one,
      # or `{ resolve:, timeout_ms: }`.
      #: (option, String, Array[String]) -> void
      def self.url(url, at, issues)
        # @type var url: untyped
        if url.is_a?(String)
          problem = Program.url_problem(url)
          issues << "#{at}: #{problem}" if problem
        elsif url.is_a?(Hash)
          unknown = url.keys.map(&:to_sym) - %i[resolve timeout_ms]
          issues << "unknown key(s): #{unknown.map { described(_1, %i[resolve timeout_ms]) }.join(", ")}" if unknown.any?
          issues << "#{at}.resolve: must be a lambda returning a URL" unless url[:resolve].respond_to?(:call)
          problem = url.key?(:timeout_ms) ? timeout_problem(url[:timeout_ms]) : nil
          issues << "#{at}.timeout_ms: #{problem}" if problem
        elsif !url.respond_to?(:call)
          issues << "#{at}: must be a URL or a lambda returning one"
        end
      end

      # A lambda run once the program answers, or `{ run:, timeout_ms: }`.
      #: (option, String, Array[String]) -> void
      def self.setup(setup, at, issues)
        # @type var setup: untyped
        return if setup.respond_to?(:call)
        return issues << "#{at}: must be a lambda" unless setup.is_a?(Hash)

        unknown = setup.keys.map(&:to_sym) - %i[run timeout_ms]
        issues << "unknown key(s): #{unknown.map { described(_1, %i[run timeout_ms]) }.join(", ")}" if unknown.any?
        issues << "#{at}.run: must be a lambda" unless setup[:run].respond_to?(:call)
        problem = setup.key?(:timeout_ms) ? timeout_problem(setup[:timeout_ms]) : nil
        issues << "#{at}.timeout_ms: #{problem}" if problem
      end

      # Why `ready` cannot be the path polled on the system's own server: a
      # second "/" or a "\" after the first names another host, which could
      # answer for a program that never started.
      #: (String) -> String?
      def self.ready_problem(ready)
        return 'must be a path starting with "/"' unless ready.start_with?("/")

        if ready.start_with?("//") || ready.start_with?("/\\")
          'must be a path on the system\'s own server, starting with one "/": a second "/" or a "\\" after it names another host'
        end
      end

      #: (option) -> String?
      def self.timeout_problem(timeout)
        # @type var timeout: untyped
        return "must be a whole number of milliseconds" unless timeout.is_a?(Integer)
        return "must be at least 1 ms" if timeout < 1

        "must be at most #{MAX_TIMEOUT_MS} ms" if timeout > MAX_TIMEOUT_MS
      end

      #: (option, String, Array[String]) -> void
      def self.env(env, at, issues)
        # @type var env: untyped
        return issues << "#{at}: must be a Hash of variable names to String values" unless env.is_a?(Hash)

        env.each { |key, value| issues << "#{at}.#{key}: must be a String" unless value.is_a?(String) }
      end

      # Each condition is a fact a `@with:` tag reads: a boolean, or a word
      # with no whitespace and no "@". "true" and "false" as strings are
      # refused, since a string reads as on whatever it says.
      #: (option, String, Array[String]) -> void
      def self.conditions(conditions, at, issues)
        # @type var conditions: untyped
        return issues << "#{at}: must be a Hash of condition names to values" unless conditions.is_a?(Hash)

        conditions.each do |name, value|
          unless name.to_s.match?(CONDITION_NAME)
            issues << %(#{at}.#{name}: must be a condition name of letters, digits, "_", ".", or "-", as @with:<name> names it)
          end
          next if [true, false].include?(value)

          if !value.is_a?(String) || !value.match?(CONDITION_VALUE)
            issues << %(#{at}.#{name}: must be true, false, or a value with no whitespace and no "@", as @with:<name>=<value> names it)
          elsif %w[true false].include?(value)
            issues << "#{at}.#{name}: is a boolean written as a string, which @with:<name> reads as on whatever it says: write the boolean, without quotes"
          end
        end
      end

      # `defaultEnvironments` names environments of this program, each once.
      #: (Hash[Symbol, untyped], Array[String]) -> void
      def self.default_environments(program, issues)
        return unless program.key?(:defaultEnvironments)

        named = program[:defaultEnvironments]
        unless named.is_a?(Array) && named.all? { _1.is_a?(String) || _1.is_a?(Symbol) }
          return issues << "defaultEnvironments: must be an Array of environment names"
        end
        return issues << "defaultEnvironments: must name at least one environment; leave it out for the default selection" if named.empty?

        defined = (program[:environments].is_a?(Hash) ? program[:environments].keys : []).map(&:to_s)
        named.map(&:to_s).each_with_index do |name, index|
          unless name == "default" || defined.include?(name)
            listed = defined.empty? ? "it defines none" : "it defines #{defined.map { %("#{_1}") }.join(", ")}"
            issues << %(defaultEnvironments.#{index}: names "#{name}", which is neither default nor an environment of this file (#{listed}))
          end
          if named.map(&:to_s).index(name) != index
            issues << %(defaultEnvironments.#{index}: names "#{name}" more than once, which would run every scenario twice under one name)
          end
        end
      end
    end
  end
end
