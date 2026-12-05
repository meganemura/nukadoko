Feature: nuka run --env chooses the systems a run starts

  A project with no program, or no defaultEnvironments, runs one system named default.
  defaultEnvironments names the systems a run without --env starts, in its order.
  Each --env names one more, in the order given; default is always a name.

  Scenario: a project with no program runs the default system
    Given the project "tagged"
    When nuka runs "run features/other.feature --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/other.feature:3 default passed
      """

  Scenario: defaultEnvironments starts its systems in its order
    Given the project "systems"
    When nuka runs "run --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/one.feature:3 blue passed
      features/one.feature:3 green passed
      """

  Scenario: --env starts the named systems in the order given
    Given the project "systems"
    When nuka runs "run --env green --env blue --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/one.feature:3 green passed
      features/one.feature:3 blue passed
      """

  Scenario: --env reaches a system defaultEnvironments leaves out
    Given the project "systems"
    When nuka runs "run --env staging --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/one.feature:3 staging passed
      """

  Scenario: --env default names the system with no environment
    Given the project "systems"
    When nuka runs "run --env default --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/one.feature:3 default passed
      """

  Scenario: an environment the program does not define is refused
    Given the project "systems"
    When nuka runs "run --env nope --json"
    Then it exits with 2
    And it stops with "unknown-environment"

  Scenario: a scenario whose conditions hold in no selected environment is left out
    Given the project "switch"
    When nuka runs "run --env off --json"
    Then it exits with 0
    And the run lists these scenarios
      """
      features/switch.feature:7 off passed
      """
    And the run.json at "table.left_out" is
      """
      1
      """
    And the run's selection is "full"
