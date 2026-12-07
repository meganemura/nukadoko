# access_token and refresh_token are fields whose values the program
# issues; the session key is one a step registers itself.
Nukadoko.config(
  secrets: { redactFields: %w[access_token refresh_token] },
  program: -> { { serve: { command: "node server.mjs {port}", ready: "/up" } } },
)
