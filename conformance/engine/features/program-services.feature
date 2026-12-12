Feature: a system runs every service of the program

  A program can name more than one service under services, and primary names the one the steps reach.
  Every service's port and URL are known before any of them runs a command, so each names the others with {service.<name>.url}.
  Each service keeps its log under systems/<environment>/<service>/, and a system's entry in run.json lists its services.

  Scenario: two services that name each other start, and a request to one reaches the other
    Given the project "services"
    When nuka runs "run --json"
    Then it exits with 0
    And the run.json at "systems[0].primary" is
      """
      "shop"
      """
    And the run.json at "systems[0].services[0].log" is
      """
      "systems/default/shop/program.log"
      """
    And the run.json at "systems[0].services[1].root" is
      """
      "billing"
      """
    And the run.json at "systems[0].services[1].log" is
      """
      "systems/default/billing/program.log"
      """
    And the run.json at "systems[0].services[2]" is
      """
      {
        "code": "external",
        "commands": [],
        "error": null,
        "events": null,
        "log": null,
        "name": "crm",
        "program_log": null,
        "timings": {},
        "url": "http://localhost:9"
      }
      """

  Scenario: one request a step sends to shop puts a line of the step's trace in each service's log
    Given the project "services"
    When nuka runs "run --json"
    Then it exits with 0
    And the run.json at "scenarios[0].steps[0].observed.program_log.stamped" is
      """
      1
      """
    And the run.json at "scenarios[0].steps[0].observed.program_log.services" is
      """
      {
        "billing": {
          "file": "program-log.billing.txt",
          "lines": 1,
          "stamped": 0
        },
        "crm": null,
        "shop": {
          "file": "program-log.shop.txt",
          "lines": 1,
          "stamped": 1
        }
      }
      """
    And the run.json at "systems[0].services[1].program_log" is
      """
      {
        "late": 0,
        "lines": 1,
        "stamped": 0,
        "tagged": 1
      }
      """
    And one file named "program-log.billing.txt" under ".nukadoko" holds "billing GET /whoami trace="

  Scenario: each service that names {events} writes its own file, and the step's trace reads them together
    Given the project "services"
    When nuka runs "run --json"
    Then it exits with 0
    And the run.json at "scenarios[0].steps[0].observed.events.services.shop.kinds" is
      """
      {
        "db": 1,
        "request": 1
      }
      """
    And the run.json at "scenarios[0].steps[0].observed.events.services.billing.kinds" is
      """
      {
        "request": 1
      }
      """
    And the run.json at "scenarios[0].steps[0].observed.events.services.billing.file" is
      """
      "events.billing.jsonl"
      """
    And the run.json at "scenarios[0].steps[0].observed.events.services.crm" is
      """
      null
      """
    And the run.json at "scenarios[0].steps[0].observed.events.whole" is
      """
      true
      """
    And the run.json at "systems[0].services[1].events" is
      """
      {
        "file": "systems/default/billing/events.jsonl",
        "late": 0,
        "lines": 1,
        "owned": 1,
        "undefined_kinds": {},
        "unowned": 0,
        "unreadable": 0
      }
      """
    And one file named "events.billing.jsonl" under ".nukadoko" holds "\"route\":\"/whoami\""

  Scenario: a step's path counts each service's lines apart
    Given the project "services"
    When nuka runs "run --json"
    Then it exits with 0
    And the run.json at "scenarios[0].steps[0].path.entries" is
      """
      [
        {
          "count": 1,
          "kind": "db",
          "op": "insert",
          "service": "shop",
          "table": "relays"
        }
      ]
      """
    And the run.json at "scenarios[0].steps[0].path.requests" is
      """
      [
        {
          "method": "GET",
          "route": "/relay",
          "service": "shop",
          "status": 200
        },
        {
          "method": "GET",
          "route": "/whoami",
          "service": "billing",
          "status": 200
        }
      ]
      """

  Scenario: a service that does not start stops the system, which names it
    Given the project "services"
    When nuka runs "run --env broken --json"
    Then it exits with 1
    And the run.json at "systems[0].error" is
      """
      "service billing: prepare command sh -c 'echo no database; exit 3' exited with code 3"
      """
    And the run.json at "systems[0].services[1].error" is
      """
      "prepare command sh -c 'echo no database; exit 3' exited with code 3"
      """
    And the run.json at "systems[0].services[0].error" is
      """
      null
      """

  Scenario: a service whose root is no directory is named before anything builds
    Given the project "services"
    When nuka runs "check --env no-checkout --json"
    Then it exits with 1
    And the check reports
      """
      error program-service-root-missing nukadoko.config.* system no-checkout: service billing runs in ../billing-checkout, which is no directory
      """

  Scenario: a placeholder that names a service the program does not have is refused
    Given the project "services"
    When nuka runs "check --env no-peer --json"
    Then it exits with 1
    And the check reports
      """
      error program-placeholder-unfilled nukadoko.config.* system no-peer: services.billing.env.MAIL_URL names {service.mail.url}, which has no value here: the program has no service "mail" (its services are shop, billing, crm)
      """

  Scenario: a run under --no-check stops before anything builds when a service's root is no directory
    Given the project "services"
    When nuka runs "run --env no-checkout --no-check --json"
    Then it exits with 2
    And it stops with "program-service-root-missing"

  Scenario: the same features and steps pass where nukadoko starts the services and where it only reaches them at their URLs
    Given the project "services-remote"
    And the project's services run at URLs of their own
    When nuka runs "run --env local --env remote --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/services.feature:3 local passed
      features/services.feature:7 local passed
      features/services.feature:3 remote passed
      features/services.feature:7 remote passed
      """
    And the run.json at "systems[1].services[1].commands" is
      """
      []
      """
    And the run.json at "systems[1].services[1].program_log" is
      """
      null
      """
    And the run.json at "scenarios[2].steps[0].observed.program_log.services" is
      """
      {
        "billing": null,
        "shop": null
      }
      """

  Scenario: under --base a service of the tree is built again from the base's tree, and a checkout outside the repository builds once for both systems
    Given the project "services-base" in a git repository, beside its checkout "shop"
    When the file "name.txt" reads
      """
      invoices
      """
    And the file "features/services.feature" reads
      """
      Feature: shop reaches billing

        Scenario: shop asks billing
          When I ask shop to relay
          Then the relay answered from "invoices"
      """
    And nuka runs "run --base HEAD --json"
    Then it exits with 0
    And the project's file "../shop/built.txt" is
      """
      built
      """
    And the run.json at "systems[1].services[1].log" is
      """
      "systems/default@base/billing/program.log"
      """
    And the summary holds the line "| proven | `features/services.feature:3` shop asks billing | changed | pass | fail@5 (2 runs) |"
    And the summary holds the line "- service shop: checkout `../shop` at `<commit>`, the same for head and base"

  Scenario: an environment takes the port of a service listed after it
    Given the project "services-port"
    When nuka runs "check --json"
    Then it exits with 2
    And the stop is
      """
      severity: refused
      code: config-invalid
      message: Invalid program at nukadoko.config.*: program.environments.staging.services.shop.serve.port: is 4000, which service billing takes too in system staging: two services cannot answer on one port; write port: "auto" for one of them
      fix: Correct the fields the message names in nukadoko.config.*.
      """
