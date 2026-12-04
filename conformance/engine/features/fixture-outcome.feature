Feature: a fixture's teardown knows how its scope ended

  `use` returns "passed" or "failed" once the scope ends, so a teardown can keep what a failure left for a person to look at.

  Scenario: each scenario's fixture is told whether the scenario passed
    Given the project "fixture-outcome"
    When nuka runs "run"
    Then it exits with 1
    And the project's file "outcomes.txt" is
      """
      passed
      failed
      """

  Scenario: a teardown that raises is a warning, and the scenario keeps its status
    Given the project "fixture-outcome"
    When nuka runs "run"
    Then it exits with 1
    And stderr holds "warning	fixture-teardown-failed	-	fixture \"tenant\" teardown failed: kept the tenant for a look"

  Scenario: the record keeps the teardown error as the fixture raised it
    Given the project "fixture-outcome"
    When nuka runs "run --json"
    Then it exits with 1
    And the envelope at "findings[0].code" is
      """
      "fixture-teardown-failed"
      """
    And the run.json at "scenarios[1].status" is
      """
      "failed"
      """
    And the run.json at "scenarios[1].teardown_errors[0].fixture" is
      """
      "tenant"
      """
    And the run.json at "scenarios[1].teardown_errors[0].message" is
      """
      "kept the tenant\nfor a look"
      """

  Scenario: a process fixture is told whether every scenario of its process passed
    Given the project "fixture-outcome"
    When nuka runs "run"
    Then it exits with 1
    And the project's file "process-outcomes.txt" is
      """
      failed
      """

  Scenario: a worker's process fixture is told the same
    Given the project "fixture-outcome"
    When nuka runs "run --concurrency 2"
    Then it exits with 1
    And the project's file "process-outcomes.txt" is
      """
      failed
      """

  Scenario: a process fixture's teardown error is a finding of the run
    Given the project "fixture-outcome"
    When nuka runs "run --json"
    Then it exits with 1
    And the envelope at "findings[2].message" is
      """
      "fixture \"account\" teardown failed: closed the account"
      """

  Scenario: a worker's process fixture teardown error is a finding of the run
    Given the project "fixture-outcome"
    When nuka runs "run --json --concurrency 2"
    Then it exits with 1
    And the envelope at "findings[2].message" is
      """
      "fixture \"account\" teardown failed: closed the account"
      """

  Scenario: a second call of use raises and names the fixture
    Given the project "fixture-outcome"
    When nuka runs "run --json"
    Then it exits with 1
    And the run.json at "scenarios[2].status" is
      """
      "passed"
      """
    And the run.json at "scenarios[2].teardown_errors[0].message" is
      """
      "Fixture \"twice\" called use(...) more than once; a fixture may call it exactly once"
      """
