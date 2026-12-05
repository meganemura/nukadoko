# frozen_string_literal: true

require "minitest/autorun"
require "tmpdir"
require "nukadoko"

# A step's trace in a system of more than one service, as the Ruby engine
# keeps it: which service a request reaches and whether it gets the
# step's traceparent, the count of stamped requests per service, each
# service's slice of its own log and its late lines, each in a file named
# by the service, and the `services` fixture. The TypeScript engine does
# the same (typescript/tests/channels-trace.test.ts,
# program-log-slice.test.ts, create-context.test.ts).
class TraceServicesTest < Minitest::Test
  T = Nukadoko::Engine::Trace
  PREFIX = "4bf92f35"
  ORIGINS = [
    { url: "http://localhost:4100", service: "shop", stamped: true },
    { url: "http://localhost:4200", service: "billing", stamped: true },
    { url: "https://crm.example", service: "crm", stamped: false }
  ].freeze

  def boundary = T::Boundary.new(T.new_id(PREFIX), ORIGINS)

  def test_a_request_to_a_stamped_service_is_counted_under_it_and_one_to_an_external_service_gets_no_header
    trace = boundary
    shop = trace.stamp("http://localhost:4100/orders")
    billing = [trace.stamp("http://localhost:4200/invoices"), trace.stamp("http://aki.localhost:4200/invoices")]
    assert_match(/\A00-#{trace.trace_id}-\h{16}-01\z/, shop)
    billing.each { assert_match(/\A00-#{trace.trace_id}-\h{16}-01\z/, _1) }
    assert_nil trace.stamp("https://crm.example/contacts")
    assert_nil trace.stamp("https://elsewhere.example/")
    assert_equal 3, trace.stamped
    assert_equal({ "shop" => 1, "billing" => 2 }, trace.stamped_by)
    assert_equal %w[http://localhost:4100 http://localhost:4200], trace.stamped_urls
  end

  def test_the_service_a_url_reaches_is_the_first_whose_origin_stamps_it
    assert_equal "billing", T.service_at(ORIGINS, "http://localhost:4200/x")[:service]
    assert_equal "crm", T.service_at(ORIGINS, "https://crm.example/x")[:service]
    assert_nil T.service_at(ORIGINS, "http://localhost:4300/x")
    twice = [{ url: "http://localhost:4100", service: "first", stamped: true }, { url: "http://localhost:4100", service: "second", stamped: true }]
    assert_equal "first", T.service_at(twice, "http://localhost:4100/")[:service]
  end

  def test_each_service_slices_its_own_log_into_a_file_named_by_it_and_its_late_lines_into_another
    Dir.mktmpdir do |dir|
      trace = boundary
      trace.stamp("http://localhost:4100/orders")
      trace.stamp("http://localhost:4200/invoices")
      logs = %w[shop billing].to_h { [_1, File.join(dir, "#{_1}.log")] }
      logs.each_value { File.write(_1, "") }
      readers = logs.to_h { |name, path| [name, T::Log.new(path, PREFIX, name)] }
      line = ->(text) { "[#{T.traceparent(trace.trace_id, T.new_span)}] #{text}\n" }
      File.write(logs["shop"], line.("GET /orders"), mode: "a")
      File.write(logs["billing"], line.("GET /invoices") + "untagged\n", mode: "a")
      record = File.join(dir, "record")
      FileUtils.mkdir_p(record)
      slices = readers.transform_values { _1.slice(record, trace) }
      assert_equal({ "shop" => { lines: 1, file: "program-log.shop.txt", stamped: 1 }, "billing" => { lines: 1, file: "program-log.billing.txt", stamped: 1 } }, slices)
      assert_match(%r{GET /invoices\n\z}, File.read(File.join(record, "program-log.billing.txt")))

      File.write(logs["billing"], line.("POST /invoices answered late"), mode: "a")
      late = readers["billing"].late({ trace.trace_id => [1, record] })
      assert_equal({ tagged: 2, late: { trace.trace_id => { lines: 1, file: "program-log-late.billing.txt" } } }, late)
      assert_match(/answered late\n\z/, File.read(File.join(record, "program-log-late.billing.txt")))
      refute File.exist?(File.join(record, "program-log-late.shop.txt"))
    end
  end

  def test_a_step_may_not_take_a_name_a_service_s_log_takes
    %w[program-log.billing.txt Program-Log-Late.Main.txt program-log.b_2-x.txt].each { assert T::Log.file?(_1), _1 }
    %w[program-log.txt program-log..txt program-log.billing.json notes.txt].each { refute T::Log.file?(_1), _1 }
    Dir.mktmpdir do |dir|
      assert_raises(Nukadoko::ReservedEvidenceNameError) { Nukadoko::Engine::Evidence.new(dir).attach("program-log.shop.txt", "x") }
    end
  end

  # The step's own slices carry the service, so the bare name is a step's
  # to use: a service's name is never empty, and the system's copy is in
  # the system's directory, not beside the record.
  def test_a_step_may_not_take_a_name_a_services_execution_events_take
    %w[events.billing.jsonl Events-Late.Main.jsonl events.b_2-x.jsonl].each { assert Nukadoko::Engine::Events.events_file?(_1), _1 }
    %w[events.jsonl events-late.jsonl events..jsonl events.billing.json notes.jsonl].each { refute Nukadoko::Engine::Events.events_file?(_1), _1 }
    Dir.mktmpdir do |dir|
      assert_raises(Nukadoko::ReservedEvidenceNameError) { Nukadoko::Engine::Evidence.new(dir).attach("events.shop.jsonl", "x") }
      Nukadoko::Engine::Evidence.new(dir).attach("events.jsonl", "x")
      assert_equal "x", File.read(File.join(dir, "events.jsonl"))
    end
  end

  def test_services_gives_each_service_by_name_and_names_them_for_one_the_program_does_not_write
    address = ->(url) { Nukadoko::Engine::Program::Address.new(url: url, port: url && URI(url).port, root: "/repo", dir: "/runs/x", env: {}) }
    services = Nukadoko::Services.new({ "shop" => address.("http://localhost:4100"), "billing" => address.("http://localhost:4200"), "seed" => address.(nil) })
    assert_equal "http://localhost:4200", services[:billing].url
    assert_equal 4200, services["billing"].port
    assert_nil services[:seed].url
    assert_equal %w[shop billing seed], services.names
    error = assert_raises(Nukadoko::UnknownServiceError) { services[:crm] }
    assert_equal %(services.crm: the program has no service "crm" (its services are shop, billing, seed)), error.message
    assert_kind_of KeyError, error
    one = Nukadoko::Services.new({ "main" => address.("http://localhost:4100") })
    assert_equal %(services.crm: the program has no service "crm" (its one service is main)), assert_raises(Nukadoko::UnknownServiceError) { one[:crm] }.message
    assert_equal "services.main: this run has no program, so it has no services", assert_raises(Nukadoko::UnknownServiceError) { Nukadoko::Services.new({})[:main] }.message
  end
end
