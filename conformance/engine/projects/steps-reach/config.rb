# One program, two worlds, reached at a URL nothing starts: no scenario
# here sends a request, so what the steps read is the tenant the world's
# setup made from its environment's conditions. staging declares
# stepsReach: "url", as a shared environment does, where a service URL is
# the only way in; scratch declares "any", as a world a team starts
# itself, where a step may run the program's own command line.
Nukadoko.config(program: lambda {
  {
    url: "http://127.0.0.1:9",
    stepsReach: "url",
    setup: ->(world) { { tenant: "t-#{world.conditions["tenant"]}" } },
    environments: {
      staging: { conditions: { tenant: "one" } },
      scratch: { stepsReach: "any", conditions: { tenant: "one" } }
    },
    defaultEnvironments: %w[staging scratch]
  }
})
