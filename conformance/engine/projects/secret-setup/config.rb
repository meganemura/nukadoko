# setup runs in nukadoko's own process and prints the system's {token},
# as a setup that seeds an admin and says with which password does.
Nukadoko.config(
  program: lambda {
    {
      env: { ADMIN_PASSWORD: "{token}" },
      setup: ->(system) { puts "seeded the admin with #{system.env.fetch("ADMIN_PASSWORD")}" },
    }
  },
)
