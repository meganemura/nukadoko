Nukadoko.config(program: -> { { url: "http://localhost:9", stepsReach: "url" } })

Nukadoko.fixture(:client) do |use|
  Nukadoko.run_command("notes", ["init"])
  use.(MCP::Client.new(transport: MCP::Client::Stdio.new(command: "notes")))
end
Nukadoko.fixture(:notes) { |use, client:| use.(client.list_tools) }

# This helper belongs to neither fixture.
def another_client
  Nukadoko.run_command("other", ["init"])
  MCP::Client.new(transport: MCP::Client::Stdio.new(command: "other"))
end
