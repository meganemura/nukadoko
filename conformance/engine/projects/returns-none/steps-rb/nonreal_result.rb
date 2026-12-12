class NonrealResult < Nukadoko::Step
  description "Return a non-real number where the schema requires an integer"
  pattern "a non-real result is returned"
  returns { integer :count, "The count" }
  mutates false

  def run = { count: Complex(2, 3) }
end
