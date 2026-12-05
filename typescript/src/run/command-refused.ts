import type { Finding } from "../finding/finding.js";
import type { RunScenario } from "../record/run-result.js";
import { scenarioLabel, type RunConditions } from "./progress-log.js";

// Responsibility: the `command-refused` finding, one per scenario and
// environment where a system that declares `stepsReach: "url"` refused a
// command (docs/spec.md "Steps reach"). Boundary: pure. The refusal is
// thrown by src/context/steps-reach.ts and recorded by the step boundary;
// the cell it turns broke is src/run/verdict-table.ts's.
//
// It reads the step records, not the error a step raised: a step that
// catches the refusal and goes on still leaves the entry, so there is no
// way to be refused and pass. Every refused place of the scenario is
// named in one finding, so a suite that reaches for the command line in
// several steps reads one line per scenario rather than one per call.

/** One `command-refused` failed finding per head execution with a refused
 * command, per scenario and environment: the runs of `--repeat` would say
 * it again, and a base or an old system's cell is named by its row's own
 * finding. Pure. */
export function commandRefusedFindings(scenarios: readonly RunScenario[], conditions: Pick<RunConditions, "named" | "rerun">): Finding[] {
  const findings = new Map<string, Finding>();
  for (const scenario of scenarios) {
    if (scenario.system !== undefined) continue;
    const refused = scenario.steps.flatMap((step, index) => {
      const commands = (step.observed?.processes ?? []).filter((entry) => entry.refused !== undefined);
      return commands.length === 0 ? [] : [{ index, step, commands }];
    });
    const first = refused[0];
    const key = `${scenario.feature}:${scenario.line}:${scenario.environment}`;
    if (first === undefined || findings.has(key)) continue;
    const places = refused
      .map((entry) => `the step at line ${entry.step.line ?? scenario.line}, ${JSON.stringify(entry.step.text)} (${entry.commands.map((command) => command.command[0] ?? "").join(", ")})`)
      .join("; ");
    findings.set(key, {
      severity: "failed",
      code: "command-refused",
      file: scenario.feature,
      line: first.step.line ?? scenario.line,
      message:
        `${scenarioLabel(scenario.scenario, scenario.environment, conditions)}: environment ${JSON.stringify(scenario.environment)} declares stepsReach: "url", ` +
        `and runCommand was called, so nothing ran and the cell is broke: ${places}`,
      fix: "Reach the service at its URL instead (baseURL, or services.<name>.url): create the state the scenario needs through its test API, and read the result through the same API in a Then.",
      do: conditions.rerun(scenario),
    });
  }
  return [...findings.values()];
}
