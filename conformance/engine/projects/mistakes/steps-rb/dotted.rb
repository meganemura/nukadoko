class Dotted < Nukadoko::Step
  description "A pattern with a dot in the capture key"
  pattern "I read {item.id:int}"

  def run(args:) = {}
end
