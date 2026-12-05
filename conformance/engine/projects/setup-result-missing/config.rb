# A program with no setup at all: a step that reads setup_result can only
# raise in its system, which nuka check says before anything runs.
Nukadoko.config(program: -> { { url: "http://127.0.0.1:9" } })
