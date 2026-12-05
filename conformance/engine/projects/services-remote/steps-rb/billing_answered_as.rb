class BillingAnsweredAs < Nukadoko::Step
  description "Billing answered with the name given"
  pattern "billing answered as {name:string}"
  args do
    string :name, "The name billing is expected to answer with"
    field :answered, IAskBillingWhoItIs.returns[:name]
  end
  from answered: [IAskBillingWhoItIs, :name]
  claims [{ actual: "answered", compare: "equal", expected: "name" }]
end
