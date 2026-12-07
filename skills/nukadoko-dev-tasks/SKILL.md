---
name: nukadoko-dev-tasks
description: Use when a developer asks for a chore in the development environment they already run (create a tenant, switch a flag, end a trial, seed an order, read back an account's state) and the project's nukadoko steps can do its parts. Composes the steps `nuka steps` lists into a short feature and runs it with `nuka run --env dev` (or one step with `nuka do --env dev`), then reports each step's result. It does not write a test, and it never adds a step the request needs without saying so.
compatibility: Requires nukadoko installed in the project, the npm package (run as `npx nuka`) or the gem (run as `bundle exec nuka`), and an environment in the config whose services carry the URLs of the servers the developer runs (docs/dev-tasks.md); `nuka` below is that launcher.
license: MIT
---

# Dev tasks from nukadoko steps

The steps a project wrote for its scenarios already know how to create a
tenant, switch a flag, or read an account back, at a URL. A dev task
reuses them against the servers the developer runs, so a chore is a few
lines of Gherkin instead of a console session. The guide is
`docs/dev-tasks.md` in the package, beside the `skills/` directory that
`nuka skill path` prints.

## 1. Find the environment

Read the config. Pick the environment whose services carry `url`s on the
developer's machine (the guide calls it `dev`). nukadoko starts nothing
there: the servers have to be running.

- No such environment: stop, and show the developer the config block from
  the guide to add. Do not point a task at an environment nukadoko starts
  (its database is a test one, gone after the run) or at a shared one.
- A URL that is not on the developer's machine (staging, production): a
  task with a mutating step there needs the developer's go-ahead first,
  naming the step and the URL.

## 2. Compose from the vocabulary

```sh
nuka steps --json          # every step: name, pattern, kind, args, returns, mutates
nuka describe <name>       # one step's contract, when the list is not enough
```

Map each part of the request to one step, by its pattern and description.
Fill the arguments from the request, never with a guess: an argument the
request does not give is a question for the developer.

When a part has no step, say which part, and stop there. Adding a step is
a change to the project's test vocabulary: write it only when the
developer asks, as the nukadoko skill writes one, in the steps directory
the tests use, so the next scenario can use it too.

## 3. Run it

One step:

```sh
nuka do <name> --env dev --args '{"plan":"trial"}'
```

It prints the step record, whose `result` holds what the step returned.
`--use <step_record_id>` hands one call's result to the next, the way
`from` does inside a scenario.

Several steps, or a task the developer will run again: write a feature
under `dev-tasks/` (outside the features directory, so `nuka run` never
picks it up as a test) and run it:

```gherkin
# dev-tasks/trial-ending-tomorrow.feature
Feature: A tenant whose trial ends tomorrow

  Scenario: make one
    Given a tenant on the "trial" plan
    When its trial ends in 1 day
```

```sh
nuka run --env dev dev-tasks/trial-ending-tomorrow.feature --json
```

A dev task needs no Then. Add one only when a step already exists that
reads back what the task was for; the run then says whether it took.

## 4. Report

`--json` prints the run envelope. Each entry of a scenario's `steps` names
its `record`, a directory under `run_dir`; `record.json` there holds the
step's `args` and `result`. Report the results the developer asked for
(an id, a URL to open, a state), and the run's `summary.md` path.
A value written `{{secret.NAME}}` is a token the step registered with
`secret()` or a `secrets.redactFields` field carried. Say so: the
records keep it out on purpose, so do not dig for it in another file.

A failed step stops the task. Report the step, its `error`, and the
`program.log` the record names; do not retry a mutating step that may
have half-run without saying so.

## 5. Keep or drop the feature

A one-off task's feature can go. A task the developer will want again
stays in `dev-tasks/`, committed, so it is a recipe the next person runs
with one command. Ask which, once.

## What not to do

- Do not reach the program any other way than the steps: no console, no
  SQL, no curl beside them. If the steps cannot do it, that is the finding.
- Do not run a task against an environment nukadoko starts and call it
  done in the developer's environment.
- Do not put a dev task in the features directory: it would run as a test
  on every `nuka run`.
