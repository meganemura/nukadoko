class ObservedTemplate < Nukadoko::Step
  description "A refused claim"
  pattern "the note fits what was read"
  claims [{ actual: "note", compare: "fits-text", expected: { observe: "other" } }]

  def observe(args:) = {}
end
