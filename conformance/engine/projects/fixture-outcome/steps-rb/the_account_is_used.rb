class TheAccountIsUsed < Nukadoko::Step
  description "Use the process-scope account fixture and nothing else"
  pattern "the account is used"
  mutates false

  def run(account:) = nil
end
