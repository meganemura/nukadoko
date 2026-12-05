class TheTenantIs < Nukadoko::Step
  description "The tenant the steps read is the one given"
  pattern "the tenant is {name:string}"
  args do
    string :name, "The tenant the scenario expects"
    field :tenant, TheTenantIsNamed.returns[:tenant]
  end
  from tenant: [TheTenantIsNamed, :tenant]
  claims [{ actual: "tenant", compare: "equal", expected: "name" }]
end
