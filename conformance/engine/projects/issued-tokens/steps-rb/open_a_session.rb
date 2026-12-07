class OpenASession < Nukadoko::Step
  description "Open a session and register the key the program answers as a secret"
  pattern "a session is opened"
  returns { string :key, "The session key the program issued" }
  # Opens a session on the program.
  mutates true

  def run(request:)
    key = JSON.parse(request.post("/session").body).dig("session", "key")
    { key: Nukadoko.secret("SESSION_KEY", key) }
  end
end
