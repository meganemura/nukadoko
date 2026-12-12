class TheNotesAreEmpty < Nukadoko::Step
  description "The notes read by the client have no entries"
  pattern "there are {total:int} notes"
  args { integer :total, "The number of notes" }
  claims [{ actual: "count", compare: "equal", expected: "total" }]

  def observe(notes:) = { count: notes.size }
end
