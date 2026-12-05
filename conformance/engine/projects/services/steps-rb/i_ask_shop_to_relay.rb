class IAskShopToRelay < Nukadoko::Step
  description "Ask the primary service, shop, to relay to billing"
  pattern "I ask shop to relay"
  returns { string :peer, "The service that answered shop" }
  # Reads only.
  mutates false

  def run(request:)
    { peer: request.get("/relay").json["peer"] }
  end
end
