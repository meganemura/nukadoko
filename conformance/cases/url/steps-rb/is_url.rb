class IsUrl < Nukadoko::Step
  description "Read a link from the directory and check its spelling"
  pattern "the {entry:word} entry is a url"
  args { string :entry, "The directory entry" }
  poll false
  claims [{ actual: "link", compare: "is-a", expected: { literal: "url" } }]

  def observe(args:)
    { link: JSON.parse(File.read("links.json")).fetch(args.entry) }
  end
end
