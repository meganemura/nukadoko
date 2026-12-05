# frozen_string_literal: true

require "minitest/autorun"
require "nukadoko"

# The summary's line for each service whose code is a checkout outside the
# repository, as the Ruby engine writes it: the commit the systems ran, a
# dirty checkout said and never failed, and under --base that head's
# systems and the base's ran the same one. The TypeScript engine writes the
# same lines (typescript/tests/run-summary-render.test.ts).
class CheckoutSummaryTest < Minitest::Test
  SHA = "9f2c1e0a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e"

  def checkout(name, root, commit, dirty) = { name: name, code: "checkout", root: root, commit: commit, dirty: dirty }

  def system(tree, *services) = { name: "default", tree: tree, services: [{ name: "main", code: "tree", root: "." }, *services] }

  def test_each_checkout_is_named_once_with_its_commit_and_whether_head_and_base_ran_the_same_one
    doc = { systems: [system("head", checkout("shop", "../shop", SHA, false), checkout("crm", "../crm", SHA, true), checkout("seed", "/opt/seed", nil, nil)),
                     system("base", checkout("shop", "../shop", SHA, false))] }
    assert_equal ["- service shop: checkout `../shop` at `9f2c1e0`, the same for head and base",
                  "- service crm: checkout `../crm` at `9f2c1e0` with uncommitted changes",
                  "- service seed: checkout `/opt/seed`, commit unknown (no git state was readable)"],
                 Nukadoko::Engine::Summary.checkout_lines(doc)
  end
end
