class ReadWithTheRefreshToken < Nukadoko::Step
  description "Read the profile with the refresh token in the authorization header and the query string, and print it"
  pattern "the profile is read with the refresh token"
  args { field :token, FetchTokens.returns[:refresh] }
  from token: [FetchTokens, :refresh]
  returns { string :authorization, "The authorization header the program got" }
  # Reads only.
  mutates false

  def run(request:, args:)
    response = request.get("/profile?t=#{args.token}", headers: { "authorization" => "Bearer #{args.token}" })
    puts "read the profile with #{args.token}"
    { authorization: JSON.parse(response.body).fetch("authorization") }
  end
end
