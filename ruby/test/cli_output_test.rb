# frozen_string_literal: true

require "nukadoko"
require "nukadoko/cli"
require "nukadoko/judge"
require "nukadoko/walk_step"
require "rbs"
require "rbs/test"
require "stringio"
require "tmpdir"

# CLI accepts an in-memory output stream. Delegating a command must keep
# that same stream valid, including when it carries the scenario records.
class CLIOutputTest < Minitest::Test
  def test_the_delegated_commands_write_their_refusal_to_the_given_stream
    Dir.mktmpdir do |dir|
      %w[judge step].each do |command|
        out = StringIO.new
        assert_equal 2, Nukadoko::CLI.new([command, "--json"], project: dir, out: out).call
        assert_equal "refused", JSON.parse(out.string).fetch("verdict")
      end
    end
  end

  def test_the_signatures_accept_the_stream_the_cli_passes_on
    loader = RBS::EnvironmentLoader.new
    loader.add(path: Pathname(__dir__).parent + "sig")
    builder = RBS::DefinitionBuilder.new(env: RBS::Environment.from_loader(loader).resolve_type_names)
    checker = RBS::Test::TypeCheck.new(self_class: Object, builder: builder, sample_size: 1, unchecked_classes: [])
    [
      ["CLI", :initialize, :out],
      ["CLI", :emit, :io],
      ["CLI::Judge", :initialize, :out],
      ["CLI::Walked", :initialize, :out],
      ["Engine::Run", :initialize, :records]
    ].each do |owner, method, keyword|
      methods = builder.build_instance(RBS::TypeName.parse("::Nukadoko::#{owner}")).methods
      signature = methods.fetch(method).method_types.fetch(0).type
      type = signature.required_keywords.merge(signature.optional_keywords).fetch(keyword).type
      assert checker.value(StringIO.new, type), "#{owner}##{method} expects #{keyword}: #{type}"
    end
  end
end
