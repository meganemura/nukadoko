# nukadoko documentation

Every guide under `docs/` applies equally to both the Ruby and TypeScript engines unless its path names `ruby/` or `typescript/`. For the full project overview and quickstart, see [README.md](../README.md).

## Start here

- [Project README](../README.md): overview, install, quickstart, and status.
- [concepts.md](concepts.md): why nukadoko exists, fixed acceptance criteria, agent-first design, who reads what, and honest limits.
- [tutorial.md](tutorial.md): your first scenario, from an empty directory to a green run, in Ruby or TypeScript.

## Write and run

- [writing-scenarios.md](writing-scenarios.md): writing feature files, patterns, claims, `from`, parts, fixtures, and polling.
- [layout.md](layout.md): what goes in which directory and file.
- [web-app.md](web-app.md): testing an HTTP API, browser page, or server started by `program`.
- [running.md](running.md): static checks, verdicts, `--base`, parallel runs, environments, secrets, walking with `--step`, and notes.
- [reports.md](reports.md): Markdown run summaries, Allure results, cucumber-messages, and `nuka report`.
- [ci.md](ci.md): complete CI workflows.
- [dev-tasks.md](dev-tasks.md): composing steps into chores against a running development environment.
- [agents.md](agents.md): the three Agent Skills, `llms.txt`, and how agents drive the loop.
- [commands.md](commands.md): every `nuka` command, its flags, outputs, and exit codes.

## Engines

- [ruby/reference.md](ruby/reference.md): Ruby gem DSL, fixtures, config, and differences ([README](https://github.com/meganemura/nukadoko/blob/main/ruby/README.md), [CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/ruby/CHANGELOG.md)).
- [typescript/reference.md](typescript/reference.md): TypeScript npm package contract, config, and differences ([README](https://github.com/meganemura/nukadoko/blob/main/typescript/README.md), [CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md)).
- [typescript/upgrading.md](typescript/upgrading.md): moving a TypeScript project between nukadoko releases.
- [conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md): cases and scenarios both engines must judge the same way.

## Migrate an existing suite

- [migrating.md](migrating.md): overview of migration paths and evaluating a suite first.
- [ruby/migration.md](ruby/migration.md): bringing a cucumber-ruby suite into the Ruby engine.
- [typescript/doors.md](typescript/doors.md): the compat door audit and the Playwright Test door.
- [typescript/migration.md](typescript/migration.md): migrating a cucumber-js + Playwright suite step by step.
- [typescript/migration-playwright-test.md](typescript/migration-playwright-test.md): sharing code between Playwright Test and typed steps.

## Reference

- [spec.md](spec.md): the full design specification and source of truth for behavior.
- [intent.md](intent.md): `INTENT.md` and comparing declared change intent against execution events.
- [execution-events.md](execution-events.md): version 1 format for program-reported execution events.
- [engines.json](engines.json): command and flag matrix checked against each engine's `--help`.

## For maintainers

- [releasing.md](releasing.md): cutting releases for the npm package and the gem.
- [glossary.json](glossary.json): settled English/Japanese terminology pairs and per-file heading rules.
- [CONTRIBUTING.md](https://github.com/meganemura/nukadoko/blob/main/CONTRIBUTING.md): contributing guide and repository checks.

---

[Japanese](README.ja.md)
