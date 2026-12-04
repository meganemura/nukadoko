Feature: a

  Scenario: a bad flag
    Then the error mentions "--bogus"
    And the warning mentions "early"
