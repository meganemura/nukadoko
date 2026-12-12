Feature: one step, two wordings

  Scenario: the first wording
    When I double 3
    Then the doubled number is below 7

  Scenario: the second wording
    When twice 4
    Then the doubled number is below 9

  Scenario: an escaped brace is literal and an anonymous type takes several words
    Then the label {value:int} reads Room Seven
