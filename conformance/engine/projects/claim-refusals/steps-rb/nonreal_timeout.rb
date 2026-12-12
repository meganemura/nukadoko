class NonrealTimeout < Nukadoko::Step
  description "A refused claim"
  pattern "the signal is {text:string}"
  args do
    string :text, "The text"
  end
  claims [{ actual: "badge", compare: "equal", expected: "text" }]
  poll({ timeout_ms: Complex(1, 2) })

  def observe(args:) = {}
end
