Feature: shop and billing answer the same wherever they run

  Scenario: shop asks billing
    When I ask shop to relay
    Then the relay answered from "billing"

  Scenario: a step reaches billing by its name
    When I ask billing who it is
    Then billing answered as "billing"
