class TheTwiceFixtureIsUsed < Nukadoko::Step
  description "Use the fixture that calls use twice"
  pattern "the twice fixture is used"
  mutates false

  def run(twice:) = nil
end
