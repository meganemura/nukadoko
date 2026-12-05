Nukadoko.config(
  program: lambda do
    {
      setup: ->(system) { File.write("setup.txt", "set up #{system.name} #{system.tree}\n") },
      environments: {
        default: { version: -> { "1.2.3" } },
        remote: { url: ->(system) { "http://localhost:9/#{system.name}" } },
        failing: { setup: ->(_system) { raise "no seed data" } },
        lost: { version: -> { raise "no version endpoint" } },
      },
    }
  end,
)
