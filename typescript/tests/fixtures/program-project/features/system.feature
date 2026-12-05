Feature: The system the scenarios run against

  Scenario: the program answers with the system's env
    When I ask the program who it is
    Then the program and the step saw the same database
