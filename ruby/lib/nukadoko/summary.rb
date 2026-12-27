# frozen_string_literal: true
# rbs_inline: enabled

require "json"
require "time"

# summary.md: the run as a person reads it, rendered from run.json alone,
# in the TypeScript engine's words, so a summary never says something
# run.json does not and `nuka report` renders the same file again from a
# run.json copied off another machine. The sections this engine has no
# field for yet (removed criteria, paths, flags, routes, judgments) are
# left out, as the TypeScript engine leaves them out of a run without
# them.
module Nukadoko
  module Engine
    module Summary
      MARKER = "<!-- nukadoko:run -->"
      # A failed scenario is its cell, and a row with no required cell is
      # its reason line, so the findings list leaves those out.
      TABLE_CODES = %w[scenario-failed walk-stopped criterion-without-required-cell].freeze
      RED = %w[failed unproven moved].freeze
      VALUE_TEXT_LIMIT = 120
      STDOUT_JSON_LIMIT = 200
      ANSI = /\e\[[0-9;]*[A-Za-z]/
      THROW_LOCATION = %r{\A(?:(.*?): )?(?:node:|file://|/|[A-Za-z]:[\\/]).*:\d+\z}
      CARETS = /\A\s*\^+\s*\z/
      CLAIMS_LEAD = "Each line is one claim of a Then: the actual value and where it came from, how it was compared, " \
                    "the expected value and where it came from, whether it held, and the recorded channel that holds the actual value " \
                    "(`measured: none` when no channel does, or when another channel holds the same number). " \
                    "An expected value an earlier step returned or `observe` read gets the same, as `expected measured`."
      LATE_NOTE = " A claim on a count of execution events that the system's stop counted again and judged otherwise says what the whole count came to, after its outcome: it was judged on lines still on their way."
      CONTROL_NOTE = " An entry marked `control` is a control's: a claim it broke is evidence that the scenario tells the behaviour apart, not a failure."
      LIMIT_KINDS = %w[left-out check-skipped control-not-proving no-claim judgment unmeasured after-record unrecorded-log unrecorded-events].freeze
      LIMIT_HEADINGS = {
        "left-out" => ["Criteria not run"],
        "check-skipped" => ["Static check skipped"],
        "control-not-proving" => ["Held, and no control failed at a Then",
                                  "a control of each criterion below ran where its conditions do not hold, and none failed at a Then, so nothing shows its Then notices the behaviour is absent"],
        "no-claim" => ["Scenarios with no claim", "in each scenario below, no claim on a Then line was judged (held, broken, or unjudged)"],
        "judgment" => ["Held on a judgment",
                       "each criterion below asks a reader to judge a value its Then read, and a committed judgment cites that value; nukadoko checks the citation, never the judgment"],
        "unmeasured" => ["Unmeasured actions", "each step below did something nukadoko records but cannot measure, so its record has no evidence of what that action did"],
        "after-record" => ["After a step's record was written",
                           "each step below started an action, or has lines of the program's log or events, after its record was written: they are in that step's own files, and not in its record"],
        "unrecorded-log" => ["The program's log", "what of it no step's record holds"],
        "unrecorded-events" => ["The program's execution events", "what of them no step's record holds"]
      }.freeze

      module_function

      #: (Hash[Symbol, untyped]) -> String
      def render(doc)
        lines = [MARKER, *title(doc), *table(doc), *reasons(doc), *limits_section(doc), *condition(doc),
                 *removed(doc), *intent(doc), *paths(doc), *flags(doc), *routes(doc), *claims(doc), *findings(doc), *rerun(doc)]
        "#{lines.join("\n")}\n"
      end

      # Text outside a code span: `\` doubled first, so the `\` before a
      # `|` survives both the table parser and the inline one, and `<`
      # never opens a tag.
      #: (plain) -> String
      def cell_text(text) = text.to_s.gsub("\\", "\\\\\\\\").gsub("|", "\\|").gsub("<", "&lt;")

      # A code span longer than any backtick run inside it.
      #: (plain) -> String
      def code_span(text)
        text = text.to_s
        fence = "`" * ((text.scan(/`+/).map(&:size).max || 0) + 1)
        padded = text.start_with?("`") || text.end_with?("`") ? " #{text} " : text
        "#{fence}#{padded}#{fence}"
      end

      #: (plain) -> String
      def cell_code(text) = code_span(text).gsub("|", "\\|")

      #: (Integer, String, String) -> String
      def count_of(count, one, many) = "#{count} #{count == 1 ? one : many}"

      #: (Integer) -> String
      def duration(ms)
        total = (([ms, 0].max) / 1000.0).round
        hours, rest = total.divmod(3600)
        minutes, seconds = rest.divmod(60)
        parts = []
        parts << "#{hours}h" if hours.positive?
        parts << "#{minutes}m" if hours.positive? || minutes.positive?
        parts << "#{seconds}s"
        parts.join(" ")
      end

      #: (plain) -> String
      def value_text(value)
        text = JSON.generate(value)
        text.length > VALUE_TEXT_LIMIT ? "#{text[0, VALUE_TEXT_LIMIT]}..." : text
      end

      # The first line with text in it; a Node throw location with its
      # source line and carets is skipped, and a line that ends in a colon
      # takes the next line after it.
      #: (plain, ?bool) -> String?
      def first_visible_line(text, join = true)
        # @type var lines: untyped
        lines = text.to_s.gsub(ANSI, "").split(/\r\n?|[\n\u2028\u2029]/)
        first = lines.index { !_1.strip.empty? }
        return nil unless first

        line = lines[first].strip
        location = THROW_LOCATION.match(line)
        if location && first + 2 < lines.size && CARETS.match?(lines[first + 2])
          error = first_visible_line(lines[(first + 3)..].join("\n"), join)
          if error
            loc = location[1] #: String?
            return loc ? "#{loc}: #{error}" : error
          end
        end
        if join && line.end_with?(":")
          after = first_visible_line(lines[(first + 1)..].join("\n"), false)
          return "#{line} #{after}" if after
        end
        line
      end

      #: (plain) -> String
      def first_error_line(message) = first_visible_line(message) || "(no message)"

      #: (Hash[Symbol, untyped]) -> String
      def cell_word(cell)
        case cell[:outcome]
        when "not-run" then "·"
        when "pass" then "pass"
        else "#{cell[:outcome]}@#{cell[:line]}"
        end
      end

      #: (Hash[Symbol, untyped]) -> Array[Hash[Symbol, untyped]]
      def head_scenarios(doc) = doc[:scenarios].reject { _1[:system] }

      #: (Hash[untyped, untyped]) -> String
      def conditions_text(conditions)
        return "none" if conditions.empty?

        conditions.map { |name, value| "#{name}: #{value.is_a?(String) ? JSON.generate(value) : value}" }.join(", ")
      end

      #: (Hash[Symbol, untyped]) -> Array[String]
      def title(doc)
        rows = doc[:table][:rows]
        count = ->(verdict) { rows.count { _1[:verdict] == verdict } }
        criteria = count_of(rows.size, "criterion", "criteria")
        envs = doc[:environments].size
        parts = [envs > 1 ? "#{criteria} in #{envs} environments" : criteria, "#{count.("held")} held"]
        %w[proven removed failed unproven moved].each { parts << "#{count.(_1)} #{_1}" if count.(_1).positive? }
        # Judgments are counted apart from the verdicts they stand beside, so
        # a reader never adds a judged row to the held ones it is counted in.
        Judgments::TITLE_ORDER.each do |state|
          judged = rows.count { _1.dig(:judgment, :state) == state }
          parts << "#{judged} #{judged == 1 ? "judgment" : "judgments"} #{state}" if judged.positive?
        end
        lines = ["# nukadoko run #{doc[:verdict]}: #{parts.join(", ")}"]
        lines.push("", walk_sentence(doc[:walk], doc[:headed] == true)) if doc[:walk]
        explained = rows.any? do |row|
          next true if %w[unproven moved].include?(row[:verdict])
          next true if row[:judgment] && row[:judgment][:state] != "judged"
          next false unless row[:verdict] == "failed"

          required = row[:cells].select { _1[:role] == "required" }
          required.empty? || required.any? { !%w[pass not-run].include?(_1[:outcome]) }
        end
        if doc[:verdict] == "failed" && !explained
          lines.push("", "No scenario that ran failed, but the run did: a BeforeAll or AfterAll hook, or a worker that wrote no scenario, " \
                         "failed outside every scenario. The findings below name it.")
        end
        lines
      end

      #: (Hash[Symbol, untyped]) -> String
      def table_cell(cell)
        notes = [*("control" if cell[:role] == "control"), *("#{cell[:runs]} runs" if cell[:runs].to_i > 1)]
        "#{cell_word(cell)}#{notes.empty? ? "" : " (#{notes.join(", ")})"}"
      end

      #: (Hash[Symbol, untyped]) -> Array[String]
      def table(doc)
        systems = doc[:table][:systems]
        rows = doc[:table][:rows]
        base = doc[:table][:base]
        return [] if rows.empty?

        heading = lambda do |column|
          declared = column[:system] == "head" ? doc[:environments].find { _1[:name] == column[:environment] }&.dig(:conditions) : nil #: Hash[untyped, untyped]?
          "#{column[:system]} #{column[:environment]}#{declared ? " (#{conditions_text(declared)})" : ""}"
        end
        change = lambda do |row|
          next [] unless base

          renamed = row[:renamed_from] ? ", renamed from #{cell_code(row[:renamed_from][:feature])} #{cell_text(row[:renamed_from][:name])}" : ""
          ["#{row[:change]}#{renamed}#{", retagged" if row[:retagged]}"]
        end
        seen = seen_column(doc)
        # The judgment column only when a row has one.
        judged = rows.any? { _1[:judgment] }
        [
          *base_line(doc),
          "",
          "| verdict | #{"judgment | " if judged}criterion | #{"change | " if base}#{systems.map { cell_text(heading.(_1)) }.join(" | ")}#{" | seen" if seen} |",
          "| --- | #{"--- | " if judged}--- | #{"--- | " if base}#{systems.map { "---" }.join(" | ")}#{" | ---" if seen} |",
          *rows.map do |row|
            written = [*row[:conditions], *row[:expects]]
            tags = written.empty? ? "" : " #{written.map { cell_code(_1) }.join(" ")}"
            cells = systems.map do |column|
              cell = row[:cells].find { _1[:system] == column[:system] && _1[:environment] == column[:environment] }
              cell ? table_cell(cell) : ""
            end
            judgment = judged ? [row.dig(:judgment, :state).to_s] : []
            "| #{[row[:verdict], *judgment, "#{cell_code("#{row[:feature]}:#{row[:line]}")} #{cell_text(row[:name])}#{tags}", *change.(row), *cells, *(seen ? [seen.(row)] : [])].join(" | ")} |"
          end
        ]
      end

      # The line above the table under `--base`: what the run compared with,
      # how many criteria changed, and whether the mapping changed and what
      # in it, since an unchanged criterion over a changed mapping is what
      # the old system was run for.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def base_line(doc)
        base = doc[:table][:base] or return []
        rows = doc[:table][:rows]
        count = ->(change) { rows.count { _1[:change] == change } }
        changes = "#{count.("unchanged")} unchanged, #{count.("changed")} changed, #{count.("new")} new, #{count.("removed")} removed"
        mapping = doc[:table][:mapping_changes]
        parts = []
        if mapping
          parts << "#{mapping[:files].size == 1 ? "file" : "files"} #{mapping[:files].map { cell_code(_1) }.join(", ")}" if mapping[:files].any?
          parts << "the config's mapping part" if mapping[:config]
          parts << "the conditions of #{mapping[:conditions].map { cell_code(_1) }.join(", ")}" if mapping[:conditions].any?
          parts << "defaultEnvironments" if mapping[:default_environments]
        end
        unchanged = rows.select { _1[:change] == "unchanged" && _1[:verdict] != "failed" }
        ran_old = unchanged.count do |row|
          old = row[:cells].select { _1[:system] == "old" }
          old.any? && old.none? { _1[:outcome] == "not-run" }
        end
        old_ran = if ran_old == unchanged.size then "so the old system ran each unchanged criterion under the base's steps."
                  else "so each unchanged criterion needed the old system, but it ran #{ran_old.zero? ? "none of them" : "only #{ran_old} of the #{unchanged.size}"}; each moved row says why."
                  end
        mapping_line = if doc[:table][:mapping_changed]
                         "The mapping changed (#{parts.empty? ? "the base's could not be read" : parts.join("; ")}), #{old_ran}"
                       else "The mapping did not change, so no unchanged criterion needed the old system."
                       end
        compared = base[:commit].start_with?(base[:ref]) ? cell_code(base[:ref]) : "#{cell_code(base[:ref])} (`#{base[:commit][0, 7]}`)"
        # Judgments are not mapping, so the line names them apart: a reviewer
        # approves what a judge said beside what the steps do.
        judgments = doc[:table][:judgments_changed] || []
        judgment_line = if judgments.empty? then ""
                        else " #{judgments.size == 1 ? "A judgment file" : "Judgment files"} changed since the base: #{judgments.map { cell_code(_1) }.join(", ")}."
                        end
        ["", "Compared with #{compared}: #{changes}. #{mapping_line}#{judgment_line}"]
      end

      # Each criterion the base holds and head does not, with its sentences
      # at the base, so a reader approving the change sees what it drops.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def removed(doc)
        rows = doc[:table][:rows].select { _1[:verdict] == "removed" }
        return [] if rows.empty?

        lines = ["", "## Removed criteria", "", "Each criterion below is in the base and not in head, quoted as the base has it."]
        rows.each do |row|
          text = row[:lines] || []
          fence = "`" * ([2, *text.flat_map { _1.scan(/`+/).map(&:size) }].max + 1)
          lines.push("", "### #{cell_code("#{row[:feature]}:#{row[:line]}")} #{cell_text(row[:name])}", "", "#{fence}gherkin", *text, fence)
        end
        lines
      end

      # A capture taken at least this long after its reading says so beside
      # its link: a page that changes on a timer of a few hundred
      # milliseconds can show another state by then.
      LATE_VIEW_MS = 100

      # Where a Then's judged moment can be seen: each open page's view
      # right after the reading its claims were judged on, its screenshot
      # before its ARIA snapshot, or, for a Then that read no page, the
      # requests its own step sent. Each link is [label, href, after_ms].
      #: (Hash[Symbol, untyped]) -> Array[Array[untyped]]
      def seen_links(step)
        pages = step.dig(:judged_view, :pages) || []
        links = pages.flat_map do |page|
          name = pages.size == 1 ? "page" : "page #{page[:page]}#{page[:as].nil? ? "" : " of #{page[:as]}"}"
          [*(page[:screenshot] ? [[name, page[:screenshot][:file], page[:screenshot][:after_reading_ms]]] : []),
           *(page[:aria] ? [["#{name} ARIA", page[:aria][:file], page[:aria][:after_reading_ms]]] : [])]
        end
        # A Then that read a page is linked to its view or to nothing: the
        # requests its pages sent during the step are not what it read.
        return links if step[:judged_view] || step[:pages]

        http = step.dig(:observed, :http)
        return [] unless step[:record] && http.is_a?(Integer) && http.positive?

        [["responses", "#{step[:record].sub(%r{/+\z}, "")}/http.jsonl"]]
      end

      #: (String, String) -> String
      def markdown_link(label, href)
        text = label.gsub(/[\r\n]/, " ").gsub(/[\\\[\]]/) { "\\#{_1}" }
        return "#{text} `#{href.gsub(/[\r\n]/, " ").tr("`", "'")}`" if href.match?(/[<>\n\r]/)

        "[#{text}](<#{href}>)"
      end

      #: (Array[Array[untyped]]) -> String
      def seen_text(links) = links.map { |label, href, after| "#{markdown_link(label, href)}#{after && after >= LATE_VIEW_MS ? " (taken #{after} ms after the reading)" : ""}" }.join(", ")

      #: (Hash[Symbol, untyped]) -> (^(Hash[Symbol, untyped]) -> String)?
      def seen_column(doc)
        chosen = {}
        head_scenarios(doc).each do |scenario|
          key = [scenario[:feature], scenario[:line]]
          held = chosen[key]
          chosen[key] = scenario if held.nil? || (held[:status] == "passed" && scenario[:status] != "passed")
        end
        links_of = lambda do |scenario|
          scenario[:steps].filter_map do |step|
            next unless step[:claims]

            label, href = seen_links(step).first
            markdown_link((step[:line] || scenario[:line]).to_s, href).gsub("|", "\\|") if href
          end
        end
        return nil if chosen.values.none? { links_of.(_1).any? }

        ->(row) { (scenario = chosen[[row[:feature], row[:line]]]) ? links_of.(scenario).join(" ") : "" }
      end

      #: (Hash[Symbol, untyped]) -> Array[String]
      def reasons(doc)
        red = doc[:table][:rows].select { RED.include?(_1[:verdict]) }
        # A row the judgments leave red says why on a line of its own, before
        # the verdicts' reasons: its verdict may be green.
        open = doc[:table][:rows].select { _1[:judgment] && _1[:judgment][:state] != "judged" }
        return [] if red.empty? && open.empty?

        lines = [""]
        open.each do |row|
          lines << "- #{code_span("#{row[:feature]}:#{row[:line]}")} #{cell_text(row[:name])}: judgment #{row[:judgment][:state]}: #{cell_text(row[:judgment][:reason])}"
        end
        red.each do |row|
          lines << "- #{code_span("#{row[:feature]}:#{row[:line]}")} #{cell_text(row[:name])}: #{cell_text(row[:reason])}"
          system = { "moved" => "old", "unproven" => "base" }.fetch(row[:verdict], "head")
          cell = row[:cells].find { _1[:system] == system && _1[:role] == "required" && !%w[pass not-run].include?(_1[:outcome]) }
          next unless cell

          execution = doc[:scenarios].find do |scenario|
            at = scenario[:row] || { feature: scenario[:feature], line: scenario[:line] }
            at[:feature] == row[:feature] && at[:line] == row[:line] && (scenario[:system] || "head") == system &&
              scenario[:environment] == cell[:environment] && (scenario[:status] != "passed" || Underneath.demoting(scenario))
          end
          failure = execution && describe_failure(execution)
          lines << "  - #{system == "head" ? "" : "#{system}: "}#{failure}" if failure
        end
        lines
      end

      # Where an execution stopped: the step, the error's first line, the
      # producers that exited nonzero, the last command that did, the
      # record, and where the Then can be seen.
      #: (Hash[Symbol, untyped]) -> String?
      def describe_failure(scenario)
        if scenario[:status] == "stopped" && scenario[:stopped]
          last = scenario[:steps][scenario[:stopped][:after_step] - 1] || {}
          parts = ["#{cell_text("step \"#{last[:text]}\"")}: #{code_span("the walk was stopped after this step with nuka step stop")}"]
          parts << "record #{code_span(last[:record])}" if last[:record]
          return parts.join("; ")
        end
        step = scenario[:steps].find { !%w[passed skipped].include?(_1[:status]) }
        return underneath_failure(scenario) unless step

        parts = ["#{cell_text("step \"#{step[:text]}\"")}: #{code_span(first_error_line(step.dig(:error, :message)))}"]
        exited_producers(step[:used]).each do |name, code, output|
          parts << "used #{cell_text(name)} exit #{code}: #{code_span(output)}"
        end
        command = (step.dig(:observed, :processes) || []).reverse.find { _1[:exit_code] != 0 }
        parts << "ran #{code_span(command[:command].join(" "))}" if command
        parts << "record #{code_span(step[:record])}" if step[:record]
        seen = step[:claims] ? seen_text(seen_links(step)) : ""
        parts << "seen #{seen}" unless seen.empty?
        parts.join("; ")
      end

      # Where a pass a failure underneath made broke failed: the step and
      # each failure there that no tag of the scenario accepts.
      #: (Hash[Symbol, untyped]) -> String?
      def underneath_failure(scenario)
        first = Underneath.demoting(scenario)
        return nil unless first

        at = scenario[:steps][first[:step]]
        unexpected = Underneath.failures(scenario).select { _1[:step] == first[:step] && _1[:expected_by].nil? }
        parts = ["#{cell_text("step \"#{at[:text]}\"")}: #{code_span(unexpected.map { Underneath.text(_1) }.join("; "))}"]
        parts << "record #{code_span(at[:record])}" if at[:record]
        parts.join("; ")
      end

      #: (Array[Hash[Symbol, untyped]]?) -> Array[[untyped, Integer, String]]
      def exited_producers(used)
        (used || []).filter_map do |entry|
          result = entry[:result]
          next unless result.is_a?(Hash)

          code, stderr, stdout = result.values_at(:exitCode, :stderr, :stdout)
          next unless code.is_a?(Integer) && code != 0 && stderr.is_a?(String)

          from_stdout = stdout.is_a?(String) ? stdout_line(stdout) : nil
          [entry[:step], code, first_visible_line(stderr) || (from_stdout ? "stdout: #{from_stdout}" : "(no output)")]
        end
      end

      #: (String) -> String?
      def stdout_line(stdout)
        text = stdout.gsub(ANSI, "").strip
        return nil if text.empty?

        compact = (JSON.generate(JSON.parse(text)).gsub("\u2028", "\\u2028").gsub("\u2029", "\\u2029") rescue nil) if text.start_with?("{", "[")
        return first_visible_line(text) unless compact

        compact.length > STDOUT_JSON_LIMIT ? "#{compact[0, STDOUT_JSON_LIMIT]}..." : compact
      end

      # The gaps a green verdict does not cover, computed again from
      # run.json's other fields, never read from a stored list.
      #: (Hash[Symbol, untyped]) -> Array[Hash[Symbol, untyped]]
      def limits(doc)
        head = head_scenarios(doc)
        rows = doc[:table][:rows]
        list = []
        left_out = doc[:table][:left_out].to_i
        if left_out.positive?
          list << { kind: "left-out", fix: "run again with `--env` naming an environment that meets their conditions",
                    detail: left_out == 1 ? "1 criterion not run: its conditions hold in no selected environment" : "#{left_out} criteria not run: their conditions hold in no selected environment" }
        end
        if doc[:check] == "skipped"
          list << { kind: "check-skipped", detail: "the run started with `nuka run --no-check`, so no finding of `nuka check` held it back", do: "nuka check" }
        end
        red = rows.select { RED.include?(_1[:verdict]) }.map { [_1[:feature], _1[:line]] }
        unjudged = head.select { _1[:role] != "control" && _1[:judged_by] && _1[:judged_by] != "judgment" && !red.include?([_1[:feature], _1[:line]]) }
        places = unjudged.map { [_1[:feature], _1[:line]] }
        # A row a judgment decides compares nothing in its Then, so no
        # control of it could fail there: its entry is the judgment's.
        judged_rows = rows.select { _1[:judgment] }.map { [_1[:feature], _1[:line]] }
        rows.each do |row|
          next if row[:verdict] != "held" || places.include?([row[:feature], row[:line]]) || judged_rows.include?([row[:feature], row[:line]])

          limit = control_limit(row, head)
          list << limit if limit
        end
        by_place = ->(a, b) { [a[:feature].to_s, a[:line].to_i] <=> [b[:feature].to_s, b[:line].to_i] }
        list.concat(unjudged.uniq { [_1[:feature], _1[:line]] }.map do |scenario|
          { kind: "no-claim", feature: scenario[:feature], line: scenario[:line], text: scenario[:scenario],
            detail: scenario[:judged_by] == "compat" ? "no claim judged it, and a compat step in Then position may have, by throwing or not, where nukadoko cannot see what it checked" : "no claim on a Then line was judged in it", fix: "end the scenario with a Then whose step declares claims" }
        end.sort(&by_place))
        list.concat(judgment_limits(rows))
        list.concat(step_limits(head).sort(&by_place))
        (doc[:systems] || []).each { list.concat(system_limits(_1)) }
        list.sort_by.with_index { |limit, index| [LIMIT_KINDS.index(limit[:kind]), index] }
      end

      # One entry per row a judgment holds green: nukadoko checked that the
      # value is the one judged, and nothing of the judgment itself. A value
      # judged as an ARIA snapshot names what that leaves out: a change only
      # to how the page looks keeps the snapshot, and so the judgment.
      #: (Array[Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def judgment_limits(rows)
        rows.filter_map do |row|
          judgment = row[:judgment]
          next unless judgment && judgment[:state] == "judged"

          by = judgment[:reads].map { _1.dig(:judgment, :by) || "" }.uniq.map { code_span(_1) }.join(", ")
          aria = judgment[:reads].any? { _1[:measured] == "aria-snapshot" } ? "; it is bound to the ARIA snapshot, so a change only to how the page looks keeps it current" : ""
          # Under --base, a judgment the change itself brought is the change
          # judging its own output, which the reviewer reads first.
          added = judgment[:reads].any? { _1.dig(:judgment, :in_base) == false } ? " that this change added" : ""
          { kind: "judgment", feature: row[:feature], line: row[:line], text: row[:name],
            detail: "stands on a judgment by #{by}#{added}: nukadoko checked that the value is the one judged, not the judgment#{aria}" }
        end
      end

      # How many unmeasured actions one entry names before it counts the rest.
      UNMEASURED_SHOWN = 3

      # Per step: what it did that nukadoko saw and could not measure
      # (`observed.unmeasured`), and what reached its files after its record
      # was written. Under `--repeat` the same step with the same gap is one
      # entry, citing its first record.
      #: (Array[Hash[Symbol, untyped]]) -> Array[Hash[Symbol, untyped]]
      def step_limits(head)
        limits = {} #: Hash[Hash[Symbol, untyped], Hash[Symbol, untyped]]
        add = ->(limit) { limits[limit.except(:record)] ||= limit }
        head.each do |scenario|
          scenario[:steps].each do |step|
            at = { feature: scenario[:feature], line: step[:line] || scenario[:line], text: step[:text], environment: scenario[:environment], record: step[:record] }.compact
            unmeasured = step.dig(:observed, :unmeasured) || []
            if unmeasured.any?
              shown = unmeasured.first(UNMEASURED_SHOWN).map { "#{_1[:kind].sub("_", " ")} #{code_span(_1[:detail])}" }
              shown << "and #{unmeasured.size - UNMEASURED_SHOWN} more" if unmeasured.size > UNMEASURED_SHOWN
              fix = unmeasured.any? { _1[:kind] == "child_process" } ? { fix: "start a process with `run_command` to record it" } : {}
              add.({ kind: "unmeasured", **at, detail: shown.join(", "), **fix })
            end
            unjudged = unjudged_failures(step)
            add.({ kind: "unmeasured", **at, detail: unjudged.join(", ") }) if unjudged.any?
            late = late_items(step)
            add.({ kind: "after-record", **at, detail: late.join(", ") }) if late.any?
          end
        end
        limits.values
      end

      # What of a step's failures underneath could not be seen: its cell
      # was judged without them.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def unjudged_failures(step)
        unseen = step.dig(:underneath, :unseen)
        return [] unless unseen

        http = if !unseen.key?(:http_lines) then []
               elsif unseen[:http_lines].nil? then ["#{code_span("http.jsonl")} could not be read, so no response status of the step was judged"]
               else ["#{count_of(unseen[:http_lines], "request", "requests")} with no readable line in #{code_span("http.jsonl")}, whose status was not judged"]
               end
        errors = unseen[:page_errors] ? ["#{count_of(unseen[:page_errors], "page error", "page errors")} past the record's cap, not judged"] : []
        http + errors
      end

      # What reached a step's own files after its record was written: this
      # is the one place that says those lines exist, and names their file.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def late_items(step)
        items = [] #: Array[String]
        started = step[:after_step_end]
        if started
          parts = [*("#{count_of(started[:requests], "request", "requests")} in #{code_span(started[:http] || "http.jsonl")}" if started[:requests].to_i.positive?),
                   *(count_of(started[:processes], "process", "processes") if started[:processes].to_i.positive?),
                   *("#{count_of(started[:mcp], "MCP call", "MCP calls")} in #{code_span("mcp.jsonl")}" if started[:mcp].to_i.positive?)]
          items << "started after the step ended: #{parts.join(", ")}" if parts.any?
        end
        # A step of a system of more than one service names the service whose
        # log a late line is in.
        named = (step.dig(:observed, :program_log, :services) || {}).size > 1
        lates = [*(step[:program_log_late] || {}).map { |service, late| [late, named ? "service #{service}'s log" : "the program's log"] },
                 *(step[:events_late] || {}).map { |service, late| [late, named ? "service #{service}'s events" : "the program's events"] }]
        lates.each do |late, what|
          next unless late

          lines = count_of(late[:lines], "line", "lines")
          items << (late[:file].nil? ? "#{lines} of #{what} after the step ended, which could not be written" : "#{lines} of #{what} after the step ended, in #{code_span(late[:file])}")
        end
        items
      end

      # Once per service of each system, what of the program's log and
      # execution events no step's record holds. A system of more than one
      # service names the service on each entry. A head step's late lines
      # are its own entry, so the system names its late count only when it
      # is the pattern a program that buffers its output on a pipe makes,
      # or when the system is the base's or the old one.
      #: (Hash[Symbol, untyped]) -> Array[Hash[Symbol, untyped]]
      def system_limits(system)
        services = system[:services] || []
        services.flat_map { service_limits(system, _1, services.size > 1) }
      end

      #: (Hash[Symbol, untyped], Hash[Symbol, untyped], bool) -> Array[Hash[Symbol, untyped]]
      def service_limits(system, service, named)
        tree = system[:tree] || "head"
        at = { environment: system[:name], system: tree, **(named ? { service: service[:name] } : {}) }
        limits = [] #: Array[Hash[Symbol, untyped]]
        not_read = "not read, since the program runs at #{service[:url] || "a URL"}, which nukadoko did not start"
        late_log = ->(count) { "#{count_of(count, "line", "lines")} carrying a step's trace id arrived after that step ended (#{code_span(Trace::Log.late_file(service[:name].to_s))})" }
        if service.key?(:program_log) && service[:program_log].nil?
          limits << { kind: "unrecorded-log", **at, detail: not_read }
        elsif (log = service[:program_log]) && log[:stamped].positive?
          if log[:tagged].zero?
            limits << { kind: "unrecorded-log", **at, detail: "carries no trace ids, so each step's slice of it is empty" }
          elsif log[:late].positive? && log[:lines].zero?
            limits << { kind: "unrecorded-log", **at,
                        detail: "#{late_log.(log[:late])}, and none in time, which is what a program that buffers its output on a pipe looks like",
                        fix: "if that is the cause, set `STDOUT.sync = true` in Ruby, or `PYTHONUNBUFFERED=1` for Python" }
          elsif log[:late].positive? && tree != "head"
            limits << { kind: "unrecorded-log", **at, detail: late_log.(log[:late]) }
          end
        end
        if service.key?(:events) && service[:events].nil?
          limits << { kind: "unrecorded-events", **at, detail: not_read }
        elsif (events = service[:events])
          if events[:lines].zero?
            limits << { kind: "unrecorded-events", **at, detail: "the program wrote no line to the file #{code_span("{events}")} names, so no step's record has an event" }
          else
            kinds = (events[:undefined_kinds] || {}).to_a
            facts = [
              *("#{count_of(events[:late], "line", "lines")} carrying a step's trace id arrived after that step ended (#{code_span(Events.late_file(service[:name].to_s))})" if events[:late].positive? && tree != "head"),
              *("#{count_of(events[:unreadable], "line is", "lines are")} not one readable line of the format" if events[:unreadable].positive?),
              *("#{count_of(kinds.sum { _2 }, "line names", "lines name")} a kind the format does not define (#{kinds.map { code_span(_1.first.to_s) }.join(", ")})" if kinds.any?)
            ]
            if facts.any?
              copy = events[:file].nil? ? "the system's copy of the file could not be written" : "the whole file is in #{code_span(events[:file])}"
              limits << { kind: "unrecorded-events", **at, detail: "#{facts.join("; ")}; #{copy}" }
            end
          end
        end
        limits
      end

      #: (Hash[Symbol, untyped], Array[Hash[Symbol, untyped]]) -> Hash[Symbol, untyped]?
      def control_limit(row, head)
        controls = row[:cells].select { _1[:system] == "head" && _1[:role] == "control" }
        return nil if controls.empty?

        outcomes = controls.map { _1[:outcome] }
        fix = if outcomes.include?("pass") then "make the Then check what its condition switches, or check that the control's environment switches it"
              elsif outcomes.include?("broke") then "make the steps before the Then run where its conditions do not hold, so the Then is what fails there"
              end
        stopped = head.find do |scenario|
          scenario[:feature] == row[:feature] && scenario[:line] == row[:line] && scenario[:role] == "control" &&
            scenario[:status] != "passed" && controls.any? { _1[:environment] == scenario[:environment] }
        end
        record = stopped && stopped[:steps].find { !%w[passed skipped].include?(_1[:status]) }&.dig(:record)
        { kind: "control-not-proving", feature: row[:feature], line: row[:line], text: row[:name],
          detail: "no control failed at a Then where its conditions do not hold (#{controls.map { "#{_1[:environment]}: #{cell_word(_1)}" }.join(", ")})",
          record: record, fix: fix }.compact
      end

      #: (Hash[Symbol, untyped]) -> String
      def closer_text(limit) = [*("do: #{code_span(limit[:do])}" if limit[:do]), *("fix: #{limit[:fix]}" if limit[:fix])].join("; ")

      #: (Hash[Symbol, untyped], bool) -> String
      def limit_place(limit, named)
        return limit[:environment] ? "system #{cell_text(limit[:system].nil? || limit[:system] == "head" ? limit[:environment] : "#{limit[:environment]} (#{limit[:system]})")}#{", service #{cell_text(limit[:service])}" if limit[:service]}" : "" unless limit[:feature]

        environment = named && limit[:environment] ? " (#{cell_text(limit[:environment])})" : ""
        "#{code_span("#{limit[:feature]}:#{limit[:line]}")}#{limit[:text] ? " #{cell_text(limit[:text])}" : ""}#{environment}"
      end

      #: (Hash[Symbol, untyped]) -> Array[String]
      def limits_section(doc)
        list = limits(doc)
        return [] if list.empty?

        named = doc[:environments].size > 1
        lines = ["", "## What this run does not show", "",
                 "Each item below is something the verdicts above do not cover, listed under its kind in run.json's `limits`.", ""]
        tail = ->(text) { text.empty? ? "" : "; #{text}" }
        LIMIT_KINDS.each do |kind|
          entries = list.select { _1[:kind] == kind }
          next if entries.empty?

          name, lead = LIMIT_HEADINGS.fetch(kind)
          closers = entries.map { closer_text(_1) }.uniq
          shared = entries.size > 1 && closers.size == 1 ? closers.first : ""
          only = entries.first
          if entries.size == 1 && limit_place(only, named).empty?
            lines << "- **#{name}** (`#{kind}`): #{only[:detail]}#{tail.(closer_text(only))}"
            next
          end
          lines << "- **#{name}** (`#{kind}`, #{entries.size})#{lead ? ": #{lead}" : ""}#{tail.(shared)}"
          entries.each do |limit|
            record = limit[:record] ? "; record #{code_span(limit[:record])}" : ""
            lines << "  - #{limit_place(limit, named)}: #{limit[:detail]}#{record}#{shared.empty? ? tail.(closer_text(limit)) : ""}"
          end
        end
        lines
      end

      #: (Array[String]) -> String
      def tag_flags(expressions) = code_span(expressions.map { "--tag #{JSON.generate(_1)}" }.join(" "))

      #: (Hash[Symbol, untyped]) -> Array[String]
      def condition(doc)
        commit = doc[:commit]
        commit_line = if commit.nil? then "- commit: unknown (no git state was readable when the run started)"
                      else "- commit: `#{commit[:sha][0, 7]}`#{" with uncommitted changes" if commit[:dirty]}"
                      end
        environments = doc[:environments].map do |environment|
          at = environment[:base_url] ? " at #{environment[:base_url]}" : ""
          notes = [*("conditions #{conditions_text(environment[:conditions])}" if environment[:conditions]),
                   *("target version #{environment[:target_version]}" if environment[:target_version])]
          "- environment: #{environment[:name]}#{at}#{notes.empty? ? "" : " (#{notes.join(", ")})"}"
        end
        tagged = doc[:tag_selection]
        selection = if doc[:selection] == "full"
                      tagged ? "- selection: full (every scenario of the targeted files meets #{tag_flags(tagged[:expressions])})" : "- selection: full"
                    elsif tagged
                      "- selection: partial (#{tag_flags(tagged[:expressions])} left out #{count_of(tagged[:left_out], "scenario", "scenarios")} of the targeted files)"
                    else "- selection: partial (a line target left out other scenarios of its file)"
                    end
        proof = doc[:table][:proof_runs]
        proof_line = if proof == Table::PROOF_RUNS then []
                     else ["- proof runs: #{proof} (`--proof-runs`: a control proves its row once it breaks the same claim at one Then line in #{proof} runs)"]
                     end
        elapsed = ((Time.iso8601(doc[:finished_at]) - Time.iso8601(doc[:started_at])) * 1000).round
        order = doc[:order]
        order_line = if order && order[:kind] == "shuffled"
                       ["- order: shuffled, seed #{order[:seed]} (`--order shuffled:#{order[:seed]}` runs this order again)"]
                     else []
                     end
        browsers = doc[:scenarios].filter_map { "#{_1[:browser][:type]} #{_1[:browser][:version]}" if _1[:browser] }.uniq
        # Only a headed browser is said: headless is what a run launches
        # without --headed unless the config says otherwise.
        headed = doc[:headed] == true ? " (headed: `--headed`)" : ""
        browser = browsers.empty? ? "- browser: none launched" : "- browser: #{browsers.join(", ")}#{headed}"
        ["", commit_line, *environments, *checkout_lines(doc), browser, selection, *order_line, *proof_line,
         "- nukadoko: #{doc[:nukadoko]}", "- run: #{doc[:run_id]}",
         "- started #{doc[:started_at]}, finished #{doc[:finished_at]} (#{duration(elapsed)})"]
      end

      # A checkout holds code the run's commit does not name: it sits
      # outside the repository. One line per checkout says which commit the
      # systems ran, and, under --base, that head's systems and the base's ran
      # the same one, since a checkout is the same directory in every tree.
      # A dirty checkout fails nothing; the line says so, as the commit
      # line does.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def checkout_lines(doc)
        found = {} #: Hash[Array[untyped], Hash[Symbol, untyped]]
        (doc[:systems] || []).each do |system|
          system[:services].each do |service|
            next unless service[:code] == "checkout" && service[:root]

            entry = found[[service[:name], service[:root], service[:commit], service[:dirty]]] ||= { **service.slice(:name, :root, :commit, :dirty), trees: [] }
            tree = system[:tree] || "head"
            entry[:trees] << tree unless entry[:trees].include?(tree)
          end
        end
        found.values.map do |entry|
          commit = entry[:commit] #: String?
          at = if commit.nil? then ", commit unknown (no git state was readable)"
               else " at `#{commit[0, 7]}`#{" with uncommitted changes" if entry[:dirty] == true}"
               end
          trees = entry[:trees] #: Array[String]
          shared = trees.size < 2 ? "" : ", the same for #{trees[0..-2].to_a.join(", ")} and #{trees.last}"
          "- service #{entry[:name]}: checkout #{code_span(entry[:root])}#{at}#{shared}"
        end
      end

      # The claim as ClaimLine writes it, then where its values were
      # measured: a value no recorded channel holds is what a constant in
      # step code looks like, so the line says `measured: none`.
      #: (Hash[Symbol, untyped], String?) -> String
      def claim_line(claim, own) = "#{ClaimLine.line(claim)}#{after_system_stop_text(claim)}#{measured_text(claim, own)}"

      # A claim on a count of execution events the system's stop judged
      # otherwise was judged on lines still on their way: its line says what
      # the whole count came to, since its outcome proves nothing.
      #: (Hash[Symbol, untyped]) -> String
      def after_system_stop_text(claim)
        after = (claim[:each] ? nil : claim[:after_system_stop]) #: Hash[Symbol, untyped]?
        return "" if after.nil? || after[:outcome] == claim[:outcome]

        "; after the system stopped, #{after[:reason]}, and the cell is broke"
      end

      #: (Hash[Symbol, untyped], String?) -> String
      def measured_text(claim, own)
        return "" if claim[:outcome] == "unobserved"

        actual = "; measured: #{channel_text(claim[:measured], own)}"
        return claim.key?(:expected_measured) ? "#{actual}; expected measured: #{channel_text(claim[:expected_measured], own)}" : actual unless claim[:each]

        declared = [*(claim[:each][:where] || []).each_with_index.map { ["where[#{_2}]", _1] }, *claim[:each][:claims].each_with_index.map { ["claims[#{_2}]", _1] }]
                   .select { _2.key?(:expected_measured) }.map { "#{_1} #{channel_text(_2[:expected_measured], own)}" }
        declared.empty? ? actual : "#{actual}; expected measured: #{declared.join(", ")}"
      end

      #: (Hash[Symbol, untyped]?, String?) -> String
      def channel_text(measured, own)
        return "none" unless measured

        measured[:step_record_id] == own ? measured[:channel] : "#{measured[:channel]} of #{measured[:step_record_id]}"
      end

      #: (Hash[Symbol, untyped]) -> Array[String]
      def claims(doc)
        named = doc[:environments].size > 1
        any_control = false
        any_late = false
        entries = {}
        head_scenarios(doc).each do |scenario|
          scenario[:steps].each do |step|
            next unless step[:claims]

            where = "#{scenario[:feature]}:#{step[:line] || scenario[:line]}"
            control = scenario[:role] == "control"
            any_control ||= control
            marks = [*(cell_text(scenario[:environment]) if named), *("control" if control)]
            attempts = step[:attempts].to_i > 1 ? ", #{step[:attempts]} readings" : ""
            observation = step[:observation] == "unobserved" ? ", observed nothing" : ""
            head = "- #{cell_code(where)} #{cell_text(step[:text])}#{marks.empty? ? "" : " (#{marks.join(", ")})"}#{attempts}#{observation}"
            any_late ||= step[:claims].any? { !after_system_stop_text(_1).empty? }
            claim_lines = step[:claims].map { "  - #{cell_text(claim_line(_1, step[:step_record_id]))}" }
            key = [head, *claim_lines].join("\n")
            next if entries.key?(key)

            seen = seen_text(seen_links(step))
            entries[key] = [[scenario[:feature], step[:line] || scenario[:line]], ["#{head}#{seen.empty? ? "" : "; seen: #{seen}"}", *claim_lines]]
          end
        end
        return [] if entries.empty?

        lead = "#{CLAIMS_LEAD}#{CONTROL_NOTE if any_control}#{LATE_NOTE if any_late}"
        seen_note = " `seen` links what the Then's pages showed right after the reading its claims were judged on, or, for a Then that read no page, " \
                    "the requests its step sent; a capture taken 100 ms or more after the reading says so. The claims judged the values above, " \
                    "not these files, and the scenario's `final.png` is the page as the scenario ended, not as it was judged."
        lead += seen_note if entries.values.any? { _2.first.include?("; seen: ") }
        ["", "## Claims", "", lead, "", *entries.values.each_with_index.sort_by { |(place, _), index| [*place, index] }.flat_map { _1.first.last }]
      end

      FLAG_VERDICTS = %i[held proven failed unproven moved].freeze

      # How many criteria one pair of sides lists before it counts the rest.
      PATHS_SHOWN = 20

      # Each kind of a path in words, one and many, in PATH_KINDS order.
      PATH_KIND_WORDS = {
        "error" => %w[error errors], "db" => %w[write writes], "http" => ["outgoing call", "outgoing calls"],
        "job" => %w[job jobs], "request" => %w[request requests], "flag" => %w[flag flags]
      }.freeze

      # A criterion's results, from the one that says most to the one that
      # says least, with their words in a count line.
      PATH_RESULTS = [%w[changed changed], %w[open open], ["same_so_far", "the same so far"],
                      ["marked_only", "different only in bookkeeping or infrastructure writes"], ["same", "the same"]].freeze

      # Against the base, the groups a listed criterion falls in, in the
      # order they are listed: what nothing in the feature files accounts
      # for first, since a refactor must have none and a reader is sent
      # there; then what a person approves new sentences for; then what may
      # still read the same.
      BASE_GROUPS = ["Unchanged criteria that did something else at head, which nothing in the feature files asks for:",
                     "Criteria whose differences the intent declares:",
                     "New or changed criteria, whose new sentences account for what they do differently:",
                     "Criteria that may differ:"].freeze
      BASE_GROUP_UNDECLARED = "Unchanged criteria that did something else at head, which neither the intent nor the feature files ask for:"

      # The words of a row's result, as the intent's readers use them.
      INTENT_RESULTS = { "as_intended" => "as intended", "not_happening" => "intended but not happening",
                         "not_reached" => "not reached by the scenarios compared" }.freeze

      #: (plain) -> String
      def program_code(value) = code_span(program_word(value.to_s))

      #: (String) -> String
      def kind_words(kind) = Events.own_kind?(kind) ? program_code(kind) : PATH_KIND_WORDS.fetch(kind)[1]

      # A difference's key, as events/path.rb reads one.
      #: (Hash[Symbol, untyped]) -> Hash[String, untyped]
      def difference_key(difference) = difference.except(:holds, :a, :b, :intent).transform_keys(&:to_s)

      #: (Hash[String, untyped], String) -> String
      def own_field_text(key, field) = program_code("#{field}=#{JSON.generate(key[field])}")

      # What one entry of a path is, the program's own words in code spans.
      #: (Hash[String, untyped]) -> String
      def path_entry_text(key)
        return Events.key_fields(key).map { own_field_text(key, _1) }.join(" ") if Events.own_kind?(key["kind"])

        case key["kind"]
        when "error" then "#{program_code(key["class"])} #{key["handled"] ? "handled" : "unhandled"}"
        when "db" then "#{program_code(key["table"])} #{key["op"]}"
        when "http" then "#{program_code("#{key["method"]} #{key["origin"]}#{key["path"]}")} #{key["status"] || "with no status"}"
        when "job" then "#{program_code(key["name"])} #{key["phase"]}"
        when "request" then "#{program_code("#{key["method"]} #{key["route"] || "(no route)"}")} #{key["status"]}"
        else "#{program_code(key["name"])} #{program_code(key["side"])}"
        end
      end

      #: (Hash[Symbol, untyped]) -> String
      def range_words(range)
        return "#{range[:at_least]} or more" if range[:at_most].nil?

        range[:at_most] == range[:at_least] ? range[:at_least].to_s : "#{range[:at_least]} to #{range[:at_most]}"
      end

      # A flag compares as seen or not, so its range reads as whether the
      # program evaluated it.
      #: (Hash[Symbol, untyped]) -> String
      def seen_words(range)
        return "evaluated" if range[:at_least].positive?

        range[:at_most]&.zero? ? "not evaluated" : "maybe evaluated"
      end

      #: (Hash[Symbol, untyped]) -> String
      def difference_text(difference)
        key = difference_key(difference)
        words = Events.kind_rule(key["kind"])[:compare] == "seen" ? method(:seen_words) : method(:range_words)
        holds = difference[:holds].nil? ? "" : " (#{difference[:holds]})"
        entry = path_entry_text(key)
        "#{entry.empty? ? "" : "#{entry} "}#{words.(difference[:a])} → #{words.(difference[:b])}#{holds}#{intent_text(difference)}"
      end

      # Against the base, the intent row that declares a difference.
      #: (Hash[Symbol, untyped]) -> String
      def intent_text(difference) = difference[:intent].nil? ? "" : " (intent row #{difference[:intent]})"

      # A writer's own value that changed reads as one difference: the
      # fields that stayed, then the one that changed, old then new, when
      # exactly one entry went, one came, as many as went, and they differ
      # in one field.
      #: (Array[Hash[Symbol, untyped]]) -> Array[String]
      def own_texts(differences)
        if differences.size == 2
          one = differences.fetch(0)
          other = differences.fetch(1)
          gone = one[:b][:at_most] == 0 ? one : other
          came = gone.equal?(one) ? other : one
          exact = ->(range) { range[:at_most] == range[:at_least] }
          gone_key = difference_key(gone)
          came_key = difference_key(came)
          differ = Events.key_fields(gone_key).reject { JSON.generate(gone_key[_1]) == JSON.generate(came_key[_1]) }
          if gone[:b][:at_most] == 0 && came[:a][:at_most] == 0 && exact.(gone[:a]) && exact.(came[:b]) &&
             gone[:a][:at_least] == came[:b][:at_least] && differ.size == 1 && gone[:intent] == came[:intent]
            field = differ.first
            stayed = Events.key_fields(gone_key).reject { _1 == field }.map { "#{own_field_text(gone_key, _1)} " }.join
            value = ->(key) { program_code(JSON.generate(key[field])) }
            return ["#{stayed}#{program_code(field)} #{value.(gone_key)} → #{value.(came_key)}#{gone[:a][:at_least] == 1 ? "" : " #{gone[:a][:at_least]} times"}#{intent_text(gone)}"]
          end
        end
        differences.map { difference_text(_1) }
      end

      # A route whose status changed, and a flag whose side did, read as one
      # difference, what it is then the old value and the new, when every
      # count on it is exact and as many went as came.
      #: (Array[Hash[Symbol, untyped]], ^(Hash[Symbol, untyped]) -> String, ^(Hash[Symbol, untyped]) -> String, ^(Hash[Symbol, untyped]) -> String) -> Array[String]
      def switch_texts(differences, group, what, value)
        differences.group_by { group.(_1) }.values.flat_map do |list|
          gone = list.select { _1[:b][:at_most] == 0 && _1[:a][:at_most] == _1[:a][:at_least] }
          came = list.select { _1[:a][:at_most] == 0 && _1[:b][:at_most] == _1[:b][:at_least] }
          total = ->(of, side) { of.sum { _1[side][:at_least] } }
          next list.map { difference_text(_1) } if gone.empty? || came.empty? || gone.size + came.size != list.size || total.(gone, :a) != total.(came, :b)

          ["#{what.(list.first)} #{gone.map { value.(_1) }.join(" and ")} → #{came.map { value.(_1) }.join(" and ")}"]
        end
      end

      #: (Array[Hash[Symbol, untyped]]) -> Array[String]
      def kind_texts(differences)
        return own_texts(differences) if differences.any? { Events.own_kind?(_1[:kind]) }

        requests = differences.select { _1[:kind] == "request" }
        flags = differences.select { _1[:kind] == "flag" }
        [*differences.reject { %w[request flag].include?(_1[:kind]) }.map { difference_text(_1) },
         *switch_texts(requests, ->(d) { JSON.generate([d[:method], d[:route]]) }, ->(d) { program_code("#{d[:method]} #{d[:route] || "(no route)"}") }, ->(d) { d[:status].to_s }),
         *switch_texts(flags, ->(d) { d[:name].to_s }, ->(d) { program_code(d[:name]) }, ->(d) { program_code(d[:side]) })]
      end

      #: (String, String) -> Integer
      def by_kind(left, right) = [Events.kind_rank(left), left] <=> [Events.kind_rank(right), right] || 0

      # The differences of one step by kind, in rank order.
      #: (Array[Hash[Symbol, untyped]]) -> String
      def differences_text(differences)
        kinds = differences.map { _1[:kind] }.uniq.sort { |a, b| by_kind(a, b) }
        kinds.map { |kind| "#{kind_words(kind)} #{kind_texts(differences.select { _1[:kind] == kind }).join(", ")}" }.join("; ")
      end

      #: (Array[Hash[Symbol, untyped]]) -> String
      def gap_list(gaps)
        gaps.map do |gap|
          word = code_span(gap[:gap])
          case gap[:gap]
          when "jobs-pending" then "#{word} #{count_of(gap[:job_ids].size, "job", "jobs")}"
          when "request-unreported" then "#{word} #{count_of(gap[:requests], "request", "requests")}"
          when "unreadable" then "#{word} #{count_of(gap[:lines], "line", "lines")}"
          else word
          end
        end.join(", ")
      end

      # Who leaves an open difference open: the sides that are not whole,
      # or lines on a whole side that may be any line.
      #: (Hash[Symbol, untyped], ^(Symbol) -> String) -> String
      def open_why(gaps, side_name)
        return "neither side is whole (#{side_name.(:a)}: #{gap_list(gaps[:a])}; #{side_name.(:b)}: #{gap_list(gaps[:b])})" if gaps[:a].any? && gaps[:b].any?
        return "#{side_name.(:a)} is not whole (#{gap_list(gaps[:a])})" if gaps[:a].any?
        return "#{side_name.(:b)} is not whole (#{gap_list(gaps[:b])})" if gaps[:b].any?

        "a line on a side may be any line"
      end

      #: (Array[Integer?]) -> String
      def line_words(lines)
        known = lines.map { _1.nil? ? "?" : _1.to_s }
        known.size == 1 ? "line #{known[0]}" : "lines #{known[0]} to #{known[-1]}"
      end

      # How a comparison names its sides, and which kinds it compares.
      #: (Hash[Symbol, untyped], Hash[String, Hash[Symbol, untyped]]) -> Hash[Symbol, untyped]
      def path_reading(comparison, scenarios)
        base = comparison.dig(:between, :kind) == "base"
        { comparison: comparison, scenarios: scenarios,
          side_name: ->(side) { base ? (side == :a ? "the base" : "head") : code_span(comparison[side][:environment]) },
          side_where: ->(side) { base ? (side == :a ? "at the base" : "at head") : "in #{code_span(comparison[side][:environment])}" },
          compared: ->(kind) { base || Events.kind_rule(kind)[:condition_premise] != true } }
      end

      # What the steps that ran on one side only did there, counted by kind.
      #: (Hash[Symbol, untyped], Hash[Symbol, untyped], Array[Hash[Symbol, untyped]], Symbol) -> Hash[String, Integer]
      def one_side_kinds(reading, criterion, steps, side)
        scenario = reading[:scenarios][criterion[side][:scenario_record_id]]
        counts = Hash.new(0) #: Hash[String, Integer]
        steps.each do |step|
          found = scenario && (scenario[:steps] || []).find { _1[:line] == step[:line] && _1[:text] == step[:text] }&.dig(:path)
          next if found.nil?

          path = PathView.path_of(found)
          [*path[:entries], *path[:requests].map { Events.request_key(_1).merge("count" => 1) }].each do |entry|
            next unless reading[:compared].(entry["kind"])

            counts[entry["kind"]] += Events.kind_rule(entry["kind"])[:compare] == "seen" ? 1 : entry["count"]
          end
        end
        counts
      end

      # A criterion's step lines, of the differences `marked` picks out:
      # those on a marked table, or every other.
      #: (Hash[Symbol, untyped], Hash[Symbol, untyped], bool) -> Array[String]
      def step_lines(reading, criterion, marked)
        (criterion[:steps] || []).flat_map do |step|
          next [] unless step[:ran] == "both"

          changed = step[:changed].select { !_1[:holds].nil? == marked }
          open = step[:open].select { !_1[:holds].nil? == marked }
          parts = [*(differences_text(changed) if changed.any?),
                   *("open, since #{open_why(step[:gaps], reading[:side_name])}: #{differences_text(open)}" if open.any?)]
          parts.empty? ? [] : ["  - line #{step[:line] || "?"} #{code_span(step[:text])}: #{parts.join("; ")}"]
        end
      end

      #: (Hash[Symbol, untyped], Hash[Symbol, untyped]) -> Array[String]
      def criterion_lines(reading, criterion)
        steps = criterion[:steps] || []
        lines = step_lines(reading, criterion, false)
        one_side = steps.reject { _1[:ran] == "both" }
        return lines if one_side.empty?

        ran = one_side.first[:ran].to_sym
        other = ran == :a ? :b : :a
        stopped = criterion[other]
        where = if stopped[:line].nil? then ", since #{reading[:side_name].(other)} did not run #{one_side.size == 1 ? "it" : "them"}"
                else ", since #{reading[:side_name].(other)} stopped at line #{stopped[:line]} (#{code_span(cell_word(stopped))})"
                end
        counts = one_side_kinds(reading, criterion, one_side, ran)
        did = counts.keys.sort { |a, b| by_kind(a, b) }.map do |kind|
          Events.own_kind?(kind) ? "#{counts[kind]} #{program_code(kind)}" : count_of(counts[kind], PATH_KIND_WORDS.fetch(kind)[0], PATH_KIND_WORDS.fetch(kind)[1])
        end
        lines << "  - #{line_words(one_side.map { _1[:line] })} ran only #{reading[:side_where].(ran)}#{where}: #{did.empty? ? "no execution event" : did.join(", ")}"
      end

      # A criterion whose open counts read the same on both sides, in one
      # line: the gap words that leave them open, which both sides share.
      #: (Hash[Symbol, untyped]) -> String
      def same_so_far_text(criterion)
        words = (criterion[:steps] || []).flat_map { _1[:ran] == "both" ? _1[:gaps][:a].map { |gap| gap[:gap] } : [] }.uniq
        words.empty? ? "the same so far, with lines on both sides that may be any line" : "the same so far, with #{words.map { code_span(_1) }.join(", ")} on both sides"
      end

      # A criterion ranks by the highest kind among its decided differences
      # and what its one-side steps did, so what persists outside the
      # process comes first.
      #: (Hash[Symbol, untyped], Hash[Symbol, untyped]) -> Integer
      def path_rank(reading, criterion)
        steps = criterion[:steps] || []
        one_side = steps.reject { _1[:ran] == "both" }
        kinds = [*steps.flat_map { _1[:ran] == "both" ? _1[:changed].select { |d| d[:holds].nil? }.map { |d| d[:kind] } : [] },
                 *(one_side.empty? ? [] : one_side_kinds(reading, criterion, one_side, one_side.first[:ran].to_sym).keys)]
        [Events::PATH_KIND_ORDER.size + 1, *kinds.map { Events.kind_rank(_1) }].min || 0
      end

      #: (plain) -> String
      def condition_value(value)
        return "not declared" if value.nil?

        [true, false].include?(value) ? value.to_s : code_span(program_word(value.to_s))
      end

      #: (Hash[Symbol, untyped]) -> String
      def path_heading(comparison)
        between = comparison[:between]
        return "### base → head" if between[:kind] == "base"

        "### #{code_span(comparison[:a][:environment])} → #{code_span(comparison[:b][:environment])} " \
          "(#{code_span(between[:name])} #{condition_value(between[:a])} → #{condition_value(between[:b])})"
      end

      #: (String) -> Integer
      def result_rank(result) = PATH_RESULTS.index { _1.first == result } || PATH_RESULTS.size

      #: (Hash[Symbol, untyped]) -> Integer
      def base_group(criterion)
        return 3 unless criterion[:result] == "changed"
        return 0 if criterion[:explained_by].nil?

        criterion[:explained_by] == "intent" ? 1 : 2
      end

      #: (Array[String]) -> String
      def path_results_said(results)
        PATH_RESULTS.filter_map { |result, word| (n = results.count(result)).zero? ? nil : "#{n} #{word}" }.join(", ")
      end

      # Against the base, what the unchanged criteria came to, each once,
      # as what it came to where it says most.
      #: (Array[Hash[Symbol, untyped]], Hash[String, untyped]) -> Array[String]
      def unchanged_line(read, change_of)
        results = {} #: Hash[String, String]
        read.flat_map { _1[:criteria] }.each do |criterion|
          place = "#{criterion[:feature]}:#{criterion[:line]}"
          next unless change_of[place] == "unchanged"

          was = results[place]
          results[place] = criterion[:result] if was.nil? || result_rank(criterion[:result]) < result_rank(was)
        end
        return [] if results.empty?

        all = results.values
        if all.all?("same")
          return [all.size == 1 ? "The 1 unchanged criterion compared did the same at the base and at head." : "Each of the #{all.size} unchanged criteria compared did the same at the base and at head."]
        end

        ["Of the #{count_of(all.size, "unchanged criterion", "unchanged criteria")} compared, #{path_results_said(all)}."]
      end

      # The comparisons under one heading: a pair of environments alone, or
      # every environment's base pair. Each criterion counts once, as what
      # it came to where it says most, and one listed with the same lines in
      # several base pairs is listed once, naming their environments.
      #: (Hash[Symbol, untyped], Array[Hash[Symbol, untyped]]) -> Array[String]
      def path_section(doc, comparisons)
        heading = path_heading(comparisons.first)
        named = ->(environments) { environments.map { code_span(_1) }.join(", ") }
        place = ->(entry) { "#{entry[:feature]}:#{entry[:line]}" }
        read = comparisons.select { _1[:unread].nil? }
        unread = {} #: Hash[String, Array[String]]
        comparisons.each { (unread[_1[:unread]] ||= []) << _1[:b][:environment] unless _1[:unread].nil? }
        unread_text = unread.map do |reason, environments|
          read.empty? && unread.size == 1 ? "Not compared: #{reason}." : "Not compared in #{named.(environments)}: #{reason}."
        end
        return ["", heading, "", unread_text.join(" ")] if read.empty?

        results = {} #: Hash[String, String]
        read.flat_map { _1[:criteria] }.each do |criterion|
          was = results[place.(criterion)]
          results[place.(criterion)] = criterion[:result] if was.nil? || result_rank(criterion[:result]) < result_rank(was)
        end
        compared = results.empty? ? "No criterion was compared." : "#{count_of(results.size, "criterion", "criteria")} compared: #{path_results_said(results.values)}."
        reasons = {} #: Hash[String, Array[String]]
        read.flat_map { _1[:not_compared] }.each do |entry|
          next if results.key?(place.(entry)) || reasons.values.any? { _1.include?(place.(entry)) }

          (reasons[entry[:reason]] ||= []) << place.(entry)
        end
        not_compared = reasons.map do |reason, places|
          " #{count_of(places.size, "criterion", "criteria")} #{reason}, so #{places.size == 1 ? "its path was" : "their paths were"} not compared."
        end

        scenarios = doc[:scenarios].to_h { [_1[:scenario_record_id], _1] }
        row_order = doc[:table][:rows].each_with_index.to_h { |row, index| [place.(row), index] }
        items = {} #: Hash[String, Hash[Symbol, untyped]]
        asides = {} #: Hash[String, Hash[Symbol, untyped]]
        read.each do |comparison|
          reading = path_reading(comparison, scenarios)
          comparison[:criteria].each do |criterion|
            marked = step_lines(reading, criterion, true)
            if marked.any?
              aside = asides[JSON.generate([place.(criterion), marked])] ||= { criterion: criterion, rank: 0, lines: marked, environments: [] }
              aside[:environments] << comparison[:b][:environment]
            end
            next if %w[same marked_only].include?(criterion[:result])

            lines = criterion[:result] == "same_so_far" ? [same_so_far_text(criterion)] : criterion_lines(reading, criterion)
            item = items[JSON.generate([place.(criterion), lines])] ||= { criterion: criterion, rank: path_rank(reading, criterion), lines: lines, environments: [] }
            item[:environments] << comparison[:b][:environment]
          end
        end
        base = comparisons.first.dig(:between, :kind) == "base"
        group = ->(item) { base ? base_group(item[:criterion]) : 0 }
        so_far = ->(item) { item[:criterion][:result] == "same_so_far" ? 1 : 0 }
        listed = items.values.sort_by.with_index { |item, index| [group.(item), so_far.(item), item[:rank], row_order[place.(item[:criterion])] || 0, index] }
        lines = ["", heading, "", ["#{compared}#{not_compared.join}", *unread_text].join(" ")]
        lines.concat(unchanged_line(read, doc[:table][:rows].to_h { [place.(_1), _1[:change]] })) if base
        lines << "" if listed.any? && !base
        shown_group = nil #: Integer?
        listed.first(PATHS_SHOWN).each do |item|
          criterion = item[:criterion]
          if base && group.(item) != shown_group
            shown_group = now = group.(item)
            lines.push("", now.zero? && doc.key?(:intent) ? BASE_GROUP_UNDECLARED : BASE_GROUPS[now], "")
          end
          head = "- #{cell_code(place.(criterion))} #{cell_text(criterion[:name])}#{read.size > 1 ? ", in #{named.(item[:environments])}" : ""}"
          lines.concat(criterion[:result] == "same_so_far" ? ["#{head}: #{item[:lines][0]}"] : [head, *item[:lines]])
        end
        lines << "- and #{listed.size - PATHS_SHOWN} more in run.json's `paths`" if listed.size > PATHS_SHOWN
        aside = asides.values.sort_by.with_index { |item, index| [row_order[place.(item[:criterion])] || 0, index] }
        if aside.any?
          lines.push("", "Bookkeeping and infrastructure writes that differ, which no sentence is about, though another reader of those tables may be:", "")
          aside.first(PATHS_SHOWN).each do |item|
            lines.push("- #{cell_code(place.(item[:criterion]))} #{cell_text(item[:criterion][:name])}#{read.size > 1 ? ", in #{named.(item[:environments])}" : ""}", *item[:lines])
          end
          lines << "- and #{aside.size - PATHS_SHOWN} more in run.json's `paths`" if aside.size > PATHS_SHOWN
        end
        lines
      end

      # What a row declares, its cells as written.
      #: (Hash[Symbol, untyped]) -> String
      def intent_row_text(row)
        target = row[:target].to_s.empty? ? "every criterion" : code_span(row[:target])
        change = row[:before].to_s.empty? ? "no change" : "#{code_span(row[:before])} → #{code_span(row[:after])}"
        "row #{row[:row]} #{target} #{code_span(row[:observation])}: #{change}"
      end

      # run.json's `intent`, for the person who approves the change: when it
      # was declared and whether it moved since, and what each row came to.
      # Each criterion with a difference no row declares is listed under
      # "Changed paths", so this section counts them and does not repeat
      # them.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def intent(doc)
        intent = doc[:intent]
        return [] if intent.nil?

        file = code_span(intent[:file])
        commit = ->(entry) { "#{code_span(entry[:commit].to_s[0, 12])} (#{cell_text(entry[:subject])})" }
        declared = if intent[:declared_in].nil? then "#{file} is declared in the working tree alone, in no commit since the base."
                   else "#{file} was declared in #{commit.(intent[:declared_in])}, " \
                        "#{intent[:declared_in][:first] ? "the change's first commit" : "after the change's first commit, so the work it judges began before it"}."
                   end
        lines = ["", "## Intent", "", declared]
        lines << "It changed after that in #{intent[:changed_after].map(&commit).join(", ")}: the change of intent is part of what is approved." if intent[:changed_after].any?
        lines << "The working tree's #{file} differs from the one at HEAD, and the run read the working tree's." if intent[:uncommitted]
        rows = intent[:rows]
        said = INTENT_RESULTS.filter_map { |result, words| (n = rows.count { _1[:result] == result }).zero? ? nil : "#{n} #{words}" }
        lines.push("", rows.empty? ? "It declares no row: nothing the criteria do is meant to change." : "#{count_of(rows.size, "row", "rows")}: #{said.join(", ")}.")
        places = ->(list) { list.map { cell_code("#{_1[:feature]}:#{_1[:line]}") }.join(", ") }
        lines << "" if rows.any?
        rows.each do |row|
          parts = [*("#{INTENT_RESULTS["not_happening"]} in #{places.(row[:not_happening])}" if row[:not_happening].any?),
                   *("#{INTENT_RESULTS["as_intended"]} in #{places.(row[:as_intended])}" if row[:as_intended].any?),
                   *(INTENT_RESULTS["not_reached"] if row[:result] == "not_reached")]
          lines << "- #{intent_row_text(row)}; #{parts.join("; ")}"
        end
        if intent[:problems].any?
          lines.push("", "What #{file} holds that could not be read as a row:", "")
          intent[:problems].each { lines << "- #{_1[:line].nil? ? "the file" : "line #{_1[:line]}"}: #{_1[:message]}" }
        end
        undeclared = (doc[:paths] || []).flat_map do |comparison|
          next [] unless comparison.dig(:between, :kind) == "base"

          comparison[:criteria].select { _1.key?(:explained_by) && _1[:explained_by].nil? }.map { "#{_1[:feature]}:#{_1[:line]}" }
        end.uniq
        lines.push("", if undeclared.empty? then "No criterion compared with the base did anything the change does not declare."
                       else "#{count_of(undeclared.size, "criterion", "criteria")} compared with the base did something the change does not declare, listed first under \"Changed paths\"."
                       end)
      end

      # run.json's `paths`, for the person who decides whether a change may
      # be turned on for everyone: per pair of sides, each criterion whose
      # program did something else on one side than on the other, step by
      # step.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def paths(doc)
        comparisons = doc[:paths] || []
        return [] if comparisons.empty?

        base = comparisons.select { _1.dig(:between, :kind) == "base" }
        sections = [base, *comparisons.select { _1.dig(:between, :kind) == "condition" }.map { [_1] }].reject(&:empty?)
        lead = "Each criterion below did something else on one side than on the other, or may have, step by step, as the program's execution events report it. " \
               "A count that a side's missing lines could still reach is listed as open, never as a change. " \
               "A criterion whose open counts read the same on both sides, under the same gaps, is the same so far, and comes last. " \
               "Between two environments, what they switch is named in the heading, so no flag's side is listed among the changes." \
               "#{base.any? ? " Against the base, an unchanged criterion that changed comes first, apart from a new or changed one, whose new sentences account for its difference." : ""}"
        ["", "## Changed paths", "", lead, *sections.flat_map { path_section(doc, _1) }]
      end

      # At most this many routes are named in one line of "Routes"; the
      # rest are counted, and run.json's `routes` names every one.
      ROUTES_NAMED = 20

      # A flag's name, side, and gate are the program's text: a line break
      # in one would end the list item, so control characters are escaped.
      #: (String) -> String
      def program_word(text) = text.to_s.gsub(/[\u0000-\u001f\u007f\u{2028}\u{2029}]/) { format("\\u%04x", _1.ord) }

      #: (Hash[Symbol, untyped]) -> Array[Hash[Symbol, untyped]]
      def head_systems(doc) = (doc[:systems] || []).select { _1[:tree].nil? || _1[:tree] == "head" }

      # The lists the primary service of `system` read: the steps' requests
      # and flags are read against them.
      #: (Hash[Symbol, untyped]) -> Hash[Symbol, untyped]?
      def primary_lists(system) = (system[:services] || []).find { _1[:name] == system[:primary] }&.dig(:lists)

      # One line per flag and side of run.json's `flags`: its counts, and
      # the gates its lines named, or that no criterion evaluated a side the
      # flags list declares. A system whose flags list was not read is named,
      # so a missing side is never read as one the program does not have.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def flags(doc)
        rows = doc[:flags] || []
        unread = head_systems(doc).select { primary_lists(_1)&.dig(:flags, :error) }
        return [] if rows.empty? && unread.empty?

        # The service is named only where the rows name more than one, so a
        # program of one service, and a run where one service alone
        # reported a flag, read as they did before.
        services = rows.filter_map { _1[:service] }.uniq
        lines = rows.map do |row|
          whose = services.size > 1 && row[:service] ? "service #{code_span(program_word(row[:service]))} " : ""
          flag = "- #{whose}#{code_span(program_word(row[:name]))} #{code_span(program_word(row[:side]))}"
          next "#{flag}, no criterion's steps evaluated it on this side" if row[:criteria].empty?

          counts = FLAG_VERDICTS.select { row[:counts][_1].positive? }.map { "#{row[:counts][_1]} #{_1}" }
          counts << "#{row[:counts][:controls]} only in controls" if row[:counts][:controls].positive?
          gates = row[:criteria].flat_map { |criterion| criterion[:cells].flat_map { _1[:gates] } }.uniq.sort { |a, b| Events.by_gate(a, b) }
          named = gates.compact.map { code_span(program_word(_1)) }
          tail = [*("gates #{named.join(", ")}" if named.any?), *("only this side was evaluated" if row[:only_side_evaluated]),
                  *("no flags list that was read declares this side" if row[:listed_in]&.empty?)]
          "#{flag}, #{count_of(row[:criteria].size, "criterion", "criteria")}#{counts.empty? ? "" : ": #{counts.join(", ")}"}#{tail.map { "; #{_1}" }.join}"
        end
        lead = ["Each line counts the criteria whose steps evaluated the flag on the side the program's lines named, by their verdict in the table.",
                "One seen on that side only in controls is counted apart, since its verdict is about another side.",
                "`gates` lists the gates those lines named, and a line may name none.", ""]
        ["", "## Flags", "", *(rows.empty? ? [] : lead), *lines,
         *unread.map { "- System #{code_span(program_word(_1[:name]))} read no flags list (`program-list-unread` under Findings), so a side of a flag its steps never evaluated may not stand here." }]
      end

      #: (Hash[Symbol, untyped]) -> String
      def route_name(route) = code_span(program_word(route[:route].nil? ? route[:method] : "#{route[:method]} #{route[:route]}"))

      #: (Array[String]) -> String
      def named_list(names)
        shown = names.first(ROUTES_NAMED).join(", ")
        names.size > ROUTES_NAMED ? "#{shown}, and #{names.size - ROUTES_NAMED} more" : shown
      end

      # The places of run.json's `routes` no step reached: the listed routes
      # no head step requested, split from those whose handler a request
      # reached through another route, then the requests the lists do not
      # account for. A system whose list was not read is named.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def routes(doc)
        heads = head_systems(doc)
        unread = heads.select { primary_lists(_1)&.dig(:routes, :error) }
        routes = doc[:routes] || []
        return [] if unread.empty? && doc[:routes].nil?

        read = heads.select { |system| (list = primary_lists(system)&.dig(:routes)) && list.key?(:error) && list[:error].nil? }.map { _1[:name] }.uniq
        listed = routes.select { _1[:listed_in].any? }
        requested = listed.select { _1[:requests].positive? }
        through = {} #: Hash[String, Array[Hash[Symbol, untyped]]]
        routes.each { |route| route[:handlers].each { (through[_1] ||= []) << route } if route[:requests].positive? }
        gaps = [] #: Array[String]
        aliases = [] #: Array[String]
        listed.each do |route|
          next if route[:requests].positive?

          others = route[:handlers].flat_map { through[_1] || [] }
          if route[:handlers].any? && route[:handlers].all? { through.key?(_1) }
            aliases << "#{route_name(route)} through #{others.map { route_name(_1) }.uniq.join(", ")}"
          else
            gaps << route_name(route)
          end
        end
        unlisted = routes.filter_map do |route|
          next nil if route[:route].nil?

          requests = route[:criteria].sum { |c| c[:cells].sum { read.include?(_1[:environment]) && !route[:listed_in].include?(_1[:environment]) ? _1[:requests] : 0 } }
          requests.zero? ? nil : [route, requests]
        end
        unmatched = routes.select { _1[:route].nil? && _1[:requests].positive? }
        same = listed.all? { |route| read.all? { route[:listed_in].include?(_1) } }
        lists = if read.size == 1 then "the program's routes list names"
                elsif same then "the program's routes list names (the same in #{read.size} systems)"
                else "the routes lists of #{read.size} systems name"
                end
        lines = [
          *(doc[:routes].nil? ? [] : ["Head steps requested #{requested.size} of the #{count_of(listed.size, "route", "routes")} #{lists}.",
                                      "A request says which route the program matched, not that a step checked what it answered.", ""]),
          *("- Never requested (#{gaps.size}): #{named_list(gaps)}" if gaps.any?),
          *("- Never requested, though a route with its handler was (#{aliases.size}): #{named_list(aliases)}" if aliases.any?),
          *("- #{count_of(unlisted.sum(&:last), "request", "requests")} to a route its system's list does not name: #{named_list(unlisted.map { "#{route_name(_1)} #{_2}" })}" if unlisted.any?),
          *("- #{count_of(unmatched.sum { _1[:requests] }, "request", "requests")} the program matched to no route: #{named_list(unmatched.map { "#{route_name(_1)} #{_1[:requests]}" })}" if unmatched.any?),
          *unread.map { "- System #{code_span(program_word(_1[:name]))} read no routes list (`program-list-unread` under Findings), so none of its routes stands here." }
        ].compact
        lines.pop if lines.last == ""
        ["", "## Routes", "", *lines]
      end

      #: (Hash[Symbol, untyped]) -> String
      def where_of(finding)
        return finding[:line] ? "#{finding[:file]}:#{finding[:line]}" : finding[:file] if finding[:file]

        finding[:step] || "-"
      end

      #: (Hash[Symbol, untyped]) -> Array[String]
      def findings(doc)
        list = doc[:findings].reject { TABLE_CODES.include?(_1[:code]) }
        return [] if list.empty?

        ["", "## Findings", "", *list.map { "- #{_1[:severity]} `#{_1[:code]}` #{cell_text(where_of(_1))}: #{cell_text(_1[:message])}" }]
      end

      # The heading names what the commands under it rerun: a stopped walk
      # did not fail, so a heading that called it failed would state
      # something false.
      #: (Hash[Symbol, untyped]) -> Array[String]
      def rerun(doc)
        named = head_scenarios(doc).select { _1[:do] }
        commands = named.map { _1[:do] }.uniq
        return [] if commands.empty?

        stopped = named.any? { _1[:status] == "stopped" }
        failed = named.any? { _1[:status] != "stopped" }
        what = if failed && stopped then "failed or stopped"
               elsif stopped then "stopped"
               else "failed"
               end
        ["", "## Rerun a #{what} scenario", "", "```sh", *commands, "```"]
      end

      # A walk is a run that paused after each step for an answer: its
      # verdicts were measured, but between steps the system and the browser
      # were open to anything, which no record covers. The longest pause
      # says how long that was.
      #: (Hash[Symbol, untyped], bool) -> String
      def walk_sentence(walk, headed)
        longest = [0, *walk[:pauses].map { ((Time.iso8601(_1[:answered_at]) - Time.iso8601(_1[:paused_at])) * 1000).round }].max
        "Walked one step at a time (`nuka run --step#{headed ? " --headed" : ""}`): #{count_of(walk[:pauses].size, "pause", "pauses")}, the longest #{duration(longest)}. " \
          "Between steps the system and the browser were open to anything, so this run is not the run a reviewer approves."
      end
    end
  end
end
