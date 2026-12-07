# frozen_string_literal: true

require "hegel"
require "nukadoko"
require "open3"
require "tmpdir"

# Properties of the secret set a run reads from its env files: every value
# a file gives a redactable key is redacted, whichever file a step would
# read it from, and the order the files are listed in changes nothing.
# A merged value per name kept only the last file's, so a placeholder in
# a tracked file could stand in for the real value in an untracked one.
class SecretsOfTest < Minitest::Test
  include Hegel::Syntax::Methods

  S = Nukadoko::Engine::Secrets
  KEYS = %w[CLIENT_ID CLIENT_SECRET API_TOKEN].freeze

  def check(&) = Hegel.test(test_cases: 40, verbosity: :quiet, &)

  def git(dir, *args) = Open3.capture2("git", "-C", dir, "-c", "user.email=t@example.com", "-c", "user.name=t", *args)

  # Files, each tracked or not, each giving some keys an uppercase value
  # (6 to 12 characters, so no value can sit inside a `{{secret.NAME}}`).
  def draw_files(tc)
    Array.new(tc.draw(integers(min_value: 1, max_value: 3))) do |index|
      values = KEYS.select { tc.draw(booleans) }.to_h { [_1, tc.draw(text(alphabet: "ABCDEFGH0123", min_size: 6, max_size: 12))] }
      { path: ".env.#{index}", tracked: tc.draw(booleans), values: values }
    end
  end

  def write(dir, files)
    git(dir, "init", "-q")
    files.each { |file| File.write(File.join(dir, file[:path]), file[:values].map { |key, value| "#{key}=#{value}\n" }.join) }
    tracked = files.select { _1[:tracked] }.map { _1[:path] }
    return if tracked.empty?

    git(dir, "add", *tracked)
    git(dir, "commit", "-q", "-m", "env")
  end

  def test_every_value_a_redactable_key_is_given_is_redacted
    check do |tc|
      files = draw_files(tc)
      redact = KEYS.select { tc.draw(booleans) }
      public_keys = KEYS.select { tc.draw(booleans) }
      Dir.mktmpdir do |dir|
        write(dir, files)
        secrets = S.of(dir, files.map { _1[:path] }, public_keys: public_keys, redact_keys: redact)
        expected = files.flat_map do |file|
          file[:values].select { |key, _| !public_keys.include?(key) && (!file[:tracked] || redact.include?(key)) }.values
        end
        body = expected.join("&")
        redacted = secrets.redact_string(body)
        expected.each { refute_includes redacted, _1, "#{files.inspect} redact=#{redact} public=#{public_keys}" }
      end
    end
  end

  def test_the_order_of_the_files_changes_nothing
    check do |tc|
      files = draw_files(tc)
      redact = KEYS.select { tc.draw(booleans) }
      Dir.mktmpdir do |dir|
        write(dir, files)
        body = files.flat_map { _1[:values].values }.join("&")
        paths = files.map { _1[:path] }
        forward = S.of(dir, paths, redact_keys: redact).redact_string(body)
        assert_equal forward, S.of(dir, paths.reverse, redact_keys: redact).redact_string(body)
      end
    end
  end
end
