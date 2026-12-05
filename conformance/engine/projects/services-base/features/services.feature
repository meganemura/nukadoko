Feature: shop reaches billing

  Scenario: shop asks billing
    When I ask shop to relay
    Then the relay answered from "billing"
