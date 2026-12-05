Feature: reaching the program from a step

  Scenario: a step loads the data with the program's own command line
    Given the data is loaded from the command line
    And the tenant is named
    Then the tenant is "t-one"
