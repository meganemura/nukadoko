Feature: a session key the program issues

  Scenario: a step registers the session key, and a later step sends it
    When a session is opened
    And the profile is read with the session key
