class TheLateWarning < Nukadoko::Step
  description "A step that binds one line as written"
  pattern 'the warning mentions "late"'
  mutates false

  def run = nil
end
