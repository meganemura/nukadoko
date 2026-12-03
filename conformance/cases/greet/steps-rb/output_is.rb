class OutputIs < Nukadoko::Step
  description "What the greet run wrote to stdout is exactly this text"
  pattern "the output is {text:string}"
  args do
    string :text, "The expected stdout, without its final newline"
    field :stdout, RunGreet.returns[:stdout]
  end
  from stdout: [RunGreet, :stdout]
  # The program ends its output with a newline that the feature line does not show.
  claims [{ actual: "stdout", view: "text", compare: "equal", expected: "text" }]
end
