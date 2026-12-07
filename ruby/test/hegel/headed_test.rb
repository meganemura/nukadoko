# frozen_string_literal: true

require "hegel"
require "nukadoko"

# `nuka run --headed`: the launch options it gives the browser the engine
# opens, over any config's own, and the refusal where no display is named,
# over drawn systems and environments.
class HeadedTest < Minitest::Test
  include Hegel::Syntax::Methods

  H = Nukadoko::Engine::Headed

  def check(&) = Hegel.test(test_cases: 200, verbosity: :quiet, &)

  # Some of the keys a config author sets, headless among them or not.
  def drawn_options(tc)
    keys = { headless: booleans, slowMo: integers(min_value: 0, max_value: 1000), channel: sampled_from(%w[chrome msedge]) }
    keys.each_with_object({}) { |(key, values), options| options[key] = tc.draw(values) if tc.draw(booleans) }
  end

  def test_a_headed_run_launches_headed_and_keeps_every_other_option
    check do |tc|
      options = drawn_options(tc)
      headed = H.launch_options(options, true)
      assert_equal false, headed[:headless]
      assert_equal options.except(:headless), headed.except(:headless)
    end
  end

  def test_a_run_without_headed_keeps_the_config_options
    check do |tc|
      options = drawn_options(tc)
      assert_same options, H.launch_options(options, false)
    end
  end

  def test_only_an_x11_or_wayland_system_with_no_display_named_is_refused
    check do |tc|
      host_os = tc.draw(sampled_from(%w[linux-gnu darwin24 mingw32 mswin64 freebsd14 openbsd7]))
      env = {}
      %w[DISPLAY WAYLAND_DISPLAY].each do |name|
        value = tc.draw(sampled_from([nil, "", ":0", "wayland-0"]))
        env[name] = value if value
      end
      named = env.values.any? { !_1.empty? }
      desktop = host_os.match?(/darwin|mingw|mswin/)
      assert_equal !desktop && !named, !H.missing_display(host_os, env).nil?
    end
  end
end
