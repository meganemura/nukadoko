# frozen_string_literal: true

require "minitest/autorun"
require "nukadoko"
require "rbs"

# The five registration methods are installed with define_method, so
# rbs-inline cannot derive their signatures from the method definitions.
class CompatSignaturesTest < Minitest::Test
  def test_step_keywords_are_public_and_take_a_pattern_and_a_block
    loader = RBS::EnvironmentLoader.new
    loader.add(path: Pathname(__dir__).parent + "sig")
    env = RBS::Environment.from_loader(loader).resolve_type_names
    builder = RBS::DefinitionBuilder.new(env: env)
    methods = builder.build_instance(RBS::TypeName.parse("::Nukadoko::Compat::Dsl")).methods

    %i[Given When Then And But].each do |keyword|
      assert Nukadoko::Compat::Dsl.public_method_defined?(keyword)
      method = methods.fetch(keyword)
      assert_equal :public, method.accessibility
      signature = method.method_types.fetch(0)
      assert signature.block.required
      assert_equal 1, signature.type.required_positionals.size
      assert_equal 1, signature.type.optional_positionals.size
    end
  end
end
