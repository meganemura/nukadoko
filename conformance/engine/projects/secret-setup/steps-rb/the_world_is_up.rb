class TheWorldIsUp < Nukadoko::Step
  description "Nothing to do: the world setup made is all the scenario needs"
  pattern "the world is up"
  # Does nothing.
  mutates false

  def run
    nil
  end
end
