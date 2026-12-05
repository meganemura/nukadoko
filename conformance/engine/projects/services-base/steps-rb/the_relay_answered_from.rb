class TheRelayAnsweredFrom < Nukadoko::Step
  description "The service that answered the relay is the one named"
  pattern "the relay answered from {name:string}"
  args do
    string :name, "The service expected to answer"
    field :peer, IAskShopToRelay.returns[:peer]
  end
  from peer: [IAskShopToRelay, :peer]
  claims [{ actual: "peer", compare: "equal", expected: "name" }]
end
