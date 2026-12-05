class TheSystemIsUp < Nukadoko::Step
  description "Nothing to do: the system setup made is all the scenario needs"
  pattern "the system is up"
  # Does nothing.
  mutates false

  def run
    nil
  end
end
