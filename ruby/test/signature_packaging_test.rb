# frozen_string_literal: true

require "minitest/autorun"

# RBS reads the checkout during development even when a file is missing
# from the list RubyGems will package.
class SignaturePackagingTest < Minitest::Test
  def test_the_gem_includes_the_signatures_and_their_library_manifest
    Dir.chdir(File.expand_path("..", __dir__)) do
      files = Gem::Specification.load("nukadoko.gemspec").files
      assert_includes files, "sig/manifest.yaml"
      assert_empty Dir["sig/**/*.rbs"] - files
    end
  end
end
