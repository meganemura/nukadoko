Feature: env files fill the env fixture, and what a secret source holds is redacted in each record

  An env file git does not track, or a project outside git, is a secret source: each value four characters or longer is written as {{secret.NAME}} in a record.
  A tracked env file that matches HEAD is plain configuration.

  Scenario: a value from an env file outside git is redacted in the record nuka do prints
    Given the project "secrets"
    When nuka runs 'do read-the-env --args {}'
    Then it exits with 0
    And the envelope at "result" is
      """
      {
        "short": "abc",
        "token": "{{secret.API_TOKEN}}"
      }
      """

  Scenario: a tracked env file that matches HEAD stays plain
    Given the project "secrets" in a git repository
    When nuka runs 'do read-the-env --args {}'
    Then it exits with 0
    And the envelope at "result" is
      """
      {
        "short": "abc",
        "token": "s3cr3t-value"
      }
      """

  Scenario: what a step prints reaches stderr with the secret redacted, and stdout stays the record
    Given the project "secrets"
    When nuka runs 'do print-the-token --args {}'
    Then it exits with 0
    And the envelope at "result" is
      """
      {}
      """
    And stderr holds "token is {{secret.API_TOKEN}}"

  Scenario: what the program prints reaches its log and each step's slice of it with the secret redacted
    Given the project "secret-log"
    When nuka runs "run --json"
    Then it exits with 0
    And no file under ".nukadoko" holds "sekrit123"
    And one file named "program.log" under ".nukadoko" holds "GET /todos?api_key={{secret.API_KEY}}"
    And one file named "program-log.main.txt" under ".nukadoko" holds "served GET /todos?api_key={{secret.API_KEY}}"
    And one file named "program.log" under ".nukadoko" holds "seeded the admin with {{secret.SYSTEM_TOKEN}}"

  Scenario: nuka do writes the program's output with the secret redacted too
    Given the project "secret-log"
    When nuka runs 'do ask-for-the-todos --args {}'
    Then it exits with 0
    And no file under ".nukadoko" holds "sekrit123"
    And one file named "program-log.main.txt" under ".nukadoko" holds "GET /todos?api_key={{secret.API_KEY}}"

  Scenario: a system whose prepare fails names its command with the system's token redacted
    Given the project "secret-log"
    When nuka runs "run --env broken --json"
    Then it exits with 1
    And the run.json at "systems[0].services[0].commands[0].argv[2]" is
      """
      "echo seeding with {{secret.SYSTEM_TOKEN}}; exit 1"
      """
    And the run.json at "systems[0].error" is
      """
      "prepare command sh -c 'echo seeding with {{secret.SYSTEM_TOKEN}}; exit 1' exited with code 1"
      """

  Scenario: a system at a url that holds a secret records the url with the secret redacted
    Given the project "secret-log"
    When nuka runs "run features/system.feature --env remote --json"
    Then it exits with 0
    And no file under ".nukadoko" holds "sekrit123"
    And the run.json at "systems[0].url" is
      """
      "http://localhost:9/{{secret.API_KEY}}"
      """

  Scenario: what setup prints reaches stderr and the program's log with the system's token redacted
    Given the project "secret-setup"
    When nuka runs "run"
    Then it exits with 0
    And stderr holds "seeded the admin with {{secret.SYSTEM_TOKEN}}"
    And one file named "program.log" under ".nukadoko" holds "seeded the admin with {{secret.SYSTEM_TOKEN}}"

  Scenario: a token a step registers, and tokens in the fields the config names, are redacted from the step that learns them on
    Given the project "issued-tokens"
    When nuka runs "run --json"
    Then it exits with 0
    And no file under ".nukadoko" holds "issued-session-7f3c9e1d"
    And no file under ".nukadoko" holds "issued-access-2b8d4a6e"
    And no file under ".nukadoko" holds "issued-refresh-5c1e9f0a"
    And one file named "program.log" under ".nukadoko" holds "GET /profile?t={{secret.SESSION_KEY}}"
    And one file named "program.log" under ".nukadoko" holds "GET /profile?t={{secret.field:access_token}}"
    And stderr holds "read the profile with {{secret.field:refresh_token}}"

  Scenario: a token a worker learns is redacted in the program's log the parent writes
    Given the project "issued-tokens"
    When nuka runs "run --concurrency 2 --json"
    Then it exits with 0
    And no file under ".nukadoko" holds "issued-session-7f3c9e1d"
    And no file under ".nukadoko" holds "issued-access-2b8d4a6e"
    And no file under ".nukadoko" holds "issued-refresh-5c1e9f0a"
    And one file named "program.log" under ".nukadoko" holds "GET /profile?t={{secret.SESSION_KEY}}"
