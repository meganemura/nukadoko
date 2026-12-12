# frozen_string_literal: true
# rbs_inline: enabled

require "time"

# `poll timeout_ms: 3000` reads `observe` again, 100 ms apart, until every
# claim holds on two consecutive readings or the timeout passes. One holding
# reading is never enough: a page between two renders can show the expected
# state for one frame. `settled:` names a state that cannot change once
# reached, so two consecutive settled readings stop the wait for a claim
# that broke on it. The last reading is what the step judges, and every
# reading lands in the step record, because an observe that counts its
# calls could walk toward the expected value.
module Nukadoko
  module Engine
    class Poll
      # @rbs!
      #   @timeout_ms: Numeric
      #   @settled: Array[Hash[Symbol, untyped]]
      #   @claims: Array[Hash[Symbol, untyped]]
      #   @args: Hash[Symbol | String, untyped]
      #   @sides: (^(untyped) -> ClaimSides::Inputs)?

      INTERVAL_MS = 100
      INTERVAL = INTERVAL_MS / 1000.0

      # `sides` gives the claim inputs of one reading (Claims.judge).
      #: ({ timeout_ms: Numeric, ?settled: Array[Hash[Symbol, untyped]]? }, Array[Hash[Symbol, untyped]], Hash[Symbol | String, untyped], ?(^(untyped) -> ClaimSides::Inputs)?, ?step_timeout_ms: Integer?) -> void
      def initialize(options, claims, args, sides = nil, step_timeout_ms: nil)
        # Leave one interval for the step to judge its last reading, even
        # when the requested poll would run past the step's own deadline.
        @timeout_ms = options.fetch(:timeout_ms)
        @timeout_ms = @timeout_ms.clamp(0, [step_timeout_ms - INTERVAL_MS, 0].max) if step_timeout_ms
        @settled = options[:settled] || []
        @claims = claims
        @args = args
        @sides = sides
      end

      # A reading whose observe raised is kept with the first line of the
      # error, and the poll reads again; only a last reading that raised
      # fails the step with that error.
      #: (Hash[Symbol, untyped]) { () -> untyped } -> untyped
      def call(record)
        deadline = monotonic + @timeout_ms.fdiv(1000)
        readings = [] #: Array[Hash[Symbol, untyped]]
        stop = nil #: String?
        begin
          loop do
            readings << read(readings.size + 1) { yield }
            stop = stop_for(readings)

            # A first hold needs a later frame to confirm it. Otherwise
            # use only the time left, so a short final pause is enough.
            confirming = readings.last[:holds] && !readings[-2]&.dig(:holds)
            remaining = deadline - monotonic
            break if stop || (!confirming && remaining <= 0)

            sleep(confirming ? INTERVAL : [INTERVAL, remaining].min)
          end
        ensure
          record[:poll_timeout_ms] = @timeout_ms
          record[:readings] = readings.map { _1.except(:value, :raised, :judged_now) }
          record[:poll] = { readings: readings.size, stop: stop || "timeout", conditions: @settled.map { RunRecord.describe_comparison(_1) } }
        end
        raise readings.last[:raised] if readings.last[:raised]

        readings.last[:value]
      end

      private

      #: (Integer) { () -> untyped } -> Hash[Symbol, untyped]
      def read(attempt)
        judge(yield, attempt)
      rescue Run::StepTimeout
        raise
      rescue StandardError => e
        { attempt: attempt, at: Time.now.utc.iso8601(3), holds: false, error: "#{e.class}: #{e.message.lines.first.to_s.chomp}", raised: e }
      end

      #: (untyped, Integer) -> Hash[Symbol, untyped]
      def judge(value, attempt)
        judged = Claims.judge(@claims, value, @args, @sides&.(value))
        reading = { attempt: attempt, at: Time.now.utc.iso8601(3), holds: judged.all? { _1[:holds] }, actuals: judged.map { _1[:actual] }, value: value,
                    judged_now: judged.select { _1[:for_judgment] }.map { _1[:actual] } }
        reading[:settled] = @settled.all? { Claims.judge_one(_1, value, {})[:holds] } if @settled.any?
        reading
      end

      #: (Array[Hash[Symbol, untyped]]) -> String?
      def stop_for(readings)
        before = readings[-2] or return nil
        last = readings.last
        # A value read for a judgment holds a poll only once two readings
        # read it the same: a judge judges the last reading, and a page
        # still changing would hand them a frame it then left.
        return "held" if last[:holds] && before[:holds] && last[:judged_now] == before[:judged_now]

        "settled" if last[:settled] && before[:settled]
      end

      #: () -> Float
      def monotonic = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    end
  end
end
