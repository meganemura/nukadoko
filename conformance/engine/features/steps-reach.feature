Feature: how far the code that runs with the scenarios reaches into the program

  A program declares with stepsReach how far the code that runs with the scenarios may reach into it.
  "url" means a service URL is the only way in, so one set of steps runs against services nukadoko starts and against services that are only URLs, such as a shared staging environment.
  What the system's setup gives back reaches every step as the setupResult fixture, and run.json keeps it beside the system.

  Scenario: the same feature and the same steps pass in a system that declares url and in one that declares any
    Given the project "steps-reach"
    When nuka runs "run features/tenant.feature --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/tenant.feature:3 staging passed
      features/tenant.feature:3 scratch passed
      """
    And the run.json at "systems[0].setup_result" is
      """
      {
        "tenant": "t-one"
      }
      """

  Scenario: a step that starts a process is refused where the system declares url, and its cell is broke
    Given the project "steps-reach"
    When nuka runs "run features/command.feature --env staging --no-check --json"
    Then it exits with 1
    And the run.json at "scenarios[0].steps[0].observed.processes[0].refused" is
      """
      "steps-reach-url"
      """
    And the run.json at "table.rows[0].cells[0].reason" is
      """
      "the step at line 4 was refused a command: the environment declares stepsReach: \"url\""
      """
    And the run.json at "table.rows[0].cells[0].outcome" is
      """
      "broke"
      """

  Scenario: the same step starts its process where the system declares any
    Given the project "steps-reach"
    When nuka runs "run features/command.feature --env scratch --json"
    Then it exits with 0
    And the run.json at "scenarios[0].steps[0].observed.processes[0].exit_code" is
      """
      0
      """

  Scenario: nuka check names the step that would be refused, as a note
    Given the project "steps-reach"
    When nuka runs "check --json"
    Then it exits with 0
    And the findings are "steps-reach-command"

  Scenario: a check gated on that note fails instead
    Given the project "steps-reach"
    When nuka runs "check --fail-on steps-reach-command --json"
    Then it exits with 1

  Scenario: a step that reads what no setup made is an error before anything runs
    Given the project "setup-result-missing"
    When nuka runs "check --json"
    Then it exits with 1
    And the findings are "setup-result-missing"
