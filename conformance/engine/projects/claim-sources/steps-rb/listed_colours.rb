class ListedColours < Nukadoko::Step
  description "Read the first colour, all colours and a known sibling through at"
  pattern "each listed colour is a string"
  args { unknown :made, "The catalog" }
  from made: [MakeItem, :catalog]
  claims [
    { actual: "made", at: "entries.0.colour", compare: "is-a", expected: { literal: "string" } },
    { actual: "made", at: "entries", each: { claims: [{ at: "colour", compare: "is-a", expected: { literal: "string" } }] } },
    { actual: "made", at: "entries.0.name", compare: "is-a", expected: { literal: "string" } },
    { actual: "made.entries.0.name", view: "json", at: "colour", compare: "is-a", expected: { literal: "string" } },
  ]
end
