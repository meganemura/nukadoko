class Counter < Nukadoko::Step
  description "Read a counter that never reaches its target"
  pattern "the counter shows {n:int}"
  args { number :n, "The expected count" }
  timeout 1000
  poll timeout_ms: 10000
  claims [{ actual: "count", compare: "equal", expected: "n" }]

  def observe(initial:) = { count: initial }
end
