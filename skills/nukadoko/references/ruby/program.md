# The program in Ruby

What the program is, how a system starts it, and every field are in
`../program.md`. This page is how `nukadoko.config.rb` writes it.

## The program

`program:` is a lambda that returns how the program starts. The gem reads
every field `../program.md` names, and refuses any key it does not know. A command never
goes through a shell unless it names one (`["sh", "-c", "..."]`).
`setup`, a `url` that is not a fixed URL, and an environment's `version`
are lambdas; `setup` and a `url` lambda receive the system (`name`,
`root`, `dir`, `tree`, and, for `setup`, `url`, `port`, `env`,
`services`, and `conditions`).

```ruby
Nukadoko.config(
  program: -> {
    {
      build: [["bin/rails", "assets:precompile"]],
      prepare: [["bin/rails", "db:prepare"]],
      serve: { command: "ruby src/server.rb", ready: "/health" },
      env: { PORT: "{port}", DATABASE_URL: "sqlite3:{dir}/db.sqlite3" },
      setup: ->(system) { Seed.call(system.url) },
    }
  },
)
```

## Several services

Each service is an entry of `services:`, with its own fields and `root`,
and `primary:` names the one the steps reach. An environment moves a
service to a URL under its own `services:`, so the same steps run there:

```ruby
Nukadoko.config(program: lambda {
  {
    primary: "shop",
    services: {
      shop: {
        serve: { command: "node relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "shop", PEER_URL: "{service.billing.url}" }
      },
      billing: {
        root: "billing",
        serve: { command: "node ../relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "billing", PEER_URL: "{service.shop.url}" }
      }
    },
    environments: {
      local: {},
      staging: { services: { shop: { url: "https://shop.staging.acme.example" }, billing: { url: "https://billing.staging.acme.example" } } }
    },
    defaultEnvironments: ["local"]
  }
})
```

A step names `services:` among its keyword arguments and reads a service
by name; a name the program does not write raises
`Nukadoko::UnknownServiceError`, a `KeyError`:

```ruby
def run(request:, services:)
  { name: request.get("#{services[:billing].url}/whoami").json["name"] }
end
```

## Steps reach

`stepsReach: "url"` makes a service URL the only way into the program, so
`Nukadoko.run_command` raises `Nukadoko::CommandRefused` there instead of
starting a process. The program's own test API, called by `setup`, is what
seeds the system then, and a step names `setup_result:` to read what
`setup` returned, with string keys:

```ruby
Nukadoko.config(program: lambda {
  {
    stepsReach: "url",
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    setup: ->(system) {
      answer = Net::HTTP.post(URI("#{system.url}/test/tenants"),
                              JSON.generate({ flags: system.conditions }),
                              "content-type" => "application/json")
      { tenant: JSON.parse(answer.body)["tenant"] }
    },
    environments: { scratch: { stepsReach: "any" }, staging: { url: "https://staging.acme.example" } }
  }
})
```

```ruby
def run(request:, setup_result:)
  answer = request.get("/todos", headers: { "x-tenant" => setup_result["tenant"] })
  { titles: answer.json.map { _1["title"] } }
end
```

## Environments

An entry of `environments` overrides any field of the program, and
`env` merges by key:

```ruby
env: { CHECKOUT_V2: "{condition.checkout_v2}" },
environments: {
  "checkout-v1": { conditions: { checkout_v2: false } },
  "checkout-v2": { conditions: { checkout_v2: true } },
},
```
