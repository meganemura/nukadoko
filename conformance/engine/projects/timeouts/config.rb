Nukadoko.config(stepTimeout: 300)

# Setup takes longer than the poll's reserve, before observation begins.
Nukadoko.fixture(:initial) do |use|
  sleep 0.2
  use.(0)
end
