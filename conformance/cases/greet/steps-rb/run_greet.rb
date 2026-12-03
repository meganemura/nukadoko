class RunGreet < Nukadoko::Step
  CLI = File.expand_path("src/greet.rb")

  description "Run greet in an empty scratch directory, with name split on whitespace into its arguments"
  pattern "I run greet with {name:string}"
  args { string :name, "The arguments after `greet`, separated by spaces" }
  returns do
    number :exitCode, "The process exit code", null: true
    string :stdout, "Everything greet wrote to stdout"
    string :stderr, "Everything greet wrote to stderr"
  end
  mutates false

  def run(args:, scratch:)
    Nukadoko.run_command(RbConfig.ruby, [CLI, *args.name.split], cwd: scratch.dir)
  end
end
