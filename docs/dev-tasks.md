# Dev tasks

The steps a project writes for its scenarios already know how to do
things to the program at its URL: create a tenant, switch a flag, end a
trial, read an account back. A dev task runs those same steps against the
servers a developer is already running, so a chore in the development
environment is a few lines of Gherkin instead of a console session, and
an agent can do it by composing steps that `nuka steps` lists. Nothing
here is a test: a dev task changes the developer's own data.

## The dev environment

A dev task needs an environment whose services carry the URLs of the
servers the developer runs. nukadoko starts nothing there and stops
nothing. This config adds one, named `dev`, beside an environment that
starts the program for the tests:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: lambda {
    {
      primary: "shop",
      stepsReach: "url",
      services: {
        shop: {
          serve: { command: "bin/rails server -p {port}", ready: "/up" },
          env: { RAILS_ENV: "test", BILLING_URL: "{service.billing.url}" }
        },
        billing: {
          root: "../billing",
          serve: { command: "bin/rails server -p {port}", ready: "/up" },
          env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" }
        }
      },
      environments: {
        local: {},
        dev: {
          services: {
            shop: { url: "http://localhost:3000" },
            billing: { url: "http://localhost:3001" }
          }
        }
      },
      defaultEnvironments: ["local"]
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    primary: "shop",
    stepsReach: "url",
    services: {
      shop: {
        serve: { command: "bin/rails server -p {port}", ready: "/up" },
        env: { RAILS_ENV: "test", BILLING_URL: "{service.billing.url}" },
      },
      billing: {
        root: "../billing",
        serve: { command: "bin/rails server -p {port}", ready: "/up" },
        env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" },
      },
    },
    environments: {
      local: {},
      dev: {
        services: {
          shop: { url: "http://localhost:3000" },
          billing: { url: "http://localhost:3001" },
        },
      },
    },
    defaultEnvironments: ["local"],
  }),
});
```

- `defaultEnvironments` leaves `dev` out, so `nuka run` with no `--env`
  never touches the developer's data.
- A step reaches the program only at a URL (`stepsReach: "url"`), so the
  same steps work in both environments (see "Steps reach" in
  [the spec](spec.md#steps-reach)).
- A `setup` that creates a tenant for each test run receives the system,
  whose `name` is the environment's. It can return what a dev task needs
  instead, or nothing, when `name` is `dev`.

## A task is a feature

A dev task is a short feature: one scenario whose lines are steps the
project already has. Keep it outside the features directory, in
`dev-tasks/`, so it never runs as a test:

```gherkin
# dev-tasks/trial-ending-tomorrow.feature
Feature: A tenant whose trial ends tomorrow

  Scenario: make one
    Given a tenant on the "trial" plan
    When its trial ends in 1 day
```

A dev task needs no Then. A Then that reads back what the task was for is
worth adding when such a step exists: the run then says whether the task
took.

A task the team will want again is committed in `dev-tasks/`, as a recipe
anyone runs with one command. A one-off task can be deleted after it ran.

## Running a task

```sh
nuka run --env dev dev-tasks/trial-ending-tomorrow.feature
```

`nuka run` checks the feature against the steps before it runs, as it
does for a test. One step needs no feature:

```sh
nuka do <step> --env dev --args '{"plan":"trial"}'
```

`nuka do` prints the step record, and `--use <step_record_id>` hands its
result to the next call (see [nuka do](commands.md#nuka-do)).

## Reading what a task returned

Each step's record keeps what the step returned. With `--json`, `nuka run`
prints the run's envelope; each step of a scenario names its `record`, a
directory under `run_dir`, whose `record.json` holds the step's `args`
and `result`, the value the step returned.

The run's `summary.md` lists the steps that ran, as it does for a test.

## When the steps cannot do it

A part of a task with no step is a step to write, in the steps directory
the tests use, so the next scenario can use it too (see
[Writing scenarios](writing-scenarios.md)). It reaches the program at its
URL like every other step. When the program has no URL for what the step
needs, that is an endpoint for the program's test API (see
[A test API](web-app.md#a-test-api)), not a console call from the step.

## Giving it to an agent

The `nukadoko-dev-tasks` skill, shipped beside the other skills (see
[nuka skill](commands.md#nuka-skill)), tells an agent how to do a dev
task: find the `dev` environment, map the request to steps from
`nuka steps --json`, ask for any argument the request does not give, run
the task, and report each step's result. It never reaches the program
around the steps, and a mutating step against a URL that is not on the
developer's machine waits for the developer's go-ahead.
