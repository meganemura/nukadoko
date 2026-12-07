# frozen_string_literal: true
# rbs_inline: enabled

# What `nuka run --headed` changes: the launch options of the browser the
# engine opens for `page`, with `headless: false` over whatever the
# config's `browser` says, and the refusal of a headed run on a machine
# with no display to show it on. A browser a step or a fixture launches
# itself is its own, and this module does not reach it.
#
# A flag and not a config edit, because the person who wants to watch is
# not the person who wrote the config, and a walk cannot switch a browser
# that already launched headless: the only way to watch then is to start
# again, which runs every mutating step again.
module Nukadoko
  module Engine
    module Headed
      # The launch options of a headed run: the config's own, with
      # `headless: false`. Unchanged when `headed` is false.
      #: (Hash[Symbol, untyped], bool) -> Hash[Symbol, untyped]
      def self.launch_options(options, headed)
        headed ? options.merge(headless: false) : options
      end

      # Why a headed browser has nowhere to show, or nil when it has. Only
      # an X11 or Wayland desktop needs a variable to name its display:
      # macOS and Windows always have one for a signed-in user. An empty
      # value names no display. `host_os` is RbConfig's.
      #: (String, Hash[String, String]) -> String?
      def self.missing_display(host_os, env)
        return nil if host_os.match?(/darwin|mswin|mingw|cygwin/)
        return nil unless env.fetch("DISPLAY", "").empty? && env.fetch("WAYLAND_DISPLAY", "").empty?

        "nuka run --headed opens a browser window, and this machine names no display to open it on: " \
          "DISPLAY and WAYLAND_DISPLAY are both unset or empty"
      end
    end
  end
end
