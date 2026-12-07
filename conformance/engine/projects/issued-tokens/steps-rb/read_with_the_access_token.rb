class ReadWithTheAccessToken < Nukadoko::Step
  description "Read the profile with the access token in the authorization header and the query string, and print it"
  pattern "the profile is read with the access token"
  args { field :token, FetchTokens.returns[:access] }
  from token: [FetchTokens, :access]
  returns { string :authorization, "The authorization header the program got" }
  # Reads only.
  mutates false

  def run(request:, args:)
    response = request.get("/profile?t=#{args.token}", headers: { "authorization" => "Bearer #{args.token}" })
    puts "read the profile with #{args.token}"
    { authorization: JSON.parse(response.body).fetch("authorization") }
  end
end
