# setup runs in nukadoko's own process and prints the world's {token},
# as a setup that seeds an admin and says with which password does.
Nukadoko.config(
  program: lambda {
    {
      env: { ADMIN_PASSWORD: "{token}" },
      setup: ->(world) { puts "seeded the admin with #{world.env.fetch("ADMIN_PASSWORD")}" },
    }
  },
)
