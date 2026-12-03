class ErrorSays < Nukadoko::Step
  description "What the greet run wrote to stderr is exactly this text"
  pattern "the error says {text:string}"
  args do
    string :text, "The expected stderr, without its final newline"
    field :stderr, RunGreet.returns[:stderr]
  end
  from stderr: [RunGreet, :stderr]
  # The program ends its output with a newline that the feature line does not show.
  claims [{ actual: "stderr", view: "text", compare: "equal", expected: "text" }]
end
