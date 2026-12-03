Feature: greet says hello

  Scenario: greets by name
    When I run greet with "Ada"
    Then it exits with 0
    And the output is "Hello, Ada!"

  Scenario: no name is an error
    When I run greet with ""
    Then it exits with 1
    And the error says "greet: a name is required"
