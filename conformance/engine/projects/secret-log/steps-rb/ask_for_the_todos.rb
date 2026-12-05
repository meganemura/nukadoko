class AskForTheTodos < Nukadoko::Step
  description "Ask the program for the todos with API_KEY in the query string, as a client of an API that takes its key there does"
  pattern "I ask for the todos with the key"
  returns { number :status, "The status the program answered" }
  # Reads only.
  mutates false

  def run(request:, require_env:)
    { status: request.get("/todos?api_key=#{require_env.("API_KEY")}").status }
  end
end
