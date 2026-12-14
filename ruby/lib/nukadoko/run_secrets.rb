# frozen_string_literal: true
# rbs_inline: enabled

require "json"

# The secrets a run learns while it runs, as opposed to the ones it loaded
# from env files before the first step (Secrets.of), as the TypeScript
# engine holds them. Two kinds arrive here (docs/spec.md "Environments and
# secrets"): a value a step registered with `Nukadoko.secret`, and the
# string value of an http.jsonl body field that `secrets.redactFields`
# names. From the moment a value is added, every Secrets in the process
# redacts it too (Secrets#redact reads this list).
#
# A process-wide list and not a value threaded through the run: the set a
# surface redacts with is fixed when that surface is opened (the program
# log, the stderr wrapper, a worker's run), long before a step can learn a
# token. One process runs one `nuka run` or `nuka do` at a time, and
# `start` empties the list when each one starts. A forked --concurrency
# worker tells the parent of each value through `listener`, since the
# parent writes the system's program.log.
#
# Nothing here decides what is a secret. WrittenFiles, below, is the one
# writer: it redacts a step's own files once more before its record.
module Nukadoko
  # Registers `value`, a secret the program issued at run time (an access
  # token, the token a tenant-creation response carries), under `name`,
  # and returns it unchanged. From this call on the run writes it as
  # `{{secret.NAME}}` on every surface: http.jsonl, record.json, process
  # output, program-log slices, stderr, and screenshot masks. The current
  # step's files written before the call are redacted when its record is
  # written; an earlier step's files are not rewritten.
  #
  # A module function, not a fixture, for the reason run_command is one: it
  # needs nothing the executor gives one step, and a fixture, a hook, or a
  # helper can call it too. It raises loudly rather than leave a value in
  # the records while the step reads as if it had been taken care of: an
  # ArgumentError for a name that is not an identifier (a token a reader
  # could not tell from an env key or a redactFields token), a TypeError for
  # a value that is not a String (usually a field the response did not
  # have), and an ArgumentError for a value shorter than 4 characters, which
  # nukadoko never redacts. No message quotes the value.
  #: (String | Symbol, untyped) -> String
  def self.secret(name, value)
    name = name.to_s
    unless name.match?(/\A[A-Za-z_][A-Za-z0-9_]*\z/)
      raise ArgumentError, "secret: the name must be letters, digits, and underscores, not starting with a digit, and got #{JSON.generate(name)}"
    end
    raise TypeError, %(secret("#{name}"): the value must be a String, and got #{value.nil? ? "nil" : value.class}) unless value.is_a?(String)
    if value.length < Engine::Secrets::MIN_LENGTH
      raise ArgumentError, %(secret("#{name}"): the value is #{value.length} characters long, and nukadoko never redacts a value shorter than ) +
                           %(#{Engine::Secrets::MIN_LENGTH} characters, so it would stay in the records as written)
    end

    Engine::RunSecrets.add(name, value)
    value
  end

  module Engine
    module RunSecrets
      # @rbs self.@pairs: Array[[String, String]]
      # @rbs self.@fields: Array[String]
      # @rbs self.@version: Integer
      # @rbs self.@listener: (^(String, String) -> void)?

      @pairs = [] #: Array[[String, String]]
      @fields = [] #: Array[String]
      @version = 0 #: Integer
      @listener = nil #: (^(String, String) -> void)?

      # Each name with the value it was registered with, in order.
      #: () -> Array[[String, String]]
      def self.pairs = @pairs

      # The body field names whose string values join the list.
      #: () -> Array[String]
      def self.fields = @fields

      # Grows with every change, so a Secrets can tell its merged copy is
      # stale.
      #: () -> Integer
      def self.version = @version

      # Empties the list for a new invocation, and keeps `fields`, the
      # config's `secrets.redactFields`.
      #: (?Array[String]) -> void
      def self.start(fields = [])
        @pairs = []
        @fields = fields.map(&:to_s).uniq
        @listener = nil
        @version += 1
      end

      # Told of each value added from now on.
      #: () { (String, String) -> void } -> void
      def self.listen(&listener)
        @listener = listener
      end

      # Adds the pair unless the name already holds the value, and says
      # whether it was added.
      #: (String, String) -> bool
      def self.add(name, value)
        return false if @pairs.include?([name, value])

        pair = [name, value] #: [String, String]
        @pairs = @pairs + [pair]
        @version += 1
        @listener&.call(name, value)
        true
      end

      # Adds the value of each `redactFields` field of a body's text.
      #: (String) -> void
      def self.from_body(text)
        return if @fields.empty?

        Fields.of(text, @fields).each { |name, value| add(name, value) }
      end
    end

    # The values of the body fields `secrets.redactFields` names, in the text
    # of one HTTP request or response body. Only parsed keys count, never a
    # pattern over the raw text, which would miss the field written with
    # other spacing or escapes and match the words inside an unrelated
    # string. The body is read as JSON first, at any depth, inside arrays
    # too; text that is not JSON and has the shape of a form (no white space,
    # each part `name=value`) is read as form parameters. Only a string value
    # is taken, and an object under a named key is walked like the rest. The
    # name is `field:<name>`, so the token reads
    # `{{secret.field:access_token}}`: no env key and no `Nukadoko.secret`
    # name holds a colon.
    module Fields
      FORM = /\A[^\s=&]+=[^\s&]*(?:&[^\s=&]+=[^\s&]*)*\z/

      #: (String) -> String
      def self.name(field) = "field:#{field}"

      #: (String, Array[String]) -> Array[[String, String]]
      def self.of(text, fields)
        return [] if fields.empty?

        found = [] #: Array[[String, String]]
        begin
          parsed = JSON.parse(text)
        rescue JSON::ParserError
          return [] unless text.match?(FORM)

          text.split("&").each do |pair|
            key, value = pair.split("=", 2).map { form_decoded(_1.to_s) }
            found << [name(key.to_s), value.to_s] if fields.include?(key)
          end
          return found
        end
        walk(parsed, fields, found)
        found
      end

      # A form part as URLSearchParams reads it: `+` is a space, a `%` with
      # two hexadecimal digits is a byte, and any other `%` stays as it is,
      # where URI.decode_www_form would raise.
      #: (String) -> String
      def self.form_decoded(part)
        part.tr("+", " ").b.gsub(/%\h\h/) { _1[1..].to_s.hex.chr }.force_encoding("UTF-8").scrub("\uFFFD")
      end

      #: (untyped, Array[String], Array[[String, String]]) -> void
      def self.walk(value, fields, found)
        case value
        when Array then value.each { walk(_1, fields, found) }
        when Hash
          value.each do |key, inner|
            if fields.include?(key.to_s) && inner.is_a?(String) then found << [name(key.to_s), inner]
            else walk(inner, fields, found)
            end
          end
        end
      end
    end

    # The text files already written in one step's own directory, redacted
    # once more just before the step's record is written. A value the run
    # registers while a step runs is replaced in everything written from
    # then on, but a file the step wrote before the call (a program-log
    # slice, a pause's view) already holds it. Only this directory, never an
    # earlier step's: those files are finished evidence, and a record that
    # changes after it was written is worse than one that says plainly it
    # was not rewritten. A file is written back only when redaction changed
    # it; a screenshot or a trace is not text, and is left as it is.
    module WrittenFiles
      TEXT = %w[.json .jsonl .txt .yml .md .log].freeze

      #: (String, Secrets) -> void
      def self.redact(dir, secrets)
        return if RunSecrets.pairs.empty?

        Dir.glob("**/*", base: dir).each do |relative|
          file = File.join(dir, relative)
          next unless File.file?(file) && TEXT.include?(File.extname(file))

          text = File.binread(file).force_encoding("UTF-8")
          next unless text.valid_encoding?

          redacted = secrets.redact_string(text)
          File.binwrite(file, redacted) unless redacted == text
        end
      end
    end
  end
end
