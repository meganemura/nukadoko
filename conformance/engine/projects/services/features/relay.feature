Feature: a request to the primary service reaches the other

  Scenario: shop asks billing
    When I ask shop to relay
    Then the relay answered from "billing"
