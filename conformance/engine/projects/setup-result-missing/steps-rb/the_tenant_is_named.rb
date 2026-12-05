class TheTenantIsNamed < Nukadoko::Step
  description "Reads the name of the tenant the system's setup made"
  pattern "the tenant is named"
  returns { string :tenant, "The tenant the system runs against" }
  # Reads only.
  mutates false

  def run(setup_result:) = { tenant: setup_result["tenant"] }
end
