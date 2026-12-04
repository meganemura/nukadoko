Feature: a tenant kept when a scenario fails

  Scenario: a scenario that passes
    When the tenant is used
    And the account is used

  Scenario: a scenario that fails
    When the tenant breaks

  Scenario: a fixture that calls use twice
    When the twice fixture is used
