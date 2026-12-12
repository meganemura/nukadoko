Feature: Links in a directory

  Scenario Outline: The <entry> link
    Then the <entry> entry is a url

    Examples:
      | entry       |
      | encoded     |
      | nonbreaking |
      | ideographic |
      | separator   |
      | lookalike   |
