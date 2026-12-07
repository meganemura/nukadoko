Feature: tokens in the fields the config names

  Scenario: an access token in JSON and a refresh token in a form
    When tokens are fetched
    And the profile is read with the access token
    And the profile is read with the refresh token
