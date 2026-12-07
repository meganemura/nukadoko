# frozen_string_literal: true

require "hegel"
require "json"
require "nukadoko"
require "tmpdir"

# The secrets a run learns while it runs (RunSecrets), as the TypeScript
# engine's tests/field-secrets.test.ts and tests/runtime-secrets.test.ts
# hold them: whatever shape a JSON body has, a `redactFields` key's string
# value is found at any depth and, once registered, gone from what any
# Secrets redacts, while every other key and value comes through as it
# was; a form body's named parameters are found the same way; and
# `Nukadoko.secret` refuses what it could not redact.
class RunSecretsTest < Minitest::Test
  include Hegel::Syntax::Methods

  F = Nukadoko::Engine::Fields
  R = Nukadoko::Engine::RunSecrets
  NAMED = %w[access_token refresh_token].freeze
  OTHER = %w[id name token_type data].freeze

  def check(&) = Hegel.test(test_cases: 60, verbosity: :quiet, &)

  def teardown = R.start

  # A JSON value whose named keys hold a string pushed onto `secrets`, from
  # an alphabet of that key's own and no other string uses, or an array.
  def draw_json(tc, depth, secrets)
    case tc.draw(integers(min_value: 0, max_value: depth.positive? ? 5 : 3))
    when 0 then tc.draw(text(alphabet: "abc xyz", max_size: 6))
    when 1 then tc.draw(integers(min_value: -5, max_value: 5))
    when 2 then tc.draw(booleans)
    when 3 then nil
    when 4 then Array.new(tc.draw(integers(min_value: 0, max_value: 3))) { draw_json(tc, depth - 1, secrets) }
    else
      keys = Array.new(tc.draw(integers(min_value: 0, max_value: 4))) { tc.draw(sampled_from(NAMED + OTHER)) }
      keys.to_h do |key|
        if NAMED.include?(key) && tc.draw(booleans)
          value = tc.draw(text(alphabet: key == "access_token" ? "QRS" : "TUV", min_size: 4, max_size: 10))
          secrets << value
          [key, value]
        elsif NAMED.include?(key) then [key, [draw_json(tc, depth - 1, secrets)]]
        else [key, draw_json(tc, depth - 1, secrets)]
        end
      end
    end
  end

  def named_strings(value, found = [])
    case value
    when Array then value.each { named_strings(_1, found) }
    when Hash
      value.each do |key, inner|
        NAMED.include?(key) && inner.is_a?(String) ? found << inner : named_strings(inner, found)
      end
    end
    found
  end

  def replaced(value)
    case value
    when Array then value.map { replaced(_1) }
    when Hash then value.to_h { |key, inner| [key, NAMED.include?(key) && inner.is_a?(String) ? "{{secret.field:#{key}}}" : replaced(inner)] }
    else value
    end
  end

  def test_a_named_key_at_any_depth_is_found_and_redacted_and_every_other_value_stays
    check do |tc|
      secrets = []
      body = draw_json(tc, 3, secrets)
      text = JSON.generate(body)
      found = F.of(text, NAMED)
      assert_equal named_strings(body).sort, found.map(&:last).sort
      assert(found.all? { _1.first.start_with?("field:") })
      R.start(NAMED)
      R.from_body(text)
      redacted = Nukadoko::Engine::Secrets.new.redact_string(text)
      secrets.each { refute_includes redacted, _1 }
      assert_equal [replaced(body)], [JSON.parse(redacted)]
    ensure
      R.start
    end
  end

  def test_only_the_keys_the_list_names_are_found
    check do |tc|
      body = draw_json(tc, 3, [])
      listed = Array.new(tc.draw(integers(min_value: 0, max_value: 3))) { tc.draw(sampled_from(NAMED + OTHER)) }
      F.of(JSON.generate(body), listed).each { |name, _| assert_includes listed.map { "field:#{_1}" }, name }
    end
  end

  def test_a_form_body_gives_its_named_parameters
    check do |tc|
      pairs = Array.new(tc.draw(integers(min_value: 1, max_value: 5))) do
        [tc.draw(sampled_from(NAMED + OTHER)), tc.draw(text(alphabet: "QRSTUV +&=", min_size: 4, max_size: 10))]
      end
      text = URI.encode_www_form(pairs)
      expected = pairs.select { NAMED.include?(_1.first) }.map { ["field:#{_1.first}", _1.last] }
      assert_equal expected, F.of(text, NAMED)
    end
  end

  def test_text_that_is_neither_json_nor_a_form_gives_nothing
    assert_equal [], F.of("access_token is QRSTUVQR", ["access_token"])
    assert_equal [], F.of('{"access_token": "QRST', ["access_token"])
  end

  def test_secret_returns_the_value_and_every_secrets_redacts_it_from_then_on
    R.start
    loaded = Nukadoko::Engine::Secrets.new({ "API_KEY" => "loaded-1234" })
    assert_equal "Bearer issued-9f8e and {{secret.API_KEY}}", loaded.redact_string("Bearer issued-9f8e and loaded-1234")
    assert_equal "issued-9f8e", Nukadoko.secret("SESSION_KEY", "issued-9f8e")
    assert_equal "Bearer {{secret.SESSION_KEY}} and {{secret.API_KEY}}", loaded.redact_string("Bearer issued-9f8e and loaded-1234")
  end

  def test_secret_refuses_what_it_could_not_redact_without_quoting_the_value
    R.start
    short = assert_raises(ArgumentError) { Nukadoko.secret("PIN", "123") }
    assert_includes short.message, "3 characters long"
    refute_includes short.message, "123\""
    assert_raises(TypeError) { Nukadoko.secret("TOKEN", nil) }
    assert_raises(ArgumentError) { Nukadoko.secret("field:x", "issued-9f8e") }
    assert_empty R.pairs
  end

  def test_a_step_directory_is_redacted_once_more_and_an_untouched_file_is_not_written
    Dir.mktmpdir do |dir|
      File.write(File.join(dir, "http.jsonl"), %({"response_body":{"text":"{\\"key\\":\\"issued-9f8e\\"}"}}\n))
      File.write(File.join(dir, "plain.txt"), "nothing here\n")
      File.binwrite(File.join(dir, "shot.png"), "issued-9f8e")
      before = File.mtime(File.join(dir, "plain.txt"))
      R.start
      Nukadoko.secret("SESSION_KEY", "issued-9f8e")
      Nukadoko::Engine::WrittenFiles.redact(dir, Nukadoko::Engine::Secrets.new)
      assert_equal %({"response_body":{"text":"{\\"key\\":\\"{{secret.SESSION_KEY}}\\"}"}}\n), File.read(File.join(dir, "http.jsonl"))
      assert_equal before, File.mtime(File.join(dir, "plain.txt"))
      assert_equal "issued-9f8e", File.binread(File.join(dir, "shot.png"))
    end
  end
end
