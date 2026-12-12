class LinesIsArray < Nukadoko::Step
  description "A refused claim"
  pattern "the note as lines is an array"
  claims [{ actual: "note", view: "lines", compare: "is-a", expected: { literal: "array" } }]

  def observe(args:) = {}
end
