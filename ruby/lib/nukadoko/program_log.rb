# frozen_string_literal: true
# rbs_inline: enabled

# A system's program.log, the one file that holds what its build, prepare,
# serve, and lists commands printed, and what its setup and url function
# printed, each line redacted as it arrives, as the TypeScript engine
# writes it. Which commands run is Program's.
#
# A child process writes into a pipe, never into the file: a program
# that wrote the file itself would leave every secret it printed there,
# and each step's slice and late lines copy the file. Each stream of each
# command is a pipe of its own, read by a thread of its own, and split
# into lines before it is redacted, so a secret a read cuts in two is
# still one line when it is redacted, and a stdout line and a stderr line
# never splice. A line is written as soon as it is complete, so a step
# that reads the log at its end sees what the program printed while the
# step ran. The file opens at the first line, so a system that runs no
# command leaves no empty log behind.
module Nukadoko
  module Engine
    class ProgramLog
      # @rbs @secrets: Secrets
      # @rbs @lock: Mutex
      # @rbs @file: File?
      # @rbs @written: bool
      # @rbs @closed: bool
      # @rbs @drains: Array[Thread]

      # How long a stopped command's streams may stay open: a process it
      # left behind can hold them open for good.
      STREAMS_CLOSE = 1.0

      attr_reader :path #: String

      #: (String, Secrets) -> void
      def initialize(path, secrets)
        @path = path
        @secrets = secrets
        @lock = Mutex.new
        @file = nil #: File?
        @written = false
        @closed = false
        @drains = [] #: Array[Thread]
      end

      # Whether anything was written.
      #: () -> bool
      def written? = @written

      # Appends one line nukadoko writes itself, such as the command about
      # to run, and gives it back as it was written.
      #: (String) -> String
      def note(line)
        shown = @secrets.redact_string(line.dup.force_encoding(Encoding::UTF_8).scrub)
        @lock.synchronize do
          if @closed
            # A line a stopped program's last child prints after the log
            # closed still belongs in it.
            File.open(@path, "a") { _1.write("#{shown}\n") }
          else
            file = @file ||= File.open(@path, "a").tap { _1.sync = true }
            file.write("#{shown}\n")
          end
          @written = true
        end
        shown
      end

      # The write end of a pipe for one stream of one child process, and
      # the thread that reads its other end into the log until every
      # writer has closed it. `echo` also gets each line, redacted.
      #: (?echo: Run::progress?) -> [IO, Thread]
      def pipe(echo: nil)
        reader, writer = IO.pipe
        drain = Thread.new do
          carry = ""
          begin
            loop do
              lines, carry = ProgramLog.lines(carry, reader.readpartial(65_536))
              lines.each { print_line(_1, echo) }
            end
          rescue EOFError, IOError
            print_line(carry, echo) unless carry.empty?
          ensure
            reader.close
          end
        end
        @drains << drain
        [writer, drain]
      end

      # The complete lines of `carry` and then `chunk`, without their
      # newlines, and the bytes after the last newline, held for the next
      # chunk. A read can end inside a line or inside a character; both are
      # bytes, and a newline byte is never part of a UTF-8 character, so
      # splitting on it before decoding keeps every character whole.
      #: (String, String) -> [Array[String], String]
      def self.lines(carry, chunk)
        *lines, rest = (carry.b + chunk.b).split("\n", -1)
        [lines, rest.to_s]
      end

      # Waits until each of `drains`, every pipe of this log unless named,
      # has read its pipe to the end, for STREAMS_CLOSE at most in all.
      #: (?Array[Thread]) -> void
      def settle(drains = @drains)
        deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + STREAMS_CLOSE
        drains.each { _1.join([deadline - Process.clock_gettime(Process::CLOCK_MONOTONIC), 0].max) }
      end

      #: () -> void
      def close
        @lock.synchronize do
          @file&.close
          @file = nil
          @closed = true
        end
      end

      private

      #: (String, Run::progress?) -> void
      def print_line(line, echo)
        shown = note(line)
        echo&.puts(shown)
      end
    end
  end
end
