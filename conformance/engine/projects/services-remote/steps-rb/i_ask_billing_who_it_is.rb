class IAskBillingWhoItIs < Nukadoko::Step
  description "Ask billing, a service other than the primary, for its name, at the URL the services fixture gives"
  pattern "I ask billing who it is"
  returns { string :name, "The name billing answered with" }
  # Reads only.
  mutates false

  def run(request:, services:)
    { name: request.get("#{services[:billing].url}/whoami").json["name"] }
  end
end
