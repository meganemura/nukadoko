import type { NukadokoConfig } from "../config/schema.js";

// Responsibility: what `nuka run --headed` changes (docs/spec.md "A walk
// with a person"): the launch options of the browser nukadoko launches for
// `ctx.page()`, with `headless: false` over whatever the config's `browser`
// says, and the refusal of a headed run on a machine with no display to
// show it on. Boundary: the flag's parsing is src/cli/run-cli.ts's, and
// the launch is src/context/browser-evidence.ts's; a browser a fixture
// launches itself is the fixture's, and this module does not reach it.
//
// A flag and not a config edit, because the person who wants to watch is
// not the person who wrote the config, and a walk cannot switch a browser
// that already launched headless: the only way to watch then is to start
// again, which runs every mutating step again.

/** The config a headed run executes with: `browser.headless` is `false`,
 * and every other launch option is the config's own. Unchanged when
 * `headed` is false. Pure. */
export function withHeaded(config: NukadokoConfig, headed: boolean): NukadokoConfig {
  if (!headed) return config;
  return { ...config, browser: { ...config.browser, headless: false } };
}

/** Why a headed browser has nowhere to show, or `undefined` when it has.
 * Only an X11 or Wayland desktop needs a variable to name its display:
 * macOS and Windows always have one for a signed-in user. An empty value
 * names no display. Pure. */
export function missingDisplay(platform: NodeJS.Platform, env: Readonly<Record<string, string | undefined>>): string | undefined {
  if (platform === "darwin" || platform === "win32") return undefined;
  if ((env.DISPLAY ?? "") !== "" || (env.WAYLAND_DISPLAY ?? "") !== "") return undefined;
  return "nuka run --headed opens a browser window, and this machine names no display to open it on: DISPLAY and WAYLAND_DISPLAY are both unset or empty";
}
