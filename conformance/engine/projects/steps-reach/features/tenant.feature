Feature: one set of steps, wherever the program runs

  Scenario: the tenant the system's setup made is the one the steps read
    Given the tenant is named
    Then the tenant is "t-one"
