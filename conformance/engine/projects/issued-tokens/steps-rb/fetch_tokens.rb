class FetchTokens < Nukadoko::Step
  description "Fetch an access token as JSON and a refresh token as a form, both in fields the config names"
  pattern "tokens are fetched"
  returns do
    string :access, "The access token the program issued"
    string :refresh, "The refresh token the program issued"
  end
  # Issues tokens on the program.
  mutates true

  def run(request:)
    access = JSON.parse(request.post("/token").body).fetch("access_token")
    refresh = URI.decode_www_form(request.post("/form-token").body).to_h.fetch("refresh_token")
    { access: access, refresh: refresh }
  end
end
