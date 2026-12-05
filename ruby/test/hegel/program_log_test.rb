# frozen_string_literal: true

require "hegel"
require "nukadoko"

# Properties of how program.log is redacted: the lines a stream gives do
# not depend on where its reads ended, so a secret or a character a read
# cuts in two is whole again before it is redacted; and redaction leaves a
# system's trace ids as they are, whatever secret occurs in one, while it
# still writes the secret's characters outside the id as its token.
class ProgramLogPropertiesTest < Minitest::Test
  include Hegel::Syntax::Methods

  L = Nukadoko::Engine::ProgramLog
  S = Nukadoko::Engine::Secrets

  def check(&) = Hegel.test(test_cases: 300, verbosity: :quiet, &)

  def test_the_lines_do_not_depend_on_where_the_reads_ended
    check do |tc|
      text = tc.draw(text(alphabet: "ab\né日", max_size: 12)).b
      cuts = Array.new(tc.draw(integers(min_value: 0, max_value: 4))) { tc.draw(integers(min_value: 0, max_value: text.bytesize)) }.sort
      chunks = [0, *cuts, text.bytesize].each_cons(2).map { |from, to| text.byteslice(from, to - from).to_s }
      read = []
      carry = ""
      chunks.each do |chunk|
        lines, carry = L.lines(carry, chunk)
        read.concat(lines)
      end
      read << carry unless carry.empty?
      expected = text.force_encoding(Encoding::UTF_8).split("\n", -1)
      expected.pop if expected.last == ""
      assert_equal expected, read.map { _1.force_encoding(Encoding::UTF_8) }, chunks.inspect
    end
  end

  def hex(tc, size) = Array.new(size) { tc.draw(sampled_from(%w[0 1 2 3 4 5 6 7 8 9 a b c d e f])) }.join

  def test_a_secret_inside_a_trace_id_leaves_the_id_as_it_is
    check do |tc|
      prefix = hex(tc, 8)
      id = prefix + hex(tc, 24)
      traceparent = "00-#{id}-#{hex(tc, 16)}-01"
      # Shorter than an id, since a secret that holds a whole id of the
      # system is one more id wherever it is written.
      from = tc.draw(integers(min_value: 0, max_value: traceparent.size - 4))
      secret = traceparent[from, tc.draw(integers(min_value: 4, max_value: [traceparent.size - from, 31].min))].to_s
      secrets = S.new({ "KEY" => secret }, [prefix])
      shown = secrets.redact_string("GET /todos?key=#{secret} traceparent=#{traceparent}")
      assert_equal "GET /todos?key={{secret.KEY}} traceparent=#{traceparent}", shown
      assert_equal id, Nukadoko::Engine::Trace.id_in(shown, prefix)
      assert_equal shown, secrets.redact_string(shown)
    end
  end

  def test_a_secret_that_overlaps_the_end_of_a_trace_id_is_written_as_its_token_after_it
    check do |tc|
      prefix = hex(tc, 8)
      id = prefix + hex(tc, 24)
      inside = tc.draw(integers(min_value: 1, max_value: 8))
      after = tc.draw(text(alphabet: "ghij", min_size: 3, max_size: 6))
      secrets = S.new({ "KEY" => id[-inside..].to_s + after }, [prefix])
      assert_equal "trace #{id}{{secret.KEY}} end", secrets.redact_string("trace #{id}#{after} end")
    end
  end
end
