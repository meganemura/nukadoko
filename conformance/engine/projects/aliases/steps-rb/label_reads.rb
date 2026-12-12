class LabelReads < Nukadoko::Step
  description "Compare a label with its full text"
  pattern "the label \\{value:int} reads {value:}"
  args { string :value, "The expected text" }
  claims [{ actual: "label", compare: "equal", expected: "value" }]
  poll false

  def observe = { label: "Room Seven" }
end
