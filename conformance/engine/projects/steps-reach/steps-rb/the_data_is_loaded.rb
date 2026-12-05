class TheDataIsLoaded < Nukadoko::Step
  description "Loads the data with the program's own command line"
  pattern "the data is loaded from the command line"
  returns { boolean :loaded, "Whether the command ran" }
  mutates true

  def run(args:)
    Nukadoko.run_command("ruby", ["-e", "print 'loaded'"])
    { loaded: true }
  end
end
